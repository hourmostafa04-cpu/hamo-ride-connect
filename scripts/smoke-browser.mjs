// Local-only browser validation; no production credentials are used.
export async function launchSmokeBrowser() {
  const { chromium } = await import(process.env.SMOKE_PLAYWRIGHT_MODULE || "playwright");
  const provider = process.env.SMOKE_CHROMIUM_MODULE
    ? (await import(process.env.SMOKE_CHROMIUM_MODULE)).default
    : null;
  const executablePath = provider
    ? await provider.executablePath()
    : process.env.SMOKE_CHROMIUM_EXECUTABLE;
  return chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    ...(provider ? { args: provider.args } : {}),
  });
}
