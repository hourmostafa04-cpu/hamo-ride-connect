import assert from "node:assert/strict";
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
async function setup(role, language) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    deviceScaleFactor: 1,
    hasTouch: true,
    geolocation: { latitude: 33.57, longitude: -7.59 },
    permissions: ["geolocation"],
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
    ({ session, account, language }) => {
      localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
      localStorage.setItem("hamoula-account", JSON.stringify(account));
      localStorage.setItem("hamoula-accounts-migrated", "1");
      localStorage.setItem("hamoula.lang.v1", language);
    },
    { session, account, language },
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
  let blocked = 0;
  await context.routeWebSocket("**/*", (ws) => ws.close());
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    let method = route.request().method();
    if (url.origin === app) {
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
  return { p, context, errors, bids, writes, blocked: () => blocked };
}
try {
  const d = await setup("driver", "fr");
  await d.p.goto(app + "/driver", { waitUntil: "domcontentloaded" });
  await d.p.getByText("Tableau chauffeur", { exact: true }).waitFor({ timeout: 12000 });
  await d.p.getByRole("button", { name: "Réessayer", exact: true }).waitFor({ timeout: 12000 });
  check(
    await d.p.getByRole("button", { name: "Réessayer", exact: true }).isVisible(),
    "failed board read shows retry instead of an empty list",
  );
  d.writes.rejectBoard = false;
  await d.p.getByRole("button", { name: "Réessayer", exact: true }).click();
  await d.p.getByText("Fixture Furniture", { exact: true }).waitFor({ timeout: 12000 });
  check(
    await d.p.getByText("Fixture Materials", { exact: true }).isVisible(),
    "driver sees compatible mock loads",
  );
  check(
    (await d.p.getByText("Fixture Heavy", { exact: true }).count()) === 0,
    "overweight load hidden",
  );
  await d.p.getByRole("button", { name: "Matériaux", exact: true }).click();
  check(
    (await d.p.getByText("Fixture Materials", { exact: true }).isVisible()) &&
      (await d.p.getByText("Fixture Furniture", { exact: true }).count()) === 0,
    "French cargo filter matches French cargo description",
  );
  await d.p.getByRole("button", { name: "Enregistrer les préférences", exact: true }).click();
  await d.p.getByText("Enregistrées", { exact: true }).waitFor();
  await d.p.reload({ waitUntil: "domcontentloaded" });
  await d.p.getByText("Fixture Materials", { exact: true }).waitFor({ timeout: 12000 });
  check(
    (await d.p.getByText("Fixture Furniture", { exact: true }).count()) === 0,
    "driver filter survives reload",
  );
  const loadCard = d.p.locator("article").filter({ hasText: "Fixture Materials" });
  await loadCard.getByRole("button", { name: "+50 MAD", exact: true }).click();
  await d.p
    .getByText("L’offre n’a pas été enregistrée", { exact: true })
    .waitFor({ timeout: 12000 });
  check(d.writes.bidAttempts === 1 && d.bids.length === 0, "failed mock bid is not shown as sent");
  check(
    await loadCard.getByRole("button", { name: "+50 MAD", exact: true }).isEnabled(),
    "failed bid can be retried",
  );
  d.writes.rejectBid = false;
  await loadCard.getByRole("button", { name: "+50 MAD", exact: true }).click();
  await loadCard.getByText("Offre envoyée : 400 MAD", { exact: false }).waitFor({ timeout: 12000 });
  check(
    d.writes.bidAttempts === 2 && d.bids.length === 1 && d.bids[0].price === 400,
    "retry persists exactly one counter-offer",
  );
  check(d.p.url().endsWith("/driver"), "counter-offer waits on driver page for acceptance");
  await d.p.goto(app + "/", { waitUntil: "domcontentloaded" });
  await d.p.waitForURL("**/driver", { timeout: 12000 });
  check(d.p.url().endsWith("/driver"), "driver cannot enter shipper dashboard through URL");
  check(d.errors.length === 0, "driver view no uncaught exceptions");
  await d.context.close();
  const s = await setup("shipper", "ar");
  await s.p.goto(app + "/", { waitUntil: "domcontentloaded" });
  await s.p
    .getByRole("heading", { name: "طلب نقل بضاعة", exact: true })
    .waitFor({ timeout: 12000 });
  check(
    await s.p.getByText("نقطة الانطلاق", { exact: true }).isVisible(),
    "shipper request form opens",
  );
  const send = s.p.getByRole("button", { name: "إرسال الطلب", exact: true });
  await send.click();
  await s.p.getByText("معلومات ناقصة", { exact: true }).waitFor({ timeout: 10000 });
  check(s.writes.loadAttempts === 0, "incomplete request rejected before database write");
  await s.p.getByRole("button", { name: "الدار البيضاء", exact: true }).first().click();
  await s.p.getByRole("button", { name: "طنجة", exact: true }).last().click();
  await s.p.getByPlaceholder("مثال: رملة، خضرة، أجهزة...").fill("أثاث");
  await s.p.getByRole("button", { name: /سطافيط/ }).click();
  await send.click();
  await s.p.getByText("ما تسجلش الطلب", { exact: true }).waitFor({ timeout: 12000 });
  check(
    s.writes.loadAttempts === 1 && s.writes.published.length === 0,
    "failed request not reported as published",
  );
  check(
    (await s.p.getByPlaceholder("مثال: رملة، خضرة، أجهزة...").inputValue()) === "أثاث",
    "failed request preserves entered cargo",
  );
  s.writes.rejectLoad = false;
  await send.click();
  await s.p.waitForURL((url) => url.pathname === "/offers", { timeout: 12000 });
  check(
    s.writes.loadAttempts === 2 && s.writes.published.length === 1,
    "request retry saves exactly one mock load",
  );
  check(
    s.writes.published[0].cargo === "أثاث" && s.writes.published[0].price > 0,
    "published payload has cargo and nonzero price",
  );
  await s.p.goto(app + "/driver", { waitUntil: "domcontentloaded" });
  await s.p.waitForURL(app + "/", { timeout: 12000 });
  check(s.p.url() === app + "/", "shipper cannot enter driver dashboard through URL");
  check(s.errors.length === 0, "shipper view no uncaught exceptions");
  await s.context.close();
  console.log("RESULT", checks, "isolated mock-account checks passed");
} finally {
  await browser.close();
}
