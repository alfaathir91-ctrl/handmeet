import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const originalCore = { ...await import('@tauri-apps/api/core') };
const originalEvents = { ...await import('@tauri-apps/api/event') };
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const invoke = mock(async () => { throw new Error('Tauri must not be called on web'); });
const listen = mock(async () => { throw new Error('Tauri must not be called on web'); });
mock.module('@tauri-apps/api/core', () => ({ ...originalCore, invoke }));
mock.module('@tauri-apps/api/event', () => ({ ...originalEvents, listen }));

const { resetPlatformForTesting } = await import('../../src/platform');
const { recordingService } = await import('../../src/services/recordingService');
const { RecordingStateProvider, useRecordingState } = await import('../../src/contexts/RecordingStateContext');
const { OnboardingProvider } = await import('../../src/contexts/OnboardingContext');
const { useCapabilities } = await import('../../src/hooks/useCapabilities');

let renderer: ReactTestRenderer | undefined;
beforeEach(() => {
  invoke.mockClear();
  listen.mockClear();
  // A plain browser window: no Tauri internals
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  resetPlatformForTesting();
});
afterEach(async () => {
  if (renderer) await act(async () => renderer!.unmount());
  renderer = undefined;
  resetPlatformForTesting();
});
afterAll(() => {
  mock.module('@tauri-apps/api/core', () => originalCore);
  mock.module('@tauri-apps/api/event', () => originalEvents);
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

test('recording service reports idle, never subscribes, and rejects commands on web', async () => {
  expect(await recordingService.isRecording()).toBe(false);
  expect((await recordingService.getRecordingState()).is_recording).toBe(false);
  (await recordingService.onRecordingStarted(() => {}))();
  (await recordingService.onRecordingStopped(() => {}))();
  await expect(recordingService.startRecording()).rejects.toThrow('not available in the browser');
  await expect(recordingService.stopRecording('/x')).rejects.toThrow('not available in the browser');
  expect(invoke).not.toHaveBeenCalled();
  expect(listen).not.toHaveBeenCalled();
});

test('global providers mount on web without touching Tauri', async () => {
  let isRecording: boolean | undefined;
  let canRecord: boolean | undefined;
  function Probe() {
    isRecording = useRecordingState().isRecording;
    canRecord = useCapabilities().recording;
    return null;
  }
  await act(async () => {
    renderer = create(
      <RecordingStateProvider><OnboardingProvider><Probe /></OnboardingProvider></RecordingStateProvider>
    );
  });
  // Longer than the debounced onboarding autosave (1 s)
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)); });
  expect(isRecording).toBe(false);
  expect(canRecord).toBe(false);
  expect(invoke).not.toHaveBeenCalled();
  expect(listen).not.toHaveBeenCalled();
});
