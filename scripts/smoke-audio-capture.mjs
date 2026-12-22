// Real browser AudioContext, generated non-speech samples, no hardware or live ASR.
import assert from "node:assert/strict";
import { launchSmokeBrowser } from "./smoke-browser.mjs";

const browser = await launchSmokeBrowser();
const app = "http://127.0.0.1:4178";
let checks = 0;
function check(value, label) {
  assert.ok(value, label);
  checks++;
  console.log("PASS", label);
}

try {
  const context = await browser.newContext();
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (url === app + "/audio-capture-test") {
      await route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><button id="start">Run local audio capture</button>',
      });
    } else if (url.startsWith(app + "/")) await route.continue();
    else await route.abort();
  });
  const page = await context.newPage();
  await page.goto(app + "/audio-capture-test");
  await page.evaluate(() => {
    document.querySelector("#start").addEventListener("click", async () => {
      // These use the browser's genuine WebAudio processing graph and a
      // MediaStream generated entirely in memory; getUserMedia is the only stub.
      const { startRecording } = await import("/src/lib/audio-recorder.ts");
      const generator = new AudioContext();
      await generator.resume();
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      window.captureCase = async (kind) => {
        const dest = generator.createMediaStreamDestination();
        const source = generator.createBufferSource();
        const rate = generator.sampleRate;
        const input = generator.createBuffer(1, rate * 4, rate);
        const data = input.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          const time = i / rate;
          if (kind === "voice" || kind === "duration" || kind === "cancel") {
            if (kind !== "voice" || (time >= 0.15 && time < 0.95)) {
              data[i] =
                Math.sin((i * 2 * Math.PI * 210) / rate) * 0.06 +
                Math.sin((i * 2 * Math.PI * 463) / rate) * 0.018;
            }
          } else if (kind === "clicks") {
            data[i] = i % Math.floor(rate / 4) === 0 ? 0.8 : Math.sin(i * 0.49) * 0.001;
          }
        }
        source.buffer = input;
        source.connect(dest);
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
          configurable: true,
          value: async () => {
            source.start(generator.currentTime + 0.2);
            return dest.stream;
          },
        });
        let speech = 0;
        let finish = 0;
        let frameCount = 0;
        let peak = 0;
        let resolved;
        const done = new Promise((resolve) => {
          resolved = resolve;
        });
        const start = performance.now();
        const recorder = await startRecording({
          silenceMs: 450,
          initialSilenceMs: kind === "clicks" ? 1250 : 2000,
          maxDurationMs: kind === "duration" ? 1400 : 3500,
          onSpeech: () => {
            speech++;
          },
          onLevel: (level) => {
            frameCount++;
            peak = Math.max(peak, level);
          },
          onSilence: () => {
            finish++;
            resolved();
          },
        });
        if (kind === "cancel") {
          await sleep(600);
          recorder.cancel();
          await sleep(200);
          source.disconnect();
          return { track: dest.stream.getAudioTracks()[0].readyState, finish, frameCount };
        }
        await Promise.race([done, sleep(5000)]);
        const elapsed = performance.now() - start;
        const blob = await recorder.stop();
        source.disconnect();
        const result = {
          track: dest.stream.getAudioTracks()[0].readyState,
          speech,
          finish,
          elapsed,
          frameCount,
          peak,
          bytes: blob?.size ?? 0,
        };
        if (blob) {
          const wav = await blob.arrayBuffer();
          const header = new DataView(wav);
          result.rate = header.getUint32(24, true);
          result.channels = header.getUint16(22, true);
          result.bits = header.getUint16(34, true);
          const decoded = await generator.decodeAudioData(wav);
          result.duration = decoded.duration;
          result.decoded =
            decoded.length > 0 && decoded.getChannelData(0).some((x) => Math.abs(x) > 0.01);
        }
        return result;
      };
      window.captureReady = true;
    });
  });
  await page.locator("#start").click();
  await page.waitForFunction(() => window.captureReady === true);
  const voice = await page.evaluate(() => window.captureCase("voice"));
  console.log("Synthetic speech-like signal:", JSON.stringify(voice));
  check(voice.frameCount > 4 && voice.speech === 1, "genuine AudioContext captures audible signal");
  check(voice.finish === 1 && voice.elapsed < 3000, "silence automatically finishes the recording");
  check(
    voice.rate === 16000 && voice.channels === 1 && voice.bits === 16 && voice.decoded,
    "real WebAudio can decode the produced 16 kHz mono WAV",
  );
  check(voice.track === "ended", "stop releases the actual MediaStream track");
  const clicks = await page.evaluate(() => window.captureCase("clicks"));
  console.log("Quiet background with clicks:", JSON.stringify(clicks));
  check(
    clicks.frameCount > 4 && clicks.speech === 0 && clicks.bytes === 0 && clicks.finish === 1,
    "isolated loud clicks and quiet background do not create a voice file",
  );
  check(clicks.track === "ended", "initial silence releases the track after stop");
  const duration = await page.evaluate(() => window.captureCase("duration"));
  console.log("Continuous signal:", JSON.stringify(duration));
  check(
    duration.finish === 1 && duration.elapsed < 2200 && duration.bytes > 2048,
    "continuous signal is bounded by capture duration",
  );
  const cancelled = await page.evaluate(() => window.captureCase("cancel"));
  check(
    cancelled.track === "ended" && cancelled.finish === 0 && cancelled.frameCount > 0,
    "cancel releases active capture without emitting completion",
  );
  console.log(`${checks}/8 real WebAudio capture checks passed (synthetic source, no ASR)`);
} finally {
  await browser.close();
}
