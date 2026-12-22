import assert from "node:assert/strict";
import { launchSmokeBrowser } from "./smoke-browser.mjs";
const browser = await launchSmokeBrowser();
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  deviceScaleFactor: 1,
  hasTouch: true,
});
const errors = [];
const requests = [];
let blocked = 0;
let failSend = true;
let count = 0;
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/*", async (route) => {
  const api = new URL(route.request().url());
  if (api.origin !== "http://127.0.0.1:4178") {
    blocked++;
    return route.abort();
  }
  if (api.pathname === "/api/public/auth-verify-request") {
    requests.push({ type: "request", body: route.request().postDataJSON() });
    return route.fulfill({
      status: failSend ? 502 : 200,
      contentType: "application/json",
      body: JSON.stringify(
        failSend ? { ok: false, error: { message: "Mock delivery rejected" } } : { ok: true },
      ),
    });
  }
  if (api.pathname === "/api/public/auth-verify-check") {
    requests.push({ type: "check", body: route.request().postDataJSON() });
    return route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, error: { message: "Mock invalid code" } }),
    });
  }
  if (api.pathname.startsWith("/api/")) {
    blocked++;
    return route.abort();
  }
  return route.continue();
});
const check = (v, label) => {
  assert.ok(v, label);
  console.log("PASS", label);
  count++;
};
const text = async (v) => {
  await page.getByText(v, { exact: false }).first().waitFor({ state: "visible", timeout: 10000 });
};
try {
  const response = await page.goto("http://127.0.0.1:4178", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await text("اختر نوع الحساب");
  check(response?.status() === 200, "home opens");
  check(
    (await page.getByText("صاحب بضاعة", { exact: true }).isVisible()) &&
      (await page.getByText("صاحب شاحنة", { exact: true }).isVisible()),
    "both user roles displayed",
  );
  check((await page.locator("html").getAttribute("dir")) === "rtl", "Arabic RTL");
  await page.getByRole("button", { name: "Français", exact: true }).click();
  await text("Choisissez le type de compte");
  check(
    (await page.locator("html").getAttribute("dir")) === "ltr",
    "French language switches to LTR",
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await text("Choisissez le type de compte");
  check(
    await page.getByText("Expéditeur", { exact: true }).isVisible(),
    "language persists after reload",
  );
  await page.getByRole("button", { name: "Entrer", exact: true }).first().click();
  await text("Connexion / Inscription");
  const phone = page.getByLabel("Numéro de téléphone", { exact: true });
  const confirmer = page.getByRole("button", { name: "Confirmer", exact: true });
  check(
    (await phone.isVisible()) && (await confirmer.isDisabled()),
    "shipper phone screen + empty blocked",
  );
  await phone.fill("123");
  check(await confirmer.isDisabled(), "invalid phone blocked");
  await phone.fill("0600000009");
  check(await confirmer.isEnabled(), "valid synthetic phone accepted");
  await confirmer.click();
  await text("Mock delivery rejected");
  check(
    requests[0]?.body?.phone === "+212600000009" && requests[0]?.body?.language === "fr",
    "mock OTP request normalized and localized",
  );
  check(await phone.isVisible(), "failed send remains on phone screen");
  failSend = false;
  await confirmer.click();
  await text("Code de confirmation");
  check(
    await page.getByLabel("Code de vérification", { exact: true }).isVisible(),
    "mock accepted send opens OTP screen",
  );
  const otp = page.getByLabel("Code de vérification", { exact: true });
  await otp.fill("111111");
  await text("Mock invalid code");
  check(
    requests.some((r) => r.type === "check") && (await otp.isVisible()),
    "mock invalid code rejected without login",
  );
  await page.getByRole("button", { name: "Changer le numéro", exact: true }).click();
  await phone.waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Retour", exact: true }).click();
  await text("Choisissez le type de compte");
  await page.getByRole("button", { name: "Entrer", exact: true }).last().click();
  await phone.waitFor({ state: "visible" });
  check(await phone.isVisible(), "driver opens registration");
  await phone.fill("0700000009");
  await page.getByRole("button", { name: "العربية", exact: true }).click();
  await text("دخول / تسجيل");
  check(
    (await page.getByLabel("رقم الهاتف", { exact: true }).inputValue()) === "0700000009",
    "changing language preserves number",
  );
  check((await page.locator("html").getAttribute("dir")) === "rtl", "return to Arabic RTL");
  check(errors.length === 0, "no uncaught browser exceptions");
  console.log("RESULT", count, "checks passed; mock OTP only; external requests blocked:", blocked);
} finally {
  await browser.close();
}
