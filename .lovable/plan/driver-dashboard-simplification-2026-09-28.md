# Driver Dashboard Simplification

## Goal
Make `/driver` easier for low-literacy drivers while preserving automatic vehicle matching and existing bid behavior.

## Changes
- Remove the manual truck-size filter and its related state; continue using the driver profile capacity to prioritize and protect unsuitable loads.
- Turn cargo filtering into large icon-led quick tags, with `الكل` first and the existing cargo categories after it.
- Group availability, city, distance, and cargo choices into one simple preferences area.
- Add a large `حفظ التفضيلات` button that saves the current availability, city, distance, and cargo choice locally, updates the account availability, and shows unmistakable success feedback.
- Simplify each load card around large route, cargo, price, and audio cues.
- Keep the existing voice recording option, add a prominent one-tap listen action for every order, and expose direct `قبول الثمن`, `+50 درهم`, and `+100 درهم` actions without opening another panel.
- Keep the full custom counter-offer panel for drivers who need a different amount.

## Validation
- Check the driver screen at phone and desktop sizes.
- Verify filters, preference confirmation, listening, accept-price, quick counter-offers, and custom/voice counter-offers.
- Confirm there are no browser errors and the driver route metadata remains complete.

## Technical details
- Scope changes to the driver dashboard presentation and local preference persistence.
- Reuse the existing capacity matcher, bid functions, speech/audio player, sound effects, and confirmation toasts.
