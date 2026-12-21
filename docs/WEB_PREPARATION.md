# HandMeet Web — Environment & Repository Preparation (Fase 0.5)

**Tanggal:** 2026-12-21
**Acuan:** `docs/WEB_BASELINE.md` (Fase 0), `AGENTS.md`, `docs/BUILDING.md`, `frontend/package.json`, `frontend/pnpm-lock.yaml`, `Cargo.toml`, `backend/requirements.txt`.
**Status:** panduan saja. Tidak ada dependency yang dipasang, submodule yang diinisialisasi, atau konfigurasi yang diubah.

---

## 1. Ringkasan Toolchain dan Versi yang Dibutuhkan

| Tool | Versi yang dibutuhkan | Wajib untuk | Dasar penentuan | Status di mesin ini |
|---|---|---|---|---|
| **Node.js** | ≥ 18.17 (minimum Next.js 14); disarankan **22 LTS**, versi terpasang 24.23.0 dapat dipakai | Frontend Next.js | Tidak ada `engines` di `package.json`; Next 14 mensyaratkan ≥18.17 | **Ada (24.23.0)** |
| **pnpm** | **9.15.9** (eksak) | Install & build frontend | `AGENTS.md`, `docs/BUILDING.md`, `lockfileVersion: 9.0` | **Tidak ada** |
| **Bun** | **1.3.x** (selaras `@types/bun 1.3.14`) | Menjalankan test `bun:test` | `frontend/package.json` devDependency, 14 test memakai `bun:test` | **Tidak ada** |
| **Rust + Cargo** | **stable ≥ 1.77** | Build desktop Tauri, sidecar `llama-helper` | `rust-version = "1.77"` di root `Cargo.toml` dan `frontend/src-tauri/Cargo.toml` | **Tidak ada** |
| **Python** | **3.12** (alternatif 3.11) | Backend HandMeet Web mulai Fase 2 | `backend/requirements.txt` (fastapi 0.115.9, pydantic 2.11.5, pandas 2.2.3) | **Tidak ada** |
| **Git** | Bawaan GitHub Desktop atau ≥ 2.40 | Version control | Repository belum punya `.git` | **Ada (2.56.1)** |
| **GitHub Desktop** | Terbaru | Commit/push tanpa terminal | Preferensi pengguna | **Tidak ada** |
| **CMake** | ≥ 3.22 | Build Tauri/Whisper | `docs/BUILDING.md` | **Tidak ada** |
| **Visual Studio Build Tools** | 2022, workload "Desktop development with C++" | Build Rust/Tauri di Windows | `docs/BUILDING.md` | **Tidak ada** |
| **FFmpeg** | Binary dari proyek Tauri | Rekaman desktop / konversi audio | `tauri.conf.json` (`externalBin`) | **Tidak ada** |
| **Ollama** | Terbaru | AI summary (Fase 6, opsional untuk dev awal) | Rencana MVP | **Tidak ada** |
| **Docker Desktop** | Terbaru | Whisper server & deploy (Fase 5/7) | Rencana MVP | **Tidak ada** |
| **Caddy** | 2.x | Reverse proxy/deploy (Fase 7) | Rencana MVP | **Tidak ada** |

Catatan:
- Versi Rust yang disarankan adalah **stable saat ini**, bukan tepat 1.77; `Cargo.lock` sudah menyelesaikan crate yang lebih baru (mis. `tauri 2.11.1`), jadi MSRV 1.77 adalah batas bawah, bukan target build yang diuji.
- Bun tidak dipakai untuk build; hanya untuk test. Jika Bun belum ada, Fase 1 tetap bisa dikerjakan, tetapi validasi test tertunda.
- Python belum dibutuhkan untuk Fase 1 (adapter frontend). Python baru diperlukan saat backend `server/` dibuat.

---

## 2. Bukti dari Repository

