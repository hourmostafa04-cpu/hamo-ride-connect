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
