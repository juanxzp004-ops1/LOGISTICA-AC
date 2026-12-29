"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export type TransitionPhase = "map" | "logo" | "close";

const REDUCED_DELAY_MS = 500;
const MAP_PHASE_MS = 3300;
const LOGO_PHASE_MS = 4400;
const NAVIGATE_MS = 4900;
const FADE_MS = 500;

function resolveTarget(): string {
  if (typeof window === "undefined") return "/panel";
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") ? next : "/panel";
}

export function useAuthTransition() {
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [phase, setPhase] = useState<TransitionPhase>("map");
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const targetRef = useRef("/panel");
  const shownRef = useRef(false);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  }, []);

  const navigate = useCallback(
    (target: string) => {
      router.replace(target);
      router.refresh();
    },
    [router],
  );

  const start = useCallback(
    (target?: string) => {
      if (shownRef.current) return;
      shownRef.current = true;
      targetRef.current = target ?? resolveTarget();
      clearTimers();
      setShow(true);
      setPhase("map");

      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (reduced) {
        timersRef.current.push(setTimeout(() => navigate(targetRef.current), REDUCED_DELAY_MS));
        return;
      }

      timersRef.current.push(setTimeout(() => setPhase("logo"), MAP_PHASE_MS));
      timersRef.current.push(setTimeout(() => setPhase("close"), LOGO_PHASE_MS));
      timersRef.current.push(setTimeout(() => navigate(targetRef.current), NAVIGATE_MS));
    },
    [clearTimers, navigate],
  );

  const skip = useCallback(() => {
    if (!shownRef.current || phase === "close") return;
    clearTimers();
    setPhase("close");
    timersRef.current.push(setTimeout(() => navigate(targetRef.current), FADE_MS));
  }, [clearTimers, navigate, phase]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  return { show, phase, start, skip };
}
