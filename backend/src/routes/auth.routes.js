import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Business } from '../models/Business.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { SubscriptionPlan } from '../models/SubscriptionPlan.js';
import { Subscription } from '../models/Subscription.js';
import { SubscriptionPayment } from '../models/SubscriptionPayment.js';
import { requireAuth, signTokens } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import { createPlatformNotification } from '../utils/notifications.js';
import { sendOtpMessage } from '../utils/messaging.js';
import { getPlanFeaturesForSlug, getSubscriptionFeatures } from '../utils/planLimits.js';
import { OtpUsageLog } from '../models/OtpUsageLog.js';
import { indianPhoneOptional, indianPhoneRequired } from '../utils/validators.js';

const OTP_COOLDOWN_SEC = 30;
const OTP_HOURLY_LIMIT = 6;
const OTP_MAX_ATTEMPTS = 5;

function timingSafeHexEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

async function verifyRazorpayPayment({
  orderId,
  paymentId,
  signature,
  expectedAmountPaise,
  rzpKey,
  rzpSecret,
}) {
  if (!orderId || !paymentId || !signature) {
    throw new AppError('Razorpay payment verification required', 400, 'PAYMENT_VERIFICATION_REQUIRED');
  }
  const expectedSig = crypto
    .createHmac('sha256', rzpSecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  if (!timingSafeHexEqual(expectedSig, signature)) {
    throw new AppError('Invalid Razorpay payment signature', 400, 'INVALID_PAYMENT_SIGNATURE');
  }
  const existingPay = await SubscriptionPayment.findOne({
    razorpayPaymentId: paymentId,
    transactionType: 'payment',
  });
  if (existingPay) {
    throw new AppError('This payment has already been redeemed', 409, 'PAYMENT_ALREADY_USED');
  }
  if (rzpKey && process.env.NODE_ENV !== 'test') {
    const auth = Buffer.from(`${rzpKey}:${rzpSecret}`).toString('base64');
    let payRes;
    try {
      payRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: { Authorization: `Basic ${auth}` },
      });
    } catch {
      throw new AppError('Could not verify payment with Razorpay', 502, 'PAYMENT_FETCH_FAILED');
    }
    if (!payRes.ok) {
      throw new AppError('Could not verify payment with Razorpay', 400, 'PAYMENT_VERIFICATION_FAILED');
    }
    const payData = await payRes.json();
    const status = String(payData?.status || '').toLowerCase();
    if (
      String(payData?.order_id || '') !== String(orderId) ||
      Number(payData?.amount) !== Number(expectedAmountPaise) ||
      String(payData?.currency || '').toUpperCase() !== 'INR' ||
      !['captured', 'authorized'].includes(status)
    ) {
      throw new AppError('Razorpay payment details do not match this order', 400, 'PAYMENT_MISMATCH');
    }
  }
}

