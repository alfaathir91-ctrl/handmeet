import { useCallback } from 'react';
import { getPlatform } from '@/platform';
import { toast } from 'sonner';

interface UseMeetingOperationsProps {
  meeting: any;
}

export function useMeetingOperations({
  meeting,
}: UseMeetingOperationsProps) {

  // Open meeting folder in file explorer
  const handleOpenMeetingFolder = useCallback(async () => {
    try {
      const platform = await getPlatform();
      await platform.meetings.openMeetingFolder(meeting.id);
    } catch (error) {
      console.error('Failed to open meeting folder:', error);
      toast.error(error as string || 'Failed to open recording folder');
    }
  }, [meeting.id]);

  return {
    handleOpenMeetingFolder,
  };
}
