'use client';

import { GRAVITAS_TOKENS } from '@repairshop/shared';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const c = GRAVITAS_TOKENS.color;
  return (
    <html lang="en">
      <body style={{ backgroundColor: c.canvas.base, color: c.text.primary, margin: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', padding: '24px', fontFamily: 'Inter, system-ui, sans-serif' }}>
          <h2 style={{ color: c.status.danger.text, fontSize: '24px', fontWeight: 700, margin: 0 }}>Critical Error</h2>
          <p style={{ color: c.text.secondary, maxWidth: '400px', textAlign: 'center', marginTop: '12px', fontSize: '14px' }}>
            A critical error occurred in the application shell. Try reloading to recover.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{ marginTop: '20px', minHeight: '44px', padding: '10px 20px', backgroundColor: c.accent.primary, color: c.text.inverse, border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '14px' }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
