/**
 * Shared test helper: a fake Tauri bridge behind the real Tauri adapter.
 *
 * Tests inject the resulting `Platform` with `setPlatformForTesting` instead
 * of mocking `@tauri-apps/*` modules directly.
 */
import { createTauriPlatform } from '../../src/platform/tauri';
import type { TauriBridge, TauriEvent } from '../../src/platform/tauri';
import type { Platform } from '../../src/platform/types';

export interface InvokeCall {
  command: string;
  args?: Record<string, unknown>;
}

export interface ListenCall {
  event: string;
  handler: (event: TauriEvent<unknown>) => void;
  active: boolean;
  unlisten: () => void;
}

export interface EmitCall {
  event: string;
  payload?: unknown;
}

export interface FakePlatformHarness {
  platform: Platform;
  invokeCalls: InvokeCall[];
  listenCalls: ListenCall[];
  emitCalls: EmitCall[];
  onInvoke(handler: (command: string, args?: Record<string, unknown>) => unknown): void;
  deliver(event: string, payload?: unknown): number;
  restore(): void;
}

export function createFakePlatform(): FakePlatformHarness {
  const invokeCalls: InvokeCall[] = [];
  const listenCalls: ListenCall[] = [];
  const emitCalls: EmitCall[] = [];
  let invokeHandler: (command: string, args?: Record<string, unknown>) => unknown = () => undefined;

  const bridge: TauriBridge = {
    invoke: async <T>(command: string, args?: Record<string, unknown>) => {
      invokeCalls.push({ command, args });
      return (await invokeHandler(command, args)) as T;
    },
    listen: async <T>(event: string, handler: (event: TauriEvent<T>) => void) => {
      const call: ListenCall = {
        event,
        handler: handler as (event: TauriEvent<unknown>) => void,
        active: true,
        unlisten: () => {
          call.active = false;
        },
      };
      listenCalls.push(call);
      return call.unlisten;
    },
    emit: async (event: string, payload?: unknown) => {
      emitCalls.push({ event, payload });
    },
  };

  return {
    platform: createTauriPlatform(bridge),
    invokeCalls,
    listenCalls,
    emitCalls,
    onInvoke(handler) {
      invokeHandler = handler;
    },
    deliver(event, payload) {
      let delivered = 0;
      for (const call of listenCalls) {
        if (call.active && call.event === event) {
          delivered += 1;
          call.handler({ event, id: delivered, payload });
        }
      }
      return delivered;
    },
    restore() {
      for (const call of listenCalls) {
        call.active = false;
      }
    },
  };
}
