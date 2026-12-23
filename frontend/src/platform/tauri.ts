import { invoke } from '@tauri-apps/api/core';
import { emit, listen, type Event as TauriEvent, type UnlistenFn } from '@tauri-apps/api/event';

import type {
  CancelSummaryResponse,
  MeetingMetadata,
  ProcessTranscriptResponse,
  SummaryProcessResponse,
} from '@/types';

import { PlatformNotImplementedError } from './errors';
import type {
  AnalyticsPort,
  AudioDevice,
  AudioLevelUpdate,
  AudioPort,
  AudioOutputInfo,
  AudioRecoveryStatus,
  BackendInfo,
  BuiltInDownloadProgressEvent,
  BuiltInModelInfo,
  BuiltInModelsPort,
  CancelDownloadOutcome,
  ConfigActionResult,
  AudioFileInfo,
  CustomOpenAIConfig,
  DatabasePort,
  HomebrewDatabaseInfo,
  ImportError,
  ImportPort,
  ImportProgress,
  ImportResult,
  MeetingsPort,
  Meeting,
  MeetingTemplate,
  ModelConfig,
  ModelDownloadCompletePayload,
  ModelDownloadErrorEvent,
  ModelDownloadProgressEvent,
  ModelsPort,
  NotificationSettings,
  OllamaModel,
  OnboardingPort,
  OnboardingStatus,
  OllamaModelsPort,
  OpenAIModel,
  OpenRouterModel,
  AnthropicModel,
  GroqModel,
  Platform,
  RecordingPort,
  SettingsPort,
  SystemFolder,
  SystemPort,
  TranscriptConfig,
  TranscriptsPort,
  TranscriptChunkLoss,
  TranscriptionErrorPayload,
  TranscriptionStatus,
  WhisperModelInfo,
  ParakeetDownloadProgressEvent,
  ParakeetModelInfo,
  ParakeetModelsPort,
  WhisperModelsPort,
  PaginatedTranscriptsResponse,
  PrivacyPane,
  RawSummaryLanguagePreference,
  RecordingPreferences,
  RetranscriptionError,
  RetranscriptionProgress,
  RetranscriptionResult,
  RetranscriptionStarted,
  SaveTranscriptConfigRequest,
  SaveModelConfigRequest,
  SaveTranscriptRequest,
  SaveTranscriptResponse,
  StartImportRequest,
  StartRetranscriptionRequest,
  StoragePort,
  SummaryLanguageDetectionResult,
  TestConnectionResult,
  Transcript,
  TranscriptSearchResult,
  TranscriptUpdate,
  UnlistenFn as PlatformUnlistenFn,
} from './types';

export type { TauriEvent };

/**
 * The exact IPC surface the desktop app uses today.
 *
 * `listen` mirrors `@tauri-apps/api/event`'s `listen`: the handler receives the
 * full Tauri `Event<T>` (`{ event, id, payload }`) untouched so migrated call
 * sites keep the same contract as before.
 */
export interface TauriBridge {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(event: string, handler: (event: TauriEvent<T>) => void): Promise<UnlistenFn>;
  emit(event: string, payload?: unknown): Promise<void>;
}

export function createTauriBridge(): TauriBridge {
  return {
    invoke: <T>(command: string, args?: Record<string, unknown>) => invoke<T>(command, args),
    listen: <T>(event: string, handler: (event: TauriEvent<T>) => void) =>
      listen<T>(event, handler),
    emit: (event: string, payload?: unknown) => emit(event, payload),
  };
}

function notImplemented(port: string, method: string): never {
  throw new PlatformNotImplementedError(port, method);
}

/**
 * Desktop adapter.
 *
 * Every port method forwards the exact command name, argument object and event
 * name/payload the desktop app used before migration. Errors from Tauri are
 * propagated unchanged.
 */
