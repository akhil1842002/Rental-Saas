import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Business } from '../models/Business.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { SubscriptionPlan } from '../models/SubscriptionPlan.js';
import { Subscription } from '../models/Subscription.js';
import { SubscriptionPayment } from '../models/SubscriptionPayment.js';
import { OtpCode } from '../models/OtpCode.js';
import { requireAuth, signTokens } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import { createPlatformNotification } from '../utils/notifications.js';
import { sendOtpMessage } from '../utils/messaging.js';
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
  phone: z.string().min(8),
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().min(6),
  businessName: z.string().min(2),
  primaryCategorySlug: z.string().default('construction-equipment'),
  town: z.string().default('Marthandam'),
  district: z.string().default('Kanyakumari'),
  state: z.string().default('Tamil Nadu'),
  pinCode: z.string().default(''),
  planId: z.string().optional(),
  billingCycle: z.enum(['monthly', 'annual', 'trial']).optional(),
  useFreeTrial: z.boolean().default(true),
  isWhatsappNumber: z.boolean().default(true),
  otp: z.string().optional(),
  razorpayOrderId: z.string().optional().default(''),
  razorpayPaymentId: z.string().optional().default(''),
  razorpaySignature: z.string().optional().default(''),
  paymentMethod: z.string().optional().default('upi'),
});

const loginSchema = z.object({
  phoneOrEmail: z.string().min(3),
  password: z.string().min(1),
});

