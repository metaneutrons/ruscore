export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="h-12 w-full max-w-xl rounded-xl bg-(--color-bg-tertiary) motion-safe:animate-pulse" />
      <div className="rounded-2xl border border-(--color-border) overflow-hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 p-4 border-b border-(--color-border) last:border-0">
            <div className="w-10 h-10 rounded-lg bg-(--color-bg-tertiary) motion-safe:animate-pulse shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-48 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" />
              <div className="h-3 w-32 rounded bg-(--color-bg-tertiary) motion-safe:animate-pulse" />
            </div>
            <div className="h-5 w-16 rounded-full bg-(--color-bg-tertiary) motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
