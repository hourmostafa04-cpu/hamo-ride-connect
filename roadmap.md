# Roadmap

## Done
- Voice transcription integration configured historically; verify in the deployment environment.
- Latest code synced from GitHub repo hourmostafa04-cpu/hamo-ride-connect (branch: main, commit cd7afc6); new deps installed; app verified running.

- [x] إصلاح تصحيح رقم الهاتف يدوياً بعد الإملاء الصوتي

## Blocked / pending
- Google Maps: validate the authorized deployment configuration before release.


## Done
- Simplified `/driver`: automatic vehicle matching, all-first cargo tags, saved preferences with confirmation, larger icon-led controls, voice-first order playback, and +50/+100 DH quick offers.

## Done
- Synced features/phase1-review (commit 6ec41e3) from GitHub into the project: Bird Verify auth routes, FR language support, chat fix, tracking/location sync, push, ratings, driver/shipper improvements. Kept local simplified DriverDashboard, .env, supabase/, types.ts untouched. Typecheck clean, 46/46 tests pass, build OK, demo login verified for both roles.


## Blocked / pending
- Bird Verify OTP delivery requires a fresh isolated integration test and approved provider configuration.

## Done
- Final E2E verification (Oct 14): post → bid → accept → two-way chat → trip stages → ratings all PASS; loads/bids sync via Realtime (~1-2s) with polling kept as fallback; FR/AR switch, draft restore, driver/my-trips/my-requests smoke OK; typecheck, 46 tests, build OK.
