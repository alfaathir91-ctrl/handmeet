# HandMeet Web — Platform Adapter (Fase 1 + Fase 2A)

**Status:** Fase 2A dan shell web Fase 2B selesai. Semua halaman terbuka di browser tanpa Tauri. Import nilai `@tauri-apps/*` di luar `platform/tauri.ts` hanya tersisa di 6 file jalur rekaman, yang menunggu gate `RECORDING_READINESS.md` §12. Ringkasan terbaru ada di §12; §10 dan §11 adalah catatan riwayat.
**Tujuan:** menyediakan satu seam sehingga frontend Meetily dapat berjalan di Tauri (desktop, perilaku tetap) atau browser (HandMeet Web) tanpa menduplikasi UI.

---

## 1. Prinsip

1. **Desktop tidak diubah perilakunya.** `frontend/src-tauri/**` tidak disentuh; setiap command, argumen, nama event, payload, urutan lifecycle, dan cleanup dipertahankan.
2. **Satu frontend.** Tidak ada fork aplikasi web terpisah.
3. **Tanpa dependency baru.** Semua yang dipakai adalah API bawaan browser, React, dan `@tauri-apps/*` yang sudah ada.
4. **Hanya `platform/tauri.ts` yang mengimpor `@tauri-apps/*` sebagai nilai** di antara file yang sudah dimigrasikan. Enam file jalur rekaman masih memakai import nilai langsung (§12); `updateService`/`UpdateDialog` menyisakan type-only import (dihapus saat compile) sebagai exception terdokumentasi.
5. **Tidak ada mock/placeholder yang berpura-pura bekerja.** Method yang belum diwiring melempar `PlatformNotImplementedError`; adapter web belum mengklaim dukungan recording/persistence.

---

## 2. Struktur File

```text
frontend/src/platform/
├── types.ts     # kontrak port: Recording, Meetings, Transcripts, Models, Settings, System, Audio
├── runtime.ts   # deteksi runtime yang aman untuk SSR
├── errors.ts    # PlatformNotImplementedError
├── capabilities.ts  # kemampuan per runtime, dibaca UI lewat hooks/useCapabilities.ts
├── web.ts       # adapter browser (storage, OS/versi, openExternalUrl, picker import; sisanya error bertipe)
├── tauri.ts     # adapter Tauri + TauriBridge (invoke/listen/emit)
└── index.ts     # getPlatform() async lazy, resetPlatformForTesting(), re-export
frontend/src/types/platform.ts  # DTO bersama (leaf module, tipe saja)
```

Test:

```text
frontend/tests/platform/runtime.test.ts             # Bun: runtime + web adapter + cache getPlatform
frontend/tests/platform/tauri.test.ts               # Bun: H-1 TauriBridge + kontrak adapter Tauri
frontend/tests/platform/platform-contract.test.mjs  # Node: kontrak lengkap (dapat dijalankan tanpa Bun)
```

---

## 3. Deteksi Runtime

Canonical marker untuk Tauri v2 adalah **`window.__TAURI_INTERNALS__`**.

```ts
runtimeFromWindow(undefined)                    // 'web'  (SSR/prerender)
runtimeFromWindow({})                           // 'web'  (browser biasa)
runtimeFromWindow({ __TAURI_INTERNALS__: {} })   // 'tauri'
```

Aturan:
- `detectRuntime()` tidak menyentuh `window` saat server render.
- Jangan bercabang UI berdasarkan runtime pada render pertama; HTML hasil prerender dibuat dengan adapter web. Untuk menampilkan atau menyembunyikan menu, pakai `useCapabilities()` yang aman saat hydration. Panggil `getPlatform()` dari `useEffect`, event handler, atau setelah mount.
- `useRecordingStateSync.ts` yang lama memeriksa `window.__TAURI__`; itu bukan marker Tauri v2 dan akan diseragamkan di Fase 2B.

---

## 4. Boundary Lazy (M-1)

`src/platform/index.ts` **tidak** mengimpor `./tauri` secara statis. `getPlatform()` mengembalikan `Promise<Platform>` dan hanya melakukan `await import('./tauri')` bila `detectRuntime() === 'tauri'`. Dengan begitu:

