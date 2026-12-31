'use client';
import { useMemo } from 'react';
import { PortalContext } from './useSafexBootstrap';
import type { PublicPortal } from '@/lib/public-portal';
import type { PublicContent } from '@/lib/public-content';

export default function PortalProvider({ portal, content = null, children }: { portal: PublicPortal; content?: PublicContent | null; children: React.ReactNode }) {
  const value = useMemo(() => ({ portal, content }), [portal, content]);
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}