export async function authRoutes(app) {
  app.post('/auth/register/create-order', async (req) => {
    const schema = z.object({
      planId: z.string(),
      billingCycle: z.enum(['monthly', 'annual', 'trial']).default('monthly'),
      phone: z.string().optional().default(''),
      otp: z.string().optional().default(''),
    });
    const body = schema.parse(req.body || {});
    const plan = await SubscriptionPlan.findById(body.planId);
    if (!plan) throw new AppError('Plan not found', 404, 'PLAN_NOT_FOUND');

    const isTrial = plan.monthlyPricePaise === 0 || body.billingCycle === 'trial';
    const amountPaise = isTrial
      ? 0
      : body.billingCycle === 'annual'
      ? plan.annualPricePaise
      : plan.monthlyPricePaise;

    if (amountPaise > 0) {
      if (!body.phone.trim() || !body.otp.trim()) {
        throw new AppError('Please send and enter the 6-digit OTP before payment', 400, 'OTP_REQUIRED');
      }
      const otpRec = await OtpCode.findOne({ phone: body.phone.trim(), purpose: 'register' }).sort({ createdAt: -1 });
      if (!otpRec || otpRec.expiresAt < new Date()) {
        throw new AppError('OTP expired or not requested. Please tap Send OTP.', 400, 'OTP_EXPIRED');
      }
      const validOtp = await bcrypt.compare(body.otp.trim(), otpRec.codeHash);
      if (!validOtp) {
        throw new AppError('Invalid OTP code', 400, 'INVALID_OTP');
      }
    }

    if (amountPaise <= 0) {
      return {
        mode: 'free',
        orderId: `order_free_${Date.now()}`,
        amountPaise: 0,
        currency: 'INR',
        planName: plan.name,
        billingCycle: body.billingCycle,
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
        billingCycle: body.billingCycle,
      };
    }

    return {
      mode: 'demo',
      keyId: 'rzp_test_demo',
      orderId: `order_demo_${Date.now()}`,
      amountPaise,
      currency: 'INR',
      planName: plan.name,
      billingCycle: body.billingCycle,
    };
  });

  app.post('/auth/register', async (req, reply) => {
    const body = registerSchema.parse(req.body);

    const existing = await User.findOne({ phone: body.phone.trim() });
    if (existing) {
      throw new AppError('Phone number is already registered', 409, 'PHONE_EXISTS');
    }
    const cleanEmail = body.email ? body.email.trim().toLowerCase() : '';
    if (cleanEmail) {
      const existingEmail = await User.findOne({ email: cleanEmail });
      if (existingEmail) {
        throw new AppError('Email address is already registered', 409, 'EMAIL_EXISTS');
      }
    }

    if (body.otp) {
      const otpRec = await OtpCode.findOne({ phone: body.phone.trim(), purpose: 'register' }).sort({ createdAt: -1 });
      if (!otpRec || otpRec.expiresAt < new Date()) {
        throw new AppError('OTP expired or not requested. Please tap Send OTP.', 400, 'OTP_EXPIRED');
      }
      const validOtp = await bcrypt.compare(body.otp.trim(), otpRec.codeHash);
      if (!validOtp) {
        throw new AppError('Invalid OTP code', 400, 'INVALID_OTP');
      }
      await OtpCode.deleteMany({ phone: body.phone.trim(), purpose: 'register' });
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await User.create({
      name: body.ownerName.trim(),
      phone: body.phone.trim(),
      email: body.email ? body.email.trim().toLowerCase() : undefined,
      passwordHash,
      userType: 'business_owner',
      isWhatsappNumber: body.isWhatsappNumber !== false,
      otpChannel: body.isWhatsappNumber !== false ? 'whatsapp' : 'sms',
    });

    const business = await Business.create({
      name: body.businessName.trim(),
      ownerId: user._id,
      phone: body.phone.trim(),
      email: body.email ? body.email.trim().toLowerCase() : undefined,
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

    const selectedPlan = body.planId
      ? await SubscriptionPlan.findById(body.planId)
      : await SubscriptionPlan.findOne({ slug: 'starter' });
    if (selectedPlan) {
      const now = new Date();
      const renewal = new Date(now);
      const isTrial = selectedPlan.monthlyPricePaise === 0 || body.useFreeTrial === true || body.billingCycle === 'trial';
      const cycle = isTrial ? 'trial' : (body.billingCycle === 'annual' ? 'annual' : 'monthly');
      const amountPaise = isTrial
        ? 0
        : cycle === 'annual'
        ? selectedPlan.annualPricePaise
        : selectedPlan.monthlyPricePaise;

      const rzpSecret = process.env.RAZORPAY_KEY_SECRET || '';
      if (amountPaise > 0 && !body.otp?.trim()) {
        throw new AppError('OTP verification is required for paid plan registration', 400, 'OTP_REQUIRED');
      }
      if (amountPaise > 0 && rzpSecret) {
        if (!body.razorpayOrderId || !body.razorpayPaymentId || !body.razorpaySignature) {
          throw new AppError('Razorpay payment verification required', 400, 'PAYMENT_VERIFICATION_REQUIRED');
        }
        const expectedSig = crypto
          .createHmac('sha256', rzpSecret)
          .update(`${body.razorpayOrderId}|${body.razorpayPaymentId}`)
          .digest('hex');
        if (expectedSig !== body.razorpaySignature) {
          throw new AppError('Invalid Razorpay payment signature', 400, 'INVALID_PAYMENT_SIGNATURE');
        }
      }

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
          maxAssets: selectedPlan.limits?.maxAssets ?? 100,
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
          razorpayPaymentId: body.razorpayPaymentId || `pay_demo_${Date.now()}`,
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
      },
      businesses: mapMembershipsToBusinesses(memberships),
    };
  });

  app.post('/auth/otp/send', async (req) => {
    const schema = z.object({
      phone: z.string().min(8),
      channel: z.enum(['whatsapp', 'sms']).optional(),
      purpose: z.enum(['login', 'register']).default('login'),
    });
    const body = schema.parse(req.body || {});
    const phone = body.phone.trim();
    let channel = body.channel || 'whatsapp';

    if (body.purpose === 'login') {
      const user = await User.findOne({ phone });
      if (!user) {
        throw new AppError('No account found with this mobile number', 404, 'USER_NOT_FOUND');
      }
      if (user.status !== 'active') {
        throw new AppError('Your account has been suspended', 403, 'USER_SUSPENDED');
      }
      channel = body.channel || user.otpChannel || 'whatsapp';
    } else {
      const existing = await User.findOne({ phone });
      if (existing) {
        throw new AppError('Phone number is already registered', 409, 'PHONE_EXISTS');
      }
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const codeHash = await bcrypt.hash(otp, 8);
    await OtpCode.deleteMany({ phone, purpose: body.purpose });
    await OtpCode.create({
      phone,
      purpose: body.purpose,
      channel,
      codeHash,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    const delivery = await sendOtpMessage({
      phone,
      otp,
      channel,
      purpose: body.purpose,
    });

    const showDemoOtp =
      !delivery.liveSent &&
      (process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_OTP === 'true');
    return {
      sent: true,
      channel,
      provider: delivery.provider,
      message: `OTP sent via ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} (valid 10 mins)`,
      demoOtp: showDemoOtp ? otp : undefined,
    };
  });

  app.post('/auth/otp/verify', async (req) => {
    const schema = z.object({
      phone: z.string().min(8),
      otp: z.string().min(4),
    });
    const body = schema.parse(req.body || {});
    const phone = body.phone.trim();

    const user = await User.findOne({ phone });
    if (!user) {
      throw new AppError('No account found with this mobile number', 404, 'USER_NOT_FOUND');
    }
    if (user.status !== 'active') {
      throw new AppError('Your account has been suspended', 403, 'USER_SUSPENDED');
    }

    const otpRec = await OtpCode.findOne({ phone, purpose: 'login' }).sort({ createdAt: -1 });
    if (!otpRec || otpRec.expiresAt < new Date()) {
      throw new AppError('OTP has expired. Please request a new one.', 400, 'OTP_EXPIRED');
    }
    const valid = await bcrypt.compare(body.otp.trim(), otpRec.codeHash);
    if (!valid) {
      throw new AppError('Invalid OTP code', 400, 'INVALID_OTP');
    }
    await OtpCode.deleteMany({ phone, purpose: 'login' });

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

    user.lastLoginAt = new Date();
    await user.save();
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
      },
      businesses: mapMembershipsToBusinesses(memberships),
    };
  });

  app.get('/users/me', { preHandler: requireAuth }, async (req) => {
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
    return {
      user: req.user,
      businesses: mapMembershipsToBusinesses(memberships),
    };
  });

  app.patch('/users/me/language', { preHandler: requireAuth }, async (req) => {
    const schema = z.object({ language: z.enum(['en', 'ta']) });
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
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const codeHash = await bcrypt.hash(otp, 8);
    user.resetOtp = {
      codeHash,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    };
    await user.save();
    const delivery = await sendOtpMessage({
      phone: user.phone,
      otp,
      channel: user.otpChannel || 'whatsapp',
      purpose: 'reset_password',
    });
    const showDemoOtp =
      !delivery.liveSent &&
      (process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_OTP === 'true');
    return {
      sent: true,
      provider: delivery.provider,
      message: 'OTP generated for password reset (valid 10 minutes)',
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
    const valid = await bcrypt.compare(body.otp.trim(), user.resetOtp.codeHash);
    if (!valid) {
      throw new AppError('Invalid OTP code', 400, 'INVALID_OTP');
    }
    user.passwordHash = await bcrypt.hash(body.newPassword, 10);
    user.resetOtp = { codeHash: '', expiresAt: null };
    await user.save();
    return { reset: true };
  });
}

