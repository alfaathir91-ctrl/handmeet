import { beforeEach, describe, expect, mock, test } from 'bun:test';

import { PlatformNotImplementedError } from '../../src/platform/errors';
import type { TauriBridge, TauriEvent } from '../../src/platform/tauri';

type RecordedInvoke = { command: string; args?: Record<string, unknown> };
type RecordedListen = {
  event: string;
  handler: (event: TauriEvent<unknown>) => void;
  active: boolean;
};
type RecordedEmit = { event: string; payload?: unknown };

const state = {
  invokes: [] as RecordedInvoke[],
  listens: [] as RecordedListen[],
  emits: [] as RecordedEmit[],
  unlistenCalls: 0,
  invokeResult: { tag: 'invoke-result' } as unknown,
  invokeError: null as unknown,
  listenError: null as unknown,
  emitError: null as unknown,
};

function resetState() {
  state.invokes = [];
  state.listens = [];
  state.emits = [];
  state.unlistenCalls = 0;
  state.invokeResult = { tag: 'invoke-result' };
  state.invokeError = null;
  state.listenError = null;
  state.emitError = null;
}

// Mock the Tauri modules before loading platform/tauri so createTauriBridge is
// exercised against a controllable IPC surface.
mock.module('@tauri-apps/api/core', () => ({
  invoke: async (command: string, args?: Record<string, unknown>) => {
    state.invokes.push({ command, args });
    if (state.invokeError) throw state.invokeError;
    return state.invokeResult;
  },
}));

mock.module('@tauri-apps/api/event', () => ({
  listen: async (event: string, handler: (event: TauriEvent<unknown>) => void) => {
    const subscription: RecordedListen = { event, handler, active: true };
    state.listens.push(subscription);
    if (state.listenError) throw state.listenError;
    return () => {
      if (subscription.active) {
        subscription.active = false;
        state.unlistenCalls += 1;
      }
    };
  },
  emit: async (event: string, payload?: unknown) => {
    state.emits.push({ event, payload });
    if (state.emitError) throw state.emitError;
  },
}));

let tauriModulePromise: Promise<typeof import('../../src/platform/tauri')> | null = null;

function loadTauriModule() {
  if (!tauriModulePromise) {
    tauriModulePromise = import('../../src/platform/tauri');
  }
  return tauriModulePromise;
}

function createFakeBridge() {
  const invokes: RecordedInvoke[] = [];
  const listens: RecordedListen[] = [];
  const emits: RecordedEmit[] = [];
  let unlistenCalls = 0;
  let invokeResult: unknown = { tag: 'fake-result' };
  let invokeError: unknown = null;
  let listenError: unknown = null;
  let emitError: unknown = null;

  const bridge: TauriBridge = {
    async invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
      invokes.push({ command, args });
      if (invokeError) throw invokeError;
      return invokeResult as T;
    },
    async listen<T>(event: string, handler: (event: TauriEvent<T>) => void) {
      const subscription: RecordedListen = {
        event,
        handler: handler as (event: TauriEvent<unknown>) => void,
        active: true,
      };
      listens.push(subscription);
      if (listenError) throw listenError;
      return () => {
        if (subscription.active) {
          subscription.active = false;
          unlistenCalls += 1;
        }
      };
    },
    async emit(event: string, payload?: unknown) {
      emits.push({ event, payload });
      if (emitError) throw emitError;
    },
  };

  return {
    bridge,
    invokes,
    listens,
    emits,
    get unlistenCalls() {
      return unlistenCalls;
    },
    setInvokeResult(value: unknown) {
      invokeResult = value;
    },
    setInvokeError(value: unknown) {
      invokeError = value;
    },
    setListenError(value: unknown) {
      listenError = value;
    },
    setEmitError(value: unknown) {
      emitError = value;
    },
    deliver(event: string, payload: unknown, id = 1) {
      const delivered: TauriEvent<unknown> = { event, id, payload };
      const matching = listens.filter((entry) => entry.event === event && entry.active);
      for (const entry of matching) {
        entry.handler(delivered);
      }
      return { delivered, count: matching.length };
    },
  };
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected promise to reject');
}

