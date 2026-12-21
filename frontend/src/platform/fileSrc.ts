/**
 * Synchronous asset-URL helper.
 *
 * `convertFileSrc` is called during render (for example by the sidebar logo),
 * so it cannot go through the async `getPlatform()` seam. This mirrors what
 * the official Tauri core helper does internally: delegate to the
 * runtime-injected internals when present, otherwise return the path
 * unchanged (web/SSR).
 *
 * Callers must pass paths that are client-resolved (state/effects) or null
 * during SSR; rendering a server-known path here would hydrate a different
 * `src` in the Tauri runtime.
 */
export function convertFileSrc(filePath: string, protocol = 'asset'): string {
  if (typeof window === 'undefined') return filePath;
  const internals = (
    window as {
      __TAURI_INTERNALS__?: {
        convertFileSrc?: (path: string, protocol?: string) => string;
      };
    }
  ).__TAURI_INTERNALS__;
  return typeof internals?.convertFileSrc === 'function'
    ? internals.convertFileSrc(filePath, protocol)
    : filePath;
}
