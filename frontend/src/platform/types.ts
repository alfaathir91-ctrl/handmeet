/**
 * Contracts shared by the Web and Tauri platform adapters.
 *
 * Ports only contain capabilities with real migrated consumers. New methods
 * are added together with the code that uses them (see
 * docs/WEB_MIGRATION_MAP.md).
 */

import type {
  CancelSummaryResponse,
  MeetingMetadata,
  PaginatedTranscriptsResponse,
  ProcessTranscriptResponse,
  SummaryProcessResponse,
  Transcript,
  TranscriptUpdate,
} from '@/types';
import type {
  AnthropicModel,
  AudioDevice,
  AudioFileInfo,
  AudioLevelUpdate,
  AudioOutputInfo,
  AudioRecoveryStatus,
  BackendInfo,
  BuiltInDownloadProgressEvent,
  BuiltInModelInfo,
  CancelDownloadOutcome,
  ConfigActionResult,
  CustomOpenAIConfig,
  GroqModel,
  HomebrewDatabaseInfo,
  ImportError,
  ImportProgress,
  ImportResult,
  Meeting,
  MeetingTemplate,
  ModelConfig,
  ModelDownloadCompletePayload,
  ModelDownloadErrorEvent,
  ModelDownloadProgressEvent,
  ModelChangedEvent,
  NotificationSettings,
  OllamaModel,
  OnboardingStatus,
  OpenAIModel,
  OpenRouterModel,
  ParakeetDownloadProgressEvent,
  ParakeetModelInfo,
  PrivacyPane,
  ProcessTranscriptRequest,
  RawSummaryLanguagePreference,
  RecordingPreferences,
  RetranscriptionError,
  RetranscriptionProgress,
  RetranscriptionResult,
  RetranscriptionStarted,
  SaveModelConfigRequest,
  SaveTranscriptConfigRequest,
  SaveTranscriptRequest,
  SaveTranscriptResponse,
  ServerStatus,
  StartImportRequest,
  StartRetranscriptionRequest,
  SummaryGenerationCompletedEvent,
  SummaryLanguageDetectionResult,
  SystemFolder,
  TestConnectionResult,
  TranscriptSearchResult,
  TranscriptConfig,
  TranscriptionErrorPayload,
  TranscriptionStatus,
  WhisperModelInfo,
} from '@/types/platform';

export type * from '@/types/platform';
export type { PaginatedTranscriptsResponse, Transcript, TranscriptUpdate } from '@/types';

export type RuntimeKind = 'tauri' | 'web';
export type OsPlatform = 'macos' | 'windows' | 'linux' | 'unknown';
export type UnlistenFn = () => void;

// ---------------------------------------------------------------------------
// Preferences storage (Tauri plugin-store, localStorage on web)
// ---------------------------------------------------------------------------

export interface StoreLoadOptions {
  autoSave?: boolean | number;
  defaults?: Record<string, unknown>;
}

export interface StoreHandle {
  /**
   * False when the web adapter could not reach localStorage and is keeping
   * values in memory only. Tauri always returns true.
   */
  readonly persistent: boolean;
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  has(key: string): Promise<boolean>;
  save(): Promise<void>;
}

/**
 * Small preference stores only. Never use this for meeting data, transcripts,
 * audio or secrets; those belong to the database/audio storage or secure
 * storage.
 */
export interface StoragePort {
  load(name: string, options?: StoreLoadOptions): Promise<StoreHandle>;
}

// ---------------------------------------------------------------------------
// Recording (Phase 1 skeleton; wired in Phase 2B)
// ---------------------------------------------------------------------------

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
  total_pause_duration: number;
  current_pause_duration: number | null;
}

/** Payload of `recording-shutdown-progress`. */
export interface RecordingShutdownProgress {
  stage: 'stopping_audio' | 'processing_transcripts' | 'unloading_model' | 'finalizing' | 'complete';
  message: string;
  progress: number;
  /** Only present on the periodic updates while transcripts are draining. */
  detailed?: boolean;
  elapsed_seconds?: number;
}

export interface RecordingPort {
  start(options?: RecordingStartOptions): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(savePath: string): Promise<StopOutcome>;
  getState(): Promise<RecordingState>;
  hasAudioCheckpoints(meetingFolder: string): Promise<boolean>;
  recoverAudioFromCheckpoints(
    meetingFolder: string,
    sampleRate: number
  ): Promise<AudioRecoveryStatus>;
  cleanupCheckpoints(meetingFolder: string): Promise<void>;
  onError(callback: (message: string) => void): Promise<UnlistenFn>;
}

// ---------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------