- SSR/prerender dan browser murni tidak pernah mengeksekusi modul Tauri maupun memuat `@tauri-apps/*` melalui platform.
- `index.ts` hanya mengekspor **tipe** `TauriBridge`/`TauriEvent` (bukan nilai `createTauriBridge`/`createTauriPlatform`).
- Promise singleton di-cache; bila pemuatan gagal, cache dibersihkan sehingga panggilan berikutnya dapat mencoba lagi.
- `resetPlatformForTesting()` tetap sinkron.
- `platform/types.ts` memakai `export type * from '@/types/platform'` sehingga tidak ada edge runtime ke modul tipe.

---

## 5. Kontrak Port

DTO bersama ada di `src/types/platform.ts`; detail per-command ada di `docs/WEB_MIGRATION_MAP.md` §3.

| Port | Method | Status 2A |
|---|---|---|
| `RecordingPort` | `start`, `pause`, `resume`, `stop`, `getState` | skeleton (belum wired; Fase 2B) |
| `MeetingsPort` | `list`, `get`, `saveTranscript`, `getTranscriptsPage`, `listTemplates`, `openMeetingFolder` | Tauri aktif; web melempar error bertipe |
| `TranscriptsPort` | `getHistory`, `getStatus`, `onTranscriptUpdate`, `onTranscriptionError`, `onSpeechDetected`, `onTranscriptChunkLoss` | Tauri aktif; web melempar error bertipe |
| `ModelsPort` | `whisper.*` (13), `parakeet.*` (13), `builtinAi.*` (8), `ollama.*` (3 invoke + 3 event), 4 daftar model provider, 7 event unduhan | Tauri aktif; web melempar error bertipe |
| `SettingsPort` | `getTranscriptConfig`, `saveTranscriptConfig`, `getModelConfig`, `saveModelConfig`, `getApiKey`, `getTranscriptApiKey`, `getRecordingPreferences`, `getCustomOpenAIConfig`, `saveCustomOpenAIConfig`, `testCustomOpenAIConnection`, `getAutoGenerateSetting`, `onModelConfigUpdated`, `emitModelConfigUpdated` | Tauri aktif; web melempar error bertipe |
| `SystemPort` | `kind`, `isDesktop`, `openExternalUrl`, `openFolder`, `openSystemSettings`, `getDatabaseDirectory`, `getDefaultRecordingsFolderPath`, `getOsPlatform`, `getAppVersion`, `doodleSync`, `toggleConsole`, `showConsole`, `hideConsole` | Tauri: semua command; web: `openExternalUrl`, `getOsPlatform` (user agent), `getAppVersion` (env/fallback); sisanya error bertipe |
| `StoragePort` | `load(name, options?)` → `StoreHandle { get, set, has, save, persistent }` | Tauri: pass-through `plugin-store`; web: localStorage per nama store + fallback memori |
| `ImportPort` | `selectAudioFile`, `validateAudioFile`, `startImport`, `cancelImport`, `onImportProgress`, `onImportComplete`, `onImportError` | Tauri: command/event asli; web: file picker + File API untuk pilih/validasi, sisanya error bertipe sampai backend web tersedia |
| `AudioPort` | `readAudioFile`, `getActiveAudioOutput` | Tauri aktif; web melempar error bertipe |

Method web yang belum diimplementasikan melempar `PlatformNotImplementedError` dengan nama port dan method. Ini disengaja: kontrak terlihat, tetapi tidak ada perilaku yang diam-diam berubah.

Tambahan method pada Fase 2B (hanya untuk konsumen yang benar-benar dimigrasikan):

| Port | Method baru |
|---|---|
| `RecordingPort` | `hasAudioCheckpoints`, `recoverAudioFromCheckpoints`, `cleanupCheckpoints` |
| `MeetingsPort` | `getMeetingFolderPath`, `saveSummary`, `deleteMeeting`, `saveMeetingTitle`, `searchTranscripts`, `getSummary` |
| `TranscriptsPort` | `startRetranscription`, `cancelRetranscription`, `onRetranscriptionProgress`, `onRetranscriptionComplete`, `onRetranscriptionError` |
| `SettingsPort` | `setLanguagePreference`, `getNotificationSettings`, `setNotificationSettings` |
| `SystemPort` | `getDatabaseDirectory`, `getDefaultRecordingsFolderPath`, `doodleSync` |
| `DatabasePort` (port baru) | `checkHomebrewDatabase`, `importAndInitializeDatabase`, `selectLegacyDatabasePath`, `detectLegacyDatabase`, `initializeFreshDatabase` |
| `AudioPort` | `listDevices`, `startLevelMonitoring`, `stopLevelMonitoring`, `onAudioLevels` |
| `SettingsPort` | `getAudioBackendInfo`, `getCurrentAudioBackend`, `setAudioBackend` |

