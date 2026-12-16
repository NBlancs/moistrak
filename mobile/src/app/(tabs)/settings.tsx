import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Slider from '@react-native-community/slider';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { PageHeader } from '@/components/page-header';
import { Screen } from '@/components/screen';
import { ChangePasswordSheet, EditProfileSheet } from '@/components/settings/edit-profile-sheet';
import { SettingRow, ToggleRow } from '@/components/settings/setting-row';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SectionTitle } from '@/components/ui/section-title';
import { ComponentStatusChip, StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { AppUpdateRow } from '@/components/updates/AppUpdateRow';
import { APP_VERSION } from '@/appVersion';
import { PLANT_IMAGES } from '@/constants/plant-images';
import { useNow } from '@/hooks/use-now';
import { api, errorMessage } from '@/services';
import {
  getPushPermissionStatus,
  requestPushPermission,
  sendTestPushNotification,
  type PushPermissionStatus,
} from '@/services/push-notifications';
import { useAuth } from '@/store/auth-provider';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors, fonts, spacing } from '@/theme';
import type { AppSettings } from '@/types/domain';
import { confirmAction, showAlert } from '@/utils/alert';
import { formatFlowRate, timeAgo } from '@/utils/format';
import { getWifiQuality } from '@/utils/moisture';

const LIMITATIONS = [
  'Threshold adjustments use only soil moisture and temperature — no weather forecasts, rainfall, humidity or plant-species water needs.',
  'Built for household gardens, potted plants and small nurseries; large-scale farms were not evaluated.',
  'Live monitoring, notifications and syncing need stable Wi-Fi. If the connection drops, the ESP32 keeps irrigating with its locally stored thresholds.',
];

