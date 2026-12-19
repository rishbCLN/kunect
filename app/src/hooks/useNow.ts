import { useEffect, useState } from "react";

/** The current time, refreshed every `ms` so relative labels ("3 min ago") stay correct. */
export function useNow(ms = 10_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
