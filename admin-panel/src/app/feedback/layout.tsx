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
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-sm shadow-sm">
              DS
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 leading-tight">Digital Solution</p>
              <p className="text-xs text-slate-500">Customer Service Feedback</p>
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 sm:py-10">{children}</main>
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        Thank you for choosing Digital Solution
      </footer>
    </div>
  );
}
