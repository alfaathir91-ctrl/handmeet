import { afterEach, expect, test } from 'bun:test';
import { createWebModels, createWebTranscription } from '../../src/platform/web-transcription';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

type Answer = (init: RequestInit) => Response | Promise<Response>;

/** Answers each "METHOD path" from its list in order, repeating the last answer. */
function serve(routes: Record<string, Answer[]>) {
  const calls: { route: string; body: unknown }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url}`;
    calls.push({ route, body: init.body });
    const answers = routes[route];
    if (!answers) throw new Error(`Unexpected request: ${route}`);
    return (answers.length > 1 ? answers.shift()! : answers[0])(init);
  }) as typeof fetch;
  return calls;
}

const json = (value: unknown, status = 200): Answer => () => Response.json(value, { status });
const noContent: Answer = () => new Response(null, { status: 204 });
const model = (status: unknown) => json([{ name: 'small', status }]);
const job = (fields: object) => json({
  id: 'j-1', kind: 'import', state: 'running', meeting_id: null, stage: 'transcribing',
  progress_percentage: 40, message: 'Transcribing', result: null, error: null, ...fields,
});
const file = new File(['audio'], 'Rapat.Mingguan.MP3');
const request = { sourcePath: 'web-file:1', title: 'Rapat', language: 'id', model: 'small', provider: 'localWhisper' };

async function until(condition: () => boolean) {
  const deadline = Date.now() + 4000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function watchModels(models: ReturnType<typeof createWebModels>) {
  const events: unknown[] = [];
  void models.onProgress((event) => events.push(['progress', event.progress]));
  void models.onComplete((event) => events.push(['complete', event.modelName]));
  void models.onError((event) => events.push(['error', event.error]));
  return events;
}

function watchJobs(transcription: ReturnType<typeof createWebTranscription>) {
  const events: unknown[] = [];
  void transcription.onImportProgress((event) => events.push(['progress', event.progress_percentage]));
  void transcription.onImportComplete((event) => events.push(['complete', event.meeting_id]));
  void transcription.onImportError((event) => events.push(['error', event.error]));
  void transcription.onRetranscriptionComplete((event) => events.push(['again', event.meeting_id]));
  void transcription.onRetranscriptionError((event) => events.push(['again-error', event.meeting_id, event.error]));
  return events;
}

test('a download that was already running reports progress and then completes once', async () => {
  serve({ 'GET /api/models/whisper': [model({ Downloading: { progress: 30 } }), model('Available')] });
  const events = watchModels(createWebModels());
  await until(() => events.some((event) => (event as string[])[0] === 'complete'));
  expect(events.filter((event) => (event as string[])[0] === 'complete')).toEqual([['complete', 'small']]);
  expect(events).toContainEqual(['progress', 30]);
});

test('models that are not downloading fire nothing', async () => {
  const calls = serve({ 'GET /api/models/whisper': [model('Available')] });
  const events = watchModels(createWebModels());
  await until(() => calls.length > 0);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(events).toEqual([]);
});

test('a failed download gives the server\'s reason, and a cancelled one is not an error', async () => {
  serve({
    'POST /api/models/whisper/small/download': [json({}, 202)],
    'DELETE /api/models/whisper/small/download': [noContent],
    'GET /api/models/whisper': [model({ Error: 'The connection was lost.' })],
  });
  const models = createWebModels();
  const events = watchModels(models);
  await models.download('small');
  await until(() => events.length > 0);
  expect(events).toEqual([['error', 'The connection was lost.']]);

  serve({
    'POST /api/models/whisper/small/download': [json({}, 202)],
    'DELETE /api/models/whisper/small/download': [noContent],
    'GET /api/models/whisper': [model({ Downloading: { progress: 1 } }), model('Missing')],
  });
  events.length = 0;
  await models.download('small');
  await until(() => events.length > 0);
  await models.cancelDownload('small');
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(events).toEqual([['progress', 1]]);
});

test('an import sends the details, then the file, and reports the finished meeting', async () => {
  const calls = serve({
    'POST /api/import': [json({ job_id: 'j-1' }, 202)],
    'PUT /api/import/j-1/audio': [json({}, 202)],
    'GET /api/jobs/current': [job({}), job({ state: 'complete', result: { meeting_id: 'm-9' } })],
  });
  const transcription = createWebTranscription();
  await transcription.startImport(request, file);
  const events = watchJobs(transcription);
  await until(() => events.some((event) => (event as string[])[0] === 'complete'));
  expect(events.at(-1)).toEqual(['complete', 'm-9']);
  expect(JSON.parse(calls[0].body as string)).toEqual({
    title: 'Rapat', extension: 'MP3', size_bytes: 5, language: 'id', model: 'small',
  });
  expect(calls.find((call) => call.route.startsWith('PUT'))!.body).toBe(file);
});

test('a job that ended before the page opened is not reported again', async () => {
  const calls = serve({ 'GET /api/jobs/current': [job({ state: 'complete', result: { meeting_id: 'm-9' } })] });
  const events = watchJobs(createWebTranscription());
  await until(() => calls.length > 0);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(events).toEqual([]);
});

test('a broken upload gives the reason the server recorded', async () => {
  serve({
    'POST /api/import': [json({ job_id: 'j-1' }, 202)],
    'PUT /api/import/j-1/audio': [() => { throw new TypeError('Failed to fetch'); }],
    'GET /api/jobs/current': [job({ state: 'failed', error: 'The disk is full.' })],
  });
  await expect(createWebTranscription().startImport(request, file)).rejects.toThrow('The disk is full.');
});

test('cancelling stops the upload and the job without an error', async () => {
  const calls = serve({
    'POST /api/import': [json({ job_id: 'j-1' }, 202)],
    'PUT /api/import/j-1/audio': [(init) => new Promise((_, reject) => {
      init.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })],
    'GET /api/jobs/current': [job({}), job({ state: 'cancelled' })],
    'DELETE /api/jobs/j-1': [noContent],
  });
  const transcription = createWebTranscription();
  const events = watchJobs(transcription);
  const importing = transcription.startImport(request, file);
  await until(() => calls.some((call) => call.route.startsWith('PUT')));
  await transcription.cancel();
  await importing;
  expect(calls.map((call) => call.route)).toContain('DELETE /api/jobs/j-1');
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(events.filter((event) => (event as string[])[0] !== 'progress')).toEqual([]);
});

test('retranscription reports its own result and failure', async () => {
  const started = json({ job_id: 'j-1', meeting_id: 'm-1', message: 'Started' }, 202);
  serve({
    'POST /api/meetings/m-1/retranscribe': [started],
    'GET /api/jobs/current': [job({ kind: 'retranscription', meeting_id: 'm-1', state: 'failed', error: 'No speech.' })],
  });
  const transcription = createWebTranscription();
  const again = { meetingId: 'm-1', meetingFolderPath: 'x', language: 'en', model: 'base', provider: 'localWhisper' };
  expect(await transcription.startRetranscription(again)).toEqual({ meeting_id: 'm-1', message: 'Started' });
  const events = watchJobs(transcription);
  await until(() => events.length > 0);
  expect(events).toEqual([['again-error', 'm-1', 'No speech.']]);
});
