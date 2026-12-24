'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

/** Sends the user to the model list when nothing can transcribe yet. Web only. */
export function NoTranscriptionModel({ onLeave }: { onLeave: () => void }) {
  const router = useRouter();
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-medium">No transcription model yet</p>
      <p className="mt-1">Choose a model and download it once. After that it works without internet.</p>
      <Button
        size="sm"
        className="mt-3"
        onClick={() => {
          onLeave();
          router.push('/settings?tab=Transcriptionmodels');
        }}
      >
        Choose a model
      </Button>
    </div>
  );
}
