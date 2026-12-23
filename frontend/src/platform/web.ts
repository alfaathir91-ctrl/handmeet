import type { MeetingMetadata, SummaryProcessResponse } from '@/types';
import { AUDIO_EXTENSIONS, isAudioExtension } from '@/constants/audioFormats';

import { PlatformNotImplementedError } from './errors';
import { serverRequest } from './server';
import type {
  AnalyticsPort,
  AudioDevice,
  AudioFileInfo,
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
  CustomOpenAIConfig,
  DatabasePort,
  GroqModel,
  HomebrewDatabaseInfo,
  ImportError,
  ImportPort,
  ImportProgress,
  ImportResult,
  MeetingsPort,
  Meeting,
  MeetingSummaryLanguagePreference,
  MeetingTemplate,
  ModelConfig,
  ModelDownloadCompletePayload,
  ModelDownloadErrorEvent,
  ModelDownloadProgressEvent,
  ModelsPort,
  NotificationSettings,
  OllamaModel,
  OnboardingPort,
  OsPlatform,
  OllamaModelsPort,
  OpenAIModel,
  OpenRouterModel,
  AnthropicModel,
  PaginatedTranscriptsResponse,
  ParakeetDownloadProgressEvent,
  ParakeetModelInfo,
  ParakeetModelsPort,
  Platform,
  PrivacyPane,
  RecordingPreferences,
  RecordingPort,
  RetranscriptionError,
  RetranscriptionProgress,
  RetranscriptionResult,
  RetranscriptionStarted,
  SaveModelConfigRequest,
  SaveTranscriptConfigRequest,
  SaveTranscriptRequest,
  SaveTranscriptResponse,
  ServerStatus,
  SettingsPort,
  StartImportRequest,
  StartRetranscriptionRequest,
  StoragePort,
  StoreHandle,
  SystemFolder,
  SystemPort,
  TestConnectionResult,
  Transcript,
  TranscriptConfig,
  TranscriptSearchResult,
  TranscriptsPort,
  TranscriptChunkLoss,
  TranscriptionErrorPayload,
  TranscriptionStatus,
  TranscriptUpdate,
  UnlistenFn,
  WhisperModelInfo,
  WhisperModelsPort,
} from './types';

function notImplemented(port: string, method: string): never {
  throw new PlatformNotImplementedError(port, method);
}

/**
 * No browser event source exists yet, so a subscription has nothing to release.
 * The local server (Phase 3 onward) replaces these with real events.
 */
const noopUnlisten: UnlistenFn = () => {};

