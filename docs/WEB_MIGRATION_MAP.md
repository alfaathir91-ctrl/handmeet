# HandMeet Web — Peta Migrasi Fase 2A (QC 1)

**Status:** rencana QC 1 yang disusun sebelum implementasi Fase 2A. Setelah implementasi, angka per grup dan total direkonsiliasi dengan diff aktual (29 file, 125 call site); daftar sisa Fase 2B di §6 juga dicocokkan dengan scan `@tauri-apps` aktual. Ringkasan hasil implementasi ada di `docs/WEB_PLATFORM_ADAPTER.md`.
**Batasan:** hanya frontend; tidak menyentuh `frontend/src-tauri/**`, `backend/**`, `llama-helper/**`, `LICENSE.md`, `package.json`, `pnpm-lock.yaml`. Tidak memulai Fase 2B, browser recording, API backend baru, atau perubahan skema DB.

---

## 1. Baseline dan Ukuran Cakupan

Inventaris 69 file call-site Tauri di `frontend/src` (di luar `src/platform/*`):

| Metrik | Total repo | Scope 2A | Persentase |
|---|---:|---:|---:|
| File | 69 | 29 | 42,0% |
| Call site | 311 | 125 | 40,2% |
| `invoke` | 241 | 96 | 39,8% |
| `listen` | 66 | 26 | 39,4% |
| `emit` | 4 | 3 | 75,0% |
| Import `@tauri-apps/*` (static + dynamic) | 97 | 36 | 37,1% |
| LOC file scope | 20.008 | 7.776 | 38,9% |

Sisa untuk Fase 2B: 40 file, 186 call site.

Tema scope: **lapisan service + wrapper perintah tipis + UI konfigurasi/manajemen model**. Semua file yang terpilih tidak dieksekusi langsung oleh test Bun yang masih ada (lihat §5).

---

## 2. Daftar File per Grup dan Urutan Eksekusi

Urutan: fondasi adapter (H-1 + boundary + port) → G1 → G2 → G3 → G4 → G5. Setelah tiap grup: `pnpm build`, test Node yang tersedia, QC 2/3 ringkas; QC 4/5 penuh di akhir.

### G1 — Service layer (3 file, 17 call)

| File | invoke | listen | emit |
|---|---:|---:|---:|
| `src/services/storageService.ts` | 3 | 0 | 0 |
| `src/services/transcriptService.ts` | 2 | 6 | 0 |
| `src/services/configService.ts` | 6 | 0 | 0 |

### G2 — Library wrapper tipis (3 file, 34 call)

| File | invoke | listen | emit |
|---|---:|---:|---:|
| `src/lib/whisper.ts` | 13 | 0 | 0 |
| `src/lib/parakeet.ts` | 13 | 0 | 0 |
| `src/lib/builtin-ai.ts` | 8 | 0 | 0 |

### G3 — Hook/komponen call-site sederhana (13 file, 20 call)

| File | invoke | listen | emit |
|---|---:|---:|---:|
| `src/hooks/meeting-details/useTemplates.ts` | 1 | 0 | 0 |
| `src/hooks/meeting-details/useMeetingOperations.ts` | 1 | 0 | 0 |
| `src/hooks/meeting-details/useCopyOperations.ts` | 2 | 0 | 0 |
| `src/hooks/useAudioPlayer.ts` | 1 | 0 | 0 |
| `src/hooks/useTranscriptionModels.ts` | 2 | 0 | 0 |
| `src/app/feedback/page.tsx` | 1 | 0 | 0 |
| `src/components/ConsoleToggle.tsx` | 3 | 0 | 0 |
| `src/components/PreferenceSettings.tsx` | 3 | 0 | 0 |
| `src/components/PermissionWarning.tsx` | 2 | 0 | 0 |
| `src/components/BluetoothPlaybackWarning.tsx` | 1 | 0 | 0 |
| `src/components/TranscriptSettings.tsx` | 1 | 0 | 0 |
| `src/components/TranscriptView.tsx` | 0 | 1 | 0 |
| `src/app/settings/page.tsx` | 1 | 0 | 0 |

### G4 — Konsumen event unduhan model (6 file, 23 call)

