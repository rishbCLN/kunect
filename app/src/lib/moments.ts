// How each kind of alert looks: an emoji, a short label and two gradient colors.
// Used by the alerts list and the "moments" strip on the profile.
import type { NotificationType } from "./types";

export const MOMENT: Record<NotificationType, { emoji: string; label: string; from: string; to: string }> = {
  request_received: { emoji: "💌", label: "request", from: "#FF3D8B", to: "#B65CFF" },
  request_accepted: { emoji: "🫶", label: "connected", from: "#C8FF4D", to: "#2BD67B" },
  request_declined: { emoji: "🙅", label: "declined", from: "#3A3446", to: "#211D29" },
  request_cancelled: { emoji: "↩️", label: "cancelled", from: "#3A3446", to: "#211D29" },
  disconnected: { emoji: "💔", label: "disconnected", from: "#FF6166", to: "#7A1F3D" },
  paused: { emoji: "⏸️", label: "paused", from: "#FFC15E", to: "#FF7A45" },
  resumed: { emoji: "▶️", label: "back on", from: "#2EE6D6", to: "#5B6CFF" },
  interval_proposed: { emoji: "⏱️", label: "new timing?", from: "#9B6BFF", to: "#5B6CFF" },
  interval_accepted: { emoji: "✅", label: "new timing", from: "#2BD67B", to: "#2EE6D6" },
  interval_declined: { emoji: "🕰️", label: "timing kept", from: "#3A3446", to: "#211D29" },
  quiet: { emoji: "📡", label: "gone quiet", from: "#FFC15E", to: "#3A3446" },
  place_arrived: { emoji: "🏡", label: "arrived", from: "#2EE6D6", to: "#2BD67B" },
  place_left: { emoji: "👋", label: "left", from: "#9B6BFF", to: "#3A3446" },
  place_added: { emoji: "📌", label: "new place", from: "#FF3D8B", to: "#FFC15E" },
  place_removed: { emoji: "🗑️", label: "place removed", from: "#3A3446", to: "#211D29" },
  ring: { emoji: "🔔", label: "ring", from: "#FFC15E", to: "#FF3D8B" },
  ring_found: { emoji: "✅", label: "found", from: "#2BD67B", to: "#2EE6D6" },
  sos: { emoji: "🆘", label: "SOS", from: "#FF6166", to: "#B3122E" },
  sos_safe: { emoji: "💚", label: "safe", from: "#2BD67B", to: "#C8FF4D" },
  trip_started: { emoji: "🧭", label: "on the way", from: "#5B6CFF", to: "#2EE6D6" },
  trip_arrived: { emoji: "🏁", label: "made it", from: "#C8FF4D", to: "#2BD67B" },
  trip_late: { emoji: "⏰", label: "running late", from: "#FFC15E", to: "#FF6166" },
  trip_ended: { emoji: "🛑", label: "trip ended", from: "#3A3446", to: "#211D29" },
  together: { emoji: "💞", label: "together", from: "#FF3D8B", to: "#9B6BFF" },
  question_answered: { emoji: "💬", label: "answered", from: "#9B6BFF", to: "#FF3D8B" },
  battery_low: { emoji: "🪫", label: "low battery", from: "#FF6166", to: "#FFC15E" },
};
