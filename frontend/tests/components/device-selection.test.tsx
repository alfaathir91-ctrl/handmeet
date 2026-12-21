import { afterEach, expect, mock, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { resetPlatformForTesting, setPlatformForTesting } from '../../src/platform';
import { createFakePlatform, type FakePlatformHarness } from '../helpers/fake-platform';

mock.module('../../src/lib/analytics', () => ({ default: { track: async () => {} } }));
mock.module('../../src/components/ui/tooltip', () => ({ Tooltip: ({ children }: any) => <div>{children}</div>, TooltipTrigger: ({ children }: any) => <div>{children}</div>, TooltipContent: ({ children }: any) => <div>{children}</div> }));
mock.module('../../src/components/ui/select', () => ({
  Select: ({ children }: any) => <div>{children}</div>,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children }: any) => <div>{children}</div>,
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: () => <span />,
}));
const { DeviceSelection } = await import('../../src/components/DeviceSelection');

let renderer: ReactTestRenderer | undefined;
let harness: FakePlatformHarness | undefined;

function setUpPlatform(): void {
  harness = createFakePlatform();
  harness.onInvoke((command) => {
    if (command === 'get_audio_devices') return [];
    if (command === 'get_audio_backend_info') return [];
    if (command === 'get_current_audio_backend') return 'coreaudio';
    return undefined;
  });
  setPlatformForTesting(harness.platform);
}

afterEach(async () => {
  if (renderer) await act(async () => renderer!.unmount());
  renderer = undefined;
  harness?.restore();
  harness = undefined;
  resetPlatformForTesting();
});

test('recording device settings render after loading without OS plugin internals', async () => {
  setUpPlatform();
  await act(async () => {
    renderer = create(<DeviceSelection selectedDevices={{ micDevice: null, systemDevice: null }} onDeviceChange={() => {}} />);
  });
  expect(JSON.stringify(renderer!.toJSON())).toContain('System Audio');
});

test('unavailable saved selections remain selected without resetting preferences', async () => {
  setUpPlatform();
  const changed = mock(() => {});
  await act(async () => {
    renderer = create(<DeviceSelection selectedDevices={{ micDevice: 'Old Mic (input)', systemDevice: null }} onDeviceChange={changed} />);
  });
  expect(JSON.stringify(renderer!.toJSON())).toContain('Old Mic (input)');
  expect(changed).not.toHaveBeenCalled();
});
