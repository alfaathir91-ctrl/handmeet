/**
 * Node-runnable contract tests for the platform adapter (Phase 2A).
 *
 * The repo's Bun suites cannot run in every environment, so this file loads
 * the TypeScript platform modules directly with `typescript`'s transpiler and
 * injects fake `@tauri-apps/api/*` modules. It verifies:
 *  - H-1: TauriBridge.listen forwards the full Tauri Event<T> untouched
 *  - lazy runtime boundary: SSR/browser never load ./tauri or @tauri-apps/*
 *  - lazy singleton caching and cache reset after a failed load
 *  - every Tauri port method's exact command/argument/event/payload contract
 *  - listener cleanup and error propagation
 *  - every web stub rejects with PlatformNotImplementedError (except openExternalUrl)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const platformDir = path.join(testDir, '..', '..', 'src', 'platform');

function createHarness() {
  const state = {
    invokeCalls: [],
    listenCalls: [],
    emitCalls: [],
    unlistenCalls: 0,
    moduleLoads: [],
    tauriAppsLoads: [],
    invokeResult: { tag: 'invoke-result' },
    invokeError: null,
    listenError: null,
    emitError: null,
    failLoadOnce: new Set(),
    storeLoads: [],
    stores: new Map(),
    storeSaves: 0,
    storeLoadError: null,
    storeSaveError: null,
    osPlatform: 'macos',
    appVersion: '0.5.1',
  };

  function fakeInvoke(command, args) {
    state.invokeCalls.push({ command, args });
    if (state.invokeError) return Promise.reject(state.invokeError);
    return Promise.resolve(state.invokeResult);
  }

  function fakeListen(event, handler) {
    const subscription = { event, handler, active: true };
    state.listenCalls.push(subscription);
    if (state.listenError) return Promise.reject(state.listenError);
    const unlisten = () => {
      if (subscription.active) {
        subscription.active = false;
        state.unlistenCalls += 1;
      }
    };
    return Promise.resolve(unlisten);
  }

  function fakeEmit(event, payload) {
    state.emitCalls.push({ event, payload });
    if (state.emitError) return Promise.reject(state.emitError);
    return Promise.resolve();
  }

  function fakeStoreLoad(name, options) {
    state.storeLoads.push({ name, options });
    if (state.storeLoadError) return Promise.reject(state.storeLoadError);
    if (!state.stores.has(name)) state.stores.set(name, new Map());
    const data = state.stores.get(name);
    return Promise.resolve({
      get: async (key) => data.get(key),
      set: async (key, value) => {
        data.set(key, value);
      },
      has: async (key) => data.has(key),
      save: async () => {
        if (state.storeSaveError) throw state.storeSaveError;
        state.storeSaves += 1;
      },
    });
  }

  const fakeModules = {
    '@tauri-apps/api/core': {
      invoke: fakeInvoke,
      convertFileSrc: (filePath) => `asset://localhost${filePath}`,
    },
    '@tauri-apps/api/event': { listen: fakeListen, emit: fakeEmit },
    '@tauri-apps/api/app': { getVersion: async () => state.appVersion },
    '@tauri-apps/plugin-store': { load: fakeStoreLoad },
    '@tauri-apps/plugin-os': { platform: () => state.osPlatform },
  };

  const cache = new Map();

  function requireFrom(request, fromDir) {
    if (Object.prototype.hasOwnProperty.call(fakeModules, request)) {
      state.tauriAppsLoads.push(request);
      return fakeModules[request];
    }

    let filePath;
    if (request.startsWith('@/')) {
      filePath = path.join(platformDir, '..', request.slice(2));
    } else if (request.startsWith('.')) {
      filePath = path.resolve(fromDir, request);
    } else {
      throw new Error(`Unexpected import in platform module graph: ${request}`);
    }
    if (!filePath.endsWith('.ts')) filePath += '.ts';

    if (cache.has(filePath)) return cache.get(filePath).exports;

    if (state.failLoadOnce.has(filePath)) {
      state.failLoadOnce.delete(filePath);
      throw new Error('simulated dynamic import failure');
    }

    const source = fs.readFileSync(filePath, 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
      fileName: filePath,
    }).outputText;

    const module = { exports: {} };
    cache.set(filePath, module);
    state.moduleLoads.push(path.basename(filePath));

    const factory = new Function(
      'exports',
      'require',
      'module',
      '__filename',
      '__dirname',
      compiled
    );
    try {
      factory(
        module.exports,
        (childRequest) => requireFrom(childRequest, path.dirname(filePath)),
        module,
        filePath,
        path.dirname(filePath)
      );
    } catch (error) {
      cache.delete(filePath);
      throw error;
    }
    return module.exports;
  }

  return {
    state,
    loadPlatform: () => requireFrom('./index.ts', platformDir),
    loadTauriModule: () => requireFrom('./tauri.ts', platformDir),
    deliver(eventName, payload, id = 1) {
      const matching = state.listenCalls.filter(
        (subscription) => subscription.event === eventName && subscription.active
      );
      const deliveredEvent = { event: eventName, id, payload };
      for (const subscription of matching) {
        subscription.handler(deliveredEvent);
      }
      return { deliveredEvent, count: matching.length };
    },
  };
}

async function withWindowAsync(value, fn) {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const previousWindow = globalThis.window;
  if (value === undefined) {
    delete globalThis.window;
  } else {
    globalThis.window = value;
  }
  try {
    return await fn();
  } finally {
    if (hadWindow) {
      globalThis.window = previousWindow;
    } else {
      delete globalThis.window;
    }
  }
}

function createFakeLocalStorage() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function assertPlatformError(error, port, method) {
  assert.equal(error?.name, 'PlatformNotImplementedError');
  assert.equal(error?.port, port);
  assert.equal(error?.method, method);
  assert.match(error?.message ?? '', /is not implemented yet/);
  return true;
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

// ---------------------------------------------------------------------------
// H-1: TauriBridge forwards the exact Tauri IPC surface
// ---------------------------------------------------------------------------

test('H-1: TauriBridge.listen forwards full Event<T> ({ event, id, payload }) untouched', async () => {
  const harness = createHarness();
  const { createTauriBridge } = harness.loadTauriModule();
  const bridge = createTauriBridge();

  const received = [];
  const handler = (event) => received.push(event);
  const unlistenPromise = bridge.listen('model-download-progress', handler);

  assert.equal(harness.state.listenCalls.length, 1);
  const subscription = harness.state.listenCalls[0];
  assert.equal(subscription.event, 'model-download-progress');
  assert.strictEqual(
    subscription.handler,
    handler,
    'the handler passed to @tauri-apps/api/event must be the caller handler itself'
  );

  const unlisten = await unlistenPromise;
  assert.equal(typeof unlisten, 'function');

  const payload = { modelName: 'base', progress: 50 };
  const deliveredEvent = { event: 'model-download-progress', id: 42, payload };
  subscription.handler(deliveredEvent);

  assert.equal(received.length, 1);
  assert.strictEqual(
    received[0],
    deliveredEvent,
    'handler must receive the full Event object itself, not only its payload'
  );
  assert.equal(received[0].event, 'model-download-progress');
  assert.equal(received[0].id, 42);
  assert.strictEqual(received[0].payload, payload);

  unlisten();
  assert.equal(subscription.active, false);
  assert.equal(harness.state.unlistenCalls, 1);
});

test('H-1: TauriBridge.invoke/listen/emit forward arguments and propagate errors unchanged', async () => {
  const harness = createHarness();
  const { createTauriBridge } = harness.loadTauriModule();
  const bridge = createTauriBridge();

  const args = { provider: 'openai' };
  const result = await bridge.invoke('api_get_api_key', args);
  assert.strictEqual(result, harness.state.invokeResult);
  assert.equal(harness.state.invokeCalls.length, 1);
  assert.equal(harness.state.invokeCalls[0].command, 'api_get_api_key');
  assert.strictEqual(harness.state.invokeCalls[0].args, args);

  await bridge.invoke('api_get_model_config');
  assert.equal(harness.state.invokeCalls[1].command, 'api_get_model_config');
  assert.equal(harness.state.invokeCalls[1].args, undefined);

  const config = { provider: 'ollama', model: 'llama3', whisperModel: 'large-v3' };
  await bridge.emit('model-config-updated', config);
  assert.equal(harness.state.emitCalls.length, 1);
  assert.equal(harness.state.emitCalls[0].event, 'model-config-updated');
  assert.strictEqual(harness.state.emitCalls[0].payload, config);

  await bridge.emit('heartbeat');
  assert.equal(harness.state.emitCalls[1].event, 'heartbeat');
  assert.equal(harness.state.emitCalls[1].payload, undefined);

  const invokeBoom = new Error('invoke boom');
  harness.state.invokeError = invokeBoom;
  await assert.rejects(
    () => bridge.invoke('boom'),
    (error) => error === invokeBoom
  );
  harness.state.invokeError = null;

  const listenBoom = new Error('listen boom');
  harness.state.listenError = listenBoom;
  await assert.rejects(
    () => bridge.listen('boom', () => {}),
    (error) => error === listenBoom
  );
  harness.state.listenError = null;

  const emitBoom = new Error('emit boom');
  harness.state.emitError = emitBoom;
  await assert.rejects(
    () => bridge.emit('boom', 1),
    (error) => error === emitBoom
  );
  harness.state.emitError = null;
});

// ---------------------------------------------------------------------------
// Runtime detection, lazy boundary, singleton cache
// ---------------------------------------------------------------------------

test('runtimeFromWindow and detectRuntime handle SSR, browser and Tauri correctly', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  assert.equal(typeof index.runtimeFromWindow, 'function');
  assert.equal(index.runtimeFromWindow(undefined), 'web');
  assert.equal(index.runtimeFromWindow({}), 'web');
  assert.equal(index.runtimeFromWindow({ __TAURI_INTERNALS__: null }), 'web');
  assert.equal(index.runtimeFromWindow({ __TAURI_INTERNALS__: {} }), 'tauri');

  await withWindowAsync(undefined, () => {
    assert.equal(index.detectRuntime(), 'web', 'SSR has no window and must resolve to web');
  });
  await withWindowAsync({}, () => {
    assert.equal(index.detectRuntime(), 'web', 'plain browser must resolve to web');
  });
  await withWindowAsync({ __TAURI_INTERNALS__: {} }, () => {
    assert.equal(index.detectRuntime(), 'tauri');
  });
});

test('index exposes no runtime Tauri exports (type-only boundary)', () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  assert.equal(index.createTauriBridge, undefined);
  assert.equal(index.createTauriPlatform, undefined);
  assert.equal(typeof index.createWebPlatform, 'function');
  assert.equal(typeof index.getPlatform, 'function');
  assert.equal(typeof index.resetPlatformForTesting, 'function');
  assert.equal(typeof index.setPlatformForTesting, 'function');
  assert.equal(typeof index.PlatformNotImplementedError, 'function');
});

test('getPlatform in SSR resolves to the cached web adapter without loading ./tauri or @tauri-apps/*', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync(undefined, async () => {
    const firstPromise = index.getPlatform();
    const secondPromise = index.getPlatform();
    assert.strictEqual(firstPromise, secondPromise, 'concurrent calls share one cached promise');

    const platform = await firstPromise;
    assert.strictEqual(await secondPromise, platform);
    assert.equal(platform.kind, 'web');
    assert.equal(platform.system.kind, 'web');
    assert.equal(platform.system.isDesktop, false);
    assert.equal(harness.state.moduleLoads.includes('tauri.ts'), false);
    assert.deepStrictEqual(harness.state.tauriAppsLoads, []);

    assert.strictEqual(await index.getPlatform(), platform, 'singleton is reused');

    index.resetPlatformForTesting();
    const fresh = await index.getPlatform();
    assert.notStrictEqual(fresh, platform, 'resetPlatformForTesting clears the cached adapter');
    assert.equal(fresh.kind, 'web');
    assert.equal(harness.state.moduleLoads.includes('tauri.ts'), false);
    assert.deepStrictEqual(harness.state.tauriAppsLoads, []);
  });
});

test('getPlatform in a plain browser resolves to web without loading Tauri', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync({}, async () => {
    const platform = await index.getPlatform();
    assert.equal(platform.kind, 'web');
    assert.equal(platform.system.kind, 'web');
    assert.equal(harness.state.moduleLoads.includes('tauri.ts'), false);
    assert.deepStrictEqual(harness.state.tauriAppsLoads, []);
  });
});

test('getPlatform in Tauri lazily loads ./tauri once and caches the adapter', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync({ __TAURI_INTERNALS__: {} }, async () => {
    const firstPromise = index.getPlatform();
    const secondPromise = index.getPlatform();
    assert.strictEqual(firstPromise, secondPromise);

    const platform = await firstPromise;
    assert.strictEqual(await secondPromise, platform);
    assert.equal(platform.kind, 'tauri');
    assert.equal(platform.system.kind, 'tauri');
    assert.equal(platform.system.isDesktop, true);

    assert.equal(
      harness.state.moduleLoads.filter((name) => name === 'tauri.ts').length,
      1,
      './tauri is executed once and cached'
    );
    assert.deepStrictEqual(
      harness.state.tauriAppsLoads.slice().sort(),
      ['@tauri-apps/api/core', '@tauri-apps/api/event']
    );

    index.resetPlatformForTesting();
    const fresh = await index.getPlatform();
    assert.notStrictEqual(fresh, platform);
    assert.equal(harness.state.moduleLoads.filter((name) => name === 'tauri.ts').length, 1);
  });
});

test('getPlatform clears a rejected cached promise so a later call retries', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const tauriPath = path.join(platformDir, 'tauri.ts');

  await withWindowAsync({ __TAURI_INTERNALS__: {} }, async () => {
    harness.state.failLoadOnce.add(tauriPath);
    await assert.rejects(() => index.getPlatform(), /simulated dynamic import failure/);
    assert.equal(harness.state.moduleLoads.includes('tauri.ts'), false);
    assert.deepStrictEqual(harness.state.tauriAppsLoads, []);

    const platform = await index.getPlatform();
    assert.equal(platform.kind, 'tauri');
    assert.equal(harness.state.moduleLoads.filter((name) => name === 'tauri.ts').length, 1);
  });
});

// ---------------------------------------------------------------------------
// Web adapter: every stub rejects with PlatformNotImplementedError
// ---------------------------------------------------------------------------

const webPortCases = [
  // recording (8)
  ['recording', 'recording', 'start', (p) => p.recording.start()],
  ['recording', 'recording', 'pause', (p) => p.recording.pause()],
  ['recording', 'recording', 'resume', (p) => p.recording.resume()],
  ['recording', 'recording', 'stop', (p) => p.recording.stop('/tmp/out.wav')],
  ['recording', 'recording', 'getState', (p) => p.recording.getState()],
  [
    'recording',
    'recording',
    'hasAudioCheckpoints',
    (p) => p.recording.hasAudioCheckpoints('/tmp/meeting'),
  ],
  [
    'recording',
    'recording',
    'recoverAudioFromCheckpoints',
    (p) => p.recording.recoverAudioFromCheckpoints('/tmp/meeting', 48000),
  ],
  [
    'recording',
    'recording',
    'cleanupCheckpoints',
    (p) => p.recording.cleanupCheckpoints('/tmp/meeting'),
  ],
  ['recording', 'recording', 'onError', (p) => p.recording.onError(() => {})],
  // meetings (8)
  ['meetings', 'meetings', 'list', (p) => p.meetings.list()],
  ['meetings', 'meetings', 'get', (p) => p.meetings.get('m-1')],
  [
    'meetings',
    'meetings',
    'saveTranscript',
    (p) => p.meetings.saveTranscript({ meetingTitle: 'T', transcripts: [], folderPath: null }),
  ],
  ['meetings', 'meetings', 'getTranscriptsPage', (p) => p.meetings.getTranscriptsPage('m-1', 10, 0)],
  ['meetings', 'meetings', 'listTemplates', (p) => p.meetings.listTemplates()],
  ['meetings', 'meetings', 'openMeetingFolder', (p) => p.meetings.openMeetingFolder('m-1')],
  ['meetings', 'meetings', 'getMeetingFolderPath', (p) => p.meetings.getMeetingFolderPath()],
  [
    'meetings',
    'meetings',
    'saveSummary',
    (p) => p.meetings.saveSummary('m-1', { markdown: '# summary' }),
  ],
  ['meetings', 'meetings', 'deleteMeeting', (p) => p.meetings.deleteMeeting('m-1')],
  ['meetings', 'meetings', 'saveMeetingTitle', (p) => p.meetings.saveMeetingTitle('m-1', 'New')],
  ['meetings', 'meetings', 'searchTranscripts', (p) => p.meetings.searchTranscripts('hello')],
  ['meetings', 'meetings', 'getSummary', (p) => p.meetings.getSummary('m-1')],
  // transcripts (11)
  ['transcripts', 'transcripts', 'getHistory', (p) => p.transcripts.getHistory()],
  ['transcripts', 'transcripts', 'getStatus', (p) => p.transcripts.getStatus()],
  ['transcripts', 'transcripts', 'onTranscriptUpdate', (p) => p.transcripts.onTranscriptUpdate(() => {})],
  [
    'transcripts',
    'transcripts',
    'onTranscriptionError',
    (p) => p.transcripts.onTranscriptionError(() => {}),
  ],
  ['transcripts', 'transcripts', 'onSpeechDetected', (p) => p.transcripts.onSpeechDetected(() => {})],
  [
    'transcripts',
    'transcripts',
    'onTranscriptChunkLoss',
    (p) => p.transcripts.onTranscriptChunkLoss(() => {}),
  ],
  [
    'transcripts',
    'transcripts',
    'startRetranscription',
    (p) =>
      p.transcripts.startRetranscription({
        meetingId: 'm-1',
        meetingFolderPath: '/tmp/meeting',
        language: 'en',
        model: 'base',
        provider: 'localWhisper',
      }),
  ],
  ['transcripts', 'transcripts', 'cancelRetranscription', (p) => p.transcripts.cancelRetranscription()],
  [
    'transcripts',
    'transcripts',
    'onRetranscriptionProgress',
    (p) => p.transcripts.onRetranscriptionProgress(() => {}),
  ],
  [
    'transcripts',
    'transcripts',
    'onRetranscriptionComplete',
    (p) => p.transcripts.onRetranscriptionComplete(() => {}),
  ],
  [
    'transcripts',
    'transcripts',
    'onRetranscriptionError',
    (p) => p.transcripts.onRetranscriptionError(() => {}),
  ],
  // whisper (13)
  ['models.whisper', 'models.whisper', 'init', (p) => p.models.whisper.init()],
  [
    'models.whisper',
    'models.whisper',
    'getAvailableModels',
    (p) => p.models.whisper.getAvailableModels(),
  ],
  ['models.whisper', 'models.whisper', 'loadModel', (p) => p.models.whisper.loadModel('base')],
  [
    'models.whisper',
    'models.whisper',
    'getCurrentModel',
    (p) => p.models.whisper.getCurrentModel(),
  ],
  ['models.whisper', 'models.whisper', 'isModelLoaded', (p) => p.models.whisper.isModelLoaded()],
  [
    'models.whisper',
    'models.whisper',
    'transcribeAudio',
    (p) => p.models.whisper.transcribeAudio([0.1]),
  ],
  [
    'models.whisper',
    'models.whisper',
    'getModelsDirectory',
    (p) => p.models.whisper.getModelsDirectory(),
  ],
  ['models.whisper', 'models.whisper', 'downloadModel', (p) => p.models.whisper.downloadModel('base')],
  [
    'models.whisper',
    'models.whisper',
    'cancelDownload',
    (p) => p.models.whisper.cancelDownload('base'),
  ],
  [
    'models.whisper',
    'models.whisper',
    'deleteCorruptedModel',
    (p) => p.models.whisper.deleteCorruptedModel('base'),
  ],
  [
    'models.whisper',
    'models.whisper',
    'hasAvailableModels',
    (p) => p.models.whisper.hasAvailableModels(),
  ],
  [
    'models.whisper',
    'models.whisper',
    'validateModelReady',
    (p) => p.models.whisper.validateModelReady(),
  ],
  ['models.whisper', 'models.whisper', 'openModelsFolder', (p) => p.models.whisper.openModelsFolder()],
  // parakeet (13)
  ['models.parakeet', 'models.parakeet', 'init', (p) => p.models.parakeet.init()],
  [
    'models.parakeet',
    'models.parakeet',
    'getAvailableModels',
    (p) => p.models.parakeet.getAvailableModels(),
  ],
  ['models.parakeet', 'models.parakeet', 'loadModel', (p) => p.models.parakeet.loadModel('p')],
  [
    'models.parakeet',
    'models.parakeet',
    'getCurrentModel',
    (p) => p.models.parakeet.getCurrentModel(),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'isModelLoaded',
    (p) => p.models.parakeet.isModelLoaded(),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'transcribeAudio',
    (p) => p.models.parakeet.transcribeAudio([0.1]),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'getModelsDirectory',
    (p) => p.models.parakeet.getModelsDirectory(),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'downloadModel',
    (p) => p.models.parakeet.downloadModel('p'),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'cancelDownload',
    (p) => p.models.parakeet.cancelDownload('p'),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'deleteCorruptedModel',
    (p) => p.models.parakeet.deleteCorruptedModel('p'),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'hasAvailableModels',
    (p) => p.models.parakeet.hasAvailableModels(),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'validateModelReady',
    (p) => p.models.parakeet.validateModelReady(),
  ],
  [
    'models.parakeet',
    'models.parakeet',
    'openModelsFolder',
    (p) => p.models.parakeet.openModelsFolder(),
  ],
  // builtinAi (8)
  ['models.builtinAi', 'models.builtinAi', 'listModels', (p) => p.models.builtinAi.listModels()],
  [
    'models.builtinAi',
    'models.builtinAi',
    'getModelInfo',
    (p) => p.models.builtinAi.getModelInfo('qwen'),
  ],
  [
    'models.builtinAi',
    'models.builtinAi',
    'isModelReady',
    (p) => p.models.builtinAi.isModelReady('qwen'),
  ],
  [
    'models.builtinAi',
    'models.builtinAi',
    'getAvailableModel',
    (p) => p.models.builtinAi.getAvailableModel(),
  ],
  [
    'models.builtinAi',
    'models.builtinAi',
    'downloadModel',
    (p) => p.models.builtinAi.downloadModel('qwen'),
  ],
  [
    'models.builtinAi',
    'models.builtinAi',
    'cancelDownload',
    (p) => p.models.builtinAi.cancelDownload('qwen'),
  ],
  [
    'models.builtinAi',
    'models.builtinAi',
    'deleteModel',
    (p) => p.models.builtinAi.deleteModel('qwen'),
  ],
  [
    'models.builtinAi',
    'models.builtinAi',
    'getModelsDirectory',
    (p) => p.models.builtinAi.getModelsDirectory(),
  ],
  // ollama (6)
  ['models.ollama', 'models.ollama', 'listModels', (p) => p.models.ollama.listModels(null)],
  ['models.ollama', 'models.ollama', 'pullModel', (p) => p.models.ollama.pullModel('qwen', null)],
  ['models.ollama', 'models.ollama', 'deleteModel', (p) => p.models.ollama.deleteModel('qwen', null)],
  [
    'models.ollama',
    'models.ollama',
    'onDownloadProgress',
    (p) => p.models.ollama.onDownloadProgress(() => {}),
  ],
  [
    'models.ollama',
    'models.ollama',
    'onDownloadComplete',
    (p) => p.models.ollama.onDownloadComplete(() => {}),
  ],
  [
    'models.ollama',
    'models.ollama',
    'onDownloadError',
    (p) => p.models.ollama.onDownloadError(() => {}),
  ],
  // models provider + download events (11)
  ['models', 'models', 'getOpenRouterModels', (p) => p.models.getOpenRouterModels()],
  ['models', 'models', 'getOpenAIModels', (p) => p.models.getOpenAIModels('sk')],
  ['models', 'models', 'getAnthropicModels', (p) => p.models.getAnthropicModels('sk')],
  ['models', 'models', 'getGroqModels', (p) => p.models.getGroqModels('sk')],
  [
    'models',
    'models',
    'onWhisperDownloadProgress',
    (p) => p.models.onWhisperDownloadProgress(() => {}),
  ],
  [
    'models',
    'models',
    'onWhisperDownloadComplete',
    (p) => p.models.onWhisperDownloadComplete(() => {}),
  ],
  ['models', 'models', 'onWhisperDownloadError', (p) => p.models.onWhisperDownloadError(() => {})],
  [
    'models',
    'models',
    'onParakeetDownloadProgress',
    (p) => p.models.onParakeetDownloadProgress(() => {}),
  ],
  [
    'models',
    'models',
    'onParakeetDownloadComplete',
    (p) => p.models.onParakeetDownloadComplete(() => {}),
  ],
  [
    'models',
    'models',
    'onParakeetDownloadError',
    (p) => p.models.onParakeetDownloadError(() => {}),
  ],
  [
    'models',
    'models',
    'onBuiltInAiDownloadProgress',
    (p) => p.models.onBuiltInAiDownloadProgress(() => {}),
  ],
  // settings (13)
  ['settings', 'settings', 'getTranscriptConfig', (p) => p.settings.getTranscriptConfig()],
  [
    'settings',
    'settings',
    'saveTranscriptConfig',
    (p) => p.settings.saveTranscriptConfig({ provider: 'localWhisper', model: 'base', apiKey: null }),
  ],
  ['settings', 'settings', 'getModelConfig', (p) => p.settings.getModelConfig()],
  [
    'settings',
    'settings',
    'saveModelConfig',
    (p) =>
      p.settings.saveModelConfig({
        provider: 'ollama',
        model: 'llama3',
        whisperModel: 'base',
        apiKey: null,
        ollamaEndpoint: null,
      }),
  ],
  ['settings', 'settings', 'getApiKey', (p) => p.settings.getApiKey('openai')],
  ['settings', 'settings', 'getTranscriptApiKey', (p) => p.settings.getTranscriptApiKey('groq')],
  ['settings', 'settings', 'getRecordingPreferences', (p) => p.settings.getRecordingPreferences()],
  [
    'settings',
    'settings',
    'setRecordingPreferences',
    (p) =>
      p.settings.setRecordingPreferences({
        device_selection_version: [1, 1],
        save_folder: '/tmp',
        auto_save: true,
        file_format: 'mp4',
        preferred_mic_device: null,
        preferred_system_device: null,
      }),
  ],
  ['settings', 'settings', 'getCustomOpenAIConfig', (p) => p.settings.getCustomOpenAIConfig()],
  [
    'settings',
    'settings',
    'saveCustomOpenAIConfig',
    (p) =>
      p.settings.saveCustomOpenAIConfig({
        endpoint: 'http://localhost:1234/v1',
        apiKey: null,
        model: 'model',
        maxTokens: null,
        temperature: null,
        topP: null,
      }),
  ],
  [
    'settings',
    'settings',
    'testCustomOpenAIConnection',
    (p) => p.settings.testCustomOpenAIConnection('http://localhost:1234/v1', null, 'model'),
  ],
  ['settings', 'settings', 'getAutoGenerateSetting', (p) => p.settings.getAutoGenerateSetting()],
  ['settings', 'settings', 'getAudioBackendInfo', (p) => p.settings.getAudioBackendInfo()],
  ['settings', 'settings', 'getCurrentAudioBackend', (p) => p.settings.getCurrentAudioBackend()],
  ['settings', 'settings', 'setAudioBackend', (p) => p.settings.setAudioBackend('coreaudio')],
  ['settings', 'settings', 'setLanguagePreference', (p) => p.settings.setLanguagePreference('en')],
  ['settings', 'settings', 'getNotificationSettings', (p) => p.settings.getNotificationSettings()],
  [
    'settings',
    'settings',
    'setNotificationSettings',
    (p) => p.settings.setNotificationSettings({ recording_notifications: true }),
  ],
  [
    'settings',
    'settings',
    'onModelConfigUpdated',
    (p) => p.settings.onModelConfigUpdated(() => {}),
  ],
  [
    'settings',
    'settings',
    'emitModelConfigUpdated',
    (p) =>
      p.settings.emitModelConfigUpdated({ provider: 'ollama', model: 'llama3', whisperModel: 'base' }),
  ],
  // system (7 unimplemented + openExternalUrl separate)
  ['system', 'system', 'openFolder', (p) => p.system.openFolder('database')],
  ['system', 'system', 'openSystemSettings', (p) => p.system.openSystemSettings('Privacy_Microphone')],
  ['system', 'system', 'getDatabaseDirectory', (p) => p.system.getDatabaseDirectory()],
  ['system', 'system', 'getDefaultRecordingsFolderPath', (p) => p.system.getDefaultRecordingsFolderPath()],
  ['system', 'system', 'doodleSync', (p) => p.system.doodleSync()],
  ['system', 'system', 'toggleConsole', (p) => p.system.toggleConsole()],
  ['system', 'system', 'showConsole', (p) => p.system.showConsole()],
  ['system', 'system', 'hideConsole', (p) => p.system.hideConsole()],
  // audio (2)
  ['audio', 'audio', 'readAudioFile', (p) => p.audio.readAudioFile('/tmp/a.wav')],
  ['audio', 'audio', 'getActiveAudioOutput', (p) => p.audio.getActiveAudioOutput()],
  ['audio', 'audio', 'listDevices', (p) => p.audio.listDevices()],
  ['audio', 'audio', 'startLevelMonitoring', (p) => p.audio.startLevelMonitoring(['mic'])],
  ['audio', 'audio', 'stopLevelMonitoring', (p) => p.audio.stopLevelMonitoring()],
  ['audio', 'audio', 'onAudioLevels', (p) => p.audio.onAudioLevels(() => {})],
  // database (5)
  [
    'database',
    'database',
    'checkHomebrewDatabase',
    (p) => p.database.checkHomebrewDatabase('/tmp/meeting.db'),
  ],
  [
    'database',
    'database',
    'importAndInitializeDatabase',
    (p) => p.database.importAndInitializeDatabase('/tmp/meeting.db'),
  ],
  ['database', 'database', 'selectLegacyDatabasePath', (p) => p.database.selectLegacyDatabasePath()],
  [
    'database',
    'database',
    'detectLegacyDatabase',
    (p) => p.database.detectLegacyDatabase('/tmp/legacy'),
  ],
  ['database', 'database', 'initializeFreshDatabase', (p) => p.database.initializeFreshDatabase()],
  // audio import (5; picker and token validation are implemented on web)
  [
    'audioImport.startImport',
    'import',
    'startImport',
    (p) =>
      p.audioImport.startImport({
        sourcePath: 's',
        title: 't',
        language: null,
        model: null,
        provider: null,
      }),
  ],
  ['audioImport.cancelImport', 'import', 'cancelImport', (p) => p.audioImport.cancelImport()],
  [
    'audioImport.onImportProgress',
    'import',
    'onImportProgress',
    (p) => p.audioImport.onImportProgress(() => {}),
  ],
  [
    'audioImport.onImportComplete',
    'import',
    'onImportComplete',
    (p) => p.audioImport.onImportComplete(() => {}),
  ],
  [
    'audioImport.onImportError',
    'import',
    'onImportError',
    (p) => p.audioImport.onImportError(() => {}),
  ],
  // onboarding, analytics, permissions and summary processing
  ['meetings', 'meetings', 'getMetadata', (p) => p.meetings.getMetadata('m-1')],
  ['meetings', 'meetings', 'processTranscript', (p) => p.meetings.processTranscript({ text: 't', model: 'ollama', modelName: 'm', meetingId: 'm-1', chunkSize: 40000, overlap: 1000, customPrompt: '', templateId: 'std', summaryLanguage: null })],
  ['meetings', 'meetings', 'cancelSummary', (p) => p.meetings.cancelSummary('m-1', 'p-1')],
  ['meetings', 'meetings', 'getSummaryLanguage', (p) => p.meetings.getSummaryLanguage('m-1')],
  ['meetings', 'meetings', 'saveSummaryLanguage', (p) => p.meetings.saveSummaryLanguage('m-1', 'fr')],
  ['meetings', 'meetings', 'getDetectedSummaryLanguage', (p) => p.meetings.getDetectedSummaryLanguage('m-1')],
  ['meetings', 'meetings', 'saveDetectedSummaryLanguage', (p) => p.meetings.saveDetectedSummaryLanguage('m-1', null)],
  ['meetings', 'meetings', 'detectSummaryLanguage', (p) => p.meetings.detectSummaryLanguage(['hello'])],
  ['models.parakeet', 'models.parakeet', 'retryDownload', (p) => p.models.parakeet.retryDownload('p')],
  ['models.builtinAi', 'models.builtinAi', 'getRecommendedModel', (p) => p.models.builtinAi.getRecommendedModel()],
  ['audio', 'audio', 'requestMicrophonePermission', (p) => p.audio.requestMicrophonePermission()],
  ['audio', 'audio', 'requestSystemAudioPermission', (p) => p.audio.requestSystemAudioPermission()],
  ['database', 'database', 'isFirstLaunch', (p) => p.database.isFirstLaunch()],
  ['database', 'database', 'findDefaultLegacyDatabase', (p) => p.database.findDefaultLegacyDatabase()],
  ['onboarding', 'onboarding', 'getStatus', (p) => p.onboarding.getStatus()],
  ['onboarding', 'onboarding', 'saveStatus', (p) => p.onboarding.saveStatus({ version: '1.0', completed: false, current_step: 2, model_status: { parakeet: 'x', summary: 'y' }, last_updated: 'now' })],
  ['onboarding', 'onboarding', 'complete', (p) => p.onboarding.complete('qwen')],
  ['analytics', 'analytics', 'init', (p) => p.analytics.init()],
  ['analytics', 'analytics', 'disable', (p) => p.analytics.disable()],
  ['analytics', 'analytics', 'isEnabled', (p) => p.analytics.isEnabled()],
  ['analytics', 'analytics', 'trackEvent', (p) => p.analytics.trackEvent('e', { a: '1' })],
  ['analytics', 'analytics', 'identify', (p) => p.analytics.identify('u', { a: '1' })],
  ['analytics', 'analytics', 'startSession', (p) => p.analytics.startSession('u')],
  ['analytics', 'analytics', 'endSession', (p) => p.analytics.endSession()],
  ['analytics', 'analytics', 'isSessionActive', (p) => p.analytics.isSessionActive()],
  ['analytics', 'analytics', 'trackDailyActiveUser', (p) => p.analytics.trackDailyActiveUser()],
  ['analytics', 'analytics', 'trackUserFirstLaunch', (p) => p.analytics.trackUserFirstLaunch()],
  ['analytics', 'analytics', 'trackMeetingStarted', (p) => p.analytics.trackMeetingStarted('m-1')],
  ['analytics', 'analytics', 'trackRecordingStarted', (p) => p.analytics.trackRecordingStarted('m-1')],
  ['analytics', 'analytics', 'trackRecordingStopped', (p) => p.analytics.trackRecordingStopped('m-1', 5)],
  ['analytics', 'analytics', 'trackMeetingDeleted', (p) => p.analytics.trackMeetingDeleted('m-1')],
  ['analytics', 'analytics', 'trackSettingsChanged', (p) => p.analytics.trackSettingsChanged('s', 'v')],
  ['analytics', 'analytics', 'trackFeatureUsed', (p) => p.analytics.trackFeatureUsed('f')],
  ['analytics', 'analytics', 'trackSummaryGenerationCompleted', (p) => p.analytics.trackSummaryGenerationCompleted({ modelProvider: 'ollama', modelName: 'm', success: true, durationSeconds: 3, errorMessage: undefined })],
  ['analytics', 'analytics', 'trackSummaryRegenerated', (p) => p.analytics.trackSummaryRegenerated('ollama', 'm')],
  ['analytics', 'analytics', 'trackModelChanged', (p) => p.analytics.trackModelChanged({ oldProvider: 'a', oldModel: 'b', newProvider: 'c', newModel: 'd' })],
  ['analytics', 'analytics', 'trackCustomPromptUsed', (p) => p.analytics.trackCustomPromptUsed(12)],
  ['analytics', 'analytics', 'trackConsentEnabled', (p) => p.analytics.trackConsentEnabled()],
  ['analytics', 'analytics', 'trackConsentDisabled', (p) => p.analytics.trackConsentDisabled()],
  ['analytics', 'analytics', 'trackTransparencyViewed', (p) => p.analytics.trackTransparencyViewed()],
  ['system', 'system', 'onFileDragEnter', (p) => p.system.onFileDragEnter(() => {})],
  ['system', 'system', 'onFileDragLeave', (p) => p.system.onFileDragLeave(() => {})],
  ['system', 'system', 'onFileDrop', (p) => p.system.onFileDrop(() => {})],
];

// Nothing emits these events in a browser, so subscribing succeeds and never fires.
const isSubscription = ([, , method]) => /^on[A-Z]/.test(method);
const webSubscriptionCases = webPortCases.filter(isSubscription);
// Implemented on web; covered by their own tests below and in web-transcription.test.ts.
const webImplemented = {
  meetings: [
    'list', 'get', 'saveTranscript', 'getTranscriptsPage', 'deleteMeeting', 'saveMeetingTitle',
    'searchTranscripts', 'getMetadata', 'getSummaryLanguage', 'saveSummaryLanguage',
    'getDetectedSummaryLanguage', 'saveDetectedSummaryLanguage',
  ],
  transcripts: ['startRetranscription', 'cancelRetranscription'],
  'models.whisper': ['init', 'getAvailableModels', 'downloadModel', 'cancelDownload', 'deleteCorruptedModel'],
  'models.parakeet': ['getAvailableModels'],
  settings: ['getTranscriptConfig', 'saveTranscriptConfig'],
  import: ['startImport', 'cancelImport'],
};
const webUnimplementedCases = webPortCases.filter(
  (entry) => !isSubscription(entry) && !webImplemented[entry[1]]?.includes(entry[2])
);

test('web adapter: every event subscription resolves to an unlisten that can run twice', async () => {
  const harness = createHarness();
  const platform = harness.loadPlatform().createWebPlatform();

  assert.equal(webSubscriptionCases.length, 26);
  for (const [label, , method, call] of webSubscriptionCases) {
    const unlisten = await call(platform);
    assert.equal(typeof unlisten, 'function', `${label}.${method} returns an unlisten function`);
    assert.doesNotThrow(() => {
      unlisten();
      unlisten();
    });
  }
  assert.equal(harness.state.listenCalls.length, 0);
});

test('web adapter: every unimplemented port method rejects with PlatformNotImplementedError', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const platform = index.createWebPlatform();

  assert.equal(platform.kind, 'web');
  assert.equal(platform.system.kind, 'web');
  assert.equal(platform.system.isDesktop, false);

  for (const [label, port, method, call] of webUnimplementedCases) {
    let promise;
    assert.doesNotThrow(() => {
      promise = call(platform);
    }, `${label} must not throw synchronously`);
    assert.equal(typeof promise?.then, 'function', `${label} must return a promise`);
    await assert.rejects(
      promise,
      (error) => assertPlatformError(error, port, method),
      `${label} rejects with typed error (${port}.${method})`
    );
  }
});

async function withFetch(respond, fn) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body), headers: init.headers });
    return respond();
  };
  try {
    await fn(calls);
  } finally {
    globalThis.fetch = original;
  }
}

test('web adapter: each server-backed method makes one exact same-origin request', async () => {
  const platform = createHarness().loadPlatform().createWebPlatform();
  const transcripts = [{ id: 't', text: 'hi', timestamp: '10:00', audio_start_time: 1 }];
  const cases = [
    [() => platform.meetings.list(), 'GET', '/api/meetings'],
    [() => platform.meetings.get('m-1'), 'GET', '/api/meetings/m-1'],
    [() => platform.meetings.get('../a b'), 'GET', '/api/meetings/..%2Fa%20b'],
    [() => platform.meetings.getMetadata('m-1'), 'GET', '/api/meetings/m-1/metadata'],
    [() => platform.meetings.getTranscriptsPage('m-1', 100, 200), 'GET', '/api/meetings/m-1/transcripts?limit=100&offset=200'],
    // The folder path is dropped: the server owns file locations
    [() => platform.meetings.saveTranscript({ meetingTitle: 'M', transcripts, folderPath: 'C:\\x' }), 'POST', '/api/meetings', { title: 'M', transcripts }],
    [() => platform.meetings.searchTranscripts('budget'), 'POST', '/api/meetings/search', { query: 'budget' }],
    [() => platform.system.getServerStatus(), 'GET', '/api/status'],
    [() => platform.models.whisper.getAvailableModels(), 'GET', '/api/models/whisper'],
  ];
  const result = { tag: 'server-result' };
  for (const [call, method, url, body] of cases) {
    await withFetch(() => Response.json(result), async (calls) => {
      assert.deepStrictEqual(await call(), result);
      const headers = body && { 'Content-Type': 'application/json' };
      assert.deepStrictEqual(calls, [{ url, method, body, headers }]);
    });
  }

  for (const [call, method, url, body] of [
    [() => platform.meetings.deleteMeeting('m-1'), 'DELETE', '/api/meetings/m-1'],
    [() => platform.meetings.saveMeetingTitle('m-1', 'New'), 'PUT', '/api/meetings/m-1/title', { title: 'New' }],
    [() => platform.settings.saveTranscriptConfig({ provider: 'localWhisper', model: 'small', apiKey: null }), 'PUT', '/api/settings/transcription', { model: 'small' }],
  ]) {
    await withFetch(() => new Response(null, { status: 204 }), async (calls) => {
      assert.equal(await call(), undefined);
      assert.deepStrictEqual([calls[0].url, calls[0].method, calls[0].body], [url, method, body]);
    });
  }
});

test('web adapter: summary languages stay in the browser', async () => {
  const { meetings } = createHarness().loadPlatform().createWebPlatform();
  await withFetch(() => { throw new Error('must not call the server'); }, async () => {
    for (const answer of [
      await meetings.getSummaryLanguage('m-1'),
      await meetings.saveSummaryLanguage('m-1', 'id'),
      await meetings.getDetectedSummaryLanguage('m-1'),
      await meetings.saveDetectedSummaryLanguage('m-1', 'id'),
    ]) {
      assert.deepStrictEqual(answer, { language: null, storage: 'local_fallback' });
    }
  });
});

test('web adapter: server failures become readable errors', async () => {
  const platform = createHarness().loadPlatform().createWebPlatform();
  const cases = [
    [() => Response.json({ detail: 'Meeting not found: m-1' }, { status: 404 }), 404, /^Meeting not found: m-1$/],
    [() => Response.json({ detail: [{ msg: 'x' }] }, { status: 422 }), 422, /could not handle this request \(422\)/],
    [() => new Response('<html></html>', { status: 200 }), 200, /could not handle this request/],
    [() => { throw new TypeError('Failed to fetch'); }, null, /server is not running/],
  ];
  for (const [respond, status, message] of cases) {
    await withFetch(respond, async () => {
      await assert.rejects(platform.meetings.get('m-1'), (error) => {
        assert.equal(error.name, 'ServerError');
        assert.equal(error.status, status);
        assert.match(error.message, message);
        return true;
      });
    });
  }
});

test('web system.openExternalUrl opens a new tab in a browser and rejects during SSR', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const platform = index.createWebPlatform();

  await withWindowAsync(undefined, async () => {
    await assert.rejects(
      () => platform.system.openExternalUrl('https://ollama.com/download'),
      (error) => {
        assert.equal(error?.name, 'PlatformNotImplementedError');
        assert.equal(error?.port, 'system');
        assert.equal(error?.method, 'openExternalUrl (requires a browser window)');
        return true;
      }
    );
  });

  const openCalls = [];
  await withWindowAsync(
    {
      open(...args) {
        openCalls.push(args);
        return { closed: false };
      },
    },
    async () => {
      const result = await platform.system.openExternalUrl('https://ollama.com/download');
      assert.equal(result, undefined);
    }
  );
  assert.deepStrictEqual(openCalls, [
    ['https://ollama.com/download', '_blank', 'noopener,noreferrer'],
  ]);
});

// ---------------------------------------------------------------------------
// Tauri adapter: exact invoke commands + args for every migrated invoke port
// ---------------------------------------------------------------------------

const tauriInvokeCases = [
  // meetings (6)
  ['meetings.list', (p) => p.meetings.list(), 'api_get_meetings', undefined],
  ['meetings.get', (p) => p.meetings.get('m-1'), 'api_get_meeting', { meetingId: 'm-1' }],
  [
    'meetings.saveTranscript',
    (p) =>
      p.meetings.saveTranscript({
        meetingTitle: 'Weekly',
        transcripts: [{ id: 't-1', text: 'hello' }],
        folderPath: null,
      }),
    'api_save_transcript',
    {
      meetingTitle: 'Weekly',
      transcripts: [{ id: 't-1', text: 'hello' }],
      folderPath: null,
    },
  ],
  [
    'meetings.getTranscriptsPage',
    (p) => p.meetings.getTranscriptsPage('m-1', 25, 50),
    'api_get_meeting_transcripts',
    { meetingId: 'm-1', limit: 25, offset: 50 },
  ],
  ['meetings.listTemplates', (p) => p.meetings.listTemplates(), 'api_list_templates', undefined],
  [
    'meetings.openMeetingFolder',
    (p) => p.meetings.openMeetingFolder('m-1'),
    'open_meeting_folder',
    { meetingId: 'm-1' },
  ],
  [
    'meetings.getMeetingFolderPath',
    (p) => p.meetings.getMeetingFolderPath(),
    'get_meeting_folder_path',
    undefined,
  ],
  [
    'meetings.saveSummary',
    (p) => p.meetings.saveSummary('m-1', { markdown: '# summary' }),
    'api_save_meeting_summary',
    { meetingId: 'm-1', summary: { markdown: '# summary' } },
  ],
  [
    'meetings.deleteMeeting',
    (p) => p.meetings.deleteMeeting('m-1'),
    'api_delete_meeting',
    { meetingId: 'm-1' },
  ],
  [
    'meetings.saveMeetingTitle',
    (p) => p.meetings.saveMeetingTitle('m-1', 'New title'),
    'api_save_meeting_title',
    { meetingId: 'm-1', title: 'New title' },
  ],
  [
    'meetings.searchTranscripts',
    (p) => p.meetings.searchTranscripts('hello'),
    'api_search_transcripts',
    { query: 'hello' },
  ],
  [
    'meetings.getSummary',
    (p) => p.meetings.getSummary('m-1'),
    'api_get_summary',
    { meetingId: 'm-1' },
  ],
  // transcripts direct invokes (2)
  ['transcripts.getHistory', (p) => p.transcripts.getHistory(), 'get_transcript_history', undefined],
  ['transcripts.getStatus', (p) => p.transcripts.getStatus(), 'get_transcription_status', undefined],
  // recording helpers (3)
  [
    'recording.hasAudioCheckpoints',
    (p) => p.recording.hasAudioCheckpoints('/tmp/meeting'),
    'has_audio_checkpoints',
    { meetingFolder: '/tmp/meeting' },
  ],
  [
    'recording.recoverAudioFromCheckpoints',
    (p) => p.recording.recoverAudioFromCheckpoints('/tmp/meeting', 48000),
    'recover_audio_from_checkpoints',
    { meetingFolder: '/tmp/meeting', sampleRate: 48000 },
  ],
  [
    'recording.cleanupCheckpoints',
    (p) => p.recording.cleanupCheckpoints('/tmp/meeting'),
    'cleanup_checkpoints',
    { meetingFolder: '/tmp/meeting' },
  ],
  // retranscription (2)
  [
    'transcripts.startRetranscription',
    (p) =>
      p.transcripts.startRetranscription({
        meetingId: 'm-1',
        meetingFolderPath: '/tmp/meeting',
        language: 'en',
        model: 'base',
        provider: 'localWhisper',
      }),
    'start_retranscription_command',
    {
      meetingId: 'm-1',
      meetingFolderPath: '/tmp/meeting',
      language: 'en',
      model: 'base',
      provider: 'localWhisper',
    },
  ],
  [
    'transcripts.cancelRetranscription',
    (p) => p.transcripts.cancelRetranscription(),
    'cancel_retranscription_command',
    undefined,
  ],
  // audio import (4)
  [
    'audioImport.selectAudioFile',
    (p) => p.audioImport.selectAudioFile(),
    'select_and_validate_audio_command',
    undefined,
  ],
  [
    'audioImport.validateAudioFile',
    (p) => p.audioImport.validateAudioFile('/tmp/a.mp3'),
    'validate_audio_file_command',
    { path: '/tmp/a.mp3' },
  ],
  [
    'audioImport.startImport',
    (p) =>
      p.audioImport.startImport({
        sourcePath: '/tmp/a.mp3',
        title: 'T',
        language: null,
        model: null,
        provider: null,
      }),
    'start_import_audio_command',
    { sourcePath: '/tmp/a.mp3', title: 'T', language: null, model: null, provider: null },
  ],
  [
    'audioImport.cancelImport',
    (p) => p.audioImport.cancelImport(),
    'cancel_import_command',
    undefined,
  ],
  // whisper (13)
  ['models.whisper.init', (p) => p.models.whisper.init(), 'whisper_init', undefined],
  [
    'models.whisper.getAvailableModels',
    (p) => p.models.whisper.getAvailableModels(),
    'whisper_get_available_models',
    undefined,
  ],
  [
    'models.whisper.loadModel',
    (p) => p.models.whisper.loadModel('base'),
    'whisper_load_model',
    { modelName: 'base' },
  ],
  [
    'models.whisper.getCurrentModel',
    (p) => p.models.whisper.getCurrentModel(),
    'whisper_get_current_model',
    undefined,
  ],
  [
    'models.whisper.isModelLoaded',
    (p) => p.models.whisper.isModelLoaded(),
    'whisper_is_model_loaded',
    undefined,
  ],
  [
    'models.whisper.transcribeAudio',
    (p) => p.models.whisper.transcribeAudio([0.1, 0.2]),
    'whisper_transcribe_audio',
    { audioData: [0.1, 0.2] },
  ],
  [
    'models.whisper.getModelsDirectory',
    (p) => p.models.whisper.getModelsDirectory(),
    'whisper_get_models_directory',
    undefined,
  ],
  [
    'models.whisper.downloadModel',
    (p) => p.models.whisper.downloadModel('base'),
    'whisper_download_model',
    { modelName: 'base' },
  ],
  [
    'models.whisper.cancelDownload',
    (p) => p.models.whisper.cancelDownload('base'),
    'whisper_cancel_download',
    { modelName: 'base' },
  ],
  [
    'models.whisper.deleteCorruptedModel',
    (p) => p.models.whisper.deleteCorruptedModel('base'),
    'whisper_delete_corrupted_model',
    { modelName: 'base' },
  ],
  [
    'models.whisper.hasAvailableModels',
    (p) => p.models.whisper.hasAvailableModels(),
    'whisper_has_available_models',
    undefined,
  ],
  [
    'models.whisper.validateModelReady',
    (p) => p.models.whisper.validateModelReady(),
    'whisper_validate_model_ready',
    undefined,
  ],
  [
    'models.whisper.openModelsFolder',
    (p) => p.models.whisper.openModelsFolder(),
    'open_models_folder',
    undefined,
  ],
  // parakeet (13)
  ['models.parakeet.init', (p) => p.models.parakeet.init(), 'parakeet_init', undefined],
  [
    'models.parakeet.getAvailableModels',
    (p) => p.models.parakeet.getAvailableModels(),
    'parakeet_get_available_models',
    undefined,
  ],
  [
    'models.parakeet.loadModel',
    (p) => p.models.parakeet.loadModel('parakeet-tdt'),
    'parakeet_load_model',
    { modelName: 'parakeet-tdt' },
  ],
  [
    'models.parakeet.getCurrentModel',
    (p) => p.models.parakeet.getCurrentModel(),
    'parakeet_get_current_model',
    undefined,
  ],
  [
    'models.parakeet.isModelLoaded',
    (p) => p.models.parakeet.isModelLoaded(),
    'parakeet_is_model_loaded',
    undefined,
  ],
  [
    'models.parakeet.transcribeAudio',
    (p) => p.models.parakeet.transcribeAudio([1, 2, 3]),
    'parakeet_transcribe_audio',
    { audioData: [1, 2, 3] },
  ],
  [
    'models.parakeet.getModelsDirectory',
    (p) => p.models.parakeet.getModelsDirectory(),
    'parakeet_get_models_directory',
    undefined,
  ],
  [
    'models.parakeet.downloadModel',
    (p) => p.models.parakeet.downloadModel('parakeet-tdt'),
    'parakeet_download_model',
    { modelName: 'parakeet-tdt' },
  ],
  [
    'models.parakeet.cancelDownload',
    (p) => p.models.parakeet.cancelDownload('parakeet-tdt'),
    'parakeet_cancel_download',
    { modelName: 'parakeet-tdt' },
  ],
  [
    'models.parakeet.deleteCorruptedModel',
    (p) => p.models.parakeet.deleteCorruptedModel('parakeet-tdt'),
    'parakeet_delete_corrupted_model',
    { modelName: 'parakeet-tdt' },
  ],
  [
    'models.parakeet.hasAvailableModels',
    (p) => p.models.parakeet.hasAvailableModels(),
    'parakeet_has_available_models',
    undefined,
  ],
  [
    'models.parakeet.validateModelReady',
    (p) => p.models.parakeet.validateModelReady(),
    'parakeet_validate_model_ready',
    undefined,
  ],
  [
    'models.parakeet.openModelsFolder',
    (p) => p.models.parakeet.openModelsFolder(),
    'open_parakeet_models_folder',
    undefined,
  ],
  // builtinAi (8 distinct methods; 9 calls)
  [
    'models.builtinAi.listModels',
    (p) => p.models.builtinAi.listModels(),
    'builtin_ai_list_models',
    undefined,
  ],
  [
    'models.builtinAi.getModelInfo',
    (p) => p.models.builtinAi.getModelInfo('qwen'),
    'builtin_ai_get_model_info',
    { modelName: 'qwen' },
  ],
  [
    'models.builtinAi.isModelReady (default refresh)',
    (p) => p.models.builtinAi.isModelReady('qwen'),
    'builtin_ai_is_model_ready',
    { modelName: 'qwen', refresh: false },
  ],
  [
    'models.builtinAi.isModelReady (refresh)',
    (p) => p.models.builtinAi.isModelReady('qwen', true),
    'builtin_ai_is_model_ready',
    { modelName: 'qwen', refresh: true },
  ],
  [
    'models.builtinAi.getAvailableModel',
    (p) => p.models.builtinAi.getAvailableModel(),
    'builtin_ai_get_available_summary_model',
    undefined,
  ],
  [
    'models.builtinAi.downloadModel',
    (p) => p.models.builtinAi.downloadModel('qwen'),
    'builtin_ai_download_model',
    { modelName: 'qwen' },
  ],
  [
    'models.builtinAi.cancelDownload',
    (p) => p.models.builtinAi.cancelDownload('qwen'),
    'builtin_ai_cancel_download',
    { modelName: 'qwen' },
  ],
  [
    'models.builtinAi.deleteModel',
    (p) => p.models.builtinAi.deleteModel('qwen'),
    'builtin_ai_delete_model',
    { modelName: 'qwen' },
  ],
  [
    'models.builtinAi.getModelsDirectory',
    (p) => p.models.builtinAi.getModelsDirectory(),
    'builtin_ai_get_models_directory',
    undefined,
  ],
  // ollama invoke methods (5 calls)
  [
    'models.ollama.listModels (endpoint)',
    (p) => p.models.ollama.listModels('http://localhost:11434'),
    'get_ollama_models',
    { endpoint: 'http://localhost:11434' },
  ],
  [
    'models.ollama.listModels (null endpoint)',
    (p) => p.models.ollama.listModels(null),
    'get_ollama_models',
    { endpoint: null },
  ],
  [
    'models.ollama.pullModel',
    (p) => p.models.ollama.pullModel('qwen2.5', 'http://host:11434'),
    'pull_ollama_model',
    { modelName: 'qwen2.5', endpoint: 'http://host:11434' },
  ],
  [
    'models.ollama.pullModel (null endpoint)',
    (p) => p.models.ollama.pullModel('qwen2.5', null),
    'pull_ollama_model',
    { modelName: 'qwen2.5', endpoint: null },
  ],
  [
    'models.ollama.deleteModel',
    (p) => p.models.ollama.deleteModel('qwen2.5', 'http://host:11434'),
    'delete_ollama_model',
    { modelName: 'qwen2.5', endpoint: 'http://host:11434' },
  ],
  // summary provider lists (4)
  [
    'models.getOpenRouterModels',
    (p) => p.models.getOpenRouterModels(),
    'get_openrouter_models',
    undefined,
  ],
  [
    'models.getOpenAIModels',
    (p) => p.models.getOpenAIModels('sk-openai'),
    'get_openai_models',
    { apiKey: 'sk-openai' },
  ],
  [
    'models.getAnthropicModels',
    (p) => p.models.getAnthropicModels('sk-ant'),
    'get_anthropic_models',
    { apiKey: 'sk-ant' },
  ],
  [
    'models.getGroqModels',
    (p) => p.models.getGroqModels('gsk'),
    'get_groq_models',
    { apiKey: 'gsk' },
  ],
  // settings invokes (14 calls)
  [
    'settings.getTranscriptConfig',
    (p) => p.settings.getTranscriptConfig(),
    'api_get_transcript_config',
    undefined,
  ],
  [
    'settings.saveTranscriptConfig',
    (p) => p.settings.saveTranscriptConfig({ provider: 'localWhisper', model: 'base', apiKey: null }),
    'api_save_transcript_config',
    { provider: 'localWhisper', model: 'base', apiKey: null },
  ],
  ['settings.getModelConfig', (p) => p.settings.getModelConfig(), 'api_get_model_config', undefined],
  [
    'settings.saveModelConfig (explicit values)',
    (p) =>
      p.settings.saveModelConfig({
        provider: 'ollama',
        model: 'llama3.2:latest',
        whisperModel: 'large-v3',
        apiKey: null,
        ollamaEndpoint: 'http://localhost:11434',
      }),
    'api_save_model_config',
    {
      provider: 'ollama',
      model: 'llama3.2:latest',
      whisperModel: 'large-v3',
      apiKey: null,
      ollamaEndpoint: 'http://localhost:11434',
    },
  ],
  [
    'settings.saveModelConfig (undefined fields preserved)',
    (p) =>
      p.settings.saveModelConfig({
        provider: 'custom-openai',
        model: 'local-model',
        whisperModel: 'base',
      }),
    'api_save_model_config',
    {
      provider: 'custom-openai',
      model: 'local-model',
      whisperModel: 'base',
      apiKey: undefined,
      ollamaEndpoint: undefined,
    },
  ],
  [
    'settings.getApiKey',
    (p) => p.settings.getApiKey('openai'),
    'api_get_api_key',
    { provider: 'openai' },
  ],
  [
    'settings.getTranscriptApiKey',
    (p) => p.settings.getTranscriptApiKey('groq'),
    'api_get_transcript_api_key',
    { provider: 'groq' },
  ],
  [
    'settings.getRecordingPreferences',
    (p) => p.settings.getRecordingPreferences(),
    'get_recording_preferences',
    undefined,
  ],
  [
    'settings.setRecordingPreferences',
    (p) =>
      p.settings.setRecordingPreferences({
        device_selection_version: [1, 1],
        save_folder: '/tmp',
        auto_save: true,
        file_format: 'mp4',
        preferred_mic_device: null,
        preferred_system_device: null,
      }),
    'set_recording_preferences',
    {
      preferences: {
        device_selection_version: [1, 1],
        save_folder: '/tmp',
        auto_save: true,
        file_format: 'mp4',
        preferred_mic_device: null,
        preferred_system_device: null,
      },
    },
  ],
  [
    'settings.getCustomOpenAIConfig',
    (p) => p.settings.getCustomOpenAIConfig(),
    'api_get_custom_openai_config',
    undefined,
  ],
  [
    'settings.saveCustomOpenAIConfig',
    (p) =>
      p.settings.saveCustomOpenAIConfig({
        endpoint: 'http://localhost:1234/v1',
        apiKey: 'secret',
        model: 'local-model',
        maxTokens: 1024,
        temperature: 0.2,
        topP: 0.9,
      }),
    'api_save_custom_openai_config',
    {
      endpoint: 'http://localhost:1234/v1',
      apiKey: 'secret',
      model: 'local-model',
      maxTokens: 1024,
      temperature: 0.2,
      topP: 0.9,
    },
  ],
  [
    'settings.saveCustomOpenAIConfig (nulls)',
    (p) =>
      p.settings.saveCustomOpenAIConfig({
        endpoint: 'http://localhost:1234/v1',
        apiKey: null,
        model: 'local-model',
        maxTokens: null,
        temperature: null,
        topP: null,
      }),
    'api_save_custom_openai_config',
    {
      endpoint: 'http://localhost:1234/v1',
      apiKey: null,
      model: 'local-model',
      maxTokens: null,
      temperature: null,
      topP: null,
    },
  ],
  [
    'settings.testCustomOpenAIConnection',
    (p) => p.settings.testCustomOpenAIConnection('http://localhost:1234/v1', 'secret', 'local-model'),
    'api_test_custom_openai_connection',
    { endpoint: 'http://localhost:1234/v1', apiKey: 'secret', model: 'local-model' },
  ],
  [
    'settings.testCustomOpenAIConnection (null key)',
    (p) => p.settings.testCustomOpenAIConnection('http://localhost:1234/v1', null, 'local-model'),
    'api_test_custom_openai_connection',
    { endpoint: 'http://localhost:1234/v1', apiKey: null, model: 'local-model' },
  ],
  [
    'settings.getAutoGenerateSetting',
    (p) => p.settings.getAutoGenerateSetting(),
    'api_get_auto_generate_setting',
    undefined,
  ],
  [
    'settings.getAudioBackendInfo',
    (p) => p.settings.getAudioBackendInfo(),
    'get_audio_backend_info',
    undefined,
  ],
  [
    'settings.getCurrentAudioBackend',
    (p) => p.settings.getCurrentAudioBackend(),
    'get_current_audio_backend',
    undefined,
  ],
  [
    'settings.setAudioBackend',
    (p) => p.settings.setAudioBackend('coreaudio'),
    'set_audio_backend',
    { backend: 'coreaudio' },
  ],
  [
    'settings.setLanguagePreference',
    (p) => p.settings.setLanguagePreference('en'),
    'set_language_preference',
    { language: 'en' },
  ],
  [
    'settings.getNotificationSettings',
    (p) => p.settings.getNotificationSettings(),
    'get_notification_settings',
    undefined,
  ],
  [
    'settings.setNotificationSettings',
    (p) => p.settings.setNotificationSettings({ recording_notifications: true }),
    'set_notification_settings',
    { settings: { recording_notifications: true } },
  ],
  // system (11 calls)
  [
    'system.openExternalUrl',
    (p) => p.system.openExternalUrl('https://ollama.com/download'),
    'open_external_url',
    { url: 'https://ollama.com/download' },
  ],
  [
    'system.openFolder database',
    (p) => p.system.openFolder('database'),
    'open_database_folder',
    undefined,
  ],
  ['system.openFolder models', (p) => p.system.openFolder('models'), 'open_models_folder', undefined],
  [
    'system.openFolder recordings',
    (p) => p.system.openFolder('recordings'),
    'open_recordings_folder',
    undefined,
  ],
  [
    'system.openSystemSettings microphone',
    (p) => p.system.openSystemSettings('Privacy_Microphone'),
    'open_system_settings',
    { preferencePane: 'Privacy_Microphone' },
  ],
  [
    'system.openSystemSettings screen capture',
    (p) => p.system.openSystemSettings('Privacy_ScreenCapture'),
    'open_system_settings',
    { preferencePane: 'Privacy_ScreenCapture' },
  ],
  [
    'system.getDatabaseDirectory',
    (p) => p.system.getDatabaseDirectory(),
    'get_database_directory',
    undefined,
  ],
  [
    'system.getDefaultRecordingsFolderPath',
    (p) => p.system.getDefaultRecordingsFolderPath(),
    'get_default_recordings_folder_path',
    undefined,
  ],
  ['system.doodleSync', (p) => p.system.doodleSync(), 'doodle_sync', undefined],
  ['system.toggleConsole', (p) => p.system.toggleConsole(), 'toggle_console', undefined],
  ['system.showConsole', (p) => p.system.showConsole(), 'show_console', undefined],
  ['system.hideConsole', (p) => p.system.hideConsole(), 'hide_console', undefined],
  // audio (2)
  [
    'audio.readAudioFile',
    (p) => p.audio.readAudioFile('/tmp/a.wav'),
    'read_audio_file',
    { filePath: '/tmp/a.wav' },
  ],
  [
    'audio.getActiveAudioOutput',
    (p) => p.audio.getActiveAudioOutput(),
    'get_active_audio_output',
    undefined,
  ],
  ['audio.listDevices', (p) => p.audio.listDevices(), 'get_audio_devices', undefined],
  [
    'audio.startLevelMonitoring',
    (p) => p.audio.startLevelMonitoring(['mic-1', 'mic-2']),
    'start_audio_level_monitoring',
    { deviceNames: ['mic-1', 'mic-2'] },
  ],
  [
    'audio.stopLevelMonitoring',
    (p) => p.audio.stopLevelMonitoring(),
    'stop_audio_level_monitoring',
    undefined,
  ],
  // database (5)
  [
    'database.checkHomebrewDatabase',
    (p) => p.database.checkHomebrewDatabase('/tmp/meeting.db'),
    'check_homebrew_database',
    { path: '/tmp/meeting.db' },
  ],
  [
    'database.importAndInitializeDatabase',
    (p) => p.database.importAndInitializeDatabase('/tmp/meeting.db'),
    'import_and_initialize_database',
    { legacyDbPath: '/tmp/meeting.db' },
  ],
  [
    'database.selectLegacyDatabasePath',
    (p) => p.database.selectLegacyDatabasePath(),
    'select_legacy_database_path',
    undefined,
  ],
  [
    'database.detectLegacyDatabase',
    (p) => p.database.detectLegacyDatabase('/tmp/legacy'),
    'detect_legacy_database',
    { selectedPath: '/tmp/legacy' },
  ],
  [
    'database.initializeFreshDatabase',
    (p) => p.database.initializeFreshDatabase(),
    'initialize_fresh_database',
    undefined,
  ],
  [
    'meetings.getMetadata',
    (p) => p.meetings.getMetadata('m-1'),
    'api_get_meeting_metadata',
    { meetingId: 'm-1' },
  ],
  [
    'meetings.processTranscript',
    (p) => p.meetings.processTranscript({ text: 't', model: 'ollama', modelName: 'm', meetingId: 'm-1', chunkSize: 40000, overlap: 1000, customPrompt: '', templateId: 'std', summaryLanguage: null }),
    'api_process_transcript',
    { text: 't', model: 'ollama', modelName: 'm', meetingId: 'm-1', chunkSize: 40000, overlap: 1000, customPrompt: '', templateId: 'std', summaryLanguage: null },
  ],
  [
    'meetings.cancelSummary',
    (p) => p.meetings.cancelSummary('m-1', 'p-1'),
    'api_cancel_summary',
    { meetingId: 'm-1', processId: 'p-1' },
  ],
  [
    'meetings.getSummaryLanguage',
    (p) => p.meetings.getSummaryLanguage('m-1'),
    'api_get_meeting_summary_language',
    { meetingId: 'm-1' },
  ],
  [
    'meetings.saveSummaryLanguage',
    (p) => p.meetings.saveSummaryLanguage('m-1', 'fr'),
    'api_save_meeting_summary_language',
    { meetingId: 'm-1', summaryLanguage: 'fr' },
  ],
  [
    'meetings.getDetectedSummaryLanguage',
    (p) => p.meetings.getDetectedSummaryLanguage('m-1'),
    'api_get_meeting_detected_summary_language',
    { meetingId: 'm-1' },
  ],
  [
    'meetings.saveDetectedSummaryLanguage',
    (p) => p.meetings.saveDetectedSummaryLanguage('m-1', null),
    'api_save_meeting_detected_summary_language',
    { meetingId: 'm-1', detectedSummaryLanguage: null },
  ],
  [
    'meetings.detectSummaryLanguage',
    (p) => p.meetings.detectSummaryLanguage(['hello']),
    'api_detect_transcript_summary_language',
    { transcriptTexts: ['hello'] },
  ],
  [
    'models.parakeet.retryDownload',
    (p) => p.models.parakeet.retryDownload('p'),
    'parakeet_retry_download',
    { modelName: 'p' },
  ],
  [
    'models.builtinAi.getRecommendedModel',
    (p) => p.models.builtinAi.getRecommendedModel(),
    'builtin_ai_get_recommended_model',
    undefined,
  ],
  [
    'audio.requestMicrophonePermission',
    (p) => p.audio.requestMicrophonePermission(),
    'trigger_microphone_permission',
    undefined,
  ],
  [
    'audio.requestSystemAudioPermission',
    (p) => p.audio.requestSystemAudioPermission(),
    'trigger_system_audio_permission_command',
    undefined,
  ],
  [
    'database.isFirstLaunch',
    (p) => p.database.isFirstLaunch(),
    'check_first_launch',
    undefined,
  ],
  [
    'database.findDefaultLegacyDatabase',
    (p) => p.database.findDefaultLegacyDatabase(),
    'check_default_legacy_database',
    undefined,
  ],
  [
    'onboarding.getStatus',
    (p) => p.onboarding.getStatus(),
    'get_onboarding_status',
    undefined,
  ],
  [
    'onboarding.saveStatus',
    (p) => p.onboarding.saveStatus({ version: '1.0', completed: false, current_step: 2, model_status: { parakeet: 'x', summary: 'y' }, last_updated: 'now' }),
    'save_onboarding_status_cmd',
    { status: { version: '1.0', completed: false, current_step: 2, model_status: { parakeet: 'x', summary: 'y' }, last_updated: 'now' } },
  ],
  [
    'onboarding.complete',
    (p) => p.onboarding.complete('qwen'),
    'complete_onboarding',
    { model: 'qwen' },
  ],
  [
    'analytics.init',
    (p) => p.analytics.init(),
    'init_analytics',
    undefined,
  ],
  [
    'analytics.disable',
    (p) => p.analytics.disable(),
    'disable_analytics',
    undefined,
  ],
  [
    'analytics.isEnabled',
    (p) => p.analytics.isEnabled(),
    'is_analytics_enabled',
    undefined,
  ],
  [
    'analytics.trackEvent',
    (p) => p.analytics.trackEvent('e', { a: '1' }),
    'track_event',
    { eventName: 'e', properties: { a: '1' } },
  ],
  [
    'analytics.identify',
    (p) => p.analytics.identify('u', { a: '1' }),
    'identify_user',
    { userId: 'u', properties: { a: '1' } },
  ],
  [
    'analytics.startSession',
    (p) => p.analytics.startSession('u'),
    'start_analytics_session',
    { userId: 'u' },
  ],
  [
    'analytics.endSession',
    (p) => p.analytics.endSession(),
    'end_analytics_session',
    undefined,
  ],
  [
    'analytics.isSessionActive',
    (p) => p.analytics.isSessionActive(),
    'is_analytics_session_active',
    undefined,
  ],
  [
    'analytics.trackDailyActiveUser',
    (p) => p.analytics.trackDailyActiveUser(),
    'track_daily_active_user',
    undefined,
  ],
  [
    'analytics.trackUserFirstLaunch',
    (p) => p.analytics.trackUserFirstLaunch(),
    'track_user_first_launch',
    undefined,
  ],
  [
    'analytics.trackMeetingStarted',
    (p) => p.analytics.trackMeetingStarted('m-1'),
    'track_meeting_started',
    { meetingId: 'm-1' },
  ],
  [
    'analytics.trackRecordingStarted',
    (p) => p.analytics.trackRecordingStarted('m-1'),
    'track_recording_started',
    { meetingId: 'm-1' },
  ],
  [
    'analytics.trackRecordingStopped',
    (p) => p.analytics.trackRecordingStopped('m-1', 5),
    'track_recording_stopped',
    { meetingId: 'm-1', durationSeconds: 5 },
  ],
  [
    'analytics.trackMeetingDeleted',
    (p) => p.analytics.trackMeetingDeleted('m-1'),
    'track_meeting_deleted',
    { meetingId: 'm-1' },
  ],
  [
    'analytics.trackSettingsChanged',
    (p) => p.analytics.trackSettingsChanged('s', 'v'),
    'track_settings_changed',
    { settingType: 's', newValue: 'v' },
  ],
  [
    'analytics.trackFeatureUsed',
    (p) => p.analytics.trackFeatureUsed('f'),
    'track_feature_used',
    { featureName: 'f' },
  ],
  [
    'analytics.trackSummaryGenerationCompleted',
    (p) => p.analytics.trackSummaryGenerationCompleted({ modelProvider: 'ollama', modelName: 'm', success: true, durationSeconds: 3, errorMessage: undefined }),
    'track_summary_generation_completed',
    { modelProvider: 'ollama', modelName: 'm', success: true, durationSeconds: 3, errorMessage: undefined },
  ],
  [
    'analytics.trackSummaryRegenerated',
    (p) => p.analytics.trackSummaryRegenerated('ollama', 'm'),
    'track_summary_regenerated',
    { modelProvider: 'ollama', modelName: 'm' },
  ],
  [
    'analytics.trackModelChanged',
    (p) => p.analytics.trackModelChanged({ oldProvider: 'a', oldModel: 'b', newProvider: 'c', newModel: 'd' }),
    'track_model_changed',
    { oldProvider: 'a', oldModel: 'b', newProvider: 'c', newModel: 'd' },
  ],
  [
    'analytics.trackCustomPromptUsed',
    (p) => p.analytics.trackCustomPromptUsed(12),
    'track_custom_prompt_used',
    { promptLength: 12 },
  ],
  [
    'analytics.trackConsentEnabled',
    (p) => p.analytics.trackConsentEnabled(),
    'track_analytics_enabled',
    undefined,
  ],
  [
    'analytics.trackConsentDisabled',
    (p) => p.analytics.trackConsentDisabled(),
    'track_analytics_disabled',
    undefined,
  ],
  [
    'analytics.trackTransparencyViewed',
    (p) => p.analytics.trackTransparencyViewed(),
    'track_analytics_transparency_viewed',
    undefined,
  ],
];

test('Tauri adapter: every invoke port forwards the exact command, args, and result', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync({ __TAURI_INTERNALS__: {} }, async () => {
    const platform = await index.getPlatform();

    for (const [label, call, expectedCommand, expectedArgs] of tauriInvokeCases) {
      harness.state.invokeCalls.length = 0;
      harness.state.invokeResult = { tag: label };
      const result = await call(platform);
      assert.strictEqual(result, harness.state.invokeResult, `${label} returns invoke result unchanged`);
      assert.equal(harness.state.invokeCalls.length, 1, `${label} makes exactly one invoke call`);
      assert.equal(harness.state.invokeCalls[0].command, expectedCommand, `${label} command`);
      assert.deepStrictEqual(harness.state.invokeCalls[0].args, expectedArgs, `${label} args`);
    }
  });
});

test('Tauri adapter: all listener ports subscribe to the right event and unwrap event.payload', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync({ __TAURI_INTERNALS__: {} }, async () => {
    const platform = await index.getPlatform();

    const listenerCases = [
      [
        'recording.onError',
        (p, cb) => p.recording.onError(cb),
        'recording-error',
        'Microphone unavailable',
        false,
      ],
      [
        'transcripts.onTranscriptUpdate',
        (p, cb) => p.transcripts.onTranscriptUpdate(cb),
        'transcript-update',
        { id: 't-1', text: 'hello' },
        false,
      ],
      [
        'transcripts.onTranscriptionError',
        (p, cb) => p.transcripts.onTranscriptionError(cb),
        'transcription-error',
        { error: 'e', userMessage: 'u', actionable: true, phase: 'active' },
        false,
      ],
      [
        'transcripts.onSpeechDetected',
        (p, cb) => p.transcripts.onSpeechDetected(cb),
        'speech-detected',
        { ignored: true },
        true,
      ],
      [
        'transcripts.onTranscriptChunkLoss',
        (p, cb) => p.transcripts.onTranscriptChunkLoss(cb),
        'transcript-chunk-loss-detected',
        { chunks_queued: 5, chunks_completed: 4, chunks_lost: 1, message: 'lost' },
        false,
      ],
      [
        'audio.onAudioLevels',
        (p, cb) => p.audio.onAudioLevels(cb),
        'audio-levels',
        {
          timestamp: 123,
          levels: [
            { device_name: 'mic', device_type: 'input', rms_level: 0.1, peak_level: 0.2, is_active: true },
          ],
        },
        false,
      ],
      [
        'transcripts.onRetranscriptionProgress',
        (p, cb) => p.transcripts.onRetranscriptionProgress(cb),
        'retranscription-progress',
        { meeting_id: 'm-1', stage: 'transcribing', progress_percentage: 40, message: '...' },
        false,
      ],
      [
        'transcripts.onRetranscriptionComplete',
        (p, cb) => p.transcripts.onRetranscriptionComplete(cb),
        'retranscription-complete',
        { meeting_id: 'm-1', segments_count: 3, duration_seconds: 12.5, language: 'en' },
        false,
      ],
      [
        'transcripts.onRetranscriptionError',
        (p, cb) => p.transcripts.onRetranscriptionError(cb),
        'retranscription-error',
        { meeting_id: 'm-1', error: 'boom' },
        false,
      ],
      [
        'audioImport.onImportProgress',
        (p, cb) => p.audioImport.onImportProgress(cb),
        'import-progress',
        { stage: 'decoding', progress_percentage: 10, message: '...' },
        false,
      ],
      [
        'audioImport.onImportComplete',
        (p, cb) => p.audioImport.onImportComplete(cb),
        'import-complete',
        { meeting_id: 'm-1', title: 'T', segments_count: 2, duration_seconds: 5 },
        false,
      ],
      [
        'audioImport.onImportError',
        (p, cb) => p.audioImport.onImportError(cb),
        'import-error',
        { error: 'boom' },
        false,
      ],
      [
        'models.onWhisperDownloadProgress',
        (p, cb) => p.models.onWhisperDownloadProgress(cb),
        'model-download-progress',
        { modelName: 'base', progress: 42 },
        false,
      ],
      [
        'models.onWhisperDownloadComplete',
        (p, cb) => p.models.onWhisperDownloadComplete(cb),
        'model-download-complete',
        { modelName: 'base' },
        false,
      ],
      [
        'models.onWhisperDownloadError',
        (p, cb) => p.models.onWhisperDownloadError(cb),
        'model-download-error',
        { modelName: 'base', error: 'boom' },
        false,
      ],
      [
        'models.onParakeetDownloadProgress',
        (p, cb) => p.models.onParakeetDownloadProgress(cb),
        'parakeet-model-download-progress',
        { modelName: 'parakeet', progress: 10, status: 'downloading' },
        false,
      ],
      [
        'models.onParakeetDownloadComplete',
        (p, cb) => p.models.onParakeetDownloadComplete(cb),
        'parakeet-model-download-complete',
        { modelName: 'parakeet' },
        false,
      ],
      [
        'models.onParakeetDownloadError',
        (p, cb) => p.models.onParakeetDownloadError(cb),
        'parakeet-model-download-error',
        { modelName: 'parakeet', error: 'boom' },
        false,
      ],
      [
        'models.onBuiltInAiDownloadProgress',
        (p, cb) => p.models.onBuiltInAiDownloadProgress(cb),
        'builtin-ai-download-progress',
        { model: 'qwen', progress: 33, status: 'downloading' },
        false,
      ],
      [
        'models.ollama.onDownloadProgress',
        (p, cb) => p.models.ollama.onDownloadProgress(cb),
        'ollama-model-download-progress',
        { modelName: 'qwen', progress: 7 },
        false,
      ],
      [
        'models.ollama.onDownloadComplete',
        (p, cb) => p.models.ollama.onDownloadComplete(cb),
        'ollama-model-download-complete',
        { modelName: 'qwen' },
        false,
      ],
      [
        'models.ollama.onDownloadError',
        (p, cb) => p.models.ollama.onDownloadError(cb),
        'ollama-model-download-error',
        { modelName: 'qwen', error: 'boom' },
        false,
      ],
      [
        'settings.onModelConfigUpdated',
        (p, cb) => p.settings.onModelConfigUpdated(cb),
        'model-config-updated',
        { provider: 'ollama', model: 'llama3', whisperModel: 'base' },
        false,
      ],
    ];

    for (const [label, register, eventName, payload, zeroArg] of listenerCases) {
      const before = harness.state.listenCalls.length;
      const callbackCalls = [];
      const callback = (...args) => callbackCalls.push(args);

      const unlisten = await register(platform, callback);
      assert.equal(typeof unlisten, 'function', `${label} returns an unlisten function`);
      assert.equal(
        harness.state.listenCalls.length,
        before + 1,
        `${label} registers exactly one Tauri listener`
      );

      const subscription = harness.state.listenCalls[harness.state.listenCalls.length - 1];
      assert.equal(subscription.event, eventName, `${label} listens to ${eventName}`);
      assert.equal(subscription.active, true, `${label} listener is active`);

      // Deliver a full Tauri Event<T>; the adapter must unwrap payload exactly once.
      const { deliveredEvent } = harness.deliver(eventName, payload, before + 1);
      assert.equal(callbackCalls.length, 1, `${label} callback runs once per event`);
      if (zeroArg) {
        assert.equal(callbackCalls[0].length, 0, `${label} callback receives no arguments`);
      } else {
        assert.equal(callbackCalls[0].length, 1, `${label} callback receives payload only`);
        assert.strictEqual(
          callbackCalls[0][0],
          payload,
          `${label} callback receives the exact payload reference, not the Event wrapper`
        );
        assert.notStrictEqual(callbackCalls[0][0], deliveredEvent);
      }

      const beforeUnlisten = harness.state.unlistenCalls;
      unlisten();
      assert.equal(subscription.active, false, `${label} unlisten deactivates the Tauri listener`);
      assert.equal(harness.state.unlistenCalls, beforeUnlisten + 1, `${label} unlisten called once`);

      const afterUnlisten = harness.deliver(eventName, { late: true }, 999);
      assert.equal(afterUnlisten.count, 0, `${label} no listener remains after unlisten`);
      assert.equal(callbackCalls.length, 1, `${label} callback not invoked after unlisten`);
    }
  });
});

test('Tauri adapter: native file drag & drop events reach the system port', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync({ __TAURI_INTERNALS__: {} }, async () => {
    const { system } = await index.getPlatform();
    const calls = [];
    const unlisteners = [
      await system.onFileDragEnter((...args) => calls.push(['enter', ...args])),
      await system.onFileDragLeave((...args) => calls.push(['leave', ...args])),
      await system.onFileDrop((...args) => calls.push(['drop', ...args])),
    ];

    harness.deliver('tauri://drag-enter', { paths: ['/a.mp3'] }, 1);
    harness.deliver('tauri://drag-leave', null, 2);
    harness.deliver('tauri://drag-drop', { paths: ['/a.mp3', '/b.wav'] }, 3);
    assert.deepStrictEqual(calls, [['enter'], ['leave'], ['drop', ['/a.mp3', '/b.wav']]]);

    unlisteners.forEach((unlisten) => unlisten());
    assert.equal(harness.deliver('tauri://drag-drop', { paths: [] }, 4).count, 0);
  });
});

test('Tauri adapter: emitModelConfigUpdated emits model-config-updated with the exact config payload', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync({ __TAURI_INTERNALS__: {} }, async () => {
    const platform = await index.getPlatform();
    const config = {
      provider: 'custom-openai',
      model: 'local-model',
      whisperModel: 'large-v3',
      apiKey: null,
      ollamaEndpoint: null,
    };
    await platform.settings.emitModelConfigUpdated(config);
    assert.equal(harness.state.emitCalls.length, 1);
    assert.equal(harness.state.emitCalls[0].event, 'model-config-updated');
    assert.strictEqual(harness.state.emitCalls[0].payload, config);
  });
});

test('Tauri adapter: errors propagate unchanged and unimplemented recording rejects without invoking', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync({ __TAURI_INTERNALS__: {} }, async () => {
    const platform = await index.getPlatform();

    const invokeBoom = new Error('tauri invoke failed');
    harness.state.invokeError = invokeBoom;
    await assert.rejects(
      () => platform.meetings.get('m-1'),
      (error) => error === invokeBoom
    );
    harness.state.invokeError = null;

    const listenBoom = new Error('tauri listen failed');
    harness.state.listenError = listenBoom;
    await assert.rejects(
      () => platform.transcripts.onTranscriptUpdate(() => {}),
      (error) => error === listenBoom
    );
    harness.state.listenError = null;

    const emitBoom = new Error('tauri emit failed');
    const config = { provider: 'ollama', model: 'llama3', whisperModel: 'base' };
    harness.state.emitError = emitBoom;
    await assert.rejects(
      () => platform.settings.emitModelConfigUpdated(config),
      (error) => error === emitBoom
    );
    harness.state.emitError = null;

    harness.state.invokeCalls.length = 0;
    const recordingCases = [
      ['start', () => platform.recording.start()],
      ['start', () => platform.recording.start({ micDeviceName: 'mic', meetingName: 'M' })],
      ['pause', () => platform.recording.pause()],
      ['resume', () => platform.recording.resume()],
      ['stop', () => platform.recording.stop('/tmp/out.wav')],
      ['getState', () => platform.recording.getState()],
      ['getServerStatus', () => platform.system.getServerStatus(), 'system'],
    ];
    for (const [method, call, port = 'recording'] of recordingCases) {
      await assert.rejects(call, (error) => {
        assert.equal(error?.name, 'PlatformNotImplementedError');
        assert.equal(error?.port, port);
        assert.equal(error?.method, method);
        return true;
      });
    }
    assert.equal(harness.state.invokeCalls.length, 0, 'recording stubs must not call Tauri');
  });
});

// ---------------------------------------------------------------------------
// Storage port + system information
// ---------------------------------------------------------------------------

test('Storage (Tauri): forwards load options and exposes the plugin-store handle', async () => {
  const harness = createHarness();
  const { createTauriPlatform } = harness.loadTauriModule();
  const platform = createTauriPlatform();

  const handle = await platform.storage.load('preferences.json', {
    autoSave: false,
    defaults: { theme: 'dark' },
  });
  assert.equal(harness.state.storeLoads.length, 1);
  assert.equal(harness.state.storeLoads[0].name, 'preferences.json');
  assert.deepEqual(harness.state.storeLoads[0].options, {
    defaults: { theme: 'dark' },
    autoSave: false,
  });
  assert.equal(handle.persistent, true);
  assert.equal(await handle.get('missing'), undefined);
  await handle.set('count', 2);
  assert.equal(await handle.get('count'), 2);
  assert.equal(await handle.has('count'), true);
  assert.equal(await handle.has('missing'), false);
  await handle.save();
  assert.equal(harness.state.storeSaves, 1);

  await platform.storage.load('other.json');
  assert.equal(harness.state.storeLoads[1].options, undefined);
});

test('Storage (Tauri): load and save errors propagate unchanged', async () => {
  const harness = createHarness();
  const { createTauriPlatform } = harness.loadTauriModule();
  const platform = createTauriPlatform();

  const loadBoom = new Error('store load failed');
  harness.state.storeLoadError = loadBoom;
  await assert.rejects(() => platform.storage.load('x.json'), (error) => error === loadBoom);
  harness.state.storeLoadError = null;

  const handle = await platform.storage.load('x.json');
  const saveBoom = new Error('save failed');
  harness.state.storeSaveError = saveBoom;
  await assert.rejects(() => handle.save(), (error) => error === saveBoom);
});

test('System (web): user-agent OS detection and app version fallback', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const platform = index.createWebPlatform();
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const cases = [
    ['Mozilla/5.0 (Macintosh)', 'macos'],
    ['Mozilla/5.0 (Windows NT 10.0)', 'windows'],
    ['Mozilla/5.0 (X11; Linux x86_64)', 'linux'],
    ['Mozilla/5.0 (Linux; Android 14)', 'linux'],
    ['SomethingElse', 'unknown'],
  ];
  try {
    for (const [userAgent, expected] of cases) {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { userAgent },
      });
      assert.equal(await platform.system.getOsPlatform(), expected, userAgent);
    }
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    } else {
      Reflect.deleteProperty(globalThis, 'navigator');
    }
  }

  assert.equal(await platform.system.getAppVersion(), '0.5.1');
});

test('Storage (web): defaults, has, explicit save, persistence and per-store cache', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const platform = index.createWebPlatform();
  const local = createFakeLocalStorage();

  await withWindowAsync({ localStorage: local }, async () => {
    const handle = await platform.storage.load('preferences.json', {
      autoSave: false,
      defaults: { theme: 'dark' },
    });
    assert.equal(handle.persistent, true);
    assert.equal(await handle.get('theme'), 'dark');
    assert.equal(await handle.has('theme'), true);
    assert.equal(await handle.get('missing'), undefined);

    await handle.set('count', 2);
    assert.equal(local.map.has('meetily.store.preferences.json'), false);
    await handle.save();
    const persisted = JSON.parse(local.map.get('meetily.store.preferences.json'));
    assert.equal(persisted.count, 2);
    assert.equal(persisted.theme, 'dark');
    assert.strictEqual(await platform.storage.load('preferences.json'), handle);
  });
});

test('Storage (web): autoSave persists on set and a new platform instance reads it back', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const local = createFakeLocalStorage();

  await withWindowAsync({ localStorage: local }, async () => {
    const first = index.createWebPlatform();
    const handle = await first.storage.load('analytics.json');
    await handle.set('enabled', true);
    assert.equal(
      JSON.parse(local.map.get('meetily.store.analytics.json')).enabled,
      true
    );

    const second = index.createWebPlatform();
    const reloaded = await second.storage.load('analytics.json');
    assert.equal(await reloaded.get('enabled'), true);
  });
});

test('Storage (web): corrupt JSON starts empty; unavailable localStorage falls back to memory', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const local = createFakeLocalStorage();
  local.map.set('meetily.store.preferences.json', '{not json');

  await withWindowAsync({ localStorage: local }, async () => {
    const platform = index.createWebPlatform();
    const handle = await platform.storage.load('preferences.json');
    assert.equal(handle.persistent, true);
    assert.equal(await handle.get('anything'), undefined);
  });

  await withWindowAsync({}, async () => {
    const platform = index.createWebPlatform();
    const handle = await platform.storage.load('preferences.json');
    assert.equal(handle.persistent, false);
    await handle.set('a', 1);
    assert.equal(await handle.get('a'), 1);
    await handle.save();
  });
});

test('Storage (web): write errors propagate and keep the in-memory value', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const local = {
    getItem: () => null,
    setItem: (key) => {
      if (key === '__handmeet_probe__') return;
      throw new Error('quota exceeded');
    },
    removeItem: () => {},
  };

  await withWindowAsync({ localStorage: local }, async () => {
    const platform = index.createWebPlatform();
    const handle = await platform.storage.load('prefs.json');
    await assert.rejects(() => handle.set('a', 1), /quota exceeded/);
    assert.equal(await handle.get('a'), 1);
  });
});

test('System (Tauri): getOsPlatform maps plugin-os values and getAppVersion uses api/app', async () => {
  const harness = createHarness();
  const { createTauriPlatform } = harness.loadTauriModule();
  const platform = createTauriPlatform();

  const expectations = [
    ['macos', 'macos'],
    ['ios', 'macos'],
    ['windows', 'windows'],
    ['linux', 'linux'],
    ['android', 'linux'],
    ['freebsd', 'unknown'],
  ];
  for (const [input, expected] of expectations) {
    harness.state.osPlatform = input;
    assert.equal(await platform.system.getOsPlatform(), expected);
  }

  harness.state.appVersion = '1.2.3';
  assert.equal(await platform.system.getAppVersion(), '1.2.3');
});

test('convertFileSrc: delegates to Tauri internals, identity on web and SSR', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();

  await withWindowAsync(
    { __TAURI_INTERNALS__: { convertFileSrc: (p) => `asset://localhost${p}` } },
    async () => {
      assert.equal(index.convertFileSrc('/tmp/a.png'), 'asset://localhost/tmp/a.png');
      await withWindowAsync({}, async () => {
        assert.equal(index.convertFileSrc('/tmp/a.png'), '/tmp/a.png');
      });
      await withWindowAsync(undefined, async () => {
        assert.equal(index.convertFileSrc('/tmp/a.png'), '/tmp/a.png');
      });
    }
  );
});

test('Import (web): picker validates the file, returns an opaque path, and only imports picked files', async () => {
  const harness = createHarness();
  const index = harness.loadPlatform();
  const platform = index.createWebPlatform();

  const listeners = {};
  const input = {
    type: '',
    accept: '',
    style: {},
    files: null,
    addEventListener(name, listener) {
      (listeners[name] ||= []).push(listener);
    },
    remove() {
      this.removed = true;
    },
    click() {
      this.clicked = true;
    },
  };
  const fakeDocument = {
    createElement: () => input,
    body: {
      appendChild: (element) => {
        element.appended = true;
      },
    },
  };
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: fakeDocument });
  try {
    const selecting = platform.audioImport.selectAudioFile();
    assert.equal(input.clicked, true);
    input.files = [{ name: 'meeting.mp3', size: 1234, type: 'audio/mpeg' }];
    for (const listener of listeners.change || []) listener();
    const info = await selecting;

    assert.equal(info.filename, 'meeting.mp3');
    assert.equal(info.size_bytes, 1234);
    assert.equal(info.format, 'MP3');
    assert.equal(info.duration_seconds, 0);
    assert.match(info.path, /^web-file:/);
    assert.equal(input.appended, true);
    assert.equal(input.removed, true);
    assert.match(input.accept, /\.mp3/);

    assert.deepEqual(await platform.audioImport.validateAudioFile(info.path), info);
    await assert.rejects(
      () => platform.audioImport.validateAudioFile('/tmp/other.mp3'),
      /Only files selected in this browser/
    );
    await assert.rejects(
      () =>
        platform.audioImport.startImport({
          sourcePath: '/tmp/other.mp3',
          title: 'T',
          language: null,
          model: null,
          provider: null,
        }),
      /Choose the audio file again/
    );

    // Cancel resolves to null.
    const cancelling = platform.audioImport.selectAudioFile();
    for (const listener of listeners.cancel || []) listener();
    assert.equal(await cancelling, null);
    // The previous token stays valid because no new file was stored.
    assert.deepEqual(await platform.audioImport.validateAudioFile(info.path), info);

    // Unsupported extension is rejected before a token is stored.
    const unsupported = platform.audioImport.selectAudioFile();
    input.files = [{ name: 'notes.txt', size: 1, type: 'text/plain' }];
    for (const listener of (listeners.change || []).slice(-1)) listener();
    await assert.rejects(() => unsupported, /Unsupported audio format/);

    // Oversized files are rejected with the same 20GB cap as desktop.
    const tooLarge = platform.audioImport.selectAudioFile();
    input.files = [{ name: 'huge.mp3', size: 20 * 1024 * 1024 * 1024 + 1 }];
    for (const listener of (listeners.change || []).slice(-1)) listener();
    await assert.rejects(() => tooLarge, /File too large/);
  } finally {
    if (originalDocument) {
      Object.defineProperty(globalThis, 'document', originalDocument);
    } else {
      Reflect.deleteProperty(globalThis, 'document');
    }
  }
});

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

let passed = 0;
const failures = [];

for (const { name, fn } of tests) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL ${name}`);
    console.error(error);
  }
}

console.log(`\n${passed}/${tests.length} tests passed`);
if (failures.length > 0) {
  console.error(`${failures.length} test(s) failed`);
  process.exitCode = 1;
}
