import { useTranslations } from 'next-intl';

import Badge from '@/components/ui/badge/Badge';

/**
 * A status as a word, coloured by what it asks of the reader.
 *
 * The colours mean one thing throughout: teal is settled, amber is in play,
 * red wants attention, grey is out of play. A rental that is `out` and a
 * vehicle that is `rented` are the same fact from two sides and read the same
 * amber, which is the point — somebody scanning two tables should not have to
 * translate.
 *
 * The words come from `admin.status.*`. The tone tables stay here, keyed by the
 * database value: a colour is not language, and keeping the two apart means a
 * new locale cannot accidentally change what red means.
 */

type Tone = 'primary' | 'success' | 'error' | 'warning' | 'info' | 'light' | 'dark';

const RENTAL_TONE: Record<string, Tone> = {
  requested: 'info',
  confirmed: 'primary',
  out: 'warning',
  returned: 'success',
  declined: 'light',
  cancelled: 'light',
  no_show: 'error',
};

const VEHICLE_TONE: Record<string, Tone> = {
  available: 'success',
  reserved: 'primary',
  rented: 'warning',
  in_transit: 'info',
  maintenance: 'error',
  retired: 'light',
};

const JOB_TONE: Record<string, Tone> = {
  unassigned: 'error',
  assigned: 'primary',
  en_route: 'warning',
  done: 'success',
  failed: 'light',
};

const DOCUMENT_TONE: Record<string, Tone> = {
  pending: 'warning',
  verified: 'success',
  rejected: 'error',
  purged: 'light',
};

/**
 * The status word, or the raw value when the status is one we do not know.
 *
 * A missing key must not throw here: these chips are handed whatever the
 * database holds, and a screen that blanks because a new status string was
 * added server-side is worse than one that prints the string itself.
 */
function word(
  t: ReturnType<typeof useTranslations>,
  tones: Record<string, Tone>,
  status: string,
): string {
  return status in tones ? t(status) : status;
}

export function RentalStatusChip({ status }: { status: string }) {
  const t = useTranslations('admin.status.rental');
  return (
    <Badge size="sm" color={RENTAL_TONE[status] ?? 'light'}>
      {word(t, RENTAL_TONE, status)}
    </Badge>
  );
}

export function VehicleStatusChip({ status }: { status: string }) {
  const t = useTranslations('admin.status.vehicle');
  return (
    <Badge size="sm" color={VEHICLE_TONE[status] ?? 'light'}>
      {word(t, VEHICLE_TONE, status)}
    </Badge>
  );
}

export function JobStatusChip({ status }: { status: string }) {
  const t = useTranslations('admin.status.job');
  return (
    <Badge size="sm" color={JOB_TONE[status] ?? 'light'}>
      {word(t, JOB_TONE, status)}
    </Badge>
  );
}

export function DocumentStatusChip({ status }: { status: string }) {
  const t = useTranslations('admin.status.document');
  return (
    <Badge size="sm" color={DOCUMENT_TONE[status] ?? 'light'}>
      {word(t, DOCUMENT_TONE, status)}
    </Badge>
  );
}

/**
 * The flow a rental used, which decides what must be true before it leaves.
 *
 * It says "verified online", not "pre-paid online". The difference is the whole
 * point: what this flow actually settles is the *documents* — ID and licence
 * checked from uploads, so no physical paper is held as collateral. No card is
 * charged anywhere in this product; renter payment sits behind a flag with no
 * processor wired. A chip reading "pre-paid" beside a money panel that says
 * nothing has been settled tells counter staff and the renter two different
 * stories, and the renter's version is the one that ends in an argument.
 */
export function FlowChip({ flow }: { flow: string }) {
  const t = useTranslations('admin.status.flow');
  return (
    <Badge size="sm" variant="light" color={flow === 'online' ? 'primary' : 'dark'}>
      {flow === 'online' ? t('online') : t('counter')}
    </Badge>
  );
}
