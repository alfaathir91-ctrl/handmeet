# HandMeet Recording Readiness Gate

**Status:** gate dokumentasi. Tidak ada source yang diubah pada pekerjaan ini.
**Keputusan:** **NO-GO** untuk implementasi penuh Recording Service di environment ini; **GO untuk desain** setelah kondisi di §11 terpenuhi.

---

## 1. Ringkasan

Recording adalah fitur desktop-native yang menyentuh capture audio ganda (microphone + system audio), mixing, VAD, transkripsi, penyimpanan file, SQLite, tray, dan shutdown yang menunggu seluruh chunk transkripsi selesai. Rantai ini tidak bisa diverifikasi dengan `pnpm build` saja.

Temuan utama audit:

- Kontrak command frontend ↔ Rust umumnya cocok, tetapi ada **drift payload dan event** (§4.3).
- Ada event Rust yang **tidak dikonsumsi** frontend (`recording-error`, `recording-saved`, `system-audio-*`, `transcript-chunk-loss-detected`).
- Ada listener frontend yang **tidak di-emit** Rust saat ini (`request-recording-toggle`, `chunk-drop-warning`).
- `get_recording_state` mengembalikan field yang tidak ada di tipe frontend (`total_pause_duration`, `current_pause_duration`).
- `RecordingPort` masih skeleton; baru 3 method checkpoint yang terwiring.
- Bun, Rust toolchain, CMake, dan MSVC Build Tools **tidak tersedia** di environment ini; smoke test desktop belum mungkin.

---

## 2. Peta Arsitektur Recording

### 2.1 Lapisan frontend

| Lapisan | File | Peran |
|---|---|---|
| UI halaman | `frontend/src/app/page.tsx` | Merangkai `RecordingControls`, hook start/stop/sync, recovery, modal. |
| UI kontrol | `frontend/src/components/RecordingControls.tsx` | Tombol start/pause/resume/stop; invoke langsung `is_recording`, `stop_recording`, `pause_recording`, `resume_recording` (start lewat prop `onRecordingStart` → `useRecordingStart` → `start_recording_with_devices_and_meeting`); listen `transcript-error`, `transcription-error`, `speech-detected`. |
| Provider state | `frontend/src/contexts/RecordingStateContext.tsx` | Sumber kebenaran state recording (`isRecording`, `isPaused`, `isActive`, durasi, `status`), polling 500ms `get_recording_state`, dan listener event lifecycle/mic/linux/shutdown. |
| Provider transkrip | `frontend/src/contexts/TranscriptContext.tsx` | Listener `recording-started`/`recording-stopped`, buffer transkrip, IndexedDB, metrik, dan `get_meeting_folder_path`. |
| Provider post-processing | `frontend/src/contexts/RecordingPostProcessingProvider.tsx` | Listener `recording-stop-complete` → `useRecordingStop` (simpan DB, navigasi, analytics) dari sumber stop mana pun (UI, tray, shortcut). |
| Hook start | `frontend/src/hooks/useRecordingStart.ts` | Cek model STT, resolve devices, `recordingService.startRecordingWithDevices`, auto-start dari `sessionStorage.autoStartRecording`. |
| Hook stop | `frontend/src/hooks/useRecordingStop.ts` | Menunggu `recording-stopped`, lalu `transcription-complete` (event mati) atau polling status 500ms (maks 60s), menyimpan transkrip via `storageService`, navigasi. |
| Hook sync | `frontend/src/hooks/useRecordingStateSync.ts` | Sinkronisasi `is_recording` untuk status UI/meeting aktif. |
| Service | `frontend/src/services/recordingService.ts` | Wrapper 1-to-1 command/event Tauri (8 invoke, 11 listen). |
| Port | `frontend/src/platform/tauri.ts` / `web.ts` | `RecordingPort`: skeleton (start/pause/resume/stop/getState) + checkpoint recovery. |
| Layout/tray | `frontend/src/app/layout.tsx` | Listener `request-recording-toggle`, event drag-drop Tauri, dialog import. |
| Sidebar | `frontend/src/components/Sidebar/SidebarProvider.tsx` | Memicu start dari sidebar (`start-recording-from-sidebar` event atau `autoStartRecording`). |

### 2.2 Lapisan Rust (`frontend/src-tauri`, read-only)

