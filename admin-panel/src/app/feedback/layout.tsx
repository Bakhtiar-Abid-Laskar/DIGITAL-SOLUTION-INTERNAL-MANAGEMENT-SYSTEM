import type { Metadata, Viewport } from 'next';
import Image from 'next/image';
import { SHOP_CONFIG } from '@repairshop/shared/shopConfig';
import { getSiteUrl } from '@/lib/siteUrl';
import { resolveMainSiteUrl } from '@/lib/feedbackConfig';

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'Rate your experience | Digital Solution',
  description: 'Share quick feedback on your Digital Solution repair & service experience.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
  openGraph: {
    title: 'Rate your experience | Digital Solution',
    description: 'Share quick feedback on your Digital Solution repair & service experience.',
    type: 'website',
    siteName: SHOP_CONFIG.name,
    images: [
      {
        url: '/feedback-og.png',
        width: 1200,
        height: 630,
        alt: 'Rate your experience | Digital Solution',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Rate your experience | Digital Solution',
    description: 'Share quick feedback on your Digital Solution repair & service experience.',
    images: ['/feedback-og.png'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
  const mainSiteUrl = resolveMainSiteUrl();

  return (
    <div className="min-h-screen overflow-x-hidden bg-gradient-to-b from-admin-bg-base via-admin-bg-base to-admin-accent-dim text-admin-text-primary flex flex-col">
      {/* Mobile-first Brand Header with Digital Solution Logo */}
      <header className="border-b border-admin-border-subtle bg-admin-bg-surface pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-[600px] items-center justify-center px-4 py-3.5 sm:py-4">
          <a
            href={mainSiteUrl}
            aria-label={`${SHOP_CONFIG.name} website`}
            className="inline-flex min-h-[44px] items-center gap-3.5 rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent transition-opacity hover:opacity-90 motion-reduce:transition-none"
          >
            <Image
              src="/logo.png"
              alt={SHOP_CONFIG.name}
              width={512}
              height={512}
              priority
              className="h-12 w-12 sm:h-16 sm:w-16 object-contain shrink-0"
            />
            <span className="h-8 w-px bg-admin-border-subtle shrink-0" aria-hidden="true" />
            <div className="text-left">
              <p className="text-base sm:text-lg font-bold text-admin-text-primary leading-tight tracking-tight">
                {SHOP_CONFIG.name}
              </p>
              <p className="text-xs font-medium text-admin-text-secondary mt-0.5">
                Customer Service Feedback
              </p>
            </div>
          </a>
        </div>
      </header>

      {/* Main Content Card Slot */}
      <main className="mx-auto w-full max-w-[600px] flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {children}
      </main>

      {/* Tidy Branded Footer using SHOP_CONFIG */}
      <footer className="border-t border-admin-border-subtle bg-admin-bg-surface/95 py-5 px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-center text-xs text-admin-text-secondary">
        <div className="mx-auto max-w-[600px] space-y-1.5">
          <p className="font-semibold text-admin-text-primary">
            {SHOP_CONFIG.name} ·{' '}
            <a
              href={mainSiteUrl}
              className="text-admin-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent rounded"
            >
              digitalsolution.cc
            </a>
          </p>
          <p className="text-admin-text-muted leading-relaxed">{SHOP_CONFIG.address}</p>
          <p className="text-admin-text-muted">
            Support: {SHOP_CONFIG.phone} · {SHOP_CONFIG.email} · {SHOP_CONFIG.workingHours}
          </p>
        </div>
      </footer>
    </div>
  );
}
