#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <time.h>
#if __has_include("device_key.h")
#include "device_key.h"
#endif

extern const uint8_t caStart[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t caEnd[] asm("_binary_x509_crt_bundle_end");

// =============================================================================
// MOISTRAK ESP32 Firmware
// Phase 1: Soil moisture (GPIO 34) + DS18B20 temperature (GPIO 4)
// Phase 2: RS485 Soil NPK via 5V MAX485 (RX2=16, TX2=17, DE/RE=32) +
//          Analog 0-5V Soil pH SN-3000-TR-PH-V05 (GPIO 35 via 1k/(1k+1k) divider)
// Phase 3: FS300A Water Flow Sensor (GPIO 23 via 10k/(10k+10k) divider) +
//          Relay #1 Water Pump (GPIO 26) + Relay #2 12V DC NC Solenoid (GPIO 25)
// =============================================================================

#include "secrets.h"
const char* FIRMWARE_VERSION = "v1.4.0-esp32";

// --- Soil Moisture Sensor (Dedicated Live Zone on Channel 4) ---
#define SENSOR_PIN     34
#define SENSOR_CHANNEL 4
#define ADC_SAMPLES    16

// --- DS18B20 Waterproof Temperature Sensor (PlugableTerminal V1738 on GPIO 4) ---
#define TEMP_SENSOR_PIN 4

// --- RS485 Modbus RTU (5V MAX485: RO->1k/(1k+1k) divider->16, DI->17, DE+RE->32) ---
#define RS485_RX_PIN    16
#define RS485_TX_PIN    17
#define RS485_DE_RE_PIN 32
#define RS485_BAUD      9600   // Factory default per NPK manual (Section 4.1)

#define NPK_SLAVE_ID    0x01
#define NPK_START_REG   0x001E // 3 registers: N (0x001E), P (0x001F), K (0x0020)

// --- Analog 0-5V Soil pH Sensor (SN-3000-TR-PH-V05, Range 3-9 pH) ---
// Yellow (Signal+) -> 1k/(1k+1k) divider -> GPIO 35 | Blue (Signal-) -> GND
#define PH_SENSOR_PIN   35
const float PH_DIVIDER_SCALE = 1.5f; // 1k top + 2k bottom => V_sensor = V_pin * 1.5
const float PH_MIN_RANGE     = 3.0f; // 0V = 3.0 pH (per sensor label)
const float PH_MAX_RANGE     = 9.0f; // 5V = 9.0 pH (per sensor label)

// --- FS300A Water Flow Sensor (G3/4", 1-60 L/min, 5V -> 3.33V divider -> GPIO 23) ---
// FS300A calibration: F (Hz) = 5.5 * Q (L/min)  =>  330 pulses per liter
#define FLOW_SENSOR_PIN 23
const float FS300A_HZ_PER_LPM       = 5.5f;
const float FS300A_PULSES_PER_LITER = FS300A_HZ_PER_LPM * 60.0f; // 330.0 pulses/L

portMUX_TYPE flowMux = portMUX_INITIALIZER_UNLOCKED;
volatile uint32_t flowPulseCount  = 0;
volatile uint32_t lastFlowPulseUs = 0;
const uint32_t FLOW_MIN_PULSE_US  = 2500; // FS300A max 60 L/min = 330 Hz (~3030 us); rejects EMI glitches
const float    FLOW_MAX_LPM       = 60.0f;
uint32_t totalFlowPulses          = 0;
float    lastFlowRateLpm          = 0.0f;

void IRAM_ATTR onFlowPulse() {
  uint32_t nowUs = micros();
  if ((uint32_t)(nowUs - lastFlowPulseUs) < FLOW_MIN_PULSE_US) return;
  lastFlowPulseUs = nowUs;
  portENTER_CRITICAL_ISR(&flowMux);
  flowPulseCount++;
  portEXIT_CRITICAL_ISR(&flowMux);
}

// --- Phase 3: Water Pump Relay (GPIO 26) + 12V DC NC Solenoid Relay (GPIO 25) ---
#define PUMP_RELAY_PIN     26
#define SOLENOID_RELAY_PIN 25

bool pumpActiveLow               = true;  // Active-LOW open-drain ('invert' flips Pump relay)
bool solenoidActiveLow           = true;  // Active-LOW open-drain ('invertsol' flips Solenoid relay)
bool pumpRunning                 = false;
bool solenoidOpen                = false;
bool autoIrrigationEnabled       = false; // Starts OFF on boot so pump won't run dry on desk ('auto' toggles)
unsigned long pumpStartedMs      = 0;
unsigned long pumpStopAtMs       = 0;     // Non-zero when running a timed pulse or safety cap
unsigned long solenoidCloseAtMs  = 0;     // Non-zero during standalone 's' solenoid test pulse
const unsigned long SOLENOID_LEAD_MS   = 500;   // Open solenoid 500 ms BEFORE starting pump
const unsigned long SOLENOID_TRAIL_MS  = 500;   // Close solenoid 500 ms AFTER stopping pump
const unsigned long PUMP_PULSE_MS      = 2000;  // 'p' / 's' command: safe 2-second test burst
const unsigned long PUMP_MAX_RUN_MS    = 15000; // Hard 15-second safety shutoff in auto mode
const unsigned long PUMP_MANUAL_MAX_MS = 60000; // 60-second safety shutoff for manual app ON
const int PUMP_REFILL_MARGIN           = 15;    // Auto mode stops at effectiveThreshold + 15%
bool lastServerManualPumpOn            = false;

void applyRelayOutput(int pin, bool active, bool activeLow) {
  if (activeLow) {
    // Open-drain switching for 5V opto-isolated relays on a 3.3V ESP32:
    // OFF = high-impedance INPUT (blocks 5V->3.3V leak), ON = OUTPUT LOW.
    if (active) {
      digitalWrite(pin, LOW);
      pinMode(pin, OUTPUT);
    } else {
      pinMode(pin, INPUT);
    }
  } else {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, active ? HIGH : LOW);
  }
}

