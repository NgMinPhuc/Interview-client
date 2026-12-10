import { timestampDate, type Timestamp } from '@bufbuild/protobuf/wkt';
import { Role as PbRole } from '../../gen/common/common_pb';
import type { PageRequest, PageResponse } from '../../gen/common/common_pb';
import { UserStatus as PbUserStatus } from '../../gen/identity/identity_pb';
import type { TokenPair, User as PbUser } from '../../gen/identity/identity_pb';
import type { AuthTokens, Role, User, UserStatus } from '../types';

export const ROLE_TO_PROTO: Record<Role, PbRole> = {
  CANDIDATE: PbRole.CANDIDATE,
  ADMIN: PbRole.ADMIN,
};

/** Unknown, unspecified and service roles collapse to the least-privileged UI role. */
export function roleToDomain(role: PbRole): Role {
  return role === PbRole.ADMIN ? 'ADMIN' : 'CANDIDATE';
}

/** The UI has no DELETED state: a deleted account is treated as disabled. */
export function statusToDomain(status: PbUserStatus): UserStatus {
  return status === PbUserStatus.ACTIVE ? 'ACTIVE' : 'DISABLED';
}

/** ISO-8601 UTC string; empty when the server omitted the timestamp. */
export function timestampToIso(ts: Timestamp | undefined): string {
  return ts ? timestampDate(ts).toISOString() : '';
}

export function timestampToMs(ts: Timestamp | undefined): number | undefined {
  return ts ? timestampDate(ts).getTime() : undefined;
}

export function toUser(u: PbUser): User {
  return {
    id: u.userId,
    email: u.email,
    fullName: u.displayName,
    role: roleToDomain(u.role),
    status: statusToDomain(u.status),
    createdAt: timestampToIso(u.createdAt),
  };
}

/** A missing expiry is treated as already expired so the client refreshes at once. */
export function toTokens(t: TokenPair | undefined, now: number): AuthTokens {
  return {
    accessToken: t?.accessToken ?? '',
    refreshToken: t?.refreshToken ?? '',
    expiresAt: timestampToMs(t?.accessExpiresAt) ?? now,
  };
}

export function pageRequest(pageSize: number, pageToken: string): Pick<PageRequest, 'pageSize' | 'pageToken'> {
  return { pageSize, pageToken };
}

/** `undefined` means the last page. */
export function nextPageToken(page: PageResponse | undefined): string | undefined {
  return page?.nextPageToken || undefined;
}