| Bukti | Lokasi | Implikasi |
|---|---|---|
| `packageManager` tidak dideklarasikan, `engines` tidak ada | `frontend/package.json` | pnpm harus dipasang manual sesuai 9.15.9 |
| Tanpa script `test` | `frontend/package.json` | test dijalankan dengan `bun test` dari `frontend/` |
| `lockfileVersion: '9.0'` | `frontend/pnpm-lock.yaml` | gunakan pnpm 9.x, jangan `npm install` |
| `rust-version = "1.77"` | `Cargo.toml`, `frontend/src-tauri/Cargo.toml` | Rust stable ≥ 1.77 |
| Prasyarat Node, Rust, pnpm, CMake, VS Build Tools | `docs/BUILDING.md` | instalasi desktop hanya lewat toolchain ini |
| `@types/bun 1.3.14` | `frontend/package.json` | Bun 1.3.x untuk test |
| Pinned Python legacy | `backend/requirements.txt` | Python 3.11/3.12 sebelum menjalankan backend legacy |
| Hanya variabel signing | `frontend/.env.example` | tidak ada konfigurasi API yang perlu diisi untuk Fase 1 |

---

## 3. Toolchain per Fase

| Fase | Tool minimum |
|---|---|
| Fase 1 — adapter skeleton | Node ≥18.17, pnpm 9.15.9 |
| Fase 2 — migrasi Tauri → adapter | Node, pnpm, Bun (test) |
| Fase 3 — backend FastAPI | Python 3.12, pnpm |
| Fase 4 — browser recording | Node, pnpm |
| Fase 5 — Whisper STT | Docker Desktop, Git + submodule whisper.cpp, CMake (jika build native), FFmpeg |
| Fase 6 — summary Ollama | Ollama, Python |
| Fase 7 — deploy | Docker Desktop, Caddy |

Untuk memulai Fase 1, **hanya Node dan pnpm yang benar-benar diperlukan**; toolchain desktop/Rust/Python dapat disiapkan paralel.

---

## 4. Strategi Paling Aman Menyiapkan Dependency Frontend

Urutan yang aman (belum dijalankan sekarang):

1. **Backup penuh** repository sebelum menyentuh dependency.
2. **Buat repository Git** melalui GitHub Desktop dan commit baseline (lihat §7).
3. **Pasang pnpm 9.15.9** (bukan versi lain).
4. Dari folder `frontend/`, jalankan `pnpm install --frozen-lockfile` **hanya setelah disetujui**.
   - `--frozen-lockfile` memastikan `pnpm-lock.yaml` tidak diubah dan dependency tidak di-upgrade.
5. Jika install gagal, **berhenti dan laporkan**; jangan hapus lockfile, jangan `pnpm update`, jangan beralih ke `npm install`.
6. Jalankan `pnpm lint`, `pnpm build`, lalu `bun test` sebagai validasi baseline.
7. Commit `pnpm-lock.yaml` yang tidak berubah.

**Jangan lakukan:**
- `npm install` (mengabaikan `pnpm-lock.yaml` dan membuat `package-lock.json`).
- `pnpm update` / mengubah range versi.
- Menghapus `node_modules` sebagai "solusi" tanpa instruksi.
- Meng-upgrade Next/React/BlockNote.

---

## 5. Submodule

Repository memiliki satu submodule:

```text
[submodule "backend/whisper.cpp"]
	path = backend/whisper.cpp
	url = https://github.com/Zackriya-Solutions/whisper.cpp
	branch = develop
```

Kondisi saat ini: `backend/whisper.cpp` ada sebagai direktori **kosong (0 entri)**. Submodule **tidak** diinisialisasi pada fase ini.

Cara inisialisasi nanti (Fase 5, setelah disetujui):

```bash
git submodule update --init --recursive backend/whisper.cpp
```

Catatan:
- Perintah ini membutuhkan terminal; GitHub Desktop tidak menyediakan UI inisialisasi submodule yang andal.
- Alternatif GUI tanpa terminal: unduh ZIP whisper.cpp dari GitHub lalu ekstrak ke folder tersebut. Ini tidak disarankan karena mencampur source hasil unduhan dengan mekanisme submodule.
- Jangan inisialisasi sekarang: akan mengubah isi repository dan menyentuh area `backend/` yang dilindungi.

---

## 6. File dan Folder yang Wajib Masuk Backup

**Backup pertama: salinan penuh folder repository** (termasuk hidden files). Ini paling aman karena belum ada Git.

