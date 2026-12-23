# HandMeet Web — Baseline Report (Fase 0)

**Tanggal:** 2026-12-21
**Repository:** `handmeet-main/` (Meetily v0.5.1, MIT)
**Scope:** Baseline, lisensi, guardrails. Tidak ada source code yang diubah.
**Status:** Fase 0 selesai untuk pemeriksaan statis. Build/test dinamis belum dapat dijalankan di environment ini (lihat §10).

---

## 1. Kondisi Repository

| Item | Kondisi |
|---|---|
| Git checkout | **Tidak ada** `.git` di workspace maupun di folder repo; tidak ada baseline commit/diff |
| Struktur | `frontend/` (aplikasi Tauri + Next.js), `backend/` (arsip legacy), `llama-helper/` (sidecar), `scripts/`, `docs/`, `.github/` |
| `frontend/node_modules` | Tidak ada |
| `frontend/.next`, `frontend/out` | Tidak ada |
| `frontend/src-tauri/target` | Tidak ada |
| `frontend/src-tauri/binaries` | Tidak ada (sidecar `llama-helper`/`ffmpeg` belum di-stage) |
| `server/` (HandMeet Web) | Belum ada saat baseline; dibuat pada Fase 3 |
| Ukuran | `frontend` 10.6 MB, `frontend/src-tauri` 4.6 MB, `backend` 0.8 MB, `docs` 33.1 MB |
| Submodule | `backend/whisper.cpp` ada sebagai direktori **kosong** (submodule belum di-init) |

Karena tidak ada metadata git, **backup atau inisialisasi version control harus dilakukan sebelum Fase 1** agar perubahan frontend bersama dapat dibandingkan dan dikembalikan.

---

## 2. Versi Environment dan Dependency Utama

### 2.1 Tool yang tersedia di mesin ini

| Tool | Versi |
|---|---|
| Node.js | **v24.23.0** |
| npm | **11.21.3** |
| git | **2.56.1.windows.2** |
| pnpm | **tidak tersedia di PATH** |
| Bun | **tidak tersedia** |
| Rust / cargo / rustc | **tidak tersedia** |
| Python | **tidak tersedia** (hanya alias stub Microsoft Store) |
| FFmpeg | **tidak tersedia** |
| Docker | **tidak tersedia** |
| Caddy | **tidak tersedia** |

### 2.2 Versi yang diharapkan proyek

| Sumber | Ketentuan |
|---|---|
| `AGENTS.md`, `docs/BUILDING.md` | **pnpm 9.15.9** |
| `frontend/pnpm-lock.yaml` | `lockfileVersion: '9.0'` |
| Root `Cargo.toml`, `frontend/src-tauri/Cargo.toml` | **Rust minimum 1.77**, edition 2021 |
| Test frontend | `bun:test` (14 dari 15 file), implisit `bun test` |

### 2.3 Versi dependency terkunci (pnpm lock)

| Package | Range | Terkunci |
|---|---|---|
| `next` | `^14.2.25` | **14.2.35** |
| `react` / `react-dom` | `^18.2.0` | **18.3.1** |
| `@tauri-apps/api` | `^2.6.0` | **2.11.0** |
| `@tauri-apps/cli` | `^2.1.0` | **2.11.1** |
| `@blocknote/core` | `0.36.0` | **0.36.0** |
| `tailwindcss` | `^3.4.1` | **3.4.19** |
| `typescript` | `^5.7.2` | **5.9.3** |

### 2.4 Versi Rust (Cargo.toml / Cargo.lock)

| Crate | Deklarasi | Terkunci |
|---|---|---|
| `tauri` | 2.6.2 | **2.11.1** |
| `tauri-build` | 2.3.0 | **2.6.1** |
| `whisper-rs` | 0.13.2 | 0.13.2 |
| `ort` (ONNX Runtime) | 2.0.0-rc.10 | 2.0.0-rc.10 |
| `sqlx` (SQLite) | 0.8 | 0.8.6 |
| `cpal` | 0.15.3 | 0.15.3 |
| `tokio` | 1.32.0 | 1.52.3 |
| `llama-cpp-2` (llama-helper) | `=0.1.146` | 0.1.146 |
| `tauri-plugin-fs` | 2.4.0 | 2.5.1 |

Catatan: `[patch.crates-io]` untuk `cpal` dan `esaxx-rs` dideklarasikan di `frontend/src-tauri/Cargo.toml`, tetapi Cargo hanya menghormati `[patch]` di manifest workspace root; `Cargo.lock` menunjukkan keduanya masih dari crates.io. Ini temuan audit, **tidak diubah** pada Fase 0.

