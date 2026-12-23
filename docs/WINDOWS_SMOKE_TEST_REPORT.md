# HandMeet Windows Real-Device Smoke Test & Acceptance Audit

**Tanggal:** 2026-12-22
**Artifact:** `meetily-windows-x64-ci-50b69614e67c5c7b9127cf989d2cb56bbf101ff3-1` (id `17546113345`)
**Branch/commit:** `handmeet-web` / `50b69614e67c5c7b9127cf989d2cb56bbf101ff3`
**Verdict:** **ACCEPT WITH NOTES** — artifact valid; rekaman microphone, pause, stop, transkripsi, penyimpanan file, dan penggabungan checkpoint terbukti pada perangkat nyata. System audio, recovery setelah crash, tray, dan summary belum teruji. Recording Service belum mendapat GO penuh.

Legend: **TESTED** (benar-benar dijalankan), **STATIC** (hanya inspeksi source/config), **NOT TESTED** (belum), **USER ACTION** (butuh interaksi pengguna).

---

## 1. Artifact Integrity

**TESTED**

| Item | Hasil |
|---|---|
| ZIP size | 69.391.260 byte (sama dengan API) |
| ZIP SHA-256 | `84AF1D06BCEE72FFE3CE11C26A205BDB38A59ED771523F4E0788E144CBE1B5CB` |
| Central directory | valid, 15 entry, ekstraksi berhasil |
| Path traversal | tidak ada |
| Zero-byte file | tidak ada |
| Asal commit | API artifact: `workflow_run.head_sha = 50b69614…ff3`, branch `handmeet-web` → **cocok** |
| PE header | 6 binary valid `MZ`/`PE`, machine `0x8664` (x64) |
| ONNX hash | `onnxruntime.dll` `579B6364…11559`, providers `BA00EA1E…0B93` → cocok dengan `build/onnxruntime.rs` |

**Isi artifact:** `meetily.exe` (43,5 MB), `ffmpeg.exe` (99,2 MB), `llama-helper.exe` (3,85 MB), `onnxruntime.dll`, `onnxruntime_providers_shared.dll`, `DirectML.dll`, `onnxruntime-LICENSE.txt`, `README-SMOKE-TEST.txt`, dan `templates/` (6 template + README).

Tidak ada binary yang dieksekusi pada tahap ini.

---

## 2. Environment Compatibility

**TESTED (read-only)**

| Komponen | Nilai |
|---|---|
| OS | Windows 11 Pro 10.0.26300 (64-bit) |
| CPU | AMD Ryzen 3 PRO 4450U, 4 core / 8 thread, x64 |
| Sound device | AMD High Definition Audio (OK), Realtek High Definition Audio (OK) |
| Audio endpoint | Speakers (Realtek) OK, Microphone (Realtek) OK |
| Izin microphone | ConsentStore = `Allow` |
| WebView2 | 159.0.4402.72 |
| VC++ x64 runtime | v14.50.35719.00 (terpasang) |
| Disk bebas C: | ±9 GB (cukup untuk artifact ±280 MB) |

Tidak ada pengaturan audio atau permission yang diubah.

**Risiko dependency runtime yang belum terbukti:** artifact tidak memuat `WebView2Loader.dll`; diasumsikan Tauri 2 memakai WebView2 runtime sistem (ada). `DirectML.dll` disertakan; provider ONNX lain tidak.

---

## 3. Static Application Audit

**STATIC** — dipetakan dari source; tidak ada eksekusi.

| Fitur | Implementasi | Bukti | Status |
|---|---|---|---|
| Startup configuration | `lib.rs` setup: DB, ONNX init, tray, notification | `frontend/src-tauri/src/lib.rs` | STATIC |
| Tauri configuration | `tauri.conf.json`, `tauri.windows.conf.json`, capabilities | `frontend/src-tauri/` | STATIC |
| Audio initialization | `recording_commands::start_recording*` | `audio/recording_commands.rs:430,654` | STATIC |
| Device enumeration | `get_audio_devices`, `list_audio_devices` | `lib.rs:461`; `audio/devices/` | STATIC |
| Microphone permissions | `trigger_microphone_permission`, `audio/permissions.rs` | `lib.rs:467` | STATIC |
| System audio capture | `audio/capture/system.rs`, platform modules | `audio/capture/` | STATIC |
| Recording lifecycle | start/stop/pause/resume, shutdown drain | `recording_commands.rs:862,1284,1316,1350` | STATIC |
| Transcription init | whisper/parakeet engine | `whisper_engine/`, `parakeet_engine/` | STATIC |
| Summary pipeline | `summary/` + sidecar `llama-helper` | `summary/summary_engine/sidecar.rs` | STATIC |
| Error handling | `recording-error` di-emit tetapi **tidak dikonsumsi frontend** | `recording_commands.rs:540,754` | STATIC (gap) |
| Recovery | checkpoint `incremental_saver` + `useTranscriptRecovery` | `audio/incremental_saver.rs` | STATIC |
| Tray | start/stop, `window.eval`, `recording-stop-complete` | `tray.rs:95,113-114,193` | STATIC |

