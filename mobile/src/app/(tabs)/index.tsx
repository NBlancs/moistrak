import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TrendBars } from '@/components/charts/trend-bars';
import { IrrigationCard } from '@/components/dashboard/irrigation-card';
import { MoistureHero } from '@/components/dashboard/moisture-hero';
import { StatTile } from '@/components/dashboard/stat-tile';
import { PageHeader } from '@/components/page-header';
import { Screen } from '@/components/screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChipRow } from '@/components/ui/chip-row';
import { SectionTitle } from '@/components/ui/section-title';
import { StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { SoilNutrientsGrid } from '@/components/zones/soil-nutrients-card';
import { resolvePlantImage } from '@/constants/plant-images';
import { useNow } from '@/hooks/use-now';
import { useAuth } from '@/store/auth-provider';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors, fonts, spacing } from '@/theme';
import type { ZoneId } from '@/types/domain';
import { formatDuration, formatFlowRate, formatLiters, formatPh, formatTemperature, timeAgo } from '@/utils/format';
import { CONDITION_COLORS, getTemperatureStatus, getWifiQuality, getZoneCondition, isLiveEsp32Zone, pickDashboardZone } from '@/utils/moisture';

function greeting(now: number) {
  const hour = new Date(now).getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Home tab — styled after the Login screen: white canvas, blob photo, bold green type, pill controls. */
export default function DashboardScreen() {
  const { zones, trends, system, settings } = useMoistrak();
  const { session } = useAuth();
  const now = useNow(5000);
  const [selectedId, setSelectedId] = useState<ZoneId | null>(null);
  const zone = pickDashboardZone(zones, selectedId, system);
  const firstName = session?.user.name.split(' ')[0] ?? 'there';

  const header = (
    <PageHeader
      title="Dashboard"
      eyebrow={`${greeting(now)}, ${firstName}`}
      photo={resolvePlantImage(zone?.image ?? 'mango')}
      photoKey={zone?.id}
      status={
        system &&
        (system.online ? (
          <StatusChip label={`Live · updated ${timeAgo(zone?.lastReadingAt ?? system.lastSyncAt, now)}`} />
        ) : (
          <StatusChip tone="neutral" label={`Offline · last update ${timeAgo(system.lastSyncAt, now)}`} />
        ))
      }
    />
  );

  if (!zone || !system) {
    return (
      <Screen>
        {header}
        <Card style={styles.empty}>
          <Text style={styles.emptyTitle}>No zones yet</Text>
          <Text style={styles.emptyBody}>Add your first plant zone to start monitoring soil moisture.</Text>
          <Button title="Add a zone" emphasized onPress={() => router.navigate('/zones')} labelStyle={styles.ctaLabel} />
        </Card>
      </Screen>
    );
  }

  const temperature = getTemperatureStatus(zone.temperature);
  const running = zone.pump.state === 'running';
  const wifi = getWifiQuality(system.wifi.rssi);
  const isLiveZone = isLiveEsp32Zone(zone, system);

  return (
    <Screen refreshable>
      {header}

      {zones.length > 1 && (
        <View style={styles.chips}>
          <ChipRow
            variant="outlined"
            options={zones.map((item) => {
              const live = isLiveEsp32Zone(item, system);
              return {
                key: item.id,
                label: `${item.label} · ${item.plant}${live ? ' · Live' : ''}`,
                dot: CONDITION_COLORS[getZoneCondition(item)],
              };
            })}
            selected={zone.id}
            onSelect={setSelectedId}
          />
        </View>
      )}

      <MoistureHero zone={zone} />

      <View style={styles.tiles}>
        <StatTile
          icon="thermometer"
          value={formatTemperature(zone.temperature)}
          label="Soil temp"
          status={temperature.label}
          tone={temperature.good ? 'good' : 'warning'}
        />
        <StatTile
          icon={running ? 'water-pump' : 'water-pump-off'}
          value={running ? 'Running' : 'Idle'}
          label="Water pump"
          status={
            running && zone.pump.since
              ? formatDuration((now - Date.parse(zone.pump.since)) / 1000)
              : settings?.irrigationMode === 'manual'
                ? 'Manual mode'
                : 'Auto standby'
          }
          tone={running ? 'info' : 'neutral'}
        />
        <StatTile
          icon={system.online ? 'wifi' : 'wifi-off'}
          value={system.online ? wifi.label : 'Offline'}
          label="Wi-Fi"
          status={system.online ? `${system.wifi.rssi} dBm` : 'Runs locally'}
          tone={system.online ? 'good' : 'danger'}
        />
      </View>

      <View style={styles.flowTiles}>
        <StatTile
          icon="waves-arrow-right"
          value={formatFlowRate(zone.flowRateLpm)}
          label="Water flow"
          status={zone.flowRateLpm > 0 ? 'FS300A active' : 'No flow'}
          tone={zone.flowRateLpm > 0 ? 'info' : 'neutral'}
        />
        <StatTile
          icon="cup-water"
          value={formatLiters(zone.waterUsedTodayL)}
          label="Water used"
          status={settings?.irrigationMode === 'manual' ? 'Today · Manual' : 'Today · Auto'}
          tone="info"
        />
      </View>

      <SectionTitle
        title="Soil pH & NPK"
        meta={
          isLiveZone
            ? `pH ${formatPh(zone.ph)} · ESP32 CH ${zone.sensorChannel} Live`
            : system.simulated
              ? `pH ${formatPh(zone.ph)} · Simulated demo`
              : `pH ${formatPh(zone.ph)} · CH ${zone.sensorChannel} (inactive)`
        }
      />
      <SoilNutrientsGrid zone={zone} />

      <SectionTitle title="Moisture trend" meta="Last 6 hours" />
      <Card>
        <TrendBars points={trends[zone.id] ?? []} threshold={zone.effectiveThreshold} />
      </Card>

      <SectionTitle title="Irrigation" meta={`${zone.label} · Sensor CH ${zone.sensorChannel}`} />
      <IrrigationCard
        zone={zone}
        dynamicThreshold={settings?.dynamicThreshold ?? false}
        now={now}
        onOpenPlant={() => router.navigate({ pathname: '/zones/[id]', params: { id: zone.id } })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: {
    marginTop: spacing.xxl,
    marginBottom: spacing.xl,
    marginHorizontal: -spacing.screen,
    paddingLeft: spacing.screen,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  flowTiles: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  empty: {
    marginTop: spacing.xxl,
    gap: spacing.md,
  },
  emptyTitle: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 17,
    color: colors.text,
  },
  emptyBody: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  ctaLabel: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 2,
  },
});