---

## 3. Script Build, Test, dan Lint

Dari `frontend/package.json` (23 script):

| Kategori | Script |
|---|---|
| Web | `dev` (`next dev -p 3118`), `build` (`next build`), `export`, `start` |
| Desktop | `tauri`, `tauri:dev`, `tauri:build`, `tauri:dev:{cpu,cuda,vulkan,metal,coreml,openblas,hipblas}`, `tauri:build:{...}` |
| Lint | `lint` (`next lint`) |
| Test | **Tidak ada script test.** Test di `frontend/tests` memakai `bun:test` |

CI (`.github/workflows/`) tidak menjalankan lint/test; workflow build bersifat `workflow_dispatch` manual. `pr-main-check.yml` hanya memvalidasi format versi.

---

## 4. Hasil Pemeriksaan Baseline yang Dapat Dijalankan

Dijalankan tanpa instalasi dependency:

| Pemeriksaan | Hasil |
|---|---|
| `npm run` di `frontend/` | **Lulus** — 23 script terdaftar |
| Validasi JSON: `package.json`, `tsconfig.json`, `components.json`, `src-tauri/tauri.conf.json`, `src-tauri/tauri.windows.conf.json`, `src-tauri/config/backend_config.json` | **Lulus** (semua parse OK) |
| `node --check`: `next.config.js`, `postcss.config.js`, `tailwind.config.js`, `eslint.config.mjs`, `scripts/tauri-auto.js`, `scripts/auto-detect-gpu.js` | **Lulus** (semua sintaks OK) |
| `npm run lint` | **Gagal (exit 1)** — `next` belum terpasang |
| `npm run build` / `dev` | Tidak dijalankan — membutuhkan dependency |
| `bun test` | Tidak dijalankan — Bun tidak tersedia |
| `cargo check` / `cargo test` | Tidak dijalankan — Cargo tidak tersedia |
| Test Python | Tidak dijalankan — Python tidak tersedia |

Tidak ada test atau build yang diklaim lulus. Semua yang tidak dapat dijalankan tercatat di §10.

---

## 5. Lisensi dan Third-Party Notices

| Item | Kondisi |
|---|---|
| `LICENSE.md` | **MIT License, Copyright (c) 2024 Zackriya Solutions** — utuh, tidak diubah |
| File `NOTICE`, `COPYING`, atau LICENSE lain di repo | **Tidak ada** (hanya `LICENSE.md` root) |
| `backend/whisper-custom/server/httplib.h` | Header MIT tertanam: "Copyright (c) 2023 Yuji Hirose" |
| `backend/whisper-custom/server/server.cpp` | Tidak ada header lisensi |
| `backend/whisper.cpp` | Submodule kosong; lisensi upstream (MIT) tidak ada di checkout ini |
| Model Whisper/Parakeet/LLM | Bobot model punya ketentuan sendiri (Whisper MIT; Parakeet dan model LLM bervariasi) |

**Kewajiban untuk HandMeet:** `LICENSE.md` dan notice copyright asli harus tetap disertakan pada distribusi (MIT mensyaratkan notice disertakan pada salinan atau bagian substansial). `docs/THIRD_PARTY_NOTICES.md` belum ada dan harus dibuat pada fase rilis.

---

## 6. Inventaris `@tauri-apps/*`

**Ringkasan:** **69 file**, **111 import statement** (81 statis, 30 dinamis), **241 call site `invoke`**, **150 nama command berbeda**, **88 `listen`**, **4 `emit`** (semuanya event `model-config-updated`), **6 file memakai `plugin-store`**.

Modul yang dipakai: `api/core`, `api/event`, `api/app`, `api/path`, `plugin-store`, `plugin-os`, `plugin-updater`, `plugin-process`. Tidak ada `plugin-fs`, `plugin-notification`, `plugin-dialog`, atau `plugin-http` di `frontend/src`.

### 6.1 App routes (5)

- `frontend/src/app/layout.tsx`
- `frontend/src/app/meeting-details/page.tsx`
- `frontend/src/app/meeting-details/page-content.tsx`
- `frontend/src/app/settings/page.tsx`
- `frontend/src/app/feedback/page.tsx`

Catatan: `frontend/src/app/page.tsx` tidak mengimpor Tauri secara langsung; ia memakai komponen/context yang ada di daftar ini.

