# HandMeet P0 Recording Hardening Report

**Status:** P0 selesai di working tree. Tidak ada commit/push. P1 tidak dikerjakan.
**Basis:** `docs/POST_SMOKE_TEST_HARDENING.md`, audit kode, dan test Bun yang benar-benar dijalankan (Bun 1.5.0).

---

## 1. Root Cause yang Dikonfirmasi

### P0.1 Duplicate start
- Tiga entry point: tombol (`handleRecordingStart`), auto-start `sessionStorage`, dan event sidebar.
- Hanya jalur tombol memakai latch sinkron `isStartingRef`; dua jalur lain memakai state React `isAutoStarting`, yang bisa basi dalam tick yang sama.
- Bukti log smoke test: `Failed to start recording via tauri command: Recording already in progress` (lib.rs:532) dan `Recording started successfully via tauri command` (lib.rs:511) dalam 36 ms.
- Guard Rust `is_recording()` adalah penolakan terakhir, bukan pencegah race di frontend.

### P0.2 Recording error
- Rust meng-emit `recording-error` sebagai `String` (`recording_commands.rs:540,754`).
- Tidak ada listener di frontend, sehingga kegagalan start/stop native bisa tak terlihat.

---

## 2. File yang Berubah

| File | Perubahan |
|---|---|
| `frontend/src/hooks/useRecordingStart.ts` | Satu latch ref bersama untuk ketiga entry point, release di `finally`, release saat unmount |
| `frontend/src/contexts/RecordingStateContext.tsx` | Listener `recording-error` dengan validasi payload, toast, update status yang aman, cleanup |
| `frontend/src/platform/types.ts` | `RecordingPort.onError` |
| `frontend/src/platform/tauri.ts` | `onError` → subscribe `recording-error` |
| `frontend/src/platform/web.ts` | `onError` stub bertipe (belum ada padanan web) |
| `frontend/tests/platform/platform-contract.test.mjs` | Kasus `recording.onError` (web stub + listener unwrap) |
| `frontend/tests/hooks/recording-start-guard.test.tsx` | **Baru** — 6 test guard start |
| `frontend/tests/components/recording-error-listener.test.tsx` | **Baru** — 4 test listener error |

Tidak ada perubahan dependency, lockfile, schema database, workflow, atau konfigurasi deployment.

---

## 3. Desain Solusi

### P0.1
```ts
const isStartingRef = useRef(false);
const acquireStartGuard = useCallback(() => {
  if (isStartingRef.current) return false;
  isStartingRef.current = true;
  return true;
}, []);
const releaseStartGuard = useCallback(() => { isStartingRef.current = false; }, []);
useEffect(() => () => { isStartingRef.current = false; }, []);
```
- Setiap entry point memanggil `acquireStartGuard()` sebelum `await` pertama dan `releaseStartGuard()` di `finally`.
- `isAutoStarting` tetap untuk UI, bukan lagi guard race.
- Perilaku lain (judul meeting, clear transcript, analytics, notifikasi, cek model, transisi status, error) tidak diubah.

### P0.2
```ts
onError(callback: (message: string) => void): Promise<UnlistenFn>;
// Tauri: subscribe<string>('recording-error', callback)
```
Di `RecordingStateContext`:
- Guard `cancelled` + unlisten saat cleanup.
- Validasi: harus string, di-trim, maks 500 karakter; jika tidak valid → `"Recording failed. Please try again."`.
- `toast.error(message, { duration: 8000 })`.
- Status hanya diubah ke `ERROR` bila tidak ada recording aktif; recording aktif tidak ditimpa.
- Error setup listener ditangkap dan dicatat, tanpa unhandled rejection.

---

## 4. Test yang Ditambahkan

**P0.1** (`tests/hooks/recording-start-guard.test.tsx`):
1. Start bersamaan dari tombol + sidebar → tepat satu `startRecordingWithDevices`.
2. Start setelah start gagal.
3. Start setelah recording selesai.
4. Auto-start dari `sessionStorage`.
5. Start dari event sidebar (device + judul diteruskan).
6. Error pada start sidebar tidak mengunci guard.

