// Shared-element transitions ("heroes"): when an element with a tag appears on a new screen, a
// copy flies from where the same tag was a moment ago to where it is now, so the eye follows
// one object instead of watching one thing vanish and another appear.
//
// How it works
// - Every <Hero tag> registers itself and remembers where it last was on screen.
// - When a Hero mounts and another Hero with the same tag either is still on screen (and was
//   there first) or left in the last moment, a flight starts: both are hidden, and the layer
//   draws a copy that springs from the old box to the new one. The new box is measured on the
//   UI thread every frame, so the copy lands exactly even if the new screen is still moving in.
// - A Hero with `returnTo` flies back to the remaining one when it unmounts (closing the profile).
// - With Reduce Motion on, nothing flies: the two simply swap.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { StyleSheet, View, type LayoutRectangle } from "react-native";
import Animated, {
  measure,
  runOnJS,
  useAnimatedRef,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from "react-native-reanimated";
import { dur, springs } from "../../lib/motion";

type Rect = LayoutRectangle; // window coordinates
type ViewEl = ComponentRef<typeof View>;

interface Entry {
  id: number;
  tag: string;
  ref: AnimatedRef<ViewEl>;
  node: () => ReactNode;
  hidden: SharedValue<number>;
  mountedAt: number;
  rect: Rect | null;
  returnTo: boolean;
}

interface Flight {
  id: number;
  from: Rect;
  fromNode: ReactNode;
  to: Entry;
  onDone: () => void;
}

interface Registry {
  add: (e: Entry) => void;
  remove: (e: Entry, returnTo: boolean) => void;
  /** Measures every hero; call it just before a screen with `returnTo` heroes closes. */
  measureAll: () => Promise<void>;
}

const HeroContext = createContext<Registry | null>(null);

/** A source that left less than this long ago can still fly to a new spot. */
const RECENT_MS = 1200;
/** A source must have been on screen this long, so a first load never flies. */
const SETTLED_MS = 350;

function measureView(view: ViewEl | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!view) return resolve(null);
    view.measureInWindow((x: number, y: number, width: number, height: number) => resolve(width > 0 ? { x, y, width, height } : null));
  });
}

