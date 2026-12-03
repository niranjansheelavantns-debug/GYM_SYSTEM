import { Response } from 'express';
import * as crypto from 'crypto';
import prisma from '../../config/database';
import { AuthRequest } from '../../middleware/auth.middleware';
import { BookingRuleEngine } from '../../rules/BookingRuleEngine';

const engine = new BookingRuleEngine();
const DEFAULT_SLOT_PRICE = 200; // In Rs.

// GET active coupons
export async function getCoupons(_req: AuthRequest, res: Response) {
  try {
    const now = new Date();
    const coupons = await prisma.coupon.findMany({
      where: {
        active: true,
        validTo: { gte: now },
      },
      select: {
        id: true,
        code: true,
        discountType: true,
        value: true,
        usageLimit: true,
        usedCount: true,
      },
    });
    res.json({ success: true, data: coupons });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch coupons' });
  }
}

// GET active trainers
export async function getTrainers(_req: AuthRequest, res: Response) {
  try {
    const trainers = await prisma.trainer.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        specialty: true,
        bio: true,
        rating: true,
        experience: true,
        pricePerSlot: true,
        photo: true,
      },
    });
    res.json({ success: true, data: trainers });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch trainers' });
  }
}

// Server-authoritative coupon validation
export async function validateCoupon(req: AuthRequest, res: Response) {
  try {
    const { code, slotId, trainerId } = req.body;
    if (!code) {
      res.status(400).json({ success: false, error: 'Coupon code is required' });
      return;
    }

    const codeClean = String(code).trim().toUpperCase();
    const now = new Date();
    const coupon = await prisma.coupon.findFirst({
      where: {
        code: codeClean,
        active: true,
        validFrom: { lte: now },
        validTo: { gte: now },
      },
    });

    if (!coupon || coupon.usedCount >= coupon.usageLimit) {
      res.status(400).json({ success: false, error: 'Invalid, expired, or exhausted coupon code' });
      return;
    }

    const slotPrice = DEFAULT_SLOT_PRICE;
    let trainerFee = 0;
    if (trainerId) {
      const trainer = await prisma.trainer.findUnique({ where: { id: parseInt(trainerId) } });
      if (trainer) trainerFee = Number(trainer.pricePerSlot);
    }
    const subtotal = slotPrice + trainerFee;
    let discount = 0;
    if (coupon.discountType === 'PERCENT') {
      discount = Math.round((subtotal * Number(coupon.value)) / 100);
    } else {
      discount = Math.min(subtotal, Number(coupon.value));
    }
    const finalAmount = Math.max(0, subtotal - discount);

    res.json({
      success: true,
      data: {
        code: coupon.code,
        discountType: coupon.discountType,
        value: Number(coupon.value),
        subtotal,
        discount,
        finalAmount,
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to validate coupon' });
  }
}

// CHECKOUT: Atomic Slot Booking + Payment creation
export async function checkout(req: AuthRequest, res: Response) {
  try {
    const { slotId, trainerId, couponCode, paymentMethod = 'UPI' } = req.body;
    const memberId = req.memberId!;

    if (!slotId || !memberId) {
      res.status(400).json({ success: false, error: 'slotId is required' });
      return;
    }

    // Run the 5-rule engine
    const validation = await engine.validate(memberId, parseInt(slotId));
    if (!validation.eligible) {
      res.status(422).json({
        success: false,
        error: 'Booking not allowed',
        failedRule: validation.failedRule,
        reason: validation.reason,
      });
      return;
    }

    // Check slot
    const slot = await prisma.gymSlot.findUnique({
      where: { id: parseInt(slotId) },
      include: { section: true, trainer: true },
    });
    if (!slot) {
      res.status(404).json({ success: false, error: 'Slot not found' });
      return;
    }
    if (slot.bookedCount >= slot.capacity) {
      res.status(400).json({ success: false, error: 'Slot is already full' });
      return;
    }

    // Server-side price calculation
    const slotPrice = DEFAULT_SLOT_PRICE;
    let trainerFee = 0;
    let trainerObj: any = null;

    if (trainerId) {
      trainerObj = await prisma.trainer.findUnique({ where: { id: parseInt(trainerId) } });
      if (trainerObj) {
        trainerFee = Number(trainerObj.pricePerSlot);
      }
    }

    const subtotal = slotPrice + trainerFee;
    let discount = 0;
    let couponObj: any = null;

    if (couponCode) {
      const codeClean = String(couponCode).trim().toUpperCase();
      const now = new Date();
      couponObj = await prisma.coupon.findFirst({
        where: {
          code: codeClean,
          active: true,
          validFrom: { lte: now },
          validTo: { gte: now },
        },
      });

      if (!couponObj || couponObj.usedCount >= couponObj.usageLimit) {
        res.status(400).json({ success: false, error: 'Invalid, expired, or exhausted coupon code' });
        return;
      }

      if (couponObj.discountType === 'PERCENT') {
        discount = Math.round((subtotal * Number(couponObj.value)) / 100);
      } else {
        discount = Math.min(subtotal, Number(couponObj.value));
      }
    }

    const finalAmount = Math.max(0, subtotal - discount);
    const transactionId = `TXN-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const qrToken = `GYMVERSE-BK-${slotId}-${transactionId}`;

    const methodEnum = ['UPI', 'CARD', 'NET_BANKING', 'CASH', 'WALLET'].includes(paymentMethod)
      ? paymentMethod
      : 'UPI';

    // Atomic transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create booking
      const booking = await tx.slotBooking.create({
        data: {
          memberId,
          slotId: parseInt(slotId),
          trainerId: trainerObj ? trainerObj.id : null,
          status: 'CONFIRMED',
          qrToken,
        },
        include: {
          slot: { include: { section: true, trainer: true } },
          trainer: true,
          member: true,
        },
      });

      // 2. Create payment
      const payment = await tx.payment.create({
        data: {
          memberId,
          bookingId: booking.id,
          amount: subtotal,
          discount,
          couponCode: couponObj ? couponObj.code : null,
          couponId: couponObj ? couponObj.id : null,
          finalAmount,
          method: methodEnum,
          status: 'PAID',
          transactionId,
          notes: `Slot booking payment - Section: ${slot.section.name}`,
        },
      });

      // 3. Increment slot booked count
      await tx.gymSlot.update({
        where: { id: parseInt(slotId) },
        data: { bookedCount: { increment: 1 } },
      });

      // 4. Mark full if reached
      const updatedSlot = await tx.gymSlot.findUnique({ where: { id: parseInt(slotId) } });
      if (updatedSlot && updatedSlot.bookedCount >= updatedSlot.capacity) {
        await tx.gymSlot.update({ where: { id: parseInt(slotId) }, data: { status: 'FULL' } });
      }

      // 5. Update coupon usage
      if (couponObj) {
        await tx.coupon.update({
          where: { id: couponObj.id },
          data: { usedCount: { increment: 1 } },
        });
      }

      return { booking, payment };
    });

    res.status(201).json({
      success: true,
      message: 'Payment successful and slot booked!',
      data: {
        booking: result.booking,
        payment: result.payment,
        qrToken,
      },
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Unique constraint')) {
      res.status(409).json({ success: false, error: 'You have already booked this slot.' });
      return;
    }
    console.error('[Booking/checkout]', err);
    res.status(500).json({ success: false, error: 'Payment processing failed. Slot remains available.' });
  }
}

// ENGINE 2 — Booking with 5-rule validation (legacy / fallback)
export async function createBooking(req: AuthRequest, res: Response) {
  try {
    const { slotId } = req.body;
    const memberId = req.memberId!;

    if (!slotId || !memberId) {
      res.status(400).json({ success: false, error: 'slotId is required' }); return;
    }

    // Run the 5-rule engine
    const validation = await engine.validate(memberId, parseInt(slotId));
    if (!validation.eligible) {
      res.status(422).json({
        success: false,
        error: 'Booking not allowed',
        failedRule: validation.failedRule,
        reason: validation.reason,
      });
      return;
    }

    // All rules passed — create booking in a transaction
    const booking = await prisma.$transaction(async (tx) => {
      const qrToken = crypto.randomBytes(32).toString('hex');
      const b = await tx.slotBooking.create({
        data: { memberId, slotId: parseInt(slotId), status: 'CONFIRMED', qrToken },
        include: { slot: { include: { section: true, trainer: true } }, member: true },
      });
      // Increment bookedCount
      await tx.gymSlot.update({
        where: { id: parseInt(slotId) },
        data: { bookedCount: { increment: 1 } },
      });
      // Mark slot FULL if capacity reached
      const updated = await tx.gymSlot.findUnique({ where: { id: parseInt(slotId) } });
      if (updated && updated.bookedCount >= updated.capacity) {
        await tx.gymSlot.update({ where: { id: parseInt(slotId) }, data: { status: 'FULL' } });
      }
      return b;
    });

    res.status(201).json({ success: true, data: booking, message: 'Slot booked successfully! Check your QR code.' });
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('Unique constraint')) {
      res.status(409).json({ success: false, error: 'You have already booked this slot.' }); return;
    }
    console.error('[Booking/create]', err);
    res.status(500).json({ success: false, error: 'Booking failed. Please try again.' });
  }
}

export async function getBookings(req: AuthRequest, res: Response) {
  try {
    const memberId = req.userRole === 'ADMIN' ? undefined : req.memberId;
    const bookings = await prisma.slotBooking.findMany({
      where: memberId ? { memberId } : undefined,
      include: {
        slot: { include: { section: { select: { name: true, type: true, color: true } }, trainer: { select: { name: true } } } },
        member: { select: { firstName: true, lastName: true } },
      },
      orderBy: { bookedAt: 'desc' },
    });
    res.json({ success: true, data: bookings });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch bookings' });
  }
}

export async function cancelBooking(req: AuthRequest, res: Response) {
  try {
    const id = parseInt(String(req.params.id));
    const booking = await prisma.slotBooking.findUnique({
      where: { id },
      include: { slot: true, payments: true },
    });
    if (!booking) {
      res.status(404).json({ success: false, error: 'Booking not found' });
      return;
    }
    if (booking.memberId !== req.memberId && req.userRole !== 'ADMIN') {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }
    if (booking.status === 'CANCELLED') {
      res.status(400).json({ success: false, error: 'Booking already cancelled' });
      return;
    }

    // Only allow cancelling future bookings
    if (booking.slot?.date) {
      const slotDate = new Date(booking.slot.date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (slotDate < today) {
        res.status(400).json({
          success: false,
          error: 'Cannot cancel past bookings. Only future bookings can be cancelled.',
        });
        return;
      }
    }

    const { reason, notes: userNotes } = req.body || {};
    const cancelReasonStr = reason || 'Change of plans';
    const notesToSave = userNotes ? `${cancelReasonStr}: ${userNotes}` : cancelReasonStr;

    let refundedAmount = 200;

    await prisma.$transaction(async (tx) => {
      // 1. Mark booking as CANCELLED with cancellation reason
      await tx.slotBooking.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          notes: notesToSave,
        },
      });

      // 2. Free the slot and ensure it is marked AVAILABLE
      await tx.gymSlot.update({
        where: { id: booking.slotId },
        data: {
          bookedCount: { decrement: 1 },
          status: 'AVAILABLE',
        },
      });

      // 3. Mark related payment as REFUNDED (simulated refund)
      const payment = await tx.payment.findFirst({
        where: {
          bookingId: id,
          status: 'PAID',
        },
        orderBy: { createdAt: 'desc' },
      });

      if (payment) {
        refundedAmount = Number(payment.finalAmount);
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: 'REFUNDED',
            notes: payment.notes
              ? `${payment.notes} | Refunded: ${cancelReasonStr}`
              : `Refunded: ${cancelReasonStr}`,
          },
        });
      }
    });

    res.json({
      success: true,
      message: 'Booking cancelled successfully',
      refundedAmount,
      cancelReason: cancelReasonStr,
    });
  } catch (err) {
    console.error('[Booking/cancel]', err);
    res.status(500).json({ success: false, error: 'Failed to cancel booking' });
  }
}

export async function checkEligibility(req: AuthRequest, res: Response) {
  try {
    const { slotId } = req.body;
    const memberId = req.memberId!;
    const result = await engine.validate(memberId, parseInt(slotId));
    res.json({ success: true, data: result });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to check eligibility' });
  }
}

export async function checkin(req: AuthRequest, res: Response) {
  try {
    const { qrToken } = req.body;
    const booking = await prisma.slotBooking.findFirst({
      where: { qrToken, status: 'CONFIRMED' },
      include: { member: true, slot: { include: { section: true } } },
    });
    if (!booking) { res.status(404).json({ success: false, error: 'Invalid or already used QR code' }); return; }

    await prisma.slotBooking.update({
      where: { id: booking.id },
      data: { checkedInAt: new Date(), status: 'COMPLETED' },
    });

    // Update occupancy
    await prisma.gymSection.update({
      where: { id: booking.slot.sectionId },
      data: { currentOccupancy: { increment: 1 } },
    });

    res.json({ success: true, message: `Welcome, ${booking.member.firstName}! Enjoy your workout.`, data: booking });
  } catch {
    res.status(500).json({ success: false, error: 'Check-in failed' });
  }
}
