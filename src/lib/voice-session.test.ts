import { describe, expect, it } from "vitest";
import { createVoiceSession, pendingAfterManualPhoneEdit } from "./voice-session";

describe("voice session guard", () => {
  it("drops a late transcription after the user cancels / types", () => {
    const s = createVoiceSession();
    const take = s.begin();
    s.invalidate(); // user typed or pressed stop while transcription in flight
    expect(s.isCurrent(take)).toBe(false);
  });

  it("keeps the result of the current take", () => {
    const s = createVoiceSession();
    const take = s.begin();
    expect(s.isCurrent(take)).toBe(true);
  });

  it("an older take never wins over a newer one", () => {
    const s = createVoiceSession();
    const first = s.begin();
    const second = s.begin();
    expect(s.isCurrent(first)).toBe(false);
    expect(s.isCurrent(second)).toBe(true);
  });
});

describe("manual phone correction after wrong dictation", () => {
  it("clears the stale phone review so the typed number is the one used", () => {
    const wrong = { field: "phone", text: "0611111111" };
    expect(pendingAfterManualPhoneEdit(wrong)).toBeNull();
  });

  it("does not touch a pending review of another field", () => {
    const name = { field: "name", text: "Mustafa" };
    expect(pendingAfterManualPhoneEdit(name)).toBe(name);
  });
});
