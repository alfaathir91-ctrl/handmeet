import { afterEach, describe, expect, test } from 'bun:test';

import {
  PlatformNotImplementedError,
  createWebPlatform,
  detectRuntime,
  getPlatform,
  resetPlatformForTesting,
  runtimeFromWindow,
} from '../../src/platform';

const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
const originalWindow = (globalThis as { window?: unknown }).window;

function setWindow(value: unknown) {
  if (value === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    (globalThis as { window?: unknown }).window = value;
  }
}

afterEach(() => {
  resetPlatformForTesting();
  if (hadWindow) {
    setWindow(originalWindow);
  } else {
    setWindow(undefined);
  }
});

async function expectNotImplemented(
  promise: Promise<unknown>,
  port: string,
  method: string
) {
  let error: unknown;
  try {
    await promise;
  } catch (caught) {
    error = caught;
  }

  expect(error).toBeInstanceOf(PlatformNotImplementedError);
  const typed = error as PlatformNotImplementedError;
  expect(typed.port).toBe(port);
  expect(typed.method).toBe(method);
}

describe('runtimeFromWindow', () => {
  test('defaults to web during SSR (no window)', () => {
    expect(runtimeFromWindow(undefined)).toBe('web');
  });

  test('defaults to web in a browser without Tauri internals', () => {
    expect(runtimeFromWindow({})).toBe('web');
  });

  test('detects Tauri v2 through __TAURI_INTERNALS__', () => {
    expect(runtimeFromWindow({ __TAURI_INTERNALS__: {} })).toBe('tauri');
  });
});

describe('detectRuntime', () => {
  test('resolves web when window is absent', () => {
    setWindow(undefined);
    expect(detectRuntime()).toBe('web');
  });

  test('resolves web in a plain browser', () => {
    setWindow({});
    expect(detectRuntime()).toBe('web');
  });

  test('resolves tauri when __TAURI_INTERNALS__ is present', () => {
    setWindow({ __TAURI_INTERNALS__: {} });
    expect(detectRuntime()).toBe('tauri');
  });
});

describe('web platform', () => {
  test('exposes web system capabilities', () => {
    const platform = createWebPlatform();

    expect(platform.kind).toBe('web');
    expect(platform.system.kind).toBe('web');
    expect(platform.system.isDesktop).toBe(false);
  });

  test('unimplemented ports fail with a typed error', async () => {
    const platform = createWebPlatform();

    await expectNotImplemented(platform.recording.start(), 'recording', 'start');
    await expectNotImplemented(platform.meetings.listTemplates(), 'meetings', 'listTemplates');
    await expectNotImplemented(platform.transcripts.getHistory(), 'transcripts', 'getHistory');
    await expectNotImplemented(
      platform.models.ollama.pullModel('qwen', null),
      'models.ollama',
      'pullModel'
    );
    await expectNotImplemented(platform.settings.getModelConfig(), 'settings', 'getModelConfig');
    await expectNotImplemented(platform.audio.readAudioFile('/tmp/a.wav'), 'audio', 'readAudioFile');
  });

  test('openExternalUrl rejects during SSR and opens a new tab in a browser', async () => {
    const platform = createWebPlatform();

    setWindow(undefined);
    await expectNotImplemented(
      platform.system.openExternalUrl('https://ollama.com/download'),
      'system',
      'openExternalUrl (requires a browser window)'
    );

    const calls: unknown[][] = [];
    setWindow({
      open: (...args: unknown[]) => {
        calls.push(args);
        return null;
      },
    });

    await platform.system.openExternalUrl('https://ollama.com/download');
    expect(calls).toEqual([['https://ollama.com/download', '_blank', 'noopener,noreferrer']]);
  });
});

describe('getPlatform lazy selection', () => {
  test('resolves and caches the web adapter during SSR', async () => {
    setWindow(undefined);

    const first = getPlatform();
    const second = getPlatform();
    expect(first).toBe(second);

    const platform = await first;
    expect(platform.kind).toBe('web');
    expect(await getPlatform()).toBe(platform);

    resetPlatformForTesting();
    expect(await getPlatform()).not.toBe(platform);
  });

  test('resolves the web adapter in a plain browser', async () => {
    setWindow({});

    const platform = await getPlatform();
    expect(platform.kind).toBe('web');
    expect(platform.system.isDesktop).toBe(false);
  });

  test('resolves the Tauri adapter when __TAURI_INTERNALS__ exists', async () => {
    setWindow({ __TAURI_INTERNALS__: {} });

    const platform = await getPlatform();
    expect(platform.kind).toBe('tauri');
    expect(platform.system.kind).toBe('tauri');
    expect(platform.system.isDesktop).toBe(true);
    expect(await getPlatform()).toBe(platform);
  });
});