Test hook: `setPlatformForTesting(platform \| null)` di `platform/index.ts` (menyemai cache lazy) dan helper `tests/helpers/fake-platform.ts` (fake `TauriBridge` di belakang adapter Tauri asli). Test Bun yang sudah diperbarui (`device-selection`) memakai hook ini alih-alih `mock.module('@tauri-apps/*')`.

---

## 6. Cara Menggunakan

```ts
import { getPlatform } from '@/platform';

useEffect(() => {
  let cancelled = false;
  let unsubscribe: (() => void) | undefined;

  (async () => {
    const platform = await getPlatform();
    const stop = await platform.models.onWhisperDownloadComplete((event) => {
      // callback menerima payload domain ({ modelName }), bukan Event<T> mentah
    });
    if (cancelled) stop();
    else unsubscribe = stop;
  })();

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}, []);
```

Aturan:
- `getPlatform()` async; panggil di dalam effect/handler, bukan module scope komponen yang di-prerender.
- Untuk listener yang didaftarkan setelah `await`, selalu sediakan flag `cancelled`/`disposed` dan panggil unlisten yang terlambat agar tidak bocor saat unmount.
- Jangan mengimpor `@tauri-apps/*` di file baru; gunakan port platform.
- Jangan menambahkan method port spekulatif; tambahkan bersama konsumen nyata.

---

## 7. TauriBridge dan H-1

`frontend/src/platform/tauri.ts` mengekspos:

```ts
interface TauriBridge {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(event: string, handler: (event: TauriEvent<T>) => void): Promise<UnlistenFn>;
  emit(event: string, payload?: unknown): Promise<void>;
}
// TauriEvent<T> = Event<T> dari @tauri-apps/api/event: { event: string; id: number; payload: T }
```

Perbaikan **H-1**: `TauriBridge.listen` meneruskan `Event<T>` utuh (`{ event, id, payload }`) ke handler, persis seperti `@tauri-apps/api/event`. Tidak ada pembukaan payload di bridge. Pembukaan `event.payload` dilakukan satu kali di port (`subscribe<T>` di `createTauriPlatform`) agar callback domain menerima payload yang sama seperti kode lama; listener tanpa payload (`onSpeechDetected`) memanggil callback tanpa argumen.

`createTauriBridge()` membungkus `invoke`/`listen`/`emit` Tauri; `createTauriPlatform(bridge = createTauriBridge())` memetakan port ke command/event yang sama dengan sebelum migrasi. Error dari Tauri diteruskan apa adanya.

Contoh kontrak yang sudah diverifikasi dari source asli:
- `invoke('open_external_url', { url })`
- `invoke('start_recording')`
- `invoke('start_recording_with_devices_and_meeting', { micDeviceName, systemDeviceName, meetingName })`
- `invoke('stop_recording', { args: { save_path: savePath } })`
- `invoke('pause_recording')` / `invoke('resume_recording')`
- `invoke('api_save_model_config', { provider, model, whisperModel, apiKey, ollamaEndpoint })`
- listen `model-config-updated` → `ModelConfig`; emit `model-config-updated` dengan `ModelConfig`

---

## 8. Menambah Method Port

1. Tambahkan signature ke `frontend/src/platform/types.ts` (dan DTO ke `src/types/platform.ts` bila perlu).
2. Implementasikan di `web.ts` (lempar `PlatformNotImplementedError` bila belum ada padanan web) dan `tauri.ts` (command/event yang sudah ada di Rust).
3. Jangan mengubah command, argumen, nama event, atau bentuk payload yang sudah dipakai desktop.
4. Tambahkan kasus di `tests/platform/platform-contract.test.mjs` (dan `tauri.test.ts` bila relevan).
5. Perbarui dokumen ini dan `WEB_MIGRATION_MAP.md`.

---

## 9. Test dan Hasil Verifikasi

Runner utama repo adalah `bun:test`:

```bash
cd frontend
bun test --isolate
```

Test kontrak juga dapat dijalankan dengan Node, tanpa Bun:

```bash
cd frontend
node tests/platform/platform-contract.test.mjs
node tests/lib/onboarding-summary-model.test.mjs # test Node lama tetap lulus
pnpm build                                        # compile + type-check + static export lulus
```

