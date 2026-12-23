# HandMeet Windows WASAPI Loopback Architecture Decision

**Tanggal:** 2026-12-23
**Status:** keputusan arsitektur. Tidak ada source yang diubah, tidak ada dependency yang dipasang.
**Ringkasan keputusan:** **Hybrid (C)** — microphone tetap di CPAL, system audio memakai WASAPI loopback; **langkah pertama adalah tone test tanpa kode** untuk membuktikan jalur CPAL saat ini. Jika tone test lulus, tidak perlu dependency baru. Jika gagal, implementasi loopback memakai crate `wasapi` (MIT) dengan pipeline resampling/mixing yang sudah ada.

---

## 1. Evidence

### 1.1 Bukti lokal (kode & dependency saat ini)

| Fakta | Bukti |
|---|---|
| Windows memakai CPAL untuk mic **dan** system | `frontend/src-tauri/src/audio/stream.rs:174` (CPAL untuk semua device non-macOS/Linux) |
| System device di-resolve sebagai endpoint output | `frontend/src-tauri/src/audio/devices/platform/windows.rs:187-235` (iterasi `output_devices`, config output) |
| Stream dibangun sebagai input stream | `frontend/src-tauri/src/audio/stream.rs:501-520` (`build_input_stream`) |
| CPAL versi Windows | `frontend/src-tauri/Cargo.toml:74` → `cpal = "0.15.3"` (`Cargo.lock` 1104) |
| Resampler/mixing sudah tersedia | `rubato` (`Cargo.toml:141`), `ringbuf` (`:142`), `crossbeam` (`:117`) |
| Crate resmi `windows` sudah ada di graph | `Cargo.lock`: `windows` 0.54.0 / 0.57.0 / 0.61.3, `windows-core` 0.62.2 |
| Kegagalan system stream tidak fatal | `stream.rs:751-754` (warning; mic tetap jalan) |
| Error contract | `recording-error` di-emit `recording_commands.rs:540,754`; setelah P0.2 dikonsumsi frontend |
| Smoke test | log 20:38: `CPAL stream started for device: Speakers (Realtek(R) Audio)`; **tidak ada bukti sample non-silence** |

### 1.2 Bukti eksternal (sumber yang dibaca)

- **CPAL WASAPI loopback sudah ada**: PR `RustAudio/cpal#339` "Implement WASAPI loopback support" (merged 2019) dan `#478` "Re-enable WasApi loopback capture" (merged 2020). Di master saat ini: `supports_loopback()`, `build_loopback_stream_raw()`, `supported_loopback_configs()`, `default_loopback_config()`.
- **API loopback eksplisit baru**: `RustAudio/cpal#1441` "Explicit Loopback API & Fixes" (merged 2026-12-04). `UPGRADING.md` v0.18→v0.19 menyatakan kode yang dulu mengandalkan `build_input_stream` untuk loopback harus pindah ke API loopback baru. Ini **mengimplikasikan** versi lama (termasuk 0.15.3) membuka loopback secara implisit pada endpoint render.
  Sumber: https://github.com/RustAudio/cpal/pull/339 · https://github.com/RustAudio/cpal/pull/478 · https://github.com/RustAudio/cpal/pull/1441
- **Crate `wasapi` 0.28.0** (HEnquist/wasapi-rs, MIT, dirilis 2026-11-28): mendukung "Loopback capture", `DeviceEnumerator`, `AudioClient`, event-driven dan polling, shared/exclusive, serta `AudioClient::new_default_device_client(direction)` dengan **automatic stream routing** (Windows 10 1607+) dan `new_application_loopback_client` (per-process loopback). Ada contoh `loopback.rs` dan `record_application.rs`.
  Sumber: https://docs.rs/wasapi/latest/wasapi/ · https://github.com/HEnquist/wasapi-rs · https://crates.io/crates/wasapi
- **`windows` crate** (Microsoft, MIT/Apache-2.0): binding resmi `IAudioClient`, `IAudioCaptureClient`, `AUDCLNT_STREAMFLAGS_LOOPBACK`; loopback harus diimplementasikan sendiri.

**Catatan kejujuran bukti:** dukungan loopback implisit pada **cpal 0.15.3** belum saya baca langsung dari source-nya (registry lokal tidak tersedia). Ini inferensi dari PR yang sudah di-merge dan catatan upgrade. Bukti final harus tone test.

