/**
 * Shared data contracts for the platform ports.
 *
 * This module is a leaf (it only imports app-level types) so both
 * `src/platform/*` and existing services/libraries can depend on it without
 * creating runtime import cycles.
 */

import type { Transcript } from './index';

// ---------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------

export interface Meeting {
  id: string;
  title: string;
  [key: string]: any; // Allow additional properties from backend
}

export interface SaveTranscriptRequest {
  meetingTitle: string;
  transcripts: Transcript[];
  folderPath: string | null;
}

export interface SaveTranscriptResponse {
  meeting_id: string;
}

export interface MeetingTemplate {
  id: string;
  name: string;
  description: string;
}

export interface TranscriptSearchResult {
  id: string;
  title: string;
  matchContext: string;
  timestamp: string;
}

// ---------------------------------------------------------------------------
// Transcripts / transcription events
// ---------------------------------------------------------------------------

export interface TranscriptionStatus {
  chunks_in_queue: number;
  is_processing: boolean;
  last_activity_ms: number;
}

export interface TranscriptionErrorPayload {
  error: string;
  userMessage: string;
  actionable: boolean;
  phase: 'startup' | 'active';
}

export interface RetranscriptionProgress {
  meeting_id: string;
  stage: string;
  progress_percentage: number;
  message: string;
}

export interface RetranscriptionResult {
  meeting_id: string;
  segments_count: number;
  duration_seconds: number;
  language: string | null;
}

export interface RetranscriptionError {
  meeting_id: string;
  error: string;
}

export interface RetranscriptionStarted {
  meeting_id: string;
  message: string;
}

export interface StartRetranscriptionRequest {
  meetingId: string;
  meetingFolderPath: string;
  language: string | null;
  model: string | null;
  provider: string | null;
}

// ---------------------------------------------------------------------------
// Audio import
// ---------------------------------------------------------------------------

export interface AudioFileInfo {
  path: string;
  filename: string;
  duration_seconds: number;
  size_bytes: number;
  format: string;
}

export interface ImportProgress {
  stage: string;
  progress_percentage: number;
  message: string;
}

export interface ImportResult {
  meeting_id: string;
  title: string;
  segments_count: number;
  duration_seconds: number;
}

export interface ImportError {
  error: string;
}

