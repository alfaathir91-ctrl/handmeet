import { afterEach, expect, spyOn, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StatusSettings } from '../../src/components/StatusSettings';
import * as microphone from '../../src/lib/microphone-status';
import { createWebPlatform, setPlatformForTesting } from '../../src/platform';
import type { ServerStatus } from '../../src/types/platform';

const GIB = 1024 ** 3;
const ready: ServerStatus = {
  whisper: { state: 'ready', port: 8178, models: ['ggml-small.bin'], models_dir: 'C:\\models' },
  ollama: { state: 'ready', models: ['qwen3.5:2b'] },
  disk: { state: 'ready', free_bytes: 7.6 * GIB, minimum_bytes: 2 * GIB, recommended_bytes: 4 * GIB, data_dir: 'C:\\data' },
};

let renderer: ReactTestRenderer | undefined;
const microphoneStatus = spyOn(microphone, 'getMicrophoneStatus');
afterEach(async () => {
  if (renderer) await act(async () => renderer!.unmount());
  renderer = undefined;
  setPlatformForTesting(null);
});

async function render(status: () => Promise<ServerStatus>, mic: microphone.MicrophoneStatus) {
  const web = createWebPlatform();
  setPlatformForTesting({ ...web, system: { ...web.system, getServerStatus: status } });
  microphoneStatus.mockResolvedValue(mic);
  await act(async () => { renderer = create(<StatusSettings />); });
  const icons = renderer!.root.findAll((node) => node.type === 'svg' && node.props.role === 'img');
  return { text: JSON.stringify(renderer!.toJSON()), levels: icons.map((icon) => icon.props['aria-label']) };
}

test('everything ready shows no fixes', async () => {
  const { text, levels } = await render(async () => ready, { state: 'ready', devices: ['Headset'] });
  expect(levels).toHaveLength(7);
  expect(new Set(levels)).toEqual(new Set(['Ready']));
  expect(text).toContain('7.6 GB');
  expect(text).not.toContain('ollama pull');
});

test('every missing part explains how to fix it', async () => {
  const { text, levels } = await render(async () => ({
    whisper: { ...ready.whisper, state: 'not_running', models: [] },
    ollama: { state: 'not_installed', models: [] },
    disk: { ...ready.disk, state: 'full', free_bytes: GIB },
  }), { state: 'blocked', devices: [] });
  expect(levels.filter((level) => level === 'Not ready')).toHaveLength(6);
  for (const fix of ['whisper-server.exe', 'ggml-small.bin', 'ollama.com/download', 'ollama pull', 'allow the microphone', '2.0 GB']) {
    expect(text).toContain(fix);
  }
});

test('an unreachable server is explained and the microphone is still checked', async () => {
  const { text } = await render(async () => { throw new Error('The HandMeet server is not running.'); }, { state: 'ready', devices: ['Headset'] });
  expect(text).toContain('The HandMeet server is not running.');
  expect(text).toContain('python -m handmeet_server');
  expect(text).toContain('Headset');
});