| File | invoke | listen | emit |
|---|---:|---:|---:|
| `src/components/WhisperModelManager.tsx` | 1 | 3 | 0 |
| `src/components/ParakeetModelManager.tsx` | 1 | 3 | 0 |
| `src/components/BuiltInModelManager.tsx` | 4 | 1 | 0 |
| `src/contexts/OllamaDownloadContext.tsx` | 0 | 3 | 0 |
| `src/components/shared/DownloadProgressToast.tsx` | 0 | 4 | 0 |
| `src/hooks/useModalState.ts` | 0 | 3 | 0 |

### G5 — UI konfigurasi model (4 file, 31 call)

| File | invoke | listen | emit |
|---|---:|---:|---:|
| `src/components/SummaryModelSettings.tsx` | 4 | 1 | 1 |
| `src/hooks/meeting-details/useModelConfiguration.ts` | 4 | 1 | 1 |
| `src/app/meeting-details/page-content.tsx` | 1 | 0 | 1 |
| `src/components/ModelSettingsModal.tsx` | 17 | 0 | 0 |

**Total: 29 file, 96 invoke, 26 listen, 3 emit = 125 call site.**

---

## 3. Kontrak Port Baru (hanya untuk konsumen nyata)

`Platform` menjadi:

```ts
interface Platform {
  kind: 'tauri' | 'web';
  recording: RecordingPort;   // skeleton Fase 1, belum dipakai
  meetings: MeetingsPort;
  transcripts: TranscriptsPort;
  models: ModelsPort;
  settings: SettingsPort;     // get/set string Fase 1 diganti kontrak nyata
  system: SystemPort;
  audio: AudioPort;
}
```

DTO bersama ditempatkan di `src/types/platform.ts` (leaf module) agar `platform/types.ts` tidak mengimpor UI/lib dan tidak ada siklus runtime. `whisper.ts`, `parakeet.ts`, `builtin-ai.ts`, `configService.ts`, `ModelSettingsModal.tsx`, dan `TranscriptSettings.tsx` tetap mengekspor nama tipe lama (re-export/alias) agar impor yang ada tidak berubah.

### 3.1 `MeetingsPort`

| Method | Command / arg | Return |
|---|---|---|
| `list()` | `api_get_meetings` | `Meeting[]` |
| `get(meetingId)` | `api_get_meeting { meetingId }` | `Meeting` |
| `saveTranscript({ meetingTitle, transcripts, folderPath })` | `api_save_transcript { meetingTitle, transcripts, folderPath }` | `{ meeting_id: string }` |
| `getTranscriptsPage(meetingId, limit, offset)` | `api_get_meeting_transcripts { meetingId, limit, offset }` | `PaginatedTranscriptsResponse` |
| `listTemplates()` | `api_list_templates` | `MeetingTemplate[]` |
| `openMeetingFolder(meetingId)` | `open_meeting_folder { meetingId }` | `void` |

### 3.2 `TranscriptsPort`

| Method | Command / event | Payload callback |
|---|---|---|
| `getHistory()` | `get_transcript_history` | → `Transcript[]` |
| `getStatus()` | `get_transcription_status` | → `TranscriptionStatus` |
| `onTranscriptUpdate(cb)` | listen `transcript-update` | `event.payload` → `TranscriptUpdate` |
| `onTranscriptionError(cb)` | listen `transcription-error` | `event.payload` → `TranscriptionErrorPayload` |
| `onSpeechDetected(cb)` | listen `speech-detected` | `cb()` (payload tidak dipakai) |
| `onTranscriptChunkLoss(cb)` | listen `transcript-chunk-loss-detected` | `event.payload` → `TranscriptChunkLoss` |

`transcriptService.onModelDownloadComplete` / `onParakeetModelDownloadComplete` memakai `models.onWhisperDownloadComplete` / `models.onParakeetDownloadComplete` lalu mengekstrak `payload.modelName`, persis seperti sebelumnya.

### 3.3 `ModelsPort`