Cakupan `platform-contract.test.mjs`:
- H-1: handler menerima objek `Event<T>` utuh (referensi sama, `event`/`id`/`payload` utuh), unlisten identik, error `invoke`/`listen`/`emit` diteruskan tanpa dibungkus.
- Boundary lazy: SSR dan browser tidak pernah memuat `./tauri` atau `@tauri-apps/*`; runtime Tauri memuat `./tauri` sekali; promise dipakai bersama; `resetPlatformForTesting()` membersihkan cache; load gagal membersihkan cache dan retry berhasil.
- Web adapter: semua langganan event menghasilkan unlisten no-op; seluruh method lain yang belum diimplementasikan menolak dengan `PlatformNotImplementedError` (port + method benar); `openExternalUrl` menolak saat SSR dan memanggil `window.open(url, '_blank', 'noopener,noreferrer')` di browser; `getOsPlatform`/`getAppVersion` mengembalikan nilai web yang nyata.
- Import audio: 4 invoke + 3 listener Tauri dipetakan persis; di web, picker file + validasi File API berjalan (path berupa token opaque `web-file:<n>`), sedangkan `startImport`/`cancelImport` menolak dengan error bertipe sampai backend web tersedia.
- Storage: pass-through `plugin-store` di Tauri (nama file, opsi load, get/set/has/save) dan localStorage di web (defaults, `has`, `autoSave`, `save`, cache per nama store, JSON rusak, localStorage tidak tersedia → fallback memori dengan `persistent: false`, error tulis diteruskan).
- `convertFileSrc` sinkron: memakai `__TAURI_INTERNALS__.convertFileSrc` bila ada, identity di web/SSR.
- Tauri adapter: seluruh method invoke (command, argumen termasuk `null`/`undefined`), seluruh 15 listener (nama event, unwrap `payload` referensi sama, callback tanpa argumen untuk `onSpeechDetected`, unlisten menonaktifkan langganan), emit `model-config-updated`, error propagation, dan stub `recording` yang tidak memanggil Tauri.

Test Bun, type-check, build web, dan build aplikasi Tauri juga dijalankan di Windows Desktop CI. `pnpm lint` belum dapat dijalankan karena ESLint tidak terpasang.

---

## 10. Batasan dan Risiko Desktop

- **Smoke test desktop belum dilakukan**: Rust/MSVC/CMake/sidecar tidak tersedia di environment ini, jadi build Tauri dan pengujian runtime native tidak dapat dijalankan. Kontrak diverifikasi lewat test Node dengan fake bridge dan type-check build.
- **Sisa 40 file masih mengimpor `@tauri-apps/*` langsung** (termasuk recording, ConfigContext, Sidebar/index, lib/analytics, device/permission). Karena itu bundel web saat ini masih dapat memuat modul Tauri dari file yang belum dimigrasikan; aturan "hanya `platform/tauri.ts`" baru berlaku untuk 29 file scope. Ini ditutup di Fase 2B.
- `getPlatform()` async menambah satu microtask sebelum invoke/listen pertama di effect. Ini tidak mengubah urutan efek secara material, tetapi belum diuji di Tauri runtime.
- Preservasi yang dicatat: `saveModelConfig` mempertahankan field `undefined` (diserialisasi Tauri sama seperti literal lama), `getModelConfig` memanggil `api_get_model_config` tanpa argumen (Rust menerima `_auth_token: Option<String>`), `onSpeechDetected` tidak meneruskan payload.
- Perubahan kecil yang disengaja (memperbaiki race/leak, bukan fitur baru):
  - Listener async di `TranscriptView`, `WhisperModelManager`, `ParakeetModelManager`, `BuiltInModelManager`, `OllamaDownloadContext`, `DownloadProgressToast`, `useModalState`, `SummaryModelSettings`, dan `useModelConfiguration` memakai flag `cancelled`/`disposed`; listener yang baru selesai didaftarkan setelah unmount langsung di-unlisten. Pada setup berurutan (`WhisperModelManager`, `OllamaDownloadContext`), listener yang sudah terdaftar sebelumnya juga di-unlisten saat setup berhenti lebih awal.
  - `useModalState` sebelumnya mengembalikan cleanup dari `async` function ke `useEffect` (tidak pernah dipanggil React); sekarang cleanup sinkron yang memanggil unlisten.
  - Error saat setup listener ditangani, bukan menjadi unhandled rejection: `WhisperModelManager`, `OllamaDownloadContext`, `DownloadProgressToast`, `BuiltInModelManager`, `useModalState`, dan `TranscriptView` mencatatnya dengan `console.error`; `ParakeetModelManager` menampilkan pesan error dan menghentikan state loading.
  - Interface lokal `AudioOutputInfo` di `BluetoothPlaybackWarning.tsx` dihapus karena tipe kini berasal dari `@/types/platform`; `ModelSettingsModal` menghapus 3 interface lokal yang tidak lagi terpakai (`OpenAIModel`, `AnthropicModel`, `GroqModel`).
