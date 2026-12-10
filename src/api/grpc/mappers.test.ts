import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { create } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { PageResponseSchema, Role } from '../../gen/common/common_pb';
import { TokenPairSchema, UserSchema, UserStatus } from '../../gen/identity/identity_pb';
import { nextPageToken, roleToDomain, statusToDomain, timestampToIso, toTokens, toUser } from './mappers';

describe('roleToDomain', () => {
  it.each([
    [Role.ADMIN, 'ADMIN'],
    [Role.CANDIDATE, 'CANDIDATE'],
    [Role.SERVICE, 'CANDIDATE'],
    [Role.UNSPECIFIED, 'CANDIDATE'],
  ])('maps %s to %s', (role, expected) => {
    expect(roleToDomain(role)).toBe(expected);
  });
});

describe('statusToDomain', () => {
  it.each([
    [UserStatus.ACTIVE, 'ACTIVE'],
    [UserStatus.DISABLED, 'DISABLED'],
    [UserStatus.DELETED, 'DISABLED'],
    [UserStatus.UNSPECIFIED, 'DISABLED'],
  ])('maps %s to %s', (status, expected) => {
    expect(statusToDomain(status)).toBe(expected);
  });
});

describe('timestampToIso', () => {
  it('formats a timestamp as ISO-8601 UTC', () => {
    expect(timestampToIso(timestampFromDate(new Date('2026-11-30T08:15:00.000Z')))).toBe('2026-11-30T08:15:00.000Z');
  });
  it('returns an empty string when absent', () => {
    expect(timestampToIso(undefined)).toBe('');
  });
});

describe('toUser', () => {
  it('maps every public field', () => {
    const user = toUser(
      create(UserSchema, {
        userId: 'u1',
        email: 'a@example.com',
        displayName: 'Ada',
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
        createdAt: timestampFromDate(new Date('2026-01-02T03:04:05.000Z')),
      }),
    );
    expect(user).toEqual({
      id: 'u1',
      email: 'a@example.com',
      fullName: 'Ada',
      role: 'ADMIN',
      status: 'ACTIVE',
      createdAt: '2026-01-02T03:04:05.000Z',
    });
  });
});

describe('toTokens', () => {
  it('uses the access expiry timestamp in epoch ms', () => {
    const t = create(TokenPairSchema, {
      accessToken: 'a',
      refreshToken: 'r',
      accessExpiresAt: timestampFromDate(new Date(1_700_000_000_000)),
    });
    expect(toTokens(t, 5)).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: 1_700_000_000_000 });
  });
  it('treats a missing expiry as expired now', () => {
    expect(toTokens(create(TokenPairSchema, { accessToken: 'a' }), 42).expiresAt).toBe(42);
  });
});

describe('nextPageToken', () => {
  it('returns the token when more pages exist', () => {
    expect(nextPageToken(create(PageResponseSchema, { nextPageToken: 'p2' }))).toBe('p2');
  });
  it('returns undefined on the last page or when missing', () => {
    expect(nextPageToken(create(PageResponseSchema, { nextPageToken: '' }))).toBeUndefined();
    expect(nextPageToken(undefined)).toBeUndefined();
  });
});