Gap kontrak yang tercatat: `recording-error`, `recording-saved`, `system-audio-*`, `transcript-chunk-loss-detected` tidak dikonsumsi; `request-recording-toggle`, `chunk-drop-warning`, `transcription-complete`, `transcript-error` dikonsumsi tetapi tidak di-emit kode aktif.

---

## 4. Interactive Smoke Test

**TESTED SEBAGIAN / USER ACTION** — dijalankan pada mesin ini dengan persetujuan pengguna; bagian yang tersisa menunggu tindakan pengguna.

| # | Test | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Startup | App terbuka, tray/DB/log siap | Proses PID 26128 hidup, window "meetily" tampil, ONNX bundled terinisialisasi, DB dibuat, tray aktif | **PASS** |
| 2 | Microphone detection | Microphone terdeteksi | `list_audio_devices`: 2 device (mic + speaker); PnP: Microphone (Realtek) | **PASS** |
| 3 | Microphone recording | Rekaman tersimpan | Recording start 20:38:22, audio tersimpan | **PASS** |
| 4 | System audio capture | Audio sistem ikut terekam | belum diuji terpisah | NOT TESTED |
| 5 | Stop/finalization | File + transcript selesai | Stop 20:40:29–20:40:46, "ZERO transcript chunks lost" | **PASS** |
| 6 | Transcription | Transcript muncul/tersimpan | worker: queued=12 completed=12, failed=0; `transcripts.json` tersimpan | **PASS** |
| 7 | Summary | Ringkasan dibuat | Model summary gagal diunduh (network `IncompleteBody`) setelah retry | **BLOCKED** |
| 8 | Recovery | Checkpoint dipulihkan setelah kill | checkpoint digabung saat stop normal (5 checkpoint), tetapi crash recovery belum diuji | NOT TESTED |
| 9 | Tray | Start/stop dari tray | belum diuji | NOT TESTED |

**Bukti teknis (log & disk):**
- `Recording paused successfully` (20:40:28), `Recording stopped` (20:40:29), stop final (20:40:46).
- `transcription worker final summary queued=6 completed=6 ... failed=0`; `Transcription worker task completed queued=12 completed=12`.
- `Merging 5 checkpoints into final audio file...`
- `Recording saved successfully to: ...\Meeting 22_12_26_20_33_50_2026-12-22_13-38\audio.mp4`
- File: `audio.mp4` 2.457.385 byte, `metadata.json` 473 byte, `transcripts.json` 2.109 byte.
- Isi transkrip **tidak dibaca** untuk laporan ini.

Belum ada rekaman yang dibuat, disimpan, atau diunggah.

---

## 5. Bugs Discovered

- **SHOULD INVESTIGATE (observasi runtime):** pada 20:38:22 log mencatat `Failed to start recording via tauri command: Recording already in progress` lalu 36 ms kemudian `Recording started successfully`. Ini menunjukkan start dipanggil dua kali secara beruntun (mis. double click / dua jalur UI). Tidak ada data hilang, tetapi sebaiknya dicegah di UI.
- **SHOULD FIX (statis):** `recording-error` tidak ditampilkan ke pengguna.
- **NICE TO HAVE (statis):** listener mati (`request-recording-toggle`, `chunk-drop-warning`, `transcription-complete`, `transcript-error`); `transcription-queue-complete` diabaikan.
- **Bukan bug aplikasi:** unduhan model summary gagal tiga kali karena koneksi (`UnexpectedEof / IncompleteBody`).

---

## 6. Remaining Risks

| Tingkat | Risiko |
|---|---|
| BLOCKING (untuk Recording GO penuh) | System audio, tray, dan crash recovery belum diuji; summary terblokir model |
| SHOULD FIX | Start ganda memicu error "already in progress"; `recording-error` tidak terlihat pengguna |
| NICE TO HAVE | Sidecar/DLL resolution, WebView2Loader, CPU portability artifact, drift kontrak event |

---

## 7. Verdict

**ACCEPT WITH NOTES**

- Artifact: **DITERIMA** — integritas, asal commit, arsitektur, dan hash runtime terverifikasi.
- Environment: **KOMPATIBEL** (Windows 11 x64, mic + speaker, WebView2, VC++).
- Recording inti: **TERBUKTI** untuk mic → pause → stop → transkripsi → simpan file → gabung checkpoint pada perangkat nyata.
- Belum terbukti: **system audio, tray, crash recovery, summary** (summary terblokir unduhan model).
- Recording Service **belum mendapat GO penuh**; GO hanya setelah seluruh pengujian inti recording berhasil.

Langkah berikutnya: uji system audio, pause/resume eksplisit, tray start/stop, dan recovery setelah kill; summary dapat diuji setelah model berhasil diunduh.