void applyPumpOutput() {
  applyRelayOutput(PUMP_RELAY_PIN, pumpRunning, pumpActiveLow);
}

void applySolenoidOutput() {
  applyRelayOutput(SOLENOID_RELAY_PIN, solenoidOpen, solenoidActiveLow);
}

void setSolenoid(bool open, const char* reason, unsigned long pulseDurationMs = 0) {
  solenoidOpen = open;
  solenoidCloseAtMs = (open && pulseDurationMs > 0) ? (millis() + pulseDurationMs) : 0;
  applySolenoidOutput();
  Serial.printf("[Solenoid] %s (%s)\n", open ? "OPEN" : "CLOSED", reason);
}

void setPump(bool on, const char* reason, unsigned long durationLimitMs = PUMP_MAX_RUN_MS) {
  if (on) {
    // Safe sequence: open Solenoid 500 ms BEFORE starting Pump
    if (!solenoidOpen) {
      setSolenoid(true, "lead before pump");
      delay(SOLENOID_LEAD_MS);
    } else {
      solenoidCloseAtMs = 0; // Keep open while pump runs
    }
    unsigned long now = millis();
    pumpRunning   = true;
    pumpStartedMs = now;
    pumpStopAtMs  = now + durationLimitMs;
    applyPumpOutput();
    Serial.printf("[Pump] ON (%s) — auto-stop in %.1f s\n", reason, durationLimitMs / 1000.0f);
  } else {
    bool wasRunning = pumpRunning;
    pumpRunning  = false;
    pumpStopAtMs = 0;
    applyPumpOutput();
    if (wasRunning) {
      Serial.printf("[Pump] OFF (%s)\n", reason);
    }
    // Safe sequence: wait 500 ms AFTER stopping Pump, then close Solenoid
    if (solenoidOpen) {
      if (wasRunning) delay(SOLENOID_TRAIL_MS);
      setSolenoid(false, "trail after pump");
    }
  }
}