export interface MeetingsPort {
  list(): Promise<Meeting[]>;
  get(meetingId: string): Promise<Meeting>;
  saveTranscript(request: SaveTranscriptRequest): Promise<SaveTranscriptResponse>;
  getTranscriptsPage(meetingId: string, limit: number, offset: number): Promise<PaginatedTranscriptsResponse>;
  listTemplates(): Promise<MeetingTemplate[]>;
  openMeetingFolder(meetingId: string): Promise<void>;
  getMeetingFolderPath(): Promise<string | null>;
  saveSummary(meetingId: string, summary: unknown): Promise<unknown>;
  deleteMeeting(meetingId: string): Promise<void>;
  saveMeetingTitle(meetingId: string, title: string): Promise<void>;
  searchTranscripts(query: string): Promise<TranscriptSearchResult[]>;
  getSummary(meetingId: string): Promise<SummaryProcessResponse>;
  getMetadata(meetingId: string): Promise<MeetingMetadata>;
  processTranscript(request: ProcessTranscriptRequest): Promise<ProcessTranscriptResponse>;
  cancelSummary(meetingId: string, processId: string): Promise<CancelSummaryResponse>;
  getSummaryLanguage(meetingId: string): Promise<RawSummaryLanguagePreference>;
  saveSummaryLanguage(
    meetingId: string,
    summaryLanguage: string | null
  ): Promise<RawSummaryLanguagePreference>;
  getDetectedSummaryLanguage(meetingId: string): Promise<RawSummaryLanguagePreference>;
  saveDetectedSummaryLanguage(
    meetingId: string,
    detectedSummaryLanguage: string | null
  ): Promise<RawSummaryLanguagePreference>;
  detectSummaryLanguage(transcriptTexts: string[]): Promise<SummaryLanguageDetectionResult>;
}

// ---------------------------------------------------------------------------
// Transcripts
// ---------------------------------------------------------------------------

/** Payload of `transcript-chunk-loss-detected`. */
export interface TranscriptChunkLoss {
  chunks_queued: number;
  chunks_completed: number;
  chunks_lost: number;
  message: string;
}

export interface TranscriptsPort {
  getHistory(): Promise<Transcript[]>;
  getStatus(): Promise<TranscriptionStatus>;
  onTranscriptUpdate(callback: (update: TranscriptUpdate) => void): Promise<UnlistenFn>;
  onTranscriptionError(callback: (error: TranscriptionErrorPayload) => void): Promise<UnlistenFn>;
  onSpeechDetected(callback: () => void): Promise<UnlistenFn>;
  onTranscriptChunkLoss(callback: (loss: TranscriptChunkLoss) => void): Promise<UnlistenFn>;
  startRetranscription(
    request: StartRetranscriptionRequest
  ): Promise<RetranscriptionStarted>;
  cancelRetranscription(): Promise<void>;
  onRetranscriptionProgress(
    callback: (progress: RetranscriptionProgress) => void
  ): Promise<UnlistenFn>;
  onRetranscriptionComplete(
    callback: (result: RetranscriptionResult) => void
  ): Promise<UnlistenFn>;
  onRetranscriptionError(
    callback: (error: RetranscriptionError) => void
  ): Promise<UnlistenFn>;
}

// ---------------------------------------------------------------------------
// Audio import
// ---------------------------------------------------------------------------