export function HeroProvider({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const live = useRef(new Map<string, Entry[]>());
  const gone = useRef(new Map<string, { rect: Rect; node: ReactNode; at: number }>());
  const [flights, setFlights] = useState<Flight[]>([]);
  const nextId = useRef(1);

  const fly = useCallback((from: Rect, fromNode: ReactNode, to: Entry, source?: Entry) => {
    const id = nextId.current++;
    to.hidden.value = 1;
    if (source) source.hidden.value = 1;
    setFlights((f) => [
      ...f,
      {
        id,
        from,
        fromNode,
        to,
        onDone: () => {
          to.hidden.value = 0;
          if (source) source.hidden.value = 0;
          setFlights((list) => list.filter((x) => x.id !== id));
        },
      },
    ]);
  }, []);

  const registry = useMemo<Registry>(
    () => ({
      add(e) {
        const list = live.current.get(e.tag) ?? [];
        const now = Date.now();
        const settled = list.find((x) => now - x.mountedAt > SETTLED_MS);
        const recent = gone.current.get(e.tag);
        live.current.set(e.tag, [...list, e]);
        if (reduced) return;
        if (settled) {
          // Still on screen (for example the top bar avatar when the profile opens).
          e.hidden.value = 1;
          measureView(settled.ref.current as ViewEl | null).then((rect) => {
            if (rect) fly(rect, settled.node(), e, settled);
            else e.hidden.value = 0;
          });
        } else if (recent && now - recent.at < RECENT_MS) {
          gone.current.delete(e.tag);
          fly(recent.rect, recent.node, e);
        }
      },
      remove(e, returnTo) {
        const rest = (live.current.get(e.tag) ?? []).filter((x) => x.id !== e.id);
        live.current.set(e.tag, rest);
        if (!e.rect) return;
        if (returnTo && rest.length && !reduced) {
          fly(e.rect, e.node(), rest[rest.length - 1]);
        } else {
          gone.current.set(e.tag, { rect: e.rect, node: e.node(), at: Date.now() });
        }
      },
      async measureAll() {
        const all = [...live.current.values()].flat();
        await Promise.all(
          all.map(async (e) => {
            const r = await measureView(e.ref.current as ViewEl | null);
            if (r) e.rect = r;
            // A hero about to fly back hides now, so the closing screen fades out without it.
            const others = (live.current.get(e.tag) ?? []).length > 1;
            if (e.returnTo && others && !reduced) e.hidden.value = 1;
          }),
        );
      },
    }),
    [fly, reduced],
  );

  return (
    <HeroContext.Provider value={registry}>
      {children}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {flights.map((f) => (
          <Flying key={f.id} flight={f} />
        ))}
      </View>
    </HeroContext.Provider>
  );
}

/** Measures every hero now, so a screen about to close knows where its heroes are. */
export function useHeroes() {
  return useContext(HeroContext);
}

/** The copy in flight: springs from the old box to the new box (measured live), cross-fading. */
function Flying({ flight }: { flight: Flight }) {
  const p = useSharedValue(0);
  const { from, to } = flight;
  const ref = to.ref;

  useEffect(() => {
    p.value = withSpring(1, springs.hero, (done) => {
      if (done) runOnJS(flight.onDone)();
    });
    // Safety net: never leave a hero hidden if the spring is interrupted.
    const t = setTimeout(flight.onDone, 1600);
    return () => clearTimeout(t);
  }, [p, flight]);

  const box = useAnimatedStyle(() => {
    const m = measure(ref);
    const tx = m ? m.pageX : from.x;
    const ty = m ? m.pageY : from.y;
    const tw = m && m.width > 0 ? m.width : from.width;
    const th = m && m.height > 0 ? m.height : from.height;
    const t = p.value;
    // A slight arc: the copy lifts a little mid-flight, like it's being carried.
    const lift = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) * -18;
    return {
      position: "absolute",
      left: from.x + (tx - from.x) * t,
      top: from.y + (ty - from.y) * t + lift,
      width: from.width + (tw - from.width) * t,
      height: from.height + (th - from.height) * t,
    };
  });

  /** Draws a layer at its natural size, centred in the box and scaled to fill it. */
  const layer = (natural: "from" | "to") =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedStyle(() => {
      const m = measure(ref);
      const tw = m && m.width > 0 ? m.width : from.width;
      const th = m && m.height > 0 ? m.height : from.height;
      const t = p.value;
      const w = from.width + (tw - from.width) * t;
      const h = from.height + (th - from.height) * t;
      const nw = natural === "from" ? from.width : tw;
      const nh = natural === "from" ? from.height : th;
      const fade = Math.min(1, Math.max(0, t * 2.2));
      return {
        position: "absolute",
        width: nw,
        height: nh,
        left: (w - nw) / 2,
        top: (h - nh) / 2,
        opacity: natural === "from" ? 1 - fade : fade,
        transform: [{ scale: w / nw }],
      };
    });
  const fromLayer = layer("from");
  const toLayer = layer("to");

  return (
    <Animated.View style={box}>
      <Animated.View style={[styles.center, fromLayer]}>{flight.fromNode}</Animated.View>
      <Animated.View style={[styles.center, toLayer]}>{to.node()}</Animated.View>
    </Animated.View>
  );
}

/** Marks an element as a hero. `render` draws the element again for the flying copy. */
export function Hero({ tag, children, returnTo = false }: { tag: string; children: ReactNode; returnTo?: boolean }) {
  const registry = useContext(HeroContext);
  const ref = useAnimatedRef<ViewEl>();
  const hidden = useSharedValue(0);
  const content = useRef<ReactNode>(children);
  content.current = children;
  const entry = useRef<Entry | null>(null);

  useEffect(() => {
    if (!registry) return;
    const e: Entry = { id: Math.random(), tag, ref, node: () => content.current, hidden, mountedAt: Date.now(), rect: null, returnTo };
    entry.current = e;
    registry.add(e);
    return () => registry.remove(e, returnTo);
  }, [registry, tag, ref, hidden, returnTo]);

  const style = useAnimatedStyle(() => ({ opacity: hidden.value ? 0 : withTiming(1, { duration: dur.instant }) }));

  return (
    <Animated.View
      ref={ref}
      collapsable={false}
      onLayout={() => {
        // Remember where this hero rests, for a flight that starts after it has gone.
        const e = entry.current;
        if (e) setTimeout(() => measureView(ref.current as ViewEl | null).then((r) => r && (e.rect = r)), 900);
      }}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: "center", justifyContent: "center" } });