void handleSerialCommands() {
  if (!Serial.available()) return;
  String cmd = Serial.readStringUntil('\n');
  cmd.trim();
  cmd.toLowerCase();
  if (cmd.length() == 0) return;

  if (cmd == "s" || cmd == "sol" || cmd == "solenoid") {
    if (pumpRunning) {
      Serial.println("[Solenoid] Ignored while pump is running; type 'off' first.");
    } else {
      setSolenoid(true, "manual 2s solenoid test", PUMP_PULSE_MS);
    }
  } else if (cmd == "p" || cmd == "pulse") {
    setPump(true, "manual 2s pulse", PUMP_PULSE_MS);
  } else if (cmd == "on") {
    setPump(true, "manual ON", PUMP_MAX_RUN_MS);
  } else if (cmd == "off") {
    setPump(false, "manual OFF");
  } else if (cmd == "auto") {
    autoIrrigationEnabled = !autoIrrigationEnabled;
    if (!autoIrrigationEnabled && pumpRunning) {
      setPump(false, "auto disabled");
    }
    Serial.printf("[Pump] Auto-irrigation: %s\n", autoIrrigationEnabled ? "ENABLED" : "DISABLED");
  } else if (cmd == "invert") {
    pumpActiveLow = !pumpActiveLow;
    applyPumpOutput();
    Serial.printf("[Pump] Relay polarity -> %s (pump is currently %s)\n",
                  pumpActiveLow ? "ACTIVE-LOW" : "ACTIVE-HIGH",
                  pumpRunning ? "ON" : "OFF");
  } else if (cmd == "invertsol") {
    solenoidActiveLow = !solenoidActiveLow;
    applySolenoidOutput();
    Serial.printf("[Solenoid] Relay polarity -> %s (solenoid is currently %s)\n",
                  solenoidActiveLow ? "ACTIVE-LOW" : "ACTIVE-HIGH",
                  solenoidOpen ? "OPEN" : "CLOSED");
  } else {
    Serial.println("[Phase3] Commands: 's' (2s solenoid test), 'p' (2s full valve+pump pulse), 'on', 'off', 'auto', 'invert', 'invertsol'");
  }
}

// Replace these with your own measured values
const int DRY_VAL = 3500;
const int WET_VAL = 1500;

// Sync every 3 s for responsive manual pump control (backend marks device offline if silent > 20 s)
const unsigned long SYNC_INTERVAL_MS       = 3000;
const unsigned long WIFI_RETRY_INTERVAL_MS = 10000;
const unsigned long READ_PRINT_INTERVAL_MS = 1000;

Preferences prefs;
OneWire oneWire(TEMP_SENSOR_PIN);
DallasTemperature tempSensors(&oneWire);

String accessToken;
String refreshToken;
int storedBaseThreshold      = 40;
int storedEffectiveThreshold = 40;
bool pendingHandover         = true;
int lastServerSimulated      = -1;

unsigned long lastSyncMs      = 0;
unsigned long lastWifiRetryMs = 0;
unsigned long lastPrintMs     = 0;

bool     lastTempValid = false;
float    lastTempC     = 0.0f;
bool     lastPhValid   = false;
float    lastPhVal     = 6.5f;
bool     lastNpkValid  = false;
uint16_t lastNVal      = 0;
uint16_t lastPVal      = 0;
uint16_t lastKVal      = 0;

// -----------------------------------------------------------------------------
// Minimal JSON helpers (no third-party JSON library required)
// -----------------------------------------------------------------------------

String jsonEscape(const String& input) {
  String out;
  out.reserve(input.length() + 8);
  for (size_t i = 0; i < input.length(); i++) {
    char c = input.charAt(i);
    if (c == '\\') out += "\\\\";
    else if (c == '"') out += "\\\"";
    else if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else if (c == '\t') out += "\\t";
    else out += c;
  }
  return out;
}

String extractJsonString(const String& json, const char* key, int startFrom = 0) {
  String pattern = String("\"") + key + "\":\"";
  int idx = json.indexOf(pattern, startFrom);
  if (idx < 0) return "";
  int valStart = idx + pattern.length();
  int valEnd = valStart;
  while (valEnd < (int)json.length()) {
    char c = json.charAt(valEnd);
    if (c == '"' && (valEnd == valStart || json.charAt(valEnd - 1) != '\\')) break;
    valEnd++;
  }
  if (valEnd >= (int)json.length()) return "";
  return json.substring(valStart, valEnd);
}

int extractJsonInt(const String& json, const char* key, int fallback, int startFrom = 0) {
  String pattern = String("\"") + key + "\":";
  int idx = json.indexOf(pattern, startFrom);
  if (idx < 0) return fallback;
  int valStart = idx + pattern.length();
  while (valStart < (int)json.length() && json.charAt(valStart) == ' ') valStart++;
  int valEnd = valStart;
  if (valEnd < (int)json.length() && json.charAt(valEnd) == '-') valEnd++;
  while (valEnd < (int)json.length() && isDigit(json.charAt(valEnd))) valEnd++;
  if (valEnd == valStart) return fallback;
  return json.substring(valStart, valEnd).toInt();
}

// -----------------------------------------------------------------------------
// Sensor reading
// -----------------------------------------------------------------------------

