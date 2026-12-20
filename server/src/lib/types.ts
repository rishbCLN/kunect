// Shared types used by both the server (API routes) and the client (the phone app mirrors them in app/src/lib/types.ts).

export type ConnectionStatus = "pending" | "active" | "ended";
export type EndReason = "disconnected" | "declined" | "cancelled" | "account_deleted";

export const ALLOWED_INTERVALS = [5, 10, 15, 30, 60] as const;
export type IntervalMinutes = (typeof ALLOWED_INTERVALS)[number];
export const DEFAULT_INTERVAL: IntervalMinutes = 15;

export type NotificationType =
  | "request_received"
  | "request_accepted"
  | "request_declined"
  | "request_cancelled"
  | "disconnected"
  | "paused"
  | "resumed"
  | "interval_proposed"
  | "interval_accepted"
  | "interval_declined"
  | "quiet"
  | "battery_low"
  | "place_arrived"
  | "place_left"
  | "place_added"
  | "place_removed"
  | "ring"
  | "ring_found"
  | "sos"
  | "sos_safe"
  | "trip_started"
  | "trip_arrived"
  | "trip_late"
  | "trip_ended"
  | "trip_check"
  | "trip_alert"
  | "trip_fine"
  | "trip_quiet"
  | "trip_back"
  | "trip_battery"
  | "trip_told"
  | "sos_quiet"
  | "together"
  | "question_answered";

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  message: string;
  createdAt: string;
  read: boolean;
}


// ---- Shapes returned by GET /api/state ----

export const VIBES = ["sunset", "lagoon", "grape", "lime", "candy", "ember"] as const;
export type Vibe = (typeof VIBES)[number];

/** What your partner sees about you: name and the optional bits you chose. */
export interface Persona {
  id: string;
  name: string;
  emoji: string | null;
  vibe: Vibe | null;
  mood: string | null;
}

export interface PublicUser extends Persona {
  email: string;
  inviteCode: string;
  joinedAt: string;
}

export interface SharedLocation {
  lat: number;
  lng: number;
  accuracy: number | null;
  createdAt: string;
}

/** What the phone's motion chip reports, when its owner allowed it. */
export const ACTIVITIES = ["still", "walking", "running", "cycling", "driving"] as const;
export type Activity = (typeof ACTIVITIES)[number];
/**
 * How someone is moving: from the phone's motion chip when they allowed it, otherwise from
 * GPS speed (which can't tell running from cycling, so that band is just "moving").
 */
export type Motion = Activity | "moving";

/** What a person chose to share on top of their location. All off until they turn them on. */
export interface SignalSettings {
  battery: boolean;
  motion: boolean;
  /** This person's phone also shares while Kunect is closed (with the phone's own indicator). */
  background: boolean;
  /** The partner is told when this person arrives at or leaves a saved place. */
  places: boolean;
  /** The partner may ring this person's phone to help find it. */
  ring: boolean;
}

/** An SOS that's on: where (if the phone knew) and the battery, as of updatedAt. */
export interface SosView {
  id: string;
  at: string;
  updatedAt: string;
  location: SharedLocation | null;
  battery: number | null;
}

/** A trip that's on ("Get there safe"): where to and by when. */
export interface TripView {
  id: string;
  to: string;
  emoji: string | null;
  lat: number;
  lng: number;
  radius: number;
  startedAt: string;
  dueAt: string;
  late: boolean;
  /** How she's travelling, and the number plate for a cab or auto. Null on older trips. */
  mode: TripMode | null;
  plate: string | null;
  /** Her battery at the last share of the trip. */
  battery: number | null;
  /** Metres from the destination at the first share, and at the newest one. */
  startDistance: number | null;
  distance: number | null;
  lastShareAt: string | null;
  /** Her phone has sent nothing for 5 minutes, and her partner was told. */
  quiet: boolean;
  /** "Everything okay?" waiting on her (only in her own view). */
  check: { reason: TripCheckReason; askedAt: string; answerBy: string } | null;
  /** The last alert her partner got about this trip, until she says she's fine. */
  alert: { reason: TripAlertReason; at: string } | null;
}

export type TripMode = "walk" | "cab" | "auto";
export type TripCheckReason = "late" | "away" | "stopped";
export type TripAlertReason = TripCheckReason | "help";

export type NudgeKind = "thinking" | "hug" | "kiss" | "wave";

/** The newest nudge your partner sent you, and how many each of you sent in the last day. */
export interface NudgeState {
  lastFromPartner: { id: number; kind: NudgeKind; at: string } | null;
  day: { mine: number; partner: number };
}

/** Time together: since when, if you're together now, and the past week's total. */
export interface TogetherState {
  since: string | null;
  weekMinutes: number;
  weekTimes: number;
}

/** Today's question. Your partner's answer shows only once you've answered. */
export interface QuestionState {
  day: string;
  text: string;
  mine: string | null;
  partner: string | null;
  partnerAnswered: boolean;
  /** Days in a row you both answered. */
  streak: number;
}

/** A ring on your phone (incoming), and the last one you sent (outgoing). */
export interface RingState {
  incoming: { id: string; at: string; until: string } | null;
  outgoing: { id: string; at: string; until: string; stoppedAt: string | null } | null;
}

/** A place the two of you saved. Who's there is shown only for people who share place alerts. */
export interface PlaceView {
  id: string;
  name: string;
  emoji: string | null;
  lat: number;
  lng: number;
  radius: number;
  byMe: boolean;
  createdAt: string;
  /** When each of you got there, if you're there now (and share place alerts). */
  hereSince: { me: string | null; partner: string | null };
}

/** What a person's latest share says about them, limited to what they chose to share. */
export interface Signals {
  battery: { pct: number; charging: boolean; at: string } | null;
  /** hereSince: while still, when they got to this spot (from their recent shares). */
  motion: { kind: Motion; speed: number | null; hereSince: string | null; at: string } | null;
}

export interface ConnectionView {
  id: string;
  status: "pending" | "active";
  requestedByMe: boolean;
  partner: Persona;
  intervalMinutes: number;
  /** How many locations each of you shared in this connection. */
  shares: { mine: number; partner: number };
  activatedAt: string | null;
  /** While pending: when the request ends by itself if nobody answers. */
  expiresAt: string | null;
  paused: null | { byMe: boolean; byName: string; at: string };
  intervalProposal: null | { minutes: number; byMe: boolean; at: string };
  /** What each of you chose to share. You always see what your partner shares, and the reverse. */
  sharing: { mine: SignalSettings; partner: SignalSettings };
}

export interface StateResponse {
  serverTime: string;
  me: PublicUser;
  connection: ConnectionView | null;
  myLatest: SharedLocation | null;
  partnerLatest: SharedLocation | null;
  /** What your partner sees about you, and what you see about them (empty while paused). */
  mySignals: Signals | null;
  partnerSignals: Signals | null;
  /** Places the two of you saved (while connected). */
  places: PlaceView[];
  ring: RingState | null;
  sos: { mine: SosView | null; partner: SosView | null } | null;
  trips: { mine: TripView | null; partner: TripView | null } | null;
  nudges: NudgeState | null;
  together: TogetherState | null;
  question: QuestionState | null;
  /** When the server will accept your next location (null = right away). */
  nextShareAt: string | null;
  notifications: Omit<AppNotification, "userId">[];
  unreadCount: number;
  /** People you blocked from sending you requests. */
  blocked: Persona[];
}
