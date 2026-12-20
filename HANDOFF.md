# Kunect: handoff notes (Dec 19)

The source as it stands: an Expo SDK 58 phone app (`app/`) and an API server with a SQLite database (`server/`). See README.md for how to run them, DESIGN.md for the look, and `server/DATABASE.md` for the database.

## Done and checked

- Database design and migrations (`0001` schema, `0002` profiles and check-in counts). `npm run check:api` has 145 checks and `npm run db:check` has 30, all passing as of the last full run (Dec 19, branch auth/standards).
- Dark redesign of every screen: home, profile, sign-in, connect, requests, alerts and the interval picker.
- Motion system in `app/src/lib/motion.ts`: durations, easing curves, spring presets, entrance and exit presets, haptics and screen keyframes. All of it respects the phone's Reduce Motion setting.
- **Motion area 1, screen transitions** (checked in a phone-size preview):
  - `components/motion/Hero.tsx` handles shared-element flights: the top bar avatar flies into the profile avatar and back, and the request avatars fly into "Your person".
  - Signing in or out swaps screens with keyframes.
  - The intro reveals the screen beneath it.
  - The profile pushes home back with a depth effect, and the bottom of the profile loads after the avatar lands.
- **Motion area 2, movement within screens** (checked):
  - Scrolling: the top bar frosts over and the wordmark shrinks, the "For you two" cards move like a deck, and the profile backdrop drifts at half speed while its header picks up your name.
  - Live to paused: the card's light crossfades and the sticker flips.
  - Map pins drop in with a ripple.
  - Numbers: countdown digits roll (`Ticker`) and totals count up (`CountUp`) in `components/motion/Numbers.tsx`.

## Built but not checked (motion area 3, interactive elements)

These compile (`tsc` passes), but only some have been seen running:

- `Sheet.tsx`: drag to dismiss, with rubber-banding and flick to close. Not yet recorded.
- `Toast.tsx`: swipe to dismiss and a bar showing time left. Recorded once and looked right.
- `CodeInput.tsx`: blinking caret, a bump as each character lands, and a wave when the code is complete. Recorded and looked right.
- `IntervalSheet.tsx`: a sliding selection block and a pulse on the suggested time. Recorded; there was a one-frame overlap from the banner's exit animation in the web preview.
- `Button.tsx`: a sheen on press and a crossfade to the spinner while loading.
- `IconButton.tsx`: the bell rings when the badge count goes up.
- `ProfileScreen.tsx`: colour and emoji choices pop when picked.

## Sign-in and pairing protections (branch auth/standards)

- Rate limits, password rules, sliding sessions, sign out everywhere, change password, decline cooldown, decline and block, new invite code, 7-day request expiry: see "Sign-in and pairing protections" in README.md.
- The intro and the sign-in screen were redesigned (DESIGN.md sections 3, 5 and 6) and checked frame by frame in a phone-size web preview; not yet on a phone.
- Per-address limits only switch on with `KUNECT_TRUST_PROXY=1` behind a reverse proxy.

## Sharing signals and features (branch sharing/signals-and-features, Dec 20)

Ten features, one commit each, listed in README.md under "What Kunect shares, and what it never can": battery and movement, sharing with the app closed, push alerts, places with arrive and leave alerts, ring my phone, SOS, get there safe, nudges, time together and the daily question.

- Server: one module per feature in `server/src/lib/` (signals, places, ring, sos, trips, nudges, together, questions, push), shared helpers moved to `core.ts`. Migrations 0004 to 0013.
- Checks as of Dec 20: server tsc, `db:check` 37/37, `check:api` 145/145, `check:features` 136/136, `next build`; app tsc and `expo export` for Android and iOS.
- Not run on a phone or seen in a preview yet. Background sharing and pushes can only be tried in an app build after `npx eas init`.

## Get there safe 2 (branch safety/get-there-safe, Dec 20)

Built from the vetting doc ("Kunect women's safety features, tested end to end"): the server watch (feature 0) and Get there safe 2 (feature 1). Not built: the trusted circle, live link, SOS 2 shortcuts, nearest help and fake call.

- Server: `src/lib/watch.ts` checks every open trip and SOS every 30 seconds, started from `src/instrumentation.ts`. Rules in `src/lib/tripRules.ts`; `trips.ts` asks her first and alerts her partner on no answer, Help, a quiet phone or low battery. Migration 0014.
- App: `screens/home/TripSheet.tsx` (planner), `screens/home/trip/` (ModeSwitch, PlateField, EtaDial, PinPicker, TripCard, CheckOverlay), `hooks/useTripAnswers.ts` (the buttons on the push), `lib/trip.ts`. A trip runs its own location session with "While using" permission (`useBackgroundSharing`).
- Checks: server tsc, `npm test` 30/30, `db:check` 42/42, `check:api` 145/145, `check:features` 153/153, `next build`; app tsc, `expo export` for Android and iOS. The planner, trip cards and "Everything okay?" were checked in a phone-size web preview (`kunect-preview/get-there-safe-screens.png` in the project files). The pin map, Face ID, notification buttons and the trip's location session need a phone; the last three need an app build.

## Left to do

1. Check the sheet drag on a phone or in the preview (the sheet's title renders as an `h1` on web).
2. Try area 3 on a real phone in Expo Go, especially the gestures inside sheets on Android.
3. Add a motion section to DESIGN.md describing `lib/motion.ts`, the hero transitions and the interaction patterns above.
4. Run the clean-install checks again: `server` (`npm ci`, `tsc`, `build`, `check:api`, `db:check`) and `app` (`npm ci`, `tsc`, `expo export` for Android and iOS).

Nothing here has been run on a real phone yet; everything was checked in a browser preview at phone size.
