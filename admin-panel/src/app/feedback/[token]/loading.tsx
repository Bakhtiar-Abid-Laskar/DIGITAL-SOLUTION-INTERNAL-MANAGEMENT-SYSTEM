export default function FeedbackLoading() {
  return (
    <div
      className="rounded-2xl border border-admin-border-subtle bg-admin-bg-surface shadow-card overflow-hidden"
      aria-busy="true"
      aria-label="Loading feedback form"
    >
      <div className="h-1.5 w-full bg-admin-accent/40" />
      <div className="p-5 sm:p-8 space-y-6">
        <div className="space-y-3 border-b border-admin-border-subtle pb-5">
          <div className="h-6 w-32 rounded-full skeleton-pulse" />
          <div className="h-7 w-4/5 rounded skeleton-pulse" />
          <div className="h-20 w-full rounded-xl skeleton-pulse" />
        </div>
        <div className="h-24 w-full rounded-xl skeleton-pulse" />
        <div className="h-24 w-full rounded-xl skeleton-pulse" />
        <div className="h-28 w-full rounded-xl skeleton-pulse" />
        <div className="h-12 w-full rounded-lg skeleton-pulse" />
      </div>
    </div>
  );
}