`models.whisper` (13): `init` → `whisper_init`; `getAvailableModels` → `whisper_get_available_models`; `loadModel` → `whisper_load_model { modelName }`; `getCurrentModel` → `whisper_get_current_model`; `isModelLoaded` → `whisper_is_model_loaded`; `transcribeAudio` → `whisper_transcribe_audio { audioData }`; `getModelsDirectory` → `whisper_get_models_directory`; `downloadModel` → `whisper_download_model { modelName }`; `cancelDownload` → `whisper_cancel_download { modelName }`; `deleteCorruptedModel` → `whisper_delete_corrupted_model { modelName }`; `hasAvailableModels` → `whisper_has_available_models`; `validateModelReady` → `whisper_validate_model_ready`; `openModelsFolder` → `open_models_folder`.

`models.parakeet` (13): nama method sama; command `parakeet_init`, `parakeet_get_available_models`, `parakeet_load_model { modelName }`, `parakeet_get_current_model`, `parakeet_is_model_loaded`, `parakeet_transcribe_audio { audioData }`, `parakeet_get_models_directory`, `parakeet_download_model { modelName }`, `parakeet_cancel_download { modelName }`, `parakeet_delete_corrupted_model { modelName }`, `parakeet_has_available_models`, `parakeet_validate_model_ready`, `open_parakeet_models_folder`.

`models.builtinAi` (8): `listModels` → `builtin_ai_list_models`; `getModelInfo` → `builtin_ai_get_model_info { modelName }`; `isModelReady(modelName, refresh=false)` → `builtin_ai_is_model_ready { modelName, refresh }`; `getAvailableModel` → `builtin_ai_get_available_summary_model`; `downloadModel` → `builtin_ai_download_model { modelName }`; `cancelDownload` → `builtin_ai_cancel_download { modelName }`; `deleteModel` → `builtin_ai_delete_model { modelName }`; `getModelsDirectory` → `builtin_ai_get_models_directory`.

`models.ollama`: `listModels(endpoint)` → `get_ollama_models { endpoint }`; `pullModel(modelName, endpoint)` → `pull_ollama_model { modelName, endpoint }`; `deleteModel(modelName, endpoint)` → `delete_ollama_model { modelName, endpoint }`; events `ollama-model-download-progress` (`{ modelName, progress }`), `ollama-model-download-complete` (`{ modelName }`), `ollama-model-download-error` (`{ modelName, error }`).

Daftar model provider ringkasan: `getOpenRouterModels()` → `get_openrouter_models`; `getOpenAIModels(apiKey)` → `get_openai_models { apiKey }`; `getAnthropicModels(apiKey)` → `get_anthropic_models { apiKey }`; `getGroqModels(apiKey)` → `get_groq_models { apiKey }`.

Event unduhan STT:

| Method | Event | Payload callback |
|---|---|---|
| `onWhisperDownloadProgress` | `model-download-progress` | `{ modelName, progress }` |
| `onWhisperDownloadComplete` | `model-download-complete` | `{ modelName }` |
| `onWhisperDownloadError` | `model-download-error` | `{ modelName, error }` |
| `onParakeetDownloadProgress` | `parakeet-model-download-progress` | `ParakeetDownloadProgressEvent` |
| `onParakeetDownloadComplete` | `parakeet-model-download-complete` | `{ modelName }` |
| `onParakeetDownloadError` | `parakeet-model-download-error` | `{ modelName, error }` |
| `onBuiltInAiDownloadProgress` | `builtin-ai-download-progress` | `BuiltInDownloadProgressEvent` |

### 3.4 `SettingsPort`

| Method | Command / event |
|---|---|
| `getTranscriptConfig()` | `api_get_transcript_config` |
| `saveTranscriptConfig({ provider, model, apiKey })` | `api_save_transcript_config { provider, model, apiKey }` |
| `getModelConfig()` | `api_get_model_config` |
| `saveModelConfig({ provider, model, whisperModel, apiKey, ollamaEndpoint })` | `api_save_model_config { provider, model, whisperModel, apiKey, ollamaEndpoint }` |
| `getApiKey(provider)` | `api_get_api_key { provider }` |
| `getTranscriptApiKey(provider)` | `api_get_transcript_api_key { provider }` |
| `getRecordingPreferences()` | `get_recording_preferences` |
| `getCustomOpenAIConfig()` | `api_get_custom_openai_config` |
| `saveCustomOpenAIConfig(config)` | `api_save_custom_openai_config { endpoint, apiKey, model, maxTokens, temperature, topP }` |
| `testCustomOpenAIConnection(endpoint, apiKey, model)` | `api_test_custom_openai_connection { endpoint, apiKey, model }` |
| `getAutoGenerateSetting()` | `api_get_auto_generate_setting` |
| `onModelConfigUpdated(cb)` | listen `model-config-updated` → `ModelConfig` |
| `emitModelConfigUpdated(config)` | emit `model-config-updated`, `config` |

