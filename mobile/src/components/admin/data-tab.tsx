import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { PaginationBar } from '@/components/admin/pagination-bar';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { colors, fonts, radius, spacing } from '@/theme';
import type { AdminTableName, AdminTablePage } from '@/types/domain';

const TABLES: { id: AdminTableName; label: string }[] = [
  { id: 'zones', label: 'zones' },
  { id: 'devices', label: 'devices' },
  { id: 'profiles', label: 'profiles' },
  { id: 'sensor_readings', label: 'sensor_readings' },
  { id: 'watering_events', label: 'watering_events' },
  { id: 'notifications', label: 'notifications' },
  { id: 'user_settings', label: 'user_settings' },
];

type DataTabProps = {
  table: AdminTableName;
  page: AdminTablePage | null;
  loading: boolean;
  onSelectTable: (table: AdminTableName) => void;
  onPageChange: (offset: number) => void;
};

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Live Supabase table browser with pagination across all public schema tables. */
export function DataTab({ table, page, loading, onSelectTable, onPageChange }: DataTabProps) {
  const limit = page?.limit ?? 5;
  const offset = page?.offset ?? 0;
  const total = page?.total ?? 0;
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const startIndex = offset;
  const endIndex = Math.min(offset + (page?.rows.length ?? 0), total);

  return (
    <View style={styles.root}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tableTabs}>
        {TABLES.map((item) => {
          const active = item.id === table;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => onSelectTable(item.id)}
              style={({ pressed }) => [styles.tableChip, active && styles.tableChipActive, pressed && styles.pressed]}>
              <Text style={[styles.tableChipText, active && styles.tableChipTextActive]} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.summaryBar}>
        <Text style={styles.summaryTitle}>{table}</Text>
        <Text style={styles.summaryCount}>
          {total === 0 ? '0 rows' : `${offset + 1}–${Math.min(offset + limit, total)} of ${total} rows`}
        </Text>
      </View>

      {loading ? (
        <Card style={styles.center}>
          <ActivityIndicator color={colors.primary} />
          <Text variant="caption">Loading {table}…</Text>
        </Card>
      ) : !page || page.rows.length === 0 ? (
        <Card style={styles.center}>
          <Text variant="caption">No rows in {table}.</Text>
        </Card>
      ) : (
        page.rows.map((row, rowIndex) => {
          const entries = Object.entries(row);
          const rowKey = String(row.id ?? row.user_id ?? rowIndex);
          return (
            <Card key={rowKey} style={styles.rowCard}>
              {entries.map(([key, value], entryIndex) => (
                <View key={key} style={[styles.fieldRow, entryIndex > 0 && styles.fieldDivider]}>
                  <Text style={styles.fieldKey}>{key}</Text>
                  <Text style={styles.fieldValue} selectable>
                    {formatCell(value)}
                  </Text>
                </View>
              ))}
            </Card>
          );
        })
      )}

      <PaginationBar
        currentPage={currentPage}
        totalPages={totalPages}
        startIndex={startIndex}
        endIndex={endIndex}
        totalItems={total}
        disabled={loading}
        onPageChange={(nextPage) => onPageChange((nextPage - 1) * limit)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.md,
  },
  tableTabs: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  tableChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  tableChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  tableChipText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    color: colors.text,
  },
  tableChipTextActive: {
    color: colors.white,
  },
  pressed: {
    opacity: 0.78,
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
  },
  summaryTitle: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 15,
    color: colors.primary,
  },
  summaryCount: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.textMuted,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
  },
  rowCard: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  fieldRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: 6,
  },
  fieldDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  fieldKey: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    color: colors.textMuted,
    minWidth: 110,
  },
  fieldValue: {
    flex: 1,
    textAlign: 'right',
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.text,
  },
});
