import { expect, test } from 'bun:test';
import { capabilitiesFor } from '../../src/platform/capabilities';

test('desktop keeps every native capability and web only has the local server', () => {
  const { localServer: desktopServer, ...desktop } = capabilitiesFor('tauri');
  const { localServer: webServer, ...web } = capabilitiesFor('web');
  expect(Object.values(desktop).every(Boolean)).toBe(true);
  expect(Object.values(web).some(Boolean)).toBe(false);
  expect([desktopServer, webServer]).toEqual([false, true]);
  expect(Object.keys(capabilitiesFor('web'))).toEqual(Object.keys(capabilitiesFor('tauri')));
});