| Area | File | Peran |
|---|---|---|
| Command wrapper | `src/lib.rs` | `start_recording` (266), `stop_recording` (326), `is_recording` (385), `start_recording_with_devices` (474), `start_recording_with_devices_and_meeting` (483), registrasi command (733–825), `RecordingArgs { save_path }` (254). |
| Recording commands | `src/audio/recording_commands.rs` | Start/stop/pause/resume, state, folder path, meeting name, event mic/linux/shutdown, checkpoint helpers. |
| Recording manager | `src/audio/recording_manager.rs` | Stream capture aktif, pause/resume, durasi. |
| Capture | `src/audio/capture/*` | Microphone dan system audio (platform-specific). |
| Pipeline | `src/audio/pipeline.rs`, `vad.rs` | Mixing, resample, VAD. |
| Saver | `src/audio/recording_saver.rs` | Menyimpan file audio, emit `recording-saved`. |
| Checkpoint | `src/audio/incremental_saver.rs` | `has_audio_checkpoints`, `recover_audio_from_checkpoints`, `cleanup_checkpoints`. |
| Tray | `src/tray.rs` | Menu, `window.eval`, emit `recording-stop-complete`. |
| Transkripsi | `src/audio/transcription/worker.rs` | Emit `speech-detected`, event transkrip. |

---

## 3. Daftar Command

### 3.1 Command recording yang diregistrasi/dipakai

| Command | Args frontend | Return Rust | Pemanggil frontend |
|---|---|---|---|
| `start_recording` | – | `Result<(), String>` | Tidak dipakai frontend; hanya `RecordingPort.start` (skeleton) dan `recordingService.startRecording` tanpa pemanggil. `RecordingControls:393` adalah `Analytics.trackButtonClick`, bukan invoke. |
| `start_recording_with_devices` | `{ micDeviceName, systemDeviceName }` | `Result<(), String>` | Tidak dipakai hook; tersedia di Rust |
| `start_recording_with_devices_and_meeting` | `{ micDeviceName, systemDeviceName, meetingName }` | `Result<(), String>` | `recordingService.startRecordingWithDevices` ← `useRecordingStart` |
| `stop_recording` | `{ args: { save_path } }` | `Result<StopOutcome, String>` | `recordingService.stopRecording`, `RecordingControls` |
| `pause_recording` | – | `Result<(), String>` | `recordingService`, `RecordingControls` |
| `resume_recording` | – | `Result<(), String>` | `recordingService`, `RecordingControls` |
| `is_recording` | – | `bool` | `recordingService`, `useRecordingStateSync`, `RecordingControls` (bukan `RecordingStateContext`; context memakai `get_recording_state`) |
| `is_recording_paused` | – | `bool` | Diregistrasi; tidak ditemukan pemanggil frontend |
| `get_recording_state` | – | JSON `{ is_recording, is_paused, is_active, recording_duration, active_duration, total_pause_duration, current_pause_duration }` | `RecordingStateContext` polling 500ms |
| `get_recording_meeting_name` | – | `Result<Option<String>, String>` | `recordingService` |
| `get_meeting_folder_path` | – | `Result<Option<String>, String>` | `TranscriptContext`, `useTranscriptRecovery` |
| `has_audio_checkpoints` | `{ meetingFolder }` | `Result<bool, String>` | `useTranscriptRecovery` |
| `recover_audio_from_checkpoints` | `{ meetingFolder, sampleRate }` | `Result<AudioRecoveryStatus, String>` | `useTranscriptRecovery` |
| `cleanup_checkpoints` | `{ meetingFolder }` | `Result<(), String>` | `useTranscriptRecovery` |
| `get_active_audio_output` | – | `Result<AudioOutputInfo, String>` | `BluetoothPlaybackWarning` |
| `get_audio_devices` | – | `Result<Vec<AudioDevice>, String>` | `audioDevices.fetchAudioDevices`, `usePermissionCheck` |
| `start_audio_level_monitoring` | `{ deviceNames }` | `Result<(), String>` | `DeviceSelection` |
| `stop_audio_level_monitoring` | – | `Result<(), String>` | `DeviceSelection` |

### 3.2 Command pendukung yang ditemukan