---

## 2. Perbandingan Pendekatan

| Kriteria | A. Native WASAPI (`windows` crate) | B. Library (`wasapi` 0.28) | C. Hybrid (CPAL mic + WASAPI loopback) |
|---|---|---|---|
| Dukungan loopback nyata | Harus implementasi sendiri (`IAudioClient` + flag loopback + capture client) | Terbukti di API publik: loopback capture, `new_application_loopback_client`, contoh resmi | Mic: CPAL (sudah terbukti). System: loopback WASAPI |
| Windows 10/11 | Ya | Ya (auto-routing 1607+) | Ya |
| Kompatibilitas Rust | Ya (MSRV repo 1.77) | Ya (MSRV 1.85) | Ya |
| Maintenance | Microsoft (crate resmi) | Aktif (rilis Nov 2026) | Dua jalur, masing-masing teruji |
| Lisensi | MIT/Apache-2.0 | MIT | CPAL MIT + wasapi MIT |
| Dependency/binary size | Tanpa crate pihak ketiga baru; `windows` sudah di graph, tetapi perlu deklarasi direct | Satu crate bindings tipis; dampak binary kecil | Sama dengan B |
| Threading/callback | Manual: COM MTA, event thread, buffer management | Disediakan: event handle, `read_from_device_to_deque` | Mic thread CPAL lama; system thread terpisah |
| Sample rate/channel | Konversi manual (WAVEFORMATEXTENSIBLE, resample) | `WaveFormat` + `autoconvert` shared mode; resample sisa ke pipeline | Pipeline `rubato`/`resampler` yang sudah ada |
| Perubahan device saat recording | Manual (endpoint notification) | `new_default_device_client` auto-routing | Auto-routing untuk system; mic tetap perilaku lama |
| Pause/resume | Manual (stop/start atau gate) | Stop/start stream atau gate | Sama; mic berbasis state seperti sekarang |
| Propagasi error | Manual ke `recording-error` | `Result`/`WasapiError` → error contract | Error system tidak fatal, mic tetap jalan |
| Kompleksitas integrasi | Tinggi (unsafe COM) | Sedang | Sedang; isolasi dari mic |
| Risiko ke mic yang sudah bekerja | Rendah | Rendah | **Paling rendah** (mic tidak disentuh) |

---

## 3. Arsitektur yang Direkomendasikan

**Hybrid (C)** dengan urutan keputusan berikut:

1. **Langkah 0 (tanpa kode):** buktikan jalur CPAL saat ini dengan tone test. Jika tone 440 Hz terdeteksi di file hasil, system audio sudah bekerja secara implisit → tidak perlu dependency, cukup dokumentasi + metering.
2. **Jika gagal:** tambahkan modul system-audio terpisah berbasis `wasapi` crate:
   - Thread WASAPI loopback (event-driven) → `ringbuf`/channel → resampler `rubato` → sumber "System" di `AudioPipeline` yang sudah ada.
   - Microphone tetap `cpal 0.15.3` dan tidak disentuh.
3. **Fallback jika penambahan dependency ditolak:** implementasi native dengan `windows` crate (0.61.x yang sudah di graph), diisolasi di modul yang sama.

**Yang tidak direkomendasikan:** menaikkan CPAL ke v0.19 hanya untuk API loopback. Itu menyentuh jalur mic yang sudah terbukti bekerja di perangkat nyata dan menggandakan risiko selama validasi system audio.

---

## 4. Dependency / API yang Direkomendasikan

- **Utama (jika dibutuhkan):** `wasapi = "0.28"` (MIT).
  Justifikasi: API loopback terbukti di dokumentasi API dan contoh, bukan hanya nama; aktif; aman (bukan unsafe COM manual); menyediakan auto-routing default device; tidak menyentuh CPAL.
- **Alternatif:** `windows = "0.61"` (MIT/Apache-2.0) + implementasi loopback sendiri.
- **Sudah ada dan dipakai ulang:** `rubato`, `ringbuf`, `crossbeam`, `cpal`.

Setiap penambahan dependency tetap memerlukan persetujuan terpisah dan tidak dipasang pada langkah ini.

