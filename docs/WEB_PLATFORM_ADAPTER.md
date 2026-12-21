# HandMeet Web — Platform Adapter (Fase 1)

**Status:** skeleton. Belum ada service, context, atau komponen yang dimigrasikan.
**Tujuan:** menyediakan satu seam sehingga frontend Meetily dapat berjalan di Tauri (desktop, perilaku tetap) atau browser (HandMeet Web) tanpa menduplikasi UI.

---

## 1. Prinsip

1. **Desktop tidak diubah selama Fase 1.** `frontend/src-tauri/**` tidak disentuh dan pemanggilan Tauri yang ada tetap berjalan seperti sekarang.
2. **Tidak ada migrasi massal.** Adapter hanya fondasi; migrasi 69 file pemanggil Tauri dilakukan pada Fase 2.
3. **Satu frontend.** Tidak ada fork aplikasi web terpisah.
4. **Tanpa dependency baru.** Semua yang dipakai adalah API bawaan browser, React, dan `@tauri-apps/*` yang sudah ada.
5. **Hanya `platform/tauri.ts` yang boleh mengimpor `@tauri-apps/*`** (aturan ini ditegakkan saat migrasi berikutnya).

---

## 2. Struktur File

```text
frontend/src/platform/
├── types.ts     # kontrak port: Recording, Meetings, Settings, System, Platform
├── runtime.ts   # deteksi runtime yang aman untuk SSR
├── errors.ts    # PlatformNotImplementedError
├── web.ts       # skeleton adapter browser
├── tauri.ts     # skeleton adapter Tauri + TauriBridge (invoke/listen)
└── index.ts     # getPlatform(), resetPlatformForTesting(), re-export
```

Test: `frontend/tests/platform/runtime.test.ts`.

---

## 3. Deteksi Runtime

Canonical marker untuk Tauri v2 adalah **`window.__TAURI_INTERNALS__`**.

```ts
runtimeFromWindow(undefined)                    // 'web'  (SSR/prerender)
runtimeFromWindow({})                           // 'web'  (browser biasa)
runtimeFromWindow({ __TAURI_INTERNALS__: {} })   // 'tauri'
```

Aturan:
- `detectRuntime()` tidak menyentuh `window` saat server render.
- Jangan bercabang UI berdasarkan runtime pada render pertama; HTML hasil prerender dibuat sebagai web. Panggil dari `useEffect`, event handler, atau setelah mount.
- `useRecordingStateSync.ts` yang lama memeriksa `window.__TAURI__`; itu bukan marker Tauri v2. Migrasi Fase 2 harus menyeragamkannya ke adapter ini.

---

## 4. Kontrak Port

| Port | Method | Status Fase 1 |
|---|---|---|
| `RecordingPort` | `start`, `pause`, `resume`, `stop`, `getState` | skeleton (belum wired) |
| `MeetingsPort` | `list`, `get`, `save` | skeleton (belum wired) |
| `SettingsPort` | `get`, `set` | skeleton (belum wired) |
| `SystemPort` | `kind`, `isDesktop`, `openExternalUrl` | **berfungsi**: Tauri `invoke('open_external_url', { url })`, web `window.open` |

Method yang belum wired melempar `PlatformNotImplementedError` dengan nama port dan method. Ini disengaja: kontrak sudah terlihat, tetapi tidak ada perilaku yang diam-diam berubah.

---

## 5. Cara Menggunakan

```ts
import { getPlatform } from '@/platform';

// Di dalam effect atau handler, bukan saat render pertama:
const platform = getPlatform();
if (platform.system.isDesktop) {
  // ...
}
```

Aturan:
- `getPlatform()` menyimpan singleton malas. Ada `resetPlatformForTesting()` untuk test.
- Jangan memanggil `getPlatform()` di module scope komponen yang di-prerender.
- Jangan mengimpor `@tauri-apps/*` di file baru; gunakan `TauriBridge` di `platform/tauri.ts`.
- Jangan menambahkan method port spekulatif; tambahkan saat ada konsumen nyata.

---

## 6. TauriBridge

`frontend/src/platform/tauri.ts` mengekspos:

```ts
interface TauriBridge {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn>;
}
```

Bridge ini hanya meneruskan ke `invoke`/`listen` yang sudah ada. Tidak ada command, event, payload, atau lifecycle baru. Fase 2 memigrasikan call site satu per satu melalui bridge ini tanpa mengubah string command atau bentuk argumen.

Contoh kontrak yang sudah diverifikasi dari source asli:
- `invoke('open_external_url', { url })`
- `invoke('start_recording')`
- `invoke('start_recording_with_devices_and_meeting', { micDeviceName, systemDeviceName, meetingName })`
- `invoke('stop_recording', { args: { save_path: savePath } })`
- `invoke('pause_recording')` / `invoke('resume_recording')`

---

## 7. Menambah Method Port

1. Tambahkan signature ke `frontend/src/platform/types.ts`.
2. Implementasikan di `web.ts` (browser) dan `tauri.ts` (native).
3. Jika Tauri belum punya command yang sesuai, lempar `PlatformNotImplementedError` dan catat TODO dengan nama command yang direncanakan.
4. Tambahkan test murni bila logikanya dapat diuji tanpa browser.
5. Perbarui dokumen ini.

---

## 8. Test

Test memakai `bun:test` yang sudah menjadi runner proyek:

```bash
cd frontend
bun test tests/platform
```

Yang diuji saat ini: deteksi runtime SSR/browser/Tauri dan perilaku skeleton adapter web (kind, `isDesktop`, error bertipe). Test adapter Tauri membutuhkan mock `@tauri-apps/*` dan ditunda ke Fase 2.

Test **belum dapat dijalankan** di environment ini karena Bun belum terpasang. `pnpm build` tetap memvalidasi tipe.

---

## 9. Batasan dan Risiko Desktop

- Adapter belum dipakai UI, sehingga belum ada risiko runtime pada desktop. Risiko muncul pada Fase 2 saat call site dipindahkan.
- `index.ts` mengimpor kedua adapter. Jika nanti diimpor oleh halaman web, bundel web ikut memuat modul `@tauri-apps/*`. Modul tersebut aman diimpor di browser, tetapi konsumen harus tetap memakai `getPlatform()` dan tidak memanggil API Tauri di web.
- Deteksi runtime pada render pertama dapat menyebabkan hydration mismatch bila UI bercabang. Gunakan setelah mount.
- `frontend/src-tauri/**` tetap tidak berubah pada fase ini.
- `LICENSE.md` (MIT, Copyright (c) 2024 Zackriya Solutions) tidak berubah.

---

## 10. Langkah Berikutnya (Fase 2, belum dikerjakan)

1. Migrasikan `services/*` ke `platform`.
2. Migrasikan contexts dan hooks yang memakai Tauri langsung.
3. Tambahkan mock `@tauri-apps/*` yang sesuai untuk test.
4. Jalankan smoke test desktop setelah setiap batch.
