import type { RuntimeKind } from './types';

/**
 * What the current runtime can actually do. The UI hides or replaces whatever a
 * runtime cannot do, instead of letting the user hit a rejected port call.
 */
export interface PlatformCapabilities {
  /** Capture microphone and system audio. */
  recording: boolean;
  /** Import audio files and re-transcribe saved meetings. */
  audioImport: boolean;
  /** Download and manage local models, and choose AI providers. */
  modelManagement: boolean;
  /** Native folders, notifications, permissions, updates and analytics consent. */
  nativeIntegration: boolean;
  /** Backed by the local HandMeet server, whose setup the user can check. Web only. */
  localServer: boolean;
}

const DESKTOP: PlatformCapabilities = Object.freeze({
  recording: true,
  audioImport: true,
  modelManagement: true,
  nativeIntegration: true,
  localServer: false,
});

/** Each flag turns on when the matching web phase ships a real implementation. */
const WEB: PlatformCapabilities = Object.freeze({
  recording: false,
  audioImport: false,
  modelManagement: false,
  nativeIntegration: false,
  localServer: true,
});

export function capabilitiesFor(kind: RuntimeKind): PlatformCapabilities {
  return kind === 'tauri' ? DESKTOP : WEB;
}
