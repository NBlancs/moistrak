import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Slider from '@react-native-community/slider';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MoistureScale } from '@/components/charts/moisture-scale';
import { MoistureHero } from '@/components/dashboard/moisture-hero';
import { StatTile } from '@/components/dashboard/stat-tile';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SectionTitle } from '@/components/ui/section-title';
import { StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { ZoneFormSheet } from '@/components/zones/add-zone-sheet';
import { SoilNutrientsGrid } from '@/components/zones/soil-nutrients-card';
import { resolvePlantImage } from '@/constants/plant-images';
import { useNow } from '@/hooks/use-now';
import { useTabBarInset } from '@/hooks/use-tab-bar-inset';
import { errorMessage } from '@/services';
import { useMoistrak, useZone } from '@/store/moistrak-provider';
import { colors, fonts, shadow, spacing } from '@/theme';
import { confirmAction, showAlert } from '@/utils/alert';
import { formatDuration, formatFlowRate, formatLiters, formatPercent, formatTemperature, timeAgo } from '@/utils/format';
import { getMoistureBand, getTemperatureStatus, getZoneCondition } from '@/utils/moisture';

type SaveState = { state: 'idle' | 'saving' | 'saved' } | { state: 'error'; message: string };

const MIN_THRESHOLD = 10;
const MAX_THRESHOLD = 80;

/** Figma 7 — plant / zone detail with the moisture threshold control. */
export default function ZoneDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const zone = useZone(id);
  const { system, updateThreshold, deleteZone } = useMoistrak();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const { height } = useWindowDimensions();
  const now = useNow(5000);
  const [draft, setDraft] = useState<number | null>(null);
  const [save, setSave] = useState<SaveState>({ state: 'idle' });
  const [sliderKey, setSliderKey] = useState(0);
  const [editing, setEditing] = useState(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/zones'));

  if (!zone) {
    return (
      <View style={[styles.missing, { paddingTop: insets.top + spacing.xxl }]}>
        <Text variant="heading">Zone not found</Text>
        <Text variant="caption">It may have been removed.</Text>
        <Button title="Back to zones" onPress={back} style={styles.missingButton} />
      </View>
    );
  }

  const heroHeight = Math.round(height * 0.42);
  const condition = getZoneCondition(zone);
  const running = zone.pump.state === 'running';
  const temperature = getTemperatureStatus(zone.temperature);
  const heatAdjustment = zone.effectiveThreshold - zone.baseThreshold;
  const threshold = draft ?? zone.baseThreshold;
  const online = system?.online ?? false;
  const isLiveChannel = Boolean(!system?.simulated && system?.liveChannels.includes(zone.sensorChannel));

  const commitThreshold = async (value: number) => {
    const next = Math.round(value);
    if (next === zone.baseThreshold) {
      setDraft(null);
      return;
    }
    setDraft(next);
    setSave({ state: 'saving' });
    try {
      await updateThreshold(zone.id, next);
      setSave({ state: 'saved' });
    } catch (error) {
      setSave({ state: 'error', message: errorMessage(error) });
      setSliderKey((key) => key + 1); // snap the slider back to the saved value
    } finally {
      setDraft(null);
    }
  };

  const pumpCaption = running
    ? zone.pump.since
      ? formatDuration((now - Date.parse(zone.pump.since)) / 1000)
      : 'Now'
    : condition === 'below_threshold'
      ? 'Starting soon'
      : 'Soil adequate';

  return (
    <View style={styles.root}>
      <Image source={resolvePlantImage(zone.image)} style={[styles.hero, { height: heroHeight }]} contentFit="cover" />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: heroHeight - 32 }]} showsVerticalScrollIndicator={false}>
        <View style={[styles.sheet, { paddingBottom: tabBarInset + spacing.xl }]}>
          <View style={styles.handle} />

          <View style={styles.titleRow}>
            <View style={styles.titleCopy}>
              <Text style={styles.overline}>
                {zone.label} · Sensor CH {zone.sensorChannel}
                {isLiveChannel ? ' · ESP32 LIVE' : ''}
              </Text>
              <Text style={styles.plant} accessibilityRole="header">
                {zone.plant}
              </Text>
              <Text style={styles.meta}>{zone.name}</Text>
            </View>
            {condition === 'below_threshold' ? (
              <StatusChip tone="danger" label="Needs water" />
            ) : condition === 'watering' ? (
              <StatusChip tone="info" label="Watering" />
            ) : (
              <StatusChip label="Healthy" />
            )}
          </View>

          <View style={styles.heroCard}>
            <MoistureHero zone={zone} />
          </View>

          <SectionTitle title="Moisture scale" meta={getMoistureBand(zone.moisture).label} />
          <Card>
            <MoistureScale value={zone.moisture} />
          </Card>

          <SectionTitle title="Readings" meta={`Updated ${timeAgo(zone.lastReadingAt, now)}`} />
          <View style={styles.grid}>
            <View style={styles.gridRow}>
              <StatTile
                icon="thermometer"
                value={formatTemperature(zone.temperature)}
                label="Temperature"
                status={heatAdjustment > 0 ? `${temperature.label} · +${heatAdjustment}%` : `${temperature.label} range`}
                tone={temperature.good ? 'good' : 'warning'}
              />
              <StatTile
                icon="history"
                value={running ? 'Now' : timeAgo(zone.lastWateredAt, now)}
                label="Last watered"
                status="Auto — relay"
              />
            </View>
            <View style={styles.gridRow}>
              <StatTile
                icon="cup-water"
                value={formatLiters(zone.waterUsedTodayL)}
                label="Water used"
                status={zone.flowRateLpm > 0 ? `${formatFlowRate(zone.flowRateLpm)} live` : 'Today · 0.0 L/min'}
                tone="info"
              />
              <StatTile
                icon={running ? 'water-pump' : 'water-pump-off'}
                value={running ? 'On' : 'Off'}
                label="Pump status"
                status={pumpCaption}
                tone={running ? 'info' : 'neutral'}
              />
            </View>
          </View>

          <SectionTitle
            title="Soil pH & NPK"
            meta={isLiveChannel ? `ESP32 CH ${zone.sensorChannel} Live` : system?.simulated ? 'Simulated demo' : `Channel ${zone.sensorChannel}`}
          />
          <SoilNutrientsGrid zone={zone} />

          <SectionTitle title="Threshold" meta="Stored on the ESP32" />
          <Card>
            <View style={styles.thresholdHeader}>
              <View style={styles.thresholdCopy}>
                <Text style={styles.thresholdLabel}>Moisture threshold</Text>
                <Text style={styles.thresholdHint}>The pump starts below this level</Text>
              </View>
              <View style={styles.thresholdValue}>
                <Text style={styles.thresholdValueText}>{formatPercent(threshold)}</Text>
              </View>
            </View>
            <Slider
              key={sliderKey}
              accessibilityLabel="Moisture threshold"
              disabled={!online || save.state === 'saving'}
              minimumValue={MIN_THRESHOLD}
              maximumValue={MAX_THRESHOLD}
              step={1}
              value={zone.baseThreshold}
              onValueChange={(value) => setDraft(Math.round(value))}
              onSlidingComplete={commitThreshold}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor="#D5DDD8"
              thumbTintColor={colors.primary}
              style={styles.slider}
            />
            <View style={styles.sliderLabels}>
              <Text style={styles.sliderLabel}>{MIN_THRESHOLD}% · drier</Text>
              <Text style={styles.sliderLabel}>wetter · {MAX_THRESHOLD}%</Text>
            </View>
            <Text style={styles.thresholdHelp}>
              {online
                ? 'Saved on the ESP32, so watering continues even without Wi-Fi.'
                : 'Reconnect to the device to change the threshold. The ESP32 keeps using the saved value meanwhile.'}
            </Text>
            {(heatAdjustment > 0 || save.state !== 'idle') && (
              <View style={styles.saveRow}>
                {heatAdjustment > 0 && (
                  <StatusChip tone="warning" label={`In use: ${formatPercent(zone.effectiveThreshold)} (+${heatAdjustment}% heat)`} />
                )}
                <SaveStatus save={save} />
              </View>
            )}
          </Card>

          <Button
            title="View watering history"
            variant="secondary"
            onPress={() => router.navigate({ pathname: '/history', params: { zone: zone.id } })}
            style={styles.historyButton}
          />
          <Button
            title="Remove zone"
            variant="danger"
            onPress={() =>
              confirmAction(
                `Remove ${zone.name}?`,
                `This deletes ${zone.label} (CH ${zone.sensorChannel}) and its watering history.`,
                'Remove',
                () => {
                  deleteZone(zone.id)
                    .then(back)
                    .catch((error) => showAlert('Could not remove zone', errorMessage(error)));
                },
              )
            }
            style={styles.deleteButton}
          />
        </View>
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={back}
        style={({ pressed }) => [styles.back, { top: insets.top + spacing.sm }, pressed && styles.pressed]}>
        <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Edit zone"
        onPress={() => setEditing(true)}
        style={({ pressed }) => [styles.editFab, { top: insets.top + spacing.sm }, pressed && styles.pressed]}>
        <MaterialCommunityIcons name="pencil-outline" size={22} color={colors.primary} />
      </Pressable>

      {editing && (
        <ZoneFormSheet zone={zone} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />
      )}
    </View>
  );
}

