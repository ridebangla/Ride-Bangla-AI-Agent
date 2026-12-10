"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// "আমি রোবট নই · I'm not a robot" slider puzzle (DOM version).
// The server (challenge/verify routes) picks the gap position and checks the
// drag; this component only draws it. A gap is cut out of a strip of official
// Ride Bangla logos and the user slides the matching jigsaw-style piece into
// it with mouse or touch. onChange(token) gets a short-lived single-use
// humanToken when solved, and null whenever the check is (re)started/expires.

const SCENE_H = 92;
const PIECE = 44;
const KNOB = 14;
const LOGO_SIZE = 66;
const LOGO_STEP = 80;
const THUMB = 44;
const MAX_SAMPLES = 300;

type Challenge = { challenge: string; target: number; seed: number; expiresAt: number };
type Phase = "loading" | "ready" | "verifying" | "done" | "error";

function Scene({ width, seed, logo }: { width: number; seed: number; logo: string }) {
  const shift = seed % LOGO_STEP;
  const count = Math.ceil(width / LOGO_STEP) + 2;
  return (
    <div style={{ position: "relative", width, height: SCENE_H, background: "#EAF1F8", overflow: "hidden" }}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: i * LOGO_STEP - shift,
            top: (SCENE_H - LOGO_SIZE) / 2,
            width: LOGO_SIZE,
            height: LOGO_SIZE,
            backgroundImage: `url(${logo})`,
            backgroundSize: "contain",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "center",
          }}
        />
      ))}
    </div>
  );
}

export function useHumanGate() {
  const [verified, setVerified] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const tokenRef = useRef<string | null>(null);
  const onChange = useCallback((t: string | null) => {
    tokenRef.current = t;
    setVerified(!!t);
  }, []);
  /** Returns the solved token (or null) and starts a fresh puzzle. */
  const consume = useCallback((): string | null => {
    const t = tokenRef.current;
    if (t) {
      tokenRef.current = null;
      setVerified(false);
      setResetKey((k) => k + 1);
    }
    return t;
  }, []);
  /** Start a fresh puzzle (e.g. after a failed submit). */
  const reset = useCallback(() => setResetKey((k) => k + 1), []);
  return { verified, resetKey, onChange, consume, reset };
}

