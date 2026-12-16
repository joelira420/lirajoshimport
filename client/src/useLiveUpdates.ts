import { useEffect, useRef } from "react";

// Calls onChange whenever the server says something changed (and after a lost connection comes back).
// Several changes close together cause only one call.
export function useLiveUpdates(onChange: () => void) {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });

  useEffect(() => {
    const source = new EventSource("/api/live");
    let timer = 0;
    let first = true;

    source.addEventListener("changed", () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => latest.current(), 600);
    });
    // After a dropped connection (for example a server restart), catch up once.
    source.onopen = () => {
      if (!first) latest.current();
      first = false;
    };

    return () => {
      window.clearTimeout(timer);
      source.close();
    };
  }, []);
}