### 3.5 `SystemPort` dan `AudioPort`

`system.openExternalUrl(url)` tetap (`open_external_url { url }`, web `window.open`). Tambahan:

| Method | Command |
|---|---|
| `openFolder('database' \| 'models' \| 'recordings')` | `open_database_folder` / `open_models_folder` / `open_recordings_folder` |
| `openSystemSettings('Privacy_Microphone' \| 'Privacy_ScreenCapture')` | `open_system_settings { preferencePane }` |
| `toggleConsole()` / `showConsole()` / `hideConsole()` | `toggle_console` / `show_console` / `hide_console` (hasil `unknown` tetap dikembalikan untuk di-log) |

`audio.readAudioFile(filePath)` → `read_audio_file { filePath }` → `number[]`; `audio.getActiveAudioOutput()` → `get_active_audio_output` → `AudioOutputInfo`.

Method web yang sudah punya implementasi nyata: `system.openExternalUrl`, `system.getOsPlatform` (user agent), `system.getAppVersion` (env/fallback), `storage.load` (localStorage + fallback memori), serta picker/validasi `audioImport`. Sisanya melempar `PlatformNotImplementedError` bertipe.

Port dan method yang ditambahkan setelah rencana awal (Fase 2B): `StoragePort` (`load` → `StoreHandle`), `DatabasePort` (`checkHomebrewDatabase`, `importAndInitializeDatabase`, `selectLegacyDatabasePath`, `detectLegacyDatabase`, `initializeFreshDatabase`), `ImportPort` (`selectAudioFile`, `validateAudioFile`, `startImport`, `cancelImport`, `onImportProgress`, `onImportComplete`, `onImportError`), `AudioPort` (`listDevices`, `startLevelMonitoring`, `stopLevelMonitoring`, `onAudioLevels`), `SettingsPort` (`setRecordingPreferences`, `getAudioBackendInfo`, `getCurrentAudioBackend`, `setAudioBackend`, `setLanguagePreference`, `getNotificationSettings`, `setNotificationSettings`), `MeetingsPort` (`getMeetingFolderPath`, `saveSummary`, `deleteMeeting`, `saveMeetingTitle`, `searchTranscripts`, `getSummary`), `TranscriptsPort` (`startRetranscription`, `cancelRetranscription`, event retranscription), `SystemPort` (`getDatabaseDirectory`, `getDefaultRecordingsFolderPath`, `getOsPlatform`, `getAppVersion`, `doodleSync`), dan `RecordingPort` checkpoint recovery.

---

## 4. Perubahan Fondasi Adapter (sebelum G1)

1. **H-1 (`TauriBridge.listen`)**: signature menjadi `listen<T>(event, handler: (event: TauriEvent<T>) => void): Promise<UnlistenFn>` dengan `TauriEvent<T> = { event, id, payload }`, meneruskan `Event<T>` Tauri apa adanya (tidak lagi membuka `payload`). Tambah `emit(event, payload?)`. Domain port yang membuka `event.payload` agar callback domain tetap menerima payload seperti sebelumnya.
2. **Boundary (M-1)**: `src/platform/index.ts` tidak lagi mengimpor `./tauri` secara statis. `getPlatform(): Promise<Platform>` melakukan `await import('./tauri')` hanya bila `detectRuntime() === 'tauri'`; cache promise; cache rejected dibersihkan; `resetPlatformForTesting()` tetap sinkron. Re-export nilai `createTauriBridge`/`createTauriPlatform` dihapus dari `index.ts` (hanya `export type`), sehingga modul `@tauri-apps/*` tidak ikut bundel awal web.
3. **Test**: perbarui `tests/platform/runtime.test.ts`; tambah `tests/platform/tauri.test.ts` (Bun) dan `tests/platform/platform-contract.test.mjs` (Node, dapat dijalankan sekarang) yang menguji H-1, deteksi runtime, lazy import, cache, dan seluruh kontrak command/arg/event via fake bridge.

