// The signed-in app: one screen whose stage follows the connection's state, plus the
// profile (slides in from the right) and the alerts and interval sheets.
import { useCallback, useEffect, useState } from "react";
import { BackHandler, Platform, RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  runOnJS,
  Easing,
  FadeOut,
  interpolate,
  ReduceMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { HeroProvider, useHeroes } from "../../components/motion/Hero";
import { PullRings } from "../../components/motion/PullRings";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../../components/ui/Button";
import { useToast } from "../../components/ui/Toast";
import { Banner } from "../../components/ui/Pieces";
import { Aura } from "../../components/ui/Texture";
import { useKunect } from "../../hooks/useKunect";
import { useLocationSharing } from "../../hooks/useLocationSharing";
import { useNow } from "../../hooks/useNow";
import { askForActivity } from "../../lib/signals";
import { openInMaps, sosPayload } from "../../lib/sos";
import { api } from "../../lib/api";
import { distanceMeters, formatDistance, timeAgo } from "../../lib/format";
import { useAppActive } from "../../hooks/useAppActive";
import { intervalLabel } from "../../lib/format";
import { dur, enter, exit, layout, profileIn, springs } from "../../lib/motion";
import { BRAND, c, firstName, radius, space } from "../../lib/theme";
import { AlertsSheet } from "../AlertsSheet";
import { ProfileScreen } from "../ProfileScreen";
import { ConnectStage } from "./ConnectStage";
import { ForYou } from "./ForYou";
import { IntervalSheet } from "./IntervalSheet";
import { MapCard } from "./MapCard";
import { NowCard } from "./NowCard";
import { PersonPanel } from "./PersonPanel";
import { RequestStage } from "./RequestStage";
import { BackgroundRow, SharingSheet } from "./SharingSheet";
import { PlacesSheet } from "./PlacesSheet";
import { ActionsRow, type ActionTile } from "./ActionsRow";
import { RingOverlay } from "./RingOverlay";
import { TripSheet } from "./TripSheet";
import { TripCard } from "./trip/TripCard";
import { CheckOverlay } from "./trip/CheckOverlay";
import { useTripAnswers } from "../../hooks/useTripAnswers";
import { confirmIsHer } from "../../lib/trip";
import { NUDGE, NudgeBurst, NudgeSheet, TogetherBurst } from "./Nudges";
import { QuestionCard } from "./QuestionCard";
import { useBackgroundSharing } from "../../hooks/useBackgroundSharing";
import { usePush } from "../../hooks/usePush";
import { TOP_BAR_HEIGHT, TopBar } from "./TopBar";

type HomeProps = { onSignedOut: () => void; onSignOut: () => Promise<void>; onReplayIntro: () => void };

export function Home(props: HomeProps) {
  return (
    <HeroProvider>
      <HomeScreen {...props} />
    </HeroProvider>
  );
}

function HomeScreen({ onSignedOut, onSignOut, onReplayIntro }: HomeProps) {
  const insets = useSafeAreaInsets();
  const heroes = useHeroes();
  const { state, refresh, actions, pending, offline, clockOffset } = useKunect({ onSignedOut });
  const toast = useToast();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [intervalOpen, setIntervalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sharingOpen, setSharingOpen] = useState(false);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [tripOpen, setTripOpen] = useState(false);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const now = useNow(15_000) + clockOffset.current;

  const connection = state?.connection ?? null;
  const sharing = connection?.status === "active" && !connection.paused;
  const onShared = useCallback(() => refresh(), [refresh]);
  const { locating, problem, retry } = useLocationSharing({
    active: sharing,
    nextShareAt: state?.nextShareAt ?? null,
    clockOffset,
    onShared,
    // A trip always sends battery with each share: she's told so when she starts one.
    extras: connection?.status === "active" ? (state?.trips?.mine ? { ...connection.sharing.mine, battery: true } : connection.sharing.mine) : null,
  });

  const background = useBackgroundSharing({
    connection,
    nextShareAt: state?.nextShareAt ?? null,
    tripUntil: state?.trips?.mine ? new Date(new Date(state.trips.mine.dueAt).getTime() + 6 * 3600_000).toISOString() : null,
    trip: state?.trips?.mine ? { to: state.trips.mine.to } : null,
    setFlag: actions.setBackgroundFlag,
  });

  // "I'm fine" / "Help" pressed on the notification itself.
  useTripAnswers({ ready: !!state?.trips?.mine, onAnswer: (a) => actions.answerTrip(a) });

  // Ending a trip early (or pausing, which ends it) asks for Face ID or the passcode first, so
  // someone holding her phone can't quietly stop it.
  const endTrip = useCallback(async () => {
    if (!(await confirmIsHer("End your trip"))) return false;
    return actions.endTrip();
  }, [actions]);
  const setPaused = useCallback(
    async (paused: boolean) => {
      if (paused && state?.trips?.mine && !(await confirmIsHer("Pausing ends your trip"))) return false;
      return actions.setPaused(paused);
    },
    [actions, state?.trips?.mine],
  );

  const push = usePush({ signedIn: !!state, connected: connection?.status === "active", onPush: refresh });

  const stage = !state ? "loading" : !connection ? "connect" : connection.status === "pending" ? "request" : "connected";

  // Opening the profile pushes home back a little (depth), and your avatar flies from the top
  // bar into the profile. Closing reverses both.
  const depth = useSharedValue(0);
  const scrollY = useSharedValue(0);
  // The top bar tucks away while you scroll down and comes back the moment you scroll up, the
  // way it does in a browser. It follows the scroll 1:1 (clamped), and when your finger or the
  // fling lets go it settles fully in or fully out, picking the side by the scroll's direction
  // and speed, so it's never left half-hidden.
  const barHide = useSharedValue(0); // 0 shown, 1 tucked away
  const lastY = useSharedValue(0);
  const lastDy = useSharedValue(0); // the latest scroll step: its sign is the direction (same on both platforms)
  const settleBar = () => {
    "worklet";
    const d = lastDy.value;
    const hide = scrollY.value < TOP_BAR_HEIGHT * 2 ? 0 : d > 2 ? 1 : d < -2 ? 0 : barHide.value > 0.5 ? 1 : 0;
    barHide.value = withSpring(hide, { ...springs.snappy, overshootClamping: true });
  };
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      const dy = y - lastY.value;
      lastY.value = y;
      if (dy !== 0) lastDy.value = dy;
      scrollY.value = y;
      if (y <= 0) barHide.value = 0;
      else barHide.value = Math.min(1, Math.max(0, barHide.value + dy / TOP_BAR_HEIGHT));
    },
    onEndDrag: () => settleBar(),
    onMomentumEnd: () => settleBar(),
    onBeginDrag: () => {
      lastY.value = scrollY.value;
    },
  });
  const openProfile = useCallback(() => {
    setProfileOpen(true);
    depth.value = withSpring(1, springs.gentle);
  }, [depth]);
  const closeProfile = useCallback(async () => {
    await heroes?.measureAll(); // so the avatar knows where to fly back from
    setProfileOpen(false);
    depth.value = withSpring(0, springs.gentle);
  }, [depth, heroes]);
  const homeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(depth.value, [0, 1], [1, 0.35]),
    transform: [{ scale: interpolate(depth.value, [0, 1], [1, 0.93]) }],
    borderRadius: interpolate(depth.value, [0, 1], [0, 36]),
  }));

  // Swipe back: drag from the left edge of the profile to the right. The profile follows the
  // finger (tipping away a touch as it goes) and home comes forward under it in step, so you
  // can peek and change your mind. Letting go projects the throw: past half the screen it
  // closes at the thrown speed; otherwise it springs back. Same edge as the system back swipe.
  const { width } = useWindowDimensions();
  const swipeX = useSharedValue(0);
  const swipeBack = Gesture.Pan()
    .hitSlop({ left: 0, width: 28 })
    .activeOffsetX(12)
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      swipeX.value = Math.max(0, e.translationX);
      depth.value = 1 - Math.min(1, swipeX.value / width);
    })
    .onEnd((e) => {
      if (swipeX.value + e.velocityX * 0.2 > width / 2) {
        swipeX.value = withSpring(width, { ...springs.gentle, velocity: e.velocityX, overshootClamping: true });
        runOnJS(closeProfile)();
      } else {
        swipeX.value = withSpring(0, { ...springs.snappy, velocity: e.velocityX });
        depth.value = withSpring(1, springs.snappy);
      }
    });
  const profileDrag = useAnimatedStyle(() => ({
    transform: [{ perspective: 1200 }, { translateX: swipeX.value }, { rotateY: `${-interpolate(swipeX.value, [0, width], [0, 8])}deg` }],
  }));
  useEffect(() => {
    if (profileOpen) swipeX.value = 0;
  }, [profileOpen, swipeX]);

  // Android's back button closes the profile first.
  useEffect(() => {
    if (!profileOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closeProfile();
      return true;
    });
    return () => sub.remove();
  }, [profileOpen, closeProfile]);

  // The interval sheet only makes sense while connected.
  useEffect(() => {
    if (connection?.status !== "active") {
      setIntervalOpen(false);
      setSharingOpen(false);
      setPlacesOpen(false);
      setTripOpen(false);
      setNudgeOpen(false);
    }
  }, [connection?.status]);

  // While your SOS is on and Kunect is open, its spot stays fresh (once a minute).
  const appActive = useAppActive();
  const mySos = state?.sos?.mine ?? null;
  useEffect(() => {
    if (!mySos || !appActive) return;
    const id = setInterval(async () => {
      await api("/api/sos", await sosPayload()).catch(() => {});
    }, 60_000);
    return () => clearInterval(id);
  }, [mySos?.id, appActive]);
  const [sendingSos, setSendingSos] = useState(false);
  const sendSos = useCallback(async () => {
    setSendingSos(true);
    await actions.sendSos(await sosPayload());
    setSendingSos(false);
  }, [actions]);

  // "For each other": what you can do for your partner right now.
  const tiles: ActionTile[] = [];
  if (connection?.status === "active" && state) {
    const pn = firstName(connection.partner.name);
    const out = state.ring?.outgoing;
    const ringingNow = !!out && !out.stoppedAt && now < new Date(out.until).getTime();
    const foundLately = !!out?.stoppedAt && now - new Date(out.stoppedAt).getTime() < 5 * 60_000;
    tiles.push({
      key: "ring",
      emoji: ringingNow ? "📳" : foundLately ? "✅" : "🔔",
      title: ringingNow ? "Ringing…" : `Ring ${pn}`,
      sub: !connection.sharing.partner.ring ? `${pn} hasn't allowed it` : ringingNow ? "tap to stop" : foundLately ? "found it" : "to find their phone",
      tone: ringingNow ? "active" : !connection.sharing.partner.ring ? "off" : "plain",
      label: ringingNow ? `Stop ringing ${pn}'s phone` : `Ring ${pn}'s phone`,
      onPress: () => (ringingNow ? actions.stopRing() : actions.ring()),
    });
    const trip = state.trips?.mine;
    const tripLeft = trip ? Math.round((new Date(trip.dueAt).getTime() - now) / 60_000) : 0;
    tiles.push({
      key: "trip",
      emoji: trip ? (trip.late ? "⏰" : "🧭") : "🧭",
      title: trip ? `To ${trip.to}` : "Get there safe",
      sub: trip ? (trip.late ? "running late · add time" : `${Math.max(1, tripLeft)} min left`) : `${pn} hears when you arrive`,
      tone: trip ? "active" : connection.paused ? "off" : "plain",
      label: trip ? `Your trip to ${trip.to}` : `Get there safe: tell ${pn} you're on your way`,
      onPress: () => setTripOpen(true),
    });
    const nd = state.nudges;
    tiles.push({
      key: "nudge",
      emoji: "💗",
      title: "Send love",
      sub: nd ? `${nd.day.mine} sent · ${nd.day.partner} from ${pn} today` : `one tap, ${pn} feels it`,
      tone: "plain",
      label: `Send ${pn} a nudge`,
      onPress: () => setNudgeOpen(true),
    });
    tiles.push(
      mySos
        ? {
            key: "sos",
            emoji: "🆘",
            title: "SOS is on",
            sub: "tap when you're safe",
            tone: "danger",
            label: "Your SOS is on. Tap to say you're safe.",
            onPress: () => actions.resolveSos(),
          }
        : {
            key: "sos",
            emoji: sendingSos ? "📡" : "🆘",
            title: sendingSos ? "Sending…" : "SOS",
            sub: `hold 2 s: ${pn} gets your spot`,
            tone: "plain",
            label: `SOS: sends ${pn} an urgent alert with where you are`,
            hold: { ms: 2000, onDone: sendSos },
          },
    );
  }

  const theirSuggestion = connection?.intervalProposal && !connection.intervalProposal.byMe ? connection.intervalProposal : null;

  return (
    <View style={styles.flex}>
      <Animated.View style={[styles.flex, styles.clip, homeStyle]}>
      {/* A faint glow behind everything, so the black never feels empty. */}
      <Aura
        blobs={[
          { x: 0.0, y: 0.0, r: 0.55, color: BRAND.violet, opacity: 0.22 },
          { x: 1.0, y: 0.25, r: 0.5, color: BRAND.rose, opacity: 0.14 },
        ]}
      />
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + TOP_BAR_HEIGHT + space[2], paddingBottom: insets.bottom + space[12] }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            // iOS draws its own pull mark (PullRings); Android keeps the native spinner.
            tintColor={Platform.OS === "ios" ? "transparent" : c.brand}
            colors={[c.brand]}
            progressViewOffset={insets.top + TOP_BAR_HEIGHT}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
          />
        }
      >
        {offline && (
          <Banner tone="danger" title="Can't reach the server">
            {offline}
          </Banner>
        )}
        <Animated.View key={stage} entering={enter.up()} exiting={exit.up()} style={styles.stage}>
          {stage === "loading" && <Loading />}
          {stage === "connect" && state && <ConnectStage me={state.me} onRequest={actions.request} sending={pending === "request"} />}
          {stage === "request" && state && connection && (
            <RequestStage me={state.me} connection={connection} pending={pending} onCancel={actions.cancel} onRespond={actions.respond} />
          )}
          {stage === "connected" && state && connection && (
            <>
              <PersonPanel
                me={state.me}
                connection={connection}
                myLatest={state.myLatest}
                partnerLatest={state.partnerLatest}
                nextShareAt={state.nextShareAt}
                serverOffset={clockOffset.current}
                locating={locating}
                hasProblem={!!problem}
                onInterval={() => setIntervalOpen(true)}
                onProfile={openProfile}
                partnerSignals={state.partnerSignals}
                places={state.places}
                together={state.together}
              />
              {state.sos?.partner && (
                <Animated.View entering={enter.down()} exiting={exit.up()} layout={layout()}>
                  <Banner
                    tone="danger"
                    emoji="🆘"
                    title={`${firstName(connection.partner.name)} sent an SOS ${timeAgo(state.sos.partner.at, now)}`}
                    action={
                      state.sos.partner.location ? (
                        <Button
                          size="sm"
                          variant="light"
                          icon="navigation"
                          onPress={() => openInMaps(state.sos!.partner!.location!.lat, state.sos!.partner!.location!.lng, connection.partner.name)}
                        >
                          Directions
                        </Button>
                      ) : undefined
                    }
                  >
                    {[
                      state.sos.partner.location
                        ? `Their spot, as of ${timeAgo(state.sos.partner.updatedAt, now)}${state.myLatest ? `: ${formatDistance(distanceMeters(state.myLatest, state.sos.partner.location))} from you` : ""}.`
                        : "Their phone couldn't get a location.",
                      state.sos.partner.battery != null ? `Battery ${state.sos.partner.battery}%.` : "",
                      "Call them. If they may be in danger, call your local emergency number.",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  </Banner>
                </Animated.View>
              )}
              {state.trips?.partner && (
                <Animated.View entering={enter.down()} exiting={exit.up()} layout={layout()}>
                  <TripCard
                    trip={state.trips.partner}
                    traveller={connection.partner}
                    mine={false}
                    partnerName={state.me.name}
                    now={now}
                    onDirections={state.partnerLatest ? () => openInMaps(state.partnerLatest!.lat, state.partnerLatest!.lng, connection.partner.name) : undefined}
                  />
                </Animated.View>
              )}
              {state.trips?.mine && (
                <Animated.View entering={enter.down()} exiting={exit.up()} layout={layout()}>
                  <TripCard
                    trip={state.trips.mine}
                    traveller={state.me}
                    mine
                    partnerName={connection.partner.name}
                    now={now}
                    pending={pending}
                    onExtend={actions.extendTrip}
                    onEnd={endTrip}
                    onFine={() => actions.answerTrip("fine")}
                  />
                </Animated.View>
              )}
              {mySos && (
                <Animated.View entering={enter.down()} exiting={exit.up()} layout={layout()}>
                  <Banner
                    tone="danger"
                    emoji="📡"
                    title="Your SOS is on"
                    action={
                      <Button size="sm" variant="lime" icon="check" loading={pending === "sos-safe"} onPress={() => actions.resolveSos()}>
                        {"I'm safe"}
                      </Button>
                    }
                  >
                    {`${firstName(connection.partner.name)} can see where you are, updated every minute while Kunect is open. This doesn't call emergency services.`}
                  </Banner>
                </Animated.View>
              )}
              {push.offer && (
                <Animated.View entering={enter.down()} exiting={exit.up()} layout={layout()}>
                  <Banner
                    emoji="🔔"
                    title="Hear about it when Kunect is closed"
                    action={
                      <>
                        <Button size="sm" variant="lime" icon="bell" loading={push.busy} onPress={push.accept}>
                          Turn on
                        </Button>
                        <Button size="sm" variant="glass" disabled={push.busy} onPress={push.dismiss}>
                          Not now
                        </Button>
                      </>
                    }
                  >
                    {`Pauses, arrivals, a ring or an SOS from ${firstName(connection.partner.name)} reach you even when the app isn't open.`}
                  </Banner>
                </Animated.View>
              )}
              {theirSuggestion && (
                <Animated.View entering={enter.down()} exiting={exit.up()} layout={layout()}>
                <Banner
                  emoji="💬"
                  title={`${firstName(connection.partner.name)} wants every ${intervalLabel(theirSuggestion.minutes)}`}
                  action={
                    <>
                      <Button size="sm" variant="lime" icon="check" loading={pending === "interval"} disabled={pending !== null} onPress={() => actions.answerInterval(true)}>
                        Accept
                      </Button>
                      <Button size="sm" variant="glass" disabled={pending !== null} onPress={() => actions.answerInterval(false)}>
                        {`Keep ${intervalLabel(connection.intervalMinutes)}`}
                      </Button>
                    </>
                  }
                >
                  {`Right now you share every ${intervalLabel(connection.intervalMinutes)}. Nothing changes unless you accept.`}
                </Banner>
                </Animated.View>
              )}
              <View>
              <NowCard
                me={state.me}
                connection={connection}
                problem={problem}
                onRetryLocation={retry}
                pending={pending}
                onPause={setPaused}
                onDisconnect={actions.disconnect}
                onSharing={() => setSharingOpen(true)}
                background={background.running}
              />
              </View>
              {tiles.length > 0 && (
                <Animated.View layout={layout()}>
                  <ActionsRow tiles={tiles} />
                </Animated.View>
              )}
              {state.question && (
                <Animated.View layout={layout()}>
                  <QuestionCard q={state.question} partner={connection.partner.name} busy={pending === "question"} onAnswer={actions.answerQuestion} />
                </Animated.View>
              )}
              <Animated.View layout={layout()}>
              <MapCard
                connection={connection}
                me={state.me}
                myLatest={state.myLatest}
                partnerLatest={state.partnerLatest}
                now={now}
                places={state.places}
                onPlaces={() => setPlacesOpen(true)}
              />
              </Animated.View>
              <Animated.View layout={layout()}>
              <ForYou
                me={state.me}
                connection={connection}
                myLatest={state.myLatest}
                partnerLatest={state.partnerLatest}
                nextShareAt={state.nextShareAt}
                serverOffset={clockOffset.current}
                locating={locating}
                hasProblem={!!problem}
                onInterval={() => setIntervalOpen(true)}
                onProfile={openProfile}
              />
              </Animated.View>
            </>
          )}
        </Animated.View>
      </Animated.ScrollView>

      <PullRings scrollY={scrollY} refreshing={refreshing} top={insets.top + TOP_BAR_HEIGHT + space[2]} />
      <TopBar scrollY={scrollY} hide={barHide} state={state} onAlerts={() => setAlertsOpen(true)} onProfile={openProfile} />
      </Animated.View>

      {state && (
        <>
          <AlertsSheet open={alertsOpen} onClose={() => setAlertsOpen(false)} alerts={state.notifications} unreadCount={state.unreadCount} now={now} onMarkRead={actions.markAllRead} />
          {connection?.status === "active" && (
            <IntervalSheet
              open={intervalOpen}
              onClose={() => setIntervalOpen(false)}
              connection={connection}
              pending={pending}
              onPropose={actions.proposeInterval}
              onAnswer={actions.answerInterval}
            />
          )}
          {connection?.status === "active" && (
            <SharingSheet
              open={sharingOpen}
              onClose={() => setSharingOpen(false)}
              connection={connection}
              pending={pending}
              extra={
                <BackgroundRow
                  partner={firstName(connection.partner.name)}
                  partnerOn={connection.sharing.partner.background}
                  intervalMinutes={connection.intervalMinutes}
                  support={background.support}
                  on={background.wanted && !background.denied}
                  denied={background.denied}
                  onEnable={background.enable}
                  onDisable={background.disable}
                />
              }
              onSet={async (key, value) => {
                if (key === "motion" && value) await askForActivity();
                actions.setSharing({ [key]: value });
              }}
            />
          )}
          {connection?.status === "active" && (
            <PlacesSheet
              open={placesOpen}
              onClose={() => setPlacesOpen(false)}
              connection={connection}
              places={state.places}
              myLatest={state.myLatest}
              partnerLatest={state.partnerLatest}
              pending={pending}
              onAdd={actions.addPlace}
              onRemove={actions.removePlace}
              onTurnOnAlerts={() => actions.setSharing({ places: true })}
            />
          )}
          {connection?.status === "active" && (
            <TripSheet
              open={tripOpen}
              onClose={() => setTripOpen(false)}
              me={state.me}
              connection={connection}
              places={state.places}
              myLatest={state.myLatest}
              partnerLatest={state.partnerLatest}
              trip={state.trips?.mine ?? null}
              pending={pending}
              now={now}
              onStart={async (t) => {
                const ok = await actions.startTrip(t);
                if (ok) setTripOpen(false);
                return ok;
              }}
              onExtend={actions.extendTrip}
              onEnd={async () => {
                if (await endTrip()) setTripOpen(false);
              }}
              onFine={() => actions.answerTrip("fine")}
              onAddPlace={() => {
                setTripOpen(false);
                setPlacesOpen(true);
              }}
            />
          )}
          {connection?.status === "active" && (
            <NudgeSheet
              open={nudgeOpen}
              onClose={() => setNudgeOpen(false)}
              partner={firstName(connection.partner.name)}
              state={state.nudges}
              onSend={(k) => {
                actions.nudge(k);
                toast(`${NUDGE[k].emoji} sent`, "success");
              }}
            />
          )}
          {connection?.status === "active" && <TogetherBurst since={state.together?.since ?? null} />}
          {connection?.status === "active" && <NudgeBurst last={state.nudges?.lastFromPartner ?? null} partner={firstName(connection.partner.name)} />}
          {profileOpen && (
            <Animated.View entering={profileIn} exiting={FadeOut.duration(dur.base).reduceMotion(ReduceMotion.System)} style={[StyleSheet.absoluteFill, styles.overlay]}>
              <GestureDetector gesture={swipeBack}>
              <Animated.View style={[styles.flex, profileDrag]}>
              <ProfileScreen
                state={state}
                pending={pending}
                onClose={closeProfile}
                onUpdate={actions.updateProfile}
                onSignOut={onSignOut}
                actions={actions}
                onReplayIntro={() => {
                  closeProfile();
                  onReplayIntro();
                }}
              />
              </Animated.View>
              </GestureDetector>
            </Animated.View>
          )}
          {connection?.status === "active" && state.trips?.mine?.check && (
            <CheckOverlay
              trip={state.trips.mine}
              partner={connection.partner.name}
              busy={pending}
              onFine={() => actions.answerTrip("fine")}
              onHelp={() => actions.answerTrip("help")}
            />
          )}
          {connection?.status === "active" && state.ring?.incoming && (
            <RingOverlay partner={connection.partner} until={state.ring.incoming.until} busy={pending === "ring-stop"} onFound={actions.stopRing} />
          )}
        </>
      )}
    </View>
  );
}

