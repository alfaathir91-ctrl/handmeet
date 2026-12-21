/**
 * Minimal contracts shared by the Web and Tauri platform adapters.
 *
 * These ports are intentionally small. They describe the seams the frontend
 * will migrate to in later phases; no existing call site is wired to them yet.
 */

export type RuntimeKind = 'tauri' | 'web';

export interface RecordingStartOptions {
  micDeviceName?: string | null;
  systemDeviceName?: string | null;
  meetingName?: string;
}

export type StopOutcome = 'stopped' | 'already_stopping' | 'not_active';

export interface RecordingState {
  is_recording: boolean;
  is_paused: boolean;
  is_active: boolean;
  recording_duration: number | null;
  active_duration: number | null;
}

export interface RecordingPort {
  start(options?: RecordingStartOptions): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(savePath: string): Promise<StopOutcome>;
  getState(): Promise<RecordingState>;
}

export interface MeetingRecord {
  id: string;
  title: string;
}

export interface MeetingsPort {
  list(): Promise<MeetingRecord[]>;
  get(id: string): Promise<MeetingRecord | null>;
  save(meeting: MeetingRecord): Promise<void>;
}

export interface SettingsPort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export interface SystemPort {
  readonly kind: RuntimeKind;
  readonly isDesktop: boolean;
  openExternalUrl(url: string): Promise<void>;
}

export interface Platform {
  readonly kind: RuntimeKind;
  readonly recording: RecordingPort;
  readonly meetings: MeetingsPort;
  readonly settings: SettingsPort;
  readonly system: SystemPort;
}
