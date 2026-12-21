import { useState, useEffect } from 'react';
import { getPlatform, type OsPlatform } from '@/platform';

export type Platform = OsPlatform;
export type { OsPlatform };

/**
 * Detect platform from user agent (fallback method)
 */
function detectPlatformFromUserAgent(): OsPlatform {
  if (typeof navigator === 'undefined') return 'unknown';

  const userAgent = navigator.userAgent.toLowerCase();
  if (userAgent.includes('mac')) {
    return 'macos';
  } else if (userAgent.includes('win')) {
    return 'windows';
  } else if (userAgent.includes('linux')) {
    return 'linux';
  }
  return 'unknown';
}

/**
 * Hook to detect the current platform
 * Uses Tauri's OS plugin if available, falls back to user agent detection
 * @returns The current platform
 */
export function usePlatform(): OsPlatform {
  const [currentPlatform, setCurrentPlatform] = useState<OsPlatform>(() => detectPlatformFromUserAgent());

  useEffect(() => {
    let cancelled = false;

    async function detectPlatform() {
      try {
        const platform = await getPlatform();
        const platformName = await platform.system.getOsPlatform();
        if (!cancelled) setCurrentPlatform(platformName);
      } catch (error) {
        console.warn('[usePlatform] Platform detection failed, using user agent:', error);
        if (!cancelled) setCurrentPlatform(detectPlatformFromUserAgent());
      }
    }

    detectPlatform();
    return () => {
      cancelled = true;
    };
  }, []);

  return currentPlatform;
}

/**
 * Simple helper to check if the current platform is Linux
 * @returns true if running on Linux
 */
export function useIsLinux(): boolean {
  const currentPlatform = usePlatform();
  return currentPlatform === 'linux';
}