/**
 * Holds the shape of the screen while the first state loads: the person row, the Now card and
 * the map, as dark shapes. One band of light sweeps across all of them, each shape a moment
 * after the one above, so it reads as a single light crossing the page rather than separate
 * blinking boxes. Reduce Motion: the shapes stay still.
 */
function Loading() {
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduced) t.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad) }), -1, false);
    return () => cancelAnimation(t);
  }, [reduced, t]);
  // Each shape's light starts a moment after the one before it (phase), top to bottom.
  const shape = (n: number, w: number | "100%", h: number, r: number) => <Shimmer key={n} t={t} phase={n * 0.07} w={w} h={h} r={r} span={width} />;
  return (
    <Animated.View entering={enter.fade(150)} accessibilityLabel="Loading" style={styles.stage}>
      <View style={styles.skelRow}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.skelBubble}>
            {shape(i * 3, 64, 64, 32)}
            {shape(i * 3 + 1, 52, 9, 5)}
            {shape(i * 3 + 2, 38, 8, 4)}
          </View>
        ))}
      </View>
      {shape(12, "100%", 300, radius.xxl)}
      {shape(13, "100%", 260, radius.xxl)}
    </Animated.View>
  );
}

function Shimmer({ t, phase, w, h, r, span }: { t: SharedValue<number>; phase: number; w: number | "100%"; h: number; r: number; span: number }) {
  const band = useAnimatedStyle(() => {
    const p = (((t.value - phase) % 1) + 1) % 1;
    return { transform: [{ translateX: -160 + p * (span + 320) }, { rotate: "16deg" }] };
  });
  return (
    <View style={{ width: w, height: h, borderRadius: r, backgroundColor: c.surface, overflow: "hidden" }}>
      <Animated.View style={[styles.band, band]}>
        <LinearGradient colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.07)", "rgba(255,255,255,0)"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: space[4], gap: space[4] },
  stage: { gap: space[4] },
  overlay: { zIndex: 20, elevation: 20 },
  clip: { overflow: "hidden", backgroundColor: c.bg },
  skelRow: { flexDirection: "row", gap: space[4], paddingVertical: space[2] },
  skelBubble: { alignItems: "center", gap: space[2] },
  band: { position: "absolute", top: -40, bottom: -40, width: 120 },
});
