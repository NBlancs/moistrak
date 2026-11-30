import { StyleSheet, View } from 'react-native';

import { StatTile } from '@/components/dashboard/stat-tile';
import { spacing } from '@/theme';
import type { Zone } from '@/types/domain';
import { formatNutrient, formatPh } from '@/utils/format';
import { getNutrientStatus, getPhStatus } from '@/utils/moisture';

/** 2×2 grid displaying ESP32 Soil pH and N-P-K (Nitrogen, Phosphorus, Potassium) sensor readings. */
export function SoilNutrientsGrid({ zone }: { zone: Zone }) {
  const ph = getPhStatus(zone.ph);
  const nitrogen = getNutrientStatus('nitrogen', zone.nitrogen);
  const phosphorus = getNutrientStatus('phosphorus', zone.phosphorus);
  const potassium = getNutrientStatus('potassium', zone.potassium);

  return (
    <View style={styles.grid}>
      <View style={styles.row}>
        <StatTile icon="ph" value={formatPh(zone.ph)} label="Soil pH" status={ph.label} tone={ph.tone} />
        <StatTile
          icon="alpha-n-circle-outline"
          value={formatNutrient(zone.nitrogen)}
          label="Nitrogen (N)"
          status={nitrogen.label}
          tone={nitrogen.tone}
        />
      </View>
      <View style={styles.row}>
        <StatTile
          icon="alpha-p-circle-outline"
          value={formatNutrient(zone.phosphorus)}
          label="Phosphorus (P)"
          status={phosphorus.label}
          tone={phosphorus.tone}
        />
        <StatTile
          icon="alpha-k-circle-outline"
          value={formatNutrient(zone.potassium)}
          label="Potassium (K)"
          status={potassium.label}
          tone={potassium.tone}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
});