int readSoilRaw() {
  long sum = 0;
  for (int i = 0; i < ADC_SAMPLES; i++) {
    sum += analogRead(SENSOR_PIN);
    delay(2);
  }
  return (int)(sum / ADC_SAMPLES);
}

float rawToMoisturePct(int raw) {
  if (DRY_VAL == WET_VAL) return 0.0f;
  float pct = 100.0f * (float)(DRY_VAL - raw) / (float)(DRY_VAL - WET_VAL);
  if (pct < 0.0f) pct = 0.0f;
  if (pct > 100.0f) pct = 100.0f;
  return pct;
}

float readTemperatureC() {
  tempSensors.requestTemperatures();
  return tempSensors.getTempCByIndex(0);
}

// -----------------------------------------------------------------------------
// RS485 Modbus RTU helpers (zero extra libraries required)
// -----------------------------------------------------------------------------

uint16_t modbusCRC16(const uint8_t* buf, size_t len) {
  uint16_t crc = 0xFFFF;
  for (size_t pos = 0; pos < len; pos++) {
    crc ^= (uint16_t)buf[pos];
    for (int i = 0; i < 8; i++) {
      if (crc & 0x0001) {
        crc >>= 1;
        crc ^= 0xA001;
      } else {
        crc >>= 1;
      }
    }
  }
  return crc;
}

bool modbusReadHoldingRegisters(uint8_t slaveId, uint16_t startReg, uint16_t regCount, uint16_t* outRegs) {
  uint8_t frame[8];
  frame[0] = slaveId;
  frame[1] = 0x03; // Read Holding Registers
  frame[2] = (uint8_t)(startReg >> 8);
  frame[3] = (uint8_t)(startReg & 0xFF);
  frame[4] = (uint8_t)(regCount >> 8);
  frame[5] = (uint8_t)(regCount & 0xFF);
  uint16_t crc = modbusCRC16(frame, 6);
  frame[6] = (uint8_t)(crc & 0xFF);        // CRC Lo
  frame[7] = (uint8_t)((crc >> 8) & 0xFF); // CRC Hi

  // Clear stale RX buffer
  while (Serial2.available()) {
    Serial2.read();
  }

  // Transmit mode
  digitalWrite(RS485_DE_RE_PIN, HIGH);
  delay(2);
  Serial2.write(frame, sizeof(frame));
  Serial2.flush();
  delayMicroseconds(500);
  digitalWrite(RS485_DE_RE_PIN, LOW);

  // Receive response: [id][0x03][byteCount][data...][crcLo][crcHi]
  const size_t expectedLen = 5 + (2 * regCount);
  uint8_t resp[32];
  if (expectedLen > sizeof(resp)) return false;

  size_t idx = 0;
  unsigned long startMs = millis();
  while (idx < expectedLen && (millis() - startMs) < 300) {
    if (Serial2.available()) {
      uint8_t b = (uint8_t)Serial2.read();
      if (idx == 0 && b != slaveId) {
        continue; // Skip leading MAX485 turnaround 0x00 glitch byte
      }
      resp[idx++] = b;
    }
  }

  if (idx < expectedLen) {
    if (slaveId == NPK_SLAVE_ID) {
      Serial.printf("[RS485 DBG] ID %u expected %u bytes, got %u:", slaveId, (unsigned)expectedLen, (unsigned)idx);
      for (size_t i = 0; i < idx; i++) Serial.printf(" %02X", resp[i]);
      Serial.println();
    }
    return false;
  }
  if (resp[0] != slaveId || resp[1] != 0x03 || resp[2] != (uint8_t)(2 * regCount)) {
    if (slaveId == NPK_SLAVE_ID) {
      Serial.printf("[RS485 DBG] ID %u bad header (%u bytes):", slaveId, (unsigned)idx);
      for (size_t i = 0; i < idx; i++) Serial.printf(" %02X", resp[i]);
      Serial.println();
    }
    return false;
  }

  uint16_t calcCrc = modbusCRC16(resp, expectedLen - 2);
  uint16_t recvCrc = (uint16_t)resp[expectedLen - 2] | ((uint16_t)resp[expectedLen - 1] << 8);
  if (calcCrc != recvCrc) {
    if (slaveId == NPK_SLAVE_ID) {
      Serial.printf("[RS485 DBG] ID %u CRC mismatch (calc=%04X recv=%04X):", slaveId, calcCrc, recvCrc);
      for (size_t i = 0; i < idx; i++) Serial.printf(" %02X", resp[i]);
      Serial.println();
    }
    return false;
  }

  for (uint16_t i = 0; i < regCount; i++) {
    outRegs[i] = ((uint16_t)resp[3 + 2 * i] << 8) | (uint16_t)resp[4 + 2 * i];
  }
  return true;
}