- `frontend/src-tauri/**`, `backend/**`, `llama-helper/**`, `LICENSE.md`, `package.json`, `pnpm-lock.yaml` tidak berubah. `LICENSE.md` (MIT, Copyright (c) 2024 Zackriya Solutions) tetap.

---

## 11. Riwayat Batch Awal Fase 2B

> Angka sisa file di bagian ini sudah usang. Keadaan terbaru ada di §12.

Sudah dimigrasikan pada Fase 2B (10 file; `pnpm build` dan 14/14 test kontrak Node lulus setelah tiap batch):

| File | Call dimigrasikan |
|---|---:|
| `contexts/TranscriptContext.tsx` | 1 invoke |
| `hooks/meeting-details/useMeetingData.ts` | 1 invoke |
| `hooks/useTranscriptRecovery.ts` | 4 invoke |
| `components/MeetingDetails/RetranscribeDialog.tsx` | 2 invoke + 3 listen |
| `contexts/ConfigContext.tsx` | 9 invoke + 1 listen |
| `components/Sidebar/index.tsx` | 7 invoke + 1 listen + 1 emit |
| `components/Sidebar/SidebarProvider.tsx` | 4 invoke |
| `app/meeting-details/page.tsx` | 4 invoke |
| `components/DatabaseImport/HomebrewDatabaseDetector.tsx` | 2 invoke |
| `components/DatabaseImport/LegacyDatabaseImport.tsx` | 4 invoke |
| `lib/audioDevices.ts` | 1 invoke |
| `hooks/usePermissionCheck.ts` | 1 invoke |
| `components/AudioBackendSelector.tsx` | 3 invoke |
| `components/DeviceSelection.tsx` | 2 invoke + 1 listen |
| `components/RecordingSettings.tsx` | 5 invoke + plugin-store |
| `components/Logo.tsx` | convertFileSrc |
| `components/About.tsx` | getVersion + open_external_url |
| `hooks/usePlatform.ts` | plugin-os |
| `services/updateService.ts` | getVersion + updater/process (lazy import) |
| `components/UpdateDialog.tsx` | updater/process (lazy import) |
| `hooks/useImportAudio.ts` | 4 invoke + 3 listen |

Sisa 19 file (scan aktual: 122 call; 90 invoke, 32 listen), ditambah 2 file dengan type-only import:

1. Recording/audio: `RecordingControls`, `recordingService`, `RecordingStateContext`, `RecordingPostProcessingProvider`, `useRecordingStart`, `useRecordingStop`.
2. Test-coupled hooks/page: `usePaginatedTranscripts`, `useSummaryGeneration` (belum; perlu update test Bun). `useMeetingData` dan `app/meeting-details/page.tsx` sudah selesai.
3. Integrasi/analytics/onboarding: `lib/analytics`, `lib/summary-language-preferences`, `lib/recordingNotification`, `AnalyticsProvider`, `AnalyticsConsentSwitch`, `OnboardingContext`, `components/onboarding/**`, `app/layout.tsx`.
4. Lain-lain: `ModelDownloadProgress` memakai lib yang sudah dimigrasikan dan tidak lagi mengimpor Tauri langsung.

Catatan penting sebelum batch berikutnya:

1. Perbarui sisa test Bun yang mengandalkan mock `@tauri-apps/*` (`recording-state-shutdown`, `recording-controls-stop`, `paginated-transcripts`, `summary-generation`, `meeting-details-refresh`, `analytics`, `summary-language-preferences`) dengan pola `setPlatformForTesting` + `tests/helpers/fake-platform.ts` yang sudah dipakai `device-selection`. Test-test ini belum dapat dijalankan di environment ini (Bun tidak tersedia).
2. File yang memakai plugin Tauri (`plugin-store`, `plugin-updater`, `plugin-process`, `plugin-os`, `api/app`, `api/path`) butuh keputusan desain port tersendiri; jangan membuat abstraksi spekulatif.
3. Jalankan `bun test` dan smoke test desktop Tauri setelah setiap batch di environment yang lengkap.
4. Implementasikan adapter web nyata (recording browser, backend FastAPI, SQLite) pada fase backend terpisah.


