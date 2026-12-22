/** An Android permission as the screens see it: `prompt` means Android can still ask. */
export type PermissionStatus = 'granted' | 'denied' | 'prompt';

/** From Capacitor's state, which also has "prompt-with-rationale". */
export function toPermissionStatus(state: string): PermissionStatus {
  return state === 'granted' || state === 'denied' ? state : 'prompt';
}
