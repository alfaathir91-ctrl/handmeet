import React from 'react';
import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

// --- Minimal browser shims -------------------------------------------------
// Bun has neither `window` nor `sessionStorage`; the hook reads both.
const storage = new Map<string, string>();
const sessionStorageShim = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, String(value)); },
  removeItem: (key: string) => { storage.delete(key); },
  clear: () => { storage.clear(); },
};
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}
Object.defineProperty(globalThis, 'sessionStorage', {
  value: sessionStorageShim,
  configurable: true,
});

const alertMock = mock((_message?: unknown) => {});
(globalThis as any).alert = alertMock;

// --- Restore every mocked module after the file -----------------------------
const originals = await Promise.all([
  '@tauri-apps/api/core',
  '../../src/contexts/TranscriptContext',
  '../../src/components/Sidebar/SidebarProvider',
  '../../src/contexts/ConfigContext',
  '../../src/contexts/RecordingStateContext',
  '../../src/services/recordingService',
  '../../src/lib/analytics',
  '../../src/lib/recordingNotification',
  'sonner',
].map(async (path) => [path, { ...await import(path) }] as const));
afterAll(() => {
  for (const [path, exports] of originals) mock.module(path, () => exports);
});

// --- Controllable recording service ----------------------------------------
const startError = new Error('start failed');
let startMode: 'resolve' | 'reject' | 'deferred' = 'resolve';
let deferred: Array<{ resolve: () => void; reject: (error: unknown) => void }> = [];
const startRecordingWithDevices = mock(
  async (_mic: string | null, _system: string | null, _title: string) => {
    if (startMode === 'reject') throw startError;
    if (startMode === 'deferred') {
      await new Promise<void>((resolve, reject) => deferred.push({ resolve, reject }));
    }
  }
);
mock.module('../../src/services/recordingService', () => ({
  recordingService: { startRecordingWithDevices },
}));

// --- Context dependencies ---------------------------------------------------
const clearTranscripts = mock(() => {});
const setMeetingTitle = mock((_title: string) => {});
mock.module('../../src/contexts/TranscriptContext', () => ({
  useTranscripts: () => ({ clearTranscripts, setMeetingTitle }),
}));

const setIsMeetingActive = mock((_active: boolean) => {});
mock.module('../../src/components/Sidebar/SidebarProvider', () => ({
  useSidebar: () => ({ setIsMeetingActive }),
}));

mock.module('../../src/contexts/ConfigContext', () => ({
  useConfig: () => ({
    selectedDevices: { micDevice: 'Test Mic', systemDevice: 'Test Speakers' },
  }),
}));

const setStatus = mock((_status: string, _message?: string) => {});
mock.module('../../src/contexts/RecordingStateContext', () => ({
  useRecordingState: () => ({ setStatus }),
  RecordingStatus: {
    IDLE: 'idle',
    STARTING: 'starting',
    RECORDING: 'recording',
    STOPPING: 'stopping',
    PROCESSING_TRANSCRIPTS: 'processing',
    SAVING: 'saving',
    COMPLETED: 'completed',
    ERROR: 'error',
  },
}));

// --- Model checks -----------------------------------------------------------
let modelReady = true;
let modelDownloading = false;
const invoke = mock(async (command: string) => {
  switch (command) {
    case 'api_get_transcript_config': return { provider: 'parakeet' };
    case 'parakeet_init': return true;
    case 'parakeet_has_available_models': return modelReady;
    case 'parakeet_get_available_models': return modelDownloading ? [{ status: 'Downloading' }] : [];
    default: return undefined;
  }
});
mock.module('@tauri-apps/api/core', () => ({ invoke }));

mock.module('../../src/lib/analytics', () => ({
  default: { trackButtonClick: () => {} },
}));

mock.module('../../src/lib/recordingNotification', () => ({
  showRecordingNotification: async () => {},
}));

const toastInfo = mock(() => {});
const toastError = mock(() => {});
mock.module('sonner', () => ({
  toast: { info: toastInfo, error: toastError, success: mock(() => {}), warning: mock(() => {}) },
}));

// --- Harness ----------------------------------------------------------------
const { useRecordingStart } = await import('../../src/hooks/useRecordingStart');

