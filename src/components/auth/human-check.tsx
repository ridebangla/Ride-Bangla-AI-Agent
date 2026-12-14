"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// "আমি রোবট নই · I'm not a robot" slider puzzle — popup version (DOM).
// Opens when the visitor presses the form's action button (login / sign-up /
// send). A real photo-style scene has a jigsaw gap; the visitor slides the
// matching piece into it. The server (challenge/verify routes) picks the gap
// position and checks the drag; this component only draws it. onSolved(token)
// receives a short-lived single-use humanToken.

export type HumanTheme = {
  accent: string; // slider thumb / spinner
  accentDark: string; // title colour
  headerLogo: string; // brand logo shown on top of the card
  scene: string; // 756x481 scene image
  piecesBase: string; // e.g. "/puzzle/a" -> /puzzle/a00.png ... a22.png
  hole: string;
  skyline: string;
  challengeUrl: string;
  verifyUrl: string;
  verifyExtra?: Record<string, unknown>;
};

const SCENE_W = 756;
const SCENE_H = 481;
const SLIDE = 586; // scene px between gap 0 and gap 1
const SPRITE = 157;
const BODY_X = 4;
const BODY_Y = 25;
const TY = 190;
const STEPS = 23;
const MAX_SAMPLES = 300;

type Challenge = { challenge: string; target: number; seed: number; expiresAt: number };
type Phase = "loading" | "ready" | "verifying" | "done" | "error";

export function useHumanGate() {
  const [visible, setVisible] = useState(false);
  const resolver = useRef<((t: string | null) => void) | null>(null);
  /** Opens the popup; resolves with a solved token, or null if closed. */
  const request = useCallback((): Promise<string | null> => {
    return new Promise((resolve) => {
      resolver.current?.(null);
      resolver.current = resolve;
      setVisible(true);
    });
  }, []);
  const finish = useCallback((token: string | null) => {
    setVisible(false);
    const r = resolver.current;
    resolver.current = null;
    r?.(token);
  }, []);
  return { visible, request, finish };
}

