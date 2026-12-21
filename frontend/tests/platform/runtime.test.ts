import { describe, expect, test } from 'bun:test';

import { PlatformNotImplementedError } from '../../src/platform/errors';
import { runtimeFromWindow } from '../../src/platform/runtime';
import { createWebPlatform } from '../../src/platform/web';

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

describe('web platform skeleton', () => {
  test('exposes web system capabilities', () => {
    const platform = createWebPlatform();

    expect(platform.kind).toBe('web');
    expect(platform.system.kind).toBe('web');
    expect(platform.system.isDesktop).toBe(false);
  });

  test('unimplemented ports fail with a typed error', async () => {
    const platform = createWebPlatform();

    let error: unknown;
    try {
      await platform.recording.start();
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(PlatformNotImplementedError);
    expect((error as PlatformNotImplementedError).port).toBe('recording');
    expect((error as PlatformNotImplementedError).method).toBe('start');
  });
});