bool readNPKSensor(uint16_t& nOut, uint16_t& pOut, uint16_t& kOut) {
  uint16_t regs[3] = {0, 0, 0};
  if (!modbusReadHoldingRegisters(NPK_SLAVE_ID, NPK_START_REG, 3, regs)) {
    return false;
  }
  nOut = regs[0];
  pOut = regs[1];
  kOut = regs[2];
  return true;
}

void readAnalogPH(float& phOut, float& sensorVoltsOut) {
  long sumMv = 0;
  for (int i = 0; i < ADC_SAMPLES; i++) {
    sumMv += analogReadMilliVolts(PH_SENSOR_PIN);
    delay(2);
  }
  float pinVolts = (sumMv / (float)ADC_SAMPLES) / 1000.0f;
  sensorVoltsOut = pinVolts * PH_DIVIDER_SCALE;
  float ph = PH_MIN_RANGE + (sensorVoltsOut / 5.0f) * (PH_MAX_RANGE - PH_MIN_RANGE);
  if (ph < PH_MIN_RANGE) ph = PH_MIN_RANGE;
  if (ph > PH_MAX_RANGE) ph = PH_MAX_RANGE;
  phOut = ph;
}

// -----------------------------------------------------------------------------
// Networking & API calls
// -----------------------------------------------------------------------------

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;

  Serial.println("[WiFi] Connecting...");
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(300);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("[WiFi] Connected. RSSI: ");
    Serial.print(WiFi.RSSI());
    Serial.println(" dBm");
  } else {
    Serial.println("[WiFi] Connection timed out; will retry in background.");
  }
}

int postJson(const String& path, const String& body, const String& bearer, String& responseOut) {
  responseOut = "";
  if (!String(API_BASE_URL).startsWith("https://")) return -1;
  // Retry on the next sync tick instead of blocking local relay checks.
  if (time(nullptr) < 1735689600) {
    Serial.println("[TLS] Waiting for network time.");
    return -1;
  }
  WiFiClientSecure client;
  client.setCACertBundle(caStart, caEnd - caStart);

  HTTPClient http;
  String url = String(API_BASE_URL) + path;
  if (!http.begin(client, url)) {
    Serial.println("[HTTP] Failed to initialize client.");
    return -1;
  }

  http.setConnectTimeout(8000);
  http.setTimeout(10000);
  http.addHeader("Content-Type", "application/json");
#ifdef MOISTRAK_DEVICE_KEY
  if (path == "/device/sync") {
    http.addHeader("X-Moistrak-Device-Key", MOISTRAK_DEVICE_KEY);
  }
#endif
  if (bearer.length() > 0) {
    http.addHeader("Authorization", "Bearer " + bearer);
  }

  int code = http.POST(body);
  responseOut = (code > 0) ? http.getString() : "";
  http.end();
  return code;
}

bool loginToBackend() {
  String body = String("{\"email\":\"") + jsonEscape(ACCOUNT_EMAIL) +
                "\",\"password\":\"" + jsonEscape(ACCOUNT_PASSWORD) + "\"}";
  String resp;
  int code = postJson("/auth/login", body, "", resp);
  if (code == 200) {
    String tok = extractJsonString(resp, "token");
    String ref = extractJsonString(resp, "refreshToken");
    if (tok.length() > 0) {
      accessToken = tok;
      refreshToken = ref;
      Serial.println("[Auth] Logged in to MOISTRAK backend.");
      return true;
    }
  }
  Serial.printf("[Auth] Login failed (HTTP %d)\n", code);
  return false;
}

bool refreshSession() {
  if (refreshToken.length() == 0) return false;
  String body = String("{\"refreshToken\":\"") + jsonEscape(refreshToken) + "\"}";
  String resp;
  int code = postJson("/auth/refresh", body, "", resp);
  if (code == 200) {
    String tok = extractJsonString(resp, "token");
    String ref = extractJsonString(resp, "refreshToken");
    if (tok.length() > 0) {
      accessToken = tok;
      if (ref.length() > 0) refreshToken = ref;
      Serial.println("[Auth] Session refreshed.");
      return true;
    }
  }
  accessToken = "";
  refreshToken = "";
  return false;
}

