# Uji Rekaman Windows, 24 Desember 2026

Perangkat: Windows 11 Pro, speaker dan microphone Realtek. Backend Rust dari build CI `50b6961`; kode Rust-nya sama dengan `handmeet-web` di `c56912b`. Dokumen ini menggantikan verdict INCONCLUSIVE dan NO-GO system audio di `WINDOWS_SYSTEM_AUDIO_TONE_TEST.md` dan `P1_SYSTEM_AUDIO_REPORT.md`.

| Uji | Hasil | Bukti |
|---|---|---|
| System audio | LULUS | Tone 440 Hz 10 detik terekam pada -24,1 dB, sama dengan file sumber, saat speaker dibisukan. CPAL 0.15.3 cukup; crate `wasapi` tidak diperlukan. |
| Dua start bersamaan | LULUS | Tombol dan event sidebar dipicu bersamaan: satu rekaman, tanpa "already in progress". |
| Pause dan resume | LULUS | Tone 1000 Hz yang diputar saat pause tidak ada di file; tone sebelum dan sesudahnya ada. |
| Stop dan simpan | LULUS | Rapat tersimpan dan halamannya terbuka, durasi file 2:59. |
| Pemulihan setelah proses dimatikan | LULUS | Setelah 48 detik rekaman, 30 detik audio dan transkrip pulih. Audio setelah checkpoint 30 detik terakhir memang belum tersimpan. |
| Tray | Belum diuji | |
| Ringkasan | Belum diuji | Model belum terunduh. |

Uji start, pause, stop, dan pemulihan memakai frontend terbaru yang dimuat ke dalam build tersebut.

## Bug yang ditemukan

- **Akhir rekaman hilang saat stop.** Saat encoding checkpoint tertinggal, potongan yang masih antre dibuang. Rekaman 23 Desember berisi 1230 detik audio, padahal transkripnya sampai detik 1367. Diperbaiki di `recording_saver.rs` dengan test regresi, tetapi belum dicoba di perangkat.
- **`duration_seconds` di `metadata.json` salah.** Waktu mulai sudah dihapus sebelum durasi dibaca, sehingga nilainya diambil dari segmen transkrip terakhir. Diperbaiki di `recording_manager.rs`, belum dicoba di perangkat.
