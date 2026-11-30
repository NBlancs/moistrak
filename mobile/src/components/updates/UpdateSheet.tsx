import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius, shadow, spacing } from '@/theme';
import type { UpdateService, UpdateState } from '@/updates';
import type { NetworkKind, WhatsNew } from '@/updates/updatePrompt';

import { ReleaseNotes } from './ReleaseNotes';
import { releaseSubtitle } from './releaseNotesMarkdown';

export { releaseSubtitle };

export type UpdateSheetMode = { mode: 'update' } | { mode: 'whats-new'; whatsNew: WhatsNew };

interface UpdateSheetProps {
  visible: boolean;
  sheet: UpdateSheetMode;
  service: UpdateService;
  state: UpdateState;
  network: NetworkKind | null;
  onClose: (later: boolean) => void;
  onApplying: (state: UpdateState) => void;
}

const megabytes = (bytes: number | null): string => (bytes ? `${Math.max(1, Math.round(bytes / 1024 / 1024))} MB` : '');

interface Action {
  label: string;
  onPress: () => void;
  testID: string;
}

export const UpdateSheet: React.FC<UpdateSheetProps> = ({
  visible,
  sheet,
  service,
  state,
  network,
  onClose,
  onApplying,
}) => {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [needsPermission, setNeedsPermission] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [continueAfterDownload, setContinueAfterDownload] = useState(false);

  const install = useCallback(async (): Promise<void> => {
    setNotice(null);
    onApplying(service.getState());
    const outcome = await service.install();
    if (outcome === 'needs-permission') setNeedsPermission(true);
    else if (outcome === 'installing') setNeedsPermission(false);
  }, [onApplying, service]);

  const restart = useCallback(async (): Promise<void> => {
    onApplying(service.getState());
    const after = await service.restart();
    if (after.message) setNotice(after.message);
  }, [onApplying, service]);

  useEffect(() => {
    if (!visible || !continueAfterDownload) return;
    const unsub = service.subscribe((next) => {
      if (next.phase !== 'ready') return;
      setContinueAfterDownload(false);
      if (next.kind === 'apk') void install();
      else void restart();
    });
    return unsub;
  }, [visible, continueAfterDownload, install, restart, service]);

  useEffect(() => {
    if (!visible || !needsPermission) return;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void service.canInstallApks().then((allowed) => {
        if (allowed) void install();
      });
    });
    return () => subscription.remove();
  }, [visible, needsPermission, install, service]);

  const closeLater = () => onClose(true);
  const closeNow = () => onClose(false);

  const updateNow = (): void => {
    setContinueAfterDownload(true);
    void service.download().then((after) => {
      if (after.phase !== 'ready') return;
      setContinueAfterDownload(false);
      if (after.kind === 'apk') void install();
      else void restart();
    });
  };

  let badge = '';
  let heading = '';
  let subtitle: string | null = null;
  let body: React.ReactNode = null;
  let primary: Action | null = null;
  let secondary: Action | null = null;
  let notes: string | null = null;
  let busy = false;
  let dismissAsLater = false;

  if (sheet.mode === 'whats-new') {
    badge = "What's new";
    heading = `MOISTRAK v${sheet.whatsNew.version} installed`;
    subtitle = releaseSubtitle(sheet.whatsNew.title, sheet.whatsNew.version);
    notes = sheet.whatsNew.notes;
    primary = { label: 'Got it', onPress: closeNow, testID: 'update-sheet-done' };
  } else {
    const version = state.version ? `MOISTRAK v${state.version}` : 'MOISTRAK';
    subtitle = releaseSubtitle(state.title, state.version);
    const onMobileData = network !== null && network.connected && !network.unmetered;
    notes = state.notes;

    switch (state.phase) {
      case 'checking':
      case 'idle':
        badge = 'Updates';
        heading = 'Checking for updates…';
        busy = true;
        notes = null;
        secondary = { label: 'Close', onPress: closeNow, testID: 'update-sheet-close' };
        break;
      case 'up-to-date':
        badge = 'Updates';
        heading = "You're up to date";
        body = (
          <Text style={styles.body}>
            {state.message ?? `MOISTRAK v${state.currentVersion} is the latest version.`}
          </Text>
        );
        primary = { label: 'Done', onPress: closeNow, testID: 'update-sheet-done' };
        break;
      case 'unsupported':
        badge = 'Updates';
        heading = 'Updates unavailable in this build';
        body = <Text style={styles.body}>{state.message}</Text>;
        primary = { label: 'Close', onPress: closeNow, testID: 'update-sheet-close' };
        break;
      case 'error':
        badge = 'Update error';
        heading = state.version ? `${version} did not finish` : 'Could not check for updates';
        body = <Text style={[styles.body, styles.errorText]}>{state.message}</Text>;
        primary = {
          label: 'Try again',
          onPress: () => void service.retry(),
          testID: 'update-sheet-retry',
        };
        secondary = { label: 'Close', onPress: closeNow, testID: 'update-sheet-close' };
        break;
      case 'needs-install':
        badge = 'Update available';
        heading = `${version} is available`;
        body = (
          <Text style={styles.body}>
            {state.reason ?? 'Download and install this release from GitHub.'}
          </Text>
        );
        primary = {
          label: 'Open release page',
          onPress: () => void Linking.openURL(state.releaseUrl).catch(() => undefined),
          testID: 'update-sheet-release-page',
        };
        secondary = { label: 'Later', onPress: closeLater, testID: 'update-sheet-later' };
        dismissAsLater = true;
        break;
      case 'available':
        badge = state.size ? `Update available · ${megabytes(state.size)}` : 'Update available';
        heading = `${version} is available`;
        body = (
          <Text style={styles.body}>
            {[
              `You have v${state.currentVersion}.`,
              state.kind === 'apk'
                ? 'This release updates the Android app package: MOISTRAK downloads and verifies it, then Android asks you to confirm.'
                : 'MOISTRAK downloads and verifies it, then restarts to apply the update.',
              onMobileData && state.size
                ? `You are on mobile data — download size is ${megabytes(state.size)}.`
                : null,
            ]
              .filter(Boolean)
              .join(' ')}
          </Text>
        );
        primary = { label: 'Update now', onPress: updateNow, testID: 'update-sheet-update' };
        secondary = { label: 'Later', onPress: closeLater, testID: 'update-sheet-later' };
        dismissAsLater = true;
        break;
      case 'downloading':
        badge = 'Downloading';
        heading = `Downloading ${version}`;
        body = (
          <View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${state.percent ?? 0}%` }]} />
            </View>
            <Text style={styles.caption}>
              {`${state.percent ?? 0}%${state.size ? ` of ${megabytes(state.size)}` : ''} · continues in background`}
            </Text>
          </View>
        );
        primary = { label: 'Hide', onPress: closeNow, testID: 'update-sheet-hide' };
        secondary = {
          label: 'Cancel download',
          onPress: () => {
            setContinueAfterDownload(false);
            service.cancel();
          },
          testID: 'update-sheet-cancel',
        };
        break;
      case 'ready':
        if (state.kind === 'apk') {
          badge = 'Ready to install';
          heading = `${version} is ready`;
          if (needsPermission) {
            body = (
              <Text style={styles.body}>
                Android asks once before an app can install updates. Enable “Allow from this source” for MOISTRAK, then return here.
              </Text>
            );
            primary = {
              label: 'Open settings',
              onPress: () => void service.openInstallPermissionSettings(),
              testID: 'update-sheet-permission',
            };
            secondary = { label: 'Not now', onPress: closeLater, testID: 'update-sheet-later' };
            dismissAsLater = true;
          } else if (state.installing) {
            busy = true;
            body = <Text style={styles.body}>Confirm the Android installer prompt when it appears.</Text>;
          } else {
            body = (
              <Text style={styles.body}>
                Downloaded and verified. Android will show its install confirmation next.
              </Text>
            );
            primary = { label: 'Install', onPress: () => void install(), testID: 'update-sheet-install' };
            secondary = { label: 'Later', onPress: closeLater, testID: 'update-sheet-later' };
            dismissAsLater = true;
          }
        } else {
          badge = 'Ready to apply';
          heading = `${version} is downloaded`;
          body = <Text style={styles.body}>Restart MOISTRAK to switch to the updated version.</Text>;
          primary = { label: 'Restart now', onPress: () => void restart(), testID: 'update-sheet-restart' };
          secondary = { label: 'Later', onPress: closeLater, testID: 'update-sheet-later' };
          dismissAsLater = true;
        }
        break;
    }
  }

  const handleDismiss = dismissAsLater ? closeLater : closeNow;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleDismiss}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />
        <View style={[styles.card, { maxHeight: Math.round(height * 0.82), marginBottom: Math.max(spacing.md, insets.bottom) }]}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <MaterialCommunityIcons name="download-circle-outline" size={15} color={colors.primary} />
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
            {busy && <ActivityIndicator size="small" color={colors.primary} />}
          </View>

          <Text style={styles.heading}>{heading}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

          {body}
          {notice || state.message ? (
            state.phase !== 'error' && state.phase !== 'unsupported' ? (
              <Text style={[styles.body, styles.errorText]}>{notice ?? state.message}</Text>
            ) : null
          ) : null}

          {notes ? (
            <ScrollView style={styles.notesScroll} contentContainerStyle={styles.notesContent}>
              <ReleaseNotes markdown={notes} />
            </ScrollView>
          ) : null}

          <View style={styles.actions}>
            {secondary && (
              <TouchableOpacity
                style={[styles.btn, styles.secondaryBtn]}
                onPress={secondary.onPress}
                testID={secondary.testID}
                activeOpacity={0.75}>
                <Text style={styles.secondaryBtnText}>{secondary.label}</Text>
              </TouchableOpacity>
            )}
            {primary && (
              <TouchableOpacity
                style={[styles.btn, styles.primaryBtn]}
                onPress={primary.onPress}
                testID={primary.testID}
                activeOpacity={0.85}>
                <Text style={styles.primaryBtnText}>{primary.label}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.md,
    ...shadow.floating,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    color: colors.primary,
  },
  heading: {
    fontFamily: fonts.headingBold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.primary,
    marginTop: -4,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  errorText: {
    color: colors.dangerText,
  },
  track: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.track,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  caption: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  notesScroll: {
    maxHeight: 240,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.sm,
  },
  notesContent: {
    paddingRight: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  btn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    flex: 1,
  },
  secondaryBtn: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  primaryBtnText: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 14,
    color: colors.white,
  },
  secondaryBtnText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    color: colors.text,
  },
});
