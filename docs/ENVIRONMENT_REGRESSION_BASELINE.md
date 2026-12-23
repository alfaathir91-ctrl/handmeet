# HandMeet — Environment Unblocking & Regression Baseline

**Tanggal:** 2026-12-21
**Workspace:** `C:\Users\elitebook\Downloads\handmeet-main\handmeet-main`
**Status:** environment belum lengkap. Tidak ada instalasi yang dilakukan. Tidak ada source aplikasi yang diubah.
**Keputusan:** **NO-GO** untuk Recording Service sampai kondisi di §5 terpenuhi.

---

## 1. Environment Audit

| Komponen | Status aktual | Versi yang dibutuhkan | Langkah instalasi GUI Windows |
|---|---|---|---|
| Bun | **Ada (1.5.0)** — dipasang via `winget install Oven-sh.Bun`; shim di user PATH | Bun 1.x stabil (repo memakai `@types/bun` 1.3.14 → 1.3.x) | Selesai. Shell lama perlu restart agar PATH baru terbaca. |
| Rust / Cargo / rustup | **Tidak ada** | Rust ≥ 1.77 ( `frontend/src-tauri/Cargo.toml` `rust-version = "1.77"`, edition 2021) | Unduh `rustup-init.exe` dari rust-lang.org → jalankan → pilih default host MSVC → selesai. |
| MSVC Build Tools | **Tidak ada** (`cl`/`link` tidak di PATH, `vswhere` tidak ada) | Visual Studio 2022 Build Tools, workload "Desktop development with C++" + Windows 10/11 SDK | Buka Visual Studio Installer → Modify/Install → centang "Desktop development with C++" → Install. |
| CMake | **Tidak ada** | CMake 3.24+ (disarankan; whisper-rs membutuhkan CMake modern) | Unduh installer cmake.org → saat instal centang "Add CMake to the system PATH" → Install. |
| WebView2 | **Ada** (159.0.4402.72) | Runtime WebView2 | Tidak perlu tindakan. |
| Node.js | **Ada** (v24.23.0) | Node 18+ | – |
| pnpm | **Ada** (9.15.9) | 9.15.9 | – |

Tidak ada instalasi yang dijalankan. Semua langkah di atas memerlukan persetujuan pengguna.

---

## 2. Test Readiness

Diperiksa di `frontend/` pada working tree yang sama:

| Pemeriksaan | Perintah | Hasil |
|---|---|---|
| Platform contract tests | `node tests/platform/platform-contract.test.mjs` | **LULUS** (exit 0, 24/24) |
| Node test lama | `node tests/lib/onboarding-summary-model.test.mjs` | **LULUS** (exit 0) |
| TypeScript check | `pnpm exec tsc --noEmit --incremental false` | **LULUS** (0 error) |
| Frontend build | `pnpm build` | **LULUS** (compiled successfully, static export 12/12) |
| Seluruh Bun test | `bun test` | **84/85 lulus, 1 gagal** — kegagalan hanya interferensi module cache antar file (lihat §2.1) |
| Seluruh Bun test (isolasi) | `bun test --isolate` | **LULUS 85/85** (exit 0, 19 file) |
| ESLint | `pnpm lint` | **TIDAK DIJALANKAN** — ESLint tidak terpasang |

### 2.1 Catatan suite Bun

- Dengan `--isolate` (mode isolasi modul resmi Bun), seluruh **85 test di 19 file lulus**.
- Tanpa `--isolate`, satu test `summary-generation` gagal ketika dijalankan bersama `meeting-details-refresh`: keduanya meng-mock modul yang sama (`mock.module`), dan Bun memakai satu module registry per proses. File yang sama lulus **16/16** saat dijalankan sendiri. Ini artefak harness, bukan bug produk.
- Perbaikan yang sudah dilakukan (tanpa mengubah assertion): `summary-generation`, `meeting-details-refresh`, `logo-doodle` kini menyuntikkan runtime Tauri yang benar (`window.__TAURI_INTERNALS__` + reset platform) dan menunggu rantai async `getPlatform → command` selesai. Test yang tersisa dengan pola `mock.module('@tauri-apps/*')` akan dimigrasikan ke fake platform pada batch berikutnya.

---

## 3. Desktop Regression Baseline

### 3.1 Audit konfigurasi build Tauri (`frontend/src-tauri/tauri.conf.json`)

| Item | Nilai |
|---|---|
| `productName` / `version` / `identifier` | `meetily` / `0.5.1` / `com.meetily.ai` |
| `build.frontendDist` | `../out` |
| `build.devUrl` | `http://localhost:3118` |
| `bundle.active` | `true` |
| `bundle.targets` | `deb`, `appimage`, `msi`, `nsis`, `app`, `dmg` |
| `bundle.resources` | `templates/*.json` (ada di `src-tauri/templates/`) |
| `bundle.externalBin` | `binaries/llama-helper`, `binaries/ffmpeg` |
| `bundle.createUpdaterArtifacts` | `true` |
| Icons | Lengkap di `src-tauri/icons/` |