export interface ImportPort {
  selectAudioFile(): Promise<AudioFileInfo | null>;
  validateAudioFile(path: string): Promise<AudioFileInfo>;
  startImport(request: StartImportRequest): Promise<void>;
  cancelImport(): Promise<void>;
  onImportProgress(callback: (progress: ImportProgress) => void): Promise<UnlistenFn>;
  onImportComplete(callback: (result: ImportResult) => void): Promise<UnlistenFn>;
  onImportError(callback: (error: ImportError) => void): Promise<UnlistenFn>;
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

export interface WhisperModelsPort {
  init(): Promise<void>;
  getAvailableModels(): Promise<WhisperModelInfo[]>;
  loadModel(modelName: string): Promise<void>;
  getCurrentModel(): Promise<string | null>;
  isModelLoaded(): Promise<boolean>;
  transcribeAudio(audioData: number[]): Promise<string>;
  getModelsDirectory(): Promise<string>;
  downloadModel(modelName: string): Promise<void>;
  cancelDownload(modelName: string): Promise<CancelDownloadOutcome>;
  deleteCorruptedModel(modelName: string): Promise<string>;
  hasAvailableModels(): Promise<boolean>;
  validateModelReady(): Promise<string>;
  openModelsFolder(): Promise<void>;
}

export interface ParakeetModelsPort {
  init(): Promise<void>;
  getAvailableModels(): Promise<ParakeetModelInfo[]>;
  loadModel(modelName: string): Promise<void>;
  getCurrentModel(): Promise<string | null>;
  isModelLoaded(): Promise<boolean>;
  transcribeAudio(audioData: number[]): Promise<string>;
  getModelsDirectory(): Promise<string>;
  downloadModel(modelName: string): Promise<void>;
  cancelDownload(modelName: string): Promise<CancelDownloadOutcome>;
  deleteCorruptedModel(modelName: string): Promise<string>;
  hasAvailableModels(): Promise<boolean>;
  validateModelReady(): Promise<string>;
  openModelsFolder(): Promise<void>;
  retryDownload(modelName: string): Promise<void>;
}

export interface BuiltInModelsPort {
  getRecommendedModel(): Promise<string>;
  listModels(): Promise<BuiltInModelInfo[]>;
  getModelInfo(modelName: string): Promise<BuiltInModelInfo | null>;
  isModelReady(modelName: string, refresh?: boolean): Promise<boolean>;
  getAvailableModel(): Promise<string | null>;
  downloadModel(modelName: string): Promise<void>;
  cancelDownload(modelName: string): Promise<void>;
  deleteModel(modelName: string): Promise<void>;
  getModelsDirectory(): Promise<string>;
}

export interface OllamaModelsPort {
  listModels(endpoint: string | null): Promise<OllamaModel[]>;
  pullModel(modelName: string, endpoint: string | null): Promise<void>;
  deleteModel(modelName: string, endpoint: string | null): Promise<void>;
  onDownloadProgress(callback: (event: ModelDownloadProgressEvent) => void): Promise<UnlistenFn>;
  onDownloadComplete(callback: (event: ModelDownloadCompletePayload) => void): Promise<UnlistenFn>;
  onDownloadError(callback: (event: ModelDownloadErrorEvent) => void): Promise<UnlistenFn>;
}

export interface ModelsPort {
  whisper: WhisperModelsPort;
  parakeet: ParakeetModelsPort;
  builtinAi: BuiltInModelsPort;
  ollama: OllamaModelsPort;
  getOpenRouterModels(): Promise<OpenRouterModel[]>;
  getOpenAIModels(apiKey: string): Promise<OpenAIModel[]>;
  getAnthropicModels(apiKey: string): Promise<AnthropicModel[]>;
  getGroqModels(apiKey: string): Promise<GroqModel[]>;
  onWhisperDownloadProgress(callback: (event: ModelDownloadProgressEvent) => void): Promise<UnlistenFn>;
  onWhisperDownloadComplete(callback: (event: ModelDownloadCompletePayload) => void): Promise<UnlistenFn>;
  onWhisperDownloadError(callback: (event: ModelDownloadErrorEvent) => void): Promise<UnlistenFn>;
  onParakeetDownloadProgress(callback: (event: ParakeetDownloadProgressEvent) => void): Promise<UnlistenFn>;
  onParakeetDownloadComplete(callback: (event: ModelDownloadCompletePayload) => void): Promise<UnlistenFn>;
  onParakeetDownloadError(callback: (event: ModelDownloadErrorEvent) => void): Promise<UnlistenFn>;
  onBuiltInAiDownloadProgress(callback: (event: BuiltInDownloadProgressEvent) => void): Promise<UnlistenFn>;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface SettingsPort {
  getTranscriptConfig(): Promise<TranscriptConfig>;
  saveTranscriptConfig(config: SaveTranscriptConfigRequest): Promise<void>;
  getModelConfig(): Promise<ModelConfig>;
  saveModelConfig(config: SaveModelConfigRequest): Promise<void>;
  getApiKey(provider: string): Promise<string>;
  getTranscriptApiKey(provider: string): Promise<string>;
  getRecordingPreferences(): Promise<RecordingPreferences>;
  setRecordingPreferences(preferences: RecordingPreferences): Promise<void>;
  getCustomOpenAIConfig(): Promise<CustomOpenAIConfig | null>;
  saveCustomOpenAIConfig(config: CustomOpenAIConfig): Promise<ConfigActionResult>;
  testCustomOpenAIConnection(
    endpoint: string,
    apiKey: string | null,
    model: string
  ): Promise<TestConnectionResult>;
  getAutoGenerateSetting(): Promise<boolean>;
  getAudioBackendInfo(): Promise<BackendInfo[]>;
  getCurrentAudioBackend(): Promise<string>;
  setAudioBackend(backend: string): Promise<void>;
  setLanguagePreference(language: string): Promise<void>;
  getNotificationSettings(): Promise<NotificationSettings>;
  setNotificationSettings(settings: NotificationSettings): Promise<void>;
  onModelConfigUpdated(callback: (config: ModelConfig) => void): Promise<UnlistenFn>;
  emitModelConfigUpdated(config: ModelConfig): Promise<void>;
}

// ---------------------------------------------------------------------------
// System / audio
// ---------------------------------------------------------------------------

export interface SystemPort {
  readonly kind: RuntimeKind;
  readonly isDesktop: boolean;
  openExternalUrl(url: string): Promise<void>;
  openFolder(folder: SystemFolder): Promise<void>;
  openSystemSettings(preferencePane: PrivacyPane): Promise<void>;
  getDatabaseDirectory(): Promise<string>;
  getDefaultRecordingsFolderPath(): Promise<string>;
  getOsPlatform(): Promise<OsPlatform>;
  getAppVersion(): Promise<string>;
  /** What the local server still needs. Web only: the desktop app has no such server. */
  getServerStatus(): Promise<ServerStatus>;
  doodleSync(): Promise<string | null>;
  toggleConsole(): Promise<unknown>;
  showConsole(): Promise<unknown>;
  hideConsole(): Promise<unknown>;
  /** Native window file drag & drop. The browser adapter never emits these. */
  onFileDragEnter(callback: () => void): Promise<UnlistenFn>;
  onFileDragLeave(callback: () => void): Promise<UnlistenFn>;
  onFileDrop(callback: (paths: string[]) => void): Promise<UnlistenFn>;
}

export interface AudioPort {
  readAudioFile(filePath: string): Promise<number[]>;
  getActiveAudioOutput(): Promise<AudioOutputInfo>;
  listDevices(): Promise<AudioDevice[]>;
  startLevelMonitoring(deviceNames: string[]): Promise<void>;
  stopLevelMonitoring(): Promise<void>;
  onAudioLevels(callback: (update: AudioLevelUpdate) => void): Promise<UnlistenFn>;
  requestMicrophonePermission(): Promise<boolean>;
  requestSystemAudioPermission(): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// Database import / initialization
// ---------------------------------------------------------------------------

export interface DatabasePort {
  checkHomebrewDatabase(path: string): Promise<HomebrewDatabaseInfo | null>;
  importAndInitializeDatabase(legacyDbPath: string): Promise<void>;
  selectLegacyDatabasePath(): Promise<string | null>;
  detectLegacyDatabase(selectedPath: string): Promise<string | null>;
  initializeFreshDatabase(): Promise<void>;
  isFirstLaunch(): Promise<boolean>;
  findDefaultLegacyDatabase(): Promise<string | null>;
}

// ---------------------------------------------------------------------------
// Onboarding (desktop only)
// ---------------------------------------------------------------------------

export interface OnboardingPort {
  getStatus(): Promise<OnboardingStatus | null>;
  saveStatus(status: OnboardingStatus): Promise<void>;
  complete(model: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Analytics (desktop only; the web version never sends analytics)
// ---------------------------------------------------------------------------

export interface AnalyticsPort {
  init(): Promise<void>;
  disable(): Promise<void>;
  isEnabled(): Promise<boolean>;
  trackEvent(eventName: string, properties?: Record<string, string>): Promise<void>;
  identify(userId: string, properties?: Record<string, string>): Promise<void>;
  startSession(userId: string): Promise<string>;
  endSession(): Promise<void>;
  isSessionActive(): Promise<boolean>;
  trackDailyActiveUser(): Promise<void>;
  trackUserFirstLaunch(): Promise<void>;
  trackMeetingStarted(meetingId: string): Promise<void>;
  trackRecordingStarted(meetingId: string): Promise<void>;
  trackRecordingStopped(meetingId: string, durationSeconds?: number): Promise<void>;
  trackMeetingDeleted(meetingId: string): Promise<void>;
  trackSettingsChanged(settingType: string, newValue: string): Promise<void>;
  trackFeatureUsed(featureName: string): Promise<void>;
  trackSummaryGenerationCompleted(event: SummaryGenerationCompletedEvent): Promise<void>;
  trackSummaryRegenerated(modelProvider: string, modelName: string): Promise<void>;
  trackModelChanged(event: ModelChangedEvent): Promise<void>;
  trackCustomPromptUsed(promptLength: number): Promise<void>;
  trackConsentEnabled(): Promise<void>;
  trackConsentDisabled(): Promise<void>;
  trackTransparencyViewed(): Promise<void>;
}

export interface Platform {
  readonly kind: RuntimeKind;
  readonly recording: RecordingPort;
  readonly meetings: MeetingsPort;
  readonly transcripts: TranscriptsPort;
  readonly models: ModelsPort;
  readonly settings: SettingsPort;
  readonly system: SystemPort;
  readonly audio: AudioPort;
  readonly database: DatabasePort;
  readonly storage: StoragePort;
  readonly audioImport: ImportPort;
  readonly onboarding: OnboardingPort;
  readonly analytics: AnalyticsPort;
}