const setIsRecording = mock((_value: boolean) => {});
const showModal = mock((_name: 'modelSelector', _message?: string) => {});

let current: ReturnType<typeof useRecordingStart>;
function Harness({ isRecording = false }: { isRecording?: boolean }) {
  current = useRecordingStart(isRecording, setIsRecording, showModal);
  return null;
}

let renderer: ReactTestRenderer | undefined;

async function mount(isRecording = false) {
  await act(async () => {
    renderer = create(<Harness isRecording={isRecording} />);
  });
}

async function flush(times = 25) {
  for (let i = 0; i < times; i += 1) await Promise.resolve();
}

beforeEach(() => {
  startRecordingWithDevices.mockClear();
  setIsRecording.mockClear();
  setMeetingTitle.mockClear();
  clearTranscripts.mockClear();
  setIsMeetingActive.mockClear();
  setStatus.mockClear();
  toastInfo.mockClear();
  toastError.mockClear();
  alertMock.mockClear();
  storage.clear();
  startMode = 'resolve';
  deferred = [];
  modelReady = true;
  modelDownloading = false;
});

afterEach(async () => {
  if (renderer) {
    await act(async () => { renderer!.unmount(); });
  }
  renderer = undefined;
});

test('concurrent start from button and sidebar starts recording exactly once', async () => {
  startMode = 'deferred';
  await mount();

  let callsInFlight = 0;
  await act(async () => {
    const buttonStart = current.handleRecordingStart();
    window.dispatchEvent(new Event('start-recording-from-sidebar'));
    await flush();
    callsInFlight = startRecordingWithDevices.mock.calls.length;
    for (const pending of deferred) pending.resolve();
    await flush();
    await buttonStart;
  });

  expect(callsInFlight).toBe(1);
});

test('a start after a failed start is allowed', async () => {
  startMode = 'reject';
  await mount();

  await act(async () => {
    await expect(current.handleRecordingStart()).rejects.toThrow('start failed');
  });

  startMode = 'resolve';
  await act(async () => { await current.handleRecordingStart(); });

  expect(startRecordingWithDevices).toHaveBeenCalledTimes(2);
});

test('a start after recording finished is allowed', async () => {
  await mount();

  await act(async () => {
    window.dispatchEvent(new Event('start-recording-from-sidebar'));
    await flush();
  });
  expect(startRecordingWithDevices).toHaveBeenCalledTimes(1);

  await act(async () => { renderer!.update(<Harness isRecording />); });
  await act(async () => { renderer!.update(<Harness isRecording={false} />); });

  await act(async () => {
    window.dispatchEvent(new Event('start-recording-from-sidebar'));
    await flush();
  });
  expect(startRecordingWithDevices).toHaveBeenCalledTimes(2);
});

test('auto-start from sessionStorage still starts recording', async () => {
  sessionStorage.setItem('autoStartRecording', 'true');
  await mount();
  await act(async () => { await flush(); });

  expect(startRecordingWithDevices).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem('autoStartRecording')).toBeNull();
  expect(setIsRecording).toHaveBeenCalledWith(true);
  expect(clearTranscripts).toHaveBeenCalled();
  expect(setIsMeetingActive).toHaveBeenCalledWith(true);
});

test('sidebar start event still starts recording', async () => {
  await mount();

  await act(async () => {
    window.dispatchEvent(new Event('start-recording-from-sidebar'));
    await flush();
  });

  expect(startRecordingWithDevices).toHaveBeenCalledTimes(1);
  expect(startRecordingWithDevices.mock.calls[0]).toEqual([
    'Test Mic',
    'Test Speakers',
    expect.any(String),
  ]);
});

test('an error in a sidebar start does not leave the start guard locked', async () => {
  startMode = 'reject';
  await mount();

  await act(async () => {
    window.dispatchEvent(new Event('start-recording-from-sidebar'));
    await flush();
  });
  expect(alertMock).toHaveBeenCalledTimes(1);

  startMode = 'resolve';
  await act(async () => {
    window.dispatchEvent(new Event('start-recording-from-sidebar'));
    await flush();
  });
  expect(startRecordingWithDevices).toHaveBeenCalledTimes(2);
});