### 6.2 Contexts (6)

`contexts/ConfigContext.tsx`, `contexts/OllamaDownloadContext.tsx`, `contexts/OnboardingContext.tsx`, `contexts/RecordingPostProcessingProvider.tsx`, `contexts/RecordingStateContext.tsx`, `contexts/TranscriptContext.tsx`.

### 6.3 Services (5)

`services/configService.ts`, `services/recordingService.ts`, `services/storageService.ts`, `services/transcriptService.ts`, `services/updateService.ts`.

### 6.4 Hooks (16)

`hooks/useAudioPlayer.ts`, `hooks/useImportAudio.ts`, `hooks/useModalState.ts`, `hooks/usePaginatedTranscripts.ts`, `hooks/usePermissionCheck.ts`, `hooks/usePlatform.ts`, `hooks/useRecordingStart.ts`, `hooks/useRecordingStop.ts`, `hooks/useTranscriptionModels.ts`, `hooks/useTranscriptRecovery.ts`, `hooks/meeting-details/useCopyOperations.ts`, `hooks/meeting-details/useMeetingData.ts`, `hooks/meeting-details/useMeetingOperations.ts`, `hooks/meeting-details/useModelConfiguration.ts`, `hooks/meeting-details/useSummaryGeneration.ts`, `hooks/meeting-details/useTemplates.ts`.

### 6.5 Lib wrappers (7)

`lib/analytics.ts`, `lib/audioDevices.ts`, `lib/builtin-ai.ts`, `lib/parakeet.ts`, `lib/recordingNotification.tsx`, `lib/summary-language-preferences.ts`, `lib/whisper.ts`.

### 6.6 UI primitives / pure (2)

`components/Logo.tsx`, `components/shared/DownloadProgressToast.tsx`.

### 6.7 Feature components (28)

`components/About.tsx`, `components/AnalyticsConsentSwitch.tsx`, `components/AnalyticsProvider.tsx`, `components/AudioBackendSelector.tsx`, `components/BluetoothPlaybackWarning.tsx`, `components/BuiltInModelManager.tsx`, `components/ConsoleToggle.tsx`, `components/DatabaseImport/HomebrewDatabaseDetector.tsx`, `components/DatabaseImport/LegacyDatabaseImport.tsx`, `components/DeviceSelection.tsx`, `components/MeetingDetails/RetranscribeDialog.tsx`, `components/ModelSettingsModal.tsx`, `components/onboarding/OnboardingFlow.tsx`, `components/onboarding/steps/DownloadProgressStep.tsx`, `components/onboarding/steps/PermissionsStep.tsx`, `components/onboarding/steps/SetupOverviewStep.tsx`, `components/ParakeetModelManager.tsx`, `components/PermissionWarning.tsx`, `components/PreferenceSettings.tsx`, `components/RecordingControls.tsx`, `components/RecordingSettings.tsx`, `components/Sidebar/index.tsx`, `components/Sidebar/SidebarProvider.tsx`, `components/SummaryModelSettings.tsx`, `components/TranscriptSettings.tsx`, `components/TranscriptView.tsx`, `components/UpdateDialog.tsx`, `components/WhisperModelManager.tsx`.

### 6.8 File tersulit untuk dimigrasikan

| File | Beban Tauri |
|---|---|
| `contexts/OnboardingContext.tsx` | 22 invoke, 4 listen |
| `lib/analytics.ts` | 23 invoke, 10 dynamic `plugin-store` |
| `services/recordingService.ts` | 8 invoke, 11 listen |
| `components/ModelSettingsModal.tsx` | 17 invoke |
| `lib/whisper.ts` / `lib/parakeet.ts` | 13 invoke masing-masing |
| `components/RecordingControls.tsx` | 4 invoke, 3 listen, `appDataDir` |
| `contexts/ConfigContext.tsx` | 9 invoke, 1 listen |
| `hooks/meeting-details/useSummaryGeneration.ts` | 9 invoke |

### 6.9 Temuan penting

- 30 import Tauri bersifat **dinamis** (18 file) karena static export; adapter tidak boleh mengimpor modul desktop secara eager saat top-level.
- 3 call site `invoke` memakai nama command non-literal di `hooks/useRecordingStart.ts` (L88, L89, L107), sehingga jumlah 150 command adalah batas bawah.
- `frontend/tests/*` mem-mock specifier mentah `@tauri-apps/api/core`, `/event`, `/path`. Setelah adapter diperkenalkan, mock ini akan bypass kecuali adapter dibuat mockable atau test diperbarui.
- Deteksi platform tidak konsisten: `hooks/usePlatform.ts` memeriksa `__TAURI_INTERNALS__` (benar untuk Tauri v2), sedangkan `hooks/useRecordingStateSync.ts` memeriksa `__TAURI__` (tidak diekspos Tauri v2).

