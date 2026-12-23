# HandMeet P1 System Audio Validation Report

**Status:** audit selesai. Tidak ada source yang diubah. Tidak ada commit/push.
**Kesimpulan:** **NO-GO untuk system audio** sampai capture audio sistem benar-benar dibuktikan dengan test tone di Windows.

---

## 1. Architecture Findings

### 1.1 Jalur recording utama (Windows)

| Tahap | Bukti |
|---|---|
| Resolusi device system | `audio/recording_commands.rs:320-341` — `resolve_system_for_start` → `resolve_system_or_default(requested)`; pada smoke test memilih `Speakers (Realtek(R) Audio)` (log 20:38:18). |
| Start manager | `audio/recording_commands.rs:547` — `manager.start_recording(microphone_device, system_device, auto_save)`. |
| Start streams | `audio/recording_manager.rs:290` — `stream_manager.start_streams(mic, system, None)`. |
| Pembuatan stream | `audio/stream.rs:69` → `create_with_backend` → non-macOS/Linux → `create_cpal_stream` (`stream.rs:174`). |
| Resolusi device Windows | `audio/devices/configuration.rs:157-163` → `devices/platform/windows.rs:97-257`. Untuk `DeviceType::Output`, kode mengiterasi **output_devices** dan mengembalikan device render + **output config** (`windows.rs:187-235`). |
| Build stream | `audio/stream.rs:501-520` — selalu `device.build_input_stream(...)` dengan config tersebut. |
| Mixing | `audio/pipeline.rs:1255-1277` meneruskan nama/kind mic dan system ke `AudioPipeline`; `recording_sender_for_mixed` memastikan audio campuran yang disimpan (`pipeline.rs` sekitar 1284). |
| Pause/resume | `audio/recording_manager.rs:471-480` → `state.pause_recording()`/`resume_recording()`; stream tidak dihentikan, hanya state yang berubah. |
| Stop | `audio/stream.rs:801-828` menghentikan microphone **dan** system stream. |
| Unit test stop | `audio/recording_manager.rs:697-725` membuktikan kedua stream selesai dan channel menerima dua chunk lalu tertutup. |
| Error stream system | `audio/stream.rs:751-754` — kegagalan membuat stream system hanya warning; recording mic tetap jalan. Mic gagal = fatal (`:733-736`). |

### 1.2 Jalur monitoring terpisah

`audio/capture/system.rs` dipakai command `system_audio_commands.rs` (start/list/permission/monitoring). Pada non-macOS, `start_system_audio_capture` langsung `bail!("System audio capture not yet implemented for this platform")` (`capture/system.rs:106-110`). Ini **bukan** jalur recording utama.

### 1.3 Bukti smoke test

Log recording 20:38:
```
Creating system audio stream: Speakers (Realtek(R) Audio) (backend: ScreenCaptureKit)
Creating CPAL stream for device: Speakers (Realtek(R) Audio)
System audio 'Speakers (Realtek(R) Audio)' captured raw (no enhancement)
CPAL stream started for device: Speakers (Realtek(R) Audio)
System audio stream created with ScreenCaptureKit backend
```
Label "ScreenCaptureKit" menyesatkan di Windows (nama backend default), tetapi stream memang dibuat dan dijalankan. **Log ini tidak membuktikan ada sample audio sistem yang masuk**; ia hanya membuktikan stream berhasil diinisialisasi.

---

## 2. Root Cause / Defect Assessment

**Tidak ada defect yang terbukti dan dapat saya perbaiki tanpa hardware atau keputusan dependency.**

Yang dapat dibuktikan secara statis:
- `cpal 0.15.3` (`Cargo.lock:1104-1107`) dipakai untuk membaca endpoint **render** sebagai **input stream**. Kode kita tidak memakai flag loopback WASAPI eksplisit, dan `build_input_stream` pada endpoint output tidak menjamin sample capture.
- Karena kegagalan stream system hanya warning, aplikasi bisa tetap "sukses" dengan mic saja.
- Tidak ada metering per-source di UI yang bisa membedakan system audio dari silence.

