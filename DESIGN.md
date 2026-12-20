# Kunect design (phone app)

This is the design brief for the Kunect phone app: the look, the screens, the design system and the motion language. The code in `app/` follows it closely, so it is also a map of the UI code. The tokens live in `app/src/lib/theme.ts`, `app/src/lib/motion.ts` and `app/src/lib/moments.ts`.

## 1. The look in one paragraph

Dark, warm and a bit loud, like the apps people actually keep on their home screen. A near-black background with a violet tint, soft colored light ("auras") bleeding in at the edges, and fine film grain over every colored surface so nothing looks flat. Big lowercase poster type set tight, with one or two words in an italic serif for feeling ("*live*", "*by choice*"). Every person has a color **vibe** and an **emoji**, so the two of you are always recognisable as *you*, not as grey circles. Emoji stickers with thick white edges sit at an angle on cards, like stickers on a laptop. Everything you tap is a pill or a round button, and everything squashes and springs back under your finger.

## 2. Design goals

1. **Consent is always visible.** Whether sharing is on, who paused it, and the next check-in are on the home screen at all times. Pause and Disconnect sit together on the hero card, never more than one tap away.
2. **Feel personal, not like a dashboard.** People are shown as their own avatar, color and status line, in the language of a friends app, not of a tracking tool.
3. **One obvious next step per screen.** Each stage of the connection has one loud action (gradient or lime). Destructive actions are never loud and always ask first.
4. **One-handed.** One scrolling column; side-scrolling rows only for extras, never for the only way to do something important. Touch targets are at least 44 × 44 points.

## 3. Screens

| Screen | What's on it | Loud action |
| --- | --- | --- |
| Intro | Two people (their vibes and emoji) arrive, one asks, the other says yes, and their rings lock into the logo; "kunect" sets and flies into the top bar | Skip intro |
| Sign up / sign in | The intro's last frame held: masthead (wordmark, server chip with a live dot), the two people with a request travelling between them, "stay close, *by choice*", a Sign in / Create account switch, then the form | Create account / Sign in |
| A. Connect | "find your *person*", your code as tilted candy tiles with Copy and Share, a 6-box code input, three tilted promise cards | Send request |
| B. Request sent | Both avatars on an aura card with a heart bouncing between them, "waiting on Rohan *to say yes*" | Cancel request (glass) |
| C. Request received | Same card with their status line, "Asha wants to *kunect*", what saying yes shares, promise cards | Yes, connect us (lime) |
| D. Home | Top bar, "Your person" panel, partner's suggestion (if any), the Now card, the map, "For you two" cards | Pause for both / Resume |
| Profile | Wavy backdrop in your vibe, swirl avatar and sticker, name, status, tags, three counts, milestone bar, moments, "make it yours", invite code, account | Save |
| Alerts (sheet) | Each alert with a tilted gradient emoji tile and a small label | – |
| How often (sheet) | Five big tiles (5, 10, 15, 30, 60 min); the current one is filled with the gradient | Accept a suggestion |
| Get there safe (sheet) | Where to (places, partner, drop a pin), how (Walk, Cab, Auto), the number plate, a time ruler; while on, the trip card | Start trip |
| Everything okay? | Full screen: a draining ring with the seconds left, "everything *okay?*", what looked wrong | I'm fine / Help |

### Home, top to bottom

