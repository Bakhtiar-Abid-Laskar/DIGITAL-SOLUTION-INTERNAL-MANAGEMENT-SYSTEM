import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Service Feedback — Digital Solution',
  description: 'Share feedback on your Digital Solution repair service.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-admin-bg-base text-admin-text-primary flex flex-col">
      <header className="border-b border-admin-border bg-admin-bg-surface">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-admin-accent text-white font-bold text-sm">
              DS
            </div>
            <div>
              <p className="text-sm font-bold text-admin-text-primary leading-tight">Digital Solution</p>
              <p className="text-xs text-admin-text-secondary">Customer Service Feedback</p>
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 sm:py-10">{children}</main>
      <footer className="border-t border-admin-border bg-admin-bg-surface py-4 text-center text-xs text-admin-text-muted">
        Thank you for choosing Digital Solution
      </footer>
    </div>
  );
}