**P0.2** (`tests/components/recording-error-listener.test.tsx`):
1. `recording-error` diterima → toast + status `ERROR` saat idle.
2. Payload invalid → pesan aman, tidak crash.
3. Error saat recording aktif tidak menimpa status.
4. Listener dibersihkan saat unmount dan tidak duplikat saat remount.

**Kontrak platform:** `recording.onError` (web stub bertipe + Tauri unwrap payload string).

---

## 5. Hasil Test Aktual

| Pemeriksaan | Perintah | Hasil |
|---|---|---|
| Seluruh suite Bun | `bun test --isolate` | **95 lulus, 0 gagal**, 21 file, exit 0 (diverifikasi ulang setelah P0) |
| Platform contract | `node tests/platform/platform-contract.test.mjs` | **exit 0**, 24/24 |
| TypeScript | `pnpm exec tsc --noEmit --incremental false` | **exit 0**, 0 error |
| Build frontend | `pnpm build` | **LULUS**, exit 0 (compiled successfully, static export 12/12) setelah beberapa percobaan terputus restart harness |

**Bukti RED→GREEN P0.1:** implementer melaporkan test 1 gagal `Expected: 1, Received: 2` (5 lulus, 1 gagal) sebelum perbaikan, lalu `6 pass, 0 fail` sesudahnya. Saya mereview test dan diff-nya, tetapi tidak mengulang bukti RED secara independen (akan memerlukan revert sementara latch).

**Catatan:** beberapa percobaan pertama `pnpm build` terputus oleh restart server harness, bukan oleh kegagalan build. Percobaan terakhir selesai dengan exit 0.

---

## 6. Risiko Tersisa

| Tingkat | Risiko |
|---|---|
| SHOULD FIX | Guard adalah `useRef` per instance hook; jika `useRecordingStart` dipakai di lebih dari satu komponen, race antar-instance dapat muncul lagi. Saat ini pemakaian utamanya satu di `app/page.tsx`. |
| NICE TO HAVE | Release guard saat unmount bersifat defensif dan tidak dapat diobservasi langsung dari luar; belum ada test khusus |
| NICE TO HAVE | Race yang diuji baru pasangan tombol+sidebar; kombinasi auto+tombol/auto+sidebar memakai latch yang sama tetapi belum dieksekusi terpisah |
| NICE TO HAVE | Listener `recording-error` bisa terlewat jika error di-emit sebelum provider ter-mount |
| BY DESIGN | Error saat recording aktif hanya menampilkan toast; status recording tidak ditimpa |

---

## 7. Hal yang Belum Diuji Secara Manual

- Recording desktop dengan kode baru (Rust backend tidak berubah; perubahan frontend belum di-smoke test di Tauri).
- Tray, system audio, dan crash recovery (masih P1).
- Browser/web adapter untuk recording (masih skeleton).
- Build desktop Rust setelah perubahan frontend.

---

## 8. Acceptance P0

| Kriteria | Status |
|---|---|
| Dua start bersamaan → satu operasi | PASS (test) |
| Tidak ada duplicate start akibat race | PASS (shared latch) |
| Auto-start tetap berfungsi | PASS (test) |
| Sidebar start tetap berfungsi | PASS (test) |
| Tombol start tetap berfungsi | PASS (test) |
| Start setelah stop berfungsi | PASS (test) |
| Error tidak mengunci guard | PASS (test) |
| `recording-error` diterima frontend | PASS (test) |
| UI menampilkan error relevan | PASS (test toast) |
| State konsisten dengan kondisi aktual | PASS (test recording aktif) |
| Tidak ada duplicate listener | PASS (test remount) |
| Tidak ada memory leak | PASS (test cleanup) |
| Tidak ada unhandled promise rejection | PASS (test + catch di effect) |
| Typecheck | PASS |
| Build | PASS (exit 0, export 12/12) |

**Kesimpulan:** seluruh acceptance criteria P0 terbukti dengan test/check yang benar-benar dijalankan. Bukti RED→GREEN P0.1 dilaporkan implementer dan direview, tetapi tidak saya ulang secara independen.