`frontend/src-tauri/binaries/` **belum ada** (folder ini di-gitignore, `.gitignore:79`): baik `llama-helper` maupun `ffmpeg` belum di-stage. Tanpa keduanya, build/bundle Tauri tidak akan lengkap dan pemutaran/encoding audio serta summary lokal tidak akan berjalan.

`frontend/src-tauri/Cargo.toml` memakai `tauri 2.6.2`, `ffmpeg-sidecar` (git), dan `whisper-rs` dari crates.io. Submodule `backend/whisper.cpp` tidak dibutuhkan untuk build Tauri.

### 3.2 Urutan staging yang benar

1. `pnpm install --frozen-lockfile` (dari `frontend/`).
2. Build frontend: `pnpm build` (menghasilkan `frontend/out`) atau gunakan mode dev `devUrl`.
3. Dari root repo: `cargo build -p llama-helper` (debug) atau `--release`.
4. `rustc -vV` → ambil nilai `host:` (contoh `x86_64-pc-windows-msvc`).
5. Copy `target/debug/llama-helper.exe` → `frontend/src-tauri/binaries/llama-helper-<host>.exe`.
6. `ffmpeg` **tidak perlu di-stage manual**: `frontend/src-tauri/build.rs` memanggil `build/ffmpeg.rs`, yang mengunduh FFmpeg dari release `Zackriya-Solutions/ffmpeg-binaries` ke `binaries/ffmpeg-<target>.exe` saat `cargo build` pertama (butuh internet) lalu memverifikasinya dengan `ffmpeg -version`.
7. Baru jalankan `pnpm tauri:dev` (wrapper `scripts/tauri-auto.js` hanya mendeteksi GPU; ia **tidak** men-stage sidecar).

### 3.3 Build desktop dan smoke test

**BELUM DIJALANKAN** karena Rust, MSVC, dan CMake tidak tersedia. Checklist yang harus dijalankan setelah toolchain ada:

- [ ] `pnpm run tauri:dev` berhasil membuka aplikasi.
- [ ] Start microphone recording.
- [ ] Start microphone + system audio (jika didukung platform).
- [ ] Pause / resume.
- [ ] Stop recording; verifikasi file audio tersimpan dan dapat diputar.
- [ ] Verifikasi transcript muncul dan tersimpan.
- [ ] Verifikasi summary lokal (Ollama/whisper tersedia).
- [ ] Verifikasi shutdown menunggu seluruh chunk transkripsi.
- [ ] Verifikasi recovery checkpoint setelah kill paksa.
- [ ] Verifikasi tray start/stop.

Tidak ada klaim kompatibilitas desktop sampai checklist ini lulus.

---

## 4. Contract Reconciliation

Sumber: `docs/RECORDING_READINESS.md` §4 dan audit ulang Rust/frontend. **Tidak ada kontrak yang diubah** pada pekerjaan ini. Bagian 4.1 berfokus pada event recording; event non-recording yang dikonsumsi (`retranscription-*`, `import-*`, model download) tidak didaftar ulang di sini.

### 4.1 Event recording yang dipertahankan (aktif di Rust dan dikonsumsi)

`recording-starting`, `recording-started`, `recording-stopped`, `recording-paused`, `recording-resumed`, `recording-shutdown-progress`, `recording-stop-complete`, `mic-device-switched`, `mic-unavailable`, `mic-swap-failed`, `mic-recovery-exhausted`, `linux-audio-notice`, `speech-detected`, `audio-levels`, `transcript-update`, `transcription-error`.

### 4.2 Event legacy / mati

| Event | Status | Bukti |
|---|---|---|
| `transcription-complete` | Frontend listen; hanya kode lama yang emit | `useRecordingStop.ts:158`, `platform/tauri.ts:192`; `lib_old_complex.rs` |
| `transcript-error` | Frontend listen; hanya kode lama yang emit | `RecordingControls.tsx:260`, `platform/tauri.ts:196`; `lib_old_complex.rs:992` |
| `chunk-drop-warning` | Frontend listen; hanya kode lama yang emit | `useModalState.ts`; `lib_old_complex.rs:692` |
| `request-recording-toggle` | Frontend listen; tidak ada emitter | `app/layout.tsx:111`; tray memakai `window.eval` + `sessionStorage` |

### 4.3 Event Rust yang belum dikonsumsi frontend