export default function HumanCheck({
  isBn,
  onChange,
  resetKey = 0,
  challengeUrl = "/api/auth/human/challenge",
  verifyUrl = "/api/auth/human/verify",
  logoSrc = "/human-logo.png",
}: {
  isBn: boolean;
  onChange: (humanToken: string | null) => void;
  /** Change this value to get a fresh puzzle. */
  resetKey?: number;
  challengeUrl?: string;
  verifyUrl?: string;
  logoSrc?: string;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [phase, setPhase] = useState<Phase>("loading");
  const [wrong, setWrong] = useState(false);
  const [ch, setCh] = useState<Challenge | null>(null);
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const phaseRef = useRef<Phase>("loading");
  phaseRef.current = phase;
  const chRef = useRef<Challenge | null>(null);
  chRef.current = ch;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const samples = useRef<{ x: number; t: number }[]>([]);
  const startedAt = useRef(0);
  const startClientX = useRef(0);
  const expireTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  const maxX = Math.max(1, width - PIECE - KNOB);
  const maxXRef = useRef(maxX);
  maxXRef.current = maxX;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.floor(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [phase === "done"]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    if (expireTimer.current) clearTimeout(expireTimer.current);
    setPhase("loading");
    setCh(null);
    setX(0);
    onChangeRef.current(null);
    try {
      const res = await fetch(challengeUrl, { cache: "no-store" });
      const d = (await res.json()) as Partial<Challenge>;
      if (!res.ok || typeof d.challenge !== "string" || typeof d.target !== "number" || typeof d.seed !== "number" || typeof d.expiresAt !== "number") {
        throw new Error("unavailable");
      }
      if (!alive.current) return;
      setCh({ challenge: d.challenge, target: d.target, seed: d.seed, expiresAt: d.expiresAt });
      setPhase("ready");
    } catch {
      if (alive.current) setPhase("error");
    }
  }, [challengeUrl]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      if (expireTimer.current) clearTimeout(expireTimer.current);
    };
  }, [resetKey, load]);

  const submit = useCallback(
    async (ratio: number) => {
      const c = chRef.current;
      if (!c) return;
      setPhase("verifying");
      try {
        const res = await fetch(verifyUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ challenge: c.challenge, finalX: ratio, samples: samples.current }),
        });
        const d = (await res.json().catch(() => ({}))) as { humanToken?: string; expiresAt?: number };
        if (!res.ok || typeof d.humanToken !== "string") throw new Error("failed");
        if (!alive.current) return;
        setPhase("done");
        onChangeRef.current(d.humanToken);
        const ms = Math.max(1000, (d.expiresAt || Date.now() + 240000) - Date.now() - 5000);
        expireTimer.current = setTimeout(() => { if (alive.current) void load(); }, ms);
      } catch {
        if (!alive.current) return;
        setWrong(true);
        void load(); // challenges are single-attempt: fetch a new puzzle
      }
    },
    [load, verifyUrl]
  );

  function onDown(e: React.PointerEvent<HTMLDivElement>) {
    if (phaseRef.current !== "ready") return;
    const c = chRef.current;
    if (c && Date.now() > c.expiresAt) { void load(); return; }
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
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (phaseRef.current !== "ready") return;
    const px = Math.min(Math.max(0, e.clientX - startClientX.current), maxXRef.current);
    const ratio = Math.round((px / maxXRef.current) * 10000) / 10000;
    if (samples.current.length < 2) { setX(0); return; }
    samples.current.push({ x: ratio, t: Date.now() - startedAt.current });
    void submit(ratio);
  }

  const done = phase === "done";
  const gapX = ch ? Math.round(ch.target * maxX) : 0;
  const ty = ch ? 6 + (ch.seed % (SCENE_H - PIECE - 12)) : 6;
  const knobTop = ty + (PIECE - KNOB) / 2;
  const dim = "rgba(17,24,39,0.55)";

  return (
    <div
      style={{ marginTop: 12, borderRadius: 14, border: "1px solid #D1D5DB", background: "#F9FAFB", padding: 10, color: "#111827" }}
      role="group"
      aria-label={isBn ? "রোবট যাচাই" : "Robot check"}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <div
          style={{
            width: 26, height: 26, borderRadius: 6, border: `2px solid ${done ? "#15803D" : "#9CA3AF"}`,
            background: done ? "#15803D" : "#FFFFFF", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 800,
          }}
          aria-hidden="true"
        >
          {done ? "✓" : phase === "loading" || phase === "verifying" ? <span style={{ color: "#6B7280", fontSize: 12 }}>…</span> : null}
        </div>
        <div style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>আমি রোবট নই · I&apos;m not a robot</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} alt="" width={26} height={26} style={{ width: 26, height: 26, objectFit: "contain" }} />
      </div>

      {done ? (
        <div style={{ fontSize: 13, fontWeight: 700, color: "#15803D" }} role="status">{isBn ? "যাচাই সম্পন্ন" : "Verified"}</div>
      ) : (
        <div ref={wrapRef} style={{ width: "100%" }}>
          {phase === "error" ? (
            <button
              type="button"
              onClick={() => void load()}
              style={{ width: "100%", height: SCENE_H, borderRadius: 10, border: "1px solid #FCA5A5", background: "#FEF2F2", color: "#B91C1C", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
            >
              {isBn ? "যাচাই লোড হয়নি। আবার চেষ্টা করতে ট্যাপ করুন।" : "Could not load the check. Tap to retry."}
            </button>
          ) : width > 0 && ch ? (
            <>
              <div style={{ position: "relative", width, height: SCENE_H, borderRadius: 10, overflow: "hidden", border: "1px solid #D1D5DB", boxSizing: "content-box" }}>
                <Scene width={width} seed={ch.seed} logo={logoSrc} />
                <div style={{ position: "absolute", left: gapX, top: ty, width: PIECE, height: PIECE, borderRadius: 8, background: dim, pointerEvents: "none" }} />
                <div style={{ position: "absolute", left: gapX + PIECE - 2, top: knobTop, width: KNOB, height: KNOB, borderRadius: KNOB / 2, background: dim, pointerEvents: "none" }} />
                <div style={{ position: "absolute", left: 0, top: 0, width, height: SCENE_H, transform: `translateX(${x}px)`, pointerEvents: "none" }}>
                  <div style={{ position: "absolute", left: 0, top: ty, width: PIECE, height: PIECE, borderRadius: 8, overflow: "hidden" }}>
                    <div style={{ position: "absolute", left: -gapX, top: -ty }}><Scene width={width} seed={ch.seed} logo={logoSrc} /></div>
                  </div>
                  <div style={{ position: "absolute", left: PIECE - 2, top: knobTop, width: KNOB, height: KNOB, borderRadius: KNOB / 2, overflow: "hidden" }}>
                    <div style={{ position: "absolute", left: -(gapX + PIECE - 2), top: -knobTop }}><Scene width={width} seed={ch.seed} logo={logoSrc} /></div>
                  </div>
                  <div style={{ position: "absolute", left: 0, top: ty, width: PIECE, height: PIECE, borderRadius: 8, border: "2px solid #FFFFFF", boxSizing: "border-box", boxShadow: "0 1px 4px rgba(0,0,0,0.35)" }} />
                </div>
              </div>
              <div style={{ position: "relative", marginTop: 8, height: THUMB, borderRadius: THUMB / 2, background: "#E5E7EB" }}>
                <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#6B7280", padding: `0 ${THUMB + 8}px`, pointerEvents: "none", userSelect: "none" }}>
                  {isBn ? "টুকরোটি টেনে ফাঁকা জায়গায় বসান" : "Slide the piece into the gap"}
                </div>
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
                  onPointerCancel={() => { setDragging(false); setX(0); }}
                  style={{
                    position: "absolute", left: 0, top: 0, width: THUMB, height: THUMB, borderRadius: THUMB / 2,
                    background: wrong ? "#DC2626" : "#15803D", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 20, fontWeight: 800, cursor: dragging ? "grabbing" : "grab", touchAction: "none", userSelect: "none",
                    transform: `translateX(${x}px)`, transition: dragging ? "none" : "transform 0.2s ease",
                  }}
                >
                  »
                </div>
              </div>
            </>
          ) : (
            <div style={{ height: SCENE_H, display: "flex", alignItems: "center", justifyContent: "center", color: "#6B7280", fontSize: 13 }}>…</div>
          )}
          {wrong ? <div role="alert" style={{ marginTop: 4, fontSize: 12, fontWeight: 700, color: "#DC2626" }}>{isBn ? "ঠিক হয়নি, আবার চেষ্টা করুন।" : "Not quite, try again."}</div> : null}
        </div>
      )}
    </div>
  );
}
