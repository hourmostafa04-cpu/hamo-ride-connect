import assert from "node:assert/strict";
import { fromJSON, toCrossJSON } from "seroval";
import { launchSmokeBrowser } from "./smoke-browser.mjs";
const browser = await launchSmokeBrowser();
const app = "http://127.0.0.1:4178";
const userId = "a9b991cf-00c1-4eb0-abb1-cc02ccacc111";
const base64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const token =
  base64({ alg: "HS256", typ: "JWT" }) +
  "." +
  base64({ sub: userId, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 }) +
  ".test_only";
let checks = 0;
function check(value, label) {
  assert.ok(value, label);
  checks++;
  console.log("PASS", label);
}
async function setup(role, language, authenticated = true) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    deviceScaleFactor: 1,
    hasTouch: true,
    geolocation: { latitude: 33.57, longitude: -7.59 },
    permissions: ["geolocation"],
  });
  // Synthetic capture only: no physical microphone, external ASR or personal audio.
  await context.addInitScript(() => {
    window.__voiceFixture = { delay: 0, deny: false, opened: 0, closed: 0, active: 0 };
    if (window.speechSynthesis) {
      Object.defineProperty(window.speechSynthesis, "speak", {
        configurable: true,
        value: (u) => setTimeout(() => u.onend?.(), 20),
      });
      Object.defineProperty(window.speechSynthesis, "cancel", {
        configurable: true,
        value: () => {},
      });
      Object.defineProperty(window.speechSynthesis, "resume", {
        configurable: true,
        value: () => {},
      });
    }
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        const v = window.__voiceFixture;
        await new Promise((resolve) => setTimeout(resolve, v.delay));
        if (v.deny) throw new DOMException("test permission denied", "NotAllowedError");
        v.opened++;
        v.active++;
        let stopped = false;
        return {
          getTracks: () => [
            {
              stop() {
                if (!stopped) {
                  stopped = true;
                  v.closed++;
                  v.active--;
                }
              },
            },
          ],
        };
      },
    });
    class TestAudioContext {
      sampleRate = 48000;
      destination = {};
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} };
      }
      createGain() {
        return { gain: { value: 0 }, connect() {}, disconnect() {} };
      }
      createScriptProcessor() {
        let timer;
        const processor = {
          onaudioprocess: null,
          connect() {
            timer = setInterval(() => {
              const frame = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(i * 0.2) * 0.09);
              processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => frame } });
            }, 70);
          },
          disconnect() {
            clearInterval(timer);
          },
        };
        return processor;
      }
    }
    Object.defineProperty(window, "AudioContext", { configurable: true, value: TestAudioContext });
  });
  const phone = role === "driver" ? "0700000009" : "0600000009";
  let user = {
    id: userId,
    aud: "authenticated",
    role: "authenticated",
    phone: "212" + phone.slice(1),
    app_metadata: { provider: "phone", providers: ["phone"] },
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  let account = {
    name: role === "driver" ? "Test Driver" : "Test Shipper",
    phone,
    role,
    truckTons: "4 طن",
    truckType: "سطافيط",
    available: true,
  };
  let row = {
    phone,
    name: account.name,
    role,
    truck_tons: account.truckTons,
    truck_type: account.truckType,
    available: true,
    profile: { displayPhone: phone },
  };
  const session = {
    access_token: token,
    refresh_token: "test-only-refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user,
  };
  await context.addInitScript(
    ({ session, account, language, authenticated }) => {
      if (authenticated) {
        localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
        localStorage.setItem("hamoula-account", JSON.stringify(account));
      }
      localStorage.setItem("hamoula-accounts-migrated", "1");
      localStorage.setItem("hamoula.lang.v1", language);
    },
    { session, account, language, authenticated },
  );
  const makeLoad = (id, shipper, cargo, capacity) => ({
    id,
    shipper,
    shipper_phone: "0600000009",
    pickup: "الدار البيضاء",
    destination: "الرباط",
    cargo,
    capacity,
    pickup_point: { lat: 33.57, lng: -7.59 },
    destination_point: { lat: 34.02, lng: -6.84 },
    truck: "staffit",
    price: 350,
    voice_note: null,
    status: "open",
    trip_status: "searching",
    accepted_offer: null,
    created_at: new Date().toISOString(),
  });
  const loads = [
    makeLoad("load-test-a", "Fixture Furniture", "أثاث", "1 طن"),
    makeLoad("load-test-b", "Fixture Materials", "Matériaux", "2 طن"),
    makeLoad("load-test-c", "Fixture Heavy", "مواد بناء", "20 طن"),
  ];
  const bids = [];
  const writes = {
    rejectBoard: role === "driver",
    rejectBid: true,
    rejectLoad: true,
    bidAttempts: 0,
    loadAttempts: 0,
    published: [],
  };
  const errors = [];
  const voiceQueue = [];
  const voiceRequests = [];
  let blocked = 0;
  await context.routeWebSocket("**/*", (ws) => ws.close());
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    let method = route.request().method();
    if (url.origin === app) {
      if (route.request().method() === "POST" && route.request().headers()["x-tsr-serverfn"]) {
        let input;
        try {
          input = fromJSON(route.request().postDataJSON())?.data;
        } catch {}
        if (input?.audioBase64) {
          const bytes = Buffer.from(input.audioBase64, "base64");
          voiceRequests.push({
            mode: input.mode,
            bytes: bytes.length,
            riff: bytes.subarray(0, 4).toString(),
            rate: bytes.readUInt32LE(24),
            mime: input.mimeType,
          });
          const fixture = voiceQueue.shift();
          if (!fixture || fixture.mode !== input.mode) {
            console.log("Unexpected mock voice request", input.mode, fixture?.mode);
            return route.fulfill({
              status: 200,
              contentType: "application/json",
              headers: { "x-tss-serialized": "true" },
              body: JSON.stringify(toCrossJSON({ result: { text: "", error: "gateway" } })),
            });
          }
          await new Promise((resolve) => setTimeout(resolve, fixture.delay ?? 0));
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            headers: { "x-tss-serialized": "true" },
            body: JSON.stringify(
              toCrossJSON({
                result: fixture.error ? { text: "", error: fixture.error } : { text: fixture.text },
              }),
            ),
          });
        }
      }
      if (url.pathname.startsWith("/api/")) {
        blocked++;
        return route.abort();
      }
      return route.continue();
    }
    if (url.origin !== "http://127.0.0.1:47999") {
      blocked++;
      return route.abort();
    }
    let data = [];
    let status = 200;
    if (method === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": app,
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "GET,POST,PUT,DELETE,PATCH,OPTIONS",
        },
      });
    }
    if (url.pathname === "/auth/v1/user") data = user;
    else if (url.pathname === "/rest/v1/app_users" && method === "GET")
      data = url.searchParams.has("phone") ? [row] : [row];
    else if (url.pathname === "/rest/v1/app_users" && method === "POST") {
      let body = route.request().postDataJSON();
      row = { ...row, ...body };
      status = 201;
      data = [];
    } else if (url.pathname === "/rest/v1/loads" && method === "GET") {
      if (writes.rejectBoard) {
        status = 500;
        data = { message: "Synthetic read failure" };
      } else data = loads;
    } else if (url.pathname === "/rest/v1/bids" && method === "GET") data = bids;
    else if (url.pathname === "/rest/v1/bids" && method === "POST") {
      writes.bidAttempts++;
      const body = route.request().postDataJSON();
      if (writes.rejectBid) {
        status = 500;
        data = { message: "Synthetic write failure" };
      } else {
        bids.push({ ...body, created_at: new Date().toISOString() });
        status = 201;
        data = [];
      }
    } else if (url.pathname === "/rest/v1/loads" && method === "POST") {
      writes.loadAttempts++;
      const body = route.request().postDataJSON();
      if (writes.rejectLoad) {
        status = 500;
        data = { message: "Synthetic write failure" };
      } else {
        writes.published.push(body);
        loads.push({ ...body, created_at: new Date().toISOString() });
        status = 201;
        data = [];
      }
    } else if (method === "POST" || method === "DELETE" || method === "PATCH") {
      status = 201;
      data = [];
    }
    return route.fulfill({
      status,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": app,
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET,POST,PUT,DELETE,PATCH,OPTIONS",
      },
      body: JSON.stringify(data),
    });
  });
  const p = await context.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  return { p, context, errors, bids, writes, voiceQueue, voiceRequests, blocked: () => blocked };
}

