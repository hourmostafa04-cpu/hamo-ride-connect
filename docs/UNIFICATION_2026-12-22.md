# MOL TRANSPORT — isolated consolidation (2026-12-22)

## Sources
- GitHub baseline: `features/phase1-review`, commit `6ec41e3a4fe877f8d215754b8895e5963cec37d1`.
- Latest project source snapshot: `ba1c48bc1c3f2ed566ea8613d38a2ca07ff4c937`.
- 184 common text files matched byte-for-byte before merge; 16 differed. GitHub-only documentation and SQL execution kits retained intact. Ten GitHub binary assets retained (not independently byte-compared against the project snapshot).

## Merge decisions
- Keep the GitHub ignore rules and environment example; never import the actual environment file.
- Keep GitHub test, typecheck and preflight script commands, and the newer project's dependency version and lockfile.
- Keep the simplified driver dashboard, stable cargo preferences, and automatic capacity matching; restore French labels and bilingual cargo search from the GitHub direction. No manual truck-size filter restored.
- Keep the newer voice cancellation and manual-phone correction, trip tracking synchronization, private OTP diagnostics and chat changes. Preserve historical security rules and documentation.
- Detailed internal OTP diagnostic logs remain in the original project; not copied to the public repository. This branch does not run migrations, change provider configuration, or deploy.

## Verification
- Original project unit tests: **54/54 passed** in 7 files.
- TypeScript typecheck: passed.
- Production build: passed with bundler warnings.
- Additional isolated voice/OTP/phone assertions: 18 passed, using synthetic inputs and mocked Bird responses only.
- ESLint repository-wide: blocked by existing/pre-existing style-formatting violations and hook/refresh warnings. The merged driver dashboard passes ESLint without errors (two hook dependency warnings).
- Installed npm dependencies using package.json (not an exact frozen Bun lockfile install).
- Browser test not completed: the local Chromium executable was unavailable.
- Live OTP, GPS, notifications, voice recording and two-user trip flow still require isolated runtime/integration tests with authorized test infrastructure.

No production deployment or changes to the original branches were performed.


## Follow-up verification — isolated mobile browser

- Resolved the repository's Prettier-formatting errors with ESLint's formatter. The tracked code now passes lint with zero errors; existing React Hook and fast-refresh warnings are retained for later targeted review.
- Added an Arabic/French language switch on the initial account-type selection and registration screens. It persists the language and keeps the current field values.
- Driver bids now wait for successful database persistence, handle failure without falsely reporting success, and allow retry. The existing acceptance notification handles opening tracking only when a shipper accepts. Missing authenticated identity is surfaced as a save failure.
- Board read failures now keep the previous board and display retry rather than silently treating the result as empty.
- Local mobile browser smoke tests: **35/35 checks passed** (16 registration/language/OTP UI and 19 mocked account, role guard, board filtering, failed read/retry, failed bid/retry, failed request/retry checks). All OTP and backend responses are mock fixtures, not real user accounts or real provider requests. No live database operations.
- The smoke scripts are stored under `scripts/smoke-*.mjs` and run from an isolated local development checkout using `npm run test:smoke`. A Playwright installation and a working Chromium browser are needed; see the setup below. They do not require a paid testing tool.
- Live Bird OTP delivery, real GPS hardware, microphone, notification delivery and the complete two-device trip lifecycle still need an authorized staging environment. No production deployment was made.

### Re-run isolated checks
1. Install the project dependencies in a clean checkout, without any real `.env` files.
2. Make Playwright and a Chromium browser available for local testing (for example, `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`). No browser installation is needed if one is already available.
3. Run `npm run test:smoke`. The script starts its own loopback development server with dummy configuration, and intercepts backend requests. `SMOKE_CHROMIUM_EXECUTABLE` can be set to an existing Chromium executable. Keep the test port free and do not use real credentials.
4. Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` before promoting the review branch.
