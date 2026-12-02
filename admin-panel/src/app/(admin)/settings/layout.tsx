import React from 'react';
import { SettingsNav } from '@/components/settings/SettingsNav';

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 min-w-0">
      <SettingsNav />
      <div className="w-full min-w-0">{children}</div>
    </div>
  );
}
