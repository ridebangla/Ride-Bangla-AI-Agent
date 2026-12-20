"use client";

import { useEffect } from "react";

/**
 * Dashboard error boundary: a page that throws on first load shows a retry
 * card inside the dashboard shell (sidebar stays) instead of a blank crash.
 * Retries once automatically — most first-visit failures are cold-start
 * chunk/data hiccups that succeed on the second attempt.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[dashboard] page error", error?.digest, error?.message);
    let tried = false;
    try {
      const key = "rbai-err-retry:" + window.location.pathname;
      tried = sessionStorage.getItem(key) === "1";
      if (!tried) {
        sessionStorage.setItem(key, "1");
        const t = setTimeout(() => reset(), 400);
        return () => clearTimeout(t);
      }
      sessionStorage.removeItem(key);
    } catch {
      /* storage unavailable — show the card */
    }
  }, [error, reset]);

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-sm text-center">
        <h2 className="text-lg font-semibold text-rbai-text">
          This page hit a problem
        </h2>
        <p className="mt-2 text-sm text-rbai-text-light">
          Please try again. If it keeps happening, open another page and come
          back.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-4 rounded-lg bg-rbai-primary px-4 py-2 text-sm font-semibold text-white"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
