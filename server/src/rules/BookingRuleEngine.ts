// ENGINE 2 — BOOKING RULE ENGINE
// Each rule is a separate class. Rules read their config from gym_rules table.

import prisma from '../../config/database';

export interface RuleContext {
  memberId: number;
  slotId: number;
  rules: Record<string, string>;
}

export interface RuleResult {
  passed: boolean;
  ruleName: string;
  reason?: string;
}

// ─── Base Rule ────────────────────────────────────────────────
abstract class BookingRule {
  abstract readonly name: string;
  abstract evaluate(ctx: RuleContext): Promise<RuleResult>;
}

// ─── Rule 1: Active Membership ────────────────────────────────
class ActiveMembershipRule extends BookingRule {
  readonly name = 'ActiveMembershipRule';

  async evaluate(ctx: RuleContext): Promise<RuleResult> {
    const membership = await prisma.membership.findFirst({
      where: { memberId: ctx.memberId, status: 'ACTIVE' },
    });
    if (!membership) {
      return { passed: false, ruleName: this.name, reason: 'You do not have an active membership. Please subscribe to a plan to book slots.' };
    }
    return { passed: true, ruleName: this.name };
  }
}

// ─── Rule 2: Membership Not Expired ──────────────────────────
class MembershipExpiryRule extends BookingRule {
  readonly name = 'MembershipExpiryRule';

  async evaluate(ctx: RuleContext): Promise<RuleResult> {
    const membership = await prisma.membership.findFirst({
      where: { memberId: ctx.memberId, status: 'ACTIVE' },
      orderBy: { endDate: 'desc' },
    });
    if (!membership) return { passed: true, ruleName: this.name }; // Rule 1 handles no membership

    const now = new Date();
    if (membership.endDate < now) {
      return {
        passed: false, ruleName: this.name,
        reason: `Your membership expired on ${membership.endDate.toLocaleDateString('en-IN')}. Please renew to continue booking.`,
      };
    }
    return { passed: true, ruleName: this.name };
  }
}

// ─── Rule 3: No Outstanding Dues ─────────────────────────────
class OutstandingDuesRule extends BookingRule {
  readonly name = 'OutstandingDuesRule';

  async evaluate(ctx: RuleContext): Promise<RuleResult> {
    const maxDues = parseFloat(ctx.rules['MAX_OUTSTANDING_DUES'] ?? '0');
    const membership = await prisma.membership.findFirst({
      where: { memberId: ctx.memberId, status: 'ACTIVE' },
    });
    if (!membership) return { passed: true, ruleName: this.name };

    const dues = parseFloat(membership.outstandingDues.toString());
    if (dues > maxDues) {
      return {
        passed: false, ruleName: this.name,
        reason: `You have outstanding dues of ₹${dues.toFixed(2)}. Please clear all dues before booking a slot.`,
      };
    }
    return { passed: true, ruleName: this.name };
  }
}

// ─── Rule 4: Slot Has Capacity ────────────────────────────────
class SlotCapacityRule extends BookingRule {
  readonly name = 'SlotCapacityRule';

  async evaluate(ctx: RuleContext): Promise<RuleResult> {
    const slot = await prisma.gymSlot.findUnique({ where: { id: ctx.slotId } });
    if (!slot) {
      return { passed: false, ruleName: this.name, reason: 'The selected slot does not exist.' };
    }
    if (slot.status === 'CANCELLED') {
      return { passed: false, ruleName: this.name, reason: 'This slot has been cancelled.' };
    }
    if (slot.bookedCount >= slot.capacity) {
      return {
        passed: false, ruleName: this.name,
        reason: `This slot is fully booked (${slot.bookedCount}/${slot.capacity} spots taken). Please choose another slot.`,
      };
    }
    return { passed: true, ruleName: this.name };
  }
}

// ─── Rule 5: No Conflicting Booking ──────────────────────────
class ConflictingBookingRule extends BookingRule {
  readonly name = 'ConflictingBookingRule';

  async evaluate(ctx: RuleContext): Promise<RuleResult> {
    // Check exact same slot
    const duplicate = await prisma.slotBooking.findFirst({
      where: { memberId: ctx.memberId, slotId: ctx.slotId, status: { in: ['CONFIRMED', 'PENDING'] } },
    });
    if (duplicate) {
      return { passed: false, ruleName: this.name, reason: 'You have already booked this slot.' };
    }

    // Check time conflict (same date + overlapping time range)
    const targetSlot = await prisma.gymSlot.findUnique({ where: { id: ctx.slotId } });
    if (!targetSlot) return { passed: true, ruleName: this.name };

    const conflict = await prisma.slotBooking.findFirst({
      where: {
        memberId: ctx.memberId,
        status: { in: ['CONFIRMED', 'PENDING'] },
        slot: {
          date: targetSlot.date,
          startTime: targetSlot.startTime,
        },
      },
    });
    if (conflict) {
      return {
        passed: false, ruleName: this.name,
        reason: `You already have a booking at ${targetSlot.startTime} on ${targetSlot.date.toLocaleDateString('en-IN')}. Cancel it first to book this slot.`,
      };
    }
    return { passed: true, ruleName: this.name };
  }
}

// ─── Rule Engine Orchestrator ─────────────────────────────────
export class BookingRuleEngine {
  private rules: BookingRule[] = [
    new ActiveMembershipRule(),
    new MembershipExpiryRule(),
    new OutstandingDuesRule(),
    new SlotCapacityRule(),
    new ConflictingBookingRule(),
  ];

  async validate(memberId: number, slotId: number): Promise<{ eligible: boolean; failedRule?: string; reason?: string }> {
    // Load all active rules from DB
    const dbRules = await prisma.gymRule.findMany({ where: { isActive: true } });
    const rulesMap = Object.fromEntries(dbRules.map((r) => [r.ruleKey, r.ruleValue]));

    const ctx: RuleContext = { memberId, slotId, rules: rulesMap };

    for (const rule of this.rules) {
      const result = await rule.evaluate(ctx);
      if (!result.passed) {
        return { eligible: false, failedRule: result.ruleName, reason: result.reason };
      }
    }
    return { eligible: true };
  }
}
