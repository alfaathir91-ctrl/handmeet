'use client';

import React, { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { toast } from 'sonner';
import { detectRuntime, getPlatform } from '@/platform';
import { useRecordingStop } from '@/hooks/useRecordingStop';

/**
 * RecordingPostProcessingProvider
 *
 * This provider handles post-processing when recording stops from any source:
 * - Tray menu stop
 * - Global keyboard shortcut
 * - Overlay stop button
 * - Main UI stop button
 *
 * It listens for the 'recording-stop-complete' event from Rust backend
 * and triggers the full post-processing flow (save to database, navigate, analytics)
 * regardless of which page the user is currently on.
 */
export function RecordingPostProcessingProvider({ children }: { children: React.ReactNode }) {
  // No-op functions since the global RecordingStateContext already handles state updates
  // These are only needed for the hook's local component state management
  const setIsRecording = () => { };
  const setIsRecordingDisabled = () => { };

  const {
    handleRecordingStop,
  } = useRecordingStop(setIsRecording, setIsRecordingDisabled);

  useEffect(() => {
    if (detectRuntime() === 'web') return;

    let unlistenFn: (() => void) | undefined;

    const setupListener = async () => {
      try {
        // Listen for recording-stop-complete event from Rust
        unlistenFn = await listen<boolean>('recording-stop-complete', (event) => {
          console.log('[RecordingPostProcessing] Received recording-stop-complete event:', event.payload);

          // Call the post-processing handler
          // event.payload is the callApi boolean (true for normal stops)
          handleRecordingStop(event.payload);
        });

        console.log('[RecordingPostProcessing] Event listener set up successfully');
      } catch (error) {
        console.error('[RecordingPostProcessing] Failed to set up event listener:', error);
      }
    };

    setupListener();

    return () => {
      if (unlistenFn) {
        console.log('[RecordingPostProcessing] Cleaning up event listener');
        unlistenFn();
      }
    };
  }, [handleRecordingStop]);

  // Mounted globally so the warning shows for tray stops from any page
  useEffect(() => {
    let cancelled = false;
    let unlistenFn: (() => void) | undefined;

    getPlatform()
      .then(platform => platform.transcripts.onTranscriptChunkLoss(({ chunks_lost }) => {
        if (cancelled) return;
        toast.warning('Some of the transcript may be missing', {
          description: `${chunks_lost} audio segment(s) were not transcribed.`,
          duration: 10000,
        });
      }))
      .then(unlisten => {
        if (cancelled) unlisten();
        else unlistenFn = unlisten;
      })
      .catch(error => console.error('[RecordingPostProcessing] Failed to listen for transcript chunk loss:', error));

    return () => {
      cancelled = true;
      unlistenFn?.();
    };
  }, []);

  return <>{children}</>;
}
