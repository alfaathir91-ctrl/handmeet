# HandMeet Post-Smoke-Test Hardening & Final Desktop Acceptance

**Status:** audit dan persiapan test. Tidak ada implementasi, tidak ada perubahan source, tidak ada commit/push.
**Basis bukti:** kode pada `029c642`–`50b6961`, log runtime smoke test 2026-12-22, dan inspeksi Rust read-only.

---

## 1. Root Cause: Duplicate Start

### Jalur start yang ditemukan

| Jalur | File | Guard saat ini |
|---|---|---|
| Tombol Start di `RecordingControls` | `components/RecordingControls.tsx:91-145` → prop `onRecordingStart` | `isStarting` (state lokal) + `isStartingRecording` dari context |
| `handleRecordingStart` (dipanggil tombol) | `hooks/useRecordingStart.ts:119-208` | `isStartingRef` (ref sinkron) |
| Auto-start dari `sessionStorage.autoStartRecording` | `hooks/useRecordingStart.ts:211-306` | `isAutoStarting` (state React) |
| Event `start-recording-from-sidebar` | `hooks/useRecordingStart.ts:309-399` | `isAutoStarting` (state React) |
| Trigger sidebar | `components/Sidebar/SidebarProvider.tsx:170-187` | Tidak ada penonaktifan saat start |
| Guard backend | `frontend/src-tauri/src/lib.rs:479-532` | `is_recording()` Rust (penolakan terakhir) |

### Bukti log

```
20:38:22.660 Failed to start recording via tauri command: Recording already in progress  (lib.rs:532)
20:38:22.696 Recording started successfully via tauri command                    (lib.rs:511)
```

Dua invokasi `start_recording_with_devices_and_meeting` terjadi dalam jendela 36 ms. Satu ditolak guard Rust, satu berhasil. Ketiga jalur frontend memang sudah menangani error `already in progress` secara eksplisit (`useRecordingStart.ts:185,272,370`), yang menunjukkan race ini sudah diketahui.

### Kesimpulan

**Root cause:** tidak ada satu guard sinkron yang dipakai bersama oleh ketiga entry point. `isStartingRef` hanya melindungi jalur tombol; dua jalur lainnya memakai `isAutoStarting` yang merupakan state React, sehingga dua pemicu dalam tick yang sama dapat sama-sama melihat nilai lama dan lolos.

**Batas bukti:** log tidak mencatat jalur mana yang memicu kedua panggilan, jadi pasangan persisnya (tombol+auto, auto+sidebar, atau sidebar dobel) tidak dapat dibuktikan dari log ini.

**Rekomendasi:** satukan semua entry point lewat satu fungsi start dengan ref in-flight (atau antrean promise), nonaktifkan tombol sidebar selama start, dan pertahankan guard Rust sebagai lapisan terakhir.

---

## 2. Recording Error Contract

| Aspek | Temuan |
|---|---|
| Producer | `frontend/src-tauri/src/audio/recording_commands.rs:540,754` → `app.emit("recording-error", error.user_message())` |
| Payload | `String` (pesan error user-facing) |
| Listener frontend | **Tidak ada** (grep seluruh `frontend/src`: 0) |
| UI error handling | Tidak ada; error start/stop native bisa tidak pernah terlihat |
| Cleanup | Tidak relevan karena belum ada listener |
| Race | Event di-emit dari command start/stop; listener harus terpasang sejak app mount agar tidak tertinggal |

**Rekomendasi (kompatibel desktop + web):** tambahkan `recording.onError(cb)` ke `RecordingPort` (Tauri: `subscribe<string>('recording-error')`; web: emitter lokal). Konsumsi di `RecordingStateContext` dengan guard `cancelled` + `toast.error`, dan set status `ERROR`. Ini murni penambahan listener; tidak mengubah kontrak yang ada.

---

## 3. System Audio Test Plan

### Implementasi yang aktif

