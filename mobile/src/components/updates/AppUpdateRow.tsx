import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { colors, fonts, spacing } from '@/theme';
import { appUpdater, type UpdateService, type UpdateState } from '@/updates';

import { useUpdateState } from './AppUpdatePrompt';
import { requestUpdateSheet } from './updateMemory';

export const labelFor = (state: UpdateState): string => {
  switch (state.phase) {
    case 'checking':
      return 'Checking for updates…';
    case 'up-to-date':
      return `Up to date · v${state.currentVersion}`;
    case 'available':
      return `Update to v${state.version}`;
    case 'needs-install':
      return `v${state.version} available`;
    case 'downloading':
      return `Downloading v${state.version ?? ''} · ${state.percent ?? 0}%`.trim();
    case 'ready':
      return state.kind === 'apk' ? `Install v${state.version}` : `Restart for v${state.version}`;
    case 'error':
      return 'Update failed — tap to retry';
    default:
      return 'Check for updates';
  }
};

interface AppUpdateRowProps {
  service?: UpdateService;
  openSheet?: () => boolean;
}

/** Settings > About row showing update state and opening the in-app update sheet. */
export const AppUpdateRow: React.FC<AppUpdateRowProps> = ({
  service = appUpdater,
  openSheet = requestUpdateSheet,
}) => {
  const state = useUpdateState(service);
  const { phase } = state;
  const attention = phase === 'available' || phase === 'ready' || phase === 'needs-install';
  const busy = phase === 'checking' || phase === 'downloading';

  const handlePress = () => {
    if (!openSheet()) void service.check();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={labelFor(state)}
      accessibilityState={{ busy }}
      onPress={handlePress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      testID="app-update-row">
      <View style={[styles.bubble, attention && styles.bubbleAttention]}>
        <MaterialCommunityIcons
          name={attention ? 'download-circle-outline' : 'update'}
          size={19}
          color={attention ? colors.dangerText : colors.primary}
        />
      </View>
      <View style={styles.copy}>
        <Text style={[styles.label, attention && styles.attentionLabel]}>{labelFor(state)}</Text>
        <Text style={styles.caption}>
          {phase === 'downloading'
            ? `${state.percent ?? 0}% complete`
            : `GitHub Releases · v${state.currentVersion}`}
        </Text>
        {phase === 'downloading' && (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${state.percent ?? 0}%` }]} />
          </View>
        )}
      </View>
      {busy ? (
        <ActivityIndicator size="small" color={colors.textMuted} />
      ) : attention ? (
        <View style={styles.dot} />
      ) : (
        <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pressed: {
    opacity: 0.75,
  },
  bubble: {
    alignSelf: 'flex-start',
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  bubbleAttention: {
    backgroundColor: colors.dangerSoft,
  },
  copy: {
    flex: 1,
    gap: 2,
    minHeight: 36,
    justifyContent: 'center',
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    color: colors.text,
  },
  attentionLabel: {
    color: colors.dangerText,
  },
  caption: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.textMuted,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.track,
    overflow: 'hidden',
    marginTop: 4,
  },
  fill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger,
  },
});
