"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square, Loader2 } from "lucide-react";
import { withBusinessParam } from "@/lib/business-param";

/**
 * Speak instead of typing: records from the microphone, sends the audio to
 * /api/voice/transcribe and hands the written text (correct Bengali / English
 * spelling) to `onText`, which should APPEND it to the field so the owner can
 * still edit before saving. Used wherever the owner trains the agent.
 */
export default function VoiceDictateButton({
  onText,
  className = "",
}: {
  onText: (text: string) => void;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const [lang, setLang] = useState<"bn" | "en">("bn");
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);

  useEffect(
    () => () => {
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    []
  );

  async function start() {
    setError("");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const rec = new MediaRecorder(s);
      chunks.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      rec.onstop = async () => {
        s.getTracks().forEach((t) => t.stop());
        const mimeType = rec.mimeType || "audio/webm";
        const blob = new Blob(chunks.current, { type: mimeType });
        if (blob.size === 0) {
          setState("idle");
          return;
        }
        setState("working");
        try {
          const base64 = await blobToBase64(blob);
          const res = await fetch(withBusinessParam("/api/voice/transcribe"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audio: { mimeType, base64 }, language: lang }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.text) {
            setError(
              data.error === "no_ai_key"
                ? "Add an AI key in Settings to use voice."
                : "Couldn't understand the recording. Please try again."
            );
          } else {
            onText(String(data.text));
          }
        } catch {
          setError("Voice upload failed. Please try again.");
        } finally {
          setState("idle");
        }
      };
      rec.start();
      recorder.current = rec;
      setState("recording");
    } catch {
      setError("Microphone permission is needed.");
      setState("idle");
    }
  }

  function stop() {
    recorder.current?.stop();
  }

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value as "bn" | "en")}
        disabled={state !== "idle"}
        aria-label="Voice language"
        className="text-xs border border-rbai-border rounded-md px-1.5 py-1 bg-transparent"
      >
        <option value="bn">বাংলা</option>
        <option value="en">English</option>
      </select>
      <button
        type="button"
        onClick={state === "recording" ? stop : start}
        disabled={state === "working"}
        className={`inline-flex items-center gap-1.5 text-xs font-medium rounded-md px-2.5 py-1.5 border transition-colors ${
          state === "recording"
            ? "bg-red-50 border-red-300 text-red-700"
            : "border-rbai-border text-rbai-text hover:bg-rbai-surface"
        }`}
      >
        {state === "working" ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : state === "recording" ? (
          <Square className="h-3.5 w-3.5" />
        ) : (
          <Mic className="h-3.5 w-3.5" />
        )}
        {state === "recording" ? "Stop" : state === "working" ? "Writing…" : "Speak"}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
