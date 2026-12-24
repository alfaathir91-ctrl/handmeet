/**
 * Transcription models, audio import and re-transcription on web.
 *
 * The desktop app pushes events for these. The local server only answers
 * questions, so this module asks while something is running and turns the
 * answers into the same events.
 */

import type {
  ImportError,
  ImportProgress,
  ImportResult,
  ModelDownloadCompletePayload,
  ModelDownloadErrorEvent,
  ModelDownloadProgressEvent,
  RetranscriptionError,
  RetranscriptionProgress,
  RetranscriptionResult,
  RetranscriptionStarted,
  StartImportRequest,
  StartRetranscriptionRequest,
  UnlistenFn,
  WhisperModelInfo,
} from './types';
import { ServerError, serverRequest, serverUpload } from './server';

const POLL_MS = 1000;
const MODELS_PATH = '/api/models/whisper';
const modelPath = (name: string) => `${MODELS_PATH}/${encodeURIComponent(name)}`;

interface Job {
  id: string;
  kind: 'import' | 'retranscription';
  state: 'running' | 'complete' | 'failed' | 'cancelled';
  meeting_id: string | null;
  stage: string;
  progress_percentage: number;
  message: string;
  result: unknown;
  error: string | null;
}

class Listeners<T> {
  private callbacks = new Set<(value: T) => void>();

  constructor(private readonly onAdded: () => void) {}

  add = async (callback: (value: T) => void): Promise<UnlistenFn> => {
    // Wrapped, so the same function can be registered twice.
    const entry = (value: T) => callback(value);
    this.callbacks.add(entry);
    this.onAdded();
    return () => {
      this.callbacks.delete(entry);
    };
  };

  emit(value: T): void {
    for (const callback of [...this.callbacks]) callback(value);
  }
}

/** Calls `check` now, and again every second for as long as it returns true. */
function createPoller(check: () => Promise<boolean>): () => void {
  let isRunning = false;
  let isRequested = false;
  const run = async () => {
    isRunning = true;
    try {
      let keepGoing = true;
      while (keepGoing || isRequested) {
        isRequested = false;
        keepGoing = await check();
        if (keepGoing) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
    } finally {
      isRunning = false;
    }
  };
  return () => {
    isRequested = true;
    if (!isRunning) void run();
  };
}

export function createWebModels() {
  const downloading = new Set<string>();
  const list = () => serverRequest<WhisperModelInfo[]>('GET', MODELS_PATH);

  const poll = createPoller(async () => {
    let models: WhisperModelInfo[];
    try {
      models = await list();
    } catch {
      // The server may be restarting. Only a known download is worth waiting for.
      return downloading.size > 0;
    }
    for (const { name, status } of models) {
      if (typeof status === 'object' && 'Downloading' in status) {
        downloading.add(name);
        progress.emit({ modelName: name, progress: status.Downloading.progress });
      } else if (downloading.delete(name)) {
        if (status === 'Available') complete.emit({ modelName: name });
        else {
          const message = typeof status === 'object' && 'Error' in status
            ? status.Error
            : 'The download stopped. Try again to continue it.';
          error.emit({ modelName: name, error: message });
        }
      }
    }
    return downloading.size > 0;
  });
  // A download can already be running when the page opens.
  const progress = new Listeners<ModelDownloadProgressEvent>(poll);
  const complete = new Listeners<ModelDownloadCompletePayload>(poll);
  const error = new Listeners<ModelDownloadErrorEvent>(poll);

  return {
    list,
    async download(name: string): Promise<void> {
      await serverRequest('POST', `${modelPath(name)}/download`);
      downloading.add(name);
      poll();
    },
    async cancelDownload(name: string): Promise<void> {
      // Forget it first, so its end is not reported as an error.
      downloading.delete(name);
      await serverRequest('DELETE', `${modelPath(name)}/download`);
    },
    remove: (name: string) => serverRequest<void>('DELETE', modelPath(name)),
    onProgress: progress.add,
    onComplete: complete.add,
    onError: error.add,
  };
}

export function createWebTranscription() {
  let currentJobId: string | null = null;
  let upload: AbortController | null = null;

  const readJob = () => serverRequest<Job | null>('GET', '/api/jobs/current');

  const poll = createPoller(async () => {
    let job: Job | null;
    try {
      job = await readJob();
    } catch {
      return currentJobId !== null;
    }
    if (job?.state === 'running') {
      currentJobId = job.id;
      const { stage, progress_percentage, message, meeting_id } = job;
      if (job.kind === 'import') importProgress.emit({ stage, progress_percentage, message });
      else againProgress.emit({ meeting_id: meeting_id ?? '', stage, progress_percentage, message });
      return true;
    }
    // Jobs that ended before this page saw them were already reported.
    if (job && job.id === currentJobId) {
      const failure = job.error ?? 'Something went wrong. Try again.';
      if (job.kind === 'import') {
        if (job.state === 'complete') importComplete.emit(job.result as ImportResult);
        if (job.state === 'failed') importError.emit({ error: failure });
      } else {
        if (job.state === 'complete') againComplete.emit(job.result as RetranscriptionResult);
        if (job.state === 'failed') againError.emit({ meeting_id: job.meeting_id ?? '', error: failure });
      }
    }
    currentJobId = null;
    return false;
  });
  const importProgress = new Listeners<ImportProgress>(poll);
  const importComplete = new Listeners<ImportResult>(poll);
  const importError = new Listeners<ImportError>(poll);
  const againProgress = new Listeners<RetranscriptionProgress>(poll);
  const againComplete = new Listeners<RetranscriptionResult>(poll);
  const againError = new Listeners<RetranscriptionError>(poll);

  const cancel = async () => {
    upload?.abort();
    const id = currentJobId;
    if (id) await serverRequest('DELETE', `/api/jobs/${id}`);
  };

  return {
    async startImport(request: StartImportRequest, file: File): Promise<void> {
      const controller = new AbortController();
      upload = controller;
      try {
        const { job_id } = await serverRequest<{ job_id: string }>('POST', '/api/import', {
          title: request.title,
          extension: file.name.split('.').pop() ?? '',
          size_bytes: file.size,
          language: request.language,
          model: request.model,
        });
        if (controller.signal.aborted) {
          await serverRequest('DELETE', `/api/jobs/${job_id}`);
          return;
        }
        currentJobId = job_id;
        poll();
        try {
          await serverUpload(`/api/import/${job_id}/audio`, file, controller.signal);
        } catch (error) {
          if (controller.signal.aborted) return;
          // Reported here, so the poller must not report it again.
          currentJobId = null;
          // The connection can break before the server's own explanation arrives.
          const job = await readJob().catch(() => null);
          if (job?.id === job_id && job.error) throw new ServerError(job.error, 409);
          throw error;
        }
      } finally {
        if (upload === controller) upload = null;
      }
    },
    async startRetranscription(request: StartRetranscriptionRequest): Promise<RetranscriptionStarted> {
      const started = await serverRequest<RetranscriptionStarted & { job_id: string }>(
        'POST',
        `/api/meetings/${encodeURIComponent(request.meetingId)}/retranscribe`,
        { language: request.language, model: request.model }
      );
      currentJobId = started.job_id;
      poll();
      return { meeting_id: started.meeting_id, message: started.message };
    },
    cancel,
    onImportProgress: importProgress.add,
    onImportComplete: importComplete.add,
    onImportError: importError.add,
    onRetranscriptionProgress: againProgress.add,
    onRetranscriptionComplete: againComplete.add,
    onRetranscriptionError: againError.add,
  };
}
