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
  | "quiet";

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
}

export interface StateResponse {
  serverTime: string;
  me: PublicUser;
  connection: ConnectionView | null;
  myLatest: SharedLocation | null;
  partnerLatest: SharedLocation | null;
  /** When the server will accept your next location (null = right away). */
  nextShareAt: string | null;
  notifications: Omit<AppNotification, "userId">[];
  unreadCount: number;
  /** People you blocked from sending you requests. */
  blocked: Persona[];
}