void updateThresholdsFromResponse(const String& resp) {
  // Apply irrigation mode & manual pump switch from app Settings.
  bool serverManualMode = (resp.indexOf("\"irrigationMode\":\"manual\"") >= 0);
  bool serverAutoMode   = (resp.indexOf("\"irrigationMode\":\"auto\"") >= 0);
  bool serverManualOn   = (resp.indexOf("\"manualPumpOn\":true") >= 0);

  if (serverManualMode) {
    if (autoIrrigationEnabled) {
      autoIrrigationEnabled = false;
      Serial.println("[MOISTRAK] Irrigation mode -> MANUAL (from app)");
    }
    if (serverManualOn && !lastServerManualPumpOn) {
      setPump(true, "app: manual ON", PUMP_MANUAL_MAX_MS);
    } else if (!serverManualOn && (lastServerManualPumpOn || pumpRunning)) {
      setPump(false, "app: manual OFF");
    }
    lastServerManualPumpOn = serverManualOn;
  } else if (serverAutoMode) {
    if (!autoIrrigationEnabled) {
      autoIrrigationEnabled = true;
      Serial.println("[MOISTRAK] Irrigation mode -> AUTOMATIC (from app)");
    }
    lastServerManualPumpOn = false;
  }

  String channelNeedle = String("\"sensorChannel\":") + String(SENSOR_CHANNEL);
  int chIdx = resp.indexOf(channelNeedle);
  if (chIdx < 0) return;

  int objEnd = resp.indexOf('}', chIdx);
  String zoneObj = (objEnd > chIdx) ? resp.substring(chIdx, objEnd) : resp.substring(chIdx);
  int nextBase = extractJsonInt(zoneObj, "baseThreshold", storedBaseThreshold);
  int nextEff  = extractJsonInt(zoneObj, "effectiveThreshold", storedEffectiveThreshold);

  if (nextBase != storedBaseThreshold || nextEff != storedEffectiveThreshold) {
    storedBaseThreshold = nextBase;
    storedEffectiveThreshold = nextEff;
    prefs.putInt("baseThresh", storedBaseThreshold);
    prefs.putInt("effThresh", storedEffectiveThreshold);
    Serial.printf("[MOISTRAK] Threshold updated from server -> base: %d%%, effective: %d%%\n",
                  storedBaseThreshold, storedEffectiveThreshold);
  }
}

bool syncReading(float moisturePct, bool tempValid, float tempC, bool phValid, float phVal,
                 bool npkValid, uint16_t nVal, uint16_t pVal, uint16_t kVal) {
  if (WiFi.status() != WL_CONNECTED) return false;

  if (accessToken.length() == 0 && !loginToBackend()) {
    return false;
  }

  String ipStr = WiFi.localIP().toString();
  String ssidStr = WiFi.SSID();
  if (ssidStr.length() == 0) ssidStr = WIFI_SSID;

  String body = "{";
  body += "\"firmwareVersion\":\"" + jsonEscape(FIRMWARE_VERSION) + "\",";
  body += "\"wifiSsid\":\"" + jsonEscape(ssidStr) + "\",";
  body += "\"wifiRssi\":" + String(WiFi.RSSI()) + ",";
  body += "\"ipAddress\":\"" + jsonEscape(ipStr) + "\",";
  body += "\"handover\":" + String(pendingHandover ? "true" : "false") + ",";
  body += "\"readings\":[{\"sensorChannel\":" + String(SENSOR_CHANNEL) +
          ",\"moisture\":" + String(moisturePct, 1);
  if (tempValid && tempC >= -20.0f && tempC <= 80.0f) {
    body += ",\"temperature\":" + String(tempC, 1);
  }
  if (phValid && phVal >= 0.0f && phVal <= 14.0f) {
    body += ",\"ph\":" + String(phVal, 2);
  }
  if (npkValid) {
    body += ",\"nitrogen\":" + String(nVal) +
            ",\"phosphorus\":" + String(pVal) +
            ",\"potassium\":" + String(kVal);
  }
  float totalLiters = (float)totalFlowPulses / FS300A_PULSES_PER_LITER;
  float safeFlowLpm = lastFlowRateLpm;
  if (safeFlowLpm < 0.0f) safeFlowLpm = 0.0f;
  if (safeFlowLpm > FLOW_MAX_LPM) safeFlowLpm = FLOW_MAX_LPM;
  body += ",\"pumpState\":\"" + String(pumpRunning ? "running" : "idle") + "\"";
  body += ",\"waterUsedTodayL\":" + String(totalLiters, 2);
  body += ",\"flowRateLpm\":" + String(safeFlowLpm, 2);
  body += "}]";
  body += "}";

  String resp;
  int code = postJson("/device/sync", body, accessToken, resp);

  if (code == 401) {
    Serial.println("[Auth] Access token rejected (401); renewing...");
    if (refreshSession() || loginToBackend()) {
      resp = "";
      code = postJson("/device/sync", body, accessToken, resp);
    }
  }

  if (code == 200) {
    pendingHandover = false;
    int serverSim = (resp.indexOf("\"simulated\":true") >= 0) ? 1 : 0;
    if (serverSim != lastServerSimulated) {
      lastServerSimulated = serverSim;
      Serial.printf("[Sync] App data source: %s\n",
                    serverSim ? "DEMO DATA (simulated in Settings)" : "LIVE ESP32");
    }
    updateThresholdsFromResponse(resp);
    Serial.printf("[Sync] CH%d moisture %.1f%%", SENSOR_CHANNEL, moisturePct);
    if (tempValid) Serial.printf(" | temp %.1fC", tempC);
    if (phValid)   Serial.printf(" | pH %.2f", phVal);
    if (npkValid)  Serial.printf(" | NPK %u/%u/%u", nVal, pVal, kVal);
    Serial.printf(" (threshold %d%%) -> HTTP 200\n", storedEffectiveThreshold);
    return true;
  }

  Serial.printf("[Sync] Failed (HTTP %d)\n", code);
  return false;
}