`get_transcript_history`, `get_transcription_status`, `get_recording_preferences`, `set_recording_preferences`, `open_recordings_folder`, `get_default_recordings_folder_path`, `api_get_transcript_config`, `is_audio_level_monitoring`, `whisper_*`, `parakeet_*`, `builtin_ai_*`, `pull_ollama_model`.

---

## 4. Daftar Event

### 4.1 Event recording yang di-emit Rust dan dikonsumsi frontend

| Event | Payload Rust (lokasi) | Konsumen frontend | Payload dipakai? |
|---|---|---|---|
| `recording-starting` | `{ message }` (`recording_commands.rs:478,706`) | `RecordingStateContext` | Tidak (callback tanpa arg) |
| `recording-started` | `{ message, devices, workers }` (`:630,844`) | `RecordingStateContext`, `TranscriptContext` | Tidak |
| `recording-stopped` | `{ message, folder_path, meeting_name }` (`:1284`) | `RecordingStateContext`, `useRecordingStop`, `TranscriptContext` | Ya (folder/meeting) |
| `recording-paused` | `{ message }` (`:1331`) | `RecordingStateContext` | Tidak |
| `recording-resumed` | `{ message }` (`:1365`) | `RecordingStateContext` | Tidak |
| `recording-shutdown-progress` | `{ stage, message, progress, detailed?, elapsed_seconds? }` (`:902,950,978,1016,1208,1274`) | `RecordingStateContext` | Hanya `stage` |
| `recording-stop-complete` | `bool` (`recording_commands.rs:1711`, `tray.rs:95,193`) | `RecordingPostProcessingProvider` | Ya |
| `mic-device-switched` | `{ device_name, device_label }` (`:230,565,779,1503,1520`) | `RecordingStateContext` | Ya |
| `mic-unavailable` | `{}` (`:238`) | `RecordingStateContext` | – |
| `mic-swap-failed` | `{ error, device_name, device_label }` (`:1529,2094,2136,2155`) | `RecordingStateContext` | Ya |
| `mic-recovery-exhausted` | `{ device_name, device_label }` (`:2104,2146,2165,2244`) | `RecordingStateContext` | Ya |
| `linux-audio-notice` | `{ error, message }` (13 lokasi) | `RecordingStateContext` | Ya |
| `speech-detected` | – (`transcription/worker.rs:260`) | `TranscriptView` (port) | Tidak |
| `audio-levels` | `AudioLevelUpdate` (`simple_level_monitor.rs:70`) | `DeviceSelection` (port) | Ya |
| `transcript-update` | `TranscriptUpdate` | `TranscriptContext` (port) | Ya |

### 4.2 Event non-recording yang terkait

`transcription-error`, `transcription-progress`, `transcription-queue-complete`, `transcription-warning`.

### 4.3 Contract drift yang ditemukan (bukti)

| Temuan | Bukti | Dampak |
|---|---|---|
| `recording-error` di-emit Rust, tidak ada konsumen frontend | `recording_commands.rs:540,754`; grep frontend kosong | Error start/stop bisa tidak terlihat pengguna |
| `recording-saved` di-emit Rust, tidak dikonsumsi | `recording_saver.rs:442` | Metadata hasil simpan tidak dipakai |
| `system-audio-started/stopped` tidak dikonsumsi | `system_audio_commands.rs:59,62` | Status system audio tidak ditampilkan |
| `transcript-chunk-loss-detected` di-emit, tidak dikonsumsi | `transcription/worker.rs:385-393` vs grep frontend kosong | Kehilangan chunk tidak dilaporkan |
| `chunk-drop-warning` dikonsumsi frontend, tidak di-emit kode Rust aktif | `useModalState.ts`, `platform/tauri.ts`; hanya `lib_old_complex.rs:692` | Listener mati |
| `request-recording-toggle` dikonsumsi layout, tidak di-emit | `app/layout.tsx:111`; `tray.rs` memakai `window.eval` + `sessionStorage.autoStartRecording` (`tray.rs:113-114`) | Listener mati; mekanisme tray aktual berbeda |
| `transcription-complete` dikonsumsi frontend, tidak di-emit kode aktif | `useRecordingStop.ts:158`, `platform/tauri.ts:192`; hanya `lib_old_complex.rs` | Stop tetap jalan lewat polling status 500ms (maks 60s), bukan event |
| `transcript-error` dikonsumsi frontend, tidak di-emit kode aktif | `RecordingControls.tsx:260`, `platform/tauri.ts:196`; hanya `lib_old_complex.rs:992` | Jalur error transkrip legacy tidak pernah aktif |
| `transcription-queue-complete` di-emit Rust, tidak dikonsumsi | `transcription/worker.rs:359` | Sinyal selesai yang aktif justru diabaikan frontend |
| `RecordingState` frontend kehilangan 2 field | `recording_commands.rs:1400-1408` vs `recordingService.ts:13-19`, `platform/types.ts:115-121`, `RecordingStateContext.tsx:30-40` | Durasi pause tidak tersedia UI |
| `recording-shutdown-progress` payload lebih kaya dari tipe frontend | Rust vs `RecordingStateContext` `{ stage: string }` | Informasi progress hilang |