| Prioritas | Path | Alasan |
|---|---|---|
| Wajib | seluruh `handmeet-main/` | Tidak ada `.git`; tidak ada rollback |
| Kritis | `frontend/src/**` | Seluruh UI dan logika bersama |
| Kritis | `frontend/src-tauri/**` | Core desktop + migrasi DB |
| Kritis | `frontend/package.json`, `frontend/pnpm-lock.yaml`, `frontend/next.config.js`, `frontend/tsconfig.json` | Reproducibility |
| Kritis | `Cargo.toml`, `Cargo.lock`, `frontend/src-tauri/Cargo.toml` | Toolchain Rust |
| Referensi | `backend/**`, `llama-helper/**`, `scripts/**`, `docs/**` | Arsip legacy dan dokumen |
| Konfigurasi | `.gitignore`, `.gitmodules`, `.github/**` | Aturan repo |
| Rahasia | `frontend/.env` (jika ada), file key signing | Jangan sampai hilang, **jangan** di-commit |

**Yang boleh dikecualikan dari ZIP backup** (dapat dibangun ulang): `frontend/node_modules/`, `frontend/.next/`, `frontend/out/`, `frontend/src-tauri/target/`, model `*.bin`/`*.gguf`, dan `frontend/src-tauri/binaries/`.

**Backup data pengguna di luar repository** (jika aplikasi desktop pernah dipakai): `%APPDATA%\com.meetily.ai\meeting_minutes.sqlite` dan folder rekaman. Ini bukan bagian source tetapi tidak dapat dibangun ulang.

Strategi disarankan 3-2-1: salinan kerja + ZIP di drive eksternal + repository GitHub privat.

---

## 7. Panduan Git/Version Control Melalui GitHub Desktop (Tanpa Terminal)

### 7.1 Instalasi
1. Unduh **GitHub Desktop** dari `desktop.github.com` (installer GUI Windows).
2. Jalankan installer, lalu buka aplikasi.
3. Sign in ke akun GitHub.
4. Buka **File → Options → Git** (atau **Preferences → Git**) dan isi Name serta Email jika belum ada. GitHub Desktop membawa Git sendiri; Git yang sudah terpasang tidak wajib dipakai.

### 7.2 Membuat repository dari folder yang sudah ada
1. **File → Add Local Repository…**
2. Pilih folder `C:\Users\elitebook\Downloads\handmeet-main\handmeet-main`.
3. Karena belum ada `.git`, GitHub Desktop akan menawarkan **"create a repository"**. Klik tautan itu.
4. Isi:
   - **Name:** `handmeet`
   - **Description:** `HandMeet Web — web meeting recorder and AI notes built on Meetily`
   - **Local path:** biarkan folder di atas
   - **Initialize with README:** **tidak dicentang** (README sudah ada)
   - **Git ignore:** **None** (`.gitignore` sudah ada)
   - **License:** **None** (`LICENSE.md` sudah ada dan tidak boleh diganti)
5. Klik **Create Repository**.

### 7.3 Commit baseline
1. Tab **Changes** menampilkan semua file. Periksa agar tidak ada `node_modules`, model, audio, atau `.env`.
2. Tulis summary: `chore: baseline Meetily v0.5.1`.
3. Klik **Commit to main**.

### 7.4 Publikasikan ke GitHub
1. Klik **Publish repository**.
2. Pilih **Private** (disarankan), centang **Keep this code private**.
3. Klik **Publish Repository**.

### 7.5 Membuat branch kerja
1. Klik menu **Branch → New branch**.
2. Nama: `handmeet-web`.
3. Klik **Create branch** dan pastikan branch aktif.

### 7.6 Alur kerja per fase
1. Sebelum mulai: pastikan branch `handmeet-web` aktif dan working tree bersih.
2. Setelah selesai: tinjau **Changes**, commit dengan pesan fase, lalu **Push origin**.
3. Jika ada kesalahan: gunakan **History → Revert** atau kembali ke commit sebelumnya via GUI. Jangan gunakan **Discard changes** pada file yang tidak dipahami.
4. Jangan commit: `frontend/src-tauri/binaries/`, model, audio, database, `.env`, atau folder `server/data/` (lihat §10).

