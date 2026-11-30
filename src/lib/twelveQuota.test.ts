import { afterEach, describe, expect, it } from 'vitest';
import { quotaSnapshot, readQuota, recordTwelveRequest } from './twelveQuota';
afterEach(() => localStorage.clear());
describe('Twelve Data device estimate', () => {
  it('uses an 800 credit free-plan estimate and warns at 80 remaining', () => {
    expect(quotaSnapshot(719).warning).toBe(false);
    expect(quotaSnapshot(720)).toMatchObject({ limit: 800, remaining: 80, warning: true });
  });
  it('resets the device estimate at midnight UTC', () => {
    recordTwelveRequest(new Date('2026-11-29T23:59:59Z'));
    expect(readQuota(new Date('2026-11-29T23:59:59Z')).used).toBe(1);
    expect(readQuota(new Date('2026-11-30T00:00:00Z')).used).toBe(0);
    expect(quotaSnapshot(1, new Date('2026-11-29T12:00:00Z')).resetAt).toBe(Date.parse('2026-11-30T00:00:00Z'));
  });
});