export function HumanCheckPopup({
  open,
  isBn,
  theme,
  onSolved,
  onClose,
}: {
  open: boolean;
  isBn: boolean;
  theme: HumanTheme;
  onSolved: (humanToken: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return <Card isBn={isBn} theme={theme} onSolved={onSolved} onClose={onClose} />;
}

function Card({ isBn, theme, onSolved, onClose }: { isBn: boolean; theme: HumanTheme; onSolved: (t: string) => void; onClose: () => void }) {
  const [cardW, setCardW] = useState(340);
  const [phase, setPhase] = useState<Phase>("loading");
  const [wrong, setWrong] = useState(false);
  const [ch, setCh] = useState<Challenge | null>(null);
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [errCode, setErrCode] = useState("");
  const phaseRef = useRef<Phase>("loading");
  phaseRef.current = phase;
  const chRef = useRef<Challenge | null>(null);
  chRef.current = ch;
  const samples = useRef<{ x: number; t: number }[]>([]);
  const startedAt = useRef(0);
  const startClientX = useRef(0);
  const alive = useRef(true);
  const onSolvedRef = useRef(onSolved);
  onSolvedRef.current = onSolved;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const measure = () => setCardW(Math.max(260, Math.min(window.innerWidth - 32, 380)));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const width = cardW - 32; // inner width of the card (16px padding each side)
  const k = width / SCENE_W;
  const height = Math.round(SCENE_H * k);
  const thumbW = Math.round(width * 0.22);
  const maxX = SLIDE * k;
  const maxXRef = useRef(maxX);
  maxXRef.current = maxX;

  const load = useCallback(async () => {
    setPhase("loading");
    setCh(null);
    setX(0);
    setErrCode("");
    try {
      const res = await fetch(theme.challengeUrl, { cache: "no-store" });
      const d = (await res.json().catch(() => ({}))) as Partial<Challenge>;
      if (!res.ok || typeof d.challenge !== "string" || typeof d.target !== "number" || typeof d.seed !== "number" || typeof d.expiresAt !== "number") {
        throw new Error(`http-${res.status}`);
      }
      if (!alive.current) return;
      setCh({ challenge: d.challenge, target: d.target, seed: d.seed, expiresAt: d.expiresAt });
      setPhase("ready");
    } catch (e) {
      if (!alive.current) return;
      setErrCode(e instanceof Error ? e.message : "");
      setPhase("error");
    }
  }, [theme.challengeUrl]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, []);

  const submit = useCallback(
    async (ratio: number) => {
      const c = chRef.current;
      if (!c) return;
      setPhase("verifying");
      try {
        const res = await fetch(theme.verifyUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...(theme.verifyExtra ?? {}), challenge: c.challenge, finalX: ratio, samples: samples.current }),
        });
        const d = (await res.json().catch(() => ({}))) as { humanToken?: string };
        if (!res.ok || typeof d.humanToken !== "string") throw new Error("failed");
        if (!alive.current) return;
        setPhase("done");
        const token = d.humanToken;
        setTimeout(() => {
          if (alive.current) onSolvedRef.current(token);
        }, 500);
      } catch {
        if (!alive.current) return;
        setWrong(true);
        void load(); // challenges are single-attempt: fetch a new puzzle
      }
    },
    [load, theme.verifyUrl]
  );

  function onDown(e: React.PointerEvent<HTMLDivElement>) {
    if (phaseRef.current !== "ready") return;
    const c = chRef.current;
    if (c && Date.now() > c.expiresAt) {
      void load();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setWrong(false);
    setDragging(true);
    startedAt.current = Date.now();
    startClientX.current = e.clientX;
    samples.current = [{ x: 0, t: 0 }];
  }
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || phaseRef.current !== "ready") return;
    const px = Math.min(Math.max(0, e.clientX - startClientX.current), maxXRef.current);
    setX(px);
    if (samples.current.length < MAX_SAMPLES) {
      samples.current.push({ x: Math.round((px / maxXRef.current) * 10000) / 10000, t: Date.now() - startedAt.current });
    }
  }
  function onUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (phaseRef.current !== "ready") return;
    const px = Math.min(Math.max(0, e.clientX - startClientX.current), maxXRef.current);
    const ratio = Math.round((px / maxXRef.current) * 10000) / 10000;
    if (samples.current.length < 2) {
      setX(0);
      return;
    }
    samples.current.push({ x: ratio, t: Date.now() - startedAt.current });
    void submit(ratio);
  }

  const done = phase === "done";
  const step = ch ? Math.min(STEPS - 1, Math.max(0, Math.round((ch.target - 0.4) / 0.02))) : 0;
  const gapLeft = (0.4 + step * 0.02) * SLIDE;
  const spriteSize = SPRITE * k;
  const spriteTop = (TY - BODY_Y) * k;
  const pieceSrc = `${theme.piecesBase}${String(step).padStart(2, "0")}.png`;
  const title = done ? (isBn ? "যাচাই সম্পন্ন" : "Verified") : isBn ? "পাজল মিলিয়ে দিন" : "Slide to complete the puzzle";
  const btn: React.CSSProperties = { background: "transparent", border: 0, padding: 8, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isBn ? "রোবট যাচাই" : "Robot check"}
      onClick={() => onCloseRef.current()}
      style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: cardW, background: "#fff", borderRadius: 28, padding: "16px 16px 0", boxSizing: "border-box", overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.35)", color: "#111827" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, height: 1, background: "#E5E7EB" }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={theme.headerLogo} alt="" style={{ height: 40, maxWidth: 190, objectFit: "contain" }} />
          <div style={{ flex: 1, height: 1, background: "#E5E7EB" }} />
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 12 }}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5l-8-3Z" fill="#15803D" />
            <path d="m8.5 12 2.5 2.5 4.5-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div style={{ fontSize: 19, fontWeight: 800, color: theme.accentDark }}>{title}</div>
        </div>

        <div style={{ marginTop: 12, width, height, position: "relative", borderRadius: 14, overflow: "hidden", background: "#F3F4F6" }}>
          {phase === "error" ? (
            <button
              type="button"
              onClick={() => void load()}
              style={{ width: "100%", height: "100%", border: 0, background: "#FEF2F2", color: "#B91C1C", fontSize: 13, fontWeight: 700, cursor: "pointer", padding: 12 }}
            >
              {isBn ? "যাচাই লোড হয়নি। আবার চেষ্টা করতে ট্যাপ করুন।" : "Could not load the check. Tap to retry."}
              {errCode ? <div style={{ fontSize: 11, fontWeight: 600, marginTop: 4 }}>({errCode})</div> : null}
            </button>
          ) : ch ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={theme.scene} alt="" draggable={false} style={{ width, height, display: "block" }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={theme.hole} alt="" draggable={false} style={{ position: "absolute", left: (gapLeft - BODY_X) * k, top: spriteTop, width: spriteSize, height: spriteSize, pointerEvents: "none" }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pieceSrc}
                alt=""
                draggable={false}
                style={{ position: "absolute", left: -BODY_X * k, top: spriteTop, width: spriteSize, height: spriteSize, pointerEvents: "none", transform: `translateX(${x}px)`, transition: dragging ? "none" : "transform 0.2s ease" }}
              />
            </>
          ) : (
            <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#6B7280", fontSize: 13 }}>…</div>
          )}
        </div>
        {wrong ? (
          <div role="alert" style={{ marginTop: 6, fontSize: 12, fontWeight: 700, color: "#DC2626", textAlign: "center" }}>
            {isBn ? "ঠিক হয়নি, আবার চেষ্টা করুন।" : "Not quite, try again."}
          </div>
        ) : null}

        <div style={{ position: "relative", marginTop: 14, height: 54, borderRadius: 27, background: "#E5E7EB" }}>
          <div
            role="slider"
            aria-label={isBn ? "টুকরোটি টানুন" : "Drag the puzzle piece"}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((x / maxX) * 100)}
            tabIndex={0}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => {
              setDragging(false);
              setX(0);
            }}
            style={{
              position: "absolute", left: 0, top: 0, width: thumbW, height: 54, borderRadius: 27,
              background: wrong ? "#DC2626" : theme.accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
              cursor: dragging ? "grabbing" : "grab", touchAction: "none", userSelect: "none", boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
              transform: `translateX(${x}px)`, transition: dragging ? "none" : "transform 0.2s ease",
            }}
          >
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              {done ? <path d="m5 12.5 4.5 4.5L19 7.5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M5 12h14m-5-5 5 5-5 5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
            </svg>
          </div>
        </div>

        <div style={{ position: "relative", marginTop: 12, marginLeft: -16, marginRight: -16, height: 90 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={theme.skyline} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          <div style={{ position: "relative", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 14 }}>
            <button type="button" onClick={() => onCloseRef.current()} aria-label={isBn ? "বন্ধ করুন" : "Close"} style={btn}>
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.5" stroke="#374151" strokeWidth="1.8" /><path d="m8.5 8.5 7 7m0-7-7 7" stroke="#374151" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </button>
            <div style={{ width: 1, height: 26, background: "#D1D5DB" }} />
            <button type="button" onClick={() => void load()} disabled={phase === "verifying" || done} aria-label={isBn ? "নতুন পাজল" : "New puzzle"} style={btn}>
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none"><path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5" stroke="#374151" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Ride Bangla AI Agent theme (green→blue chat logo, assistant scene) ──────
const AI_THEME: HumanTheme = {
  accent: "#136B8F",
  accentDark: "#0E5A6B",
  headerLogo: "/puzzle/header-logo.png",
  scene: "/puzzle/scene.jpg",
  piecesBase: "/puzzle/a",
  hole: "/puzzle/hole.png",
  skyline: "/puzzle/skyline.jpg",
  challengeUrl: "/api/auth/human/challenge",
  verifyUrl: "/api/auth/human/verify",
};

export default function HumanCheck({ open, isBn, onSolved, onClose }: { open: boolean; isBn: boolean; onSolved: (token: string) => void; onClose: () => void }) {
  return <HumanCheckPopup open={open} isBn={isBn} theme={AI_THEME} onSolved={onSolved} onClose={onClose} />;
}