---

## 5. Peta Dependensi dan Risiko

### 5.1 Konsumen di luar scope yang memakai modul G1 (tetap berjalan lewat adapter)

| Modul scope | Konsumen luar scope |
|---|---|
| `storageService` | `hooks/useRecordingStop.ts`, `hooks/useTranscriptRecovery.ts` |
| `transcriptService` | `contexts/TranscriptContext.tsx`, `hooks/useRecordingStop.ts`, `hooks/useModalState.ts`, `components/RecordingControls.tsx` (tipe) |
| `configService` | `contexts/ConfigContext.tsx` |
| `lib/whisper`, `lib/parakeet`, `lib/builtin-ai` | `components/ModelDownloadProgress.tsx`, onboarding, settings, sidebar (via `WhisperAPI`/`ParakeetAPI`/`BuiltInAIAPI`) |
| `types/platform.ts` | libs/service/komponen yang sudah ada (re-export nama lama) |

Semua pemanggilan tersebut terjadi di effect/handler (bukan module scope), sehingga perpindahan ke `getPlatform()` async tidak mengubah urutan render pertama.

### 5.2 Test yang tidak boleh rusak (Bun, tidak dapat dijalankan di environment ini)

Closure impor dari test Bun yang ada dihitung dari root test dengan mock dipotong. Hasilnya hanya dua file scope kandidat yang tersentuh: `lib/audioDevices.ts` (dipakai `RecordingStateContext`, `DeviceSelection`) dan `components/AudioBackendSelector.tsx` (dirender `DeviceSelection`). Karena test `device-selection.test.tsx` dan `recording-state-shutdown.test.tsx` meng-mock `@tauri-apps/api/*` dengan `window = {}` (tanpa `__TAURI_INTERNALS__`), memigrasikan file itu akan membuat `detectRuntime()` memilih adapter web dan berpotensi memutus test. Keputusan: **keluarkan dari 2A**:

- `src/lib/audioDevices.ts`
- `src/components/AudioBackendSelector.tsx`
- `src/hooks/usePermissionCheck.ts` (satu kelompok device/permission dengan keduanya)

Test lain (`recording-controls-stop`, `logo-doodle`, `meeting-details-refresh`, `summary-generation`, `empty-state-summary`, `transcription-model-readiness`, `onboarding-summary-model`, `audio-devices`, `analytics`, dsb.) tidak menyentuh file scope.

### 5.3 Risiko desktop dan mitigasi

| Risiko | Mitigasi |
|---|---|
| `getPlatform()` async menambah microtask sebelum invoke/listen pertama | Semua pemanggilan Tauri sudah async; urutan effect/cleanup dipertahankan; bukti kontrak diuji di test Node |
| Event listener bocor bila unmount sebelum `await` selesai | Pertahankan pola cleanup yang ada; `TranscriptView` diberi flag `cancelled` agar unlisten yang terlambat langsung dibersihkan (race lama) |
| `listen` mengubah bentuk payload | H-1 memperbaiki bridge agar meneruskan `Event<T>` utuh; pembukaan `payload` hanya di adapter port dengan bentuk yang sama seperti kode lama |
| Emit `model-config-updated` hilang/berubah | `TauriBridge.emit` diteruskan ke `emit` Tauri dengan nama event & payload identik |
| Siklus impor `platform ↔ lib/UI` | DTO di `src/types/platform.ts` (leaf); `platform/types.ts` hanya mengimpor tipe dari sana; tidak ada impor UI di platform |
| `getPlatform()` dipanggil saat SSR/prerender | Hanya dipanggil dari effect/handler; SSR → web adapter, tidak mungkin memuat `@tauri-apps/*` |
| Bundel web masih memuat `@tauri-apps/*` | Dari platform tidak ada impor statis; sisa file non-migrasi memang masih impor langsung sampai 2B (dicatat jujur di laporan) |
| Perbedaan argumen null vs undefined pada `api_save_model_config` | Adapter meneruskan field yang sama seperti literal lama; `undefined` dipertahankan agar serialisasi Tauri identik |
| `TauriBridge.listen` error/listener cleanup | Test Node memverifikasi error propagation, unlisten identity, metadata `event`/`id` |

