// Generated from the live Supabase schema (Supabase MCP `generate_typescript_types`), trimmed to
// the parts the API uses. Regenerate after schema changes:
//   npx supabase gen types typescript --project-id twmdytjqchiifotbgjht

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Relationship = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '14.5';
  };
  public: {
    Tables: {
      devices: {
        Row: {
          created_at: string;
          demo_offline: boolean;
          firmware_version: string;
          id: string;
          ip_address: unknown;
          last_seen_at: string | null;
          live_channels: number[];
          name: string;
          online: boolean;
          simulated: boolean;
          timezone: string;
          updated_at: string;
          user_id: string;
          wifi_rssi: number | null;
          wifi_ssid: string | null;
        };
        Insert: {
          created_at?: string;
          demo_offline?: boolean;
          firmware_version?: string;
          id?: string;
          ip_address?: unknown;
          last_seen_at?: string | null;
          live_channels?: number[];
          name?: string;
          online?: boolean;
          simulated?: boolean;
          timezone?: string;
          updated_at?: string;
          user_id: string;
          wifi_rssi?: number | null;
          wifi_ssid?: string | null;
        };
        Update: {
          created_at?: string;
          demo_offline?: boolean;
          firmware_version?: string;
          id?: string;
          ip_address?: unknown;
          last_seen_at?: string | null;
          live_channels?: number[];
          name?: string;
          online?: boolean;
          simulated?: boolean;
          timezone?: string;
          updated_at?: string;
          user_id?: string;
          wifi_rssi?: number | null;
          wifi_ssid?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          created_at: string;
          id: number;
          kind: string;
          message: string;
          read_at: string | null;
          title: string;
          user_id: string;
          zone_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: never;
          kind: string;
          message: string;
          read_at?: string | null;
          title: string;
          user_id: string;
          zone_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: never;
          kind?: string;
          message?: string;
          read_at?: string | null;
          title?: string;
          user_id?: string;
          zone_id?: string | null;
        };
        Relationships: [Relationship];
      };
      profiles: {
        Row: { avatar_url: string | null; created_at: string; id: string; name: string; updated_at: string };
        Insert: { avatar_url?: string | null; created_at?: string; id: string; name: string; updated_at?: string };
        Update: { avatar_url?: string | null; created_at?: string; id?: string; name?: string; updated_at?: string };
        Relationships: [];
      };
      sensor_readings: {
        Row: {
          flow_rate_lpm: number | null;
          id: number;
          moisture: number;
          nitrogen: number | null;
          ph: number | null;
          phosphorus: number | null;
          potassium: number | null;
          recorded_at: string;
          temperature: number;
          user_id: string;
          zone_id: string;
        };
        Insert: {
          flow_rate_lpm?: number | null;
          id?: never;
          moisture: number;
          nitrogen?: number | null;
          ph?: number | null;
          phosphorus?: number | null;
          potassium?: number | null;
          recorded_at: string;
          temperature: number;
          user_id: string;
          zone_id: string;
        };
        Update: {
          flow_rate_lpm?: number | null;
          id?: never;
          moisture?: number;
          nitrogen?: number | null;
          ph?: number | null;
          phosphorus?: number | null;
          potassium?: number | null;
          recorded_at?: string;
          temperature?: number;
          user_id?: string;
          zone_id?: string;
        };
        Relationships: [Relationship];
      };
      user_settings: {
        Row: {
          default_threshold: number;
          dynamic_threshold: boolean;
          irrigation_mode: string;
          manual_pump_on: boolean;
          notify_connectivity: boolean;
          notify_high_temperature: boolean;
          notify_irrigation: boolean;
          notify_low_moisture: boolean;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          default_threshold?: number;
          dynamic_threshold?: boolean;
          irrigation_mode?: string;
          manual_pump_on?: boolean;
          notify_connectivity?: boolean;
          notify_high_temperature?: boolean;
          notify_irrigation?: boolean;
          notify_low_moisture?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          default_threshold?: number;
          dynamic_threshold?: boolean;
          irrigation_mode?: string;
          manual_pump_on?: boolean;
          notify_connectivity?: boolean;
          notify_high_temperature?: boolean;
          notify_irrigation?: boolean;
          notify_low_moisture?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      watering_events: {
        Row: {
          created_at: string;
          duration_sec: number;
          ended_at: string;
          id: number;
          moisture_after: number;
          moisture_before: number;
          record_no: number;
          started_at: string;
          user_id: string;
          water_used_l: number;
          zone_id: string;
          zone_name: string;
        };
        Insert: {
          created_at?: string;
          duration_sec: number;
          ended_at: string;
          id?: never;
          moisture_after: number;
          moisture_before: number;
          record_no: number;
          started_at: string;
          user_id: string;
          water_used_l: number;
          zone_id: string;
          zone_name: string;
        };
        Update: {
          created_at?: string;
          duration_sec?: number;
          ended_at?: string;
          id?: never;
          moisture_after?: number;
          moisture_before?: number;
          record_no?: number;
          started_at?: string;
          user_id?: string;
          water_used_l?: number;
          zone_id?: string;
          zone_name?: string;
        };
        Relationships: [Relationship];
      };
      zones: {
        Row: {
          base_threshold: number;
          created_at: string;
          device_id: string;
          effective_threshold: number;
          flow_rate_lpm: number;
          id: string;
          image: string;
          label: string | null;
          last_reading_at: string;
          last_watered_at: string | null;
          moisture: number;
          name: string;
          nitrogen: number;
          ph: number;
          phosphorus: number;
          plant: string;
          position: number;
          potassium: number;
          pump_since: string | null;
          pump_state: string;
          sensor_channel: number;
          temperature: number;
          updated_at: string;
          user_id: string;
          water_used_today_l: number;
        };
        Insert: {
          base_threshold: number;
          created_at?: string;
          device_id: string;
          effective_threshold: number;
          flow_rate_lpm?: number;
          id?: string;
          image: string;
          label?: string | null;
          last_reading_at?: string;
          last_watered_at?: string | null;
          moisture: number;
          name: string;
          nitrogen?: number;
          ph?: number;
          phosphorus?: number;
          plant: string;
          position: number;
          potassium?: number;
          pump_since?: string | null;
          pump_state?: string;
          sensor_channel: number;
          temperature: number;
          updated_at?: string;
          user_id: string;
          water_used_today_l?: number;
        };
        Update: {
          base_threshold?: number;
          created_at?: string;
          device_id?: string;
          effective_threshold?: number;
          flow_rate_lpm?: number;
          id?: string;
          image?: string;
          label?: string | null;
          last_reading_at?: string;
          last_watered_at?: string | null;
          moisture?: number;
          name?: string;
          nitrogen?: number;
          ph?: number;
          phosphorus?: number;
          plant?: string;
          position?: number;
          potassium?: number;
          pump_since?: string | null;
          pump_state?: string;
          sensor_channel?: number;
          temperature?: number;
          updated_at?: string;
          user_id?: string;
          water_used_today_l?: number;
        };
        Relationships: [Relationship];
      };
    };
    Views: {
      zone_trends: {
        Row: { bucket: string | null; moisture: number | null; zone_id: string | null };
        Relationships: [Relationship];
      };
    };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicSchema = Database['public'];

export type Tables<T extends keyof (PublicSchema['Tables'] & PublicSchema['Views'])> =
  (PublicSchema['Tables'] & PublicSchema['Views'])[T] extends { Row: infer R } ? R : never;
