/**
 * Transcript Service
 *
 * Handles all transcription-related calls and events through the platform adapter.
 * Pure 1-to-1 wrapper - no error handling changes, exact same behavior as direct invoke/listen calls.
 */

import { getPlatform } from '@/platform';
import type { Transcript, TranscriptUpdate } from '@/types';
import type {
  ModelDownloadCompletePayload,
  TranscriptionErrorPayload,
  TranscriptionStatus,
} from '@/types/platform';

export type {
  ModelDownloadCompletePayload,
  TranscriptionErrorPayload,
  TranscriptionStatus,
};

type UnlistenFn = () => void;

/**
 * Transcript Service
 * Singleton service for managing transcription operations and transcript history
 */
export class TranscriptService {
  /**
   * Get transcript history from backend (for reload sync)
   * @returns Promise<Transcript[]>
   */
  async getTranscriptHistory(): Promise<Transcript[]> {
    const platform = await getPlatform();
    return platform.transcripts.getHistory();
  }

  /**
   * Get current transcription queue status
   * @returns Promise with transcription status
   */
  async getTranscriptionStatus(): Promise<TranscriptionStatus> {
    const platform = await getPlatform();
    return platform.transcripts.getStatus();
  }

  // Event Listeners

  /**
   * Listen for real-time transcript updates
   * @param callback - Function to call when new transcript segment arrives
   * @returns Promise that resolves to unlisten function
   */
  async onTranscriptUpdate(callback: (update: TranscriptUpdate) => void): Promise<UnlistenFn> {
    const platform = await getPlatform();
    return platform.transcripts.onTranscriptUpdate(callback);
  }

  /**
   * Listen for transcription-complete event
   * @param callback - Function to call when transcription processing is complete
   * @returns Promise that resolves to unlisten function
   */
  async onTranscriptionComplete(callback: () => void): Promise<UnlistenFn> {
    const platform = await getPlatform();
    return platform.transcripts.onTranscriptionComplete(callback);
  }

  /**
   * Listen for transcription-error event (structured errors)
   * @param callback - Function to call when transcription error occurs
   * @returns Promise that resolves to unlisten function
   */
  async onTranscriptionError(callback: (error: TranscriptionErrorPayload) => void): Promise<UnlistenFn> {
    const platform = await getPlatform();
    return platform.transcripts.onTranscriptionError(callback);
  }

  /**
   * Listen for transcript-error event (legacy error format)
   * @param callback - Function to call when transcript error occurs
   * @returns Promise that resolves to unlisten function
   */
  async onTranscriptError(callback: (error: string) => void): Promise<UnlistenFn> {
    const platform = await getPlatform();
    return platform.transcripts.onTranscriptError(callback);
  }

  /**
   * Listen for Whisper model download complete event
   * @param callback - Function to call when Whisper model download completes
   * @returns Promise that resolves to unlisten function
   */
  async onModelDownloadComplete(callback: (modelName: string) => void): Promise<UnlistenFn> {
    const platform = await getPlatform();
    return platform.models.onWhisperDownloadComplete((event) => {
      callback(event.modelName);
    });
  }

  /**
   * Listen for Parakeet model download complete event
   * @param callback - Function to call when Parakeet model download completes
   * @returns Promise that resolves to unlisten function
   */
  async onParakeetModelDownloadComplete(callback: (modelName: string) => void): Promise<UnlistenFn> {
    const platform = await getPlatform();
    return platform.models.onParakeetDownloadComplete((event) => {
      callback(event.modelName);
    });
  }
}

// Export singleton instance
export const transcriptService = new TranscriptService();
