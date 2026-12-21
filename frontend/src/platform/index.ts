import { detectRuntime } from './runtime';
import { createWebPlatform } from './web';
import type { Platform } from './types';

let cachedPlatform: Promise<Platform> | null = null;

async function resolvePlatform(): Promise<Platform> {
  if (detectRuntime() === 'tauri') {
    // Loaded only inside the Tauri runtime so browser/SSR bundles do not pull
    // Tauri API packages through the platform module.
    const { createTauriPlatform } = await import('./tauri');
    return createTauriPlatform();
  }
  return createWebPlatform();
}

/**
 * Returns the adapter for the current runtime.
 *
 * During SSR/prerender this resolves to the web adapter. Do not branch rendered
 * UI on it during the first render; call it from effects/handlers or after mount
 * (see docs/WEB_PLATFORM_ADAPTER.md). A failed load clears the cache so the
 * next call can retry.
 */
export function getPlatform(): Promise<Platform> {
  if (!cachedPlatform) {
    cachedPlatform = resolvePlatform().catch((error) => {
      cachedPlatform = null;
      throw error;
    });
  }
  return cachedPlatform;
}

/** Test helper: clears the lazy singleton. */
export function resetPlatformForTesting(): void {
  cachedPlatform = null;
}

/** Test helper: seeds the lazy singleton with an explicit platform. */
export function setPlatformForTesting(platform: Platform | null): void {
  cachedPlatform = platform ? Promise.resolve(platform) : null;
}

export { PlatformNotImplementedError } from './errors';
export { convertFileSrc } from './fileSrc';
export { detectRuntime, runtimeFromWindow } from './runtime';
export type { RuntimeWindow } from './runtime';
export { createWebPlatform } from './web';
export type { TauriBridge, TauriEvent } from './tauri';
export * from './types';
