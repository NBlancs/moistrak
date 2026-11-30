import { describe, expect, it } from 'vitest';

import { parseInline, parseReleaseNotes, releaseSubtitle } from '@/components/updates/releaseNotesMarkdown';
import {
  AUTO_CHECK_INTERVAL_MS,
  EMPTY_MEMORY,
  isSnoozed,
  markSeen,
  parseMemory,
  shouldAutoCheck,
  shouldAutoDownload,
  shouldPrompt,
  SNOOZE_MS,
  whatsNewToShow,
} from '@/updates/updatePrompt';
import type { UpdateState } from '@/updates/updateService';

const makeState = (patch: Partial<UpdateState>): UpdateState => ({
  phase: 'available',
  currentVersion: '1.0.3',
  version: '1.1.0',
  title: null,
  notes: null,
  percent: null,
  message: null,
  releaseUrl: 'https://github.com/NBlancs/moistrak/releases/latest',
  kind: 'bundle',
  size: 1_500_000,
  reason: null,
  checkedAt: null,
  installing: false,
  ...patch,
});

describe('updatePrompt rules', () => {
  it('checks initially, then respects interval or backwards clock changes', () => {
    expect(shouldAutoCheck(EMPTY_MEMORY, 0)).toBe(true);
    const memory = { ...EMPTY_MEMORY, lastAutoCheckAt: 10_000 };
    expect(shouldAutoCheck(memory, 10_000 + AUTO_CHECK_INTERVAL_MS - 1)).toBe(false);
    expect(shouldAutoCheck(memory, 10_000 + AUTO_CHECK_INTERVAL_MS)).toBe(true);
    expect(shouldAutoCheck(memory, 5_000)).toBe(true);
  });

  it('auto-downloads only on unmetered Wi-Fi when update is available', () => {
    const offer = makeState({});
    expect(shouldAutoDownload(offer, { connected: true, unmetered: true })).toBe(true);
    expect(shouldAutoDownload(offer, { connected: true, unmetered: false })).toBe(false);
    expect(shouldAutoDownload(offer, { connected: false, unmetered: true })).toBe(false);
    expect(shouldAutoDownload(makeState({ phase: 'needs-install' }), { connected: true, unmetered: true })).toBe(false);
  });

  it('handles snooze window per version', () => {
    const memory = { ...EMPTY_MEMORY, snoozedVersion: '1.1.0', snoozedUntil: SNOOZE_MS };
    expect(isSnoozed(memory, '1.1.0', SNOOZE_MS - 1)).toBe(true);
    expect(shouldPrompt(makeState({}), memory, SNOOZE_MS - 1)).toBe(false);
    expect(shouldPrompt(makeState({}), memory, SNOOZE_MS)).toBe(true);
    expect(shouldPrompt(makeState({ version: '1.2.0' }), memory, 0)).toBe(true);
  });

  it("shows What's new once for the upgraded version and clears stale snoozes", () => {
    const notes = { version: '1.1.0', title: 'v1.1.0', notes: '- NPK' };
    const memory = { ...EMPTY_MEMORY, lastSeenVersion: '1.0.3', whatsNew: notes };
    expect(whatsNewToShow(memory, '1.0.3')).toBeNull();
    expect(whatsNewToShow(memory, '1.1.0')).toEqual(notes);
    const seen = markSeen(memory, '1.1.0');
    expect(seen).toMatchObject({ lastSeenVersion: '1.1.0', whatsNew: null });
    expect(whatsNewToShow(seen, '1.1.0')).toBeNull();
  });

  it('parses stored update memory safely on invalid JSON', () => {
    expect(parseMemory(null)).toEqual(EMPTY_MEMORY);
    expect(parseMemory('{bad')).toEqual(EMPTY_MEMORY);
  });
});

describe('release notes Markdown parser & subtitle', () => {
  it('strips HTML tags and parses headings, bullets, and inline links', () => {
    const blocks = parseReleaseNotes('## Highlights\n- **NPK** from <script>evil</script> [GitHub](https://github.com/NBlancs/moistrak)');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({ kind: 'heading', level: 2, spans: [{ kind: 'text', text: 'Highlights' }] });
    expect(blocks[1]).toEqual({
      kind: 'bullet',
      depth: 0,
      spans: [
        { kind: 'bold', text: 'NPK' },
        { kind: 'text', text: ' from evil ' },
        { kind: 'link', text: 'GitHub', url: 'https://github.com/NBlancs/moistrak' },
      ],
    });
    expect(parseInline('`code`')).toEqual([{ kind: 'code', text: 'code' }]);
  });

  it('extracts concise subtitle from release title', () => {
    expect(releaseSubtitle('MOISTRAK v1.1.0 — NPK & Soil pH', '1.1.0')).toBe('NPK & Soil pH');
    expect(releaseSubtitle(null, '1.1.0')).toBeNull();
  });
});