### 7.7 Batasan GitHub Desktop
- Tidak menangani submodule (`backend/whisper.cpp`) dengan baik; inisialisasi nanti lewat terminal.
- Tidak bisa menggantikan terminal untuk beberapa installer (§8).
- Free plan GitHub: repository privat gratis, batas 100 MB per file dan saran < 1 GB per repo. Source ini jauh di bawah batas; model dan audio tidak boleh masuk.

---

## 8. Dependency yang Perlu Disiapkan (GUI-first)

| Dependency | Kapan | Cara GUI | Catatan |
|---|---|---|---|
| pnpm 9.15.9 | Sekarang | Unduh **standalone executable** `pnpm-win-x64.exe` dari GitHub releases pnpm, letakkan di `C:\Tools\pnpm\`, lalu tambahkan folder itu ke **PATH** via *System Properties → Environment Variables* | Alternatif `corepack enable` membutuhkan terminal |
| Bun 1.3.x | Sebelum test | Installer resmi jika tersedia; jika hanya script PowerShell, ini satu-satunya langkah yang membutuhkan terminal | Hanya untuk test; dapat ditunda |
| Rust + Cargo | Sebelum build desktop | Unduh `rustup-init.exe` dari rustup.rs dan jalankan (jendela console interaktif, tekan Enter untuk default) | Tambahkan komponen `rustfmt`, `clippy` bila diminta |
| Visual Studio Build Tools | Sebelum build desktop | Installer Microsoft, pilih workload **Desktop development with C++** | Wajib untuk linker MSVC |
| CMake | Sebelum build desktop | Installer MSI dari cmake.org, centang "Add CMake to PATH" | |
| Python 3.12 | Sebelum Fase 3 | Installer python.org, centang **Add python.exe to PATH** dan **py launcher** | Jangan pilih versi 3.13 untuk dependency legacy |
| GitHub Desktop | Sekarang | Installer GUI dari desktop.github.com | Menggantikan kebutuhan terminal Git |
| Ollama | Fase 6 | Installer Windows dari ollama.com | Opsional sampai summary dikerjakan |
| Docker Desktop | Fase 5/7 | Installer GUI dari docker.com | WSL2 diminta saat instalasi |
| FFmpeg | Sebelum build desktop | Unduh binary, letakkan di folder, tambahkan ke PATH via GUI | Nama file harus `ffmpeg-<target-triple>.exe` saat di-stage ke `src-tauri/binaries` |

Setelah install, **buka ulang aplikasi** agar PATH terbaca, lalu verifikasi dengan `node --version`, `pnpm --version`, `bun --version`, `rustc --version`, `python --version`.

---

## 9. Checklist Kesiapan Sebelum Fase 1

Tandai semua sebelum menyentuh source code:

**Toolchain**
- [ ] Node.js ≥ 18.17 (`node --version`)
- [ ] pnpm tepat 9.15.9 (`pnpm --version`)
- [ ] Bun 1.3.x, atau keputusan eksplisit menunda test (`bun --version`)
- [ ] Rust stable ≥ 1.77 + Cargo (`rustc --version`, `cargo --version`) jika build desktop akan divalidasi
- [ ] Python 3.12 (opsional untuk Fase 1)
- [ ] GitHub Desktop terpasang dan sudah sign in

**Repository & backup**
- [ ] ZIP backup penuh dibuat dan dapat dibuka
- [ ] Repository GitHub privat dibuat dari folder yang ada
- [ ] Commit baseline `chore: baseline Meetily v0.5.1`
- [ ] Branch `handmeet-web` dibuat
- [ ] Tidak ada file model/audio/`.env` di commit

**Dependency frontend**
- [ ] `pnpm install --frozen-lockfile` disetujui dan dijalankan
- [ ] `frontend/pnpm-lock.yaml` **tidak berubah** setelah install
- [ ] `frontend/node_modules` ada

**Validasi baseline (wajib sebelum refactor)**
- [ ] `pnpm lint` selesai (exit 0 atau warning terdokumentasi)
- [ ] `pnpm build` selesai tanpa error
- [ ] `bun test` di `frontend/` lulus semua
- [ ] `pnpm tauri:dev` berjalan dan merekam 1 menit (jika Rust + sidecar siap)
- [ ] Smoke desktop: rekam → stop → simpan → buka meeting → summary

**Guardrails**
- [ ] `frontend/src-tauri/**`, `backend/**`, `llama-helper/**`, `LICENSE.md` belum berubah
- [ ] Submodule whisper.cpp **belum** diinisialisasi (dijadwalkan Fase 5)
- [ ] `docs/WEB_BASELINE.md` dan `docs/WEB_PREPARATION.md` sudah dibaca
- [ ] Tidak ada upgrade dependency
- [ ] Persetujuan eksplisit untuk memulai Fase 1

---

## 10. Risiko dan Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| pnpm versi salah / install lewat npm | Lockfile berubah, dependency bergeser | Gunakan 9.15.9 dan `--frozen-lockfile`; periksa lockfile setelah install |
| Node 24 tidak kompatibel dengan tooling lama | Build gagal | Fallback ke Node 22 LTS via installer GUI |
| Bun tidak tersedia | Test tidak bisa dijalankan | Tunda Fase 1 test atau pasang Bun; jangan ubah konfigurasi test |
| Rust/MSVC/CMake belum lengkap | Build desktop gagal, smoke test tidak bisa | Siapkan toolchain sebelum memulai Fase 1; Fase 1 UI masih bisa dikerjakan tanpa Tauri |
| Submodule diinisialisasi terlalu dini | `backend/` berubah, melanggar batasan | Jangan jalankan sampai Fase 5 disetujui |
| Model/audio/secret ter-commit | Repo besar, kebocoran data | Periksa Changes sebelum commit; `.gitignore`; `.env` hanya di backup lokal |
| `server/data/` belum di-ignore | Database/audio HandMeet ikut ter-commit | Tambahkan `server/data/` ke `.gitignore` pada fase backend (perubahan konfigurasi terpisah, dengan persetujuan) |
| Backup tertimpa | Kehilangan pekerjaan | 3-2-1: working copy + ZIP eksternal + GitHub privat |
| GitHub Desktop tidak bisa menangani submodule | Blocker Fase 5 | Inisialisasi submodule via terminal saat itu, atau unduh ZIP dengan persetujuan |
| Tidak ada CI yang menjalankan test | Regresi lolos | Jalankan lint/build/test manual sebelum setiap commit fase |
| Toolchain install membutuhkan terminal | Preferensi no-terminal terganggu | Hanya Bun/rustup/corepack yang biasanya butuh console; gunakan standalone pnpm dan GUI GitHub Desktop |
| Versi model LLM/Whisper berbeda | Hasil tidak konsisten | Catat model dan versi di `docs/`; jangan unduh model liar |
| Perubahan pada file bersama merusak desktop | Aplikasi desktop mati | Smoke test desktop setiap fase; jangan sentuh `src-tauri` |

---

## 11. Hasil Audit Ulang `docs/WEB_BASELINE.md`

| Temuan baseline | Implikasi persiapan |
|---|---|
| Tidak ada `.git` | Backup + GitHub Desktop wajib sebelum Fase 1 |
| `node_modules` tidak ada | `pnpm install --frozen-lockfile` harus disetujui |
| pnpm/Bun/Rust/Python tidak tersedia | Siapkan toolchain (§1, §8) |
| 69 file mengimpor Tauri (111 import) | Kontrak adapter harus dibekukan sebelum migrasi |
| Test mem-mock `@tauri-apps/*` mentah | Strategi mocking perlu diperbarui bersamaan adapter |
| Deteksi platform tidak konsisten | Satukan `isTauri()` di adapter |
| Submodule whisper.cpp kosong | Inisialisasi hanya Fase 5 |
| `--use-gpu` bug + Dockerfile whisper | Perbaiki konfigurasi deploy saat integrasi STT |
| Tidak ada NOTICE/third-party file | Buat `docs/THIRD_PARTY_NOTICES.md` sebelum rilis |
| `LICENSE.md` MIT utuh | Jangan pernah diubah atau diganti |

---

## 12. Batasan Fase 0.5

Tidak dilakukan pada fase ini: instalasi tool, `pnpm install`, inisialisasi submodule, pembuatan `.git`, perubahan `.gitignore`, perubahan `package.json`/lockfile, dan perubahan source code. Satu-satunya output adalah dokumen ini.
