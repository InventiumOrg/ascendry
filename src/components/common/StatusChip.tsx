import Badge from '@/components/ui/badge/Badge';

/**
 * A status as a word, coloured by what it asks of the reader.
 *
 * The colours mean one thing throughout: teal is settled, amber is in play,
 * red wants attention, grey is out of play. A rental that is `out` and a
 * vehicle that is `rented` are the same fact from two sides and read the same
 * amber, which is the point — somebody scanning two tables should not have to
 * translate.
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

const RENTAL_WORD: Record<string, string> = {
  requested: 'requested',
  confirmed: 'confirmed',
  out: 'on the road',
  returned: 'returned',
  declined: 'declined',
  cancelled: 'cancelled',
  no_show: 'no-show',
};

const VEHICLE_TONE: Record<string, Tone> = {
  available: 'success',
  reserved: 'primary',
  rented: 'warning',
  in_transit: 'info',
  maintenance: 'error',
  retired: 'light',
};

const VEHICLE_WORD: Record<string, string> = {
  available: 'available',
  reserved: 'reserved',
  rented: 'out',
  in_transit: 'in transit',
  maintenance: 'off the road',
  retired: 'retired',
};

const JOB_TONE: Record<string, Tone> = {
  unassigned: 'error',
  assigned: 'primary',
  en_route: 'warning',
  done: 'success',
  failed: 'light',
};

const JOB_WORD: Record<string, string> = {
  unassigned: 'nobody assigned',
  assigned: 'assigned',
  en_route: 'on the way',
  done: 'done',
  failed: 'failed',
};

const DOCUMENT_TONE: Record<string, Tone> = {
  pending: 'warning',
  verified: 'success',
  rejected: 'error',
  purged: 'light',
};

export function RentalStatusChip({ status }: { status: string }) {
  return (
    <Badge size="sm" color={RENTAL_TONE[status] ?? 'light'}>
      {RENTAL_WORD[status] ?? status}
    </Badge>
  );
}

export function VehicleStatusChip({ status }: { status: string }) {
  return (
    <Badge size="sm" color={VEHICLE_TONE[status] ?? 'light'}>
      {VEHICLE_WORD[status] ?? status}
    </Badge>
  );
}

export function JobStatusChip({ status }: { status: string }) {
  return (
    <Badge size="sm" color={JOB_TONE[status] ?? 'light'}>
      {JOB_WORD[status] ?? status}
    </Badge>
  );
}

export function DocumentStatusChip({ status }: { status: string }) {
  return (
    <Badge size="sm" color={DOCUMENT_TONE[status] ?? 'light'}>
      {status}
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
  return (
    <Badge size="sm" variant="light" color={flow === 'online' ? 'primary' : 'dark'}>
      {flow === 'online' ? 'verified online' : 'paper at the counter'}
    </Badge>
  );
}
