import { PlatformNotImplementedError } from './errors';
import type {
  MeetingsPort,
  Platform,
  RecordingPort,
  SettingsPort,
  SystemPort,
} from './types';

function notImplemented(port: string, method: string): never {
  throw new PlatformNotImplementedError(port, method);
}

/**
 * Browser adapter skeleton.
 *
 * Recording, meetings and settings are wired in later phases (browser capture,
 * HandMeet API). Keeping them explicit now fixes the shape without touching the
 * existing desktop code paths.
 */
export function createWebPlatform(): Platform {
  const recording: RecordingPort = {
    async start() {
      notImplemented('recording', 'start');
    },
    async pause() {
      notImplemented('recording', 'pause');
    },
    async resume() {
      notImplemented('recording', 'resume');
    },
    async stop() {
      notImplemented('recording', 'stop');
    },
    async getState() {
      notImplemented('recording', 'getState');
    },
  };

  const meetings: MeetingsPort = {
    async list() {
      notImplemented('meetings', 'list');
    },
    async get() {
      notImplemented('meetings', 'get');
    },
    async save() {
      notImplemented('meetings', 'save');
    },
  };

  const settings: SettingsPort = {
    async get() {
      notImplemented('settings', 'get');
    },
    async set() {
      notImplemented('settings', 'set');
    },
  };

  const system: SystemPort = {
    kind: 'web',
    isDesktop: false,
    async openExternalUrl(url: string) {
      if (typeof window === 'undefined') {
        notImplemented('system', 'openExternalUrl (requires a browser window)');
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },
  };

  return { kind: 'web', recording, meetings, settings, system };
}
