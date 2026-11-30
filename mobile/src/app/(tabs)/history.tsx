import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { StatTile } from '@/components/dashboard/stat-tile';
import { RecordCard } from '@/components/history/record-card';
import { PageHeader } from '@/components/page-header';
import { Screen } from '@/components/screen';
import { ChipRow } from '@/components/ui/chip-row';
import { SectionTitle } from '@/components/ui/section-title';
import { StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { SystemStatusCard } from '@/components/zones/system-status-card';
import { PLANT_IMAGES } from '@/constants/plant-images';
import { useNow } from '@/hooks/use-now';
import { useTabBarInset } from '@/hooks/use-tab-bar-inset';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors, fonts, spacing } from '@/theme';
import type { WateringEvent } from '@/types/domain';
import { formatLiters, timeAgo } from '@/utils/format';

const ALL = 'all';
const PAGE_SIZE = 10;

/** Figma 6 — Watering History. */
export default function HistoryScreen() {
  const { history, zones, system, status, reload } = useMoistrak();
  const tabBarInset = useTabBarInset();
  const now = useNow(30_000);
  const listRef = useRef<FlatList<WateringEvent>>(null);
  const params = useLocalSearchParams<{ zone?: string }>();
  const [filter, setFilter] = useState<string>(params.zone ?? ALL);
  const [lastParam, setLastParam] = useState(params.zone);
  const [page, setPage] = useState(1);

  // Arriving from a plant's "View watering history" link preselects that zone.
  if (params.zone !== lastParam) {
    setLastParam(params.zone);
    if (params.zone) {
      setFilter(params.zone);
      setPage(1);
    }
  }

  const events = filter === ALL ? history : history.filter((event) => event.zoneId === filter);
  const totalPages = Math.max(1, Math.ceil(events.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  if (currentPage !== page) setPage(currentPage);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedEvents = events.slice(startIndex, startIndex + PAGE_SIZE);

  const totalWater = events.reduce((sum, event) => sum + event.waterUsedL, 0);
  const averageMinutes = events.length ? events.reduce((sum, event) => sum + event.durationSec, 0) / events.length / 60 : 0;
  const latest = history[0];
  const filterName = zones.find((zone) => zone.id === filter)?.name;

  const goToPage = (next: number) => {
    const clamped = Math.max(1, Math.min(totalPages, next));
    setPage(clamped);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const selectFilter = (nextFilter: string) => {
    setFilter(nextFilter);
    setPage(1);
  };

  const header = (
    <View>
      <PageHeader
        title="Watering History"
        eyebrow="Irrigation records"
        photo={PLANT_IMAGES.strawberry}
        status={
          latest ? (
            <StatusChip label={`Last watered ${timeAgo(latest.endedAt, now)}`} />
          ) : (
            <StatusChip tone="neutral" label="No watering yet" />
          )
        }
      />

      <View style={styles.summary}>
        <StatTile icon="calendar-check-outline" value={String(events.length)} label="Total events" />
        <StatTile icon="timer-outline" value={`${averageMinutes.toFixed(1)} min`} label="Avg duration" tone="warning" />
        <StatTile icon="cup-water" value={formatLiters(totalWater)} label="Total water" tone="info" />
      </View>

      <View style={styles.chips}>
        <ChipRow
          variant="outlined"
          options={[{ key: ALL, label: 'All zones' }, ...zones.map((zone) => ({ key: zone.id, label: `${zone.label} · ${zone.plant}` }))]}
          selected={filter}
          onSelect={selectFilter}
        />
      </View>

      <SectionTitle
        title="Records"
        meta={`${events.length} ${events.length === 1 ? 'event' : 'events'}${filterName ? ` · ${filterName}` : ''}${totalPages > 1 ? ` · Page ${currentPage}/${totalPages}` : ''}`}
      />
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        ref={listRef}
        data={pagedEvents}
        keyExtractor={(event) => event.id}
        renderItem={({ item }) => <RecordCard event={item} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Text variant="caption" style={styles.empty}>
            No watering events recorded yet.
          </Text>
        }
        ListFooterComponent={
          <View>
            {totalPages > 1 && (
              <View style={styles.pagination}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous page"
                  disabled={currentPage <= 1}
                  onPress={() => goToPage(currentPage - 1)}
                  style={({ pressed }) => [
                    styles.pageButton,
                    currentPage <= 1 && styles.pageButtonDisabled,
                    pressed && currentPage > 1 && styles.pressed,
                  ]}>
                  <MaterialCommunityIcons
                    name="chevron-left"
                    size={18}
                    color={currentPage <= 1 ? colors.textMuted : colors.primary}
                  />
                  <Text style={[styles.pageButtonText, currentPage <= 1 && styles.pageButtonTextDisabled]}>Prev</Text>
                </Pressable>

                <View style={styles.pageInfo}>
                  <Text style={styles.pageTitle}>
                    Page {currentPage} of {totalPages}
                  </Text>
                  <Text style={styles.pageRange}>
                    {startIndex + 1}–{startIndex + pagedEvents.length} of {events.length}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next page"
                  disabled={currentPage >= totalPages}
                  onPress={() => goToPage(currentPage + 1)}
                  style={({ pressed }) => [
                    styles.pageButton,
                    currentPage >= totalPages && styles.pageButtonDisabled,
                    pressed && currentPage < totalPages && styles.pressed,
                  ]}>
                  <Text style={[styles.pageButtonText, currentPage >= totalPages && styles.pageButtonTextDisabled]}>Next</Text>
                  <MaterialCommunityIcons
                    name="chevron-right"
                    size={18}
                    color={currentPage >= totalPages ? colors.textMuted : colors.primary}
                  />
                </Pressable>
              </View>
            )}
            {system && (
              <View>
                <SectionTitle title="Device" meta="Logs every watering event" />
                <SystemStatusCard system={system} compact />
              </View>
            )}
          </View>
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarInset + spacing.xxl }]}
        refreshControl={<RefreshControl refreshing={status === 'loading'} onRefresh={reload} tintColor={colors.primary} colors={[colors.primary]} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.screen,
  },
  summary: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xxl,
  },
  chips: {
    marginTop: spacing.xl,
    marginHorizontal: -spacing.screen,
    paddingLeft: spacing.screen,
  },
  separator: {
    height: spacing.md,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: spacing.xxl,
  },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.xl,
  },
  pageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.white,
  },
  pageButtonDisabled: {
    borderColor: colors.border,
    backgroundColor: '#F5F7F6',
  },
  pageButtonText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.primary,
  },
  pageButtonTextDisabled: {
    color: colors.textMuted,
  },
  pageInfo: {
    alignItems: 'center',
  },
  pageTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.text,
  },
  pageRange: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.75,
  },
});