export function createTauriPlatform(
  bridge: TauriBridge = createTauriBridge()
): Platform {
  const subscribe = <T>(
    event: string,
    callback: (payload: T) => void
  ): Promise<PlatformUnlistenFn> => bridge.listen<T>(event, (e) => callback(e.payload));

  const recording: RecordingPort = {
    // Phase 2B wiring: invoke('start_recording') or
    // invoke('start_recording_with_devices_and_meeting',
    //   { micDeviceName, systemDeviceName, meetingName })
    async start() {
      notImplemented('recording', 'start');
    },
    // Phase 2B wiring: invoke('pause_recording')
    async pause() {
      notImplemented('recording', 'pause');
    },
    // Phase 2B wiring: invoke('resume_recording')
    async resume() {
      notImplemented('recording', 'resume');
    },
    // Phase 2B wiring: invoke('stop_recording', { args: { save_path: savePath } })
    async stop() {
      notImplemented('recording', 'stop');
    },
    // Phase 2B wiring: invoke('get_recording_state')
    async getState() {
      notImplemented('recording', 'getState');
    },
    hasAudioCheckpoints: (meetingFolder: string) =>
      bridge.invoke<boolean>('has_audio_checkpoints', { meetingFolder }),
    recoverAudioFromCheckpoints: (meetingFolder: string, sampleRate: number) =>
      bridge.invoke<AudioRecoveryStatus>('recover_audio_from_checkpoints', {
        meetingFolder,
        sampleRate,
      }),
    cleanupCheckpoints: (meetingFolder: string) =>
      bridge.invoke<void>('cleanup_checkpoints', { meetingFolder }),
    onError: (callback: (message: string) => void) =>
      subscribe<string>('recording-error', callback),
  };

  const meetings: MeetingsPort = {
    list: () => bridge.invoke<Meeting[]>('api_get_meetings'),
    get: (meetingId: string) => bridge.invoke<Meeting>('api_get_meeting', { meetingId }),
    saveTranscript: ({ meetingTitle, transcripts, folderPath }: SaveTranscriptRequest) =>
      bridge.invoke<SaveTranscriptResponse>('api_save_transcript', {
        meetingTitle,
        transcripts,
        folderPath,
      }),
    getTranscriptsPage: (meetingId: string, limit: number, offset: number) =>
      bridge.invoke<PaginatedTranscriptsResponse>('api_get_meeting_transcripts', {
        meetingId,
        limit,
        offset,
      }),
    listTemplates: () => bridge.invoke<MeetingTemplate[]>('api_list_templates'),
    openMeetingFolder: (meetingId: string) =>
      bridge.invoke<void>('open_meeting_folder', { meetingId }),
    getMeetingFolderPath: () =>
      bridge.invoke<string | null>('get_meeting_folder_path'),
    saveSummary: (meetingId, summary) =>
      bridge.invoke<unknown>('api_save_meeting_summary', { meetingId, summary }),
    deleteMeeting: (meetingId: string) =>
      bridge.invoke<void>('api_delete_meeting', { meetingId }),
    saveMeetingTitle: (meetingId: string, title: string) =>
      bridge.invoke<void>('api_save_meeting_title', { meetingId, title }),
    searchTranscripts: (query: string) =>
      bridge.invoke<TranscriptSearchResult[]>('api_search_transcripts', { query }),
    getSummary: (meetingId: string) =>
      bridge.invoke<SummaryProcessResponse>('api_get_summary', { meetingId }),
    getMetadata: (meetingId: string) =>
      bridge.invoke<MeetingMetadata>('api_get_meeting_metadata', { meetingId }),
    processTranscript: (request) =>
      bridge.invoke<ProcessTranscriptResponse>('api_process_transcript', { ...request }),
    cancelSummary: (meetingId: string, processId: string) =>
      bridge.invoke<CancelSummaryResponse>('api_cancel_summary', { meetingId, processId }),
    getSummaryLanguage: (meetingId: string) =>
      bridge.invoke<RawSummaryLanguagePreference>('api_get_meeting_summary_language', {
        meetingId,
      }),
    saveSummaryLanguage: (meetingId: string, summaryLanguage: string | null) =>
      bridge.invoke<RawSummaryLanguagePreference>('api_save_meeting_summary_language', {
        meetingId,
        summaryLanguage,
      }),
    getDetectedSummaryLanguage: (meetingId: string) =>
      bridge.invoke<RawSummaryLanguagePreference>('api_get_meeting_detected_summary_language', {
        meetingId,
      }),
    saveDetectedSummaryLanguage: (
      meetingId: string,
      detectedSummaryLanguage: string | null
    ) =>
      bridge.invoke<RawSummaryLanguagePreference>('api_save_meeting_detected_summary_language', {
        meetingId,
        detectedSummaryLanguage,
      }),
    detectSummaryLanguage: (transcriptTexts: string[]) =>
      bridge.invoke<SummaryLanguageDetectionResult>('api_detect_transcript_summary_language', {
        transcriptTexts,
      }),
  };

  const transcripts: TranscriptsPort = {
    getHistory: () => bridge.invoke<Transcript[]>('get_transcript_history'),
    getStatus: () => bridge.invoke<TranscriptionStatus>('get_transcription_status'),
    onTranscriptUpdate: (callback: (update: TranscriptUpdate) => void) =>
      subscribe<TranscriptUpdate>('transcript-update', callback),
    onTranscriptionError: (callback: (error: TranscriptionErrorPayload) => void) =>
      subscribe<TranscriptionErrorPayload>('transcription-error', callback),
    onSpeechDetected: (callback: () => void) =>
      bridge.listen('speech-detected', () => callback()),
    onTranscriptChunkLoss: (callback: (loss: TranscriptChunkLoss) => void) =>
      subscribe<TranscriptChunkLoss>('transcript-chunk-loss-detected', callback),
    startRetranscription: ({
      meetingId,
      meetingFolderPath,
      language,
      model,
      provider,
    }: StartRetranscriptionRequest) =>
      bridge.invoke<RetranscriptionStarted>('start_retranscription_command', {
        meetingId,
        meetingFolderPath,
        language,
        model,
        provider,
      }),
    cancelRetranscription: () =>
      bridge.invoke<void>('cancel_retranscription_command'),
    onRetranscriptionProgress: (
      callback: (progress: RetranscriptionProgress) => void
    ) => subscribe<RetranscriptionProgress>('retranscription-progress', callback),
    onRetranscriptionComplete: (
      callback: (result: RetranscriptionResult) => void
    ) => subscribe<RetranscriptionResult>('retranscription-complete', callback),
    onRetranscriptionError: (callback: (error: RetranscriptionError) => void) =>
      subscribe<RetranscriptionError>('retranscription-error', callback),
  };

  const whisper: WhisperModelsPort = {
    init: () => bridge.invoke<void>('whisper_init'),
    getAvailableModels: () =>
      bridge.invoke<WhisperModelInfo[]>('whisper_get_available_models'),
    loadModel: (modelName: string) => bridge.invoke<void>('whisper_load_model', { modelName }),
    getCurrentModel: () => bridge.invoke<string | null>('whisper_get_current_model'),
    isModelLoaded: () => bridge.invoke<boolean>('whisper_is_model_loaded'),
    transcribeAudio: (audioData: number[]) =>
      bridge.invoke<string>('whisper_transcribe_audio', { audioData }),
    getModelsDirectory: () => bridge.invoke<string>('whisper_get_models_directory'),
    downloadModel: (modelName: string) =>
      bridge.invoke<void>('whisper_download_model', { modelName }),
    cancelDownload: (modelName: string) =>
      bridge.invoke<CancelDownloadOutcome>('whisper_cancel_download', { modelName }),
    deleteCorruptedModel: (modelName: string) =>
      bridge.invoke<string>('whisper_delete_corrupted_model', { modelName }),
    hasAvailableModels: () => bridge.invoke<boolean>('whisper_has_available_models'),
    validateModelReady: () => bridge.invoke<string>('whisper_validate_model_ready'),
    openModelsFolder: () => bridge.invoke<void>('open_models_folder'),
  };

  const parakeet: ParakeetModelsPort = {
    init: () => bridge.invoke<void>('parakeet_init'),
    getAvailableModels: () =>
      bridge.invoke<ParakeetModelInfo[]>('parakeet_get_available_models'),
    loadModel: (modelName: string) => bridge.invoke<void>('parakeet_load_model', { modelName }),
    getCurrentModel: () => bridge.invoke<string | null>('parakeet_get_current_model'),
    isModelLoaded: () => bridge.invoke<boolean>('parakeet_is_model_loaded'),
    transcribeAudio: (audioData: number[]) =>
      bridge.invoke<string>('parakeet_transcribe_audio', { audioData }),
    getModelsDirectory: () => bridge.invoke<string>('parakeet_get_models_directory'),
    downloadModel: (modelName: string) =>
      bridge.invoke<void>('parakeet_download_model', { modelName }),
    cancelDownload: (modelName: string) =>
      bridge.invoke<CancelDownloadOutcome>('parakeet_cancel_download', { modelName }),
    deleteCorruptedModel: (modelName: string) =>
      bridge.invoke<string>('parakeet_delete_corrupted_model', { modelName }),
    hasAvailableModels: () => bridge.invoke<boolean>('parakeet_has_available_models'),
    validateModelReady: () => bridge.invoke<string>('parakeet_validate_model_ready'),
    openModelsFolder: () => bridge.invoke<void>('open_parakeet_models_folder'),
    retryDownload: (modelName: string) =>
      bridge.invoke<void>('parakeet_retry_download', { modelName }),
  };

  const builtinAi: BuiltInModelsPort = {
    getRecommendedModel: () => bridge.invoke<string>('builtin_ai_get_recommended_model'),
    listModels: () => bridge.invoke<BuiltInModelInfo[]>('builtin_ai_list_models'),
    getModelInfo: (modelName: string) =>
      bridge.invoke<BuiltInModelInfo | null>('builtin_ai_get_model_info', { modelName }),
    isModelReady: (modelName: string, refresh: boolean = false) =>
      bridge.invoke<boolean>('builtin_ai_is_model_ready', { modelName, refresh }),
    getAvailableModel: () =>
      bridge.invoke<string | null>('builtin_ai_get_available_summary_model'),
    downloadModel: (modelName: string) =>
      bridge.invoke<void>('builtin_ai_download_model', { modelName }),
    cancelDownload: (modelName: string) =>
      bridge.invoke<void>('builtin_ai_cancel_download', { modelName }),
    deleteModel: (modelName: string) =>
      bridge.invoke<void>('builtin_ai_delete_model', { modelName }),
    getModelsDirectory: () => bridge.invoke<string>('builtin_ai_get_models_directory'),
  };

  const ollama: OllamaModelsPort = {
    listModels: (endpoint: string | null) =>
      bridge.invoke<OllamaModel[]>('get_ollama_models', { endpoint }),
    pullModel: (modelName: string, endpoint: string | null) =>
      bridge.invoke<void>('pull_ollama_model', { modelName, endpoint }),
    deleteModel: (modelName: string, endpoint: string | null) =>
      bridge.invoke<void>('delete_ollama_model', { modelName, endpoint }),
    onDownloadProgress: (callback: (event: ModelDownloadProgressEvent) => void) =>
      subscribe<ModelDownloadProgressEvent>('ollama-model-download-progress', callback),
    onDownloadComplete: (callback: (event: ModelDownloadCompletePayload) => void) =>
      subscribe<ModelDownloadCompletePayload>('ollama-model-download-complete', callback),
    onDownloadError: (callback: (event: ModelDownloadErrorEvent) => void) =>
      subscribe<ModelDownloadErrorEvent>('ollama-model-download-error', callback),
  };

  const models: ModelsPort = {
    whisper,
    parakeet,
    builtinAi,
    ollama,
    getOpenRouterModels: () => bridge.invoke<OpenRouterModel[]>('get_openrouter_models'),
    getOpenAIModels: (apiKey: string) =>
      bridge.invoke<OpenAIModel[]>('get_openai_models', { apiKey }),
    getAnthropicModels: (apiKey: string) =>
      bridge.invoke<AnthropicModel[]>('get_anthropic_models', { apiKey }),
    getGroqModels: (apiKey: string) =>
      bridge.invoke<GroqModel[]>('get_groq_models', { apiKey }),
    onWhisperDownloadProgress: (callback: (event: ModelDownloadProgressEvent) => void) =>
      subscribe<ModelDownloadProgressEvent>('model-download-progress', callback),
    onWhisperDownloadComplete: (callback: (event: ModelDownloadCompletePayload) => void) =>
      subscribe<ModelDownloadCompletePayload>('model-download-complete', callback),
    onWhisperDownloadError: (callback: (event: ModelDownloadErrorEvent) => void) =>
      subscribe<ModelDownloadErrorEvent>('model-download-error', callback),
    onParakeetDownloadProgress: (callback: (event: ParakeetDownloadProgressEvent) => void) =>
      subscribe<ParakeetDownloadProgressEvent>('parakeet-model-download-progress', callback),
    onParakeetDownloadComplete: (callback: (event: ModelDownloadCompletePayload) => void) =>
      subscribe<ModelDownloadCompletePayload>('parakeet-model-download-complete', callback),
    onParakeetDownloadError: (callback: (event: ModelDownloadErrorEvent) => void) =>
      subscribe<ModelDownloadErrorEvent>('parakeet-model-download-error', callback),
    onBuiltInAiDownloadProgress: (callback: (event: BuiltInDownloadProgressEvent) => void) =>
      subscribe<BuiltInDownloadProgressEvent>('builtin-ai-download-progress', callback),
  };

  const settings: SettingsPort = {
    getTranscriptConfig: () => bridge.invoke<TranscriptConfig>('api_get_transcript_config'),
    saveTranscriptConfig: ({ provider, model, apiKey }: SaveTranscriptConfigRequest) =>
      bridge.invoke<void>('api_save_transcript_config', { provider, model, apiKey }),
    getModelConfig: () => bridge.invoke<ModelConfig>('api_get_model_config'),
    saveModelConfig: (config: SaveModelConfigRequest) =>
      bridge.invoke<void>('api_save_model_config', {
        provider: config.provider,
        model: config.model,
        whisperModel: config.whisperModel,
        apiKey: config.apiKey,
        ollamaEndpoint: config.ollamaEndpoint,
      }),
    getApiKey: (provider: string) => bridge.invoke<string>('api_get_api_key', { provider }),
    getTranscriptApiKey: (provider: string) =>
      bridge.invoke<string>('api_get_transcript_api_key', { provider }),
    getRecordingPreferences: () =>
      bridge.invoke<RecordingPreferences>('get_recording_preferences'),
    setRecordingPreferences: (preferences: RecordingPreferences) =>
      bridge.invoke<void>('set_recording_preferences', { preferences }),
    getCustomOpenAIConfig: () =>
      bridge.invoke<CustomOpenAIConfig | null>('api_get_custom_openai_config'),
    saveCustomOpenAIConfig: (config: CustomOpenAIConfig) =>
      bridge.invoke<ConfigActionResult>('api_save_custom_openai_config', {
        endpoint: config.endpoint,
        apiKey: config.apiKey,
        model: config.model,
        maxTokens: config.maxTokens,
        temperature: config.temperature,
        topP: config.topP,
      }),
    testCustomOpenAIConnection: (endpoint: string, apiKey: string | null, model: string) =>
      bridge.invoke<TestConnectionResult>('api_test_custom_openai_connection', {
        endpoint,
        apiKey,
        model,
      }),
    getAutoGenerateSetting: () => bridge.invoke<boolean>('api_get_auto_generate_setting'),
    getAudioBackendInfo: () => bridge.invoke<BackendInfo[]>('get_audio_backend_info'),
    getCurrentAudioBackend: () => bridge.invoke<string>('get_current_audio_backend'),
    setAudioBackend: (backend: string) =>
      bridge.invoke<void>('set_audio_backend', { backend }),
    setLanguagePreference: (language: string) =>
      bridge.invoke<void>('set_language_preference', { language }),
    getNotificationSettings: () =>
      bridge.invoke<NotificationSettings>('get_notification_settings'),
    setNotificationSettings: (settings: NotificationSettings) =>
      bridge.invoke<void>('set_notification_settings', { settings }),
    onModelConfigUpdated: (callback: (config: ModelConfig) => void) =>
      subscribe<ModelConfig>('model-config-updated', callback),
    emitModelConfigUpdated: (config: ModelConfig) =>
      bridge.emit('model-config-updated', config),
  };

  const system: SystemPort = {
    kind: 'tauri',
    isDesktop: true,
    openExternalUrl: (url: string) =>
      bridge.invoke<void>('open_external_url', { url }),
    openFolder: (folder: SystemFolder) => {
      switch (folder) {
        case 'database':
          return bridge.invoke<void>('open_database_folder');
        case 'models':
          return bridge.invoke<void>('open_models_folder');
        case 'recordings':
          return bridge.invoke<void>('open_recordings_folder');
      }
    },
    openSystemSettings: (preferencePane: PrivacyPane) =>
      bridge.invoke<void>('open_system_settings', { preferencePane }),
    getDatabaseDirectory: () => bridge.invoke<string>('get_database_directory'),
    getDefaultRecordingsFolderPath: () =>
      bridge.invoke<string>('get_default_recordings_folder_path'),
    getOsPlatform: async () => {
      const { platform } = await import('@tauri-apps/plugin-os');
      switch (platform()) {
        case 'macos':
        case 'ios':
          return 'macos';
        case 'windows':
          return 'windows';
        case 'linux':
        case 'android':
          return 'linux';
        default:
          return 'unknown';
      }
    },
    getAppVersion: async () => {
      const { getVersion } = await import('@tauri-apps/api/app');
      return getVersion();
    },
    getServerStatus: async () => {
      throw new PlatformNotImplementedError('system', 'getServerStatus');
    },
    doodleSync: () => bridge.invoke<string | null>('doodle_sync'),
    toggleConsole: () => bridge.invoke<unknown>('toggle_console'),
    showConsole: () => bridge.invoke<unknown>('show_console'),
    hideConsole: () => bridge.invoke<unknown>('hide_console'),
    onFileDragEnter: (callback: () => void) =>
      bridge.listen('tauri://drag-enter', () => callback()),
    onFileDragLeave: (callback: () => void) =>
      bridge.listen('tauri://drag-leave', () => callback()),
    onFileDrop: (callback: (paths: string[]) => void) =>
      subscribe<{ paths: string[] }>('tauri://drag-drop', ({ paths }) => callback(paths)),
  };

  const audio: AudioPort = {
    readAudioFile: (filePath: string) =>
      bridge.invoke<number[]>('read_audio_file', { filePath }),
    getActiveAudioOutput: () =>
      bridge.invoke<AudioOutputInfo>('get_active_audio_output'),
    listDevices: () => bridge.invoke<AudioDevice[]>('get_audio_devices'),
    startLevelMonitoring: (deviceNames: string[]) =>
      bridge.invoke<void>('start_audio_level_monitoring', { deviceNames }),
    stopLevelMonitoring: () =>
      bridge.invoke<void>('stop_audio_level_monitoring'),
    onAudioLevels: (callback: (update: AudioLevelUpdate) => void) =>
      subscribe<AudioLevelUpdate>('audio-levels', callback),
    requestMicrophonePermission: () =>
      bridge.invoke<boolean>('trigger_microphone_permission'),
    requestSystemAudioPermission: () =>
      bridge.invoke<boolean>('trigger_system_audio_permission_command'),
  };

  const audioImport: ImportPort = {
    selectAudioFile: () =>
      bridge.invoke<AudioFileInfo | null>('select_and_validate_audio_command'),
    validateAudioFile: (path: string) =>
      bridge.invoke<AudioFileInfo>('validate_audio_file_command', { path }),
    startImport: ({ sourcePath, title, language, model, provider }: StartImportRequest) =>
      bridge.invoke<void>('start_import_audio_command', {
        sourcePath,
        title,
        language,
        model,
        provider,
      }),
    cancelImport: () => bridge.invoke<void>('cancel_import_command'),
    onImportProgress: (callback: (progress: ImportProgress) => void) =>
      subscribe<ImportProgress>('import-progress', callback),
    onImportComplete: (callback: (result: ImportResult) => void) =>
      subscribe<ImportResult>('import-complete', callback),
    onImportError: (callback: (error: ImportError) => void) =>
      subscribe<ImportError>('import-error', callback),
  };

  const database: DatabasePort = {
    checkHomebrewDatabase: (path: string) =>
      bridge.invoke<HomebrewDatabaseInfo | null>('check_homebrew_database', { path }),
    importAndInitializeDatabase: (legacyDbPath: string) =>
      bridge.invoke<void>('import_and_initialize_database', { legacyDbPath }),
    selectLegacyDatabasePath: () =>
      bridge.invoke<string | null>('select_legacy_database_path'),
    detectLegacyDatabase: (selectedPath: string) =>
      bridge.invoke<string | null>('detect_legacy_database', { selectedPath }),
    initializeFreshDatabase: () => bridge.invoke<void>('initialize_fresh_database'),
    isFirstLaunch: () => bridge.invoke<boolean>('check_first_launch'),
    findDefaultLegacyDatabase: () =>
      bridge.invoke<string | null>('check_default_legacy_database'),
  };

  const onboarding: OnboardingPort = {
    getStatus: () => bridge.invoke<OnboardingStatus | null>('get_onboarding_status'),
    saveStatus: (status: OnboardingStatus) =>
      bridge.invoke<void>('save_onboarding_status_cmd', { status }),
    complete: (model: string) => bridge.invoke<void>('complete_onboarding', { model }),
  };

  const analytics: AnalyticsPort = {
    init: () => bridge.invoke<void>('init_analytics'),
    disable: () => bridge.invoke<void>('disable_analytics'),
    isEnabled: () => bridge.invoke<boolean>('is_analytics_enabled'),
    trackEvent: (eventName, properties) =>
      bridge.invoke<void>('track_event', { eventName, properties }),
    identify: (userId, properties) =>
      bridge.invoke<void>('identify_user', { userId, properties }),
    startSession: (userId) =>
      bridge.invoke<string>('start_analytics_session', { userId }),
    endSession: () => bridge.invoke<void>('end_analytics_session'),
    isSessionActive: () => bridge.invoke<boolean>('is_analytics_session_active'),
    trackDailyActiveUser: () => bridge.invoke<void>('track_daily_active_user'),
    trackUserFirstLaunch: () => bridge.invoke<void>('track_user_first_launch'),
    trackMeetingStarted: (meetingId) =>
      bridge.invoke<void>('track_meeting_started', { meetingId }),
    trackRecordingStarted: (meetingId) =>
      bridge.invoke<void>('track_recording_started', { meetingId }),
    trackRecordingStopped: (meetingId, durationSeconds) =>
      bridge.invoke<void>('track_recording_stopped', { meetingId, durationSeconds }),
    trackMeetingDeleted: (meetingId) =>
      bridge.invoke<void>('track_meeting_deleted', { meetingId }),
    trackSettingsChanged: (settingType, newValue) =>
      bridge.invoke<void>('track_settings_changed', { settingType, newValue }),
    trackFeatureUsed: (featureName) =>
      bridge.invoke<void>('track_feature_used', { featureName }),
    trackSummaryGenerationCompleted: (event) =>
      bridge.invoke<void>('track_summary_generation_completed', { ...event }),
    trackSummaryRegenerated: (modelProvider, modelName) =>
      bridge.invoke<void>('track_summary_regenerated', { modelProvider, modelName }),
    trackModelChanged: (event) =>
      bridge.invoke<void>('track_model_changed', { ...event }),
    trackCustomPromptUsed: (promptLength) =>
      bridge.invoke<void>('track_custom_prompt_used', { promptLength }),
    trackConsentEnabled: () => bridge.invoke<void>('track_analytics_enabled'),
    trackConsentDisabled: () => bridge.invoke<void>('track_analytics_disabled'),
    trackTransparencyViewed: () =>
      bridge.invoke<void>('track_analytics_transparency_viewed'),
  };

  const storage: StoragePort = {
    async load(name, options) {
      const { load } = await import('@tauri-apps/plugin-store');
      const store = options
        ? await load(name, {
            defaults: options.defaults ?? {},
            autoSave: options.autoSave,
          })
        : await load(name);
      return {
        persistent: true,
        get: <T>(key: string) => store.get<T>(key),
        set: (key: string, value: unknown) => store.set(key, value),
        has: (key: string) => store.has(key),
        save: () => store.save(),
      };
    },
  };

  return {
    kind: 'tauri',
    recording,
    meetings,
    transcripts,
    models,
    settings,
    system,
    audio,
    database,
    storage,
    audioImport,
    onboarding,
    analytics,
  };
}