---

## 12. Fase 2B: shell web (menggantikan angka sisa file di atas)

- 17 file non-rekaman (analytics, onboarding, layout, ringkasan, transcript berhalaman) kini memakai port. Port baru: `OnboardingPort` dan `AnalyticsPort`.
- Import nilai `@tauri-apps/*` di luar `platform/tauri.ts` hanya tersisa di 6 file jalur rekaman. File itu menunggu gate `RECORDING_READINESS.md` §12 dan hanya diberi guard untuk web.
- Di web, semua langganan event `onX` berhasil tanpa pernah menyala. Method lain yang belum ada tetap menolak dengan `PlatformNotImplementedError`.
- `platform/capabilities.ts` dan `hooks/useCapabilities.ts` menentukan menu yang tampil. HTML prerender mengikuti desktop, jadi menu desktop dapat terlihat sesaat di browser sebelum hydration.
- Analytics dan onboarding tidak berjalan di web.
- Menu yang disembunyikan di web: rekam, impor audio, folder rekaman, retranskripsi, cek pembaruan, persetujuan analytics, serta tab Settings General, Recordings, Transcription, dan Beta. Pilihan model AI diganti pemberitahuan.
- `updateService.ts` dan `UpdateDialog.tsx` memuat updater Tauri secara lazy dan hanya di desktop.
- `PermissionsStep` di macOS kini mengirim `preferencePane` ke `open_system_settings`. Sebelumnya argumen wajib itu tidak dikirim.
- Pengaturan, model, dan ringkasan di web masih menolak dengan error bertipe yang tercatat di console, sampai backend web mendukungnya. Daftar rapat sudah berfungsi sejak Fase 3 (§13).
- Smoke test aplikasi desktop belum dilakukan untuk perubahan ini.

---

## 13. Fase 3: server lokal, penyimpanan rapat, dan layar status

- Backend web ada di `server/` (FastAPI + SQLite, hanya `127.0.0.1:5168`). Cara menjalankan, daftar API, dan aturannya ada di `server/README.md`. Desktop tidak memakainya.
- `platform/server.ts` adalah satu-satunya pemanggil HTTP ke server itu. Error server menjadi `ServerError` dengan pesan yang bisa ditampilkan.
- Method `MeetingsPort` yang kini berfungsi di web: `list`, `get`, `getMetadata`, `getTranscriptsPage`, `saveTranscript`, `saveMeetingTitle`, `deleteMeeting`, `searchTranscripts`. Preferensi bahasa ringkasan disimpan di localStorage, sama seperti desktop untuk rapat tanpa folder.
- Capability baru `localServer` (desktop `false`, web `true`) menampilkan tombol **New meeting** di sidebar dan tab **Settings > Status**.
- Layar status memeriksa Whisper, Ollama, model, mikrofon, dan disk, masing-masing dengan cara memperbaikinya. Method barunya `system.getServerStatus`; mikrofon diperiksa di browser (`lib/microphone-status.ts`).
- Jika server mati, sidebar web mempertahankan daftar terakhir dan menampilkan pesan. Perilaku desktop tidak berubah.
- Tombol **Generate Summary** masih tampil di web, tetapi baru berfungsi pada Fase 6.

---

## 14. Fase 5: transkripsi lokal, impor audio, dan pengelola model

- Transkripsi di web memakai whisper.cpp yang dijalankan server. Model dipilih dan diunduh di **Settings > Transcription**. Rincian mesin dan daftar API ada di `server/README.md`.
- `platform/web-transcription.ts` menanyai server setiap detik selama ada unduhan atau transkripsi, lalu mengubah jawabannya menjadi event yang sama dengan desktop. Pekerjaan yang selesai sebelum halaman dibuka tidak dilaporkan ulang.
- Capability baru `transcriptionModels` menampilkan tab Transcription. `modelManagement` tetap `false` di web dan kini hanya mengatur model ringkasan (Fase 6). `audioImport` menjadi `true` di web, sehingga impor audio dan retranskripsi tampil.
- Di web hanya ada Whisper. `models.parakeet.getAvailableModels` mengembalikan daftar kosong.
- Tanpa model, dialog impor dan retranskripsi menampilkan tombol ke daftar model. Tautan `/settings?tab=<nama tab>` membuka tab tertentu.
- Daftar model web untuk Qwen dan Gemma belum ada. `server/handmeet_server/downloads.py` dan `ModelManager` disiapkan agar dapat dipakai ulang.
