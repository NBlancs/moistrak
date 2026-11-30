import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { ComponentStatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { colors, fonts, spacing } from '@/theme';
import type { ComponentStatus, SystemStatus } from '@/types/domain';

type Row = {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  detail: string;
  status: ComponentStatus;
};

/** ESP32 / data logging / relay status (Figma 5, bottom card). */
export function SystemStatusCard({ system, compact = false }: { system: SystemStatus; compact?: boolean }) {
  const rows: Row[] = [
    { icon: 'chip', label: 'ESP32 Controller', detail: `Firmware ${system.firmwareVersion}`, status: system.components.controller },
    { icon: 'database-outline', label: 'Data Logging', detail: 'Readings & watering records', status: system.components.dataLogging },
    { icon: 'electric-switch', label: 'Relay Module', detail: 'Switches the water pump', status: system.components.relay },
  ];

  return (
    <Card style={styles.card}>
      {(compact ? rows.slice(0, 1) : rows).map((row, index) => (
        <View key={row.label} style={[styles.row, index > 0 && styles.divider]}>
          <View style={[styles.bubble, row.status === 'offline' && styles.bubbleOffline]}>
            <MaterialCommunityIcons name={row.icon} size={20} color={row.status === 'offline' ? colors.dangerText : colors.primary} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.label}>{row.label}</Text>
            <Text style={styles.detail}>{row.detail}</Text>
          </View>
          <ComponentStatusChip status={row.status} />
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  bubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  bubbleOffline: {
    backgroundColor: colors.dangerSoft,
  },
  copy: {
    flex: 1,
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  detail: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
  },
});
