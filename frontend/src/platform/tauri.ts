import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

import { PlatformNotImplementedError } from './errors';
import type {
  MeetingsPort,
  Platform,
  RecordingPort,
  SettingsPort,
  SystemPort,
} from './types';

/**
 * The exact IPC surface the desktop app uses today. Phase 2 routes existing
 * call sites through this bridge without changing command names, arguments or
 * event payloads.
 */
export interface TauriBridge {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn>;
}

export function createTauriBridge(): TauriBridge {
  return {
    invoke: (command, args) => invoke(command, args),
    listen: <T>(event: string, handler: (payload: T) => void) =>
      listen<T>(event, (eventPayload) => handler(eventPayload.payload)),
  };
}

function notImplemented(port: string, method: string): never {
  throw new PlatformNotImplementedError(port, method);
}

/**
 * Desktop adapter skeleton.
 *
 * Existing Tauri call sites keep their current behavior: this adapter is not
 * used by them yet. The bridge above preserves the invoke/listen contract so
 * Phase 2 can migrate incrementally.
 */
export function createTauriPlatform(
  bridge: TauriBridge = createTauriBridge()
): Platform {
  const recording: RecordingPort = {
    // Phase 2 wiring: invoke('start_recording') or
    // invoke('start_recording_with_devices_and_meeting',
    //   { micDeviceName, systemDeviceName, meetingName })
    async start() {
      notImplemented('recording', 'start');
    },
    // Phase 2 wiring: invoke('pause_recording')
    async pause() {
      notImplemented('recording', 'pause');
    },
    // Phase 2 wiring: invoke('resume_recording')
    async resume() {
      notImplemented('recording', 'resume');
    },
    // Phase 2 wiring: invoke('stop_recording', { args: { save_path: savePath } })
    async stop() {
      notImplemented('recording', 'stop');
    },
    // Phase 2 wiring: invoke('get_recording_state')
    async getState() {
      notImplemented('recording', 'getState');
    },
  };

  const meetings: MeetingsPort = {
    // Phase 2 wiring: invoke('api_get_meetings')
    async list() {
      notImplemented('meetings', 'list');
    },
    // Phase 2 wiring: invoke('api_get_meeting', ...)
    async get() {
      notImplemented('meetings', 'get');
    },
    // Phase 2 wiring: invoke('api_save_transcript', ...)
    async save() {
      notImplemented('meetings', 'save');
    },
  };

  const settings: SettingsPort = {
    // Phase 2 wiring: invoke('api_get_model_config') / transcript config.
    async get() {
      notImplemented('settings', 'get');
    },
    // Phase 2 wiring: invoke('api_save_model_config') / transcript config.
    async set() {
      notImplemented('settings', 'set');
    },
  };

  const system: SystemPort = {
    kind: 'tauri',
    isDesktop: true,
    async openExternalUrl(url: string) {
      await bridge.invoke('open_external_url', { url });
    },
  };

  return { kind: 'tauri', recording, meetings, settings, system };
}
