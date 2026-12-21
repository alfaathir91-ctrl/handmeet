import { detectRuntime } from './runtime';
import { createTauriPlatform } from './tauri';
import { createWebPlatform } from './web';
import type { Platform } from './types';

let cachedPlatform: Platform | null = null;

/**
 * Returns the adapter for the current runtime.
 *
 * During SSR/prerender this resolves to the web adapter. Do not branch rendered
 * UI on it during the first render; call it from effects/handlers or after mount
 * (see docs/WEB_PLATFORM_ADAPTER.md).
 */
export function getPlatform(): Platform {
  if (!cachedPlatform) {
    cachedPlatform =
      detectRuntime() === 'tauri' ? createTauriPlatform() : createWebPlatform();
  }
  return cachedPlatform;
}

/** Test helper: clears the lazy singleton. */
export function resetPlatformForTesting(): void {
  cachedPlatform = null;
}

export { PlatformNotImplementedError } from './errors';
export { detectRuntime, runtimeFromWindow } from './runtime';
export type { RuntimeWindow } from './runtime';
export { createWebPlatform } from './web';
export { createTauriBridge, createTauriPlatform } from './tauri';
export type { TauriBridge } from './tauri';
export * from './types';