function SaveStatus({ save }: { save: SaveState }) {
  switch (save.state) {
    case 'saving':
      return (
        <View style={styles.saveStatus}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.saveText}>Sending to ESP32…</Text>
        </View>
      );
    case 'saved':
      return (
        <View style={styles.saveStatus}>
          <MaterialCommunityIcons name="check-circle-outline" size={16} color={colors.primary} />
          <Text style={[styles.saveText, styles.saveTextDone]}>Saved to device</Text>
        </View>
      );
    case 'error':
      return <Text style={styles.saveError}>{save.message}</Text>;
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  hero: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  scroll: {
    flexGrow: 1,
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.md,
    boxShadow: '0px -8px 24px rgba(16, 35, 26, 0.10)',
  },
  handle: {
    alignSelf: 'center',
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D5DBD7',
    marginBottom: spacing.lg,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  titleCopy: {
    flex: 1,
  },
  overline: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.8,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  plant: {
    fontFamily: fonts.heading,
    fontSize: 36,
    lineHeight: 44,
    color: colors.primary,
  },
  meta: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 19,
    color: '#444444',
  },
  heroCard: {
    marginTop: spacing.xl,
  },
  grid: {
    gap: spacing.md,
  },
  gridRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  thresholdHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  thresholdCopy: {
    flex: 1,
  },
  thresholdLabel: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  thresholdHint: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  thresholdValue: {
    minWidth: 64,
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.primary,
  },
  thresholdValueText: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.white,
  },
  slider: {
    marginTop: spacing.md,
    height: 40,
  },
  sliderLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sliderLabel: {
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textMuted,
  },
  thresholdHelp: {
    marginTop: spacing.md,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: '#444444',
  },
  saveRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  saveStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saveText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  saveTextDone: {
    color: colors.primary,
  },
  saveError: {
    flexBasis: '100%',
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.dangerText,
  },
  historyButton: {
    marginTop: spacing.xxl,
  },
  deleteButton: {
    marginTop: spacing.md,
  },
  back: {
    position: 'absolute',
    left: spacing.lg,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  editFab: {
    position: 'absolute',
    right: spacing.lg,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  pressed: {
    opacity: 0.75,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    padding: spacing.xxl,
  },
  missingButton: {
    marginTop: spacing.lg,
  },
});
