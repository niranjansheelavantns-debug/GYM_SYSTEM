// ENGINE 4 — BOOKING RULE ENGINE UNIT TESTS
// Tests the 5-rule booking validation logic

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Prisma so tests run without a DB
vi.mock('../../src/config/database', () => ({
  default: {
    gymRule: { findMany: vi.fn() },
    membership: { findFirst: vi.fn() },
    gymSlot: { findUnique: vi.fn() },
    slotBooking: { findFirst: vi.fn() },
  },
}));

import prisma from '../../src/config/database';
import { BookingRuleEngine } from '../../src/rules/BookingRuleEngine';

const mockRules = [
  { ruleKey: 'MAX_OUTSTANDING_DUES', ruleValue: '0', isActive: true },
];

const activeMembership = {
  id: 1, memberId: 1, tier: 'PREMIUM', status: 'ACTIVE',
  startDate: new Date('2024-01-01'), endDate: new Date('2099-12-31'),
  outstandingDues: 0,
};

const availableSlot = {
  id: 1, capacity: 20, bookedCount: 5, status: 'AVAILABLE',
  date: new Date(), startTime: '09:00',
};

describe('BookingRuleEngine — ENGINE 2', () => {
  let engine: BookingRuleEngine;

  beforeEach(() => {
    engine = new BookingRuleEngine();
    vi.clearAllMocks();
    (prisma.gymRule.findMany as any).mockResolvedValue(mockRules);
  });

  it('Rule 1 FAIL — no active membership', async () => {
    (prisma.membership.findFirst as any).mockResolvedValue(null);
    const result = await engine.validate(1, 1);
    expect(result.eligible).toBe(false);
    expect(result.failedRule).toBe('ActiveMembershipRule');
  });

  it('Rule 2 FAIL — expired membership', async () => {
    (prisma.membership.findFirst as any)
      .mockResolvedValueOnce({ ...activeMembership, status: 'ACTIVE' }) // Rule 1 pass
      .mockResolvedValueOnce({ ...activeMembership, endDate: new Date('2020-01-01') }); // Rule 2 fail
    const result = await engine.validate(1, 1);
    expect(result.eligible).toBe(false);
    expect(result.failedRule).toBe('MembershipExpiryRule');
  });

  it('Rule 3 FAIL — outstanding dues', async () => {
    (prisma.membership.findFirst as any)
      .mockResolvedValue({ ...activeMembership, outstandingDues: 500 });
    const result = await engine.validate(1, 1);
    expect(result.eligible).toBe(false);
    expect(result.failedRule).toBe('OutstandingDuesRule');
    expect(result.reason).toContain('500');
  });

  it('Rule 4 FAIL — slot is full', async () => {
    (prisma.membership.findFirst as any).mockResolvedValue(activeMembership);
    (prisma.gymSlot.findUnique as any).mockResolvedValue({ ...availableSlot, bookedCount: 20, capacity: 20 });
    const result = await engine.validate(1, 1);
    expect(result.eligible).toBe(false);
    expect(result.failedRule).toBe('SlotCapacityRule');
  });

  it('Rule 5 FAIL — conflicting booking', async () => {
    (prisma.membership.findFirst as any).mockResolvedValue(activeMembership);
    (prisma.gymSlot.findUnique as any).mockResolvedValue(availableSlot);
    (prisma.slotBooking.findFirst as any)
      .mockResolvedValueOnce(null) // no duplicate
      .mockResolvedValueOnce({ id: 99 }); // time conflict
    const result = await engine.validate(1, 1);
    expect(result.eligible).toBe(false);
    expect(result.failedRule).toBe('ConflictingBookingRule');
  });

  it('ALL 5 RULES PASS — booking eligible', async () => {
    (prisma.membership.findFirst as any).mockResolvedValue(activeMembership);
    (prisma.gymSlot.findUnique as any).mockResolvedValue(availableSlot);
    (prisma.slotBooking.findFirst as any).mockResolvedValue(null);
    const result = await engine.validate(1, 1);
    expect(result.eligible).toBe(true);
    expect(result.failedRule).toBeUndefined();
  });

  it('Rule 4 BOUNDARY — slot at capacity - 1 (should pass)', async () => {
    (prisma.membership.findFirst as any).mockResolvedValue(activeMembership);
    (prisma.gymSlot.findUnique as any).mockResolvedValue({ ...availableSlot, bookedCount: 19, capacity: 20 });
    (prisma.slotBooking.findFirst as any).mockResolvedValue(null);
    const result = await engine.validate(1, 1);
    expect(result.eligible).toBe(true);
  });

  it('Rule 4 BOUNDARY — slot exactly at capacity (should fail)', async () => {
    (prisma.membership.findFirst as any).mockResolvedValue(activeMembership);
    (prisma.gymSlot.findUnique as any).mockResolvedValue({ ...availableSlot, bookedCount: 20, capacity: 20 });
    const result = await engine.validate(1, 1);
    expect(result.eligible).toBe(false);
    expect(result.failedRule).toBe('SlotCapacityRule');
  });
});