/**
 * Browser adapter.
 *
 * Meetings are stored by the local server (see `server/README.md`). Also
 * implemented: `system.getServerStatus`, `system.openExternalUrl`,
 * `system.getOsPlatform`, `system.getAppVersion`, preference storage and the
 * import file picker/validation. Recording, transcription and summaries are
 * wired in later phases. Event subscriptions resolve without ever
 * firing. Everything else rejects with a typed `PlatformNotImplementedError`.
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
    async hasAudioCheckpoints(_meetingFolder: string): Promise<boolean> {
      notImplemented('recording', 'hasAudioCheckpoints');
    },
    async recoverAudioFromCheckpoints(
      _meetingFolder: string,
      _sampleRate: number
    ): Promise<AudioRecoveryStatus> {
      notImplemented('recording', 'recoverAudioFromCheckpoints');
    },
    async cleanupCheckpoints(_meetingFolder: string): Promise<void> {
      notImplemented('recording', 'cleanupCheckpoints');
    },
    async onError(_callback: (message: string) => void): Promise<UnlistenFn> {
      return noopUnlisten;
    },
  };

  const meetingPath = (meetingId: string) => `/api/meetings/${encodeURIComponent(meetingId)}`;

  // Same answer as the desktop app gives for a meeting without a folder: the caller
  // (lib/summary-language-preferences.ts) then keeps the choice in localStorage.
  const keepLanguageInBrowser = async (): Promise<MeetingSummaryLanguagePreference> => ({
    language: null,
    storage: 'local_fallback',
  });

  const meetings: MeetingsPort = {
    list: () => serverRequest<Meeting[]>('GET', '/api/meetings'),
    get: (meetingId: string) => serverRequest<Meeting>('GET', meetingPath(meetingId)),
    // No folderPath: only the server decides where a meeting's files live.
    saveTranscript: ({ meetingTitle, transcripts }: SaveTranscriptRequest) =>
      serverRequest<SaveTranscriptResponse>('POST', '/api/meetings', {
        title: meetingTitle,
        transcripts,
      }),
    getTranscriptsPage: (meetingId: string, limit: number, offset: number) =>
      serverRequest<PaginatedTranscriptsResponse>(
        'GET',
        `${meetingPath(meetingId)}/transcripts?limit=${limit}&offset=${offset}`
      ),
    async listTemplates(): Promise<MeetingTemplate[]> {
      notImplemented('meetings', 'listTemplates');
    },
    async openMeetingFolder(_meetingId: string): Promise<void> {
      notImplemented('meetings', 'openMeetingFolder');
    },
    async getMeetingFolderPath(): Promise<string | null> {
      notImplemented('meetings', 'getMeetingFolderPath');
    },
    async saveSummary(_meetingId: string, _summary: unknown): Promise<unknown> {
      notImplemented('meetings', 'saveSummary');
    },
    deleteMeeting: (meetingId: string) => serverRequest<void>('DELETE', meetingPath(meetingId)),
    saveMeetingTitle: (meetingId: string, title: string) =>
      serverRequest<void>('PUT', `${meetingPath(meetingId)}/title`, { title }),
    searchTranscripts: (query: string) =>
      serverRequest<TranscriptSearchResult[]>('POST', '/api/meetings/search', { query }),
    async getSummary(_meetingId: string): Promise<SummaryProcessResponse> {
      notImplemented('meetings', 'getSummary');
    },
    getMetadata: (meetingId: string) =>
      serverRequest<MeetingMetadata>('GET', `${meetingPath(meetingId)}/metadata`),
    async processTranscript(): Promise<never> {
      return notImplemented('meetings', 'processTranscript');
    },
    async cancelSummary(): Promise<never> {
      return notImplemented('meetings', 'cancelSummary');
    },
    getSummaryLanguage: keepLanguageInBrowser,
    saveSummaryLanguage: keepLanguageInBrowser,
    getDetectedSummaryLanguage: keepLanguageInBrowser,
    saveDetectedSummaryLanguage: keepLanguageInBrowser,
    async detectSummaryLanguage(): Promise<never> {
      return notImplemented('meetings', 'detectSummaryLanguage');
    },
  };

  const transcripts: TranscriptsPort = {
    async getHistory(): Promise<Transcript[]> {
      notImplemented('transcripts', 'getHistory');
    },
    async getStatus(): Promise<TranscriptionStatus> {
      notImplemented('transcripts', 'getStatus');
    },
    async onTranscriptUpdate(
      _callback: (update: TranscriptUpdate) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onTranscriptionError(
      _callback: (error: TranscriptionErrorPayload) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onSpeechDetected(_callback: () => void): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onTranscriptChunkLoss(
      _callback: (loss: TranscriptChunkLoss) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async startRetranscription(
      _request: StartRetranscriptionRequest
    ): Promise<RetranscriptionStarted> {
      notImplemented('transcripts', 'startRetranscription');
    },
    async cancelRetranscription(): Promise<void> {
      notImplemented('transcripts', 'cancelRetranscription');
    },
    async onRetranscriptionProgress(
      _callback: (progress: RetranscriptionProgress) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onRetranscriptionComplete(
      _callback: (result: RetranscriptionResult) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onRetranscriptionError(
      _callback: (error: RetranscriptionError) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
  };

  const whisper: WhisperModelsPort = {
    async init(): Promise<void> {
      notImplemented('models.whisper', 'init');
    },
    async getAvailableModels(): Promise<WhisperModelInfo[]> {
      notImplemented('models.whisper', 'getAvailableModels');
    },
    async loadModel(_modelName: string): Promise<void> {
      notImplemented('models.whisper', 'loadModel');
    },
    async getCurrentModel(): Promise<string | null> {
      notImplemented('models.whisper', 'getCurrentModel');
    },
    async isModelLoaded(): Promise<boolean> {
      notImplemented('models.whisper', 'isModelLoaded');
    },
    async transcribeAudio(_audioData: number[]): Promise<string> {
      notImplemented('models.whisper', 'transcribeAudio');
    },
    async getModelsDirectory(): Promise<string> {
      notImplemented('models.whisper', 'getModelsDirectory');
    },
    async downloadModel(_modelName: string): Promise<void> {
      notImplemented('models.whisper', 'downloadModel');
    },
    async cancelDownload(_modelName: string): Promise<CancelDownloadOutcome> {
      notImplemented('models.whisper', 'cancelDownload');
    },
    async deleteCorruptedModel(_modelName: string): Promise<string> {
      notImplemented('models.whisper', 'deleteCorruptedModel');
    },
    async hasAvailableModels(): Promise<boolean> {
      notImplemented('models.whisper', 'hasAvailableModels');
    },
    async validateModelReady(): Promise<string> {
      notImplemented('models.whisper', 'validateModelReady');
    },
    async openModelsFolder(): Promise<void> {
      notImplemented('models.whisper', 'openModelsFolder');
    },
  };

  const parakeet: ParakeetModelsPort = {
    async init(): Promise<void> {
      notImplemented('models.parakeet', 'init');
    },
    async getAvailableModels(): Promise<ParakeetModelInfo[]> {
      notImplemented('models.parakeet', 'getAvailableModels');
    },
    async loadModel(_modelName: string): Promise<void> {
      notImplemented('models.parakeet', 'loadModel');
    },
    async getCurrentModel(): Promise<string | null> {
      notImplemented('models.parakeet', 'getCurrentModel');
    },
    async isModelLoaded(): Promise<boolean> {
      notImplemented('models.parakeet', 'isModelLoaded');
    },
    async transcribeAudio(_audioData: number[]): Promise<string> {
      notImplemented('models.parakeet', 'transcribeAudio');
    },
    async getModelsDirectory(): Promise<string> {
      notImplemented('models.parakeet', 'getModelsDirectory');
    },
    async downloadModel(_modelName: string): Promise<void> {
      notImplemented('models.parakeet', 'downloadModel');
    },
    async cancelDownload(_modelName: string): Promise<CancelDownloadOutcome> {
      notImplemented('models.parakeet', 'cancelDownload');
    },
    async deleteCorruptedModel(_modelName: string): Promise<string> {
      notImplemented('models.parakeet', 'deleteCorruptedModel');
    },
    async hasAvailableModels(): Promise<boolean> {
      notImplemented('models.parakeet', 'hasAvailableModels');
    },
    async validateModelReady(): Promise<string> {
      notImplemented('models.parakeet', 'validateModelReady');
    },
    async openModelsFolder(): Promise<void> {
      notImplemented('models.parakeet', 'openModelsFolder');
    },
    async retryDownload(): Promise<never> {
      return notImplemented('models.parakeet', 'retryDownload');
    },
  };

  const builtinAi: BuiltInModelsPort = {
    async getRecommendedModel(): Promise<never> {
      return notImplemented('models.builtinAi', 'getRecommendedModel');
    },
    async listModels(): Promise<BuiltInModelInfo[]> {
      notImplemented('models.builtinAi', 'listModels');
    },
    async getModelInfo(_modelName: string): Promise<BuiltInModelInfo | null> {
      notImplemented('models.builtinAi', 'getModelInfo');
    },
    async isModelReady(_modelName: string, _refresh?: boolean): Promise<boolean> {
      notImplemented('models.builtinAi', 'isModelReady');
    },
    async getAvailableModel(): Promise<string | null> {
      notImplemented('models.builtinAi', 'getAvailableModel');
    },
    async downloadModel(_modelName: string): Promise<void> {
      notImplemented('models.builtinAi', 'downloadModel');
    },
    async cancelDownload(_modelName: string): Promise<void> {
      notImplemented('models.builtinAi', 'cancelDownload');
    },
    async deleteModel(_modelName: string): Promise<void> {
      notImplemented('models.builtinAi', 'deleteModel');
    },
    async getModelsDirectory(): Promise<string> {
      notImplemented('models.builtinAi', 'getModelsDirectory');
    },
  };

  const ollama: OllamaModelsPort = {
    async listModels(_endpoint: string | null): Promise<OllamaModel[]> {
      notImplemented('models.ollama', 'listModels');
    },
    async pullModel(_modelName: string, _endpoint: string | null): Promise<void> {
      notImplemented('models.ollama', 'pullModel');
    },
    async deleteModel(_modelName: string, _endpoint: string | null): Promise<void> {
      notImplemented('models.ollama', 'deleteModel');
    },
    async onDownloadProgress(
      _callback: (event: ModelDownloadProgressEvent) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onDownloadComplete(
      _callback: (event: ModelDownloadCompletePayload) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onDownloadError(
      _callback: (event: ModelDownloadErrorEvent) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
  };

  const models: ModelsPort = {
    whisper,
    parakeet,
    builtinAi,
    ollama,
    async getOpenRouterModels(): Promise<OpenRouterModel[]> {
      notImplemented('models', 'getOpenRouterModels');
    },
    async getOpenAIModels(_apiKey: string): Promise<OpenAIModel[]> {
      notImplemented('models', 'getOpenAIModels');
    },
    async getAnthropicModels(_apiKey: string): Promise<AnthropicModel[]> {
      notImplemented('models', 'getAnthropicModels');
    },
    async getGroqModels(_apiKey: string): Promise<GroqModel[]> {
      notImplemented('models', 'getGroqModels');
    },
    async onWhisperDownloadProgress(
      _callback: (event: ModelDownloadProgressEvent) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onWhisperDownloadComplete(
      _callback: (event: ModelDownloadCompletePayload) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onWhisperDownloadError(
      _callback: (event: ModelDownloadErrorEvent) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onParakeetDownloadProgress(
      _callback: (event: ParakeetDownloadProgressEvent) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onParakeetDownloadComplete(
      _callback: (event: ModelDownloadCompletePayload) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onParakeetDownloadError(
      _callback: (event: ModelDownloadErrorEvent) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onBuiltInAiDownloadProgress(
      _callback: (event: BuiltInDownloadProgressEvent) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
  };

  const settings: SettingsPort = {
    async getTranscriptConfig(): Promise<TranscriptConfig> {
      notImplemented('settings', 'getTranscriptConfig');
    },
    async saveTranscriptConfig(_config: SaveTranscriptConfigRequest): Promise<void> {
      notImplemented('settings', 'saveTranscriptConfig');
    },
    async getModelConfig(): Promise<ModelConfig> {
      notImplemented('settings', 'getModelConfig');
    },
    async saveModelConfig(_config: SaveModelConfigRequest): Promise<void> {
      notImplemented('settings', 'saveModelConfig');
    },
    async getApiKey(_provider: string): Promise<string> {
      notImplemented('settings', 'getApiKey');
    },
    async getTranscriptApiKey(_provider: string): Promise<string> {
      notImplemented('settings', 'getTranscriptApiKey');
    },
    async getRecordingPreferences(): Promise<RecordingPreferences> {
      notImplemented('settings', 'getRecordingPreferences');
    },
    async setRecordingPreferences(_preferences: RecordingPreferences): Promise<void> {
      notImplemented('settings', 'setRecordingPreferences');
    },
    async getCustomOpenAIConfig(): Promise<CustomOpenAIConfig | null> {
      notImplemented('settings', 'getCustomOpenAIConfig');
    },
    async saveCustomOpenAIConfig(_config: CustomOpenAIConfig): Promise<ConfigActionResult> {
      notImplemented('settings', 'saveCustomOpenAIConfig');
    },
    async testCustomOpenAIConnection(
      _endpoint: string,
      _apiKey: string | null,
      _model: string
    ): Promise<TestConnectionResult> {
      notImplemented('settings', 'testCustomOpenAIConnection');
    },
    async getAutoGenerateSetting(): Promise<boolean> {
      notImplemented('settings', 'getAutoGenerateSetting');
    },
    async getAudioBackendInfo(): Promise<BackendInfo[]> {
      notImplemented('settings', 'getAudioBackendInfo');
    },
    async getCurrentAudioBackend(): Promise<string> {
      notImplemented('settings', 'getCurrentAudioBackend');
    },
    async setAudioBackend(_backend: string): Promise<void> {
      notImplemented('settings', 'setAudioBackend');
    },
    async setLanguagePreference(_language: string): Promise<void> {
      notImplemented('settings', 'setLanguagePreference');
    },
    async getNotificationSettings(): Promise<NotificationSettings> {
      notImplemented('settings', 'getNotificationSettings');
    },
    async setNotificationSettings(_settings: NotificationSettings): Promise<void> {
      notImplemented('settings', 'setNotificationSettings');
    },
    async onModelConfigUpdated(
      _callback: (config: ModelConfig) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async emitModelConfigUpdated(_config: ModelConfig): Promise<void> {
      notImplemented('settings', 'emitModelConfigUpdated');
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
    async openFolder(_folder: SystemFolder): Promise<void> {
      notImplemented('system', 'openFolder');
    },
    async openSystemSettings(_preferencePane: PrivacyPane): Promise<void> {
      notImplemented('system', 'openSystemSettings');
    },
    async getDatabaseDirectory(): Promise<string> {
      notImplemented('system', 'getDatabaseDirectory');
    },
    async getDefaultRecordingsFolderPath(): Promise<string> {
      notImplemented('system', 'getDefaultRecordingsFolderPath');
    },
    async getOsPlatform(): Promise<OsPlatform> {
      if (typeof navigator === 'undefined') return 'unknown';
      const userAgent = navigator.userAgent.toLowerCase();
      if (userAgent.includes('mac')) return 'macos';
      if (userAgent.includes('win')) return 'windows';
      if (userAgent.includes('linux') || userAgent.includes('android')) return 'linux';
      return 'unknown';
    },
    async getAppVersion(): Promise<string> {
      return process.env.NEXT_PUBLIC_APP_VERSION ?? '0.5.1';
    },
    getServerStatus: () => serverRequest<ServerStatus>('GET', '/api/status'),
    async doodleSync(): Promise<string | null> {
      notImplemented('system', 'doodleSync');
    },
    async toggleConsole(): Promise<unknown> {
      notImplemented('system', 'toggleConsole');
    },
    async showConsole(): Promise<unknown> {
      notImplemented('system', 'showConsole');
    },
    async hideConsole(): Promise<unknown> {
      notImplemented('system', 'hideConsole');
    },
    async onFileDragEnter(): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onFileDragLeave(): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onFileDrop(): Promise<UnlistenFn> {
      return noopUnlisten;
    },
  };

  const audio: AudioPort = {
    async readAudioFile(_filePath: string): Promise<number[]> {
      notImplemented('audio', 'readAudioFile');
    },
    async getActiveAudioOutput(): Promise<AudioOutputInfo> {
      notImplemented('audio', 'getActiveAudioOutput');
    },
    async listDevices(): Promise<AudioDevice[]> {
      notImplemented('audio', 'listDevices');
    },
    async startLevelMonitoring(_deviceNames: string[]): Promise<void> {
      notImplemented('audio', 'startLevelMonitoring');
    },
    async stopLevelMonitoring(): Promise<void> {
      notImplemented('audio', 'stopLevelMonitoring');
    },
    async onAudioLevels(
      _callback: (update: AudioLevelUpdate) => void
    ): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async requestMicrophonePermission(): Promise<never> {
      return notImplemented('audio', 'requestMicrophonePermission');
    },
    async requestSystemAudioPermission(): Promise<never> {
      return notImplemented('audio', 'requestSystemAudioPermission');
    },
  };

  const database: DatabasePort = {
    async checkHomebrewDatabase(_path: string): Promise<HomebrewDatabaseInfo | null> {
      notImplemented('database', 'checkHomebrewDatabase');
    },
    async importAndInitializeDatabase(_legacyDbPath: string): Promise<void> {
      notImplemented('database', 'importAndInitializeDatabase');
    },
    async selectLegacyDatabasePath(): Promise<string | null> {
      notImplemented('database', 'selectLegacyDatabasePath');
    },
    async detectLegacyDatabase(_selectedPath: string): Promise<string | null> {
      notImplemented('database', 'detectLegacyDatabase');
    },
    async initializeFreshDatabase(): Promise<void> {
      notImplemented('database', 'initializeFreshDatabase');
    },
    async isFirstLaunch(): Promise<never> {
      return notImplemented('database', 'isFirstLaunch');
    },
    async findDefaultLegacyDatabase(): Promise<never> {
      return notImplemented('database', 'findDefaultLegacyDatabase');
    },
  };

  const onboarding: OnboardingPort = {
    async getStatus(): Promise<never> {
      return notImplemented('onboarding', 'getStatus');
    },
    async saveStatus(): Promise<never> {
      return notImplemented('onboarding', 'saveStatus');
    },
    async complete(): Promise<never> {
      return notImplemented('onboarding', 'complete');
    },
  };

  // Analytics stays off on web by design: `Analytics.init` never gets this far.
  const analytics: AnalyticsPort = {
    async init(): Promise<never> {
      return notImplemented('analytics', 'init');
    },
    async disable(): Promise<never> {
      return notImplemented('analytics', 'disable');
    },
    async isEnabled(): Promise<never> {
      return notImplemented('analytics', 'isEnabled');
    },
    async trackEvent(): Promise<never> {
      return notImplemented('analytics', 'trackEvent');
    },
    async identify(): Promise<never> {
      return notImplemented('analytics', 'identify');
    },
    async startSession(): Promise<never> {
      return notImplemented('analytics', 'startSession');
    },
    async endSession(): Promise<never> {
      return notImplemented('analytics', 'endSession');
    },
    async isSessionActive(): Promise<never> {
      return notImplemented('analytics', 'isSessionActive');
    },
    async trackDailyActiveUser(): Promise<never> {
      return notImplemented('analytics', 'trackDailyActiveUser');
    },
    async trackUserFirstLaunch(): Promise<never> {
      return notImplemented('analytics', 'trackUserFirstLaunch');
    },
    async trackMeetingStarted(): Promise<never> {
      return notImplemented('analytics', 'trackMeetingStarted');
    },
    async trackRecordingStarted(): Promise<never> {
      return notImplemented('analytics', 'trackRecordingStarted');
    },
    async trackRecordingStopped(): Promise<never> {
      return notImplemented('analytics', 'trackRecordingStopped');
    },
    async trackMeetingDeleted(): Promise<never> {
      return notImplemented('analytics', 'trackMeetingDeleted');
    },
    async trackSettingsChanged(): Promise<never> {
      return notImplemented('analytics', 'trackSettingsChanged');
    },
    async trackFeatureUsed(): Promise<never> {
      return notImplemented('analytics', 'trackFeatureUsed');
    },
    async trackSummaryGenerationCompleted(): Promise<never> {
      return notImplemented('analytics', 'trackSummaryGenerationCompleted');
    },
    async trackSummaryRegenerated(): Promise<never> {
      return notImplemented('analytics', 'trackSummaryRegenerated');
    },
    async trackModelChanged(): Promise<never> {
      return notImplemented('analytics', 'trackModelChanged');
    },
    async trackCustomPromptUsed(): Promise<never> {
      return notImplemented('analytics', 'trackCustomPromptUsed');
    },
    async trackConsentEnabled(): Promise<never> {
      return notImplemented('analytics', 'trackConsentEnabled');
    },
    async trackConsentDisabled(): Promise<never> {
      return notImplemented('analytics', 'trackConsentDisabled');
    },
    async trackTransparencyViewed(): Promise<never> {
      return notImplemented('analytics', 'trackTransparencyViewed');
    },
  };

  const storeCache = new Map<string, Promise<StoreHandle>>();

  const getLocalStorage = (): Storage | null => {
    if (typeof window === 'undefined') return null;
    try {
      const storage = window.localStorage;
      const probe = '__handmeet_probe__';
      storage.setItem(probe, '1');
      storage.removeItem(probe);
      return storage;
    } catch {
      return null;
    }
  };

  const storage: StoragePort = {
    load(name, options = {}) {
      const cached = storeCache.get(name);
      if (cached) return cached;

      const promise = (async (): Promise<StoreHandle> => {
        const key = `meetily.store.${name}`;
        const local = getLocalStorage();
        const values: Record<string, unknown> = {};

        if (local) {
          try {
            const raw = local.getItem(key);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                Object.assign(values, parsed);
              } else {
                console.warn(`[platform.storage] Ignoring non-object store "${name}"`);
              }
            }
          } catch (error) {
            console.warn(`[platform.storage] Corrupt store "${name}"; starting empty.`, error);
          }
        } else {
          console.warn(
            `[platform.storage] localStorage unavailable; "${name}" is session-only.`
          );
        }

        // plugin-store merges `defaults` into the store, so has() sees them too.
        for (const [defaultKey, defaultValue] of Object.entries(options.defaults ?? {})) {
          if (!(defaultKey in values)) values[defaultKey] = defaultValue;
        }

        const autoSave = options.autoSave !== false;
        const persist = () => {
          if (!local) return;
          try {
            local.setItem(key, JSON.stringify(values));
          } catch (error) {
            console.error(`[platform.storage] Failed to persist "${name}".`, error);
            throw error;
          }
        };

        return {
          persistent: local !== null,
          async get<T>(k: string): Promise<T | undefined> {
            // plugin-store round-trips through IPC, so callers get a copy.
            const value = values[k];
            if (value === null || typeof value !== 'object') return value as T | undefined;
            return JSON.parse(JSON.stringify(value)) as T;
          },
          async set(k: string, value: unknown): Promise<void> {
            values[k] = value;
            if (autoSave) persist();
          },
          async has(k: string): Promise<boolean> {
            return Object.prototype.hasOwnProperty.call(values, k);
          },
          async save(): Promise<void> {
            persist();
          },
        };
      })();

      storeCache.set(name, promise);
      promise.catch(() => storeCache.delete(name));
      return promise;
    },
  };

  // Same limit as src-tauri/src/audio/import.rs MAX_FILE_SIZE_BYTES.
  const MAX_AUDIO_FILE_SIZE_BYTES = 20 * 1024 * 1024 * 1024;
  // Only the latest selection is kept; tokens are not durable across picks.
  const pickedFiles = new Map<string, File>();
  let nextPickedFileId = 0;

  const readAudioDuration = (file: File): Promise<number> => {
    if (
      typeof Audio === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return Promise.resolve(0);
    }
    let url: string;
    try {
      url = URL.createObjectURL(file);
    } catch {
      return Promise.resolve(0);
    }
    return new Promise<number>((resolve) => {
      const audio = new Audio();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let settled = false;
      const finish = (duration: number) => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) clearTimeout(timer);
        audio.src = '';
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(duration) ? duration : 0);
      };
      // Metadata may never arrive for an unsupported or corrupt codec.
      timer = setTimeout(() => finish(0), 15000);
      audio.onloadedmetadata = () => finish(audio.duration);
      audio.onerror = () => finish(0);
      audio.src = url;
    });
  };

  const describePickedFile = async (file: File, path: string): Promise<AudioFileInfo> => {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!isAudioExtension(extension)) {
      throw new Error(`Unsupported audio format: .${extension || '(none)'}`);
    }
    if (file.size > MAX_AUDIO_FILE_SIZE_BYTES) {
      throw new Error(
        `File too large: ${(file.size / (1024 * 1024 * 1024)).toFixed(2)}GB. Maximum supported size is 20GB`
      );
    }
    return {
      path,
      filename: file.name,
      duration_seconds: await readAudioDuration(file),
      size_bytes: file.size,
      format: extension.toUpperCase(),
    };
  };

  const pickAudioFile = (): Promise<File | null> => {
    if (typeof document === 'undefined') {
      return Promise.reject(new PlatformNotImplementedError('import', 'selectAudioFile'));
    }
    return new Promise<File | null>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = AUDIO_EXTENSIONS.map((extension) => `.${extension}`).join(',');
      input.style.display = 'none';

      let settled = false;
      let focusListener: (() => void) | null = null;
      const finish = (file: File | null) => {
        if (settled) return;
        settled = true;
        if (focusListener && typeof window !== 'undefined') {
          window.removeEventListener('focus', focusListener);
        }
        input.remove();
        resolve(file);
      };

      input.addEventListener('change', () => {
        const file = input.files && input.files.length > 0 ? input.files[0] : null;
        finish(file);
      });
      input.addEventListener('cancel', () => finish(null));
      if (typeof window !== 'undefined') {
        // Older browsers do not fire `cancel`; resolve when focus returns with no file.
        focusListener = () => {
          setTimeout(() => {
            if (!input.files || input.files.length === 0) finish(null);
          }, 300);
        };
        window.addEventListener('focus', focusListener, { once: true });
      }

      document.body.appendChild(input);
      input.click();
    });
  };

  const audioImport: ImportPort = {
    async selectAudioFile(): Promise<AudioFileInfo | null> {
      const file = await pickAudioFile();
      if (!file) return null;
      const path = `web-file:${nextPickedFileId++}`;
      const info = await describePickedFile(file, path);
      pickedFiles.clear();
      pickedFiles.set(path, file);
      return info;
    },
    async validateAudioFile(path: string): Promise<AudioFileInfo> {
      const file = pickedFiles.get(path);
      if (!file) {
        throw new Error('Only files selected in this browser can be validated on web.');
      }
      return describePickedFile(file, path);
    },
    async startImport(_request: StartImportRequest): Promise<void> {
      notImplemented('import', 'startImport');
    },
    async cancelImport(): Promise<void> {
      notImplemented('import', 'cancelImport');
    },
    async onImportProgress(_callback: (progress: ImportProgress) => void): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onImportComplete(_callback: (result: ImportResult) => void): Promise<UnlistenFn> {
      return noopUnlisten;
    },
    async onImportError(_callback: (error: ImportError) => void): Promise<UnlistenFn> {
      return noopUnlisten;
    },
  };

  return {
    kind: 'web',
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
