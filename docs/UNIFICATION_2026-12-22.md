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

## Follow-up verification — two-account mock trip

- The offers page retains the published request ID in its URL and selects only the shipper's own requests; confirmed acceptance opens the correct trip and preserves the accepted price, route and cargo. A newer unrelated load no longer substitutes for the active trip.
- Driver status updates are explicit, await the existing server RPC, follow matched → enroute → loaded → delivered order, and are retryable after failure. The client no longer writes status from hydration/polling, and the finish control is shown only after loading.
- Fixed initial local board persistence so a reload does not overwrite the saved trip with the initial empty request. Both parties can rate the delivered trip and the rating is still present after reload.
- Tracking chat polls every five seconds as a fallback to realtime, displays message creation times and resolves stored voice audio rather than simulating playback from text. A missing signed audio URL is reported as unavailable. Trip contact actions use the actual counterpart phone from the existing request/accepted bid, and no longer generate substitute numbers when contact information is missing.
- Local-only test results: **54/54 unit tests**, **54/54 mobile browser checks** (16 auth, 19 roles, 19 two-account trip), TypeScript passed, build passed, lint 0 errors / 30 existing warnings.
- Trip smoke uses separate mocked shipper and driver sessions with a shared in-memory backend, an unrelated load, synthetic GPS coordinates, rejected acceptance/status writes, and a seeded chat message with realtime disabled. It exercises successful retry, ordered delivery, counterpart contact, two ratings and reload persistence. It does not test production database policies, actual server-side message sending, recording/transcription, live map routing, signed audio playback or carrier OTP/push delivery. No real customer data, paid provider calls, SQL migrations, or deployment were performed.

## Follow-up verification — Moroccan Darija voice focus

- Kept the existing configured transcription providers/endpoints and server-side secret handling. Added narrowly scoped name, price, weight and message prompts; phone continues to use its raw digit-by-digit transcript. No new API key, subscription or paid provider call was made.
- Fixed microphone lifecycle: one capture lease across fields, permission-pending cancellation, cancellation of stale asynchronous results and teardown on unmount. Manual edits take precedence; overlong voice phone results are not silently clipped or accepted. Name dictation requires a letters-only review and never runs the general order/fleet parser.
- Added separate editable price and weight microphones (MAD and kg). The deterministic parser handles Darija and common mixed French, Arabic numerals, thousands, fractional tons, and rejects incompatible units or ambiguous values. An entered payload exceeding the selected truck capacity blocks publication. City dictation uses local autocomplete and an explicit choice, not an inferred new point.
- Capture produces standard mono 16 kHz PCM WAV; speech that starts immediately is not discarded as calibration noise. Initial silence, capture duration and provider response time are bounded; recording sheets allow a longer pause than quick field dictation.
- Voice messages retain the actual recording even if transcription fails. No fabricated example message or placeholder audio can be sent; send failure leaves the recording/review available for retry. After trip acceptance chat continues to use the existing protected audio storage. An offer dictated by a driver now uses the reviewed recognized price, not a default price. Before acceptance, offers transmit **price + reviewed text only**: a browser-local blob URL is not playable by a different user, and no new public audio bucket or RLS change was introduced. The temporary notes field is clearly marked as not sent with a request.
- Verification: 109/109 unit tests, including 49 field-value/alias examples, WAV codec and shared voice-session tests, strict phone and previous regressions. The synthetic browser voice suite passes 19/19 checks, including valid WAV payload, field isolation, manual correction, permission cancellation/denial, service failure, rejected/retried spoken bid, overlong phone rejection and editable review. The speech fixtures are deterministic synthetic PCM and mocked transcripts, not actual speech recognition accuracy measurements. Typecheck and production build succeeded; lint zero errors / 29 warnings.
- Real acceptance still requires a permitted staging deployment with the configured transcription provider, spoken Darija samples from actual phones, noisy/quiet environments, accents, network delays, long pauses, real audio storage/playback and provider quota/privacy validation. No real microphone recordings, provider secrets, production database mutations, migrations or deployment were involved.

## Follow-up verification — real browser audio pipeline (synthetic media)
- Capture activity now uses sustained RMS energy alongside peak amplitude, avoiding transient clicks being treated as speech. Existing recording/silence defaults and provider settings are unchanged.
- Mixed explicit ton+kg weights, fractional tons in Darija/French and split Darija hundreds are parsed into a single reviewed value, with incompatible units and out-of-range results rejected.
- Added `scripts/smoke-audio-capture.mjs` to the isolated suite. It uses real Chromium AudioContext, MediaStream tracks, PCM capture and WAV decoding, with an in-memory non-speech waveform replacing physical microphone input. Eight checks exercise valid audio, silence, release, cancellation, transient clicks and duration bounds.
- This does not measure real Darija recognition accuracy, truck/traffic noise suppression, physical Android microphone performance, remote transcription or actual audio delivery. These remain staging/device acceptance tests. No provider call, production deployment, real user audio or change to the original application was made.

## Comparison of both Lovable projects and restored demo policy
- Read-only comparison of 37 key source paths: 25 identical, 12 different, including the newer project's voice cancellation, diagnostic, tracking and chat improvements and the older project's stronger default-disabled demo policy and development scripts. Source refs: hamoula-go-go `ba1c48bc1c3f2ed566ea8613d38a2ca07ff4c937`; hamo-ride-connect `6a42a884f68cd685e79c090a04610fc2c0939d2e`.
- Restored the second project's fail-closed client/server policy and its 12 unit tests. The consolidated branch now rejects demo login by default or outside explicitly enabled local development, before access to admin Auth/database. Existing production user accounts, real backend configuration, and credentials were not inspected or changed.
- Recommended the unified branch over rebuilding either original project. The repository README identifies hamo-ride-connect as the connected editor; actual Git sync and live provider readiness remain to be confirmed before staging testing. No production publication or paid provider calls.
