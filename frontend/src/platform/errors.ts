/**
 * Thrown by adapter methods that exist in the contract but are not wired to a
 * runtime implementation yet. Later phases replace these with real calls.
 */
export class PlatformNotImplementedError extends Error {
  readonly port: string;
  readonly method: string;

  constructor(port: string, method: string) {
    super(`[platform] ${port}.${method} is not implemented yet (Phase 1 skeleton).`);
    this.name = 'PlatformNotImplementedError';
    this.port = port;
    this.method = method;
  }
}
