import type { ReactNode } from 'react';

import RenterShell from './RenterShell';

/**
 * Everything a signed-in renter sees, outside the operator console.
 *
 * A separate route group because the two audiences need different chrome and
 * different data: `(admin)` resolves a `Principal` for every screen under it,
 * and a renter has none to resolve. Sharing one group was the arrangement that
 * forced a tenant to be invented for anybody who signed in (issue #2).
 *
 * Nothing here can be prerendered: every page under it is one person's own
 * record.
 */
export const dynamic = 'force-dynamic';

export default function RenterLayout({ children }: { children: ReactNode }) {
  return <RenterShell>{children}</RenterShell>;
}