| Event | Bukti | Catatan |
|---|---|---|
| `recording-error` | `recording_commands.rs:540,754` | Error recording bisa tidak terlihat pengguna |
| `recording-saved` | `recording_saver.rs:442` | Metadata simpan tidak dipakai |
| `system-audio-started` / `system-audio-stopped` | `system_audio_commands.rs:59,62` | Status system audio tidak ditampilkan |
| `transcript-chunk-loss-detected` | `transcription/worker.rs:385-393` | Kehilangan chunk tidak dilaporkan |
| `transcription-queue-complete` | `transcription/worker.rs:359` | Sinyal selesai yang aktif diabaikan |
| `transcription-warning` | `transcription/worker.rs:312,317` | Peringatan transkripsi tidak tampil |
| `transcription-progress` | `transcription/worker.rs:330` | Progress transkripsi tidak dipakai |
| `model-loading-started/completed/failed` | `whisper_engine/commands.rs:138,154,163` | Status loading model Whisper tidak dipakai |
| `parakeet-model-loading-started/completed/failed` | `parakeet_engine/commands.rs:83,99,108` | Status loading model Parakeet tidak dipakai |
| `database-initialized`, `first-launch-detected`, `import-warning` | `database/commands.rs:169,219`, `database/setup.rs:23`, `audio/import.rs:490` | Event app-wide tanpa konsumen frontend |

### 4.4 Keputusan (disetujui 2026-12-23: frontend dulu, Rust ditunda)

Tabel §4.2–§4.3 mencatat kondisi di 50b6961, sebelum keputusan ini diterapkan.

1. **Diintegrasikan:** `transcript-chunk-loss-detected` (`TranscriptsPort.onTranscriptChunkLoss`, toast global). `recording-error` (`RecordingPort.onError`, dari P0): pesan yang sama dari `linux-audio-notice` tidak tampil dua kali, dan UI memperingatkan bila penangkapan audio mati saat `is_recording` masih `true`.
2. **Listener dan method port dihapus:** `transcription-complete`, `transcript-error`, `chunk-drop-warning`, `request-recording-toggle`.
3. **Bukan pengganti:** `transcription-queue-complete` dikirim sebelum worker selesai. Penanda selesai adalah `recording-stopped`, karena `stop_recording` menunggu transkripsi lebih dulu.
4. **Diperbaiki:** `transcription-error` dengan `phase: active` tidak lagi menjalankan alur setelah stop, karena Rust tetap merekam.
5. **Tidak dipakai, tanpa perubahan kode:** `recording-saved`, `system-audio-*`, `transcription-warning`, `transcription-progress`, `transcription-queue-complete`, `model-loading-*`, `parakeet-model-loading-*`, `import-warning`.
6. **Ditunda (Rust):** hitung potongan yang gagal ditranskripsi sebagai hilang; laporkan kegagalan simpan audio lewat `recording-stopped`.

---

## 5. GO / NO-GO

**NO-GO** untuk Recording Service.

| Syarat GO | Status |
|---|---|
| Bun suite hijau | ⚠️ 85/85 dengan `bun test --isolate`; 84/85 tanpa isolasi karena interferensi module cache antar file |
| Desktop build berhasil | ❌ Rust/MSVC/CMake tidak tersedia |
| Desktop recording smoke test berhasil | ❌ Belum dijalankan |
| Drift kontrak diputuskan | ✅ Disetujui (§4.4); perbaikan Rust ditunda |
| RecordingPort final direview independen | ⚠️ Desain ada di `docs/RECORDING_READINESS.md`, belum final |

### Langkah pembuka yang dibutuhkan

1. Bun sudah terpasang; jalankan `bun test --isolate` dari `frontend/` (85/85) dan bersihkan interferensi `mock.module` yang tersisa.
2. Instal Rust, MSVC Build Tools, CMake (panduan §1).
3. Stage `llama-helper` dan `ffmpeg` (§3.2), lalu `pnpm run tauri:dev`.
4. Jalankan smoke test §3.3.
5. Setujui keputusan kontrak §4.4 dan finalisasi `RecordingPort`.
6. Baru Recording Service boleh direkomendasikan GO.

---

## 6. QC dan Audit Regresi Final

| Tahap QC | Hasil |
|---|---|
| 1. Audit source dan kontrak | Selesai (§1–§4) |
| 2. Verifikasi command/event | Selesai (lihat `docs/RECORDING_READINESS.md` §3–§4) |
| 3. Review lifecycle dan cleanup | Selesai (gate sebelumnya; tidak diubah) |
| 4. Review kompatibilitas desktop | Tidak dapat dibuktikan tanpa build/smoke test; dokumen menyatakannya |
| 5. Review desain browser | Selesai di gate sebelumnya |
| 6. Review independen | Subagent mereview dokumen ini |
| 7. Audit regresi final | Delta task ini hanya menambah `docs/ENVIRONMENT_REGRESSION_BASELINE.md`; working tree secara keseluruhan masih memuat perubahan batch sebelumnya (lihat `git status`). Tidak ada source aplikasi yang diubah oleh task ini, path terlarang bersih, lockfile tidak berubah (`84B4C577…94D1`), tanpa commit/push |

---

## 7. Referensi

- `docs/BUILDING.md` (sidecar, Windows dependencies)
- `docs/RECORDING_READINESS.md` (peta kontrak recording)
- `frontend/src-tauri/tauri.conf.json`
- `frontend/src-tauri/Cargo.toml`
- `frontend/package.json`
