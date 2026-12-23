import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const originalCore = { ...await import('@tauri-apps/api/core') };
const originalEvents = { ...await import('@tauri-apps/api/event') };
const originalSonner = { ...await import('sonner') };
afterAll(() => {
  mock.module('@tauri-apps/api/core', () => originalCore);
  mock.module('@tauri-apps/api/event', () => originalEvents);
  mock.module('sonner', () => originalSonner);
});

let backendActive = false;
const handlers = new Map<string, Array<(event: { payload: any }) => void>>();
mock.module('@tauri-apps/api/core', () => ({
  invoke: async () => ({
    is_recording: backendActive,
    is_paused: false,
    is_active: backendActive,
    recording_duration: null,
    active_duration: null,
  }),
}));
mock.module('@tauri-apps/api/event', () => ({
  listen: async (name: string, handler: (event: { payload: any }) => void) => {
    const list = handlers.get(name) ?? [];
    list.push(handler);
    handlers.set(name, list);
    return () => {
      const next = (handlers.get(name) ?? []).filter((entry) => entry !== handler);
      if (next.length) handlers.set(name, next);
      else handlers.delete(name);
    };
  },
}));
const toastError = mock((..._args: any[]) => {});
mock.module('sonner', () => ({
  toast: { error: toastError, info: () => {}, success: () => {}, warning: () => {} },
}));

const { resetPlatformForTesting } = await import('../../src/platform');
const { RecordingStateProvider, useRecordingState, RecordingStatus } = await import(
  '../../src/contexts/RecordingStateContext'
);

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
let renderer: ReactTestRenderer | undefined;
let state: ReturnType<typeof useRecordingState>;

function Status() {
  state = useRecordingState();
  return <span>{state.status}</span>;
}

beforeEach(() => {
  backendActive = false;
  handlers.clear();
  toastError.mockClear();
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: Object.assign(new EventTarget(), { __TAURI_INTERNALS__: {} }),
  });
  resetPlatformForTesting();
});

afterEach(async () => {
  if (renderer) await act(async () => renderer!.unmount());
  renderer = undefined;
  resetPlatformForTesting();
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

async function mount(): Promise<void> {
  await act(async () => {
    renderer = create(
      <RecordingStateProvider>
        <Status />
      </RecordingStateProvider>
    );
  });
}

function deliver(name: string, payload: any): void {
  for (const handler of handlers.get(name) ?? []) handler({ payload });
}

test('recording-error shows a toast and sets ERROR when idle', async () => {
  await mount();
  expect(handlers.get('recording-error')?.length).toBe(1);

  await act(async () => {
    deliver('recording-error', 'Microphone failed');
  });

  expect(toastError).toHaveBeenCalledTimes(1);
  expect(toastError.mock.calls[0][0]).toBe('Microphone failed');
  expect(state.status).toBe(RecordingStatus.ERROR);
  expect(state.statusMessage).toBe('Microphone failed');
});

test('invalid payload falls back to a safe message', async () => {
  await mount();

  await act(async () => {
    deliver('recording-error', 123);
  });

  expect(toastError).toHaveBeenCalledTimes(1);
  expect(toastError.mock.calls[0][0]).toBe('Recording failed. Please try again.');
  expect(state.status).toBe(RecordingStatus.ERROR);
});

test('error does not overwrite an active recording status', async () => {
  await mount();
  await act(async () => {
    deliver('recording-started', {});
  });
  expect(state.isRecording).toBe(true);
  const statusBefore = state.status;

  await act(async () => {
    deliver('recording-error', 'Encoder failed');
  });

  expect(toastError).toHaveBeenCalledTimes(1);
  expect(state.status).toBe(statusBefore);
});

test('listener is removed on unmount and not duplicated on remount', async () => {
  await mount();
  expect(handlers.get('recording-error')?.length).toBe(1);

  await act(async () => renderer!.unmount());
  renderer = undefined;
  expect(handlers.get('recording-error')).toBeUndefined();

  await mount();
  expect(handlers.get('recording-error')?.length).toBe(1);
});
