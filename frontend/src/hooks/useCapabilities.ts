import { useSyncExternalStore } from 'react';
import { detectRuntime } from '@/platform';
import { capabilitiesFor, type PlatformCapabilities } from '@/platform/capabilities';

// The runtime never changes while the page is open.
const subscribe = () => () => {};
const getSnapshot = () => capabilitiesFor(detectRuntime());
// Prerendered HTML matches the desktop app, so nothing changes there. In a browser
// React switches to the web set as soon as it hydrates.
const getServerSnapshot = () => capabilitiesFor('tauri');

/** What this runtime can do. Safe to use in rendered UI, including the first render. */
export function useCapabilities(): PlatformCapabilities {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