Keputusan untuk drift ini ada di `docs/ENVIRONMENT_REGRESSION_BASELINE.md` §4.4. Tabel di atas mencatat kondisi sebelum keputusan diterapkan.

---

## 5. Diagram Lifecycle

```text
[User / tray / sidebar]
        |
        v
useRecordingStart (cek model STT, resolve devices)
        |  invoke start_recording[_with_devices_and_meeting]
        v
Rust start ──emit recording-starting {message}──> RecordingStateContext (status STARTING)
        |  capture mic + system, pipeline mixing/VAD, transcription workers
        └─emit recording-started {message,devices,workers}─> RecordingStateContext (RECORDING, polling 500ms)
                    |
                    |  transcript-update ──> TranscriptContext (buffer, IndexedDB)
                    |  speech-detected ──> TranscriptView
                    v
[Stop: UI | tray | shortcut]
        |  invoke stop_recording { args: { save_path } }
        v
Rust shutdown: emit recording-shutdown-progress
        (stopping_audio 20 → processing 40 → unloading 70 → finalizing 90 → complete 100)
        |  force flush, drain transcription (maks 10 menit), unload model, save audio
        ├─emit recording-stopped {message, folder_path, meeting_name} ─> useRecordingStop
        |     (tunggu transcription-complete [event mati] atau polling status 500ms, maks 60s;
        |      simpan ke SQLite via storageService)
        └─emit recording-stop-complete (true) ─> RecordingPostProcessingProvider → handleRecordingStop
                                              (dari tray tetap memicu alur yang sama)
```

Cleanup: listener `unlisten` saat unmount; polling dihentikan saat state berhenti; `stopInProgressRef` mencegah stop ganda; `recordingStoppedDataRef` menutup race antara `recording-stopped` dan `recording-stop-complete`.

---

## 6. Perbedaan Desktop vs Web

| Kemampuan | Desktop (Tauri) | Browser |
|---|---|---|
| Microphone | Native capture | `getUserMedia` (butuh izin + secure context) |
| System/tab audio | Native capture (platform-specific) | `getDisplayMedia` audio **hanya Chromium**; Firefox/Safari tidak memberi audio track |
| Mixing | Pipeline Rust | Web Audio graph (mix bus) |
| File audio | Rust saver, MP4/WAV | `MediaRecorder` (WebM/Opus di Chromium, MP4/AAC di Safari) |
| STT | Whisper/Parakeet native | PCM 16 kHz → backend lokal (FastAPI → whisper server) atau WASM (belum) |
| VAD | Silero native | Silero via ONNX (belum ditambah) / RMS gate dulu |
| Persistence | SQLite + folder file | IndexedDB + OPFS (rancangan) |
| State | Polling command Tauri | Event lokal adapter browser |
| Tray | Ya | Tidak ada |
| Checkpoint | `.checkpoints` file | OPFS chunk (rancangan) |
| Dialog file | Native | `<input type="file">` |
| Batas | – | Tab harus tetap terbuka, kuota storage, HTTPS/localhost |

Browser **tidak** diasumsikan punya system audio seperti desktop.

---

## 7. Desain Migrasi RecordingPort

