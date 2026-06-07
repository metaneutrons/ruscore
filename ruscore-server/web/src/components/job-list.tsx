"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { deleteJob, deleteJobs, fetchJobs, retryJob } from "@/lib/api";
import { Job, JobListResponse, JobStatus } from "@/lib/types";
import { StatusBadge } from "./status-badge";
import { SearchBar } from "./search-bar";

type SortField = "title" | "composer" | "pages" | "status" | "created_at";
type SortOrder = "asc" | "desc";

function SortButton({
  field,
  current,
  order,
  onSort,
  children,
}: {
  field: SortField;
  current: SortField;
  order: SortOrder;
  onSort: (f: SortField) => void;
  children: React.ReactNode;
}) {
  const active = current === field;
  const ariaSortValue = active ? (order === "asc" ? "ascending" : "descending") : "none";
  return (
    <th
      scope="col"
      aria-sort={ariaSortValue as "ascending" | "descending" | "none"}
      className="p-3 text-left"
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-(--color-text-secondary) hover:text-(--color-text) transition-colors focus-ring rounded"
      >
        {children}
        {active && (
          <svg className="w-3 h-3" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
            {order === "asc" ? (
              <path d="M6 2l4 5H2z" />
            ) : (
              <path d="M6 10l4-5H2z" />
            )}
          </svg>
        )}
      </button>
    </th>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <tr key={i} className="border-t border-(--color-border)">
          <td className="p-3"><div className="w-4 h-4 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" /></td>
          <td className="p-3"><div className="w-10 h-10 rounded-lg bg-(--color-bg-tertiary) motion-safe:animate-pulse" /></td>
          <td className="p-3"><div className="h-4 w-48 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" /></td>
          <td className="p-3 hidden md:table-cell"><div className="h-4 w-24 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" /></td>
          <td className="p-3 hidden sm:table-cell"><div className="h-4 w-8 mx-auto rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" /></td>
          <td className="p-3"><div className="h-5 w-16 mx-auto rounded-full bg-(--color-bg-tertiary) motion-safe:animate-pulse" /></td>
          <td className="p-3 hidden lg:table-cell"><div className="h-4 w-20 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" /></td>
          <td className="p-3"><div className="h-4 w-12 mx-auto rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" /></td>
        </tr>
      ))}
    </>
  );
}

function EmptyState() {
  return (
    <tr>
      <td colSpan={8} className="p-16 text-center">
        <div className="flex flex-col items-center gap-3">
          <svg className="w-12 h-12 text-(--color-text-secondary) opacity-40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 9l10.5-3m0 6.553v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 11-.99-3.467l2.31-.66a2.25 2.25 0 001.632-2.163zm0 0V2.25L9 5.25v10.303m0 0v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 01-.99-3.467l2.31-.66A2.25 2.25 0 009 15.553z" />
          </svg>
          <p className="text-(--color-text-secondary) font-medium">No scores yet</p>
          <p className="text-sm text-(--color-text-secondary)">Paste a MuseScore URL above to get started</p>
        </div>
      </td>
    </tr>
  );
}

