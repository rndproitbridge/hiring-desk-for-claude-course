"use client";

import { startTransition, useEffect, useRef, useState } from "react";

export function Countdown({ deadline, onEnd }: { deadline: string; onEnd: () => Promise<void> }) {
  const [left, setLeft] = useState<number | null>(null); // unknown until the browser's clock is read
  const ended = useRef(false);
  useEffect(() => {
    const tick = () => {
      const ms = +new Date(deadline) - Date.now();
      setLeft(Math.max(0, Math.ceil(ms / 1000)));
      if (ms < -1000 && !ended.current) {
        ended.current = true;
        startTransition(() => onEnd());
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadline, onEnd]);
  if (left === null) return null;
  return <span role="timer" className={`chip shrink-0 px-2.5 py-1 text-sm tabular-nums ${left < 120 ? "bg-bad-soft font-semibold text-bad" : "bg-paper text-ink"}`}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</span>;
}

/** Keeps the newest question in view. */
export function Newest({ turn }: { turn: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The braces matter: Chrome returns a Promise here, and React would try to run it as a clean-up function
    ref.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [turn]);
  return <div ref={ref} />;
}
