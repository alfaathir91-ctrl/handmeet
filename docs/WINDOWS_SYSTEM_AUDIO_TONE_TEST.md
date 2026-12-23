# HandMeet Windows System Audio Tone Test

**Tanggal:** 2026-12-23
**Status:** persiapan selesai; analisis rekaman **menunggu file hasil rekaman dari pengguna**.
**Verdict saat ini:** **INCONCLUSIVE** (belum ada rekaman untuk dianalisis).

---

## 1. Lingkungan Pengujian

| Item | Nilai |
|---|---|
| OS | Windows 11 Pro 10.0.26300 (64-bit) |
| CPU | AMD Ryzen 3 PRO 4450U |
| Audio | Speakers + Microphone (Realtek(R) Audio) |
| Aplikasi | HandMeet/Meetily artifact CI dari commit `50b6961` (sedang berjalan, PID 26128) |
| FFmpeg | **8.0.1** dari artifact CI (`%TEMP%\handmeet-artifact\ffmpeg.exe`), bukan instalasi baru dan tidak ada di PATH |
| FFprobe | **Tidak tersedia** (tidak ada di PATH maupun artifact) |
| Analisis spektrum | `showspectrumpic` dari FFmpeg yang sama |

---

## 2. File yang Digunakan

| File | Lokasi | Ukuran | Keterangan |
|---|---|---|---|
| Tone 440 Hz 10 detik | `%TEMP%\handmeet-tone-440.wav` | 1.920.078 byte | Dibuat dengan FFmpeg, 48 kHz stereo s16 |
| Spektrum referensi tone | `%TEMP%\handmeet-tone-440-spectrum.png` | – | Hasil `showspectrumpic` |
| Rekaman hasil uji | `%USERPROFILE%\Music\meetily-recordings\<meeting>\audio.mp4` | – | **Belum ada** untuk uji ini |

Tidak ada recording, database, atau data pengguna yang ditimpa/dihapus.

---

## 3. Perintah Analisis

```powershell
$ffmpeg = Join-Path $env:TEMP 'handmeet-artifact\ffmpeg.exe'

# Metadata (pengganti ffprobe)
& $ffmpeg -hide_banner -i "<recording>"

# Level keseluruhan
& $ffmpeg -hide_banner -i "<recording>" -af volumedetect -f null -

# Energi khusus pita 440 Hz (bandpass 20 Hz)
& $ffmpeg -hide_banner -i "<recording>" -af "bandpass=f=440:width_type=h:w=20,volumedetect" -f null -

# Spektrum
& $ffmpeg -hide_banner -y -i "<recording>" -lavfi "showspectrumpic=s=1000x500:legend=1" "<recording>-spectrum.png"
```

---

## 4. Hasil FFprobe

**Tidak dapat dijalankan:** `ffprobe` tidak tersedia. Substitusi `ffmpeg -i` untuk tone referensi:

```
Duration: 00:00:10.00, bitrate: 1536 kb/s
Stream #0:0: Audio: pcm_s16le, 48000 Hz, stereo, s16, 1536 kb/s
```

Untuk rekaman hasil uji, metadata akan dibaca dengan perintah yang sama setelah file tersedia (format kemungkinan AAC/MP4).

---

## 5. Hasil Volumedetect

**Tone referensi 440 Hz (10 detik):**
```
n_samples: 960000
mean_volume: -24.1 dB
max_volume: -21.1 dB
```

**Bandpass 440 Hz pada tone referensi:**
```
mean_volume: -24.1 dB
max_volume: -21.1 dB
```
Level identik dengan full-band → seluruh energi tone berada di sekitar 440 Hz. Ini memvalidasi metode bandpass sebagai bukti numerik keberadaan tone.

---

## 6. Hasil Spektrum

Spektrum referensi menunjukkan garis horizontal kontinu pada ±440 Hz sepanjang 10 detik (skala linear 0–24 kHz). Tidak ada komponen lain yang dominan.

Untuk rekaman hasil uji, spektrum akan dibuat dengan perintah di §3 dan dibandingkan dengan referensi ini.

---

## 7. Instruksi Manual Test (dibutuhkan dari pengguna)

Saya tidak akan mengendalikan speaker, microphone, atau menghentikan aplikasi.

1. Buka aplikasi HandMeet yang sedang berjalan.
2. **Mute microphone** di Windows (Settings → System → Sound → Input → mute) dan jangan bicara selama tes.
3. Pastikan system audio aktif: pilih **Speakers (Realtek(R) Audio)** sebagai system device di HandMeet.
4. Mulai recording baru.
5. Putar `%TEMP%\handmeet-tone-440.wav` melalui speaker Windows (mis. double-click di Explorer).
6. Tunggu tone 10 detik selesai.
7. Hentikan recording secara normal (tombol Stop), tunggu finalisasi.
8. Berikan saya path folder rekaman (mis. `C:\Users\elitebook\Music\meetily-recordings\<meeting>\audio.mp4`).

---

## 8. Bukti dan Keterbatasan

**Sudah terbukti:**
- FFmpeg dapat dipakai untuk membuat dan menganalisis tone.
- Metode bandpass 440 Hz + volumedetect efektif pada sinyal referensi.

**Belum terbukti / keterbatasan:**
- Belum ada rekaman system audio yang dianalisis.
- Mic yang di-mute di OS tetap perlu dikonfirmasi tidak bocor ke rekaman.
- Loopback Windows dapat menangkap semua audio sistem, termasuk notifikasi aplikasi.
- Spektrum kualitatif; keputusan akhir memakai bandpass numerik + inspeksi spektrum.
- FFprobe tidak tersedia; metadata memakai `ffmpeg -i`.

---

## 9. Verdict

**INCONCLUSIVE**

Acceptance criteria (audio stream ada, tone ±440 Hz terdeteksi, bukan dari microphone, durasi sesuai, tidak terpotong) **belum dapat dinilai** sampai rekaman hasil uji tersedia. PASS tidak akan diklaim hanya karena audio tidak hening.