- Jalur recording utama: `recording_commands.rs:506-547` me-resolve device output lalu `manager.start_recording(microphone_device, system_device, auto_save)`; pipeline di `audio/pipeline.rs:1255-1277`; fallback mixer FFmpeg di `audio/ffmpeg_mixer.rs:346-369`.
- Command monitoring terpisah (`system_audio_commands.rs`) memakai `capture/system.rs`, yang pada **non-macOS** berhenti dengan `"System audio capture not yet implemented for this platform"` (`capture/system.rs:106-110`). Ini bukan jalur recording utama.
- Frontend: output device muncul di `DeviceSelection`, preferensi disimpan di `RecordingSettings`, dan `selectedDevices.systemDevice` dikirim saat start.

### Checklist manual

- [ ] Mainkan audio non-sensitif (musik/tone) melalui speaker.
- [ ] Buka device settings; pastikan microphone dan output (Speakers Realtek) terdaftar.
- [ ] Pilih system device = Speakers; mic = Microphone.
- [ ] Mulai recording dengan mic + system audio (bukan mic-only).
- [ ] Putar audio 10 detik; stop.
- [ ] Verifikasi file tersimpan, durasi/size wajar, dan transcript.
- [ ] Dengarkan hasil untuk memastikan system audio ikut (dilakukan pengguna).
- [ ] Uji error: pilih device yang tidak tersedia → error jelas, tidak crash.
- [ ] Uji Bluetooth/headset bila ada.

**Risiko:** loopback Windows bergantung pada device output terpilih; perangkat Bluetooth bisa berbeda; permission screen-capture hanya relevan di macOS.

---

## 4. Tray Test Plan

### Implementasi

- Inisialisasi: `tray.rs::create_tray` dipanggil dari `lib.rs` saat setup.
- Menu state-aware: `tray.rs:331-396` (Start / Pause / Resume / Stop, Open Main Window, Settings, Check for Updates, Quit).
- Handler: `tray.rs:40-54`; stop meng-emit `recording-stop-complete` (`tray.rs:95,193`).
- Window: close request menyembunyikan ke tray (`lib.rs:727`, bukti log 20:15:21); "Open Main Window" memfokuskan kembali.
- Start dari tray: `tray.rs:111-115` memakai `window.eval` + `sessionStorage.autoStartRecording` + navigasi, **bukan** event `request-recording-toggle` (listener itu mati).

### Prosedur

- [ ] Tray muncul saat startup.
- [ ] Menu "Start Recording" dari tray → recording mulai, UI sinkron.
- [ ] Pause / Resume dari tray → state UI ikut berubah.
- [ ] Stop dari tray → finalization + save + post-processing berjalan.
- [ ] Close window → tersembunyi ke tray; "Open Main Window" memunculkannya.
- [ ] Quit dari tray → aplikasi benar-benar berhenti (tidak ada proses zombie).
- [ ] Start ganda dari tray + UI → hanya satu recording.

---

## 5. Crash Recovery Test Plan

### Implementasi

- Checkpoint audio ditulis oleh `audio/incremental_saver.rs` selama recording (`has_audio_checkpoints`, `recover_audio_from_checkpoints`, `cleanup_checkpoints`).
- Metadata/transcript sementara di IndexedDB (`services/indexedDBService.ts`), dipulihkan oleh `hooks/useTranscriptRecovery.ts` dan dialog `components/TranscriptRecovery`.
- Stop normal menggabungkan checkpoint (`Merging 5 checkpoints into final audio file...` pada smoke test).

### Skenario terisolasi (disposable)

**Prasyarat:** backup data uji, tidak ada rekaman penting aktif, dan **persetujuan pengguna**. Proses kill **tidak** dilakukan otomatis.

- [ ] Buat rekaman uji singkat non-sensitif (10–20 detik).
- [ ] Selama recording, kill `meetily.exe` secara paksa (dilakukan pengguna atau dengan izin eksplisit).
- [ ] Relaunch aplikasi.
- [ ] Verifikasi dialog recovery muncul dengan meeting yang benar.
- [ ] Recover; verifikasi file audio hasil gabungan dan transcript tersimpan.
- [ ] Verifikasi `.checkpoints` dibersihkan setelah recovery sukses.
- [ ] Verifikasi data pengguna lain tidak tersentuh.

