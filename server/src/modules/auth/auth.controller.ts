import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../../config/database';
import { signToken } from '../../utils/jwt';
import { AuthRequest } from '../../middleware/auth.middleware';

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      res.status(400).json({ success: false, error: 'Email and password are required' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { member: true },
    });

    if (!user || !await bcrypt.compare(password, user.passwordHash)) {
      res.status(401).json({ success: false, error: 'Invalid email or password' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ success: false, error: 'Account is suspended. Contact admin.' });
      return;
    }

    const token = signToken({ userId: user.id, role: user.role, memberId: user.member?.id });

    res.json({
      success: true,
      data: {
        token,
        user: { id: user.id, email: user.email, role: user.role },
        member: user.member,
      },
    });
  } catch (err) {
    console.error('[Auth/login]', err);
    res.status(500).json({ success: false, error: 'Login failed' });
  }
}

export async function register(req: Request, res: Response) {
  try {
    const { email, password, firstName, lastName, phone, dateOfBirth, gender } = req.body;

    if (!email || !password || !firstName || !lastName || !phone || !dateOfBirth || !gender) {
      res.status(400).json({ success: false, error: 'All fields are required' });
      return;
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ success: false, error: 'Email already registered' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, passwordHash, role: 'MEMBER' },
      });
      const member = await tx.member.create({
        data: { userId: user.id, firstName, lastName, phone, dateOfBirth: new Date(dateOfBirth), gender },
      });
      return { user, member };
    });

    const token = signToken({ userId: result.user.id, role: 'MEMBER', memberId: result.member.id });

    res.status(201).json({
      success: true,
      message: 'Registration successful! Welcome to GYMVERSE.',
      data: {
        token,
        user: { id: result.user.id, email: result.user.email, role: result.user.role },
        member: result.member,
      },
    });
  } catch (err) {
    console.error('[Auth/register]', err);
    res.status(500).json({ success: false, error: 'Registration failed' });
  }
}

export async function getMe(req: AuthRequest, res: Response) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      include: {
        member: {
          include: {
            memberships: { where: { status: 'ACTIVE' }, take: 1, orderBy: { endDate: 'desc' } },
            memberAchievements: { include: { achievement: true }, orderBy: { earnedAt: 'desc' }, take: 5 },
          },
        },
      },
    });

    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    res.json({ success: true, data: { id: user.id, email: user.email, role: user.role, member: user.member } });
  } catch (err) {
    console.error('[Auth/me]', err);
    res.status(500).json({ success: false, error: 'Failed to fetch user' });
  }
}
