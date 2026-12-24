/**
 * HTTP client for the local HandMeet server (`server/`), used only by the web
 * adapter. The server also serves this page, so every path is same-origin.
 */

export class ServerError extends Error {
  /** HTTP status, or null when the server did not answer at all. */
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'ServerError';
    this.status = status;
  }
}

export function serverRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown
): Promise<T> {
  return send<T>(path, {
    method,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
}

/** Streams a file from disk, so its size does not matter for memory. */
export function serverUpload<T>(path: string, file: Blob, signal: AbortSignal): Promise<T> {
  return send<T>(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
    signal,
  });
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ServerError('The HandMeet server is not running. Start it, then try again.', null);
  }

  if (response.status === 204) return undefined as T;
  // Anything that is not JSON came from something other than the HandMeet server.
  const data = await response.json().catch(() => undefined);
  if (response.ok && data !== undefined) return data as T;
  const detail = typeof data?.detail === 'string' ? data.detail : null;
  throw new ServerError(
    detail ?? `The HandMeet server could not handle this request (${response.status}).`,
    response.status
  );
}
