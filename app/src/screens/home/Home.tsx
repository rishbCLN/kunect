// The signed-in app: one screen whose stage follows the connection's state, plus the
// profile (slides in from the right) and the alerts and interval sheets.
import { useCallback, useEffect, useState } from "react";
import { BackHandler, RefreshControl, StyleSheet, View } from "react-native";
import Animated, { FadeOut, interpolate, ReduceMotion, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { HeroProvider, useHeroes } from "../../components/motion/Hero";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../../components/ui/Button";
import { Banner } from "../../components/ui/Pieces";
import { Aura } from "../../components/ui/Texture";
import { useKunect } from "../../hooks/useKunect";
import { useLocationSharing } from "../../hooks/useLocationSharing";
import { useNow } from "../../hooks/useNow";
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
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [intervalOpen, setIntervalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const now = useNow(15_000) + clockOffset.current;

  const connection = state?.connection ?? null;
  const sharing = connection?.status === "active" && !connection.paused;
  const onShared = useCallback(() => refresh(), [refresh]);
  const { locating, problem, retry } = useLocationSharing({ active: sharing, nextShareAt: state?.nextShareAt ?? null, clockOffset, onShared });

  const stage = !state ? "loading" : !connection ? "connect" : connection.status === "pending" ? "request" : "connected";

  // Opening the profile pushes home back a little (depth), and your avatar flies from the top
  // bar into the profile. Closing reverses both.
  const depth = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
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
    if (connection?.status !== "active") setIntervalOpen(false);
  }, [connection?.status]);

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
            tintColor={c.brand}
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
              />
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
                onPause={actions.setPaused}
                onDisconnect={actions.disconnect}
              />
              </View>
              <Animated.View layout={layout()}>
              <MapCard connection={connection} me={state.me} myLatest={state.myLatest} partnerLatest={state.partnerLatest} now={now} />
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

      <TopBar scrollY={scrollY} state={state} onAlerts={() => setAlertsOpen(true)} onProfile={openProfile} />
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
          {profileOpen && (
            <Animated.View entering={profileIn} exiting={FadeOut.duration(dur.base).reduceMotion(ReduceMotion.System)} style={[StyleSheet.absoluteFill, styles.overlay]}>
              <ProfileScreen
                state={state}
                pending={pending}
                onClose={closeProfile}
                onUpdate={actions.updateProfile}
                onSignOut={onSignOut}
                onDeleteAccount={actions.deleteAccount}
                onReplayIntro={() => {
                  closeProfile();
                  onReplayIntro();
                }}
              />
            </Animated.View>
          )}
        </>
      )}
    </View>
  );
}

/** Holds the shape of the screen while the first state loads. */
function Loading() {
  const block = (h: number, r: number = radius.xl) => <View style={{ height: h, borderRadius: r, backgroundColor: c.surface }} />;
  return (
    <Animated.View entering={enter.fade(150)} accessibilityLabel="Loading" style={styles.stage}>
      {block(190)}
      {block(320, radius.xxl)}
      {block(360, radius.xxl)}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: space[4], gap: space[4] },
  stage: { gap: space[4] },
  overlay: { zIndex: 20, elevation: 20 },
  clip: { overflow: "hidden", backgroundColor: c.bg },
});