- **Top bar:** the `kunect.` wordmark; a round glass bell with an unread badge; your avatar, which opens your profile. It frosts over the content as you scroll. Scrolling down tucks it away 1:1 with the scroll (its glass keeps covering the status bar while its contents shrink and fade); scrolling up brings it straight back; when the scroll stops it settles fully in or out by direction. It always shows near the top.
- **"Your person" panel** (after the reference's friends row): a side-scrolling row of bubbles with two lines of text under each:
  - the two of you as one **pair pill** (overlapping avatars on a pill filled with both your colors), "are sharing" in lime or "are paused" in amber;
  - your partner with a breathing ring and their status line;
  - the next check-in as a draining lime ring;
  - the interval as a gradient bubble (tap to suggest a change);
  - the distance at the last share;
  - your check-in count (opens your profile).
  A "🔥 N days" chip sits in the header.
- **Their suggestion**, when your partner proposes a new interval, as a banner with Accept and Keep.
- **Now card:** your two colors as auras on dark, grain, a sticker, "you & Rohan are *live*" in a huge serif (or "sharing is *paused*" in amber), one plain sentence of what that means, then **Pause for both** and **Disconnect**. When paused, only the person who paused sees **Resume**; the other sees "Waiting for Asha".
- **Location banner** when the phone isn't sharing, with Allow location or Open settings.
- **Map:** dark map style, avatar pins with a pointer, the partner's last-shared chip and a recenter button on top, "📍 2.4 km apart" at the bottom. When paused it blurs over with "🙈 Hidden for both of you".
- **For you two:** big gradient cards you swipe through: next check-in (mm:ss), how often (tap to change), the deal (the three promises), your story (check-ins, opens profile).

### Profile, top to bottom

Header with Back, `@name` and Share code; a 330-point backdrop in your vibe with white wavy lines, a dark corner glow and grain, fading into the background. Your avatar in a slowly turning **swirl ring** (a pinwheel of curved stripes in your two colors) with a sticker of your partner's emoji beside it. Name, status line in serif, tags (vibe, joined, "with Rohan"). Three counts: days together, check-ins, interval. **Milestone card:** next milestone (1 day, 1 week, 1 month, 100 days) with a gradient progress bar and four badge emojis (earned ones bright). **Moments:** the newest alerts as small gradient cards with an emoji. **Make it yours:** six vibe swatches, an emoji grid (or initials), name and status fields, Save. Then your invite code with Copy and New code (the old one stops working), and Server, Replay intro, Sign-in and security (a sheet: change password, sign out everywhere, the people you blocked), Sign out, Delete account (asks for your password).

## 4. Design system

### Color

One dark theme (the app always uses it, so the look is the same on every phone).

| Token | Value | Use |
| --- | --- | --- |
| `bg` | `#0A090E` | Screen |
| `surface` / `surface2` / `surface3` | `#17151E` / `#201D29` / `#2B2735` | Panels, raised things |
| `glass` / `glassStrong` | white at 6% / 11% | Inputs, glass buttons, chips |
| `border` / `borderStrong` | white at 9% / 16% | Hairlines |
| `text` / `text2` / `text3` | `#F8F5FC` / `#BDB5C9` / `#8D859B` | Text |
| `brand` | `#FF3D8B` hot pink | Links, badges, focus |
| `accent` | `#9B6BFF` electric violet | Info |
| `lime` | `#C8FF4D` acid lime (text on it `#12140A`) | "Live", the single most important yes |
| `warning` / `danger` | `#FFC15E` / `#FF6166` | Paused, waiting / disconnect, delete |

**Brand gradient:** `#FF3D8B` → `#D63CF0` → `#7B5CFF`, for primary buttons, the logo, the selected interval and progress.

**Vibes** (each person's two-stop gradient, with an ink color that reads on it):

| Vibe | From | To |
| --- | --- | --- |
| sunset 🌅 | `#FF8A3D` | `#FF3D8B` |
| lagoon 🌊 | `#2EE6D6` | `#5B6CFF` |
| grape 🍇 | `#B65CFF` | `#FF4FD8` |
| lime 🍋 | `#D8FF4D` | `#2BD67B` |
| candy 🍬 | `#FF9BD2` | `#FFE27A` |
| ember 🔥 | `#FFC15E` | `#FF4B4B` |

Until someone picks one, their vibe is chosen from their name, so it never changes on its own.

### Type

| Role | Font |
| --- | --- |
| Everything | Bricolage Grotesque 400 to 800 |
| Feeling words | Instrument Serif italic (`serif` on `Text`) |
| Codes and countdowns | Geist Mono 600 |

Scale (size / line height): xs 12/16, sm 14/19, md 16/22, lg 19/25, xl 24/29, 2xl 32/36, 3xl 44/46, 4xl 58/58. Display sizes are set tight (down to −2 tracking at 40 and up); small caps labels get +1.4. Headlines are lowercase on purpose.

### Shape, space and surfaces

- Spacing on a 4-point base. Radii: 10, 16, 22, 28, 36 and full. Big cards use 28 to 36; everything tappable is a pill or a circle.
- **Panel:** `surface` with a hairline border. **GradientPanel:** a gradient with grain. **Aura:** layered radial glows (SVG). **Grain:** a tiled noise image at 45 to 90% opacity.
- **Sticker:** an emoji on a white rounded square with a 3-point white edge and a shadow, tilted −14° to +14°.
- **Chip:** small pill with an emoji or a dot. **StatusPill:** dot plus label; "live" and "waiting" pulse.

### Components (`app/src/components/ui`)

Text, GradientText, Button (primary, lime, glass, light, ghost, danger), IconButton (round, glass/dark/plain, with badge), PressableScale, Avatar (none, outline, live, paused and swirl rings), Pieces (Panel, GradientPanel, SectionTitle, Chip, Sticker, PairPill, StatusPill, Banner), Texture (Grain, Aura), Field, CodeInput, CodeTiles, ProgressRing, Sheet, Toast, Logo and Wordmark.

### Accessibility

- Every icon-only button and every bubble has an accessibility label that says what it is and what tapping does.
- Text stays readable on its background: white or `text2` on dark, each vibe's ink on its gradient, near-black on lime.
- Reduced motion (the phone's setting) stops the swirl, the breathing rings and the pulses, and shortens the intro to a fade.

## 5. Motion

Motion explains change and makes things feel physical. Built with Reanimated.

| Token | Value | Use |
| --- | --- | --- |
| `dur.fast` / `base` / `slow` | 120 / 200 / 320 ms | Small changes, entries, sheets |
| `ease.standard` | `bezier(0.2, 0, 0, 1)` | Most movement |
| `ease.pull` | `bezier(0.7, 0, 0.2, 1)` | Things pulled together (intro) |
| `spring` | damping 20, stiffness 260 | Presses |
| `softSpring` | damping 18, stiffness 140 | Sheets |

- **Press:** squash to 0.96 (0.88 for round buttons) and bounce back; sticker-like cards also tilt a little. Primary buttons give a medium haptic, others a light one.
- **Press physics (`components/motion/usePressPhysics.ts`, tokens in `motion.press`):** the finger is read on the UI thread, so a press starts on the frame the finger lands. The surface sinks to 0.965 and tips toward the finger (up to 7° top to bottom and 9° side to side, less on wide pills, so every pill tips to the same depth); a light blooms under the finger and trails it; dragging while pressed pulls the surface after the finger with rubber-band resistance and stretches it along the drag. Past the edge it lets go with a detent haptic (the tap is cancelled) and grabs again if you slide back. Release springs back with the finger's speed; a tap that counts spreads the light across the surface from the touch point. Reduce Motion keeps the sink and the light and drops tilt, pull and stretch.
- **Every other tappable surface (`PressableScale`):** the same press physics, so cards, rows, bubbles and swatches tip toward the finger and can be pulled. Round glass buttons also get the touch light. Sticker-like cards keep their small twist on press.
- **Bell:** a new alert strikes the bell. It swings from its top on an underdamped spring kicked with a speed, so the swing dies away like a real bell rather than replaying a fixed wiggle.
- **Button:** press physics, plus its glow tightening as it sinks. While busy the pill contracts into a circle around its centre (its footprint stays the same, so nothing jumps), the label lifts away and an arc spinner breathes as it turns. A loud button that becomes enabled charges up once: it brightens, a light swells from its centre and it gives a 3.5% pop.
- **Entries (`enter.*` in `lib/motion.ts`):** spring-driven and in 3D. Stages, cards and rows rise toward you out of a slight backward tilt; side-scrolling items swing in from the right on a hinge; banners drop and tip forward into place; stickers and tiles pop with a turn and a bounce. Tilt shrinks with size (a 2400 degree-point budget), so big stages barely tip and small cards tip more. Staggered groups land as a cascade because each item's spring settles on its own. Exits lift away tipping back. Reduce Motion keeps only a short fade.
- **Alive things:** the partner's ring breathes, live and waiting pills pulse, the swirl ring turns once every 16 seconds, a heart bounces between you while a request waits, the check-in ring drains in real time.
- **Sign-in screen:** the two people drift and breathe (`Float`) while a heart rides the dashed line between them. The Sign in / Create account switch has a white thumb that travels like the interval picker's block (`useLiquidRect`), and each label crosses from muted to dark as it arrives; the name field unfolds or folds away and the fields below glide. A new password fills a four-segment meter that charges up segment by segment in the colour of its level (`PasswordMeter`). An error shudders the form; when the server says to wait, the button counts down. The server chip's dot breathes while it checks, then turns lime or red.
- **Signing in and out (`components/motion/Wipe.tsx`):** a disc grows from the exact spot you tapped until it covers the screen, the screens swap underneath, then the disc dissolves (swelling slightly as it fades) while the new screen settles in. Signing in uses the brand gradient with grain; signing out uses the plain background. With no recent tap it grows from the centre; with Reduce Motion it's a fade.
- **Pull to refresh (`components/motion/PullRings.tsx`, iOS):** the logo's two rings drop in far apart and slide together as you pull; at the refresh point they overlap into the logo with a pop and a detent haptic; while refreshing they orbit each other. Android keeps its native pull spinner in the brand colour, since its scroll views don't overscroll.
- **Loading:** the first load shows the home screen's shapes (person row, Now card, map). One band of light sweeps across them, each shape a moment after the one above, so it reads as one light crossing the page. Still with Reduce Motion.
- **Map card:** a fresh share from your partner pings a ring in their colour out of their avatar on the chip, twice; "time ago" and the distance roll to new values (`RollingText`). Pausing thickens a fog over the map: the blur grows from nothing while the veil deepens, then the message rises in; resuming clears it, message first.
- **Alerts sheet:** rows rise in as a cascade and each emoji tile pops onto its row a beat later; a new alert drops in at the top while the others glide down. Mark all read shrinks the pink dots and dims the highlights one row after another. The empty state's moon floats.
- **Profile:** slides in from the right; the milestone bar fills on a spring. **Swipe back** from the left edge: the profile follows the finger (tipping away slightly) while home comes forward under it in step; letting go projects the throw and closes past half the screen at the thrown speed, or springs back.
- **Sheets:** float up on a soft spring with blur behind. Grab them anywhere: the header drags directly, and content scrolled to the top hands a downward pull to the sheet. Grabbing mid-flight catches it where it is. Letting go projects the throw with the system scroll deceleration (0.998) and closes if it would land past half the sheet's height, leaving at the thrown speed. Up-pulls rubber-band to 28 points at most. Past a third of its height the grabber bends into a down-chevron with a detent haptic. The content trails the panel on a softer spring for follow-through.
- **Toasts:** born as a dot that drops from the top and opens sideways into its pill before the text fades up; the haptic matches the tone. Older toasts tuck behind the newest as a deck (9 points lower and 5.5% smaller each); tap to fan them out, which holds every timer. Touching a toast holds its timer. Throws up or sideways count speed as well as distance and leave at the thrown speed, with a detent haptic at the line. Timing out is arrival in reverse.
- **Code input:** one focus ring for the row glides between boxes, its leading edge moving first so it stretches in transit. Characters drop in and land with a small overshoot while the box gives under them; Backspace lets them fall out. A paste cascades in left to right. When complete, the ring opens to wrap the whole code and turns lime, then a wave runs along the row.
- **Code tiles:** dealt from a small messy stack in the middle of the row, one after another, each turning from its stacked angle to its resting tilt and landing with a bounce. A new code deals again.
- **Fields:** on focus the edge warms to hot pink, the panel lightens and a glow blooms, while the label and icon cross over to pink, all on one clamped spring. An error shudders the field once, turns the edge red and unfolds the message from under the field while the fields below make room. Show password makes the eye blink: it shuts, swaps, and opens.
- **Interval picker:** the gradient block travels between tiles like a drop of liquid, leading edges first, so it stretches toward its target (in both directions across rows) and settles. It carries a white copy of the labels clipped to its shape, so labels turn white exactly where it passes. The tile your partner suggested pings with a ripple that runs in from its edge.
- **Profile pickers:** choices move the moment you tap and slide back if saving fails. The white vibe ring and the emoji highlight travel like the interval block (`useLiquidRect`, springs in `motion.liquid`). A new vibe floods out of its swatch; a new emoji hops into its cell with squash and stretch.
- **Banners:** wait a beat, then drop a few points into place with a slight overshoot as they fade up, so a banner replacing another never overlaps it. The icon lands a beat later with a bounce, and a warning icon nudges once. Leaving, they lift and shrink away; what's below glides into place on a spring.
- **Status pill:** a state change blends the pill and dot to the new colour, rolls the old word up and out and the new one up from below, and lets the width follow on a spring.
- **Errors:** a short shake on the form or code input, with an error haptic.
- **Get there safe, planning (`screens/home/TripSheet.tsx` and `trip/`):** the sheet grows with her answers; each part rises in once the one before it is answered. **Mode switch:** a lime block travels between Walk, Cab and Auto like the interval block (`useLiquidRect`), with a dark copy of the labels clipped to it; the chosen icon acts out its mode as the block lands (the walker steps, the cab and auto lurch and settle). **Number plate:** typed onto a copy of India's plates (white, black edge, blue IND strip); characters drop in and land with a bounce, the gaps between groups open on springs so the plate lays itself out (BR 01 AB 1234), and a valid plate gets a headlight sheen across it and a lime tick stamped down; an error shudders the plate. **Time ruler:** the ruler slides under a fixed lime needle, 1:1 with the finger; a flick carries on and settles on the nearest 5 minutes; each 5-minute mark ticks the haptic like a watch crown; the ends rubber-band; Kunect's estimate is a pink "est." mark on the ruler; the minutes above roll (`Ticker`) and "there by" follows. **Drop a pin:** the map moves under a pin fixed in the middle; while it moves the pin lifts and its shadow shrinks, and when it settles the pin drops with a bounce, a ripple and a tap.
- **Get there safe, live (`trip/TripCard.tsx`):** the trip is drawn as the journey: a line from start to destination sticker with her avatar riding it at how much of the way is done, gliding to each new share on a spring while the line behind fills in her colours. The dashes ahead march toward the destination and stop when her phone goes quiet, and her avatar fades. A ring breathes out of her avatar; she bobs as she walks and rocks slightly in a cab or auto. The card's light follows the state: her colours on track, amber when late or being checked on, a slow red heartbeat once her partner has been told. The plate sits in the corner as a small plate.
- **"Everything okay?" (`trip/CheckOverlay.tsx`):** takes the whole screen, rising in with a warning haptic. A ring drains in real time to the moment her partner is told, with the seconds rolling inside it; the light breathes amber, and in the last 30 seconds it turns red, the ring follows, the breathing quickens and the phone taps once. Reduce Motion keeps the draining ring (it's information) and drops the breathing.

## 6. Intro sequence

The first time Kunect opens, a short film (about 4.7 seconds) tells the app's own story with the app's own pieces, then hands over to the screen beneath. One clock drives it all (`ACT` in `screens/Intro.tsx`).

1. **Two people arrive (0 to 1 s):** each person's vibe glows in from opposite corners (sunset from the lower left, lagoon from the upper right) over film grain, and two avatars with their emoji (🌻, 🎧) drop in on a spring, each with a breathing ring.
2. **One asks (0.9 to 2 s):** a dashed line draws from edge to edge and a heart rides it, the way a waiting request looks at home. The other person's ring flashes lime and pings: yes.
3. **They connect (1.9 to 2.9 s):** both are pulled together (slow start, decisive arrival). The emoji flick away, spinning; the fills drain; the vibe rings cross over to the brand gradient and lock into the logo's two rings with a small pop, a bloom of light and a light haptic. The two glows drift together behind it.
4. **The name (2.7 to 3.75 s):** "kunect" sets letter by letter, each landing with a little overshoot, and the hot dot drops in last and bounces like a badge. "*close, by choice*" rises in the serif.
5. **Hand-off (3.95 to 4.65 s):** the wordmark flies into the top bar (`MASTHEAD` in `lib/theme.ts`: 20 points from the left, centred in the 60-point bar) and shrinks to its size there, while the stage dissolves and the screen beneath settles in. That screen's own wordmark stays hidden until the flying one lands (`mastheadHandoff` in `Logo.tsx`), so there is never a double. It lands on the sign-in screen, or on home's top bar when replayed from the profile.

It plays once per install. "Skip intro" dissolves it at once. A hairline at the bottom shows progress. With Reduce Motion it's a still frame of the logo, name and tagline, held for a moment, then a fade.

## 7. Code structure

```
app/
  App.tsx                 Fonts, providers, intro, signed-in / signed-out switch
  assets/grain.png        The film-grain texture
  src/screens/            Intro, AuthScreen, ProfileScreen, AlertsSheet,
                          home/ (TopBar, PersonPanel, NowCard, MapCard, ForYou, IntervalSheet,
                          ConnectStage, RequestStage, Home)
  src/components/ui/      Design-system pieces
  src/hooks/              useKunect (state + actions), useLocationSharing, useAppActive, useNow
  src/lib/                api, theme (tokens, vibes), motion, moments, storage, format, types
```

Rules: colors, type and spacing come from the tokens; values computed at runtime (a progress angle, a screen size) are the only inline numbers; anything used twice becomes a component.
