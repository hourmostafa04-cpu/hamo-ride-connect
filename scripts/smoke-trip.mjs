import assert from "node:assert/strict";
import { launchSmokeBrowser } from "./smoke-browser.mjs";
const browser = await launchSmokeBrowser();
const app = "http://127.0.0.1:4178";

const base64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
let checks = 0;
function check(value, label) {
  assert.ok(value, label);
  checks++;
  console.log("PASS", label);
}
const loads = [],
  bids = [],
  ratings = [],
  messages = [];
let rejectStatus = false,
  rejectAcceptance = false,
  statusAttempts = 0;
async function setup(role, language) {
  const userId =
    role === "driver"
      ? "a9b991cf-00c1-4eb0-abb1-cc02ccacc111"
      : "a9b991cf-00c1-4eb0-abb1-cc02ccacc222";
  const token =
    base64({ alg: "HS256", typ: "JWT" }) +
    "." +
    base64({
      sub: userId,
      role: "authenticated",
      aud: "authenticated",
      iat: now,
      exp: now + 3600,
    }) +
    ".test_only";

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
    const path = url.pathname;
    const body = method === "POST" ? route.request().postDataJSON() : null;
    const eq = (field) => url.searchParams.get(field)?.replace(/^eq\./, "");
    const deny = () => {
      status = 403;
      data = { message: "Mock access denied" };
    };
    if (path === "/auth/v1/user") data = user;
    else if (path === "/rest/v1/app_users") {
      if (method === "GET") data = [row];
      else {
        row = { ...row, ...body };
        status = 201;
      }
    } else if (path === "/rest/v1/loads") {
      if (method === "GET") data = loads;
      else if (method === "POST" && role === "shipper" && body.user_id === userId) {
        loads.unshift({ ...body, created_at: new Date().toISOString() });
        status = 201;
      } else deny();
    } else if (path === "/rest/v1/bids") {
      if (method === "GET") data = bids;
      else if (
        method === "POST" &&
        role === "driver" &&
        body.user_id === userId &&
        loads.some((l) => l.id === body.load_id && l.status === "open")
      ) {
        bids.push({ ...body, created_at: new Date().toISOString() });
        status = 201;
      } else deny();
    } else if (path === "/rest/v1/rpc/respond_to_bid") {
      const bid = bids.find((b) => b.id === body._bid_id);
      const load = loads.find((l) => l.id === bid?.load_id);
      if (rejectAcceptance) {
        status = 500;
        data = { message: "Synthetic acceptance failure" };
      } else if (
        load?.user_id !== userId ||
        !bid ||
        bid.status !== "pending" ||
        body._decision !== "accepted"
      )
        deny();
      else {
        bid.status = "accepted";
        for (const other of bids)
          if (other.load_id === load.id && other.id !== bid.id) other.status = "declined";
        Object.assign(load, {
          status: "assigned",
          trip_status: "matched",
          price: bid.price,
          accepted_offer: {
            id: bid.id,
            driver: bid.driver,
            truck: bid.truck,
            plate: bid.plate,
            rating: bid.rating,
            trips: bid.trips,
            price: bid.price,
            eta: bid.eta_min + " دقيقة",
          },
        });
        data = null;
      }
    } else if (path === "/rest/v1/rpc/set_trip_status") {
      statusAttempts++;
      const load = loads.find((l) => l.id === body._load_id);
      const bid = bids.find((b) => b.load_id === load?.id && b.status === "accepted");
      const order = ["matched", "enroute", "loaded", "delivered"];
      if (rejectStatus) {
        status = 500;
        data = { message: "Synthetic trip update failure" };
      } else if (
        !load ||
        bid?.user_id !== userId ||
        order[order.indexOf(load.trip_status) + 1] !== body._status
      )
        deny();
      else {
        load.trip_status = body._status;
        data = null;
      }
    } else if (path === "/rest/v1/trip_ratings") {
      if (method === "GET")
        data = ratings.filter(
          (r) =>
            (!eq("load_id") || r.load_id === eq("load_id")) &&
            (!eq("user_id") || r.user_id === eq("user_id")) &&
            (!eq("ratee_phone") || r.ratee_phone === eq("ratee_phone")),
        );
      else {
        const load = loads.find((l) => l.id === body.load_id);
        const bid = bids.find((b) => b.load_id === load?.id && b.status === "accepted");
        if (
          body.user_id !== userId ||
          load?.trip_status !== "delivered" ||
          ![load?.user_id, bid?.user_id].includes(userId) ||
          ratings.some((r) => r.user_id === userId && r.load_id === body.load_id)
        )
          deny();
        else {
          ratings.push({ ...body, id: "rating-" + ratings.length });
          status = 201;
        }
      }
    } else if (path === "/rest/v1/chat_messages") {
      const load = loads.find((l) => l.id === eq("load_id"));
      const bid = bids.find((b) => b.load_id === load?.id && b.status === "accepted");
      if (method === "GET" && [load?.user_id, bid?.user_id].includes(userId))
        data = messages.filter((m) => m.load_id === load.id);
      else if (method === "HEAD") data = [];
      else deny();
    } else if (path === "/rest/v1/drafts") {
      if (method !== "GET") status = 201;
    } else if (method !== "GET" && method !== "HEAD") {
      deny();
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
  return { p, context, errors, blocked: () => blocked };
}

try {
  const s = await setup("shipper", "ar"),
    d = await setup("driver", "fr");
  await s.p.goto(app + "/request", { waitUntil: "domcontentloaded" });
  await s.p
    .getByRole("heading", { name: "طلب نقل بضاعة", exact: true })
    .waitFor({ timeout: 12000 });
  await s.p.getByRole("button", { name: "استخدم موقعي الحالي", exact: true }).first().click();
  await s.p.getByText(/موقعك الحالي:/).waitFor({ timeout: 12000 });
  await s.p.getByRole("button", { name: "طنجة", exact: true }).last().click();
  await s.p.getByPlaceholder("مثال: رملة، خضرة، أجهزة...").fill("أثاث");
  await s.p.getByRole("button", { name: /سطافيط/ }).click();
  await s.p.getByRole("button", { name: "إرسال الطلب", exact: true }).click();
  await s.p.waitForURL((u) => u.pathname === "/offers", { timeout: 15000 });
  const load = loads[0];
  check(
    load?.pickup_point.lat === 33.57 && load.pickup_point.lng === -7.59,
    "emulated GPS point is preserved in published load",
  );
  check(
    new URL(s.p.url()).searchParams.get("loadId") === load.id,
    "offers target the published load",
  );
  // Unrelated newer load must not divert the trip or its counterpart.
  loads.unshift({
    ...load,
    id: "unrelated-load",
    shipper: "Other customer",
    shipper_phone: "0600000008",
    user_id: "other",
    created_at: new Date().toISOString(),
  });
  await d.p.goto(app + "/driver", { waitUntil: "domcontentloaded" });
  const card = d.p.locator("article").filter({ hasText: "Test Shipper" });
  await card.getByRole("button", { name: "+50 MAD", exact: true }).click({ timeout: 15000 });
  await card.getByText(/Offre envoyée/).waitFor({ timeout: 12000 });
  check(
    bids.length === 1 && bids[0].load_id === load.id,
    "separate driver submits an offer on the correct request",
  );
  await s.p.getByRole("button", { name: "قبول", exact: true }).waitFor({ timeout: 20000 });
  rejectAcceptance = true;
  await s.p.getByRole("button", { name: "قبول", exact: true }).click();
  await s.p
    .getByText("تعذر تنفيذ العملية، حاول مرة أخرى", { exact: true })
    .waitFor({ timeout: 12000 });
  check(
    load.trip_status === "searching" && new URL(s.p.url()).pathname === "/offers",
    "failed acceptance leaves trip unchanged",
  );
  rejectAcceptance = false;
  await s.p.getByRole("button", { name: "قبول", exact: true }).click();
  await s.p.waitForURL("**/tracking", { timeout: 16000 });
  check(
    load.trip_status === "matched" && load.accepted_offer.id === bids[0].id,
    "confirmed acceptance moves shipper to tracking",
  );
  await d.p.waitForURL("**/tracking", { timeout: 22000 });
  await d.p.getByText("Test Shipper", { exact: true }).first().waitFor({ timeout: 12000 });
  check(
    await d.p.getByText("Test Shipper", { exact: true }).first().isVisible(),
    "driver automatically opens the winning trip, not an unrelated load",
  );
  check(
    (await s.p.getByRole("button", { name: "تحديث الحالة الآن", exact: true }).count()) === 0,
    "shipper cannot use driver status controls",
  );
  messages.push({
    id: "fixture-chat-1",
    load_id: load.id,
    sender_phone: "0600000009",
    sender_role: "shipper",
    sender_name: "Test Shipper",
    body: "رسالة اختبار مشتركة",
    voice: null,
    created_at: new Date().toISOString(),
  });
  await d.p.getByText("رسالة اختبار مشتركة", { exact: true }).waitFor({ timeout: 12000 });
  await s.p.getByText("رسالة اختبار مشتركة", { exact: true }).waitFor({ timeout: 12000 });
  check(true, "both parties receive a seeded chat message while realtime is disconnected");
  check(
    await d.p.getByText("06 00 00 00 09", { exact: false }).first().isVisible(),
    "contact displays actual fixture shipper number rather than fabricated phone",
  );
  const update = d.p.getByRole("button", { name: "Mettre à jour", exact: true });
  check(
    (await d.p.getByRole("button", { name: "Terminer le trajet", exact: true }).count()) === 0,
    "cannot finish before loading",
  );
  rejectStatus = true;
  await update.click();
  await d.p
    .getByText("Statut non enregistré, réessayez", { exact: true })
    .waitFor({ timeout: 12000 });
  check(
    load.trip_status === "matched" &&
      (await d.p
        .locator("li")
        .filter({ hasText: "Offre acceptée" })
        .getByText("En cours", { exact: true })
        .isVisible()),
    "failed status change cannot advance the displayed trip",
  );
  rejectStatus = false;
  await update.click();
  await d.p
    .locator("li")
    .filter({ hasText: "Chauffeur en route" })
    .getByText("En cours", { exact: true })
    .waitFor();
  check(load.trip_status === "enroute", "retry commits enroute");
  await update.click();
  await d.p
    .locator("li")
    .filter({ hasText: "Marchandise chargée" })
    .getByText("En cours", { exact: true })
    .waitFor();
  check(load.trip_status === "loaded", "next confirmed step commits loaded");
  await d.p.getByRole("button", { name: "Terminer le trajet", exact: true }).click();
  await d.p.waitForURL("**/trip-details", { timeout: 12000 });
  check(
    load.trip_status === "delivered" && statusAttempts === 4,
    "delivery committed only once, after loading",
  );
  await s.p.getByText("مكتملة", { exact: true }).waitFor({ timeout: 22000 });
  check(
    await s.p.getByText("مكتملة", { exact: true }).isVisible(),
    "shipper receives delivery through polling without reloading",
  );
  await d.p.getByRole("button", { name: "5 étoiles", exact: true }).click();
  await d.p.getByRole("button", { name: "Envoyer l'évaluation", exact: true }).click();
  await d.p.getByText(/Vous avez déjà évalué ce trajet/).waitFor();
  check(
    ratings.length === 1 && ratings[0].ratee_phone === "0600000009",
    "driver rating is saved for the correct shipper",
  );
  await s.p.getByRole("link", { name: "تفاصيل الرحلة والخريطة", exact: true }).click();
  await s.p.getByRole("button", { name: "4 نجوم", exact: true }).click();
  await s.p.getByRole("button", { name: "أرسل التقييم", exact: true }).click();
  await s.p.getByText(/قيّمتي هاد الرحلة من قبل/).waitFor();
  check(
    ratings.length === 2 && ratings[1].ratee_role === "driver",
    "shipper can rate accepted driver",
  );
  await d.p.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("hamoula-board") || "null")?.request?.status === "delivered",
  );
  await d.p.reload({ waitUntil: "domcontentloaded" });
  try {
    await d.p.getByText(/Vous avez déjà évalué ce trajet/).waitFor({ timeout: 12000 });
  } catch (e) {
    console.log(
      "Reload diagnosis",
      d.p.url(),
      await d.p.locator("body").innerText(),
      await d.p.evaluate(
        () => JSON.parse(localStorage.getItem("hamoula-board") || "null")?.request,
      ),
    );
    throw e;
  }
  check(ratings.length === 2, "rating survives reload without duplicate");
  check(
    s.errors.length === 0 && d.errors.length === 0,
    "no uncaught JavaScript errors in the mocked trip",
  );
  console.log("Trip smoke:", checks, "passed (mock backend, no real provider).");
} finally {
  await browser.close();
}