try {
  const s = await setup("shipper", "ar");
  const p = s.p;
  await p.goto(app + "/request", { waitUntil: "domcontentloaded" });
  await p.getByRole("heading", { name: "طلب نقل بضاعة", exact: true }).waitFor({ timeout: 12000 });
  const price = p.getByLabel("الثمن بالدرهم", { exact: true });
  const weight = p.getByLabel("الوزن بالكيلو", { exact: true });
  const cargo = p.getByPlaceholder("مثال: رملة، خضرة، أجهزة...");
  const priceMic = p.getByRole("button", { name: "تسجيل صوتي للثمن", exact: true });
  const weightMic = p.getByRole("button", { name: "تسجيل صوتي للوزن", exact: true });
  const cargoMic = p.getByRole("button", { name: "تسجيل صوتي لنوع السلعة", exact: true });
  async function record(mic, fixture) {
    s.voiceQueue.push(fixture);
    const count = s.voiceRequests.length;
    await mic.click();
    await p.waitForFunction(() => window.__voiceFixture.active === 1);
    await p.waitForTimeout(380);
    await mic.click();
    await p.waitForFunction(() => window.__voiceFixture.active === 0);
    for (let i = 0; i < 50 && s.voiceRequests.length === count; i++) await p.waitForTimeout(100);
    assert.equal(s.voiceRequests.length, count + 1, "exactly one transcription per completed take");
  }
  await p.getByRole("button", { name: "الدار البيضاء", exact: true }).first().click();
  await p.getByRole("button", { name: "طنجة", exact: true }).last().click();
  await p.getByRole("button", { name: /سطافيط/ }).click();
  await record(priceMic, { mode: "price", text: "ألف وخمسمية درهم" });
  await p.waitForFunction(
    () => document.querySelector('input[aria-label="الثمن بالدرهم"]').value === "1500",
  );
  check((await price.inputValue()) === "1500", "Darija price stays one numeric MAD value");
  check(
    s.voiceRequests.every(
      (r) => r.riff === "RIFF" && r.rate === 16000 && r.mime === "audio/wav" && r.bytes > 2048,
    ),
    "actual encoded WAV is valid 16 kHz mono input",
  );
  await record(weightMic, { mode: "weight", text: "طن ونص" });
  await p.waitForFunction(
    () => document.querySelector('input[aria-label="الوزن بالكيلو"]').value === "1500",
  );
  check(
    (await weight.inputValue()) === "1500" && (await price.inputValue()) === "1500",
    "weight becomes kg without altering price",
  );
  await record(cargoMic, { mode: "cargo", text: "زليج" });
  await p.waitForFunction(
    () => document.querySelector('[data-testid="cargo-field"] input').value === "زليج",
  );
  check((await cargo.inputValue()) === "زليج", "cargo only fills its own field");
  await record(priceMic, { mode: "price", text: "جوج طن" });
  await p.getByText("ما فهمناش الثمن بالدرهم — قول ثمن واحد", { exact: true }).waitFor();
  check((await price.inputValue()) === "1500", "weight speech cannot corrupt price");
  await record(priceMic, { mode: "price", text: "3000 درهم", delay: 900 });
  await price.fill("1700");
  await p.waitForTimeout(1150);
  check(
    (await price.inputValue()) === "1700",
    "a late result cannot overwrite a manually corrected price",
  );
  await p.evaluate(() => {
    window.__voiceFixture.delay = 650;
  });
  const before = s.voiceRequests.length;
  await priceMic.click();
  await p.waitForTimeout(80);
  await price.fill("1800");
  await p.waitForTimeout(850);
  check(
    (await p.evaluate(() => window.__voiceFixture.active === 0)) &&
      s.voiceRequests.length === before,
    "permission result arriving after cancel closes mic without transcription",
  );
  await p.evaluate(() => {
    window.__voiceFixture.delay = 0;
  });
  await priceMic.click();
  await p.waitForFunction(() => window.__voiceFixture.active === 1);
  await cargoMic.click();
  await p.waitForTimeout(400);
  check(
    (await p.evaluate(() => window.__voiceFixture.active === 1)) &&
      s.voiceRequests.length === before,
    "switching fields stops the older mic without sending its audio",
  );
  await cargo.fill("خشب");
  await p.waitForFunction(() => window.__voiceFixture.active === 0);
  await record(priceMic, { mode: "price", error: "gateway" });
  await p.getByText("خدمة الصوت ما جاوباتش — تحقق من الاتصال وعاود", { exact: true }).waitFor();
  check((await price.inputValue()) === "1800", "gateway failure preserves the existing amount");
  const cityMic = p.getByRole("button", { name: "تسجيل صوتي لـ نقطة الانطلاق", exact: true });
  await record(cityMic, { mode: "city", text: "كازا" });
  await p.getByText("ختار المكان من اللائحة", { exact: true }).waitFor();
  check(
    (await p.getByPlaceholder("كتب المدينة: الدار البيضاء / Casablanca").inputValue()) === "كازا",
    "city transcript is shown for selection rather than guessing a point",
  );
  await p.getByRole("button", { name: "الدار البيضاء المغرب", exact: true }).first().click();
  await weight.fill("5000");
  await p.getByRole("button", { name: "إرسال الطلب", exact: true }).click();
  await p.getByText("الوزن أكبر من حمولة الشاحنة المختارة", { exact: true }).waitFor();
  check(s.writes.loadAttempts === 0, "over-capacity spoken or typed weight blocks publishing");
  await weight.fill("1500");
  const d = await setup("driver", "fr");
  await d.p.goto(app + "/driver", { waitUntil: "domcontentloaded" });
  await d.p.getByRole("button", { name: "Réessayer", exact: true }).waitFor({ timeout: 12000 });
  d.writes.rejectBoard = false;
  await d.p.getByRole("button", { name: "Réessayer", exact: true }).click();
  await d.p.getByText("Fixture Furniture", { exact: true }).waitFor({ timeout: 12000 });
  await d.p.evaluate(() => {
    window.__voiceFixture.deny = true;
  });
  await d.p
    .locator("article")
    .filter({ hasText: "Fixture Furniture" })
    .getByRole("button", { name: "Dicter une offre", exact: true })
    .click();
  await d.p.getByText(/المصادقة على الميكروفون مرفوضة/).waitFor({ timeout: 12000 });
  check(
    await d.p
      .getByRole("button", { name: "Confirmer le texte et envoyer l’offre", exact: true })
      .isDisabled(),
    "no fake voice offer can be sent when mic permission is denied",
  );
  await d.p.evaluate(() => {
    window.__voiceFixture.deny = false;
  });
  d.voiceQueue.push({ mode: "price", text: "ألف وميتين وخمسين درهم" });
  await d.p.getByRole("button", { name: "Supprimer et réenregistrer", exact: true }).click();
  await d.p.waitForFunction(() => window.__voiceFixture.active === 1);
  await d.p.waitForTimeout(430);
  await d.p.getByRole("button", { name: "Arrêter l'enregistrement", exact: true }).click();
  const confirm = d.p.getByRole("button", {
    name: "Confirmer le texte et envoyer l’offre",
    exact: true,
  });
  await d.p.waitForFunction(
    () => document.querySelector("#voice-transcript")?.value === "ألف وميتين وخمسين درهم",
  );
  await confirm.click();
  await d.p.getByText("L’offre n’a pas été enregistrée", { exact: true }).waitFor();
  check(
    (await confirm.isEnabled()) && d.bids.length === 0,
    "failed spoken-price bid retains the review for retry",
  );
  d.writes.rejectBid = false;
  await confirm.click();
  await d.p.getByText(/Offre envoyée : 1250 MAD/).waitFor({ timeout: 12000 });
  check(
    d.bids.length === 1 && d.bids[0].price === 1250 && !d.bids[0].voice_note.audioUrl,
    "confirmed spoken offer uses recognized price, not a default or device-local audio URL",
  );
  const a = await setup("shipper", "ar", false);
  await a.p.goto(app + "/", { waitUntil: "domcontentloaded" });
  await a.p.getByRole("button", { name: "دخول", exact: true }).first().click({ timeout: 12000 });
  const phone = a.p.getByLabel("رقم الهاتف", { exact: true });
  async function phoneTake(fixture) {
    a.voiceQueue.push({ mode: "phone", ...fixture });
    await a.p.getByRole("button", { name: "قول رقم التيليفون", exact: true }).click();
    await a.p.waitForFunction(() => window.__voiceFixture.active === 1, {}, { timeout: 12000 });
    await a.p.waitForTimeout(430);
    await a.p.getByRole("button", { name: "توقيف التسجيل", exact: true }).click();
  }
  await phoneTake({ text: "صفر ستة واحد جوج ثلاثة ربعة خمسة ستة سبعة تمنية" });
  const review = a.p.getByLabel("الرقم اللي فهمنا", { exact: true });
  await review.waitFor({ timeout: 12000 });
  check(
    (await review.inputValue()) === "0612345678",
    "phone dictation uses raw single digits and an editable review",
  );
  await phone.fill("0600000009");
  check(
    (await review.count()) === 0 && (await phone.inputValue()) === "0600000009",
    "manual phone correction removes stale review",
  );
  await phoneTake({ text: "صفر ستة واحد جوج ثلاثة ربعة خمسة ستة سبعة تمنية تسعة" });
  await a.p
    .getByText("سمعنا أكثر من 10 أرقام — عاود قول رقم واحد", { exact: true })
    .waitFor({ timeout: 12000 });
  check(
    (await phone.inputValue()) === "0600000009" && (await review.count()) === 0,
    "overlong spoken phone does not replace valid manually typed phone",
  );
  check(a.errors.length === 0, "phone voice screen has no uncaught errors");
  check(
    s.errors.length === 0 && d.errors.length === 0,
    "voice UI has no uncaught browser exceptions",
  );
  console.log("Voice smoke:", checks, "passed (synthetic audio, mocked transcripts; no real ASR).");
} finally {
  await browser.close();
}
