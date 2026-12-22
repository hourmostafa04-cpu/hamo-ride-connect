import { describe, expect, it } from "vitest";
import { encodeWav, voiceActivity } from "./audio-recorder";

describe("WAV capture format", () => {
  it.each([16000, 44100, 48000])(
    "encodes one second from %i Hz at 16 kHz mono PCM",
    async (rate) => {
      const input = Float32Array.from({ length: rate }, (_, i) => Math.sin(i * 0.15) * 0.5);
      const blob = encodeWav([input.slice(0, rate / 2), input.slice(rate / 2)], rate);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const v = new DataView(bytes.buffer);
      expect(blob.type).toBe("audio/wav");
      expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("RIFF");
      expect(new TextDecoder().decode(bytes.slice(8, 12))).toBe("WAVE");
      expect(v.getUint32(4, true)).toBe(bytes.length - 8);
      expect(v.getUint16(20, true)).toBe(1);
      expect(v.getUint16(22, true)).toBe(1);
      expect(v.getUint32(24, true)).toBe(16000);
      expect(v.getUint16(34, true)).toBe(16);
      expect(v.getUint32(40, true)).toBe(32000);
      expect(bytes.length).toBe(32044);
    },
  );
  it("clips the signal instead of wrapping integer PCM", async () => {
    const v = new DataView(await encodeWav([new Float32Array([-2, 0, 2])], 16000).arrayBuffer());
    expect(v.getInt16(44, true)).toBe(-32768);
    expect(v.getInt16(46, true)).toBe(0);
    expect(v.getInt16(48, true)).toBe(32767);
  });
});

describe("voice activity before encoding", () => {
  it("does not interpret a single loud click as speech", () => {
    const frame = new Float32Array(4096);
    frame[17] = 0.7;
    expect(voiceActivity(frame, 0).audible).toBe(false);
  });
  it("does not treat quiet background noise as speech", () => {
    const frame = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(i * 0.7) * 0.003);
    expect(voiceActivity(frame, 0.001).audible).toBe(false);
  });
  it("retains a quiet sustained voice-like signal", () => {
    const frame = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(i * 0.12) * 0.018);
    expect(voiceActivity(frame, 0.001).audible).toBe(true);
  });
});
