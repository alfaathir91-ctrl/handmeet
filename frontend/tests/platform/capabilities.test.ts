import { expect, test } from 'bun:test';
import { capabilitiesFor } from '../../src/platform/capabilities';

test('desktop keeps every capability and web starts with none', () => {
  expect(Object.values(capabilitiesFor('tauri')).every(Boolean)).toBe(true);
  expect(Object.values(capabilitiesFor('web')).some(Boolean)).toBe(false);
  expect(Object.keys(capabilitiesFor('web'))).toEqual(Object.keys(capabilitiesFor('tauri')));
});