export function JobList({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<JobListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [perPage] = useState(20);
  const [status, setStatus] = useState<JobStatus | "">("");
  const [sort, setSort] = useState<SortField>("created_at");
  const [order, setOrder] = useState<SortOrder>("desc");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [localRefresh, setLocalRefresh] = useState(0);
  const pollRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = () => setLocalRefresh((n) => n + 1);

  const load = useCallback(async () => {
    try {
      const result = await fetchJobs(page, perPage, status || undefined, sort, order, query || undefined);
      setData(result);
    } catch {
      /* network error — keep stale data */
    } finally {
      setLoading(false);
    }
  }, [page, perPage, status, sort, order, query]);

  useEffect(() => {
    load();
  }, [load, refreshKey, localRefresh]);

  useEffect(() => {
    clearTimeout(pollRef.current);
    if (data?.jobs.some((j) => j.status === "queued" || j.status === "processing")) {
      pollRef.current = setTimeout(load, 5000);
    }
    return () => clearTimeout(pollRef.current);
  }, [data, load]);

  const toggleSort = (field: SortField) => {
    if (sort === field) {
      setOrder(order === "asc" ? "desc" : "asc");
    } else {
      setSort(field);
      setOrder("asc");
    }
    setPage(1);
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (!data) return;
    setSelected(selected.size === data.jobs.length ? new Set() : new Set(data.jobs.map((j) => j.id)));
  };

  const handleBulkDelete = async () => {
    if (selected.size === 0) return;
    if (!confirm(`Delete ${selected.size} job(s)?`)) return;
    await deleteJobs([...selected]);
    setSelected(new Set());
    load();
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / perPage)) : 1;
  const jobTitle = (j: Job) => j.metadata?.title || j.url.replace(/^https?:\/\//, "").slice(0, 50);

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <SearchBar onSearch={(q) => { setQuery(q); setPage(1); }} />
        </div>
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value as JobStatus | ""); setPage(1); }}
          aria-label="Filter by status"
          className="px-3 py-2.5 rounded-xl border border-(--color-border) bg-(--color-bg) text-(--color-text) focus-ring transition-colors"
        >
          <option value="">All statuses</option>
          <option value="queued">Queued</option>
          <option value="processing">Processing</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>
        {selected.size > 0 && (
          <button
            onClick={handleBulkDelete}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-(--color-destructive) text-white font-medium hover:bg-(--color-destructive-hover) active:scale-95 transition-all duration-200 focus-ring"
          >
            Delete ({selected.size})
          </button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-(--color-border) bg-(--color-bg)">
        <table className="w-full text-sm" aria-label="Conversion jobs">
          <thead className="bg-(--color-bg-secondary) border-b border-(--color-border)">
            <tr>
              <th scope="col" className="p-3 w-10">
                <input
                  type="checkbox"
                  checked={!!data?.jobs.length && selected.size === data.jobs.length}
                  onChange={toggleAll}
                  aria-label="Select all jobs"
                  className="w-4 h-4 rounded focus-ring"
                />
              </th>
              <th scope="col" className="p-3 w-14">
                <span className="sr-only">Thumbnail</span>
              </th>
              <SortButton field="title" current={sort} order={order} onSort={toggleSort}>Title</SortButton>
              <SortButton field="composer" current={sort} order={order} onSort={toggleSort}>
                <span className="hidden md:inline">Composer</span>
              </SortButton>
              <SortButton field="pages" current={sort} order={order} onSort={toggleSort}>
                <span className="hidden sm:inline">Pages</span>
              </SortButton>
              <SortButton field="status" current={sort} order={order} onSort={toggleSort}>Status</SortButton>
              <SortButton field="created_at" current={sort} order={order} onSort={toggleSort}>
                <span className="hidden lg:inline">Created</span>
              </SortButton>
              <th scope="col" className="p-3 w-20">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && <SkeletonRows />}
            {data && data.jobs.length === 0 && <EmptyState />}
            {data?.jobs.map((j) => (
              <tr
                key={j.id}
                className="border-t border-(--color-border) hover:bg-(--color-bg-secondary) transition-colors"
              >
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={selected.has(j.id)}
                    onChange={() => toggleSelect(j.id)}
                    aria-label={`Select ${jobTitle(j)}`}
                    className="w-4 h-4 rounded focus-ring"
                  />
                </td>
                <td className="p-3">
                  {j.metadata?.thumbnail_url ? (
                    <img
                      src={j.metadata.thumbnail_url}
                      alt=""
                      className="w-10 h-10 rounded-lg object-cover bg-(--color-bg-tertiary)"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-(--color-bg-tertiary)" />
                  )}
                </td>
                <td className="p-3">
                  <Link
                    href={`/jobs/detail?id=${j.id}`}
                    className="text-(--color-accent) hover:underline font-medium focus-ring rounded"
                  >
                    {jobTitle(j)}
                  </Link>
                </td>
                <td className="p-3 text-(--color-text-secondary) hidden md:table-cell">
                  {j.metadata?.composer || "—"}
                </td>
                <td className="p-3 text-center hidden sm:table-cell">
                  {j.pages || j.metadata?.pages || "—"}
                </td>
                <td className="p-3 text-center">
                  <StatusBadge status={j.status} />
                </td>
                <td className="p-3 text-(--color-text-secondary) hidden lg:table-cell">
                  {new Date(j.created_at).toLocaleDateString()}
                </td>
                <td className="p-3">
                  <div className="flex items-center justify-center gap-1">
                    {j.status === "failed" && (
                      <button
                        aria-label={`Retry ${jobTitle(j)}`}
                        onClick={async () => { try { await retryJob(j.id); refresh(); } catch {} }}
                        className="p-1.5 rounded-lg hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-accent) transition-colors focus-ring"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                          <path fillRule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z" clipRule="evenodd" />
                        </svg>
                      </button>
                    )}
                    {j.status !== "processing" && (
                      <button
                        aria-label={`Delete ${jobTitle(j)}`}
                        onClick={async () => { if (!confirm("Delete this job?")) return; try { await deleteJob(j.id); refresh(); } catch {} }}
                        className="p-1.5 rounded-lg hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-destructive) transition-colors focus-ring"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                          <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {data && data.total > 0 && (
        <div className="flex items-center justify-between text-sm text-(--color-text-secondary)">
          <span>
            Page {page} of {totalPages} ({data.total} total)
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              aria-label="Previous page"
              className="px-3 py-1.5 rounded-lg border border-(--color-border) hover:bg-(--color-bg-tertiary) disabled:opacity-40 disabled:pointer-events-none transition-colors focus-ring"
            >
              <svg className="w-4 h-4" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M9.78 4.22a.75.75 0 010 1.06L7.06 8l2.72 2.72a.75.75 0 11-1.06 1.06L5.47 8.53a.75.75 0 010-1.06l3.25-3.25a.75.75 0 011.06 0z" clipRule="evenodd" />
              </svg>
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              aria-label="Next page"
              className="px-3 py-1.5 rounded-lg border border-(--color-border) hover:bg-(--color-bg-tertiary) disabled:opacity-40 disabled:pointer-events-none transition-colors focus-ring"
            >
              <svg className="w-4 h-4" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 011.06 0l3.25 3.25a.75.75 0 010 1.06l-3.25 3.25a.75.75 0 01-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 010-1.06z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
