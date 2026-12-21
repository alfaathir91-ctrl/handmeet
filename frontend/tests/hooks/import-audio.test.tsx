import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { FakePlatformHarness } from '../helpers/fake-platform';
import type { UseImportAudioReturn } from '../../src/hooks/useImportAudio';

const originals = await Promise.all(
  ['../../src/lib/analytics', '../../src/lib/summary-language-preferences'].map(async (path) =>
    [path, { ...await import(path) }] as const
  )
);
afterAll(() => {
  for (const [path, exports] of originals) mock.module(path, () => exports);
});

mock.module('../../src/lib/analytics', () => ({
  default: { track: async () => {}, trackError: async () => {} },
}));
mock.module('../../src/lib/summary-language-preferences', () => ({
  applyPinnedSummaryLanguageToMeeting: async () => {},
}));

const { resetPlatformForTesting, setPlatformForTesting } = await import('../../src/platform');
const { createFakePlatform } = await import('../helpers/fake-platform');
const { useImportAudio } = await import('../../src/hooks/useImportAudio');

let current: UseImportAudioReturn | null = null;

function Harness() {
  current = useImportAudio({});
  return null;
}

let renderer: ReactTestRenderer | undefined;
let harness: FakePlatformHarness | undefined;

afterEach(async () => {
  if (renderer) await act(async () => renderer!.unmount());
  renderer = undefined;
  current = null;
  harness?.restore();
  harness = undefined;
  resetPlatformForTesting();
});

async function mount(): Promise<FakePlatformHarness> {
  harness = createFakePlatform();
  setPlatformForTesting(harness.platform);
  await act(async () => {
    renderer = create(<Harness />);
  });
  return harness;
}

test('selectFile stores validated info and startImport forwards the exact request', async () => {
  const fake = await mount();
  const info = {
    path: '/tmp/a.mp3',
    filename: 'a.mp3',
    duration_seconds: 3,
    size_bytes: 10,
    format: 'MP3',
  };
  const requests: unknown[] = [];
  fake.onInvoke((command, args) => {
    if (command === 'select_and_validate_audio_command') return info;
    if (command === 'start_import_audio_command') {
      requests.push(args);
      return undefined;
    }
    return undefined;
  });

  await act(async () => {
    await current!.selectFile();
  });
  expect(current!.fileInfo).toEqual(info);
  expect(current!.status).toBe('idle');

  await act(async () => {
    await current!.startImport(info.path, 'Title', null, null, null);
  });
  expect(requests).toEqual([
    {
      sourcePath: info.path,
      title: 'Title',
      language: null,
      model: null,
      provider: null,
    },
  ]);
});

test('import events update progress/completion and listeners are released on unmount', async () => {
  const fake = await mount();
  const activeListeners = () => fake.listenCalls.filter((call) => call.active).length;
  expect(activeListeners()).toBeGreaterThan(0);

  await act(async () => {
    fake.deliver('import-progress', {
      stage: 'decoding',
      progress_percentage: 10,
      message: 'Decoding audio',
    });
  });
  expect(current!.progress?.progress_percentage).toBe(10);
  expect(current!.status).toBe('processing');

  await act(async () => {
    fake.deliver('import-complete', {
      meeting_id: 'm-1',
      title: 'T',
      segments_count: 2,
      duration_seconds: 4,
    });
  });
  expect(current!.status).toBe('complete');
  expect(current!.progress).toBeNull();

  await act(async () => renderer!.unmount());
  renderer = undefined;
  expect(activeListeners()).toBe(0);
});
