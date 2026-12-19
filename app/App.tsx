// Kunect: decides what's on screen (intro, sign-in, or the app) and sets up fonts and theme.
import {
  BricolageGrotesque_400Regular,
  BricolageGrotesque_500Medium,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from "@expo-google-fonts/bricolage-grotesque";
import { GeistMono_600SemiBold } from "@expo-google-fonts/geist-mono";
import { InstrumentSerif_400Regular_Italic } from "@expo-google-fonts/instrument-serif";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { screenIn, screenOut } from "./src/lib/motion";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ToastProvider } from "./src/components/ui/Toast";
import { api, loadSaved, saveToken } from "./src/lib/api";
import { storage } from "./src/lib/storage";
import { useTheme } from "./src/lib/theme";
import { AuthScreen } from "./src/screens/AuthScreen";
import { Home } from "./src/screens/home/Home";
import { Intro } from "./src/screens/Intro";

const INTRO_SEEN = "kunect.introSeen";

function Root() {
  const { c } = useTheme();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [intro, setIntro] = useState(false);
  // While the intro plays, the screen beneath waits, so its entrance plays as the intro leaves.
  const [revealed, setRevealed] = useState(false);
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_400Regular,
    BricolageGrotesque_500Medium,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    InstrumentSerif_400Regular_Italic,
    GeistMono_600SemiBold,
  });

  useEffect(() => {
    (async () => {
      const saved = await loadSaved();
      setSignedIn(saved.signedIn);
      const firstTime = !(await storage.get(INTRO_SEEN));
      setIntro(firstTime);
      setRevealed(!firstTime);
      setReady(true);
    })();
  }, []);

  const signedOut = useCallback(async () => {
    await saveToken(null);
    setSignedIn(false);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api("/api/auth/logout", {});
    } catch {
      // Signing out on this phone still works if the server can't be reached.
    }
    await signedOut();
  }, [signedOut]);

  const introDone = useCallback(() => {
    setIntro(false);
    storage.set(INTRO_SEEN, "1").catch(() => {});
  }, []);

  if (!ready || !fontsLoaded) return <View style={{ flex: 1, backgroundColor: c.bg }} />;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style="light" />
      {revealed && (
        // Switching between signed out and signed in is a screen change of its own: the old
        // screen sinks back and fades, the new one settles in from slightly larger.
        <Animated.View key={signedIn ? "home" : "auth"} entering={screenIn} exiting={screenOut} style={StyleSheet.absoluteFill}>
          {signedIn ? (
            <Home
              onSignedOut={signedOut}
              onSignOut={signOut}
              onReplayIntro={() => {
                setIntro(true);
                setRevealed(false);
              }}
            />
          ) : (
            <AuthScreen onSignedIn={() => setSignedIn(true)} />
          )}
        </Animated.View>
      )}
      {intro && <Intro onDone={introDone} onReveal={() => setRevealed(true)} />}
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ToastProvider>
          <Root />
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