**Risiko:** kehilangan rekaman sesi uji; kegagalan merge jika checkpoint korup; perubahan DB hanya untuk meeting uji.

---

## 6. Summary Download Diagnosis

### Bukti

| Aspek | Temuan |
|---|---|
| Model URL | `https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf` (`summary_engine/models.rs:172`), ukuran ±1221 MiB |
| Implementasi | `model_manager.rs:462-744` — reqwest streaming, resume via `Range` (462–508), timeout 1 jam, progress callback |
| Retry | Manual lewat tombol "Try Again"; tiap percobaan melanjutkan dari partial file |
| Partial cleanup | Partial **disengaja dipertahankan** untuk resume (`:566-568`); file invalid dihapus setelah validasi gagal (`:737`) |
| Integrity validation | Validasi GGUF setelah unduhan penuh (`validate_gguf_file`, `:734-744`), bukan SHA-256 |
| Error reporting | Dikategorikan timeout/connect/"Download error" (`:626-634`), status model `Error` agar UI menampilkan retry |
| Observed | `UnexpectedEof / IncompleteBody` berulang pada ±500–675 MB dari HuggingFace |

### Diagnosis

Kegagalan konsisten dengan **koneksi/body stream terputus** dari host unduhan, bukan bug logika aplikasi: resume berjalan (ukuran partial terus naik antar percobaan), file partial dipertahankan, dan error dilaporkan. Belum ada bukti server atau provider yang salah.

### Rekomendasi

- Tambahkan retry otomatis dengan backoff (bukan hanya manual) untuk error body/timeout.
- Tambahkan verifikasi SHA-256 GGUF bila hash resmi tersedia (jangan mengunduh dari sumber tak terverifikasi).
- Tampilkan byte tersisa dan estimasi; tawarkan model lebih kecil (Gemma 1B) bila jaringan lambat.
- Jangan mengganti provider atau mirror tanpa keputusan eksplisit.

---

## 7. Prioritized Fixes

| Prioritas | Item | Alasan |
|---|---|---|
| P0 | Guard start tunggal (ref/promise) untuk semua entry point | Mencegah error "already in progress" dan state ganda |
| P0 | Konsumsi `recording-error` di UI + port | Error recording saat ini tak terlihat |
| P1 | Uji system audio (mic+system) di Windows | Belum terbukti |
| P1 | Uji tray start/pause/resume/stop/quit | Belum terbukti |
| P1 | Uji crash recovery | Belum terbukti |
| P1 | Retry otomatis + SHA GGUF untuk unduhan summary | IncompleteBody berulang |
| P2 | Rekonsiliasi event mati (`request-recording-toggle`, `chunk-drop-warning`, `transcription-complete`, `transcript-error`) | Kontrak membingungkan |
| P2 | `timeout-minutes` per step di CI | Mencegah hang |

---

## 8. Acceptance Criteria untuk Desktop Recording Service

Recording Service hanya boleh **GO** jika seluruh kriteria ini terbukti:

1. `bun test --isolate` hijau di Windows (suite penuh).
2. Windows Desktop CI hijau penuh dan artifact dihasilkan.
3. Manual smoke test lulus untuk: startup, mic recording, **system audio**, pause/resume, stop/finalization, transcription, **summary**, **crash recovery**, **tray start/stop/quit**.
4. Tidak ada start ganda; `recording-error` ditampilkan ke pengguna.
5. Tidak ada regresi perilaku desktop; semua event kontrak terdokumentasi (dikonsumsi atau ditandai legacy).
6. `RecordingPort` final direview independen dan disetujui.
7. Tidak ada klaim PASS tanpa bukti log/file/hash yang dapat direproduksi.

**Status saat ini:** kriteria 1 dan 2 terpenuhi; 3 sebagian (system audio, summary, recovery, tray belum); 4 belum; 5 belum; 6 belum. Karena itu Recording Service belum GO.
