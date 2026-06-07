"use client";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <svg className="w-12 h-12 text-(--color-destructive) opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
      </svg>
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="text-sm text-(--color-text-secondary) max-w-md text-center">
        {error.message || "An unexpected error occurred."}
      </p>
      <button
        onClick={reset}
        className="mt-2 px-5 py-2.5 rounded-xl bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) active:scale-95 transition-all duration-200 focus-ring"
      >
        Try again
      </button>
    </div>
  );
}
