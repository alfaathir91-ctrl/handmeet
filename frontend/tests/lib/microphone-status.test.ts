import { afterEach, expect, test } from 'bun:test';
import { getMicrophoneStatus, requestMicrophone } from '../../src/lib/microphone-status';

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
afterEach(() => {
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
});

const mic = (label = '', deviceId = 'a') => ({ kind: 'audioinput', label, deviceId });

function fakeNavigator(devices: unknown[], permission: string | Error, getUserMedia = async () => ({ getTracks: () => [] as unknown[] })) {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: { enumerateDevices: async () => devices, getUserMedia },
      permissions: {
        query: async () => {
          if (permission instanceof Error) throw permission;
          return { state: permission };
        },
      },
    },
  });
}

test('reports each microphone state without opening the microphone', async () => {
  const neverOpen = async () => { throw new Error('must not open the microphone'); };
  const cases: [unknown[], string | Error, string][] = [
    [[mic()], 'prompt', 'needs_permission'],
    [[mic()], 'denied', 'blocked'],
    [[mic('Headset')], 'granted', 'ready'],
    [[{ kind: 'videoinput', label: 'Cam' }], 'granted', 'not_found'],
    [[mic('Headset')], new TypeError('unsupported'), 'ready'],
    [[mic()], new TypeError('unsupported'), 'needs_permission'],
  ];
  for (const [devices, permission, state] of cases) {
    fakeNavigator(devices, permission, neverOpen);
    expect((await getMicrophoneStatus()).state).toBe(state as never);
  }
});

test('lists each device once', async () => {
  fakeNavigator([mic('Default - Headset', 'default'), mic('Headset', 'h'), mic('Webcam', 'w')], 'granted');
  expect((await getMicrophoneStatus()).devices).toEqual(['Headset', 'Webcam']);
});

test('a page without microphone access is unsupported', async () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  expect((await getMicrophoneStatus()).state).toBe('unsupported');
});

test('requesting permission closes the microphone again and survives a refusal', async () => {
  let stopped = 0;
  fakeNavigator([mic('Headset')], 'granted', async () => ({ getTracks: () => [{ stop: () => { stopped += 1; } }] }));
  expect((await requestMicrophone()).state).toBe('ready');
  expect(stopped).toBe(1);

  fakeNavigator([mic()], 'denied', async () => { throw new DOMException('no', 'NotAllowedError'); });
  expect((await requestMicrophone()).state).toBe('blocked');
});
