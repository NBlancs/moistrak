import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { APP_VERSION } from '@/appVersion';
import { appUpdater, type UpdateService, type UpdateState } from '@/updates';
import {
  EMPTY_MEMORY,
  markSeen,
  shouldAutoCheck,
  shouldAutoDownload,
  shouldPrompt,
  SNOOZE_MS,
  whatsNewToShow,
  type NetworkKind,
  type UpdateMemory,
  type WhatsNew,
} from '@/updates/updatePrompt';

import { loadUpdateMemory, onUpdateSheetRequest, saveUpdateMemory } from './updateMemory';
import { UpdateSheet, type UpdateSheetMode } from './UpdateSheet';

export const useUpdateState = (service: UpdateService): UpdateState =>
  useSyncExternalStore(service.subscribe, service.getState, service.getState);

interface AppUpdatePromptProps {
  suppressed?: boolean;
  service?: UpdateService;
  now?: () => number;
}

/**
 * Automatic GitHub release updater host, mounted once at the root:
 *  - marks staged OTA launches successful so rollback triggers only on crashes;
 *  - checks GitHub on launch and foreground return (every 4 hours);
 *  - auto-downloads updates on unmetered Wi-Fi, then prompts the user;
 *  - shows "What's new" once after upgrading;
 *  - opens the same sheet when tapped from Settings -> About.
 */
export const AppUpdatePrompt: React.FC<AppUpdatePromptProps> = ({
  suppressed = false,
  service = appUpdater,
  now = Date.now,
}) => {
  const state = useUpdateState(service);
  const memory = useRef<UpdateMemory>({ ...EMPTY_MEMORY });
  const memoryReady = useRef(false);
  const [sheet, setSheet] = useState<UpdateSheetMode | null>(null);
  const [pendingWhatsNew, setPendingWhatsNew] = useState<WhatsNew | null>(null);
  const [network, setNetwork] = useState<NetworkKind | null>(null);
  const offeredVersion = useRef<string | null>(null);

  const remember = useCallback((next: UpdateMemory) => {
    memory.current = next;
    void saveUpdateMemory(next);
  }, []);

  const maybeOffer = useCallback(
    (candidate: UpdateState) => {
      if (!memoryReady.current || !candidate.version) return;
      const key = `${candidate.version}:${candidate.phase}`;
      if (offeredVersion.current === key) return;
      if (!shouldPrompt(candidate, memory.current, now())) return;
      offeredVersion.current = key;
      void service.getNetworkState().then((net) => {
        setNetwork(net);
        setSheet((current) => current ?? { mode: 'update' });
      });
    },
    [now, service],
  );

  const autoCheck = useCallback(
    async (force: boolean) => {
      if (!memoryReady.current) return;
      const at = now();
      if (!force && !shouldAutoCheck(memory.current, at)) return;
      remember({ ...memory.current, lastAutoCheckAt: at });
      const result = await service.check({ quiet: true });
      if (result.phase === 'available') {
        const net = await service.getNetworkState();
        setNetwork(net);
        if (shouldAutoDownload(result, net)) {
          const afterDownload = await service.download();
          maybeOffer(afterDownload);
          return;
        }
      }
      maybeOffer(result);
    },
    [maybeOffer, now, remember, service],
  );

  useEffect(() => {
    void service.markLaunchSuccessful();
    let cancelled = false;
    void loadUpdateMemory().then((loaded) => {
      if (cancelled) return;
      memoryReady.current = true;
      const whatsNew = whatsNewToShow(loaded, APP_VERSION);
      remember(markSeen(loaded, APP_VERSION));
      if (whatsNew) setPendingWhatsNew(whatsNew);
      void autoCheck(true);
    });

    const unsubState = service.subscribe((nextState) => {
      if (nextState.phase === 'ready' && nextState.version && memory.current.whatsNew?.version !== nextState.version) {
        remember({
          ...memory.current,
          whatsNew: { version: nextState.version, title: nextState.title, notes: nextState.notes },
        });
      }
      if (nextState.phase === 'available' || nextState.phase === 'ready' || nextState.phase === 'needs-install') {
        maybeOffer(nextState);
      }
    });

    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void autoCheck(false);
    });
    return () => {
      cancelled = true;
      unsubState();
      subscription.remove();
    };
  }, [autoCheck, maybeOffer, remember, service]);

  useEffect(
    () =>
      onUpdateSheetRequest(() => {
        const current = service.getState();
        if (
          current.phase === 'idle' ||
          current.phase === 'up-to-date' ||
          (current.phase === 'error' && !current.version)
        ) {
          void service.check();
        }
        void service.getNetworkState().then(setNetwork);
        setSheet({ mode: 'update' });
      }),
    [service],
  );

  const activeSheet: UpdateSheetMode | null =
    sheet ?? (pendingWhatsNew ? { mode: 'whats-new', whatsNew: pendingWhatsNew } : null);

  const close = useCallback(
    (later: boolean) => {
      if (pendingWhatsNew && !sheet) {
        setPendingWhatsNew(null);
        return;
      }
      if (later && sheet?.mode === 'update') {
        const version = service.getState().version;
        if (version) {
          remember({ ...memory.current, snoozedVersion: version, snoozedUntil: now() + SNOOZE_MS });
        }
      }
      setSheet(null);
    },
    [now, pendingWhatsNew, remember, service, sheet],
  );

  const applying = useCallback(
    (applied: UpdateState) => {
      if (!applied.version) return;
      remember({
        ...memory.current,
        whatsNew: { version: applied.version, title: applied.title, notes: applied.notes },
      });
    },
    [remember],
  );

  if (!activeSheet || suppressed) return null;
  return (
    <UpdateSheet
      visible={!suppressed}
      sheet={activeSheet}
      service={service}
      state={state}
      network={network}
      onClose={close}
      onApplying={applying}
    />
  );
};