---

## 7. Risiko Regresi Desktop

| Risiko | File terdampak | Dampak | Mitigasi |
|---|---|---|---|
| Kontrak command/event berubah saat dipindah ke adapter | `services/recordingService.ts`, `transcriptService.ts`, contexts | Recording, transkrip, simpan meeting gagal | Salin nama command/event dan payload persis; smoke test setelah tiap batch |
| Import Tauri dihapus dari file yang masih dibutuhkan desktop | 69 file | Runtime crash di Tauri | Implementasi adapter `tauri` lengkap sebelum migrasi konsumen |
| `window.handleRecordingStop` / sessionStorage key hilang | `hooks/useRecordingStop.ts`, `src-tauri/src/tray.rs` | Tray tidak bisa menghentikan/menyimpan rekaman | Pertahankan global dan key yang di-eval Rust |
| `start-recording-from-sidebar` event berubah | `hooks/useRecordingStart.ts`, `SidebarProvider.tsx`, `layout.tsx` | Rekaman dari sidebar/tray gagal | Pertahankan nama event dan alur |
| Provider order berubah | `app/layout.tsx` | State recording/transcript rusak | Jangan ubah urutan provider di Fase 1–2 |
| Eager import modul Tauri | 18 file dynamic import | `next build` gagal (prerender) | Adapter web tidak boleh mengimpor modul Tauri; guard `typeof window` |
| IndexedDB dirutekan lewat adapter desktop | `services/indexedDBService.ts` | Recovery hilang | Biarkan IndexedDB langsung di browser |
| Perubahan `next.config.js` | `frontend/next.config.js` | Build Tauri gagal | Jangan ubah konfigurasi default |
| Upgrade dependency tidak sengaja | `package.json` | BlockNote/ProseMirror rusak | Freeze versi; dilarang upgrade di MVP |
| Perubahan `frontend/src-tauri/**` | Rust core | Desktop rusak total | Dilarang selama MVP |

**Gate wajib:** setiap fase harus lulus smoke test desktop (rekam → transkrip → stop → simpan → buka meeting → summary) sebelum dianggap selesai.

---

## 8. Kondisi Whisper Server

### 8.1 Bukti dan lokasi

- `backend/whisper-custom/server/server.cpp` (1170 baris), `httplib.h` (cpp-httplib 0.14.1), `CMakeLists.txt`, `README.md`, `public/index.html`.
- `backend/whisper.cpp/` **kosong** (submodule belum di-init). `.gitmodules` menunjuk `https://github.com/Zackriya-Solutions/whisper.cpp` branch `develop`.
- Build script menyalin `whisper-custom/server/*` ke `whisper.cpp/examples/server` sebelum build.

### 8.2 Cara kerja (dari source)

| Aspek | Fakta |
|---|---|
| Host/port default source | `127.0.0.1:8080`; Docker/entrypoint memakai `0.0.0.0:8178` |
| `POST /inference` | Batch transkripsi multipart field `file` (WAV; konversi ffmpeg hanya jika `--convert`). Response JSON/text/SRT/VTT/verbose JSON |
| `POST /stream` | **Bukan streaming sejati**: buffer float32 global, inferensi ulang seluruh buffer tiap ≥1000 ms, overlap 200 ms, mengulang teks |
| `POST /load` | Ganti model runtime; field `model` berisi path filesystem server |
| `GET /` | Halaman inline atau static `public/index.html` |
| Model | Default `models/ggml-base.en.bin`, dimuat saat startup |
| Diarization | Heuristik energi channel stereo kiri/kanan (`0`, `1`, `?`), bukan speaker identification; `/stream` mengabaikannya |
| TinyDiarize | `-tdrz`, butuh model `*-tdrz` |
| Concurrency | Satu `std::mutex` global → inferensi serial |
| Keamanan | Tanpa auth, CORS `*`, upload tanpa batas ukuran, `/load` menerima path arbitrer |

### 8.3 Blocker yang ditemukan