beforeEach(() => {
  resetState();
});

describe('TauriBridge (H-1)', () => {
  test('listen forwards the full Event<T> ({ event, id, payload }) untouched', async () => {
    const { createTauriBridge } = await loadTauriModule();
    const bridge = createTauriBridge();

    const received: TauriEvent<unknown>[] = [];
    const handler = (event: TauriEvent<unknown>) => {
      received.push(event);
    };

    const unlisten = await bridge.listen('model-download-progress', handler);

    expect(state.listens).toHaveLength(1);
    expect(state.listens[0].event).toBe('model-download-progress');
    expect(state.listens[0].handler).toBe(handler);

    const payload = { modelName: 'base', progress: 50 };
    const delivered: TauriEvent<unknown> = {
      event: 'model-download-progress',
      id: 7,
      payload,
    };
    state.listens[0].handler(delivered);

    expect(received).toHaveLength(1);
    expect(received[0]).toBe(delivered);
    expect(received[0].event).toBe('model-download-progress');
    expect(received[0].id).toBe(7);
    expect(received[0].payload).toBe(payload);

    unlisten();
    expect(state.listens[0].active).toBe(false);
    expect(state.unlistenCalls).toBe(1);
  });

  test('invoke/emit forward arguments and errors propagate unchanged', async () => {
    const { createTauriBridge } = await loadTauriModule();
    const bridge = createTauriBridge();

    const args = { provider: 'openai' };
    const result = await bridge.invoke('api_get_api_key', args);
    expect(result).toBe(state.invokeResult);
    expect(state.invokes).toEqual([{ command: 'api_get_api_key', args }]);

    await bridge.invoke('api_get_model_config');
    expect(state.invokes[1]).toEqual({ command: 'api_get_model_config', args: undefined });

    const config = { provider: 'ollama', model: 'llama3', whisperModel: 'large-v3' };
    await bridge.emit('model-config-updated', config);
    expect(state.emits).toHaveLength(1);
    expect(state.emits[0].event).toBe('model-config-updated');
    expect(state.emits[0].payload).toBe(config);

    const invokeBoom = new Error('invoke boom');
    state.invokeError = invokeBoom;
    expect(await captureError(bridge.invoke('boom'))).toBe(invokeBoom);
    state.invokeError = null;

    const listenBoom = new Error('listen boom');
    state.listenError = listenBoom;
    expect(await captureError(bridge.listen('boom', () => {}))).toBe(listenBoom);
    state.listenError = null;

    const emitBoom = new Error('emit boom');
    state.emitError = emitBoom;
    expect(await captureError(bridge.emit('boom', 1))).toBe(emitBoom);
    state.emitError = null;
  });
});

