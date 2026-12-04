"use client";

import { useEffect, useState } from "react";

/**
 * Admin-controlled maintenance gate. The Admin Console "App Management"
 * screen writes app_config/{target}; this reads it through the public
 * Firestore REST endpoint (app_config is world-readable) and covers the
 * page with a notice while maintenance mode is on. Fails open on any error.
 */
const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "ride-bangla-app";

export default function WebReleaseGate({ target }: { target: string }) {
  const [notice, setNotice] = useState<{ en: string; bn: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(
          `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/app_config/${target}`,
        );
        if (res.status === 404) return cancelled ? undefined : setNotice(null);
        if (!res.ok) return;
        const f = (await res.json())?.fields ?? {};
        if (cancelled) return;
        setNotice(
          f.maintenanceMode?.booleanValue === true
            ? { en: f.message?.stringValue || "", bn: f.messageBn?.stringValue || "" }
            : null,
        );
      } catch {
        // fail open
      }
    };
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [target]);

  if (!notice) return null;
  const bn = typeof navigator !== "undefined" && /^bn/i.test(navigator.language || "");
  const text = (bn ? notice.bn : notice.en) || notice.en || notice.bn;
  return (
    <div
      role="alert"
      style={{
        position: "fixed", inset: 0, zIndex: 2147483647, background: "#fff", color: "#111827",
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        gap: 12, padding: 28, textAlign: "center", fontFamily: "system-ui, sans-serif",
      }}
    >
      <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>{bn ? "রক্ষণাবেক্ষণ চলছে" : "Under maintenance"}</h1>
      <p style={{ fontSize: 16, color: "#4B5563", margin: 0, maxWidth: 420, lineHeight: 1.5 }}>
        {text || (bn ? "আমরা শীঘ্রই ফিরে আসছি।" : "We will be back shortly. Please try again later.")}
      </p>
    </div>
  );
}
