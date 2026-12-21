import type { RuntimeKind } from './types';

/** The subset of Window that Tauri v2 injects. */
export interface RuntimeWindow {
  __TAURI_INTERNALS__?: unknown;
}

/**
 * Pure runtime detection, safe to call during SSR/prerender.
 *
 * `undefined` represents a runtime without a browser window. It is treated as
 * the web runtime; callers must not branch rendered UI on this during the first
 * render (see docs/WEB_PLATFORM_ADAPTER.md).
 */
export function runtimeFromWindow(candidateWindow: RuntimeWindow | undefined): RuntimeKind {
  return candidateWindow?.__TAURI_INTERNALS__ ? 'tauri' : 'web';
}

/** Detects the current runtime without touching `window` on the server. */
export function detectRuntime(): RuntimeKind {
  const candidateWindow =
    typeof window !== 'undefined' ? (window as RuntimeWindow) : undefined;
  return runtimeFromWindow(candidateWindow);
}