```ts
interface RecordingPort {
  start(options?: RecordingStartOptions): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(savePath: string): Promise<StopOutcome>;
  getState(): Promise<RecordingState>;
  hasAudioCheckpoints(folder: string): Promise<boolean>;
  recoverAudioFromCheckpoints(folder: string, sampleRate: number): Promise<AudioRecoveryStatus>;
  cleanupCheckpoints(folder: string): Promise<void>;
  onRecordingStarting(cb: () => void): Promise<UnlistenFn>;
  onRecordingStarted(cb: () => void): Promise<UnlistenFn>;
  onRecordingStopped(cb: (payload: RecordingStoppedPayload) => void): Promise<UnlistenFn>;
  onRecordingPaused(cb: () => void): Promise<UnlistenFn>;
  onRecordingResumed(cb: () => void): Promise<UnlistenFn>;
  onShutdownProgress(cb: (payload: { stage: string; message: string; progress: number }) => void): Promise<UnlistenFn>;
  onMicDeviceSwitched(cb: (payload: MicDevicePayload) => void): Promise<UnlistenFn>;
  onMicUnavailable(cb: () => void): Promise<UnlistenFn>;
  onMicSwapFailed(cb: (payload: MicSwapFailedPayload) => void): Promise<UnlistenFn>;
  onMicRecoveryExhausted(cb: (payload: MicDevicePayload) => void): Promise<UnlistenFn>;
  onLinuxAudioNotice(cb: (payload: { error: boolean; message: string }) => void): Promise<UnlistenFn>;
  onStopComplete(cb: (callApi: boolean) => void): Promise<UnlistenFn>;
}
```

- **Tauri adapter:** pass-through persis dari command/event di atas; tidak ada perubahan payload; error diteruskan apa adanya.
- **Browser adapter:** implementasi lokal dengan `EventTarget`/emitter; `getState` dari engine browser; `stop` mengembalikan `StopOutcome` lokal.
- **Prinsip:** jangan migrasikan consumer sebelum seluruh event yang mereka butuhkan ada di port; jangan hapus implementasi lama sampai adapter Tauri tervalidasi smoke test.

---

## 8. Desain Browser Recording (ringkas)

```text
getUserMedia(mic) ─┐
getDisplayMedia(tab/system, audio) ─┤ (Chromium saja)
                                   v
                       AudioContext mix bus
                        ├── MediaStreamDestination ── MediaRecorder ── file (WebM/Opus)
                        └── AudioWorklet (Float32 PCM)
                                v
                        Worker: resample 16 kHz mono → VAD (RMS dulu, Silero nanti)
                                v
                        WAV chunks → WebSocket STT (FastAPI lokal → Whisper /inference)
                                v
                        transcript events lokal → TranscriptContext
```

- **MediaRecorder** untuk file; **AudioWorklet** untuk PCM (bukan `ScriptProcessorNode` kecuali fallback).
- **Backend STT:** targetnya `server/` FastAPI baru yang disetujui (rencana proyek). `backend/` adalah arsip legacy yang tidak didukung (`AGENTS.md`); Whisper server legacy hanya boleh dipakai sebagai engine inferensi lokal jika eksplisit disetujui. Jangan membangun fitur web di atasnya tanpa keputusan itu.
- **WebSocket:** reconnect/backoff, antrean chunk, backpressure, batalkan saat stop; server wajib menambahkan auth/limit karena Whisper server tidak berautentikasi.
- **Cleanup:** `track.stop()` semua stream, disconnect node, tutup `AudioContext`, revoke object URL, tutup WebSocket, flush worklet.
- **Event lifecycle:** `recording-starting` → `recording-started` → progress → `recording-stopped` → `recording-stop-complete`; error lokal memicu jalur error yang sama dengan desktop.
- **Jangan** menjanjikan system audio di Firefox/Safari; tampilkan pesan eksplisit.

---

## 9. Dependency dan Environment

### 9.1 Bun (Windows) — belum terpasang
- **GUI:** unduh `bun-windows-x64.zip` dari GitHub Releases `oven-sh/bun`, ekstrak ke `%USERPROFILE%\.bun\bin`, tambahkan folder itu ke `Path` lewat *System Properties → Environment Variables*, buka terminal baru, jalankan `bun --version`.
- **Terminal:** `winget install Oven-sh.Bun`, `npm install -g bun`, atau `powershell -c "irm bun.sh/install.ps1 | iex"`.
- Instalasi hanya dilakukan setelah persetujuan pengguna.

