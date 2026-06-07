"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { fetchJob, pdfUrl } from "@/lib/api";
import { Job } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";

function DetailContent() {
  const params = useSearchParams();
  const id = params.get("id");
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setJob(await fetchJob(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load job");
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "processing")) return;
    const timer = setTimeout(load, 2000);
    return () => clearTimeout(timer);
  }, [job, load]);

  if (!id) return <p className="text-(--color-text-secondary)">No job ID provided.</p>;

  if (error) {
    return (
      <div role="alert" className="p-4 rounded-2xl bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 text-red-900 dark:text-red-200">
        <p className="font-medium"><span aria-hidden="true">✕ </span>Error: {error}</p>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="space-y-6">
        <div className="h-4 w-24 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" />
        <div className="flex flex-col sm:flex-row gap-6">
          <div className="w-48 h-64 rounded-2xl bg-(--color-bg-tertiary) motion-safe:animate-pulse shrink-0" />
          <div className="flex-1 space-y-4">
            <div className="h-8 w-72 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" />
            <div className="h-5 w-48 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" />
            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-4 w-32 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const m = job.metadata;

  return (
    <div className="space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-(--color-accent) hover:underline focus-ring rounded"
      >
        <svg className="w-4 h-4" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M9.78 4.22a.75.75 0 010 1.06L7.06 8l2.72 2.72a.75.75 0 11-1.06 1.06L5.47 8.53a.75.75 0 010-1.06l3.25-3.25a.75.75 0 011.06 0z" clipRule="evenodd" />
        </svg>
        Back to jobs
      </Link>

      <div className="flex flex-col sm:flex-row gap-6">
        {m?.thumbnail_url && (
          <img
            src={m.thumbnail_url}
            alt={`Thumbnail for ${m.title || "score"}`}
            className="w-48 h-auto rounded-2xl border border-(--color-border) object-contain shrink-0 bg-(--color-bg-secondary)"
          />
        )}

        <div className="flex-1 space-y-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-2xl font-bold tracking-tight">{m?.title || job.url}</h1>
              <StatusBadge status={job.status} />
            </div>
            {m?.composer && (
              <p className="text-lg text-(--color-text-secondary) mt-1">{m.composer}</p>
            )}
          </div>

          {m?.warnings && m.warnings.length > 0 && (
            <div role="alert" className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 text-sm flex items-start gap-2">
              <svg className="w-5 h-5 shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.168 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
              </svg>
              <div>{m.warnings.map((w, i) => <p key={i}>{w}</p>)}</div>
            </div>
          )}

          {job.error && (
            <div role="alert" className="p-4 rounded-xl bg-red-50 dark:bg-red-950 text-red-900 dark:text-red-200 border border-red-200 dark:border-red-800 text-sm flex items-start gap-2">
              <svg className="w-5 h-5 shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" />
              </svg>
              <p>{job.error}</p>
            </div>
          )}

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            {m?.arranger && (
              <div>
                <dt className="font-medium">Arranger</dt>
                <dd className="text-(--color-text-secondary)">{m.arranger}</dd>
              </div>
            )}
            {m?.instruments && m.instruments.length > 0 && (
              <div>
                <dt className="font-medium">Instruments</dt>
                <dd className="text-(--color-text-secondary)">{m.instruments.join(", ")}</dd>
              </div>
            )}
            <div>
              <dt className="font-medium">Pages</dt>
              <dd className="text-(--color-text-secondary)">{job.pages || m?.pages || "—"}</dd>
            </div>
            <div>
              <dt className="font-medium">Created</dt>
              <dd className="text-(--color-text-secondary)">{new Date(job.created_at).toLocaleString()}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-medium">URL</dt>
              <dd>
                <a href={job.url} target="_blank" rel="noopener noreferrer" className="text-(--color-accent) hover:underline break-all focus-ring rounded">
                  {job.url}
                </a>
              </dd>
            </div>
            {m?.description && (
              <div className="sm:col-span-2">
                <dt className="font-medium">Description</dt>
                <dd className="text-(--color-text-secondary)">{m.description}</dd>
              </div>
            )}
          </dl>

          {job.status === "completed" && (
            <a
              href={pdfUrl(job.id)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) active:scale-95 transition-all duration-200 focus-ring"
            >
              <svg className="w-5 h-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M10.75 2.75a.75.75 0 00-1.5 0v8.614L6.295 8.235a.75.75 0 10-1.09 1.03l4.25 4.5a.75.75 0 001.09 0l4.25-4.5a.75.75 0 00-1.09-1.03l-2.955 3.129V2.75z" />
                <path d="M3.5 12.75a.75.75 0 00-1.5 0v2.5A2.75 2.75 0 004.75 18h10.5A2.75 2.75 0 0018 15.25v-2.5a.75.75 0 00-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5z" />
              </svg>
              Download PDF
            </a>
          )}

          {(job.status === "queued" || job.status === "processing") && (
            <p className="text-sm text-(--color-text-secondary) motion-safe:animate-pulse">
              {job.status === "queued" ? "Waiting in queue…" : "Converting score…"}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function DetailPage() {
  return (
    <Suspense fallback={<div className="h-64 rounded-2xl bg-(--color-bg-tertiary) motion-safe:animate-pulse" />}>
      <DetailContent />
    </Suspense>
  );
}