// -----------------------------------------------------------------------------
// Arduino entrypoints
// -----------------------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  delay(200);
  analogSetAttenuation(ADC_11db); // Full ~3.3V range on GPIO 34

  prefs.begin("moistrak", false);
  storedBaseThreshold      = prefs.getInt("baseThresh", 40);
  storedEffectiveThreshold = prefs.getInt("effThresh", 40);

  Serial.println();
  Serial.println("=== MOISTRAK ESP32 Controller ===");
  Serial.printf("Loaded threshold: %d%% (effective: %d%%)\n",
                storedBaseThreshold, storedEffectiveThreshold);

  tempSensors.begin();
  int tempCount = tempSensors.getDeviceCount();
  Serial.printf("[Temp] DS18B20 sensors detected on GPIO %d: %d\n",
                TEMP_SENSOR_PIN, tempCount);
  if (tempCount == 0) {
    Serial.println("[Temp] WARNING: No DS18B20 detected! Check DAT->GPIO4, VCC->3.3V, GND->GND.");
  }

  pinMode(RS485_DE_RE_PIN, OUTPUT);
  digitalWrite(RS485_DE_RE_PIN, LOW); // Start in Receive mode
  Serial2.begin(RS485_BAUD, SERIAL_8N1, RS485_RX_PIN, RS485_TX_PIN);
  Serial.printf("[RS485] Initialized on RX=%d, TX=%d, DE/RE=%d @ %d baud\n",
                RS485_RX_PIN, RS485_TX_PIN, RS485_DE_RE_PIN, RS485_BAUD);

  pinMode(FLOW_SENSOR_PIN, INPUT_PULLDOWN);
  attachInterrupt(digitalPinToInterrupt(FLOW_SENSOR_PIN), onFlowPulse, RISING);
  Serial.printf("[Flow] FS300A interrupt attached on GPIO %d (INPUT_PULLDOWN + %luus debounce)\n",
                FLOW_SENSOR_PIN, (unsigned long)FLOW_MIN_PULSE_US);

  // Set both relays OFF before enabling outputs to prevent boot glitches
  applySolenoidOutput();
  applyPumpOutput();
  Serial.printf("[Solenoid] Relay initialized CLOSED on GPIO %d (%s)\n",
                SOLENOID_RELAY_PIN, solenoidActiveLow ? "ACTIVE-LOW open-drain" : "ACTIVE-HIGH");
  Serial.printf("[Pump] Relay initialized OFF on GPIO %d (%s)\n",
                PUMP_RELAY_PIN, pumpActiveLow ? "ACTIVE-LOW open-drain" : "ACTIVE-HIGH");
  Serial.println("[Phase3] Serial commands: 's' (2s solenoid), 'p' (2s valve+pump), 'on', 'off', 'auto', 'invert', 'invertsol'");

  connectWiFi();
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  if (WiFi.status() == WL_CONNECTED) {
    loginToBackend();
  }
}