---

## 6. Deferred ke Fase 2B (40 file, 186 call)

> **Progres:** shell web Fase 2B selesai. Dari 40 file di bawah, hanya 6 file jalur rekaman yang masih memakai Tauri langsung: `recordingService`, `RecordingStateContext`, `RecordingPostProcessingProvider`, `RecordingControls`, `useRecordingStart`, `useRecordingStop`. Keenamnya menunggu gate `RECORDING_READINESS.md` §12 (lihat `WEB_PLATFORM_ADAPTER.md` §12).

Daftar berikut adalah seluruh 40 file yang masih mengimpor `@tauri-apps/*` langsung di luar `src/platform/*` (hasil scan aktual):

- **Device/permission (3 file)**: `lib/audioDevices.ts`, `components/AudioBackendSelector.tsx`, `hooks/usePermissionCheck.ts` — perlu update test harness bersama `DeviceSelection`/`RecordingStateContext`.
- **Test-coupled hooks/page (4 file)**: `hooks/usePaginatedTranscripts.ts`, `hooks/meeting-details/useMeetingData.ts`, `hooks/meeting-details/useSummaryGeneration.ts`, `app/meeting-details/page.tsx`.
- **Recording, audio, dan layout (12 file)**: `services/recordingService.ts`, `contexts/RecordingStateContext.tsx`, `contexts/RecordingPostProcessingProvider.tsx`, `contexts/TranscriptContext.tsx`, `hooks/useRecordingStart.ts`, `hooks/useRecordingStop.ts`, `hooks/useTranscriptRecovery.ts`, `hooks/useImportAudio.ts`, `components/RecordingControls.tsx`, `components/RecordingSettings.tsx`, `components/DeviceSelection.tsx`, `app/layout.tsx`.
- **Integrasi, analytics, onboarding, database (17 file)**: `lib/analytics.ts`, `lib/summary-language-preferences.ts`, `lib/recordingNotification.tsx`, `services/updateService.ts`, `hooks/usePlatform.ts`, `components/UpdateDialog.tsx`, `components/AnalyticsProvider.tsx`, `components/AnalyticsConsentSwitch.tsx`, `components/About.tsx`, `components/Logo.tsx`, `contexts/OnboardingContext.tsx`, `components/onboarding/OnboardingFlow.tsx`, `components/onboarding/steps/DownloadProgressStep.tsx`, `components/onboarding/steps/PermissionsStep.tsx`, `components/onboarding/steps/SetupOverviewStep.tsx`, `components/DatabaseImport/HomebrewDatabaseDetector.tsx`, `components/DatabaseImport/LegacyDatabaseImport.tsx`.
- **Konfigurasi, Sidebar, meeting details (4 file)**: `contexts/ConfigContext.tsx`, `components/Sidebar/SidebarProvider.tsx`, `components/Sidebar/index.tsx`, `components/MeetingDetails/RetranscribeDialog.tsx`.

Catatan: `components/ModelDownloadProgress.tsx` tidak mengimpor `@tauri-apps/*` langsung; ia memakai `lib/whisper`, `lib/parakeet`, dan `lib/builtin-ai` yang sudah dimigrasikan di G2.

---

## 7. Rencana Verifikasi (QC 4)

1. `pnpm build` dari `frontend/` (type-check + static export).
2. `node tests/lib/onboarding-summary-model.test.mjs` (test Node lama).
3. `node tests/platform/platform-contract.test.mjs` (test Node baru: H-1, boundary, lazy import, cache, kontrak seluruh port).
4. Pemeriksaan statis: `@tauri-apps` hanya di `src/platform/tauri.ts` untuk 29 file scope; tidak ada impor statis `./tauri` di `src/platform/index.ts`; diff tidak menyentuh path terlarang; hash lockfile dan `package.json` tidak berubah.
5. `bun test --isolate` dijalankan lokal dan di CI. `pnpm lint` belum dapat dijalankan karena ESLint tidak terpasang.
