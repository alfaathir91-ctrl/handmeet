import { expect, test } from 'bun:test';
import { capabilitiesFor } from '../../src/platform/capabilities';

test('desktop keeps every native capability and web has what its local server offers', () => {
  const { localServer: desktopServer, ...desktop } = capabilitiesFor('tauri');
  const { localServer: webServer, ...web } = capabilitiesFor('web');
  expect(Object.values(desktop).every(Boolean)).toBe(true);
  const enabledOnWeb = Object.entries(web).filter(([, isEnabled]) => isEnabled).map(([name]) => name);
  expect(enabledOnWeb.sort()).toEqual(['audioImport', 'transcriptionModels']);
  expect([desktopServer, webServer]).toEqual([false, true]);
  expect(Object.keys(capabilitiesFor('web'))).toEqual(Object.keys(capabilitiesFor('tauri')));
});
