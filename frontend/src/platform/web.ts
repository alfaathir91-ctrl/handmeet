import type { SummaryProcessResponse } from '@/types';
import { AUDIO_EXTENSIONS, isAudioExtension } from '@/constants/audioFormats';

import { PlatformNotImplementedError } from './errors';
import type {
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
  MeetingTemplate,
  ModelConfig,
  ModelDownloadCompletePayload,
  ModelDownloadErrorEvent,
  ModelDownloadProgressEvent,
  ModelsPort,
  NotificationSettings,
  OllamaModel,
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
 * Browser adapter.
 *
 * Recording, HandMeet API persistence and native integrations are wired in
 * later phases. Implemented today: `system.openExternalUrl`,
 * `system.getOsPlatform`, `system.getAppVersion`, preference storage and the
 * import file picker/validation. Everything else rejects with a typed
 * `PlatformNotImplementedError`.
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
      notImplemented('recording', 'onError');
    },
  };

  const meetings: MeetingsPort = {
    async list(): Promise<Meeting[]> {
      notImplemented('meetings', 'list');
    },
    async get(_meetingId: string): Promise<Meeting> {
      notImplemented('meetings', 'get');
    },
    async saveTranscript(_request: SaveTranscriptRequest): Promise<SaveTranscriptResponse> {
      notImplemented('meetings', 'saveTranscript');
    },
    async getTranscriptsPage(
      _meetingId: string,
      _limit: number,
      _offset: number
    ): Promise<PaginatedTranscriptsResponse> {
      notImplemented('meetings', 'getTranscriptsPage');
    },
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
    async deleteMeeting(_meetingId: string): Promise<void> {
      notImplemented('meetings', 'deleteMeeting');
    },
    async saveMeetingTitle(_meetingId: string, _title: string): Promise<void> {
      notImplemented('meetings', 'saveMeetingTitle');
    },
    async searchTranscripts(_query: string): Promise<TranscriptSearchResult[]> {
      notImplemented('meetings', 'searchTranscripts');
    },
    async getSummary(_meetingId: string): Promise<SummaryProcessResponse> {
      notImplemented('meetings', 'getSummary');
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
      notImplemented('transcripts', 'onTranscriptUpdate');
    },
    async onTranscriptionComplete(_callback: () => void): Promise<UnlistenFn> {
      notImplemented('transcripts', 'onTranscriptionComplete');
    },
    async onTranscriptionError(
      _callback: (error: TranscriptionErrorPayload) => void
    ): Promise<UnlistenFn> {
      notImplemented('transcripts', 'onTranscriptionError');
    },
    async onTranscriptError(_callback: (error: string) => void): Promise<UnlistenFn> {
      notImplemented('transcripts', 'onTranscriptError');
    },
    async onSpeechDetected(_callback: () => void): Promise<UnlistenFn> {
      notImplemented('transcripts', 'onSpeechDetected');
    },
    async onChunkDropWarning(_callback: (warning: string) => void): Promise<UnlistenFn> {
      notImplemented('transcripts', 'onChunkDropWarning');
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
      notImplemented('transcripts', 'onRetranscriptionProgress');
    },
    async onRetranscriptionComplete(
      _callback: (result: RetranscriptionResult) => void
    ): Promise<UnlistenFn> {
      notImplemented('transcripts', 'onRetranscriptionComplete');
    },
    async onRetranscriptionError(
      _callback: (error: RetranscriptionError) => void
    ): Promise<UnlistenFn> {
      notImplemented('transcripts', 'onRetranscriptionError');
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
  };

  const builtinAi: BuiltInModelsPort = {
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
      notImplemented('models.ollama', 'onDownloadProgress');
    },
    async onDownloadComplete(
      _callback: (event: ModelDownloadCompletePayload) => void
    ): Promise<UnlistenFn> {
      notImplemented('models.ollama', 'onDownloadComplete');
    },
    async onDownloadError(
      _callback: (event: ModelDownloadErrorEvent) => void
    ): Promise<UnlistenFn> {
      notImplemented('models.ollama', 'onDownloadError');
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
      notImplemented('models', 'onWhisperDownloadProgress');
    },
    async onWhisperDownloadComplete(
      _callback: (event: ModelDownloadCompletePayload) => void
    ): Promise<UnlistenFn> {
      notImplemented('models', 'onWhisperDownloadComplete');
    },
    async onWhisperDownloadError(
      _callback: (event: ModelDownloadErrorEvent) => void
    ): Promise<UnlistenFn> {
      notImplemented('models', 'onWhisperDownloadError');
    },
    async onParakeetDownloadProgress(
      _callback: (event: ParakeetDownloadProgressEvent) => void
    ): Promise<UnlistenFn> {
      notImplemented('models', 'onParakeetDownloadProgress');
    },
    async onParakeetDownloadComplete(
      _callback: (event: ModelDownloadCompletePayload) => void
    ): Promise<UnlistenFn> {
      notImplemented('models', 'onParakeetDownloadComplete');
    },
    async onParakeetDownloadError(
      _callback: (event: ModelDownloadErrorEvent) => void
    ): Promise<UnlistenFn> {
      notImplemented('models', 'onParakeetDownloadError');
    },
    async onBuiltInAiDownloadProgress(
      _callback: (event: BuiltInDownloadProgressEvent) => void
    ): Promise<UnlistenFn> {
      notImplemented('models', 'onBuiltInAiDownloadProgress');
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
      notImplemented('settings', 'onModelConfigUpdated');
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
      notImplemented('audio', 'onAudioLevels');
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
      notImplemented('import', 'onImportProgress');
    },
    async onImportComplete(_callback: (result: ImportResult) => void): Promise<UnlistenFn> {
      notImplemented('import', 'onImportComplete');
    },
    async onImportError(_callback: (error: ImportError) => void): Promise<UnlistenFn> {
      notImplemented('import', 'onImportError');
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
  };
}
