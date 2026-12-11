import { useEffect, useState } from 'react';

/**
 * The current time, refreshed every `intervalMs`. Components use this instead of calling
 * Date.now() during render, which keeps rendering pure and makes "open for 5m" labels tick.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
