import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PageHeader } from '@/components/page-header';
import { Screen } from '@/components/screen';
import { SectionTitle } from '@/components/ui/section-title';
import { StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { AddZoneSheet, ZoneFormSheet } from '@/components/zones/add-zone-sheet';
import { SystemStatusCard } from '@/components/zones/system-status-card';
import { ZoneCard } from '@/components/zones/zone-card';
import { PLANT_IMAGES } from '@/constants/plant-images';
import { useNow } from '@/hooks/use-now';
import { errorMessage } from '@/services';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors, fonts, spacing } from '@/theme';
import type { Zone } from '@/types/domain';
import { confirmAction, showAlert } from '@/utils/alert';
import { getZoneCondition } from '@/utils/moisture';

/** Figma 5 — Zone Monitor (Plants tab). */
export default function ZoneMonitorScreen() {
  const { zones, system, deleteZone } = useMoistrak();
  const now = useNow(30_000);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Zone | null>(null);
  const needsWater = zones.filter((zone) => getZoneCondition(zone) === 'below_threshold').length;

  const openZone = (id: string) => router.push({ pathname: '/zones/[id]', params: { id } });

  const confirmDelete = (zone: Zone) => {
    confirmAction(
      `Remove ${zone.name}?`,
      `This deletes ${zone.label} (CH ${zone.sensorChannel}) and its watering history.`,
      'Remove',
      () => {
        deleteZone(zone.id).catch((error) => showAlert('Could not remove zone', errorMessage(error)));
      },
    );
  };

  return (
    <Screen refreshable>
      <PageHeader
        title="Zone Monitor"
        eyebrow={`${zones.length} active ${zones.length === 1 ? 'zone' : 'zones'}`}
        photo={PLANT_IMAGES.seedlings}
        status={
          needsWater > 0 ? (
            <StatusChip tone="danger" label={`${needsWater} ${needsWater === 1 ? 'zone needs' : 'zones need'} water`} />
          ) : (
            <StatusChip label="All zones healthy" />
          )
        }
      />

      <SectionTitle
        first
        title="All zones"
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add zone"
            hitSlop={8}
            onPress={() => setAdding(true)}
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="plus" size={18} color="#333333" />
            <Text style={styles.addLabel}>Add zone</Text>
          </Pressable>
        }
      />

      <View style={styles.list}>
        {zones.map((zone) => (
          <ZoneCard
            key={zone.id}
            zone={zone}
            now={now}
            liveChannel={Boolean(!system?.simulated && system?.liveChannels.includes(zone.sensorChannel))}
            onPress={() => openZone(zone.id)}
            onEdit={() => setEditing(zone)}
            onDelete={() => confirmDelete(zone)}
          />
        ))}
        {zones.length === 0 && (
          <Text variant="caption" style={styles.empty}>
            No zones yet. Tap “Add zone” to connect your first soil sensor.
          </Text>
        )}
      </View>

      <SectionTitle title="System status" meta={system?.online ? `${system.wifi.ssid} · ${system.ipAddress}` : 'Offline'} />
      {system && <SystemStatusCard system={system} />}

      {adding && (
        <AddZoneSheet
          onClose={() => setAdding(false)}
          onCreated={(zone) => {
            setAdding(false);
            openZone(zone.id);
          }}
        />
      )}

      {editing && (
        <ZoneFormSheet
          zone={editing}
          onClose={() => setEditing(null)}
          onSaved={() => setEditing(null)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.inputBorder,
  },
  addLabel: {
    fontFamily: fonts.button,
    fontSize: 13,
    lineHeight: 18,
    color: '#333333',
  },
  pressed: {
    opacity: 0.7,
  },
  list: {
    gap: spacing.md,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
});
