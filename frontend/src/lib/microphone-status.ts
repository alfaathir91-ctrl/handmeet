export type MicrophoneState = 'ready' | 'needs_permission' | 'blocked' | 'not_found' | 'unsupported';

export interface MicrophoneStatus {
  state: MicrophoneState;
  /** Device names. Browsers hide them until permission is granted. */
  devices: string[];
}

/** Checks the microphone without asking for permission or opening it. */
export async function getMicrophoneStatus(): Promise<MicrophoneStatus> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return { state: 'unsupported', devices: [] };
  }

  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
    (device) => device.kind === 'audioinput'
  );
  if (inputs.length === 0) return { state: 'not_found', devices: [] };

  let permission: PermissionState = 'prompt';
  try {
    permission = (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state;
  } catch {
    // Older browsers cannot be asked. Device names are only visible after permission.
    if (inputs.some((device) => device.label)) permission = 'granted';
  }

  const state =
    permission === 'granted' ? 'ready' : permission === 'denied' ? 'blocked' : 'needs_permission';
  // Chrome lists the default and communications devices twice.
  const devices = inputs
    .filter((device) => device.label && !['default', 'communications'].includes(device.deviceId))
    .map((device) => device.label);
  return { state, devices };
}

/** Shows the browser's permission prompt, then closes the microphone again. */
export async function requestMicrophone(): Promise<MicrophoneStatus> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch (error) {
    // The status below explains a refusal or a missing device.
    console.warn('Microphone request failed:', error instanceof Error ? error.name : error);
  }
  return getMicrophoneStatus();
}