export interface StartImportRequest {
  sourcePath: string;
  title: string;
  language: string | null;
  model: string | null;
  provider: string | null;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export type TranscriptProvider =
  | 'localWhisper'
  | 'parakeet'
  | 'deepgram'
  | 'elevenLabs'
  | 'groq'
  | 'openai';

export interface TranscriptConfig {
  provider: TranscriptProvider;
  model: string;
  apiKey?: string | null;
}

export interface SaveTranscriptConfigRequest {
  provider: TranscriptProvider;
  model: string;
  apiKey: string | null;
}

export type SummaryProvider =
  | 'ollama'
  | 'groq'
  | 'claude'
  | 'openai'
  | 'openrouter'
  | 'builtin-ai'
  | 'custom-openai';

export interface ModelConfig {
  provider: SummaryProvider;
  model: string;
  whisperModel: string;
  /**
   * @deprecated Use providerApiKeys from ConfigContext instead.
   * This field may contain stale data when provider changes without saving.
   */
  apiKey?: string | null;
  ollamaEndpoint?: string | null;
  // Custom OpenAI fields (only populated when provider is 'custom-openai')
  customOpenAIEndpoint?: string | null;
  customOpenAIModel?: string | null;
  customOpenAIApiKey?: string | null;
  maxTokens?: number | null;
  temperature?: number | null;
  topP?: number | null;
}

export interface SaveModelConfigRequest {
  provider: SummaryProvider;
  model: string;
  whisperModel: string;
  apiKey?: string | null;
  ollamaEndpoint?: string | null;
}

export interface CustomOpenAIConfig {
  endpoint: string;
  apiKey: string | null;
  model: string;
  maxTokens: number | null;
  temperature: number | null;
  topP: number | null;
  displayName?: string | null;
}

export interface ConfigActionResult {
  status: string;
  message: string;
}

export interface TestConnectionResult extends ConfigActionResult {
  http_status?: number;
}

export interface RecordingPreferences {
  device_selection_version: [number, number];
  save_folder: string;
  auto_save: boolean;
  file_format: string;
  preferred_mic_device: string | null;
  preferred_system_device: string | null;
  /** macOS only. */
  system_audio_backend?: string | null;
}

export interface NotificationSettings {
  recording_notifications: boolean;
  time_based_reminders: boolean;
  meeting_reminders: boolean;
  respect_do_not_disturb: boolean;
  notification_sound: boolean;
  system_permission_granted: boolean;
  consent_given: boolean;
  manual_dnd_mode: boolean;
  notification_preferences: {
    show_recording_started: boolean;
    show_recording_stopped: boolean;
    show_recording_paused: boolean;
    show_recording_resumed: boolean;
    show_transcription_complete: boolean;
    show_meeting_reminders: boolean;
    show_system_errors: boolean;
    meeting_reminder_minutes: number[];
  };
}

// ---------------------------------------------------------------------------
// Model management (Whisper, Parakeet, Built-in AI, Ollama, cloud providers)
// ---------------------------------------------------------------------------

export type ModelAccuracy = 'High' | 'Good' | 'Decent';
export type WhisperProcessingSpeed = 'Slow' | 'Medium' | 'Fast' | 'Very Fast';
export type ParakeetProcessingSpeed = WhisperProcessingSpeed | 'Ultra Fast';

export type ModelStatus =
  | 'Available'
  | 'Missing'
  | { Downloading: { progress: number } }
  | { Error: string }
  | { Corrupted: { file_size: number; expected_min_size: number } };

export type CancelDownloadOutcome = 'cancelled' | 'pending';

export interface WhisperModelInfo {
  name: string;
  path: string;
  size_mb: number;
  accuracy: ModelAccuracy;
  speed: WhisperProcessingSpeed;
  status: ModelStatus;
  description?: string;
  /** Web only: the server marks the model to start with. */
  recommended?: boolean;
}

export type QuantizationType = 'FP32' | 'Int8';

export interface ParakeetModelInfo {
  name: string;
  path: string;
  size_mb: number;
  accuracy: ModelAccuracy;
  speed: ParakeetProcessingSpeed;
  status: ModelStatus;
  description?: string;
  quantization: QuantizationType;
}

export type ParakeetDownloadEventStatus = 'downloading' | 'completed' | 'cancelled';

export interface ParakeetDownloadProgressEvent {
  modelName: string;
  progress: number;
  downloaded_bytes?: number;
  total_bytes?: number;
  downloaded_mb?: number;
  total_mb?: number;
  speed_mbps?: number;
  status: ParakeetDownloadEventStatus;
}

export type BuiltInModelStatus =
  | { type: 'not_downloaded' }
  | { type: 'downloading'; progress: number }
  | { type: 'available' }
  | { type: 'corrupted'; file_size: number; expected_min_size: number }
  | { type: 'error'; Error: string };

export interface BuiltInModelInfo {
  name: string;
  display_name: string;
  status: BuiltInModelStatus;
  path: string;
  size_mb: number;
  context_size: number;
  description: string;
  gguf_file: string;
}

export interface ModelDownloadProgressEvent {
  modelName: string;
  progress: number;
}

export interface ModelDownloadCompletePayload {
  modelName: string;
}

export interface ModelDownloadErrorEvent {
  modelName: string;
  error: string;
}

export interface BuiltInDownloadProgressEvent {
  model: string;
  progress: number;
  downloaded_mb?: number;
  total_mb?: number;
  speed_mbps?: number;
  status: string;
  error?: string;
}

export interface OllamaModel {
  name: string;
  id: string;
  size: string;
  modified: string;
}

export interface OpenRouterModel {
  id: string;
  name: string;
  context_length?: number;
  prompt_price?: string;
  completion_price?: string;
}

export interface OpenAIModel {
  id: string;
}

export interface AnthropicModel {
  id: string;
  display_name?: string;
}

export interface GroqModel {
  id: string;
  owned_by?: string;
}

// ---------------------------------------------------------------------------
// Local server status (web only)
// ---------------------------------------------------------------------------

export interface ServerStatus {
  whisper: {
    /** The programs that read audio and transcribe. They come with the first model. */
    engine_installed: boolean;
    /** Models that are ready to use, such as `small`. */
    models: string[];
  };
  ollama: {
    state: 'ready' | 'no_model' | 'not_running' | 'not_installed';
    /** Models on this computer. Ollama cloud models are left out. */
    models: string[];
  };
  disk: {
    state: 'ready' | 'low' | 'full';
    free_bytes: number;
    minimum_bytes: number;
    recommended_bytes: number;
    data_dir: string;
  };
}

// ---------------------------------------------------------------------------
// System / audio
// ---------------------------------------------------------------------------

export type SystemFolder = 'database' | 'models' | 'recordings';
export type PrivacyPane = 'Privacy_Microphone' | 'Privacy_ScreenCapture';

export interface AudioOutputInfo {
  device_name: string;
  is_bluetooth: boolean;
  sample_rate: number | null;
  device_type: string;
}

export interface AudioDevice {
  /** Exact device ID. Identity only: never shown to the user when a label exists. */
  name: string;
  device_type: 'Input' | 'Output';
  /** Human-readable label. Absent on macOS/Windows. */
  label?: string;
  is_default?: boolean;
}

export interface AudioLevelData {
  device_name: string;
  device_type: string;
  rms_level: number;
  peak_level: number;
  is_active: boolean;
}

export interface AudioLevelUpdate {
  timestamp: number;
  levels: AudioLevelData[];
}

export interface BackendInfo {
  id: string;
  name: string;
  description: string;
}

export interface AudioRecoveryStatus {
  status: string; // "success" | "partial" | "failed" | "none"
  chunk_count: number;
  estimated_duration_seconds: number;
  audio_file_path?: string | null;
  message: string;
}

export interface HomebrewDatabaseInfo {
  exists: boolean;
  size: number;
}

export type SummaryLanguageStorage = 'metadata' | 'local_fallback';

export interface MeetingSummaryLanguagePreference {
  language: string | null;
  storage: SummaryLanguageStorage;
}

/** Older desktop builds answer with a bare language code or null. */
export type RawSummaryLanguagePreference = MeetingSummaryLanguagePreference | string | null;

export type SummaryLanguageDetectionReason =
  | 'detected'
  | 'tie'
  | 'low_confidence'
  | 'unsupported'
  | 'empty';

export interface SummaryLanguageDetectionResult {
  language: string | null;
  reason: SummaryLanguageDetectionReason;
}

export interface ProcessTranscriptRequest {
  text: string;
  /** Provider id; the native command calls this argument `model`. */
  model: string;
  modelName: string;
  meetingId: string;
  chunkSize: number;
  overlap: number;
  customPrompt: string;
  templateId: string;
  summaryLanguage: string | null;
}

export interface OnboardingStatus {
  version: string;
  completed: boolean;
  current_step: number;
  model_status: {
    parakeet: string;
    summary: string;
    selected_summary_model?: string;
  };
  last_updated: string;
}

export interface SummaryGenerationCompletedEvent {
  modelProvider: string;
  modelName: string;
  success: boolean;
  durationSeconds?: number;
  errorMessage?: string;
}

export interface ModelChangedEvent {
  oldProvider: string;
  oldModel: string;
  newProvider: string;
  newModel: string;
}