/** Settings tab (no Figma frame — follows the Home screen's style). */
export default function SettingsScreen() {
  const { session, signOut } = useAuth();
  const { zones, system, settings, updateSettings, setDeviceOnline, setSimulated } = useMoistrak();
  const now = useNow(10_000);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [defaultDraft, setDefaultDraft] = useState<number | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushPermissionStatus>('undetermined');

  useEffect(() => {
    let cancelled = false;
    void getPushPermissionStatus().then((next) => {
      if (!cancelled) setPushStatus(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const enablePush = async () => {
    const granted = await requestPushPermission();
    const next = await getPushPermissionStatus();
    setPushStatus(next);
    if (!granted && next === 'denied') {
      showAlert('Notifications blocked', 'Enable notifications for MOISTRAK in your device settings to receive push alerts.');
    }
  };

  const triggerTestPush = async () => {
    const result = await sendTestPushNotification();
    setPushStatus(await getPushPermissionStatus());
    if (!result.ok) {
      showAlert('Could not send test alert', result.reason);
    }
  };

  if (!system || !settings) return null;

  const wifi = getWifiQuality(system.wifi.rssi);
  const liveZone = zones.find((zone) => !system.simulated && system.liveChannels.includes(zone.sensorChannel)) ?? zones[0];
  const isManual = settings.irrigationMode === 'manual';
  const save = (patch: Partial<AppSettings>) =>
    updateSettings(patch).catch((error) => showAlert('Could not save setting', errorMessage(error)));
  const setNotification = (key: keyof AppSettings['notifications'], enabled: boolean) =>
    save({ notifications: { ...settings.notifications, [key]: enabled } });

  return (
    <Screen>
      <PageHeader
        title="Settings"
        eyebrow="Account & device"
        photo={PLANT_IMAGES.lemon}
        showProfile={false}
        status={
          system.online ? <StatusChip label="ESP32 connected" /> : <StatusChip tone="danger" label="ESP32 offline" />
        }
      />

      <Card style={styles.profile}>
        <Avatar uri={session?.user.avatarUrl} seed={session?.user.id} size={58} />
        <View style={styles.profileCopy}>
          <Text style={styles.profileName}>{session?.user.name}</Text>
          <Text style={styles.profileEmail}>{session?.user.email}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit profile"
          hitSlop={8}
          onPress={() => setEditingProfile(true)}
          style={({ pressed }) => [styles.editProfileBtn, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="pencil-outline" size={18} color={colors.primary} />
        </Pressable>
      </Card>

      <SectionTitle title="Account" />
      <Card style={styles.group}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit username and profile photo"
          onPress={() => setEditingProfile(true)}
          style={({ pressed }) => [pressed && styles.pressed]}>
          <SettingRow
            icon="account-edit-outline"
            label="Profile & photo"
            value={session?.user.name}
            right={<MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change password"
          onPress={() => setChangingPassword(true)}
          style={({ pressed }) => [pressed && styles.pressed]}>
          <SettingRow
            divider
            icon="lock-reset"
            label="Change password"
            description="Update your login password"
            right={<MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />}
          />
        </Pressable>
      </Card>

      <SectionTitle title="Device" meta={`Synced ${timeAgo(system.lastSyncAt, now)}`} />
      <Card style={styles.group}>
        <SettingRow
          icon="chip"
          label="ESP32 Controller"
          danger={!system.online}
          right={<ComponentStatusChip status={system.components.controller} />}
        />
        <SettingRow
          divider
          danger={!system.online}
          icon={system.online ? 'wifi' : 'wifi-off'}
          label="Wi-Fi"
          value={system.online ? `${system.wifi.ssid} · ${wifi.label}` : 'Disconnected'}
        />
        <SettingRow divider icon="lan-connect" label="IP address" value={system.ipAddress} />
        <SettingRow divider icon="information-outline" label="Firmware" value={system.firmwareVersion} />
        <SettingRow divider icon="server-network" label="Server" value={api.serverInfo().label} />
        <SettingRow
          divider
          icon={system.simulated ? 'flask-outline' : 'access-point'}
          label="Data source"
          description={
            api.serverInfo().kind === 'demo'
              ? 'Offline demo simulator'
              : system.simulated
                ? 'Simulated readings from cloud'
                : 'Live readings from ESP32'
          }
          right={
            <StatusChip
              tone={system.simulated ? 'warning' : 'good'}
              label={system.simulated ? 'Demo data' : 'Live · ESP32'}
            />
          }
        />
      </Card>

      <SectionTitle title="Irrigation" meta={isManual ? 'Manual override' : 'Automatic · ESP32'} />
      <Card style={styles.group}>
        <SettingRow
          icon={isManual ? 'hand-back-right-outline' : 'auto-fix'}
          label="Irrigation mode"
          description={
            isManual
              ? 'Automatic watering is paused. Turn the water pump on or off manually below.'
              : 'ESP32 waters automatically whenever soil moisture drops below the threshold.'
          }
        />
        <View style={styles.modeRow}>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected: !isManual }}
            onPress={() => save({ irrigationMode: 'auto', manualPumpOn: false })}
            style={({ pressed }) => [styles.modePill, !isManual && styles.modePillActive, pressed && styles.pressed]}>
            <MaterialCommunityIcons
              name="auto-fix"
              size={16}
              color={!isManual ? colors.white : colors.primary}
            />
            <Text style={[styles.modePillText, !isManual && styles.modePillTextActive]} numberOfLines={1}>
              Automatic
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected: isManual }}
            onPress={() => save({ irrigationMode: 'manual' })}
            style={({ pressed }) => [styles.modePill, isManual && styles.modePillActive, pressed && styles.pressed]}>
            <MaterialCommunityIcons
              name="hand-back-right-outline"
              size={16}
              color={isManual ? colors.white : colors.primary}
            />
            <Text style={[styles.modePillText, isManual && styles.modePillTextActive]} numberOfLines={1}>
              Manual
            </Text>
          </Pressable>
        </View>
        {isManual && (
          <ToggleRow
            divider
            icon={settings.manualPumpOn ? 'water-pump' : 'water-pump-off'}
            label="Water pump"
            description={
              settings.manualPumpOn
                ? `Pump ON requested · ${liveZone ? `Flow ${formatFlowRate(liveZone.flowRateLpm)}` : 'Syncing to ESP32'}`
                : 'Turn on to run the ESP32 water pump manually (60 s safety shutoff).'
            }
            enabled={settings.manualPumpOn}
            onChange={(enabled) => save({ manualPumpOn: enabled })}
          />
        )}
        <ToggleRow
          divider
          icon="thermometer-lines"
          label="Dynamic threshold"
          description="Waters a little earlier when the soil is warm: +5% at 30 °C, +10% at 35 °C."
          enabled={settings.dynamicThreshold}
          onChange={(enabled) => save({ dynamicThreshold: enabled })}
        />
        <SettingRow
          divider
          icon="tune-variant"
          label="Default threshold"
          description="Pre-filled when you add a new zone"
          right={
            <View style={styles.valuePill}>
              <Text style={styles.valuePillText}>{defaultDraft ?? settings.defaultThreshold}%</Text>
            </View>
          }
        />
        <Slider
          accessibilityLabel="Default threshold for new zones"
          minimumValue={10}
          maximumValue={80}
          step={1}
          value={settings.defaultThreshold}
          onValueChange={(value) => setDefaultDraft(Math.round(value))}
          onSlidingComplete={(value) => {
            setDefaultDraft(null);
            save({ defaultThreshold: Math.round(value) });
          }}
          minimumTrackTintColor={colors.primary}
          maximumTrackTintColor="#D5DDD8"
          thumbTintColor={colors.primary}
          style={styles.slider}
        />
      </Card>

      <SectionTitle title="Notifications" />
      <Card style={styles.group}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Enable device push alerts"
          onPress={enablePush}
          style={({ pressed }) => [pressed && styles.pressed]}>
          <SettingRow
            icon="bell-badge-outline"
            label="Push alerts"
            description="Native OS alerts when watering starts, moisture drops, or temperature spikes"
            right={
              <StatusChip
                tone={pushStatus === 'granted' ? 'good' : pushStatus === 'denied' ? 'danger' : 'warning'}
                label={pushStatus === 'granted' ? 'Enabled' : pushStatus === 'denied' ? 'Blocked' : 'Tap to enable'}
              />
            }
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send test push notification"
          onPress={triggerTestPush}
          style={({ pressed }) => [pressed && styles.pressed]}>
          <SettingRow
            divider
            icon="bell-ring-outline"
            label="Send test notification"
            description="Preview a MOISTRAK push alert on this device"
            right={<MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />}
          />
        </Pressable>
        <ToggleRow
          divider
          icon="water-pump"
          label="Irrigation started / completed"
          enabled={settings.notifications.irrigation}
          onChange={(enabled) => setNotification('irrigation', enabled)}
        />
        <ToggleRow
          divider
          icon="water-alert"
          label="Low moisture alerts"
          enabled={settings.notifications.lowMoisture}
          onChange={(enabled) => setNotification('lowMoisture', enabled)}
        />
        <ToggleRow
          divider
          icon="thermometer-alert"
          label="High temperature alerts"
          enabled={settings.notifications.highTemperature}
          onChange={(enabled) => setNotification('highTemperature', enabled)}
        />
        <ToggleRow
          divider
          icon="wifi-off"
          label="Device connectivity"
          enabled={settings.notifications.connectivity}
          onChange={(enabled) => setNotification('connectivity', enabled)}
        />
      </Card>

      {(setSimulated || setDeviceOnline) && (
        <>
          <SectionTitle title="Data source & demo mode" meta={system.simulated ? 'Simulated ESP32' : 'Live ESP32'} />
          <Card style={styles.group}>
            {setSimulated && (
              <ToggleRow
                icon="flask-outline"
                label="Use simulated demo data"
                description="Turn on for simulated cloud demo readings, or turn off for live ESP32 moisture data."
                enabled={system.simulated}
                onChange={(simulated) =>
                  setSimulated(simulated).catch((error) => showAlert('Could not switch data source', errorMessage(error)))
                }
              />
            )}
            {setDeviceOnline && system.simulated && (
              <ToggleRow
                divider={Boolean(setSimulated)}
                icon="access-point-network-off"
                label="Simulate Wi-Fi loss"
                description="Preview how the app behaves when the ESP32 goes offline."
                enabled={!system.online}
                onChange={(offline) => setDeviceOnline(!offline)}
              />
            )}
          </Card>
        </>
      )}

      <SectionTitle title="About" meta={`Version ${Constants.expoConfig?.version ?? APP_VERSION}`} />
      <Card style={styles.group}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: aboutOpen }}
          onPress={() => setAboutOpen((open) => !open)}
          style={styles.aboutHeader}>
          <View style={styles.aboutBubble}>
            <MaterialCommunityIcons name="sprout" size={19} color={colors.primary} />
          </View>
          <Text style={styles.aboutTitle}>About MOISTRAK</Text>
          <MaterialCommunityIcons name={aboutOpen ? 'chevron-up' : 'chevron-down'} size={22} color={colors.textMuted} />
        </Pressable>
        {aboutOpen && (
          <View style={styles.about}>
            <Text style={styles.aboutBody}>
              Real-time soil moisture, temperature, pH and NPK monitoring with ESP32-based, threshold-controlled automatic
              irrigation for efficient water management.
            </Text>
            <Text style={styles.aboutHeading}>Limitations</Text>
            {LIMITATIONS.map((item) => (
              <View key={item} style={styles.bullet}>
                <View style={styles.bulletDot} />
                <Text style={[styles.aboutBody, styles.bulletText]}>{item}</Text>
              </View>
            ))}
          </View>
        )}
        <AppUpdateRow />
      </Card>

      <Button
        title="Log out"
        variant="danger"
        emphasized
        labelStyle={styles.logoutLabel}
        onPress={() => confirmAction('Log out?', 'You will need to sign in again to monitor your garden.', 'Log out', signOut)}
        style={styles.logout}
      />

      {editingProfile && <EditProfileSheet onClose={() => setEditingProfile(false)} />}
      {changingPassword && <ChangePasswordSheet onClose={() => setChangingPassword(false)} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginTop: spacing.xxl,
  },
  editProfileBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  pressed: {
    opacity: 0.78,
  },
  profileCopy: {
    flex: 1,
  },
  profileName: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.text,
  },
  profileEmail: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 19,
    color: colors.textMuted,
  },
  group: {
    paddingVertical: spacing.xs,
  },
  modeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  modePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
  },
  modePillActive: {
    backgroundColor: colors.primary,
  },
  modePillText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.primary,
  },
  modePillTextActive: {
    color: colors.white,
  },
  valuePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  valuePillText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primary,
  },
  slider: {
    height: 40,
    marginBottom: spacing.sm,
  },
  aboutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  aboutBubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  aboutTitle: {
    flex: 1,
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    color: colors.text,
  },
  about: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  aboutHeading: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 14,
    color: colors.primary,
    marginTop: spacing.xs,
  },
  aboutBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: '#444444',
  },
  bullet: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
    backgroundColor: colors.accent,
  },
  bulletText: {
    flex: 1,
  },
  logout: {
    marginTop: spacing.xxl + spacing.sm,
  },
  logoutLabel: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 2,
  },
});