void loop() {
  unsigned long now = millis();

  handleSerialCommands();

  // Enforce timed pulse / hard safety shutoff
  if (pumpRunning && pumpStopAtMs > 0 && (long)(now - pumpStopAtMs) >= 0) {
    setPump(false, "timer/safety shutoff");
  }
  if (!pumpRunning && solenoidOpen && solenoidCloseAtMs > 0 && (long)(now - solenoidCloseAtMs) >= 0) {
    setSolenoid(false, "solenoid test timer ended");
  }

  if (WiFi.status() != WL_CONNECTED && (now - lastWifiRetryMs >= WIFI_RETRY_INTERVAL_MS)) {
    lastWifiRetryMs = now;
    connectWiFi();
  }

  int raw = readSoilRaw();
  float pct = rawToMoisturePct(raw);

  // Automatic threshold irrigation (only when enabled via 'auto')
  if (autoIrrigationEnabled) {
    if (!pumpRunning && pct < storedEffectiveThreshold) {
      setPump(true, "auto: moisture below threshold", PUMP_MAX_RUN_MS);
    } else if (pumpRunning && pct >= storedEffectiveThreshold + PUMP_REFILL_MARGIN) {
      setPump(false, "auto: target moisture reached");
    }
  }

  if (now - lastPrintMs >= READ_PRINT_INTERVAL_MS) {
    lastPrintMs = now;
    float tempC = readTemperatureC();
    if (tempC == DEVICE_DISCONNECTED_C) {
      lastTempValid = false;
      Serial.printf("Raw: %d | Moisture: %.1f%% | Temp: DISCONNECTED (-127 C) | Threshold: %d%%%s\n",
                    raw, pct, storedEffectiveThreshold,
                    pct < storedEffectiveThreshold ? " [NEEDS WATER]" : "");
    } else {
      lastTempValid = true;
      lastTempC = tempC;
      float tempF = DallasTemperature::toFahrenheit(tempC);
      Serial.printf("Raw: %d | Moisture: %.1f%% | Temp: %.2f C (%.2f F) | Threshold: %d%%%s\n",
                    raw, pct, tempC, tempF, storedEffectiveThreshold,
                    pct < storedEffectiveThreshold ? " [NEEDS WATER]" : "");
    }

    uint16_t nVal = 0, pVal = 0, kVal = 0;
    bool npkOk = readNPKSensor(nVal, pVal, kVal);
    if (npkOk) {
      lastNpkValid = true;
      lastNVal = nVal;
      lastPVal = pVal;
      lastKVal = kVal;
    }

    float phVal = 0.0f, phVolts = 0.0f;
    readAnalogPH(phVal, phVolts);
    lastPhValid = true;
    lastPhVal = phVal;

    Serial.print("[Phase2] NPK: ");
    if (npkOk) {
      Serial.printf("N=%u P=%u K=%u mg/kg", nVal, pVal, kVal);
    } else {
      Serial.print("NO RESPONSE");
    }
    Serial.printf(" | pH(GPIO35): %.2f (%.2fV)\n", phVal, phVolts);

    uint32_t pulses = 0;
    portENTER_CRITICAL(&flowMux);
    pulses = flowPulseCount;
    flowPulseCount = 0;
    portEXIT_CRITICAL(&flowMux);

    totalFlowPulses += pulses;
    lastFlowRateLpm = (float)pulses / FS300A_HZ_PER_LPM; // sampled every 1.0 s
    float totalLiters = (float)totalFlowPulses / FS300A_PULSES_PER_LITER;
    Serial.printf("[Phase3] Flow(GPIO%d): %lu pulses/s | %.2f L/min | total %.3f L | Sol(GPIO%d): %s | Pump(GPIO%d): %s%s\n",
                  FLOW_SENSOR_PIN, (unsigned long)pulses, lastFlowRateLpm, totalLiters,
                  SOLENOID_RELAY_PIN, solenoidOpen ? "OPEN" : "CLOSED",
                  PUMP_RELAY_PIN, pumpRunning ? "ON" : "OFF",
                  autoIrrigationEnabled ? " [AUTO]" : " [MANUAL]");
  }

  if (now - lastSyncMs >= SYNC_INTERVAL_MS) {
    lastSyncMs = now;
    syncReading(pct, lastTempValid, lastTempC, lastPhValid, lastPhVal,
                lastNpkValid, lastNVal, lastPVal, lastKVal);
  }

  delay(50);
}