### 9.2 Desktop runtime
| Komponen | Status | Cara GUI |
|---|---|---|
| Rust | Tidak ada | `rustup-init.exe` dari rust-lang.org |
| MSVC Build Tools | Tidak ada | Visual Studio Installer → "Desktop development with C++" |
| CMake | Tidak ada | Installer cmake.org (centang "Add to PATH") |
| WebView2 | Ada | – |
| Node/pnpm | Ada | – |
| Sidecar `llama-helper` | Belum di-stage | `cargo build -p llama-helper` lalu copy ke `frontend/src-tauri/binaries/llama-helper-<target>.exe` |
| Submodule `backend/whisper.cpp` (legacy backend) | Kosong | Tidak diperlukan untuk build Tauri (memakai `whisper-rs` dari crates.io); hanya untuk menjalankan Whisper server legacy |

---

## 10. Risiko dan Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Regresi desktop saat memindah recording ke port | Recording mati / chunk hilang | Adapter pass-through, test kontrak, smoke test wajib sebelum merge |
| Race start/stop ganda (UI + tray) | File ganda / state desync | `stopInProgressRef`, admission guard Rust, test shutdown |
| Listener bocor saat unmount sebelum `await` | Event ganda | Flag `cancelled`/`disposed` + release unlisten terlambat |
| Payload event berbeda | UI kehilangan info | Kontrak event table §4.1 + test payload |
| Event error tidak dikonsumsi | Pengguna tidak tahu gagal | Putuskan konsumsi `recording-error` sebelum migrasi |
| Browser tanpa system audio | Ekspektasi salah | Deteksi capability + pesan eksplisit, mic-only fallback |
| Backpressure STT | Chunk hilang / lag | Antrean + drop policy eksplisit + metrik |
| Storage browser dibersihkan | Kehilangan rekaman | OPFS + `navigator.storage.persist()` + checkpoint |
| Bun test belum jalan | Bug tak terdeteksi | Gate NO-GO sampai Bun terpasang dan suite hijau |
| Tanpa smoke test desktop | Klaim kompatibilitas palsu | Gate NO-GO sampai desktop diuji |

---

## 11. Test Plan

**Sebelum implementasi (gate):**
1. Pasang Bun; jalankan seluruh suite Bun yang ada (`bun test`), catat kegagalan.
2. Pasang Rust/MSVC/CMake; `pnpm install --frozen-lockfile`; `cargo build -p llama-helper`; copy sidecar ke `frontend/src-tauri/binaries/llama-helper-<target>.exe`; lalu `pnpm run tauri:dev`; smoke test start/stop/pause/resume, mic hot-swap, tray stop, checkpoint recovery.
3. Setujui kontrak RecordingPort final (§7) dan putuskan drift §4.3.

**Saat implementasi:**
- Unit: `recordingService` (fake bridge), `RecordingStateContext` (event → state), `useRecordingStop` (urutan stop → transcription-complete atau polling → save), `useRecordingStart` (device resolution), `RecordingControls`.
- Integrasi: shutdown ordering, double-stop, listener cleanup, tray event.
- Kontrak: seluruh command/event RecordingPort di Node contract test.
- Browser: getUserMedia, getDisplayMedia (Chromium), MediaRecorder mime, AudioWorklet PCM, WebSocket reconnect/cancel, cleanup, quota.
- Desktop: smoke checklist yang sama seperti gate.

---

## 12. Keputusan GO / NO-GO

**NO-GO** untuk implementasi Recording Service sekarang.

Alasan:
1. Bun tidak tersedia → suite Bun belum pernah hijau.
2. Rust/MSVC/CMake tidak tersedia → tidak ada smoke test desktop.
3. Kontrak RecordingPort belum disetujui; masih ada drift event/payload (§4.3).
4. Risiko regresi desktop tinggi dan belum ada bukti runtime.

**GO bersyarat** setelah:
- Bun terpasang dan seluruh test Bun hijau (atau kegagalan terdokumentasi dan diperbaiki),
- desktop dapat di-build dan smoke test recording lulus,
- drift kontrak diputuskan (perbaiki atau nyatakan legacy),
- RecordingPort §7 disetujui.

Urutan implementasi yang disarankan setelah gate: (1) Tauri adapter pass-through + test kontrak, (2) regresi desktop, (3) browser adapter bertahap (mic → MediaRecorder → PCM/STT → system audio Chromium → VAD), (4) baru hapus jalur lama setelah tervalidasi.
