"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { createJob } from "@/lib/api";

export function UrlInput({ onSubmitted }: { onSubmitted?: () => void }) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const errorId = useId();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setError("");
    try {
      const result = await createJob(url.trim());
      if (result.conflict) {
        router.push(`/jobs/detail?id=${result.id}`);
      } else {
        setUrl("");
        onSubmitted?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex gap-3">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Paste MuseScore URL…"
          required
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          className="flex-1 px-4 py-3 rounded-xl border border-(--color-border) bg-(--color-bg) text-(--color-text) placeholder:text-(--color-text-secondary) focus-ring transition-colors"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) active:scale-95 disabled:opacity-50 disabled:pointer-events-none transition-all duration-200 focus-ring"
        >
          {loading && (
            <svg className="w-4 h-4 animate-spin" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="32" strokeDashoffset="8" />
            </svg>
          )}
          {loading ? "Submitting…" : "Convert"}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm font-medium text-(--color-destructive)">
          <span aria-hidden="true">✕ </span>{error}
        </p>
      )}
    </form>
  );
}
