import { describe, it, expect } from "vitest";
import { isClientDemoEnabled, isServerDemoEnabled } from "./demo-login-policy";

const dev = { DEV: true, PROD: false, MODE: "development" };
describe("client demo policy", () => {
  it("off by default in dev without flag", () => expect(isClientDemoEnabled(dev)).toBe(false));
  it("on only with explicit dev opt-in", () =>
    expect(isClientDemoEnabled({ ...dev, VITE_DEMO_LOGIN: "true" })).toBe(true));
  it("production flag on stays off", () =>
    expect(
      isClientDemoEnabled({ DEV: false, PROD: true, MODE: "production", VITE_DEMO_LOGIN: "true" }),
    ).toBe(false));
  it("production flag off stays off", () =>
    expect(
      isClientDemoEnabled({ DEV: false, PROD: true, MODE: "production", VITE_DEMO_LOGIN: "false" }),
    ).toBe(false));
  it("missing env fails closed", () => {
    expect(isClientDemoEnabled(undefined)).toBe(false);
    expect(isClientDemoEnabled({ VITE_DEMO_LOGIN: "true" })).toBe(false);
  });
  it("non-exact flag values fail closed", () =>
    expect(isClientDemoEnabled({ ...dev, VITE_DEMO_LOGIN: "1" })).toBe(false));
});

describe("server demo policy", () => {
  it("production with flag on is rejected", () =>
    expect(isServerDemoEnabled({ NODE_ENV: "production", DEMO_LOGIN_ENABLED: "true" })).toBe(
      false,
    ));
  it("production with flag off is rejected", () =>
    expect(isServerDemoEnabled({ NODE_ENV: "production", DEMO_LOGIN_ENABLED: "false" })).toBe(
      false,
    ));
  it("missing NODE_ENV fails closed", () =>
    expect(isServerDemoEnabled({ DEMO_LOGIN_ENABLED: "true" })).toBe(false));
  it("missing flag fails closed", () =>
    expect(isServerDemoEnabled({ NODE_ENV: "development" })).toBe(false));
  it("missing env fails closed", () => expect(isServerDemoEnabled(undefined)).toBe(false));
  it("explicit development opt-in allowed", () =>
    expect(isServerDemoEnabled({ NODE_ENV: "development", DEMO_LOGIN_ENABLED: "true" })).toBe(
      true,
    ));
});