1. **Submodule kosong** → semua build (`Dockerfile.server-*`, `build_whisper.*`, `build-docker.sh`) gagal.
2. **Bug `--use-gpu`**: `entrypoint.sh` menambahkan flag yang tidak dikenal `server.cpp`; parser mencetak usage dan `exit(0)` → container GPU langsung berhenti.
3. Dockerfile langsung membangun server upstream, bukan `whisper-custom`, kecuali `build-docker.sh` dijalankan lebih dulu.
4. `--public` tidak diberikan di Docker, sehingga UI `public/index.html` tidak tersaji.
5. Compose `web-ui` menunjuk `./web` dan `./nginx.conf` yang tidak ada.
6. Tanpa auth/TLS dan inferensi serialisasi → cocok untuk lokal, bukan produksi publik.

### 8.4 Kesimpulan

`POST /inference` adalah API STT batch yang layak dipakai MVP **setelah** submodule di-init dan image dibangun. `/stream` belum cocok untuk live transcription berkualitas; HandMeet sebaiknya memakai `/inference` per segmen VAD/energi. Lisensi whisper.cpp (MIT) harus disertakan saat distribusi.

---

## 9. Masalah yang Harus Diselesaikan Sebelum Fase 1

1. **Toolchain:** pasang `pnpm@9.15.9`, Bun, Rust (≥1.77), dan Python 3.11+ (untuk fase backend), atau sediakan environment yang setara.
2. **Dependency:** jalankan `pnpm install --frozen-lockfile` di `frontend/` (belum boleh dilakukan pada Fase 0; perlu persetujuan karena mengubah environment).
3. **Version control/backup:** tidak ada `.git`; buat backup atau inisialisasi repo sebelum refactor.
4. **Baseline desktop:** build dan smoke test desktop belum dapat dijalankan; wajib dilakukan sebelum menyentuh shared frontend.
5. **Adapter contract:** bekukan nama command/event/payload Tauri yang dipakai 69 file; jangan menebak.
6. **Test mocking:** perbarui strategi test yang mem-mock `@tauri-apps/*` mentah agar tetap efektif setelah adapter.
7. **Deteksi platform:** satukan `__TAURI_INTERNALS__` vs `__TAURI__` di adapter.
8. **Whisper submodule:** init `backend/whisper.cpp` sebelum Fase 5; perbaiki flag `--use-gpu` di konfigurasi deploy (bukan di source yang dilindungi).
9. **Sidecar:** `frontend/src-tauri/binaries` belum ada; `llama-helper`/`ffmpeg` harus di-stage untuk build desktop.
10. **CI/test:** belum ada CI yang menjalankan lint/test; tambahkan nanti setelah baseline hijau.
11. **Metadata usang:** `"main": "electron/main.js"` di `package.json` menunjuk folder yang tidak ada.

---

## 10. Batasan dan Pemeriksaan yang Tidak Dapat Dijalankan

| Pemeriksaan | Alasan |
|---|---|
| `pnpm lint`, `pnpm build`, `pnpm dev` | `node_modules` tidak ada; pnpm tidak tersedia |
| `bun test` (15 file) | Bun tidak tersedia |
| `cargo check/test/clippy/fmt` | Rust toolchain tidak tersedia |
| `pnpm tauri:dev` (smoke desktop) | pnpm, Rust, dependency, dan sidecar binaries tidak tersedia |
| Test backend Python | Python belum ada; `server/` belum dibuat |
| `docker compose` whisper/Ollama | Docker tidak tersedia |
| Diff/rollback berbasis git | Repository bukan checkout git |

Semua hasil di atas berasal dari inspeksi statis dan perintah yang tersedia (Node/npm/git). Tidak ada klaim build atau test yang lulus selain yang tercantum di §4.

---

## 11. Ringkasan Fase 0

| Kriteria | Status |
|---|---|
| Struktur dan kondisi repository diperiksa | Selesai |
| Versi Node, package manager, Rust, dependency utama | Selesai (dengan catatan toolchain tidak lengkap) |
| Script build/test/lint | Selesai |
| Baseline check yang memungkinkan | Selesai: JSON valid, JS config valid, lint gagal karena dependency |
| LICENSE dan third-party notices | Selesai: MIT utuh; tidak ada NOTICE |
| Inventaris `@tauri-apps/*` | Selesai: 69 file, 111 import |
| Risiko regresi desktop | Selesai |
| Kondisi whisper-server | Selesai |
| `docs/WEB_BASELINE.md` dibuat | Selesai |

**Catatan lisensi:** `LICENSE.md` tidak diubah dan tetap MIT, Copyright (c) 2024 Zackriya Solutions.
