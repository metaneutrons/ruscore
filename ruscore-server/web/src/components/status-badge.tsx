import { JobStatus } from "@/lib/types";

const config: Record<JobStatus, { bg: string; text: string; label: string }> = {
  queued: {
    bg: "bg-gray-100 dark:bg-gray-800",
    text: "text-gray-800 dark:text-gray-200",
    label: "Queued",
  },
  processing: {
    bg: "bg-blue-50 dark:bg-blue-950",
    text: "text-blue-900 dark:text-blue-200 motion-safe:animate-pulse",
    label: "Processing",
  },
  completed: {
    bg: "bg-green-50 dark:bg-green-950",
    text: "text-green-900 dark:text-green-200",
    label: "Completed",
  },
  failed: {
    bg: "bg-red-50 dark:bg-red-950",
    text: "text-red-900 dark:text-red-200",
    label: "Failed",
  },
};

export function StatusBadge({ status }: { status: JobStatus }) {
  const c = config[status];
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${c.bg} ${c.text}`}
    >
      {c.label}
    </span>
  );
}