**Kesimpulan berbasis bukti:** dukungan system audio Windows **belum terbukti**, bukan terbukti rusak. Enumerasi device dan start stream bukan bukti capture.

---

## 3. Files Changed

Tidak ada. Sesuai instruksi: jika tidak ada defect yang terbukti, jangan mengubah source hanya untuk menghasilkan diff.

---

## 4. Tests Executed dan Hasil Aktual

| Kategori | Pemeriksaan | Hasil |
|---|---|---|
| Automated (Rust, CI) | `cargo test --release --locked -p meetily --lib --target x86_64-pc-windows-msvc` pada commit `50b6961`, run `51051849184` | **302 lulus, 0 gagal, 3 ignored** (305 test) |
| Automated (Rust, lokal) | Tidak dapat dijalankan | Tidak ada MSVC linker di mesin lokal |
| Automated (frontend) | `bun test --isolate` | **95 lulus, 0 gagal**, 21 file |
| Automated (kontrak) | `node tests/platform/platform-contract.test.mjs` | **lulus** (24/24, exit 0) |
| Automated (tipe) | `pnpm exec tsc --noEmit` | **0 error** |
| Automated (build) | `pnpm build` | **lulus** (export 12/12) |
| Automated capture system audio | – | **Tidak ada test otomatis yang bisa membuktikan capture hardware** |
| Manual Windows | Tone test | **BELUM DIJALANKAN** |

---

## 5. Manual Test Checklist (Windows)

**Persiapan (non-sensitif, tanpa data pribadi):**
1. Putuskan/mute microphone agar hanya system audio yang terekam (atau catat level mic).
2. Mainkan tone 440 Hz 10 detik melalui speaker default (mis. file WAV sintetis).
3. Buka HandMeet → device settings → pilih system device **Speakers (Realtek(R) Audio)**.
4. Start recording saat tone mulai, hentikan tone, lalu stop recording.
5. Analisis file hasil dengan ffmpeg (bukan diputar ke layanan eksternal):
   `ffmpeg -i audio.mp4 -af volumedetect -f null -`
   PASS jika ada energi tone yang jelas; FAIL jika hasilnya senyap.

**Skenario tambahan:**
- [ ] Baseline: rekaman 10 detik tanpa tone → level rendah.
- [ ] Mic-only: tone tidak ada, suara mic ada.
- [ ] Mic + system: tone dan suara mic tercampur.
- [ ] Pause saat tone → tone tidak boleh muncul pada segmen pause; resume → muncul lagi.
- [ ] Stop → kedua stream selesai dan file dapat diputar.
- [ ] Device tidak tersedia (pilih device yang dicabut) → recording mic tetap berjalan + warning, tidak crash.
- [ ] System audio saja (mic tidak tersedia) → recording tetap berjalan.

Tanpa tone test yang lulus, system audio tidak boleh dinyatakan PASS.

---

## 6. Known Limitations

- Loopback WASAPI tidak diekspos eksplisit oleh cpal 0.15.3; perilaku sebenarnya bergantung implementasi backend.
- Tidak ada metering per-source untuk membedakan system audio dari senyap.
- Bluetooth/headset dan sample rate berbeda dapat berperilaku berbeda.
- Permission screen-capture hanya relevan di macOS; Windows memakai endpoint audio.
- Command monitoring system audio terpisah hanya berfungsi di macOS.
- Unit test Rust tidak dapat dijalankan lokal tanpa MSVC.

---

## 7. GO / NO-GO Verdict (System Audio)

**NO-GO.**

Syarat untuk GO:
1. Tone test manual di Windows lulus (tone 440 Hz benar-benar terdeteksi di file hasil).
2. Pause/resume dan stop terbukti pada kedua stream.
3. Device unavailable terbukti tidak mematikan recording mic.
4. Jika tone test gagal: implementasikan loopback WASAPI yang benar (memerlukan keputusan pendekatan/dependency) + regression test, lalu ulangi validasi.

Bukti saat ini hanya enumerasi device, stream start, dan stop kedua stream; itu belum cukup untuk menyatakan system audio bekerja.