describe('createTauriPlatform', () => {
  test('maps invoke commands and args for every port', async () => {
    const { createTauriPlatform } = await loadTauriModule();
    const fake = createFakeBridge();
    const platform = createTauriPlatform(fake.bridge);

    const cases: Array<{
      label: string;
      call: () => Promise<unknown>;
      command: string;
      args?: Record<string, unknown>;
    }> = [
      { label: 'meetings.list', call: () => platform.meetings.list(), command: 'api_get_meetings' },
      {
        label: 'meetings.get',
        call: () => platform.meetings.get('m-1'),
        command: 'api_get_meeting',
        args: { meetingId: 'm-1' },
      },
      {
        label: 'meetings.saveTranscript',
        call: () =>
          platform.meetings.saveTranscript({
            meetingTitle: 'Weekly',
            transcripts: [],
            folderPath: '/tmp/out',
          }),
        command: 'api_save_transcript',
        args: { meetingTitle: 'Weekly', transcripts: [], folderPath: '/tmp/out' },
      },
      {
        label: 'meetings.getTranscriptsPage',
        call: () => platform.meetings.getTranscriptsPage('m-1', 20, 40),
        command: 'api_get_meeting_transcripts',
        args: { meetingId: 'm-1', limit: 20, offset: 40 },
      },
      {
        label: 'meetings.listTemplates',
        call: () => platform.meetings.listTemplates(),
        command: 'api_list_templates',
      },
      {
        label: 'meetings.openMeetingFolder',
        call: () => platform.meetings.openMeetingFolder('m-1'),
        command: 'open_meeting_folder',
        args: { meetingId: 'm-1' },
      },
      {
        label: 'transcripts.getHistory',
        call: () => platform.transcripts.getHistory(),
        command: 'get_transcript_history',
      },
      {
        label: 'transcripts.getStatus',
        call: () => platform.transcripts.getStatus(),
        command: 'get_transcription_status',
      },
      {
        label: 'whisper.init',
        call: () => platform.models.whisper.init(),
        command: 'whisper_init',
      },
      {
        label: 'whisper.downloadModel',
        call: () => platform.models.whisper.downloadModel('base'),
        command: 'whisper_download_model',
        args: { modelName: 'base' },
      },
      {
        label: 'parakeet.loadModel',
        call: () => platform.models.parakeet.loadModel('parakeet-tdt'),
        command: 'parakeet_load_model',
        args: { modelName: 'parakeet-tdt' },
      },
      {
        label: 'builtinAi.listModels',
        call: () => platform.models.builtinAi.listModels(),
        command: 'builtin_ai_list_models',
      },
      {
        label: 'builtinAi.isModelReady',
        call: () => platform.models.builtinAi.isModelReady('qwen'),
        command: 'builtin_ai_is_model_ready',
        args: { modelName: 'qwen', refresh: false },
      },
      {
        label: 'ollama.listModels',
        call: () => platform.models.ollama.listModels('http://localhost:11434'),
        command: 'get_ollama_models',
        args: { endpoint: 'http://localhost:11434' },
      },
      {
        label: 'ollama.pullModel',
        call: () => platform.models.ollama.pullModel('qwen', null),
        command: 'pull_ollama_model',
        args: { modelName: 'qwen', endpoint: null },
      },
      {
        label: 'ollama.deleteModel',
        call: () => platform.models.ollama.deleteModel('qwen', null),
        command: 'delete_ollama_model',
        args: { modelName: 'qwen', endpoint: null },
      },
      {
        label: 'models.getOpenRouterModels',
        call: () => platform.models.getOpenRouterModels(),
        command: 'get_openrouter_models',
      },
      {
        label: 'models.getOpenAIModels',
        call: () => platform.models.getOpenAIModels('sk'),
        command: 'get_openai_models',
        args: { apiKey: 'sk' },
      },
      {
        label: 'models.getAnthropicModels',
        call: () => platform.models.getAnthropicModels('sk'),
        command: 'get_anthropic_models',
        args: { apiKey: 'sk' },
      },
      {
        label: 'models.getGroqModels',
        call: () => platform.models.getGroqModels('sk'),
        command: 'get_groq_models',
        args: { apiKey: 'sk' },
      },
      {
        label: 'settings.getTranscriptConfig',
        call: () => platform.settings.getTranscriptConfig(),
        command: 'api_get_transcript_config',
      },
      {
        label: 'settings.saveTranscriptConfig',
        call: () =>
          platform.settings.saveTranscriptConfig({
            provider: 'localWhisper',
            model: 'base',
            apiKey: null,
          }),
        command: 'api_save_transcript_config',
        args: { provider: 'localWhisper', model: 'base', apiKey: null },
      },
      {
        label: 'settings.getModelConfig',
        call: () => platform.settings.getModelConfig(),
        command: 'api_get_model_config',
      },
      {
        label: 'settings.saveModelConfig',
        call: () =>
          platform.settings.saveModelConfig({
            provider: 'ollama',
            model: 'llama3',
            whisperModel: 'base',
            apiKey: null,
            ollamaEndpoint: null,
          }),
        command: 'api_save_model_config',
        args: {
          provider: 'ollama',
          model: 'llama3',
          whisperModel: 'base',
          apiKey: null,
          ollamaEndpoint: null,
        },
      },
      {
        label: 'settings.getApiKey',
        call: () => platform.settings.getApiKey('openai'),
        command: 'api_get_api_key',
        args: { provider: 'openai' },
      },
      {
        label: 'settings.getTranscriptApiKey',
        call: () => platform.settings.getTranscriptApiKey('groq'),
        command: 'api_get_transcript_api_key',
        args: { provider: 'groq' },
      },
      {
        label: 'settings.getRecordingPreferences',
        call: () => platform.settings.getRecordingPreferences(),
        command: 'get_recording_preferences',
      },
      {
        label: 'settings.getCustomOpenAIConfig',
        call: () => platform.settings.getCustomOpenAIConfig(),
        command: 'api_get_custom_openai_config',
      },
      {
        label: 'settings.saveCustomOpenAIConfig',
        call: () =>
          platform.settings.saveCustomOpenAIConfig({
            endpoint: 'http://localhost:1234/v1',
            apiKey: 'secret',
            model: 'local',
            maxTokens: 512,
            temperature: 0.3,
            topP: 0.8,
          }),
        command: 'api_save_custom_openai_config',
        args: {
          endpoint: 'http://localhost:1234/v1',
          apiKey: 'secret',
          model: 'local',
          maxTokens: 512,
          temperature: 0.3,
          topP: 0.8,
        },
      },
      {
        label: 'settings.testCustomOpenAIConnection',
        call: () => platform.settings.testCustomOpenAIConnection('http://localhost:1234/v1', null, 'local'),
        command: 'api_test_custom_openai_connection',
        args: { endpoint: 'http://localhost:1234/v1', apiKey: null, model: 'local' },
      },
      {
        label: 'settings.getAutoGenerateSetting',
        call: () => platform.settings.getAutoGenerateSetting(),
        command: 'api_get_auto_generate_setting',
      },
      {
        label: 'system.openExternalUrl',
        call: () => platform.system.openExternalUrl('https://ollama.com/download'),
        command: 'open_external_url',
        args: { url: 'https://ollama.com/download' },
      },
      {
        label: 'system.openFolder(database)',
        call: () => platform.system.openFolder('database'),
        command: 'open_database_folder',
      },
      {
        label: 'system.openFolder(models)',
        call: () => platform.system.openFolder('models'),
        command: 'open_models_folder',
      },
      {
        label: 'system.openFolder(recordings)',
        call: () => platform.system.openFolder('recordings'),
        command: 'open_recordings_folder',
      },
      {
        label: 'system.openSystemSettings',
        call: () => platform.system.openSystemSettings('Privacy_Microphone'),
        command: 'open_system_settings',
        args: { preferencePane: 'Privacy_Microphone' },
      },
      {
        label: 'system.toggleConsole',
        call: () => platform.system.toggleConsole(),
        command: 'toggle_console',
      },
      {
        label: 'system.showConsole',
        call: () => platform.system.showConsole(),
        command: 'show_console',
      },
      {
        label: 'system.hideConsole',
        call: () => platform.system.hideConsole(),
        command: 'hide_console',
      },
      {
        label: 'audio.readAudioFile',
        call: () => platform.audio.readAudioFile('/tmp/a.wav'),
        command: 'read_audio_file',
        args: { filePath: '/tmp/a.wav' },
      },
      {
        label: 'audio.getActiveAudioOutput',
        call: () => platform.audio.getActiveAudioOutput(),
        command: 'get_active_audio_output',
      },
    ];

    for (const entry of cases) {
      fake.invokes.length = 0;
      const expectedResult = { tag: entry.label };
      fake.setInvokeResult(expectedResult);

      const result = await entry.call();
      expect(result, entry.label).toBe(expectedResult);
      expect(fake.invokes, entry.label).toEqual([{ command: entry.command, args: entry.args }]);
    }
  });

  test('subscribes to events and unwraps payloads while preserving zero-arg callbacks', async () => {
    const { createTauriPlatform } = await loadTauriModule();
    const fake = createFakeBridge();
    const platform = createTauriPlatform(fake.bridge);

    const cases: Array<{
      label: string;
      register: (callback: (...args: unknown[]) => void) => Promise<() => void>;
      event: string;
      payload: unknown;
      zeroArg?: boolean;
    }> = [
      {
        label: 'transcripts.onTranscriptUpdate',
        register: (cb) => platform.transcripts.onTranscriptUpdate(cb),
        event: 'transcript-update',
        payload: { id: 't-1', text: 'hello' },
      },
      {
        label: 'transcripts.onTranscriptionComplete',
        register: (cb) => platform.transcripts.onTranscriptionComplete(cb),
        event: 'transcription-complete',
        payload: { ignored: true },
        zeroArg: true,
      },
      {
        label: 'transcripts.onTranscriptionError',
        register: (cb) => platform.transcripts.onTranscriptionError(cb),
        event: 'transcription-error',
        payload: { error: 'e', userMessage: 'u', actionable: true, phase: 'active' },
      },
      {
        label: 'transcripts.onTranscriptError',
        register: (cb) => platform.transcripts.onTranscriptError(cb),
        event: 'transcript-error',
        payload: 'raw error',
      },
      {
        label: 'transcripts.onSpeechDetected',
        register: (cb) => platform.transcripts.onSpeechDetected(cb),
        event: 'speech-detected',
        payload: { ignored: true },
        zeroArg: true,
      },
      {
        label: 'transcripts.onChunkDropWarning',
        register: (cb) => platform.transcripts.onChunkDropWarning(cb),
        event: 'chunk-drop-warning',
        payload: 'warning text',
      },
      {
        label: 'models.onWhisperDownloadProgress',
        register: (cb) => platform.models.onWhisperDownloadProgress(cb),
        event: 'model-download-progress',
        payload: { modelName: 'base', progress: 42 },
      },
      {
        label: 'models.onWhisperDownloadComplete',
        register: (cb) => platform.models.onWhisperDownloadComplete(cb),
        event: 'model-download-complete',
        payload: { modelName: 'base' },
      },
      {
        label: 'models.onWhisperDownloadError',
        register: (cb) => platform.models.onWhisperDownloadError(cb),
        event: 'model-download-error',
        payload: { modelName: 'base', error: 'boom' },
      },
      {
        label: 'models.onParakeetDownloadProgress',
        register: (cb) => platform.models.onParakeetDownloadProgress(cb),
        event: 'parakeet-model-download-progress',
        payload: { modelName: 'parakeet', progress: 10, status: 'downloading' },
      },
      {
        label: 'models.onParakeetDownloadComplete',
        register: (cb) => platform.models.onParakeetDownloadComplete(cb),
        event: 'parakeet-model-download-complete',
        payload: { modelName: 'parakeet' },
      },
      {
        label: 'models.onParakeetDownloadError',
        register: (cb) => platform.models.onParakeetDownloadError(cb),
        event: 'parakeet-model-download-error',
        payload: { modelName: 'parakeet', error: 'boom' },
      },
      {
        label: 'models.onBuiltInAiDownloadProgress',
        register: (cb) => platform.models.onBuiltInAiDownloadProgress(cb),
        event: 'builtin-ai-download-progress',
        payload: { model: 'qwen', progress: 33, status: 'downloading' },
      },
      {
        label: 'models.ollama.onDownloadProgress',
        register: (cb) => platform.models.ollama.onDownloadProgress(cb),
        event: 'ollama-model-download-progress',
        payload: { modelName: 'qwen', progress: 7 },
      },
      {
        label: 'models.ollama.onDownloadComplete',
        register: (cb) => platform.models.ollama.onDownloadComplete(cb),
        event: 'ollama-model-download-complete',
        payload: { modelName: 'qwen' },
      },
      {
        label: 'models.ollama.onDownloadError',
        register: (cb) => platform.models.ollama.onDownloadError(cb),
        event: 'ollama-model-download-error',
        payload: { modelName: 'qwen', error: 'boom' },
      },
      {
        label: 'settings.onModelConfigUpdated',
        register: (cb) => platform.settings.onModelConfigUpdated(cb),
        event: 'model-config-updated',
        payload: { provider: 'ollama', model: 'llama3', whisperModel: 'base' },
      },
    ];

    for (const entry of cases) {
      const calls: unknown[][] = [];
      const callback = (...args: unknown[]) => {
        calls.push(args);
      };

      const unlisten = await entry.register(callback);
      const subscription = fake.listens[fake.listens.length - 1];
      expect(subscription.event, entry.label).toBe(entry.event);
      expect(subscription.active, entry.label).toBe(true);

      fake.deliver(entry.event, entry.payload, 11);
      expect(calls, entry.label).toHaveLength(1);
      if (entry.zeroArg) {
        expect(calls[0], entry.label).toHaveLength(0);
      } else {
        expect(calls[0], entry.label).toHaveLength(1);
        expect(calls[0][0], entry.label).toBe(entry.payload);
      }

      const before = fake.unlistenCalls;
      unlisten();
      expect(subscription.active, entry.label).toBe(false);
      expect(fake.unlistenCalls, entry.label).toBe(before + 1);
      expect(fake.deliver(entry.event, { late: true }, 12).count, entry.label).toBe(0);
    }
  });

  test('emits model-config-updated and propagates errors unchanged', async () => {
    const { createTauriPlatform } = await loadTauriModule();
    const fake = createFakeBridge();
    const platform = createTauriPlatform(fake.bridge);

    const config = {
      provider: 'ollama' as const,
      model: 'llama3',
      whisperModel: 'base',
    };
    await platform.settings.emitModelConfigUpdated(config);
    expect(fake.emits).toHaveLength(1);
    expect(fake.emits[0].event).toBe('model-config-updated');
    expect(fake.emits[0].payload).toBe(config);

    const invokeBoom = new Error('invoke boom');
    fake.setInvokeError(invokeBoom);
    expect(await captureError(platform.meetings.get('m-1'))).toBe(invokeBoom);
    fake.setInvokeError(null);

    const listenBoom = new Error('listen boom');
    fake.setListenError(listenBoom);
    expect(await captureError(platform.transcripts.onTranscriptUpdate(() => {}))).toBe(
      listenBoom
    );
    fake.setListenError(null);

    const emitBoom = new Error('emit boom');
    fake.setEmitError(emitBoom);
    expect(await captureError(platform.settings.emitModelConfigUpdated(config))).toBe(emitBoom);
    fake.setEmitError(null);
  });

  test('recording skeleton rejects with PlatformNotImplementedError and never invokes', async () => {
    const { createTauriPlatform } = await loadTauriModule();
    const fake = createFakeBridge();
    const platform = createTauriPlatform(fake.bridge);

    const cases: Array<{ method: string; call: () => Promise<unknown> }> = [
      { method: 'start', call: () => platform.recording.start() },
      { method: 'pause', call: () => platform.recording.pause() },
      { method: 'resume', call: () => platform.recording.resume() },
      { method: 'stop', call: () => platform.recording.stop('/tmp/out.wav') },
      { method: 'getState', call: () => platform.recording.getState() },
    ];

    for (const entry of cases) {
      const error = await captureError(entry.call());
      expect(error).toBeInstanceOf(PlatformNotImplementedError);
      expect((error as PlatformNotImplementedError).port).toBe('recording');
      expect((error as PlatformNotImplementedError).method).toBe(entry.method);
    }

    expect(fake.invokes).toHaveLength(0);
  });
});
