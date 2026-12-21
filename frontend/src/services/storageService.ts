/**
 * Storage Service
 *
 * Handles all meeting storage and retrieval calls through the platform adapter.
 * Pure 1-to-1 wrapper - no error handling changes, exact same behavior as direct invoke calls.
 */

import { getPlatform } from '@/platform';
import type { Transcript } from '@/types';
import type {
  Meeting,
  SaveTranscriptRequest as SaveMeetingRequest,
  SaveTranscriptResponse as SaveMeetingResponse,
} from '@/types/platform';

export type { Meeting, SaveMeetingRequest, SaveMeetingResponse };

/**
 * Storage Service
 * Singleton service for managing meeting storage operations
 */
export class StorageService {
  /**
   * Save meeting transcript to SQLite database
   * @param meetingTitle - Title of the meeting
   * @param transcripts - Array of transcript segments
   * @param folderPath - Optional folder path for audio file
   * @returns Promise with { meeting_id: string }
   */
  async saveMeeting(
    meetingTitle: string,
    transcripts: Transcript[],
    folderPath: string | null
  ): Promise<SaveMeetingResponse> {
    const platform = await getPlatform();
    return platform.meetings.saveTranscript({
      meetingTitle,
      transcripts,
      folderPath,
    });
  }

  /**
   * Get meeting details by ID
   * @param meetingId - ID of the meeting to fetch
   * @returns Promise with meeting details
   */
  async getMeeting(meetingId: string): Promise<Meeting> {
    const platform = await getPlatform();
    return platform.meetings.get(meetingId);
  }

  /**
   * Get list of all meetings
   * @returns Promise with array of meetings
   */
  async getMeetings(): Promise<Meeting[]> {
    const platform = await getPlatform();
    return platform.meetings.list();
  }
}

// Export singleton instance
export const storageService = new StorageService();
