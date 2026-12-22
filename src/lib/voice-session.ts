/**
 * Tiny guard for async voice takes: each recording gets a token, and any
 * cancel/manual edit invalidates it so a late transcription is dropped
 * instead of overwriting what the user typed afterwards.
 */
export function createVoiceSession() {
  let gen = 0;
  return {
    begin: () => ++gen,
    invalidate: () => {
      gen++;
    },
    isCurrent: (token: number) => token === gen,
  };
}

export type PendingVoice = { field: string; text: string } | null;

/**
 * Manual typing in the main phone box always wins: it drops a stale phone
 * review (so its confirm can't overwrite the typed number) and keeps others.
 */
export function pendingAfterManualPhoneEdit<P extends PendingVoice>(pending: P): P | null {
  return pending && pending.field === "phone" ? null : pending;
}

/** Exactly one active voice take across field microphones and recording sheets. */
let activeVoice: (() => void) | null = null;
export function claimVoiceInput(cancel: () => void): () => void {
  if (activeVoice && activeVoice !== cancel) activeVoice();
  activeVoice = cancel;
  return () => {
    if (activeVoice === cancel) activeVoice = null;
  };
}
