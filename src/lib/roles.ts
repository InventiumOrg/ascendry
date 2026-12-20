/**
 * Who a person is, and what that lets them see.
 *
 * Five roles, one per person. Nobody is both a station admin and a courier, so
 * there is no precedence to work out when two roles disagree about the same
 * screen. One role, one set of assignments.
 *
 * ## All five are operator-side. A renter has none
 *
 * Every role here belongs to somebody who works for a rental business, and a
 * `Principal` only exists for somebody with a `memberships` row. A renter is the
 * other audience: they hold a Clerk account, no membership, no tenant and no
 * role, and their rentals are `customers` rows inside the shops they rented
 * from. There is deliberately no sixth role for them — a renter is not a weaker
 * kind of staff, and giving them one would put them in a tenant.
 *
 * "No membership" therefore means *renter*, not *broken*. It used to mean
 * "create a business for this person", which made every renter who signed up the
 * owner-admin of a tenant called "My business" (issue #2). Founding a business
 * is now `registerOperator`, from the form at `/start`.
 *
 * ## Where a role lives
 *
 * In Clerk's `publicMetadata` on the user, not in Clerk Organizations.
 * Organizations is a paid feature and it fits this product badly: an operator
 * owns exactly one tenant, so an organization layer would add a concept nobody
 * needs. The database holds the same facts in `memberships`, which is what the
 * queries actually scope by — Clerk is the sign-in, not the source of truth for
 * who can read which row.
 *
 * ## Two scopes, not one
 *
 * These are different questions and both have to be answered:
 *
 * - **Tenant** — which rental business owns this row. Without it, two
 *   businesses share one fleet.
 * - **Assignment** — which station this person works, or which partner they
 *   speak for. Without it, a counter member reads the branch across town.
 *
 * A role alone answers neither. It says which of the two matters.
 */

export const ROLES = [
  'admin',
  'station_admin',
  'station_member',
  'courier',
  'partner',
] as const;

export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** How a role reads on screen. */
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Admin',
  station_admin: 'Station admin',
  station_member: 'Counter staff',
  courier: 'Courier',
  partner: 'Partner',
};

/** One line on what each role is for, for the people screen. */
export const ROLE_NOTE: Record<Role, string> = {
  admin: 'Everything in this business. The only role that adds people.',
  station_admin: 'The stations they are assigned: fleet, rentals, staff and pricing.',
  station_member: 'The counter at their stations. Hands out, takes back, checks a licence.',
  courier: 'Only the deliveries and collections assigned to them.',
  partner: 'Availability at their linked stations, and the rentals they referred.',
};

/** The roles whose work is a station. They need an assignment to see anything. */
const STATION_ROLES: readonly Role[] = ['station_admin', 'station_member', 'courier'];

/**
 * Who a request is being made by — resolved once per request, then passed down.
 *
 * `assignedStationIds` and `assignedPartnerIds` are the rows this person may
 * touch. For an admin they are empty and mean nothing: admin is scoped by
 * tenant alone, so an empty list must never be read as "sees nothing". Every
 * helper below checks the role before it looks at a list, for that reason.
 */
export type Principal = {
  userId: string;
  tenantId: number;
  /** The row in `memberships`. Courier jobs are assigned to it, not to a user id. */
  membershipId: number;
  role: Role;
  assignedStationIds: number[];
  assignedPartnerIds: number[];
  /**
   * Set on the stand-in principal the public booking flow reads through.
   *
   * A storefront needs tenant-wide *read* scope — it shows every station the
   * operator publishes — but it is a member of the public and must never pass a
   * capability check. Every `can*` helper below returns false for it, so the
   * refusal is structural: there is no role string to get wrong, and a mistake
   * cannot confirm a rental, price a plan or open a document.
   */
  storefront?: boolean;
};

/** Only an admin adds, removes or re-roles people. */
export function canManageUsers(p: Principal): boolean {
  if (p.storefront) return false;
  return p.role === 'admin';
}

/** An admin, or the admin of the station in question, can change the fleet. */
export function canWrite(p: Principal): boolean {
  if (p.storefront) return false;
  return p.role === 'admin' || p.role === 'station_admin';
}

/**
 * Who may move a rental along: confirm it, hand the vehicle out, take it back.
 *
 * Counter staff are included and `canWrite` does not cover them, because the
 * counter is the whole job: someone who cannot record a hand-out cannot work a
 * till, and the alternative is a station admin standing behind every member.
 * They still cannot price a plan or add a vehicle.
 */
export function canOperateCounter(p: Principal): boolean {
  if (p.storefront) return false;
  return p.role === 'admin' || p.role === 'station_admin' || p.role === 'station_member';
}

/** Only an admin or a station admin sets rates and fees. */
export function canPrice(p: Principal): boolean {
  return canWrite(p);
}

/** Who may open an encrypted identity document. Deliberately narrow. */
export function canViewDocuments(p: Principal): boolean {
  if (p.storefront) return false;
  return p.role === 'admin' || p.role === 'station_admin' || p.role === 'station_member';
}

/** Whether this person may see a given station at all. */
export function canSeeStation(p: Principal, stationId: number): boolean {
  if (p.role === 'admin') return true;
  if (STATION_ROLES.includes(p.role)) {
    return p.assignedStationIds.includes(stationId);
  }
  if (p.role === 'partner') {
    // A partner's stations are resolved from `partner_stations`, which the
    // principal already carries as assignments; see `principalFor`.
    return p.assignedStationIds.includes(stationId);
  }
  return false;
}

/**
 * The stations a query should be limited to, or `null` for no limit.
 *
 * `null` means "every station in the tenant" and is returned only for an admin.
 * An empty array means "no rows", which is the honest answer for someone with a
 * role but no assignment yet — a courier hired this morning sees nothing until
 * somebody assigns them a station.
 */
export function stationScope(p: Principal): number[] | null {
  if (p.role === 'admin') return null;
  return p.assignedStationIds;
}

/**
 * The partners a query should be limited to, or `null` for no limit.
 *
 * Only a partner role is limited. Everyone else either sees every partner in
 * the tenant (admin, station admin) or has no business on the surface at all,
 * which the route decides rather than this function.
 */
export function partnerScope(p: Principal): number[] | null {
  if (p.role === 'partner') return p.assignedPartnerIds;
  return null;
}

/** Whether a role's work is a station, and therefore needs an assignment. */
export function isStationRole(role: Role): boolean {
  return STATION_ROLES.includes(role);
}

/**
 * Which roles a given person may hand out.
 *
 * An admin can create any role. Nobody else can create anyone — a station admin
 * manages the people already under them, which is not the same as minting new
 * accounts, and widening that without being asked would be a guess.
 */
export function assignableRoles(p: Principal): Role[] {
  return canManageUsers(p) ? [...ROLES] : [];
}