async function enforceOtpRateLimit(phone) {
  const cleanDigits = String(phone || '').replace(/\D/g, '');
  const clean10 = cleanDigits.length === 12 && cleanDigits.startsWith('91') ? cleanDigits.slice(2) : cleanDigits;
  if (!clean10) return;

  const last = await OtpUsageLog.findOne({ phone: clean10 }).sort({ createdAt: -1 }).lean();
  if (last) {
    const elapsedSec = Math.floor((Date.now() - new Date(last.createdAt).getTime()) / 1000);
    if (elapsedSec < OTP_COOLDOWN_SEC) {
      const waitSec = Math.max(1, OTP_COOLDOWN_SEC - elapsedSec);
      const err = new AppError(`Please wait ${waitSec}s before requesting another OTP`, 429, 'OTP_COOLDOWN');
      err.retryAfterSeconds = waitSec;
      throw err;
    }
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentCount = await OtpUsageLog.countDocuments({
    phone: clean10,
    createdAt: { $gte: oneHourAgo },
  });
  if (recentCount >= OTP_HOURLY_LIMIT) {
    throw new AppError('Too many OTP requests. Please try again after 1 hour.', 429, 'OTP_RATE_LIMIT');
  }
}
import { TENANT_PERMISSIONS } from '../constants/permissions.js';

function mapMembershipsToBusinesses(memberships) {
  return memberships
    .filter((m) => m.businessId && (m.isOwner || m.canLogin !== false))
    .map((m) => ({
      ...m.businessId.toObject(),
      isOwner: m.isOwner,
      permissions: m.isOwner
        ? TENANT_PERMISSIONS
        : Array.from(
            new Set(
              (m.roleIds || [])
                .filter((r) => r && r.isActive !== false)
                .flatMap((r) => r.permissionKeys || [])
            )
          ),
    }));
}

const registerSchema = z.object({
  ownerName: z.string().min(2),
  phone: indianPhoneRequired,
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().optional().default(''),
  googleIdToken: z.string().optional().default(''),
  businessName: z.string().min(2),
  primaryCategorySlug: z.string().default('construction-equipment'),
  town: z.string().default('Marthandam'),
  district: z.string().default('Kanyakumari'),
  state: z.string().default('Tamil Nadu'),
  pinCode: z.string().default(''),
  planId: z.string().optional(),
  billingCycle: z.enum(['monthly', 'annual', 'trial']).optional(),
  useFreeTrial: z.boolean().default(false),
  isWhatsappNumber: z.boolean().default(true),
  razorpayOrderId: z.string().optional().default(''),
  razorpayPaymentId: z.string().optional().default(''),
  razorpaySignature: z.string().optional().default(''),
  paymentMethod: z.string().optional().default('upi'),
});

async function verifyGoogleIdToken(idToken) {
  const token = String(idToken || '').trim();
  if (!token) {
    throw new AppError('Google ID token is required', 400, 'GOOGLE_TOKEN_REQUIRED');
  }
  let res;
  try {
    res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
  } catch {
    throw new AppError('Could not verify Google sign-in right now', 502, 'GOOGLE_VERIFY_FAILED');
  }
  if (!res.ok) {
    throw new AppError('Invalid or expired Google sign-in token', 401, 'GOOGLE_TOKEN_INVALID');
  }
  const data = await res.json();
  const email = String(data.email || '').trim().toLowerCase();
  const emailVerified = data.email_verified === true || String(data.email_verified) === 'true';
  if (!data.sub || !email || !emailVerified) {
    throw new AppError('Google account email must be verified', 401, 'GOOGLE_EMAIL_UNVERIFIED');
  }
  const configuredAudiences = [
    process.env.GOOGLE_CLIENT_ID || '',
    process.env.GOOGLE_CLIENT_IDS || '',
  ]
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (configuredAudiences.length === 0 && process.env.NODE_ENV === 'production') {
    throw new AppError('Google sign-in is not configured on the server', 503, 'SERVICE_UNAVAILABLE');
  }
  if (configuredAudiences.length > 0 && !configuredAudiences.includes(String(data.aud || ''))) {
    throw new AppError('Google token does not match this app', 401, 'GOOGLE_AUDIENCE_MISMATCH');
  }
  return {
    sub: String(data.sub),
    email,
    name: String(data.name || email.split('@')[0] || 'Owner').trim(),
  };
}

const loginSchema = z.object({
  phoneOrEmail: z.string().min(3),
  password: z.string().min(1),
});

export async function authRoutes(app) {
  app.post('/auth/register/create-order', async (req) => {
    const schema = z.object({
      planId: z.string(),
      billingCycle: z.enum(['monthly', 'annual', 'trial']).default('monthly'),
      phone: indianPhoneOptional,
      email: z.string().email().optional().or(z.literal('')),
    });
    const body = schema.parse(req.body || {});
    const cleanPhone = String(body.phone || '').trim();
    if (cleanPhone) {
      const existingPhone = await User.findOne({ phone: cleanPhone });
      if (existingPhone) {
        throw new AppError('Phone number is already registered', 409, 'PHONE_EXISTS');
      }
    }
    const cleanEmail = body.email ? body.email.trim().toLowerCase() : '';
    if (cleanEmail) {
      const existingEmail = await User.findOne({ email: cleanEmail });
      if (existingEmail) {
        throw new AppError('Email address is already registered. Please sign in.', 409, 'EMAIL_EXISTS');
      }
    }
    const plan = await SubscriptionPlan.findById(body.planId);
    if (!plan || plan.isActive === false) {
      throw new AppError('Plan not found or inactive', 404, 'PLAN_NOT_FOUND');
    }

    const isTrial = plan.monthlyPricePaise === 0;
    const effectiveCycle = isTrial ? 'trial' : (body.billingCycle === 'annual' ? 'annual' : 'monthly');
    const amountPaise = isTrial
      ? 0
      : effectiveCycle === 'annual'
      ? plan.annualPricePaise
      : plan.monthlyPricePaise;

    if (amountPaise <= 0) {
      return {
        mode: 'free',
        orderId: `order_free_${Date.now()}`,
        amountPaise: 0,
        currency: 'INR',
        planName: plan.name,
        billingCycle: effectiveCycle,
      };
    }

    const rzpKey = process.env.RAZORPAY_KEY_ID || '';
    const rzpSecret = process.env.RAZORPAY_KEY_SECRET || '';
    if (rzpKey && rzpSecret) {
      const auth = Buffer.from(`${rzpKey}:${rzpSecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: `reg_${Date.now()}`,
        }),
      });
      if (!rzpRes.ok) {
        throw new AppError('Could not create Razorpay order', 502, 'RAZORPAY_ORDER_FAILED');
      }
      const order = await rzpRes.json();
      return {
        mode: 'live',
        keyId: rzpKey,
        orderId: order.id,
        amountPaise: order.amount,
        currency: order.currency || 'INR',
        planName: plan.name,
        billingCycle: effectiveCycle,
      };
    }

    if (process.env.NODE_ENV === 'production') {
      throw new AppError('Payment gateway is not configured', 503, 'SERVICE_UNAVAILABLE');
    }

    return {
      mode: 'demo',
      keyId: 'rzp_test_demo',
      orderId: `order_demo_${Date.now()}`,
      amountPaise,
      currency: 'INR',
      planName: plan.name,
      billingCycle: effectiveCycle,
    };
  });

  app.post('/auth/register', async (req, reply) => {
    const body = registerSchema.parse(req.body);

    let googleProfile = null;
    if (body.googleIdToken?.trim()) {
      googleProfile = await verifyGoogleIdToken(body.googleIdToken);
    }

    const existing = await User.findOne({ phone: body.phone.trim() });
    if (existing) {
      throw new AppError('Phone number is already registered', 409, 'PHONE_EXISTS');
    }
    const cleanEmail = googleProfile
      ? googleProfile.email
      : body.email
      ? body.email.trim().toLowerCase()
      : '';
    if (googleProfile) {
      const existingGoogle = await User.findOne({ googleId: googleProfile.sub });
      if (existingGoogle) {
        throw new AppError('This Google account is already registered. Please sign in.', 409, 'EMAIL_EXISTS');
      }
    }
    if (cleanEmail) {
      const existingEmail = await User.findOne({ email: cleanEmail });
      if (existingEmail) {
        throw new AppError('Email address is already registered. Please sign in.', 409, 'EMAIL_EXISTS');
      }
    }
    if (!googleProfile && (!body.password || body.password.length < 6)) {
      throw new AppError('Password must be at least 6 characters', 400, 'PASSWORD_REQUIRED');
    }

    // Resolve plan and verify payment BEFORE creating User / Business / Subscription
    const selectedPlan = body.planId
      ? await SubscriptionPlan.findById(body.planId)
      : await SubscriptionPlan.findOne({ slug: 'starter' });
    if (body.planId && (!selectedPlan || selectedPlan.isActive === false)) {
      throw new AppError('Plan not found or inactive', 404, 'PLAN_NOT_FOUND');
    }
    if (selectedPlan && selectedPlan.isActive === false) {
      throw new AppError('Selected plan is inactive', 400, 'PLAN_INACTIVE');
    }

    let planOrder = null;
    if (selectedPlan) {
      const isTrial = selectedPlan.monthlyPricePaise === 0;
      const cycle = isTrial ? 'trial' : (body.billingCycle === 'annual' ? 'annual' : 'monthly');
      const amountPaise = isTrial
        ? 0
        : cycle === 'annual'
        ? selectedPlan.annualPricePaise
        : selectedPlan.monthlyPricePaise;
      const rzpKey = process.env.RAZORPAY_KEY_ID || '';
      const rzpSecret = process.env.RAZORPAY_KEY_SECRET || '';

      if (amountPaise > 0) {
        if (process.env.NODE_ENV === 'production' && (!rzpKey || !rzpSecret)) {
          throw new AppError('Payment gateway is not configured', 503, 'SERVICE_UNAVAILABLE');
        }
        if (rzpSecret) {
          await verifyRazorpayPayment({
            orderId: body.razorpayOrderId,
            paymentId: body.razorpayPaymentId,
            signature: body.razorpaySignature,
            expectedAmountPaise: amountPaise,
            rzpKey,
            rzpSecret,
          });
        } else if (body.razorpayPaymentId) {
          const existingPay = await SubscriptionPayment.findOne({
            razorpayPaymentId: body.razorpayPaymentId,
            transactionType: 'payment',
          });
          if (existingPay) {
            throw new AppError('This payment has already been redeemed', 409, 'PAYMENT_ALREADY_USED');
          }
        }
      }

      planOrder = { isTrial, cycle, amountPaise, rzpSecret };
    }

    const rawPassword =
      body.password && body.password.length >= 6
        ? body.password
        : crypto.randomBytes(24).toString('hex');
    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const user = await User.create({
      name: body.ownerName.trim(),
      phone: body.phone.trim(),
      email: cleanEmail || undefined,
      googleId: googleProfile?.sub || undefined,
      passwordHash,
      userType: 'business_owner',
      isWhatsappNumber: body.isWhatsappNumber !== false,
      otpChannel: 'sms',
      lastLoginAt: new Date(),
    });

    const business = await Business.create({
      name: body.businessName.trim(),
      ownerId: user._id,
      phone: body.phone.trim(),
      email: cleanEmail || undefined,
      primaryCategorySlug: body.primaryCategorySlug,
      town: body.town,
      district: body.district,
      state: body.state,
      pinCode: body.pinCode,
      status: 'active',
    });

    await BusinessMember.create({
      businessId: business._id,
      userId: user._id,
      isOwner: true,
      status: 'active',
    });

    if (selectedPlan && planOrder) {
      const { isTrial, cycle, amountPaise, rzpSecret } = planOrder;
      const now = new Date();
      const renewal = new Date(now);
      renewal.setDate(renewal.getDate() + (isTrial ? selectedPlan.trialDays || 14 : cycle === 'annual' ? 365 : 30));
      const sub = await Subscription.create({
        businessId: business._id,
        planId: selectedPlan._id,
        billingCycle: cycle,
        status: isTrial ? 'trialing' : 'active',
        startDate: now,
        renewalDate: renewal,
        amountPaise,
        entitlements: {
          maxEquipment: selectedPlan.limits?.maxEquipment ?? 25,
          maxAssets: selectedPlan.limits?.maxAssets ?? 25,
          maxStaff: selectedPlan.limits?.maxStaff ?? 3,
          maxBranches: selectedPlan.limits?.maxBranches ?? 1,
        },
      });

      if (amountPaise > 0) {
        await SubscriptionPayment.create({
          businessId: business._id,
          subscriptionId: sub._id,
          planId: selectedPlan._id,
          planName: selectedPlan.name,
          transactionType: 'payment',
          amountPaise,
          method: body.paymentMethod || 'upi',
          gateway: rzpSecret ? 'razorpay_live' : 'razorpay_demo',
          razorpayOrderId: body.razorpayOrderId || '',
          razorpayPaymentId:
            body.razorpayPaymentId || `pay_demo_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          razorpaySignature: body.razorpaySignature || '',
          status: 'succeeded',
          notes: `Subscribed to ${selectedPlan.name} (${cycle}) on registration`,
          createdBy: user._id,
        });
      }
    }

    const tokens = signTokens(user);
    await createPlatformNotification({
      title: 'New Business Registered',
      body: `${business.name} • ${user.name} (${user.phone})`,
      type: 'business_registered',
      meta: { businessId: String(business._id) },
    });

    return reply.code(201).send({
      ...tokens,
      user: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        userType: user.userType,
        preferredLanguage: user.preferredLanguage,
        isWhatsappNumber: user.isWhatsappNumber !== false,
      },
      business,
    });
  });

  app.post('/auth/login', async (req) => {
    const body = loginSchema.parse(req.body);
    const identifier = body.phoneOrEmail.trim();
    const user = await User.findOne({
      $or: [{ phone: identifier }, { email: identifier.toLowerCase() }],
    });

    if (!user) {
      throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
    }
    if (user.status !== 'active') {
      throw new AppError('Your account has been suspended', 403, 'USER_SUSPENDED');
    }

    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const memberships = await BusinessMember.find({ userId: user._id, status: 'active' })
      .populate('businessId')
      .populate('roleIds', 'name permissionKeys isActive');
    if (
      user.userType === 'business_employee' &&
      memberships.length > 0 &&
      !memberships.some((m) => m.canLogin !== false)
    ) {
      throw new AppError('App login is disabled for this staff member', 403, 'LOGIN_DISABLED');
    }
    if (
      ['business_owner', 'business_employee'].includes(user.userType) &&
      memberships.length > 0 &&
      memberships.every((m) => m.businessId?.status === 'suspended')
    ) {
      throw new AppError(
        'Your business account has been suspended. Please contact support.',
        403,
        'BUSINESS_SUSPENDED'
      );
    }
    const tokens = signTokens(user);

    return {
      ...tokens,
      user: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        userType: user.userType,
        platformPermissions: user.platformPermissions,
        preferredLanguage: user.preferredLanguage,
        isWhatsappNumber: user.isWhatsappNumber !== false,
      },
      businesses: mapMembershipsToBusinesses(memberships),
    };
  });

  app.post('/auth/refresh', async (req) => {
    const schema = z.object({
      refreshToken: z.string().min(20),
    });
    const body = schema.parse(req.body || {});
    let decoded;
    try {
      decoded = jwt.verify(body.refreshToken, env.jwtRefreshSecret);
    } catch {
      throw new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    const user = await User.findById(decoded.sub);
    if (!user) {
      throw new AppError('User not found', 401, 'INVALID_REFRESH_TOKEN');
    }
    if (user.status !== 'active') {
      throw new AppError('Your account has been suspended', 403, 'USER_SUSPENDED');
    }

    if (['business_owner', 'business_employee'].includes(user.userType)) {
      const memberships = await BusinessMember.find({ userId: user._id, status: 'active' })
        .populate('businessId', 'status');
      if (
        user.userType === 'business_employee' &&
        memberships.length > 0 &&
        !memberships.some((m) => m.canLogin !== false)
      ) {
        throw new AppError('App login is disabled for this staff member', 403, 'LOGIN_DISABLED');
      }
      if (
        memberships.length > 0 &&
        memberships.every((m) => m.businessId?.status === 'suspended')
      ) {
        throw new AppError(
          'Your business account has been suspended. Please contact support.',
          403,
          'BUSINESS_SUSPENDED'
        );
      }
    }

    const tokens = signTokens(user);
    return {
      ...tokens,
      user: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        userType: user.userType,
        platformPermissions: user.platformPermissions,
        preferredLanguage: user.preferredLanguage,
        isWhatsappNumber: user.isWhatsappNumber !== false,
      },
    };
  });

  app.post('/auth/google', async (req) => {
    const schema = z.object({
      idToken: z.string().min(20),
    });
    const body = schema.parse(req.body || {});
    const googleProfile = await verifyGoogleIdToken(body.idToken);

    let user = await User.findOne({
      $or: [{ googleId: googleProfile.sub }, { email: googleProfile.email }],
    });

    // If matched by stale googleId after owner cleared/changed email, unlink and treat as unmatched
    if (
      user &&
      String(user.email || '').trim().toLowerCase() !== googleProfile.email
    ) {
      user = null;
    }

    if (!user) {
      return {
        needsBusiness: true,
        googleProfile: {
          name: googleProfile.name,
          email: googleProfile.email,
        },
      };
    }

    if (user.status !== 'active') {
      throw new AppError('Your account has been suspended', 403, 'USER_SUSPENDED');
    }

    if (!user.googleId) {
      user.googleId = googleProfile.sub;
    }
    user.lastLoginAt = new Date();
    await user.save();

    const memberships = await BusinessMember.find({ userId: user._id, status: 'active' })
      .populate('businessId')
      .populate('roleIds', 'name permissionKeys isActive');
    if (
      user.userType === 'business_employee' &&
      memberships.length > 0 &&
      !memberships.some((m) => m.canLogin !== false)
    ) {
      throw new AppError('App login is disabled for this staff member', 403, 'LOGIN_DISABLED');
    }
    if (
      ['business_owner', 'business_employee'].includes(user.userType) &&
      memberships.length > 0 &&
      memberships.every((m) => m.businessId?.status === 'suspended')
    ) {
      throw new AppError(
        'Your business account has been suspended. Please contact support.',
        403,
        'BUSINESS_SUSPENDED'
      );
    }
    const tokens = signTokens(user);

    return {
      needsBusiness: false,
      ...tokens,
      user: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        userType: user.userType,
        platformPermissions: user.platformPermissions,
        preferredLanguage: user.preferredLanguage,
        isWhatsappNumber: user.isWhatsappNumber !== false,
      },
      businesses: mapMembershipsToBusinesses(memberships),
    };
  });

  app.get('/users/me', { preHandler: requireAuth }, async (req) => {
    const lastSeenMs = req.user.lastLoginAt ? new Date(req.user.lastLoginAt).getTime() : 0;
    if (!lastSeenMs || Date.now() - lastSeenMs > 60 * 1000) {
      const now = new Date();
      req.user.lastLoginAt = now;
      await User.updateOne({ _id: req.user._id }, { $set: { lastLoginAt: now } }).catch(() => {});
    }
    const memberships = await BusinessMember.find({ userId: req.user._id, status: 'active' })
      .populate('businessId')
      .populate('roleIds', 'name permissionKeys isActive');
    if (
      req.user.userType === 'business_employee' &&
      memberships.length > 0 &&
      !memberships.some((m) => m.isOwner || m.canLogin !== false)
    ) {
      throw new AppError('App login is disabled for this staff member', 403, 'LOGIN_DISABLED');
    }
    const businesses = mapMembershipsToBusinesses(memberships);
    const enrichedBusinesses = await Promise.all(
      businesses.map(async (b) => {
        try {
          const sub = await Subscription.findOne({ businessId: b._id }).populate('planId', 'slug');
          return { ...b, planFeatures: getSubscriptionFeatures(sub) };
        } catch {
          return { ...b, planFeatures: getPlanFeaturesForSlug('free-trial') };
        }
      })
    );
    return {
      user: req.user,
      businesses: enrichedBusinesses,
    };
  });

  app.patch('/users/me/language', { preHandler: requireAuth }, async (req) => {
    const schema = z.object({ language: z.enum(['en', 'ta', 'ml']) });
    const { language } = schema.parse(req.body);
    req.user.preferredLanguage = language;
    await req.user.save();
    return { preferredLanguage: language };
  });

  app.post('/auth/push-token', { preHandler: requireAuth }, async (req) => {
    const schema = z.object({ token: z.string().min(10) });
    const { token } = schema.parse(req.body);
    await User.updateOne({ _id: req.user._id }, { $addToSet: { expoPushTokens: token } });
    return { saved: true };
  });

  app.delete('/auth/push-token', { preHandler: requireAuth }, async (req) => {
    const schema = z.object({ token: z.string().min(10) });
    const { token } = schema.parse(req.body);
    await User.updateOne({ _id: req.user._id }, { $pull: { expoPushTokens: token } });
    return { removed: true };
  });

  app.post('/auth/forgot-password', async (req) => {
    const schema = z.object({ phoneOrEmail: z.string().min(3) });
    const { phoneOrEmail } = schema.parse(req.body || {});
    const val = phoneOrEmail.trim();
    const user = await User.findOne({
      $or: [{ phone: val }, { email: val.toLowerCase() }],
    });
    if (!user) {
      throw new AppError('No account found with that phone or email', 404, 'USER_NOT_FOUND');
    }
    await enforceOtpRateLimit(user.phone);

    const hasSmsProvider = Boolean(
      process.env.TWOFACTOR_API_KEY?.trim() ||
      process.env.FAST2SMS_API_KEY?.trim() ||
      (process.env.MSG91_AUTH_KEY?.trim() && process.env.MSG91_TEMPLATE_ID?.trim()) ||
      (process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim() && process.env.TWILIO_SMS_FROM?.trim())
    );
    if (process.env.NODE_ENV === 'production' && !hasSmsProvider && process.env.ALLOW_DEMO_OTP !== 'true') {
      throw new AppError(
        'SMS OTP is not enabled on this server. Administrators can reset via the server reset CLI script.',
        503,
        'SMS_OTP_UNAVAILABLE'
      );
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const codeHash = await bcrypt.hash(otp, 8);
    user.resetOtp = {
      codeHash,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      attempts: 0,
    };
    await user.save();
    // SMS-only OTP (Fast2SMS)
    const delivery = await sendOtpMessage({
      phone: user.phone,
      otp,
      channel: 'sms',
      purpose: 'reset_password',
    });

    if (
      process.env.NODE_ENV === 'production' &&
      delivery.provider === 'demo' &&
      process.env.ALLOW_DEMO_OTP !== 'true'
    ) {
      throw new AppError(
        'SMS OTP is not enabled on this server. Administrators can reset via the server reset CLI script.',
        503,
        'SMS_OTP_UNAVAILABLE'
      );
    }

    if (delivery.provider !== 'demo' && !delivery.liveSent) {
      throw new AppError(
        'Could not deliver reset SMS OTP right now. Please retry after 30 seconds.',
        502,
        'OTP_DELIVERY_FAILED'
      );
    }

    const showDemoOtp =
      !delivery.liveSent &&
      delivery.provider === 'demo' &&
      (process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_OTP === 'true');
    return {
      sent: true,
      channel: 'sms',
      fallbackUsed: false,
      provider: delivery.provider,
      cooldownSeconds: OTP_COOLDOWN_SEC,
      message: 'Reset OTP sent via SMS (valid 10 mins)',
      demoOtp: showDemoOtp ? otp : undefined,
    };
  });

  app.post('/auth/reset-password', async (req) => {
    const schema = z.object({
      phoneOrEmail: z.string().min(3),
      otp: z.string().min(4),
      newPassword: z.string().min(6),
    });
    const body = schema.parse(req.body || {});
    const val = body.phoneOrEmail.trim();
    const user = await User.findOne({
      $or: [{ phone: val }, { email: val.toLowerCase() }],
    });
    if (!user || !user.resetOtp?.codeHash || !user.resetOtp?.expiresAt) {
      throw new AppError('Please request a reset OTP first', 400, 'OTP_NOT_REQUESTED');
    }
    if (new Date(user.resetOtp.expiresAt) < new Date()) {
      throw new AppError('OTP has expired. Please request a new one.', 400, 'OTP_EXPIRED');
    }
    if ((user.resetOtp.attempts || 0) >= OTP_MAX_ATTEMPTS) {
      user.resetOtp = { codeHash: '', expiresAt: null, attempts: 0 };
      await user.save();
      throw new AppError('Too many invalid OTP attempts. Please request a new OTP.', 429, 'OTP_MAX_ATTEMPTS');
    }
    const valid = await bcrypt.compare(body.otp.trim(), user.resetOtp.codeHash);
    if (!valid) {
      const nextAttempts = (user.resetOtp.attempts || 0) + 1;
      if (nextAttempts >= OTP_MAX_ATTEMPTS) {
        user.resetOtp = { codeHash: '', expiresAt: null, attempts: 0 };
        await user.save();
        throw new AppError('Too many invalid OTP attempts. Please request a new OTP.', 429, 'OTP_MAX_ATTEMPTS');
      }
      user.resetOtp.attempts = nextAttempts;
      await user.save();
      throw new AppError('Invalid OTP code', 400, 'INVALID_OTP');
    }
    user.passwordHash = await bcrypt.hash(body.newPassword, 10);
    user.resetOtp = { codeHash: '', expiresAt: null, attempts: 0 };
    await user.save();
    return { reset: true };
  });

  app.post('/auth/change-password', { preHandler: requireAuth }, async (req) => {
    const schema = z.object({
      currentPassword: z.string().min(1, 'Current password is required'),
      newPassword: z.string().min(6, 'New password must be at least 6 characters'),
    });
    const { currentPassword, newPassword } = schema.parse(req.body || {});
    if (currentPassword === newPassword) {
      throw new AppError('New password must be different from your current password', 400, 'SAME_PASSWORD');
    }
    const user = await User.findById(req.user._id);
    if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
    }
    user.passwordHash = await bcrypt.hash(newPassword, 10);
    await user.save();
    return { changed: true };
  });
}