---

## 5. Integration Plan (belum diimplementasikan)

1. Tone test pada build sekarang → catat PASS/FAIL (bukti objektif dengan `ffmpeg -af volumedetect`).
2. Jika FAIL: buat modul `audio/capture/windows_loopback.rs` dengan trait `SystemAudioSource` (start/pause/resume/stop, sample rate, channels, timestamp).
3. Implementasi `wasapi`/native di balik trait; unit test memakai fake source.
4. Hubungkan ke `AudioPipeline` sebagai sumber system yang ada (bukan jalur baru), lewat channel `ringbuf`.
5. Resampling ke `TARGET_SAMPLE_RATE` dengan `rubato`; normalisasi channel.
6. Pause/resume: hentikan konsumsi atau stop stream; jangan mencampur sample saat pause.
7. Error: kirim ke `recording-error` (kontrak P0.2) dan tetap lanjutkan mic.
8. Fallback mic-only dipertahankan.
9. Regression test: mic-only tetap identik; system-only; mic+system tanpa clipping/duplikasi.

---

## 6. Migration Risks

| Risiko | Tingkat | Mitigasi |
|---|---|---|
| Mengandalkan loopback implisit CPAL tanpa bukti sample | Tinggi | Tone test sebelum klaim/implementasi |
| Echo/duplikasi: loopback menangkap audio yang juga ditangkap mic | Sedang | Uji dengan mic mute untuk isolasi; jangan monitor mic ke speaker |
| Loopback menangkap suara aplikasi sendiri (notifikasi) | Sedang | Gate/attenuasi saat notifikasi atau dokumentasikan |
| Format WASAPI (48 kHz float stereo) vs pipeline | Sedang | Autoconvert + rubato + channel mapping |
| Device berubah/terputus | Sedang | Auto-routing wasapi (1607+) atau error contract + fallback |
| Pause tidak menghentikan loopback | Sedang | Stop/start atau gate saat pause; test timestamp |
| COM apartment/threading | Sedang | Thread khusus + MTA; jangan di UI thread |
| Penambahan dependency | Rendah–sedang | Butuh persetujuan; alternatif native |
| Rust 1.99 pin & ort/build | Rendah | Tidak menyentuh engine |

---

## 7. Test Strategy

**Otomatis (bisa dijalankan tanpa hardware):**
- Unit test mixing/timestamp dengan buffer sintetis (mic + system berbeda sample rate/channel).
- Unit test gate pause/resume (tidak ada sample system saat pause).
- Unit test error propagation ke kontrak `recording-error`.
- Regression test mic-only di pipeline.

**Statis:**
- Audit kode untuk memastikan hanya satu sumber system yang masuk pipeline (tidak dobel).
- Audit format/konversi channel dan resampler.

**Manual Windows (wajib, dengan tone non-sensitif):**
1. Mic di-mute/putuskan; mainkan tone 440 Hz 10 detik; rekam; stop.
2. `ffmpeg -i audio.mp4 -af volumedetect -f null -` → PASS bila ada energi tone yang jelas; FAIL bila senyap.
3. Ulangi: mic-only, mic+system, pause/resume saat tone, device dicabut, system-only.
4. Bandingkan level tiga rekaman untuk mendeteksi duplikasi/clipping.

Tidak ada klaim PASS system audio sebelum langkah manual 2–4 lulus.

---

## 8. Keputusan Eksplisit

**CONDITIONAL GO untuk arsitektur Hybrid (C); NO-GO untuk menyatakan system audio bekerja hari ini.**

Justifikasi:
- CPAL memang memiliki loopback WASAPI historis, tetapi belum ada bukti sample system audio masuk ke rekaman; enumerasi dan start stream tidak cukup.
- Hybrid menjaga microphone yang sudah terbukti bekerja dan mengisolasi risiko ke jalur system.
- `wasapi` 0.28 adalah kandidat dengan dukungan loopback yang terverifikasi di API dan lisensi MIT, dan pipeline resampling/mixing yang diperlukan sudah ada di repo.
- Langkah termurah dan paling menentukan adalah tone test tanpa kode; keputusan dependency diambil setelah hasilnya.

**Stop di sini.** Tidak ada implementasi pada langkah ini.
