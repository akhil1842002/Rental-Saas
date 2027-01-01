import mongoose from 'mongoose';
import { z } from 'zod';
import { Business } from '../models/Business.js';
import { Branch } from '../models/Branch.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { TenantRole } from '../models/TenantRole.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { User } from '../models/User.js';
import bcrypt from 'bcryptjs';
import { Category } from '../models/Category.js';
import { SubscriptionPlan } from '../models/SubscriptionPlan.js';
import { Subscription } from '../models/Subscription.js';
import { SubscriptionPayment } from '../models/SubscriptionPayment.js';
import { AuditLog } from '../models/AuditLog.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { Expense } from '../models/Expense.js';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';
import { StaffAttendance } from '../models/StaffAttendance.js';
import { StaffSalary } from '../models/StaffSalary.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { PlatformSettings } from '../models/PlatformSettings.js';
import { PlatformExpense } from '../models/PlatformExpense.js';
import { OtpUsageLog } from '../models/OtpUsageLog.js';
import { requirePlatformPermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';
import { buildCategoryCsvTemplate, bulkImportEquipment, deleteEquipmentSafely, getEffectiveAttributes, resolveUniqueAssetCode } from '../utils/equipmentImport.js';
import { recordAudit } from '../utils/audit.js';
import { createTenantNotification, notifyBusinessUsers } from '../utils/notifications.js';
import { Notification } from '../models/Notification.js';
import {
  addIstDays,
  endOfIstDay,
  formatIstDate,
  getIstDayKey,
  getIstMonthKey,
  parseIstDateEnd,
  parseIstDateStart,
  startOfIstDay,
  startOfIstMonth,
  startOfIstYear,
} from '../utils/timezone.js';
import { indianPhoneOptional, indianPhoneRequired } from '../utils/validators.js';

const RATE_ATTR_KEYS = [
  'dailyRate',
  'hourlyRate',
  'weeklyRate',
  'monthlyRate',
  'perAcreRate',
  'quantityRate',
  'customRate',
  'custom_rate',
  'custom_rental_rate',
];

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function addMonthsClamped(baseDate, months) {
  const d = new Date(baseDate);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

const categoryUpdateSchema = z.object({
  name: z.string().min(2).optional(),
  nameTa: z.string().optional(),
  slug: z.string().min(2).optional(),
  description: z.string().optional(),
  icon: z.string().optional(),
  displayOrder: z.number().int().optional(),
  isLaunchFocus: z.boolean().optional(),
  isActive: z.boolean().optional(),
  requiresMeterFuel: z.boolean().optional(),
  enabledRentalUnits: z
    .array(z.enum(['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom']))
    .optional(),
  subcategories: z.array(z.any()).optional(),
  attributes: z.array(z.any()).optional(),
  bookingAttributes: z.array(z.any()).optional(),
  inspectionTemplate: z
    .object({
      dispatchChecklist: z.array(z.string()).optional(),
      returnChecklist: z.array(z.string()).optional(),
    })
    .optional(),
});

const planUpdateSchema = z.object({
  name: z.string().min(2).optional(),
  slug: z.string().min(2).optional(),
  monthlyPricePaise: z.number().int().min(0).optional(),
  annualPricePaise: z.number().int().min(0).optional(),
  trialDays: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  displayOrder: z.number().int().optional(),
  limits: z
    .object({
      maxEquipment: z.number().int().min(1),
      maxAssets: z.number().int().min(1),
      maxStaff: z.number().int().min(1),
      maxBranches: z.number().int().min(1),
    })
    .optional(),
  features: z.array(z.string()).optional(),
});

const settingsUpdateSchema = z.object({
  platformName: z.string().min(1).optional(),
  supportEmail: z.string().email().optional().or(z.literal('')),
  supportPhone: z.string().optional(),
  defaultCurrency: z.string().min(1).optional(),
  defaultTimezone: z.string().min(1).optional(),
  featureFlags: z
    .object({
      enableMarketplace: z.boolean().optional(),
      enableCustomerApp: z.boolean().optional(),
      enableWhatsAppApi: z.boolean().optional(),
      enableTamilUi: z.boolean().optional(),
    })
    .optional(),
});

function getPagination(query) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

export async function adminRoutes(app) {
  app.get(
    '/admin/dashboard',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async (req) => {
      const period = String(req.query.period || '').toLowerCase();
      const now = new Date();
      let since = null;
      if (period === 'today') {
        since = startOfIstDay(now);
      } else if (period === 'week') {
        since = addIstDays(now, -6);
      } else if (period === 'month') {
        since = startOfIstMonth(now);
      } else if (period === 'year') {
        since = startOfIstYear(now);
      } else if (period !== 'all') {
        const days = Number(req.query.days) || 30;
        since = new Date(Date.now() - days * 86400000);
      }
      const next7Days = new Date(Date.now() + 7 * 86400000);
      const last7DaysStart = addIstDays(now, -6);
      const bookingFilter = {
        ...(since ? { createdAt: { $gte: since } } : {}),
        status: { $nin: ['cancelled', 'quotation'] },
      };
      const trendBookingFilter = {
        createdAt: { $gte: last7DaysStart },
        status: { $nin: ['cancelled', 'quotation'] },
      };
      const refundFilter = {
        transactionType: 'refund',
        status: 'refunded',
        ...(since ? { createdAt: { $gte: since } } : {}),
      };
      const subPaymentFilter = {
        transactionType: 'payment',
        status: 'succeeded',
        ...(since ? { createdAt: { $gte: since } } : {}),
      };

      const [
        totalBusinesses,
        activeBusinesses,
        pendingBusinesses,
        suspendedBusinesses,
        totalUsers,
        subscriptions,
        totalBookings,
        totalEquipment,
        totalAssets,
        openTicketsCount,
        recentTickets,
        recentBusinesses,
        allBusinesses,
        recentBookings,
        trendBookings,
        recentAudits,
        recentRefunds,
        periodRefunds,
        periodSubPayments,
        pendingRefunds,
      ] = await Promise.all([
        Business.countDocuments(),
        Business.countDocuments({ status: 'active' }),
        Business.countDocuments({ status: 'pending' }),
        Business.countDocuments({ status: 'suspended' }),
        User.countDocuments(),
        Subscription.find({ status: { $in: ['active', 'trialing', 'expiring'] } })
          .populate('planId')
          .populate('businessId', 'name town phone'),
        Booking.countDocuments(bookingFilter),
        Equipment.countDocuments({ status: 'active' }),
        EquipmentAsset.countDocuments(),
        SupportTicket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
        SupportTicket.find({ status: { $in: ['open', 'in_progress'] } })
          .sort({ createdAt: -1 })
          .limit(4)
          .populate('businessId', 'name'),
        Business.find().sort({ createdAt: -1 }).limit(5).populate('ownerId', 'name phone'),
        Business.find().select('name town primaryCategorySlug createdAt status'),
        Booking.find(bookingFilter).select('businessId createdAt pricing status'),
        Booking.find(trendBookingFilter).select('createdAt pricing status'),
        AuditLog.find().sort({ createdAt: -1 }).limit(6),
        SubscriptionPayment.find({ transactionType: 'refund' })
          .sort({ createdAt: -1 })
          .limit(8)
          .populate('businessId', 'name town'),
        SubscriptionPayment.find(refundFilter).select('amountPaise'),
        SubscriptionPayment.find(subPaymentFilter).select('amountPaise'),
        SubscriptionPayment.find({ transactionType: 'refund', status: { $in: ['pending', 'processing'] } }).select('amountPaise'),
      ]);

      let mrrPaise = 0;
      let activeSubscriptions = 0;
      const planDistribution = {};
      const expiringSoon = [];
      for (const s of subscriptions) {
        const planName = s.planId?.name || 'Trial';
        planDistribution[planName] = (planDistribution[planName] || 0) + 1;
        if (s.status === 'active') {
          activeSubscriptions += 1;
          if (s.billingCycle === 'annual') {
            mrrPaise += Math.round((s.amountPaise || s.planId?.annualPricePaise || 0) / 12);
          } else {
            mrrPaise += s.amountPaise || s.planId?.monthlyPricePaise || 0;
          }
        }
        if (s.renewalDate) {
          const renewalDt = new Date(s.renewalDate);
          if (renewalDt >= now && renewalDt <= next7Days) {
            expiringSoon.push(s);
          }
        }
      }

      const grossRentalVolumePaise = recentBookings
        .filter((b) => b.status !== 'cancelled' && b.status !== 'quotation')
        .reduce((acc, b) => acc + (b.pricing?.totalAmountPaise || 0), 0);

      // Top businesses by recent booking volume
      const bizStatsMap = new Map();
      for (const bk of recentBookings) {
        const key = String(bk.businessId);
        const cur = bizStatsMap.get(key) || { bookings: 0, revenuePaise: 0 };
        cur.bookings += 1;
        cur.revenuePaise += bk.pricing?.totalAmountPaise || 0;
        bizStatsMap.set(key, cur);
      }
      const topBusinesses = allBusinesses
        .map((b) => {
          const st = bizStatsMap.get(String(b._id)) || { bookings: 0, revenuePaise: 0 };
          return {
            _id: b._id,
            name: b.name,
            town: b.town,
            status: b.status,
            bookings: st.bookings,
            revenuePaise: st.revenuePaise,
          };
        })
        .sort((a, b) => b.bookings - a.bookings || b.revenuePaise - a.revenuePaise)
        .slice(0, 5);

      const categoryDistribution = {};
      for (const b of allBusinesses) {
        const cat = b.primaryCategorySlug || 'other';
        categoryDistribution[cat] = (categoryDistribution[cat] || 0) + 1;
      }

      // Build 7-day trend for chart using IST calendar dates
      const dailyTrend = [];
      for (let i = 6; i >= 0; i -= 1) {
        const d = addIstDays(now, -i);
        const label = formatIstDate(d, { day: '2-digit', month: 'short' });
        const dayStr = getIstDayKey(d);
        const bookingsOnDay = trendBookings.filter(
          (bk) => getIstDayKey(bk.createdAt) === dayStr
        );
        const newBizOnDay = allBusinesses.filter(
          (bz) => getIstDayKey(bz.createdAt) === dayStr
        );
        dailyTrend.push({
          label,
          bookings: bookingsOnDay.length,
          businesses: newBizOnDay.length,
          revenueRupees: Math.round(
            bookingsOnDay.reduce((acc, bk) => acc + (bk.pricing?.totalAmountPaise || 0), 0) / 100
          ),
        });
      }

      const refundsTotalPaise = periodRefunds.reduce((acc, r) => acc + (r.amountPaise || 0), 0);
      const subPaymentsTotalPaise = periodSubPayments.reduce((acc, p) => acc + (p.amountPaise || 0), 0);
      const pendingRefundsPaise = pendingRefunds.reduce((acc, r) => acc + (r.amountPaise || 0), 0);
      const netSubRevenuePaise = subPaymentsTotalPaise - refundsTotalPaise;

      return {
        stats: {
          totalBusinesses,
          activeBusinesses,
          pendingBusinesses,
          suspendedBusinesses,
          totalUsers,
          activeSubscriptions,
          trialSubscriptions: subscriptions.filter((s) => s.status === 'trialing').length,
          expiringSoonCount: expiringSoon.length,
          mrrPaise,
          subPaymentsCount: periodSubPayments.length,
          subPaymentsTotalPaise,
          netSubRevenuePaise,
          pendingRefundsCount: pendingRefunds.length,
          pendingRefundsPaise,
          totalBookings,
          totalEquipment,
          totalAssets,
          openTicketsCount,
          grossRentalVolumePaise,
          refundsCount: periodRefunds.length,
          refundsTotalPaise,
        },
        charts: {
          dailyTrend,
          categoryDistribution: Object.entries(categoryDistribution).map(([name, count]) => ({
            name,
            count,
          })),
          planDistribution: Object.entries(planDistribution).map(([name, count]) => ({
            name,
            count,
          })),
        },
        recentBusinesses,
        topBusinesses,
        expiringSoon,
        recentTickets,
        recentAudits,
        recentRefunds,
      };
    }
  );

  // ---------------- BUSINESSES ----------------
  app.get(
    '/admin/businesses',
    { preHandler: requirePlatformPermission('business.view') },
    async (req) => {
      const { status, category, search } = req.query;
      const { page, limit, skip } = getPagination(req.query);
      const filter = {};
      if (status && status !== 'all') filter.status = status;
      if (category && category !== 'all') {
        const bizIdsWithEquip = await Equipment.distinct('businessId', {
          categorySlug: category,
          status: { $ne: 'archived' },
        });
        filter.$or = [
          { primaryCategorySlug: category },
          ...(bizIdsWithEquip.length ? [{ _id: { $in: bizIdsWithEquip } }] : []),
        ];
      }
      if (search && String(search).trim()) {
        const re = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
        const searchOr = [{ name: re }, { phone: re }, { town: re }];
        if (filter.$or) {
          filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
          delete filter.$or;
        } else {
          filter.$or = searchOr;
        }
      }

      const [businesses, total, activeCount, pendingCount, suspendedCount] = await Promise.all([
        Business.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .populate('ownerId', 'name phone email lastLoginAt'),
        Business.countDocuments(filter),
        Business.countDocuments({ status: 'active' }),
        Business.countDocuments({ status: 'pending' }),
        Business.countDocuments({ status: 'suspended' }),
      ]);

      const bizIds = businesses.map((b) => b._id);
      const [subs, equipCatAgg, bookingActivityAgg] = await Promise.all([
        Subscription.find({ businessId: { $in: bizIds } }).populate('planId', 'name monthlyPricePaise'),
        bizIds.length
          ? Equipment.aggregate([
              { $match: { businessId: { $in: bizIds }, status: { $ne: 'archived' } } },
              { $group: { _id: '$businessId', categories: { $addToSet: '$categorySlug' } } },
            ])
          : [],
        bizIds.length
          ? Booking.aggregate([
              { $match: { businessId: { $in: bizIds } } },
              { $group: { _id: '$businessId', lastBookingAt: { $max: '$createdAt' }, totalBookings: { $sum: 1 } } },
            ])
          : [],
      ]);
      const subMap = new Map(subs.map((s) => [String(s.businessId), s]));
      const equipCatMap = new Map(equipCatAgg.map((e) => [String(e._id), (e.categories || []).filter(Boolean)]));
      const bookingActMap = new Map(bookingActivityAgg.map((a) => [String(a._id), a]));

      return {
        businesses: businesses.map((b) => {
          const idStr = String(b._id);
          const act = bookingActMap.get(idStr);
          return {
            ...b.toObject(),
            subscription: subMap.get(idStr) || null,
            equipmentCategories: equipCatMap.get(idStr) || [],
            lastBookingAt: act?.lastBookingAt || null,
            totalBookings: act?.totalBookings || 0,
          };
        }),
        summary: { activeCount, pendingCount, suspendedCount },
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }
  );

  app.post(
    '/admin/businesses',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req, reply) => {
      const schema = z.object({
        businessName: z.string().min(2),
        ownerName: z.string().min(2),
        phone: indianPhoneRequired,
        email: z.string().email().optional().or(z.literal('')),
        password: z.string().min(6),
        primaryCategorySlug: z.string().default('construction-equipment'),
        town: z.string().optional().default(''),
        district: z.string().optional().default('Kanyakumari'),
        planId: z.string().optional(),
        status: z.enum(['active', 'pending']).default('active'),
      });
      const body = schema.parse(req.body);

      const existingOwner = await User.findOne({ phone: body.phone.trim() });
      if (existingOwner) {
        throw new AppError(
          'A user with this mobile number already exists. Use a different mobile number.',
          409,
          'PHONE_EXISTS'
        );
      }
      const passwordHash = await bcrypt.hash(body.password, 10);
      const owner = await User.create({
        name: body.ownerName.trim(),
        phone: body.phone.trim(),
        email: body.email ? body.email.trim().toLowerCase() : undefined,
        passwordHash,
        userType: 'business_owner',
        status: 'active',
      });

      const business = await Business.create({
        name: body.businessName.trim(),
        ownerId: owner._id,
        phone: body.phone.trim(),
        email: body.email ? body.email.trim().toLowerCase() : undefined,
        primaryCategorySlug: body.primaryCategorySlug,
        town: body.town,
        district: body.district,
        status: body.status,
      });

      await BusinessMember.create({
        businessId: business._id,
        userId: owner._id,
        isOwner: true,
        status: 'active',
      });

      const plan = body.planId
        ? await SubscriptionPlan.findById(body.planId)
        : await SubscriptionPlan.findOne({ slug: 'starter' });
      if (plan) {
        const now = new Date();
        const renewal = new Date(now);
        const durationDays =
          plan.monthlyPricePaise > 0 && !plan.trialDays ? 30 : plan.trialDays || 30;
        renewal.setDate(renewal.getDate() + durationDays);
        await Subscription.create({
          businessId: business._id,
          planId: plan._id,
          billingCycle: 'monthly',
          status: 'active',
          startDate: now,
          renewalDate: renewal,
          amountPaise: plan.monthlyPricePaise,
          entitlements: {
            maxEquipment: plan.limits?.maxEquipment,
            maxAssets: plan.limits?.maxAssets,
            maxStaff: plan.limits?.maxStaff,
            maxBranches: plan.limits?.maxBranches,
          },
        });
      }

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'business.create',
        targetType: 'Business',
        targetId: business._id,
        details: { name: business.name, phone: business.phone },
      });

      return reply.code(201).send({ business });
    }
  );

  app.post(
    '/admin/businesses/:id/reset-password',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const schema = z.object({
        password: z.string().min(6),
        reason: z.string().optional().default('Admin password reset'),
      });
      const { password, reason } = schema.parse(req.body);
      const business = assertFound(await Business.findById(req.params.id), 'Business not found');
      const passwordHash = await bcrypt.hash(password, 10);
      await User.findByIdAndUpdate(business.ownerId, { $set: { passwordHash } });
      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'business.reset_password',
        targetType: 'Business',
        targetId: business._id,
        details: { businessName: business.name, reason },
      });
      return { success: true };
    }
  );

  app.patch(
    '/admin/businesses/:id',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const schema = z.object({
        name: z.string().min(2).optional(),
        phone: indianPhoneRequired.optional(),
        email: z.string().email().optional().or(z.literal('')),
        address: z.string().optional(),
        gstin: z.string().optional(),
        town: z.string().optional(),
        district: z.string().optional(),
        primaryCategorySlug: z.string().optional(),
        status: z.enum(['active', 'pending', 'suspended']).optional(),
      });
      const body = schema.parse(req.body);
      const business = assertFound(
        await Business.findByIdAndUpdate(req.params.id, { $set: body }, { new: true }),
        'Business not found'
      );
      return { business };
    }
  );

  app.post(
    '/admin/businesses/:id/status',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const schema = z.object({
        status: z.enum(['active', 'pending', 'suspended']),
        reason: z.string().optional().default(''),
      });
      const body = schema.parse(req.body);

      const business = assertFound(await Business.findById(req.params.id), 'Business not found');
      const prevStatus = business.status;
      business.status = body.status;
      business.suspensionReason = body.status === 'suspended' ? body.reason : '';
      await business.save();

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: `business.${body.status}`,
        targetType: 'Business',
        targetId: business._id,
        details: { prevStatus, newStatus: body.status, reason: body.reason },
      });

      const statusMessages = {
        active: {
          title: 'Account Approved & Active',
          body: `Your business "${business.name}" is now active. You can manage equipment and bookings.`,
        },
        suspended: {
          title: 'Account Suspended',
          body: `Your business "${business.name}" has been suspended.${body.reason ? ` Reason: ${body.reason}` : ''}`,
        },
        pending: {
          title: 'Account Under Review',
          body: `Your business "${business.name}" is currently pending Super Admin approval.`,
        },
      };
      const msg = statusMessages[body.status];
      if (msg) {
        await createTenantNotification({
          businessId: business._id,
          title: msg.title,
          body: msg.body,
          type: `business_${body.status}`,
          meta: { businessId: String(business._id) },
        });
      }

      return { business };
    }
  );

async function cascadeDeleteBusinesses(businesses) {
  const list = Array.isArray(businesses) ? businesses.filter(Boolean) : [];
  if (list.length === 0) {
    return { businesses: 0, orphanUsers: 0 };
  }
  const bizIds = list.map((b) => b._id);

  const memberships = await BusinessMember.find({ businessId: { $in: bizIds } }).select('userId');
  const candidateUserIds = Array.from(
    new Set([
      ...list.map((b) => (b.ownerId ? String(b.ownerId) : '')),
      ...memberships.map((m) => (m.userId ? String(m.userId) : '')),
    ].filter(Boolean))
  );

  const [
    bookingsRes,
    invoicesRes,
    paymentsRes,
    expensesRes,
    maintenanceRes,
    customersRes,
    assetsRes,
    equipmentRes,
    attendanceRes,
    salariesRes,
    branchesRes,
    rolesRes,
    membersRes,
    ticketsRes,
    notificationsRes,
    subPaymentsRes,
    subsRes,
    tenantAuditRes,
  ] = await Promise.all([
    Booking.deleteMany({ businessId: { $in: bizIds } }),
    Invoice.deleteMany({ businessId: { $in: bizIds } }),
    Payment.deleteMany({ businessId: { $in: bizIds } }),
    Expense.deleteMany({ businessId: { $in: bizIds } }),
    MaintenanceRecord.deleteMany({ businessId: { $in: bizIds } }),
    Customer.deleteMany({ businessId: { $in: bizIds } }),
    EquipmentAsset.deleteMany({ businessId: { $in: bizIds } }),
    Equipment.deleteMany({ businessId: { $in: bizIds } }),
    StaffAttendance.deleteMany({ businessId: { $in: bizIds } }),
    StaffSalary.deleteMany({ businessId: { $in: bizIds } }),
    Branch.deleteMany({ businessId: { $in: bizIds } }),
    TenantRole.deleteMany({ businessId: { $in: bizIds } }),
    BusinessMember.deleteMany({ businessId: { $in: bizIds } }),
    SupportTicket.deleteMany({ businessId: { $in: bizIds } }),
    Notification.deleteMany({ businessId: { $in: bizIds } }),
    SubscriptionPayment.deleteMany({ businessId: { $in: bizIds } }),
    Subscription.deleteMany({ businessId: { $in: bizIds } }),
    AuditLog.deleteMany({ businessId: { $in: bizIds }, scope: 'tenant' }),
  ]);

  let orphanUsersDeleted = 0;
  if (candidateUserIds.length > 0) {
    const [remainingMembers, remainingOwned] = await Promise.all([
      BusinessMember.find({ userId: { $in: candidateUserIds } }).select('userId'),
      Business.find({ ownerId: { $in: candidateUserIds }, _id: { $nin: bizIds } }).select('ownerId'),
    ]);
    const stillLinked = new Set([
      ...remainingMembers.map((m) => String(m.userId)),
      ...remainingOwned.map((b) => String(b.ownerId)),
    ]);
    const orphanIds = candidateUserIds.filter((uid) => !stillLinked.has(uid));
    if (orphanIds.length > 0) {
      const userDel = await User.deleteMany({
        _id: { $in: orphanIds },
        userType: { $in: ['business_owner', 'business_employee'] },
      });
      orphanUsersDeleted = userDel?.deletedCount || 0;
    }
  }

  const bizDel = await Business.deleteMany({ _id: { $in: bizIds } });
  return {
    businesses: bizDel?.deletedCount || 0,
    bookings: bookingsRes?.deletedCount || 0,
    invoices: invoicesRes?.deletedCount || 0,
    payments: paymentsRes?.deletedCount || 0,
    expenses: expensesRes?.deletedCount || 0,
    maintenance: maintenanceRes?.deletedCount || 0,
    customers: customersRes?.deletedCount || 0,
    assets: assetsRes?.deletedCount || 0,
    equipment: equipmentRes?.deletedCount || 0,
    attendance: attendanceRes?.deletedCount || 0,
    salaries: salariesRes?.deletedCount || 0,
    branches: branchesRes?.deletedCount || 0,
    roles: rolesRes?.deletedCount || 0,
    members: membersRes?.deletedCount || 0,
    tickets: ticketsRes?.deletedCount || 0,
    notifications: notificationsRes?.deletedCount || 0,
    subscriptionPayments: subPaymentsRes?.deletedCount || 0,
    subscriptions: subsRes?.deletedCount || 0,
    tenantAuditLogs: tenantAuditRes?.deletedCount || 0,
    orphanUsers: orphanUsersDeleted,
  };
}

  app.delete(
    '/admin/businesses/:id',
    { preHandler: requirePlatformPermission('business.suspend') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id), 'Business not found');
      const confirmName = String(
        req.body?.confirmName ?? req.query?.confirmName ?? ''
      ).trim();
      const expectedName = String(business.name || '').trim();
      if (!confirmName || confirmName !== expectedName) {
        throw new AppError(
          `Please type the exact business name "${expectedName}" to permanently delete this business.`,
          400,
          'CONFIRM_NAME_MISMATCH'
        );
      }

      const deletedCounts = await cascadeDeleteBusinesses([business]);
      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'business.delete',
        targetType: 'Business',
        targetId: business._id,
        details: { name: business.name, deletedCounts },
      });
      return { deleted: true, deletedCounts };
    }
  );

  app.post(
    '/admin/businesses/bulk-action',
    { preHandler: requirePlatformPermission('business.suspend') },
    async (req) => {
      const schema = z.object({
        ids: z.array(z.string()).min(1),
        action: z.enum(['activate', 'suspend', 'delete']),
        confirmText: z.string().optional(),
      });
      const { ids, action, confirmText } = schema.parse(req.body);
      let deletedCounts = null;
      if (action === 'delete') {
        if (String(confirmText || '').trim() !== 'DELETE') {
          throw new AppError(
            'Please type "DELETE" to permanently delete selected businesses.',
            400,
            'CONFIRM_TEXT_MISMATCH'
          );
        }
        const targets = await Business.find({ _id: { $in: ids } });
        deletedCounts = await cascadeDeleteBusinesses(targets);
      } else {
        const status = action === 'activate' ? 'active' : 'suspended';
        await Business.updateMany({ _id: { $in: ids } }, { $set: { status } });
      }
      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: `business.bulk_${action}`,
        targetType: 'Business',
        targetId: ids.join(','),
        details: { count: ids.length, ...(deletedCounts ? { deletedCounts } : {}) },
      });
      return { success: true, count: ids.length, ...(deletedCounts ? { deletedCounts } : {}) };
    }
  );

  // ---------------- CATEGORIES ----------------
  app.get(
    '/admin/categories',
    { preHandler: requirePlatformPermission('category.manage') },
    async (req) => {
      const { status, search } = req.query;
      const { page, limit, skip } = getPagination(req.query);
      const filter = {};
      if (status === 'active') filter.isActive = true;
      if (status === 'disabled') filter.isActive = false;
      if (search && String(search).trim()) {
        filter.name = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
      }

      const [categories, total] = await Promise.all([
        Category.find(filter).sort({ createdAt: -1, displayOrder: 1 }).skip(skip).limit(limit),
        Category.countDocuments(filter),
      ]);
      return {
        categories,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }
  );

  app.post(
    '/admin/categories',
    { preHandler: requirePlatformPermission('category.manage') },
    async (req, reply) => {
      const schema = z.object({
        name: z.string().min(2),
        nameTa: z.string().optional().default(''),
        slug: z.string().min(2),
        description: z.string().optional().default(''),
        icon: z.string().optional().default('Build'),
        displayOrder: z.number().int().optional().default(0),
        isLaunchFocus: z.boolean().default(false),
        isActive: z.boolean().default(true),
        requiresMeterFuel: z.boolean().default(false),
        enabledRentalUnits: z
          .array(z.enum(['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom']))
          .default(['hour', 'day', 'week', 'month', 'fixed']),
        subcategories: z.array(z.any()).default([]),
        attributes: z.array(z.any()).default([]),
        bookingAttributes: z.array(z.any()).default([]),
      });
      const body = schema.parse(req.body);
      const category = await Category.create(body);
      return reply.code(201).send({ category });
    }
  );

  app.patch(
    '/admin/categories/:id',
    { preHandler: requirePlatformPermission('category.manage') },
    async (req) => {
      const body = categoryUpdateSchema.parse(req.body || {});
      const category = assertFound(
        await Category.findByIdAndUpdate(req.params.id, { $set: body }, { new: true }),
        'Category not found'
      );
      return { category };
    }
  );

  app.delete(
    '/admin/categories/:id',
    { preHandler: requirePlatformPermission('category.manage') },
    async (req) => {
      assertFound(await Category.findByIdAndDelete(req.params.id), 'Category not found');
      return { deleted: true };
    }
  );

  app.post(
    '/admin/categories/bulk-action',
    { preHandler: requirePlatformPermission('category.manage') },
    async (req) => {
      const schema = z.object({
        ids: z.array(z.string()).min(1),
        action: z.enum(['enable', 'disable', 'delete']),
      });
      const { ids, action } = schema.parse(req.body);
      if (action === 'delete') {
        await Category.deleteMany({ _id: { $in: ids } });
      } else {
        await Category.updateMany({ _id: { $in: ids } }, { $set: { isActive: action === 'enable' } });
      }
      return { success: true, count: ids.length };
    }
  );

  // ---------------- PLANS ----------------
  app.get(
    '/admin/plans',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async () => {
      const plans = await SubscriptionPlan.find().sort({ createdAt: -1, displayOrder: 1 });
      return { plans };
    }
  );

  app.post(
    '/admin/plans',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req, reply) => {
      const schema = z.object({
        name: z.string().min(2),
        slug: z.string().min(2),
        monthlyPricePaise: z.number().int().min(0),
        annualPricePaise: z.number().int().min(0),
        trialDays: z.number().int().min(0).default(14),
        isActive: z.boolean().default(true),
        limits: z
          .object({
            maxEquipment: z.number().int().min(1),
            maxAssets: z.number().int().min(1),
            maxStaff: z.number().int().min(1),
            maxBranches: z.number().int().min(1),
          })
          .optional(),
        features: z.array(z.string()).default([]),
      });
      const body = schema.parse(req.body);
      const plan = await SubscriptionPlan.create(body);
      return reply.code(201).send({ plan });
    }
  );

  app.patch(
    '/admin/plans/:id',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const body = planUpdateSchema.parse(req.body || {});
      const plan = assertFound(
        await SubscriptionPlan.findByIdAndUpdate(req.params.id, { $set: body }, { new: true }),
        'Plan not found'
      );
      return { plan };
    }
  );

  app.delete(
    '/admin/plans/:id',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const inUse = await Subscription.exists({
        planId: req.params.id,
        status: { $in: ['active', 'trialing', 'expiring'] },
      });
      if (inUse) {
        throw new AppError(
          'Cannot delete a plan that has active or trialing subscriptions',
          409,
          'PLAN_IN_USE'
        );
      }
      assertFound(await SubscriptionPlan.findByIdAndDelete(req.params.id), 'Plan not found');
      return { deleted: true };
    }
  );

  // ---------------- USERS ----------------
  app.get(
    '/admin/users',
    { preHandler: requirePlatformPermission('users.view') },
    async (req) => {
      const { userType, status, search } = req.query;
      const { page, limit, skip } = getPagination(req.query);
      const filter = {};
      if (userType && userType !== 'all') filter.userType = userType;
      if (status && status !== 'all') filter.status = status;
      if (search && String(search).trim()) {
        const re = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
        filter.$or = [{ name: re }, { phone: re }, { email: re }];
      }

      const [users, total] = await Promise.all([
        User.find(filter).select('-passwordHash').sort({ createdAt: -1 }).skip(skip).limit(limit),
        User.countDocuments(filter),
      ]);

      const userIds = users.map((u) => u._id);
      const memberships = userIds.length
        ? await BusinessMember.find({ userId: { $in: userIds } }).select('userId businessId isOwner')
        : [];
      const bizIds = [...new Set(memberships.map((m) => String(m.businessId)).filter(Boolean))];
      const subs = bizIds.length
        ? await Subscription.find({ businessId: { $in: bizIds } }).populate('planId', 'name')
        : [];
      const subByBiz = new Map(subs.map((s) => [String(s.businessId), s]));
      const memByUser = new Map();
      for (const m of memberships) {
        const uid = String(m.userId);
        if (!memByUser.has(uid) || m.isOwner) memByUser.set(uid, m);
      }

      const nowMs = Date.now();
      const enrichedUsers = users.map((u) => {
        const obj = u.toObject();
        const mem = memByUser.get(String(u._id));
        const sub = mem ? subByBiz.get(String(mem.businessId)) : null;
        if (sub) {
          const expiresAt = sub.renewalDate || sub.currentPeriodEnd || sub.trialEndsAt || null;
          const daysLeft = expiresAt ? Math.ceil((new Date(expiresAt).getTime() - nowMs) / 86400000) : null;
          obj.subscriptionSummary = {
            planName: sub.planId?.name || (sub.status === 'trialing' ? 'Free Trial' : 'Plan'),
            status: sub.status,
            expiresAt,
            daysLeft,
            amountPaise: sub.amountPaise || sub.planId?.monthlyPricePaise || 0,
          };
        } else {
          obj.subscriptionSummary = null;
        }
        return obj;
      });

      return {
        users: enrichedUsers,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }
  );

  app.get(
    '/admin/users/:id/details',
    { preHandler: requirePlatformPermission('users.view') },
    async (req) => {
      const user = assertFound(
        await User.findById(req.params.id).select('-passwordHash'),
        'User not found'
      );
      const memberships = await BusinessMember.find({ userId: user._id }).populate(
        'businessId',
        'name town district phone primaryCategorySlug status'
      );
      const businessIds = memberships
        .map((m) => m.businessId?._id)
        .filter(Boolean);

      const startOfToday = startOfIstDay();

      const [equipment, branches, categories, staffMembers, subscriptions, allBookings] = await Promise.all([
        businessIds.length
          ? Equipment.find({ businessId: { $in: businessIds }, status: { $ne: 'archived' } })
            .populate('branchId', 'name town')
            .sort({ createdAt: -1 })
          : [],
        businessIds.length
          ? Branch.find({ businessId: { $in: businessIds } }).sort({ name: 1 })
          : [],
        Category.find({}).select('slug name attributes'),
        businessIds.length
          ? BusinessMember.find({ businessId: { $in: businessIds } })
            .populate('userId', 'name phone email status lastLoginAt userType')
            .populate('roleIds', 'name')
            .sort({ isOwner: -1, createdAt: 1 })
          : [],
        businessIds.length
          ? Subscription.find({ businessId: { $in: businessIds } }).populate('planId', 'name monthlyPricePaise')
          : [],
        businessIds.length
          ? Booking.find({ businessId: { $in: businessIds } })
            .populate('customerId', 'name phone')
            .sort({ createdAt: -1 })
            .limit(100)
          : [],
      ]);

      const nowMs = Date.now();
      const enrichedSubs = subscriptions.map((s) => {
        const obj = s.toObject();
        const expiresAt = s.renewalDate || s.currentPeriodEnd || s.trialEndsAt || null;
        obj.expiresAt = expiresAt;
        obj.daysLeft = expiresAt ? Math.ceil((new Date(expiresAt).getTime() - nowMs) / 86400000) : null;
        return obj;
      });

      const orderSummary = {
        todayCount: 0,
        todayRevenuePaise: 0,
        totalCount: 0,
        activeCount: 0,
        totalRevenuePaise: 0,
        pendingPaise: 0,
      };
      for (const b of allBookings) {
        const totalAmt = b.pricing?.totalAmountPaise || 0;
        const paidAmt = b.pricing?.paidAmountPaise || 0;
        const isExcluded = ['cancelled', 'quotation'].includes(b.status);
        if (!isExcluded) {
          orderSummary.totalCount += 1;
          orderSummary.totalRevenuePaise += totalAmt;
          orderSummary.pendingPaise += b.pricing?.balancePaise ?? Math.max(0, totalAmt - paidAmt);
        }
        if (['confirmed', 'dispatched', 'active'].includes(b.status)) {
          orderSummary.activeCount += 1;
        }
        if (new Date(b.createdAt) >= startOfToday && !isExcluded) {
          orderSummary.todayCount += 1;
          orderSummary.todayRevenuePaise += totalAmt;
        }
      }

      const categoryMap = {};
      for (const c of categories) {
        categoryMap[c.slug] = {
          name: c.name,
          attributes: (c.attributes || []).reduce((acc, a) => {
            acc[a.key] = { label: a.label, unit: a.unit || '' };
            return acc;
          }, {}),
        };
      }

      return {
        user,
        memberships,
        staffMembers,
        subscriptions: enrichedSubs,
        orderSummary,
        recentBookings: allBookings.slice(0, 25),
        equipment,
        branches,
        categoryMap,
      };
    }
  );

  app.patch(
    '/admin/users/:id',
    { preHandler: requirePlatformPermission('users.manage') },
    async (req) => {
      const schema = z.object({
        name: z.string().min(2).optional(),
        email: z.string().email().optional().or(z.literal('')),
        status: z.enum(['active', 'suspended']).optional(),
      });
      const body = schema.parse(req.body);
      const prevUser = assertFound(
        await User.findById(req.params.id).select('email userType').lean(),
        'User not found'
      );
      if (prevUser.userType === 'super_admin' && req.user.userType !== 'super_admin') {
        throw new AppError(
          'Only super admin can modify a super admin account',
          403,
          'FORBIDDEN_SUPER_ADMIN'
        );
      }
      const userSet = {};
      const userUnset = {};
      if (body.name !== undefined) userSet.name = body.name.trim();
      if (body.status !== undefined) userSet.status = body.status;
      if (body.email !== undefined) {
        const cleanEmail = body.email.trim().toLowerCase();
        const prevEmail = String(prevUser.email || '').trim().toLowerCase();
        if (cleanEmail) {
          const dup = await User.findOne({ email: cleanEmail, _id: { $ne: req.params.id } });
          if (dup) throw new AppError('Email is already registered to another user', 409, 'EMAIL_EXISTS');
          userSet.email = cleanEmail;
          if (prevEmail !== cleanEmail) userUnset.googleId = 1;
        } else {
          userUnset.email = 1;
          userUnset.googleId = 1;
        }
      }
      const updateOps = {};
      if (Object.keys(userSet).length > 0) updateOps.$set = userSet;
      if (Object.keys(userUnset).length > 0) updateOps.$unset = userUnset;
      const user = assertFound(
        await User.findByIdAndUpdate(req.params.id, updateOps, { new: true }).select('-passwordHash'),
        'User not found'
      );
      return { user };
    }
  );

  app.post(
    '/admin/users/:id/reset-password',
    { preHandler: requirePlatformPermission('users.manage') },
    async (req) => {
      const schema = z.object({
        password: z.string().min(6),
        reason: z.string().min(3),
      });
      const { password, reason } = schema.parse(req.body);
      const targetUser = assertFound(await User.findById(req.params.id), 'User not found');
      if (targetUser.userType === 'super_admin' && req.user.userType !== 'super_admin') {
        throw new AppError(
          'Only super admin can reset a super admin password',
          403,
          'FORBIDDEN_SUPER_ADMIN'
        );
      }
      const passwordHash = await bcrypt.hash(password, 10);
      await User.findByIdAndUpdate(targetUser._id, { $set: { passwordHash } });

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'user.reset_password',
        targetType: 'User',
        targetId: targetUser._id,
        details: { targetName: targetUser.name, targetPhone: targetUser.phone, reason },
      });

      const membership = await BusinessMember.findOne({ userId: targetUser._id }).select('businessId');
      if (membership?.businessId) {
        await createTenantNotification({
          businessId: membership.businessId,
          type: 'account_security',
          title: 'Password Updated by Support',
          body: `Your account password was reset by platform support (${reason}). Please use your new password to sign in.`,
          meta: { userId: String(targetUser._id) },
        });
      }

      return { success: true };
    }
  );

  app.patch(
    '/admin/users/:id/status',
    { preHandler: requirePlatformPermission('users.manage') },
    async (req) => {
      const schema = z.object({
        status: z.enum(['active', 'suspended']),
        reason: z.string().optional().default('Admin status update'),
      });
      const body = schema.parse(req.body);
      const targetUser = assertFound(await User.findById(req.params.id).select('userType'), 'User not found');
      if (targetUser.userType === 'super_admin' && req.user.userType !== 'super_admin') {
        throw new AppError(
          'Only super admin can change a super admin status',
          403,
          'FORBIDDEN_SUPER_ADMIN'
        );
      }
      const user = assertFound(
        await User.findByIdAndUpdate(req.params.id, { $set: { status: body.status } }, { new: true }).select(
          '-passwordHash'
        ),
        'User not found'
      );
      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: `user.${body.status}`,
        targetType: 'User',
        targetId: user._id,
        details: { targetName: user.name, reason: body.reason },
      });
      return { user };
    }
  );

  app.delete(
    '/admin/users/:id',
    { preHandler: requirePlatformPermission('users.manage') },
    async (req) => {
      const targetUser = await User.findById(req.params.id).select('userType');
      if (!targetUser || targetUser.userType === 'super_admin') {
        throw new AppError('User not found or cannot delete super admin', 404, 'NOT_FOUND');
      }
      const ownsBusiness = await Business.exists({ ownerId: targetUser._id });
      if (ownsBusiness) {
        throw new AppError(
          'Cannot delete a user who owns a business. Delete or transfer the business first.',
          409,
          'USER_OWNS_BUSINESS'
        );
      }
      await User.deleteOne({ _id: targetUser._id, userType: { $ne: 'super_admin' } });
      return { deleted: true };
    }
  );

  app.post(
    '/admin/users/bulk-action',
    { preHandler: requirePlatformPermission('users.manage') },
    async (req) => {
      const schema = z.object({
        ids: z.array(z.string()).min(1),
        action: z.enum(['activate', 'suspend', 'delete']),
      });
      const { ids, action } = schema.parse(req.body);
      const safeFilter = { _id: { $in: ids }, userType: { $ne: 'super_admin' } };
      if (action === 'delete') {
        const owningUserIds = await Business.distinct('ownerId', { ownerId: { $in: ids } });
        if (owningUserIds.length > 0) {
          throw new AppError(
            'Cannot delete users who own a business. Delete or transfer those businesses first.',
            409,
            'USER_OWNS_BUSINESS'
          );
        }
        await User.deleteMany(safeFilter);
      } else {
        await User.updateMany(safeFilter, {
          $set: { status: action === 'activate' ? 'active' : 'suspended' },
        });
      }
      return { success: true, count: ids.length };
    }
  );

  // ---------------- SUBSCRIPTIONS ----------------
  app.get(
    '/admin/reports/subscriptions',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const { period = 'month', fromDate, toDate, status = 'all' } = req.query || {};
      const now = new Date();
      let start = null;
      let end = endOfIstDay(now);
      if (fromDate || toDate) {
        start = fromDate ? parseIstDateStart(fromDate) : new Date(0);
        end = toDate ? parseIstDateEnd(toDate) : end;
      } else if (period === 'today') {
        start = startOfIstDay(now);
      } else if (period === 'week') {
        start = addIstDays(now, -6);
      } else if (period === 'month') {
        start = startOfIstMonth(now);
      } else if (period === 'year') {
        start = startOfIstYear(now);
      } else {
        start = null;
        end = null;
      }

      const dateFilter = (field) => (start && end ? { [field]: { $gte: start, $lte: end } } : {});
      const subFilter = {};
      if (status && status !== 'all') subFilter.status = status;

      const [subscriptions, payments, platformExpenses, pendingBills, otpLogs] = await Promise.all([
        Subscription.find(subFilter)
          .populate('businessId', 'name town phone status')
          .populate('planId', 'name monthlyPricePaise annualPricePaise')
          .sort({ createdAt: -1 }),
        SubscriptionPayment.find({
          ...dateFilter('createdAt'),
        })
          .populate('businessId', 'name town phone')
          .sort({ createdAt: -1 }),
        PlatformExpense.find({
          status: { $ne: 'pending' },
          ...dateFilter('expenseDate'),
        }).sort({ expenseDate: -1, createdAt: -1 }),
        PlatformExpense.find({ status: 'pending' }).sort({ dueDate: 1, createdAt: -1 }),
        OtpUsageLog.find({
          ...dateFilter('createdAt'),
        }).sort({ createdAt: -1 }),
      ]);

      const inRangeSubscriptions =
        start && end
          ? subscriptions.filter((s) => {
            const dt = new Date(s.startDate || s.createdAt).getTime();
            return dt >= start.getTime() && dt <= end.getTime();
          })
          : subscriptions;

      let grossCollectedPaise = 0;
      let refundedPaise = 0;
      let pendingRefundsPaise = 0;
      let paymentsCount = 0;
      let refundsCount = 0;

      const planMap = new Map();
      const ensurePlan = (name) => {
        const key = name || 'Unknown Plan';
        if (!planMap.has(key)) {
          planMap.set(key, {
            planName: key,
            subscriptionsCount: 0,
            activeCount: 0,
            trialingCount: 0,
            collectedPaise: 0,
            refundedPaise: 0,
            netPaise: 0,
          });
        }
        return planMap.get(key);
      };

      for (const s of subscriptions) {
        const pRow = ensurePlan(s.planId?.name);
        pRow.subscriptionsCount += 1;
        if (s.status === 'active') pRow.activeCount += 1;
        else if (s.status === 'trialing') pRow.trialingCount += 1;
      }

      const spanDays = start && end ? Math.ceil((end.getTime() - start.getTime()) / 86400000) : 365;
      const byMonth = period === 'year' || period === 'all' || spanDays > 45;
      const bucketMap = new Map();
      const getBucket = (dt) => {
        const d = new Date(dt || Date.now());
        const key = byMonth ? getIstMonthKey(d) : getIstDayKey(d);
        if (!bucketMap.has(key)) {
          const label = byMonth
            ? formatIstDate(d, { month: 'short', year: 'numeric' })
            : formatIstDate(d, { day: '2-digit', month: 'short', year: 'numeric' });
          bucketMap.set(key, { key, label, paymentsCount: 0, collectedPaise: 0, refundedPaise: 0, netPaise: 0 });
        }
        return bucketMap.get(key);
      };

      for (const p of payments) {
        const pRow = ensurePlan(p.planName);
        const bRow = getBucket(p.createdAt);
        if (p.transactionType === 'refund') {
          if (p.status === 'refunded') {
            refundedPaise += p.amountPaise || 0;
            refundsCount += 1;
            pRow.refundedPaise += p.amountPaise || 0;
            bRow.refundedPaise += p.amountPaise || 0;
          } else if (['pending', 'processing'].includes(p.status)) {
            pendingRefundsPaise += p.amountPaise || 0;
          }
        } else if (p.status === 'succeeded') {
          grossCollectedPaise += p.amountPaise || 0;
          paymentsCount += 1;
          pRow.collectedPaise += p.amountPaise || 0;
          bRow.paymentsCount += 1;
          bRow.collectedPaise += p.amountPaise || 0;
        }
      }

      const planBreakdown = Array.from(planMap.values())
        .map((r) => ({ ...r, netPaise: r.collectedPaise - r.refundedPaise }))
        .sort((a, b) => b.netPaise - a.netPaise || b.subscriptionsCount - a.subscriptionsCount);

      const periodBreakdown = Array.from(bucketMap.values())
        .map((r) => ({ ...r, netPaise: r.collectedPaise - r.refundedPaise }))
        .sort((a, b) => b.key.localeCompare(a.key));

      const netRevenuePaise = grossCollectedPaise - refundedPaise;
      const platformExpensesPaise = platformExpenses.reduce((acc, e) => acc + (e.amountPaise || 0), 0);
      const pendingPlatformBillsPaise = pendingBills.reduce((acc, e) => acc + (e.amountPaise || 0), 0);
      let whatsappCount = 0;
      let whatsappCostPaise = 0;
      let smsCount = 0;
      let smsCostPaise = 0;
      for (const lg of otpLogs) {
        if (lg.channel === 'whatsapp') {
          whatsappCount += 1;
          whatsappCostPaise += lg.estimatedCostPaise || 0;
        } else {
          smsCount += 1;
          smsCostPaise += lg.estimatedCostPaise || 0;
        }
      }
      const totalOtpCostPaise = whatsappCostPaise + smsCostPaise;
      const gatewayFeesPaise = payments
        .filter((p) => p.gateway === 'razorpay_live' && p.status === 'succeeded' && p.transactionType !== 'refund')
        .reduce((acc, p) => acc + Math.round((p.amountPaise || 0) * 0.0236), 0);
      const totalPlatformCostPaise = platformExpensesPaise + totalOtpCostPaise + gatewayFeesPaise;
      const saasNetProfitPaise = netRevenuePaise - totalPlatformCostPaise;
      const profitMarginPercent = netRevenuePaise > 0 ? Math.round((saasNetProfitPaise / netRevenuePaise) * 100) : 0;

      return {
        summary: {
          grossCollectedPaise,
          refundedPaise,
          pendingRefundsPaise,
          netRevenuePaise,
          platformExpensesPaise,
          pendingPlatformBillsPaise,
          pendingBillsCount: pendingBills.length,
          totalOtpCostPaise,
          gatewayFeesPaise,
          totalPlatformCostPaise,
          saasNetProfitPaise,
          profitMarginPercent,
          paymentsCount,
          refundsCount,
          newSubscriptionsCount: inRangeSubscriptions.length,
          totalSubscriptionsCount: subscriptions.length,
          activeCount: subscriptions.filter((s) => s.status === 'active').length,
          trialingCount: subscriptions.filter((s) => s.status === 'trialing').length,
          expiringCount: subscriptions.filter((s) => s.status === 'expiring').length,
          expiredCount: subscriptions.filter((s) => ['expired', 'expiring'].includes(s.status)).length,
          cancelledCount: subscriptions.filter((s) => ['cancelled', 'suspended'].includes(s.status)).length,
        },
        planBreakdown,
        periodBreakdown,
        payments,
        subscriptions: inRangeSubscriptions,
        platformExpenses: [...pendingBills, ...platformExpenses],
        otpUsage: {
          whatsappCount,
          whatsappCostPaise,
          smsCount,
          smsCostPaise,
          totalCostPaise: totalOtpCostPaise,
          logs: otpLogs.slice(0, 50),
        },
      };
    }
  );

  app.get(
    '/admin/subscriptions',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const { status } = req.query;
      const { page, limit, skip } = getPagination(req.query);
      const filter = {};
      if (status && status !== 'all') filter.status = status;

      const [subscriptions, total] = await Promise.all([
        Subscription.find(filter)
          .populate('businessId', 'name town phone status')
          .populate('planId', 'name monthlyPricePaise')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        Subscription.countDocuments(filter),
      ]);
      return {
        subscriptions,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }
  );

  app.patch(
    '/admin/subscriptions/:id',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const schema = z.object({
        status: z.enum(['trialing', 'active', 'expiring', 'expired', 'cancelled', 'suspended']).optional(),
        planId: z.string().optional(),
        billingCycle: z.enum(['monthly', 'annual', 'trial']).optional(),
        startDate: z.string().optional(),
        renewalDate: z.string().optional(),
        amountPaise: z.number().int().min(0).optional(),
        extendDays: z.number().int().min(1).max(730).optional(),
      });
      const body = schema.parse(req.body);
      const sub = assertFound(await Subscription.findById(req.params.id), 'Subscription not found');
      if (body.status) sub.status = body.status;
      if (body.planId) {
        const plan = assertFound(await SubscriptionPlan.findById(body.planId), 'Plan not found');
        sub.planId = plan._id;
        sub.entitlements = {
          maxEquipment: plan.limits?.maxEquipment,
          maxAssets: plan.limits?.maxAssets,
          maxStaff: plan.limits?.maxStaff,
          maxBranches: plan.limits?.maxBranches,
        };
      }
      if (body.billingCycle) sub.billingCycle = body.billingCycle;
      if (body.startDate) sub.startDate = parseIstDateStart(body.startDate);
      if (body.renewalDate) {
        sub.renewalDate = parseIstDateEnd(body.renewalDate);
      } else if (body.extendDays) {
        const now = new Date();
        const base =
          sub.renewalDate && new Date(sub.renewalDate) > now
            ? new Date(sub.renewalDate)
            : now;
        base.setDate(base.getDate() + body.extendDays);
        sub.renewalDate = base;
      }
      if (sub.startDate && sub.renewalDate && new Date(sub.renewalDate) < new Date(sub.startDate)) {
        throw new AppError('Renewal date cannot be before start date', 400, 'INVALID_DATES');
      }
      if (body.amountPaise !== undefined) sub.amountPaise = body.amountPaise;
      await sub.save();

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'subscription.updated',
        targetType: 'Subscription',
        targetId: sub._id,
        details: {
          status: sub.status,
          billingCycle: sub.billingCycle,
          startDate: sub.startDate,
          renewalDate: sub.renewalDate,
          amountPaise: sub.amountPaise,
        },
      });
      return { subscription: sub };
    }
  );

  app.post(
    '/admin/subscriptions/manual-payment',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req, reply) => {
      const schema = z.object({
        businessId: z.string().min(1),
        planId: z.string().min(1),
        billingCycle: z.enum(['monthly', 'annual', 'trial']).default('monthly'),
        status: z.enum(['active', 'trialing']).default('active'),
        startDate: z.string().min(8),
        renewalDate: z.string().min(8),
        amountPaise: z.number().int().min(0).default(0),
        method: z.enum(['upi', 'cash', 'bank_transfer', 'card', 'other']).default('upi'),
        referenceNumber: z.string().optional().default(''),
        paidDate: z.string().optional().default(''),
        notes: z.string().optional().default(''),
      });
      const body = schema.parse(req.body || {});
      const business = assertFound(await Business.findById(body.businessId), 'Business not found');
      const plan = assertFound(await SubscriptionPlan.findById(body.planId), 'Plan not found');

      const startDt = parseIstDateStart(body.startDate);
      const renewalDt = parseIstDateEnd(body.renewalDate);
      if (renewalDt < startDt) {
        throw new AppError('Renewal date cannot be before start date', 400, 'INVALID_DATES');
      }
      const paidAt = body.paidDate ? new Date(`${body.paidDate.slice(0, 10)}T12:00:00.000+05:30`) : new Date();

      const sub = await Subscription.findOneAndUpdate(
        { businessId: business._id },
        {
          $set: {
            planId: plan._id,
            billingCycle: body.billingCycle,
            status: body.status,
            startDate: startDt,
            renewalDate: renewalDt,
            amountPaise: body.amountPaise,
            entitlements: {
              maxEquipment: plan.limits?.maxEquipment,
              maxAssets: plan.limits?.maxAssets,
              maxStaff: plan.limits?.maxStaff,
              maxBranches: plan.limits?.maxBranches,
            },
          },
        },
        { upsert: true, new: true }
      ).populate('planId', 'name monthlyPricePaise annualPricePaise');

      let payment = null;
      if (body.amountPaise > 0) {
        payment = await SubscriptionPayment.create({
          businessId: business._id,
          subscriptionId: sub._id,
          planId: plan._id,
          planName: plan.name,
          transactionType: 'payment',
          amountPaise: body.amountPaise,
          method: body.method,
          gateway: 'manual',
          razorpayPaymentId: body.referenceNumber.trim(),
          status: 'succeeded',
          notes: body.notes.trim() || `Manual ${body.method.toUpperCase()} payment recorded by Super Admin`,
          createdBy: req.user._id,
          createdAt: paidAt,
        });
      }

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'subscription.manual_payment',
        targetType: 'Subscription',
        targetId: sub._id,
        details: {
          businessName: business.name,
          planName: plan.name,
          billingCycle: body.billingCycle,
          amountPaise: body.amountPaise,
          method: body.method,
          referenceNumber: body.referenceNumber.trim(),
          startDate: body.startDate,
          renewalDate: body.renewalDate,
        },
      });

      const amtRupees = Math.round(body.amountPaise / 100);
      await createTenantNotification({
        businessId: business._id,
        title: body.amountPaise > 0 ? 'Subscription Activated!' : 'Plan Updated',
        body:
          body.amountPaise > 0
            ? `${plan.name} plan activated (₹${amtRupees} received via ${body.method.toUpperCase()}). Valid till ${formatIstDate(renewalDt)}.`
            : `Your plan has been updated to ${plan.name}. Valid till ${formatIstDate(renewalDt)}.`,
        type: 'subscription_payment',
        meta: { subscriptionId: String(sub._id) },
      });

      return reply.code(201).send({ subscription: sub, payment });
    }
  );

  app.post(
    '/admin/subscriptions/:id/refund',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const schema = z.object({
        amountPaise: z.number().int().min(1).optional(),
        notes: z.string().optional().default('Refund issued by Super Admin'),
      });
      const body = schema.parse(req.body || {});
      const sub = assertFound(
        await Subscription.findById(req.params.id).populate('planId'),
        'Subscription not found'
      );
      if (sub.status === 'cancelled') {
        throw new AppError(
          'Subscription is already cancelled or refunded',
          409,
          'SUBSCRIPTION_ALREADY_CANCELLED'
        );
      }
      const [paidAgg, refundedAgg] = await Promise.all([
        SubscriptionPayment.aggregate([
          { $match: { subscriptionId: sub._id, transactionType: 'payment', status: 'succeeded' } },
          { $group: { _id: null, total: { $sum: '$amountPaise' } } },
        ]),
        SubscriptionPayment.aggregate([
          {
            $match: {
              subscriptionId: sub._id,
              transactionType: 'refund',
              status: { $in: ['refunded', 'pending', 'processing'] },
            },
          },
          { $group: { _id: null, total: { $sum: '$amountPaise' } } },
        ]),
      ]);
      const recordedPaidPaise = paidAgg[0]?.total || 0;
      const maxRefundableBase = recordedPaidPaise > 0 ? recordedPaidPaise : sub.amountPaise || 0;
      const alreadyRefundedPaise = refundedAgg[0]?.total || 0;
      const remainingPaise = Math.max(0, maxRefundableBase - alreadyRefundedPaise);
      if (maxRefundableBase <= 0 || remainingPaise <= 0) {
        throw new AppError(
          'This subscription has already been fully refunded or has no refundable payment',
          409,
          'ALREADY_REFUNDED'
        );
      }
      const refundAmount = body.amountPaise ?? remainingPaise;
      if (refundAmount <= 0) {
        throw new AppError('Refund amount must be greater than ₹0', 400, 'INVALID_REFUND_AMOUNT');
      }
      if (refundAmount > remainingPaise) {
        throw new AppError(
          `Refund amount exceeds remaining refundable balance (₹${Math.round(remainingPaise / 100)})`,
          400,
          'REFUND_EXCEEDS_PAID'
        );
      }
      const refund = await SubscriptionPayment.create({
        businessId: sub.businessId,
        subscriptionId: sub._id,
        planId: sub.planId?._id,
        planName: sub.planId?.name || 'Plan',
        transactionType: 'refund',
        amountPaise: refundAmount,
        status: 'refunded',
        notes: body.notes,
        createdBy: req.user._id,
      });
      sub.status = 'cancelled';
      await sub.save();
      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'subscription.refund',
        targetType: 'Subscription',
        targetId: sub._id,
        details: { refundAmount, notes: body.notes },
      });

      const refundRupees = Math.round(refundAmount / 100);
      await createTenantNotification({
        businessId: sub.businessId,
        title: 'Subscription Refund Processed',
        body: `A refund of ₹${refundRupees} for ${sub.planId?.name || 'your plan'} has been processed.`,
        type: 'subscription_refund',
        meta: { refundId: String(refund._id) },
      });

      return { subscription: sub, refund };
    }
  );

  app.get(
    '/admin/refunds',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const { page, limit, skip } = getPagination(req.query);
      const filter = { transactionType: 'refund' };
      const [refunds, total] = await Promise.all([
        SubscriptionPayment.find(filter)
          .populate('businessId', 'name town phone')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        SubscriptionPayment.countDocuments(filter),
      ]);
      return {
        refunds,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }
  );

  app.post(
    '/admin/refunds/:refundId/approve',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const refund = assertFound(
        await SubscriptionPayment.findOne({ _id: req.params.refundId, transactionType: 'refund' }),
        'Refund request not found'
      );

      if (['refunded', 'rejected'].includes(refund.status)) {
        if (refund.status === body.status) {
          return { refund };
        }
        throw new AppError(
          `Cannot transition a ${refund.status} refund to ${body.status}`,
          409,
          'INVALID_REFUND_TRANSITION'
        );
      }
      if (refund.status === 'refunded') {
        return { refund };
      }
      if (refund.status === 'rejected') {
        throw new AppError('Cannot approve a rejected refund request', 409, 'INVALID_REFUND_TRANSITION');
      }
      refund.status = 'refunded';
      refund.adminReason = 'Refund approved & processed by Super Admin';
      refund.notes = 'Refund approved & processed by Super Admin';
      refund.refundHistory = [
        ...(refund.refundHistory || []),
        {
          status: 'refunded',
          reason: refund.adminReason,
          updatedByName: req.user?.name || 'Super Admin',
          updatedAt: new Date(),
        },
      ];
      await refund.save();

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'subscription.refund_approved',
        targetType: 'SubscriptionPayment',
        targetId: refund._id,
        details: { amountPaise: refund.amountPaise, businessId: refund.businessId },
      });

      const refundRupees = Math.round((refund.amountPaise || 0) / 100);
      await createTenantNotification({
        businessId: refund.businessId,
        title: 'Subscription Refund Approved',
        body: `Your refund of ₹${refundRupees} for ${refund.planName || 'your plan'} has been processed.`,
        type: 'subscription_refund',
        meta: { refundId: String(refund._id) },
      });

      return { refund };
    }
  );

  app.patch(
    '/admin/refunds/:refundId',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const schema = z.object({
        status: z.enum(['pending', 'processing', 'refunded', 'rejected']),
        reason: z.string().optional().default(''),
      });
      const body = schema.parse(req.body);
      const refund = assertFound(
        await SubscriptionPayment.findOne({ _id: req.params.refundId, transactionType: 'refund' }),
        'Refund request not found'
      );

      if (['refunded', 'rejected'].includes(refund.status)) {
        if (refund.status === body.status) {
          return { refund };
        }
        throw new AppError(
          `Cannot transition a ${refund.status} refund to ${body.status}`,
          409,
          'INVALID_REFUND_TRANSITION'
        );
      }

      refund.status = body.status;
      refund.adminReason = body.reason.trim();
      if (body.reason.trim()) {
        refund.notes = body.reason.trim();
      }
      refund.refundHistory = [
        ...(refund.refundHistory || []),
        {
          status: body.status,
          reason: refund.adminReason,
          updatedByName: req.user?.name || 'Super Admin',
          updatedAt: new Date(),
        },
      ];
      await refund.save();

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: `subscription.refund_${body.status}`,
        targetType: 'SubscriptionPayment',
        targetId: refund._id,
        details: { status: body.status, reason: refund.adminReason, amountPaise: refund.amountPaise, businessId: refund.businessId },
      });

      const refundRupees = Math.round((refund.amountPaise || 0) / 100);
      const statusLabel = {
        pending: 'Pending Review',
        processing: 'Processing',
        refunded: 'Refunded',
        rejected: 'Rejected',
      }[body.status] || body.status;

      await createTenantNotification({
        businessId: refund.businessId,
        title: `Refund ${statusLabel}`,
        body: `Refund of ₹${refundRupees} (${refund.planName || 'Plan'}) is now ${statusLabel}.${refund.adminReason ? ` Reason: ${refund.adminReason}` : ''}`,
        type: 'subscription_refund',
        meta: { refundId: String(refund._id), status: body.status },
      });

      return { refund };
    }
  );

  // ---------------- SUPPORT TICKETS ----------------
  app.get(
    '/admin/support',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async (req) => {
      const { status, search } = req.query;
      const { page, limit, skip } = getPagination(req.query);
      const filter = {};
      if (status && status !== 'all') filter.status = status;
      if (search && String(search).trim()) {
        const re = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
        filter.$or = [{ subject: re }, { ticketNumber: re }];
      }

      const [tickets, total] = await Promise.all([
        SupportTicket.find(filter)
          .populate('businessId', 'name phone town')
          .populate('createdBy', 'name phone')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        SupportTicket.countDocuments(filter),
      ]);
      return {
        tickets,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }
  );

  app.patch(
    '/admin/support/:id',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async (req) => {
      const schema = z.object({
        status: z.enum(['open', 'in_progress', 'waiting_customer', 'resolved', 'closed']).optional(),
        adminNotes: z.string().optional(),
      });
      const body = schema.parse(req.body);
      const ticket = assertFound(
        await SupportTicket.findByIdAndUpdate(req.params.id, { $set: body }, { new: true }),
        'Ticket not found'
      );
      await createTenantNotification({
        businessId: ticket.businessId,
        title: `Support Ticket Updated (${ticket.ticketNumber})`,
        body: `Status: ${String(ticket.status).replace('_', ' ').toUpperCase()}${body.adminNotes ? ` — ${body.adminNotes}` : ''}`,
        type: 'support_update',
        meta: { ticketId: String(ticket._id) },
      });
      return { ticket };
    }
  );

  app.post(
    '/admin/support/bulk-action',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async (req) => {
      const schema = z.object({
        ids: z.array(z.string()).min(1),
        action: z.enum(['resolve', 'close', 'delete']),
      });
      const { ids, action } = schema.parse(req.body);
      if (action === 'delete') {
        await SupportTicket.deleteMany({ _id: { $in: ids } });
      } else {
        await SupportTicket.updateMany(
          { _id: { $in: ids } },
          { $set: { status: action === 'resolve' ? 'resolved' : 'closed' } }
        );
      }
      return { success: true, count: ids.length };
    }
  );

  // ---------------- AUDIT LOGS & SETTINGS ----------------
  app.get(
    '/admin/audit-logs',
    { preHandler: requirePlatformPermission('audit.view') },
    async (req) => {
      const { scope, search } = req.query;
      const { page, limit, skip } = getPagination(req.query);
      const filter = {};
      if (scope && scope !== 'all') filter.scope = scope;
      if (search && String(search).trim()) {
        const re = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
        filter.$or = [{ action: re }, { actorName: re }, { targetType: re }, { targetId: re }];
      }

      const [logs, total] = await Promise.all([
        AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        AuditLog.countDocuments(filter),
      ]);
      return {
        logs,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }
  );

  app.get(
    '/admin/settings',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async () => {
      let settings = await PlatformSettings.findOne({ key: 'global' });
      if (!settings) {
        settings = await PlatformSettings.create({ key: 'global' });
      }
      return { settings };
    }
  );

  app.patch(
    '/admin/settings',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async (req) => {
      const body = settingsUpdateSchema.parse(req.body || {});
      const { featureFlags, ...rest } = body;
      const update = { ...rest };
      if (featureFlags) {
        for (const [k, v] of Object.entries(featureFlags)) {
          if (v !== undefined) update[`featureFlags.${k}`] = v;
        }
      }
      const settings = await PlatformSettings.findOneAndUpdate(
        { key: 'global' },
        { $set: update },
        { upsert: true, new: true }
      );
      return { settings };
    }
  );

  app.get(
    '/admin/businesses/:id/details',
    { preHandler: requirePlatformPermission('business.view') },
    async (req) => {
      const business = assertFound(
        await Business.findById(req.params.id).populate('ownerId', 'name phone email'),
        'Business not found'
      );
      const startOfToday = startOfIstDay();

      const [members, roles, equipmentCount, assetCount, bookingCount, customerCount, subscription, branches, equipment, categories, recentBookings, customers] =
        await Promise.all([
          BusinessMember.find({ businessId: business._id })
            .populate('userId', 'name phone email status lastLoginAt')
            .populate('roleIds', 'name'),
          TenantRole.find({ businessId: business._id }).select('name permissionKeys').sort({ name: 1 }),
          Equipment.countDocuments({ businessId: business._id, status: { $ne: 'archived' } }),
          EquipmentAsset.countDocuments({ businessId: business._id }),
          Booking.countDocuments({ businessId: business._id, status: { $nin: ['cancelled', 'quotation'] } }),
          Customer.countDocuments({ businessId: business._id }),
          Subscription.findOne({ businessId: business._id }).populate('planId', 'name monthlyPricePaise annualPricePaise'),
          Branch.find({ businessId: business._id }).sort({ name: 1 }),
          Equipment.find({ businessId: business._id, status: { $ne: 'archived' } })
            .populate('branchId', 'name town')
            .sort({ createdAt: -1 }),
          Category.find({}).select('slug name attributes'),
          Booking.find({ businessId: business._id })
            .populate('customerId', 'name phone')
            .sort({ createdAt: -1 })
            .limit(100),
          Customer.find({ businessId: business._id })
            .select('name phone outstandingPaise totalBookings status')
            .sort({ totalBookings: -1, createdAt: -1 })
            .limit(200),
        ]);

      const nowMs = Date.now();
      let subObj = subscription ? subscription.toObject() : null;
      if (subObj) {
        const expiresAt = subObj.renewalDate || subObj.currentPeriodEnd || subObj.trialEndsAt || null;
        subObj.expiresAt = expiresAt;
        subObj.daysLeft = expiresAt ? Math.ceil((new Date(expiresAt).getTime() - nowMs) / 86400000) : null;
      }

      const todayCount = recentBookings.filter(
        (b) => new Date(b.createdAt) >= startOfToday && !['cancelled', 'quotation'].includes(b.status)
      ).length;

      const categoryMap = {};
      for (const c of categories) {
        categoryMap[c.slug] = {
          name: c.name,
          attributes: (c.attributes || []).reduce((acc, a) => {
            acc[a.key] = { label: a.label, unit: a.unit || '' };
            return acc;
          }, {}),
        };
      }

      return {
        business,
        members,
        roles,
        counts: { equipmentCount, assetCount, bookingCount, customerCount, branchCount: branches.length, todayCount },
        subscription: subObj,
        recentBookings,
        customers,
        branches,
        equipment,
        categoryMap,
      };
    }
  );

  app.get(
    '/admin/categories/:slug/template',
    { preHandler: requirePlatformPermission('category.manage') },
    async (req) => {
      const category = assertFound(
        await Category.findOne({ slug: req.params.slug }),
        'Category not found'
      );
      return buildCategoryCsvTemplate(category, String(req.query.subcategory || ''));
    }
  );

  app.post(
    '/admin/businesses/:id/equipment/bulk-import',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const schema = z.object({
        categorySlug: z.string().min(1),
        subcategorySlug: z.string().optional().default(''),
        csvText: z.string().optional().default(''),
        rows: z.array(z.record(z.any())).optional(),
      });
      const body = schema.parse(req.body);
      const business = assertFound(await Business.findById(req.params.id), 'Business not found');
      const result = await bulkImportEquipment({
        businessId: business._id,
        categorySlug: body.categorySlug,
        subcategorySlug: body.subcategorySlug,
        csvText: body.csvText,
        rows: body.rows,
        enforcePlanLimit: false,
      });
      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'business.equipment_bulk_import',
        targetType: 'Business',
        targetId: business._id,
        details: {
          businessName: business.name,
          categorySlug: body.categorySlug,
          importedCount: result.importedCount,
          failedCount: result.failedCount,
        },
      });
      return result;
    }
  );

  app.post(
    '/admin/businesses/:id/equipment',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req, reply) => {
      const schema = z.object({
        categorySlug: z.string().min(1),
        subcategorySlug: z.string().optional().default(''),
        branchId: z.string().optional().nullable(),
        attributes: z.record(z.any()).optional().default({}),
        customFields: z
          .array(
            z.object({
              key: z.string().optional().default(''),
              label: z.string().min(1),
              value: z.any().optional().default(''),
            })
          )
          .optional()
          .default([]),
      });
      const body = schema.parse(req.body);
      const business = assertFound(await Business.findById(req.params.id), 'Business not found');
      const category = await Category.findOne({ slug: body.categorySlug });
      const activeAttrs = getEffectiveAttributes(category, body.subcategorySlug);
      const activeKeys = new Set(activeAttrs.map((a) => a.key));
      for (const rk of RATE_ATTR_KEYS) activeKeys.add(rk);

      const filteredAttributes = {};
      for (const [k, v] of Object.entries(body.attributes || {})) {
        if (!activeKeys.has(k) || v === undefined || v === null) continue;
        if (Array.isArray(v)) {
          if (v.length > 0) filteredAttributes[k] = v;
        } else if (String(v).trim() !== '') {
          filteredAttributes[k] = v;
        }
      }

      for (const attr of activeAttrs) {
        if (!attr.required) continue;
        const val = filteredAttributes[attr.key];
        const missing = Array.isArray(val)
          ? val.length === 0
          : val === undefined || val === null || String(val).trim() === '';
        if (missing) {
          throw new AppError(
            attr.errorMessage || `${attr.label} is required for ${category?.name || body.categorySlug}`,
            400,
            'REQUIRED_ATTRIBUTE_MISSING'
          );
        }
      }

      const toPaise = (v) => {
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
      };
      const rates = {
        dailyPaise: toPaise(filteredAttributes.dailyRate),
        quantityPaise: toPaise(filteredAttributes.dailyRate),
        hourlyPaise: toPaise(filteredAttributes.hourlyRate),
        weeklyPaise: toPaise(filteredAttributes.weeklyRate),
        monthlyPaise: toPaise(filteredAttributes.monthlyRate),
        acrePaise: toPaise(filteredAttributes.perAcreRate),
        customPaise: toPaise(
          filteredAttributes.customRate ??
          filteredAttributes.custom_rate ??
          filteredAttributes.custom_rental_rate
        ),
      };

      const resolvedName =
        String(filteredAttributes.equipmentName || filteredAttributes.name || filteredAttributes.brand || '').trim() ||
        category?.name ||
        body.categorySlug;

      const rawTracking = String(filteredAttributes.trackingType || '').toLowerCase();
      const trackingType =
        rawTracking.includes('bulk') || rawTracking === 'quantity'
          ? 'quantity'
          : rawTracking.includes('individual') || rawTracking === 'serialized'
            ? 'serialized'
            : Number(filteredAttributes.totalQuantity || 0) > 1
              ? 'quantity'
              : 'serialized';

      const totalQuantity = Math.max(1, Number(filteredAttributes.totalQuantity || 1) || 1);
      const cleanedCustomFields = (body.customFields || [])
        .filter((f) => f && String(f.label || '').trim() && String(f.value ?? '').trim() !== '')
        .map((f) => ({
          key: String(f.key || f.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')),
          label: String(f.label).trim(),
          value: f.value,
        }));

      const explicitCode =
        filteredAttributes.machineCode ||
        filteredAttributes.registrationNumber ||
        filteredAttributes.serialNumber ||
        filteredAttributes.assetCode ||
        '';
      const resolvedAssetCode =
        trackingType === 'serialized'
          ? await resolveUniqueAssetCode({
            businessId: business._id,
            explicitCode,
            baseName: resolvedName,
          })
          : '';

      const equipment = await Equipment.create({
        businessId: business._id,
        branchId: body.branchId || null,
        name: resolvedName,
        categorySlug: body.categorySlug,
        subcategorySlug: body.subcategorySlug || '',
        trackingType,
        totalQuantity,
        defaultUnit: category?.enabledRentalUnits?.[0] || 'day',
        rates,
        attributes: filteredAttributes,
        customFields: cleanedCustomFields,
      });

      if (trackingType === 'serialized' && resolvedAssetCode) {
        await EquipmentAsset.create({
          businessId: business._id,
          equipmentId: equipment._id,
          assetCode: resolvedAssetCode,
          status: 'available',
        });
      }

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'business.equipment_added',
        targetType: 'Business',
        targetId: business._id,
        details: { businessName: business.name, equipmentName: equipment.name, categorySlug: body.categorySlug },
      });

      return reply.code(201).send({ equipment });
    }
  );

  app.post(
    '/admin/businesses/:id/branches',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req, reply) => {
      const schema = z.object({
        name: z.string().min(2),
        phone: indianPhoneOptional,
        address: z.string().optional().default(''),
        town: z.string().optional().default(''),
        district: z.string().optional().default(''),
        isMain: z.boolean().optional().default(false),
      });
      const body = schema.parse(req.body || {});
      const business = assertFound(await Business.findById(req.params.id), 'Business not found');
      if (body.isMain) {
        await Branch.updateMany({ businessId: business._id }, { $set: { isMain: false } });
      }
      const branch = await Branch.create({
        businessId: business._id,
        ...body,
      });
      return reply.code(201).send({ branch });
    }
  );

  app.patch(
    '/admin/businesses/:id/branches/:branchId',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const schema = z.object({
        name: z.string().min(2).optional(),
        phone: indianPhoneOptional.optional(),
        address: z.string().optional(),
        town: z.string().optional(),
        district: z.string().optional(),
        isMain: z.boolean().optional(),
      });
      const body = schema.parse(req.body || {});
      if (body.isMain === true) {
        await Branch.updateMany(
          { businessId: req.params.id, _id: { $ne: req.params.branchId } },
          { $set: { isMain: false } }
        );
      }
      const branch = assertFound(
        await Branch.findOneAndUpdate(
          { _id: req.params.branchId, businessId: req.params.id },
          { $set: body },
          { new: true }
        ),
        'Branch not found'
      );
      return { branch };
    }
  );

  app.delete(
    '/admin/businesses/:id/branches/:branchId',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const branch = assertFound(
        await Branch.findOneAndDelete({ _id: req.params.branchId, businessId: req.params.id }),
        'Branch not found'
      );
      await Promise.all([
        BusinessMember.updateMany(
          { businessId: req.params.id },
          { $pull: { branchIds: branch._id } }
        ),
        Equipment.updateMany(
          { businessId: req.params.id, branchId: branch._id },
          { $set: { branchId: null } }
        ),
      ]);
      return { deleted: true, branchId: branch._id };
    }
  );

  app.patch(
    '/admin/businesses/:id/equipment/:equipmentId',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const schema = z.object({
        branchId: z.string().optional().nullable(),
        subcategorySlug: z.string().optional(),
        defaultUnit: z.enum(['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom']).optional(),
        attributes: z.record(z.string(), z.any()).optional(),
        customFields: z.array(z.any()).optional(),
      });
      const body = schema.parse(req.body || {});
      const existing = assertFound(
        await Equipment.findOne({ _id: req.params.equipmentId, businessId: req.params.id }),
        'Equipment not found'
      );
      const existingAttrs =
        existing.attributes instanceof Map
          ? Object.fromEntries(existing.attributes)
          : existing.attributes?.toObject?.() || (existing.attributes ? { ...existing.attributes } : {});
      const attrs = body.attributes ? { ...existingAttrs, ...body.attributes } : existingAttrs;
      const toPaise = (v) => {
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
      };
      const existingRates = existing.rates?.toObject?.() || (existing.rates ? { ...existing.rates } : {});
      const nextRates = { ...existingRates };
      if (attrs.dailyRate !== undefined) {
        nextRates.dailyPaise = toPaise(attrs.dailyRate);
        nextRates.quantityPaise = nextRates.dailyPaise;
      }
      if (attrs.hourlyRate !== undefined) nextRates.hourlyPaise = toPaise(attrs.hourlyRate);
      if (attrs.weeklyRate !== undefined) nextRates.weeklyPaise = toPaise(attrs.weeklyRate);
      if (attrs.monthlyRate !== undefined) nextRates.monthlyPaise = toPaise(attrs.monthlyRate);
      if (attrs.perAcreRate !== undefined) nextRates.acrePaise = toPaise(attrs.perAcreRate);
      const customVal = attrs.customRate ?? attrs.custom_rate ?? attrs.custom_rental_rate;
      if (customVal !== undefined) nextRates.customPaise = toPaise(customVal);

      const update = { rates: nextRates, attributes: attrs };
      if (body.branchId !== undefined) update.branchId = body.branchId || null;
      if (body.subcategorySlug !== undefined) update.subcategorySlug = body.subcategorySlug;
      if (body.defaultUnit) update.defaultUnit = body.defaultUnit;
      if (attrs.equipmentName || attrs.name) {
        update.name = String(attrs.equipmentName || attrs.name).trim();
      }
      if (attrs.totalQuantity !== undefined && existing.trackingType === 'quantity') {
        const qty = Math.max(1, Number(attrs.totalQuantity) || 1);
        update.totalQuantity = qty;
      }
      if (Array.isArray(body.customFields)) {
        update.customFields = body.customFields
          .filter((f) => f && String(f.label || '').trim() && String(f.value ?? '').trim() !== '')
          .map((f) => ({
            key: String(f.key || f.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')),
            label: String(f.label).trim(),
            value: f.value,
          }));
      }
      const equipment = await Equipment.findOneAndUpdate(
        { _id: existing._id, businessId: req.params.id },
        { $set: update },
        { new: true }
      );
      return { equipment };
    }
  );

  app.delete(
    '/admin/businesses/:id/equipment/:equipmentId',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id), 'Business not found');
      const deleted = await deleteEquipmentSafely({
        businessId: business._id,
        equipmentId: req.params.equipmentId,
      });
      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'business.equipment_deleted',
        targetType: 'Business',
        targetId: business._id,
        details: { businessName: business.name, equipmentName: deleted.name },
      });
      return { deleted: true };
    }
  );

  app.post(
    '/admin/businesses/:id/staff',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req, reply) => {
      const schema = z.object({
        name: z.string().min(2),
        phone: indianPhoneRequired,
        email: z.string().email().optional().or(z.literal('')),
        password: z.string().min(6),
        roleId: z.string().optional(),
        roleKey: z.string().optional().default('staff'),
        canLogin: z.boolean().optional().default(true),
        excludeFromBookingStaff: z.boolean().optional().default(false),
      });
      const body = schema.parse(req.body);
      const business = assertFound(await Business.findById(req.params.id), 'Business not found');

      let user = await User.findOne({ phone: body.phone.trim() });
      if (user) {
        const existingMember = await BusinessMember.findOne({ businessId: business._id, userId: user._id });
        if (existingMember) {
          throw new AppError('User is already a member of this business', 409, 'ALREADY_MEMBER');
        }
        throw new AppError(
          'This mobile number is already registered with another account. Use a different mobile number.',
          409,
          'PHONE_EXISTS'
        );
      }

      const cleanEmail = body.email ? body.email.trim().toLowerCase() : '';
      if (cleanEmail) {
        const dupEmail = await User.findOne({ email: cleanEmail });
        if (dupEmail) {
          throw new AppError('Email address is already registered to another user', 409, 'EMAIL_EXISTS');
        }
      }
      const passwordHash = await bcrypt.hash(body.password, 10);
      user = await User.create({
        name: body.name.trim(),
        phone: body.phone.trim(),
        email: cleanEmail || undefined,
        passwordHash,
        userType: 'business_employee',
        status: 'active',
      });

      let role = null;
      if (body.roleId) {
        role = await TenantRole.findOne({ _id: body.roleId, businessId: business._id });
      } else if (body.roleKey) {
        role = await TenantRole.findOne({
          businessId: business._id,
          name: { $regex: `^${escapeRegex(body.roleKey.trim())}$`, $options: 'i' },
        });
      }

      const member = await BusinessMember.create({
        businessId: business._id,
        userId: user._id,
        isOwner: false,
        canLogin: body.canLogin !== false,
        excludeFromBookingStaff: !!body.excludeFromBookingStaff,
        roleIds: role ? [role._id] : [],
        status: 'active',
      });

      await recordAudit({
        scope: 'platform',
        actor: req.user,
        action: 'business.staff_added',
        targetType: 'Business',
        targetId: business._id,
        details: { businessName: business.name, staffName: user.name, staffPhone: user.phone },
      });

      return reply.code(201).send({ member, user: { _id: user._id, name: user.name, phone: user.phone } });
    }
  );

  app.patch(
    '/admin/businesses/:id/staff/:memberId',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const schema = z.object({
        name: z.string().min(2).optional(),
        phone: indianPhoneRequired.optional(),
        email: z.string().email().optional().or(z.literal('')),
        password: z.string().min(6).optional().or(z.literal('')),
        canLogin: z.boolean().optional(),
        excludeFromBookingStaff: z.boolean().optional(),
        roleIds: z.array(z.string()).optional(),
        status: z.enum(['active', 'inactive']).optional(),
      });
      const body = schema.parse(req.body || {});
      const member = assertFound(
        await BusinessMember.findOne({ _id: req.params.memberId, businessId: req.params.id }),
        'Staff member not found'
      );
      if (member.isOwner) {
        throw new AppError('Use business edit to modify the owner account', 403, 'OWNER_PROTECTED');
      }

      const userSet = {};
      const userUnset = {};
      if (body.name) userSet.name = body.name.trim();
      if (body.phone) {
        const dup = await User.findOne({ phone: body.phone, _id: { $ne: member.userId } });
        if (dup) throw new AppError('Mobile number is already registered to another user', 409, 'PHONE_EXISTS');
        userSet.phone = body.phone;
      }
      if (body.email !== undefined) {
        const cleanEmail = body.email ? body.email.trim().toLowerCase() : '';
        const prevUser = await User.findById(member.userId).select('email').lean();
        const prevEmail = String(prevUser?.email || '').trim().toLowerCase();
        if (cleanEmail) {
          const dupE = await User.findOne({ email: cleanEmail, _id: { $ne: member.userId } });
          if (dupE) throw new AppError('Email is already registered to another user', 409, 'EMAIL_EXISTS');
          userSet.email = cleanEmail;
          if (prevEmail !== cleanEmail) userUnset.googleId = 1;
        } else {
          userUnset.email = 1;
          userUnset.googleId = 1;
        }
      }
      const trimmedPassword = typeof body.password === 'string' ? body.password.trim() : '';
      if (trimmedPassword.length >= 6) {
        userSet.passwordHash = await bcrypt.hash(trimmedPassword, 10);
      }
      const userUpdate = {};
      if (Object.keys(userSet).length > 0) userUpdate.$set = userSet;
      if (Object.keys(userUnset).length > 0) userUpdate.$unset = userUnset;
      if (Object.keys(userUpdate).length > 0) {
        await User.findByIdAndUpdate(member.userId, userUpdate);
      }

      const memberSet = {};
      if (typeof body.canLogin === 'boolean') memberSet.canLogin = body.canLogin;
      if (typeof body.excludeFromBookingStaff === 'boolean') memberSet.excludeFromBookingStaff = body.excludeFromBookingStaff;
      if (Array.isArray(body.roleIds)) memberSet.roleIds = body.roleIds;
      if (body.status) memberSet.status = body.status;
      if (Object.keys(memberSet).length > 0) {
        await BusinessMember.findByIdAndUpdate(member._id, { $set: memberSet });
      }

      const updated = await BusinessMember.findById(member._id)
        .populate('userId', 'name phone email status lastLoginAt')
        .populate('roleIds', 'name');
      return { member: updated };
    }
  );

  app.delete(
    '/admin/businesses/:id/staff/:memberId',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const member = assertFound(
        await BusinessMember.findOne({ _id: req.params.memberId, businessId: req.params.id }),
        'Staff member not found'
      );
      if (member.isOwner) {
        throw new AppError('Owner account cannot be deleted', 403, 'OWNER_PROTECTED');
      }
      await BusinessMember.deleteOne({ _id: member._id, businessId: req.params.id, isOwner: false });
      return { deleted: true };
    }
  );

  app.get(
    '/admin/staff',
    { preHandler: requirePlatformPermission('users.view') },
    async () => {
      const staff = await User.find({ userType: { $in: ['super_admin', 'platform_staff'] } })
        .select('-passwordHash')
        .sort({ createdAt: -1 });
      return { staff };
    }
  );

  app.post(
    '/admin/staff',
    {
      preHandler: async (req) => {
        await requirePlatformPermission('users.manage')(req);
        if (req.user.userType !== 'super_admin') {
          throw new AppError(
            'Only super admin can create platform staff',
            403,
            'FORBIDDEN_SUPER_ADMIN'
          );
        }
      },
    },
    async (req, reply) => {
      const schema = z.object({
        name: z.string().min(2),
        phone: indianPhoneRequired,
        email: z.string().email().optional().or(z.literal('')),
        password: z.string().min(6).default('Staff@123'),
        platformPermissions: z.array(z.string()).default([]),
      });
      const body = schema.parse(req.body);
      const passwordHash = await bcrypt.hash(body.password, 10);
      const staff = await User.create({
        name: body.name,
        phone: body.phone,
        email: body.email || undefined,
        passwordHash,
        userType: 'platform_staff',
        platformPermissions: body.platformPermissions,
        status: 'active',
      });
      return reply.code(201).send({
        staff: {
          _id: staff._id,
          name: staff.name,
          phone: staff.phone,
          email: staff.email,
          userType: staff.userType,
          platformPermissions: staff.platformPermissions,
          status: staff.status,
        },
      });
    }
  );

  // ---------------- PLATFORM NOTIFICATIONS ----------------
  app.get('/admin/notifications', { preHandler: requirePlatformPermission('platform.dashboard.view') }, async () => {
    const now = new Date();
    const next7Days = new Date(now.getTime() + 7 * 86400000);
    const todayStart = startOfIstDay(now);
    const expiringSubs = await Subscription.find({
      status: { $in: ['active', 'trialing', 'expiring'] },
      renewalDate: { $gte: now, $lte: next7Days },
    })
      .populate('businessId', 'name')
      .populate('planId', 'name')
      .lean();

    for (const s of expiringSubs) {
      if (!s.businessId?._id) continue;
      const daysLeft = Math.max(0, Math.ceil((new Date(s.renewalDate).getTime() - now.getTime()) / 86400000));
      const existingToday = await Notification.exists({
        scope: 'platform',
        type: 'subscription_expiring',
        'meta.subscriptionId': String(s._id),
        createdAt: { $gte: todayStart },
      });
      if (!existingToday) {
        await Notification.create({
          scope: 'platform',
          type: 'subscription_expiring',
          title: `Subscription Expiring (${daysLeft}d left): ${s.businessId.name}`,
          message: `${s.businessId.name} (${s.planId?.name || 'Trial'}) expires on ${formatIstDate(s.renewalDate)}.`,
          meta: {
            subscriptionId: String(s._id),
            businessId: String(s.businessId._id),
            daysLeft,
          },
        });
      }
    }

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ scope: 'platform' }).sort({ createdAt: -1 }).limit(30),
      Notification.countDocuments({ scope: 'platform', isRead: false }),
    ]);
    return { notifications, unreadCount };
  });

  app.post('/admin/notifications/read-all', { preHandler: requirePlatformPermission('platform.dashboard.view') }, async () => {
    await Notification.updateMany({ scope: 'platform', isRead: false }, { $set: { isRead: true } });
    return { ok: true };
  });

  app.post('/admin/notifications/:id/read', { preHandler: requirePlatformPermission('platform.dashboard.view') }, async (req) => {
    await Notification.updateOne({ _id: req.params.id, scope: 'platform' }, { $set: { isRead: true } });
    return { ok: true };
  });

  // ---------------- PLATFORM EXPENSES (SAAS COSTS) ----------------
  app.get('/admin/platform-expenses', { preHandler: requirePlatformPermission('subscription.manage') }, async () => {
    const expenses = await PlatformExpense.find().sort({ expenseDate: -1, createdAt: -1 });
    return { expenses };
  });

  app.post('/admin/platform-expenses', { preHandler: requirePlatformPermission('subscription.manage') }, async (req, reply) => {
    const schema = z.object({
      category: z
        .enum([
          'server_hosting',
          'database',
          'whatsapp_otp',
          'sms_otp',
          'payment_gateway',
          'domain_playstore',
          'marketing',
          'other',
        ])
        .default('server_hosting'),
      title: z.string().min(2),
      amountPaise: z.number().int().min(1),
      expenseDate: z.string().optional(),
      dueDate: z.string().optional().nullable(),
      status: z.enum(['paid', 'pending']).default('paid'),
      recurringCycle: z.enum(['one_time', 'monthly', 'yearly']).default('one_time'),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body || {});
    const expense = await PlatformExpense.create({
      category: body.category,
      title: body.title.trim(),
      amountPaise: body.amountPaise,
      expenseDate: body.expenseDate ? new Date(body.expenseDate) : new Date(),
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      status: body.status,
      recurringCycle: body.recurringCycle,
      paidAt: body.status === 'paid' ? new Date() : null,
      notes: body.notes.trim(),
      createdBy: req.user._id,
    });
    return reply.code(201).send({ expense });
  });

  app.patch('/admin/platform-expenses/:id', { preHandler: requirePlatformPermission('subscription.manage') }, async (req) => {
    const schema = z.object({
      category: z
        .enum([
          'server_hosting',
          'database',
          'whatsapp_otp',
          'sms_otp',
          'payment_gateway',
          'domain_playstore',
          'marketing',
          'other',
        ])
        .optional(),
      title: z.string().min(2).optional(),
      amountPaise: z.number().int().min(1).optional(),
      expenseDate: z.string().optional(),
      dueDate: z.string().optional().nullable(),
      status: z.enum(['paid', 'pending']).optional(),
      recurringCycle: z.enum(['one_time', 'monthly', 'yearly']).optional(),
      notes: z.string().optional(),
    });
    const body = schema.parse(req.body || {});
    const update = {};
    if (body.category !== undefined) update.category = body.category;
    if (body.title !== undefined) update.title = body.title.trim();
    if (body.amountPaise !== undefined) update.amountPaise = body.amountPaise;
    if (body.expenseDate !== undefined) update.expenseDate = new Date(body.expenseDate);
    if (body.dueDate !== undefined) update.dueDate = body.dueDate ? new Date(body.dueDate) : null;
    if (body.status !== undefined) {
      update.status = body.status;
      if (body.status === 'paid') update.paidAt = new Date();
    }
    if (body.recurringCycle !== undefined) update.recurringCycle = body.recurringCycle;
    if (body.notes !== undefined) update.notes = body.notes.trim();
    const expense = assertFound(
      await PlatformExpense.findByIdAndUpdate(req.params.id, { $set: update }, { new: true }),
      'Platform expense not found'
    );
    return { expense };
  });

  app.post('/admin/platform-expenses/:id/mark-paid', { preHandler: requirePlatformPermission('subscription.manage') }, async (req) => {
    const now = new Date();
    const exp = await PlatformExpense.findOneAndUpdate(
      { _id: req.params.id, status: 'pending' },
      { $set: { status: 'paid', paidAt: now, expenseDate: now } },
      { new: true }
    );
    if (!exp) {
      const existing = assertFound(
        await PlatformExpense.findById(req.params.id),
        'Platform expense not found'
      );
      return { expense: existing, nextBill: null };
    }

    let nextBill = null;
    if (exp.recurringCycle === 'monthly' || exp.recurringCycle === 'yearly') {
      const baseDue = exp.dueDate ? new Date(exp.dueDate) : new Date(now);
      const nextDue =
        exp.recurringCycle === 'monthly'
          ? addMonthsClamped(baseDue, 1)
          : addMonthsClamped(baseDue, 12);

      nextBill = await PlatformExpense.create({
        category: exp.category,
        title: exp.title,
        amountPaise: exp.amountPaise,
        expenseDate: nextDue,
        dueDate: nextDue,
        status: 'pending',
        recurringCycle: exp.recurringCycle,
        notes: exp.notes,
        createdBy: req.user._id,
      });
    }
    return { expense: exp, nextBill };
  });

  app.delete('/admin/platform-expenses/:id', { preHandler: requirePlatformPermission('subscription.manage') }, async (req) => {
    const exp = assertFound(await PlatformExpense.findById(req.params.id), 'Platform expense not found');
    await PlatformExpense.deleteOne({ _id: exp._id });
    return { deleted: true };
  });

  // ---------------- BUSINESS BOOKINGS (CASCADE DELETE & BULK DELETE) ----------------
  async function cascadeDeleteBookings(businessId, bookings) {
    const list = Array.isArray(bookings) ? bookings.filter(Boolean) : [];
    if (list.length === 0) {
      return { bookings: 0, payments: 0, invoices: 0, expenses: 0, customersUpdated: 0, assetsReleased: 0 };
    }
    const bookingIds = list.map((b) => b._id);
    const affectedCustomerIds = Array.from(
      new Set(list.map((b) => (b.customerId ? String(b.customerId) : '')).filter(Boolean))
    );
    const affectedAssetIds = Array.from(
      new Set(
        list
          .flatMap((b) => (b.items || []).map((it) => (it.assetId ? String(it.assetId) : '')))
          .filter(Boolean)
      )
    );

    const [payRes, invRes, expRes, bkRes] = await Promise.all([
      Payment.deleteMany({ businessId, bookingId: { $in: bookingIds } }),
      Invoice.deleteMany({ businessId, bookingId: { $in: bookingIds } }),
      Expense.deleteMany({ businessId, bookingId: { $in: bookingIds } }),
      Booking.deleteMany({ businessId, _id: { $in: bookingIds } }),
    ]);

    let assetsReleased = 0;
    for (const assetId of affectedAssetIds) {
      const otherActive = await Booking.find({
        businessId,
        status: { $in: ['confirmed', 'dispatched', 'active'] },
        'items.assetId': assetId,
      })
        .select('items')
        .lean();
      const stillHeld = otherActive.some((b) =>
        (b.items || []).some(
          (it) =>
            String(it.assetId || '') === assetId &&
            (it.returnedQuantity || 0) < (it.quantity || 1)
        )
      );
      if (!stillHeld) {
        const upd = await EquipmentAsset.updateOne(
          { _id: assetId, businessId, status: { $in: ['reserved', 'rented'] } },
          { $set: { status: 'available' } }
        );
        if (upd?.modifiedCount) assetsReleased += 1;
      }
    }

    let customersUpdated = 0;
    if (affectedCustomerIds.length > 0) {
      const statsAgg = await Booking.aggregate([
        {
          $match: {
            businessId,
            customerId: { $in: affectedCustomerIds.map((id) => new mongoose.Types.ObjectId(id)) },
            status: { $ne: 'cancelled' },
            isQuotation: { $ne: true },
          },
        },
        {
          $group: {
            _id: '$customerId',
            outstandingPaise: { $sum: { $ifNull: ['$pricing.balancePaise', 0] } },
            totalBookings: { $sum: 1 },
          },
        },
      ]);
      const statsMap = new Map(statsAgg.map((row) => [String(row._id), row]));
      await Promise.all(
        affectedCustomerIds.map((cid) => {
          const st = statsMap.get(cid);
          return Customer.updateOne(
            { _id: cid, businessId },
            {
              $set: {
                outstandingPaise: st?.outstandingPaise || 0,
                totalBookings: st?.totalBookings || 0,
              },
            }
          );
        })
      );
      customersUpdated = affectedCustomerIds.length;
    }

    return {
      bookings: bkRes?.deletedCount || 0,
      payments: payRes?.deletedCount || 0,
      invoices: invRes?.deletedCount || 0,
      expenses: expRes?.deletedCount || 0,
      customersUpdated,
      assetsReleased,
    };
  }

  app.get(
    '/admin/businesses/:id/bookings',
    { preHandler: requirePlatformPermission('business.view') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id).select('_id name'), 'Business not found');
      const { search = '', status = 'all', customerId = '', page = '1', limit = '100' } = req.query || {};
      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 100));

      const filter = { businessId: business._id };
      if (status && status !== 'all') filter.status = status;
      if (customerId) filter.customerId = customerId;
      if (String(search).trim()) {
        const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const matchingCustomers = await Customer.find({
          businessId: business._id,
          $or: [{ name: rx }, { phone: rx }],
        }).select('_id');
        filter.$or = [
          { bookingNumber: rx },
          { customerName: rx },
          { customerPhone: rx },
          ...(matchingCustomers.length ? [{ customerId: { $in: matchingCustomers.map((c) => c._id) } }] : []),
        ];
      }

      const [bookings, total] = await Promise.all([
        Booking.find(filter)
          .populate('customerId', 'name phone')
          .sort({ createdAt: -1 })
          .skip((pageNum - 1) * limitNum)
          .limit(limitNum),
        Booking.countDocuments(filter),
      ]);
      return { bookings, total, page: pageNum, limit: limitNum };
    }
  );

  app.delete(
    '/admin/businesses/:id/bookings/:bookingId',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id).select('_id name'), 'Business not found');
      const booking = assertFound(
        await Booking.findOne({ _id: req.params.bookingId, businessId: business._id }),
        'Booking not found'
      );
      const summary = await cascadeDeleteBookings(business._id, [booking]);
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'BOOKING_DELETED_CASCADE',
        targetType: 'Booking',
        targetId: String(booking._id),
        details: { businessId: String(business._id), bookingNumber: booking.bookingNumber, summary },
      });
      return { deleted: true, summary };
    }
  );

  app.post(
    '/admin/businesses/:id/bookings/bulk-delete',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id).select('_id name'), 'Business not found');
      const schema = z.object({
        bookingIds: z.array(z.string()).optional().default([]),
        customerId: z.string().optional().default(''),
      });
      const { bookingIds, customerId } = schema.parse(req.body || {});
      if ((!bookingIds || bookingIds.length === 0) && !customerId) {
        throw new AppError('Select at least one booking or customer to delete', 400, 'VALIDATION_ERROR');
      }

      const query = { businessId: business._id };
      if (customerId && (!bookingIds || bookingIds.length === 0)) {
        query.customerId = customerId;
      } else {
        query._id = { $in: bookingIds };
      }

      const bookings = await Booking.find(query);
      if (bookings.length === 0) {
        return { deleted: true, summary: { bookings: 0, payments: 0, invoices: 0, expenses: 0, customersUpdated: 0, assetsReleased: 0 } };
      }
      const summary = await cascadeDeleteBookings(business._id, bookings);
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'BOOKINGS_BULK_DELETED_CASCADE',
        targetType: 'Business',
        targetId: String(business._id),
        details: { customerId: customerId || null, count: bookings.length, summary },
      });
      return { deleted: true, summary };
    }
  );

  // ---------------- DELETE CUSTOMER + ALL LINKED BOOKINGS ----------------
  app.delete(
    '/admin/businesses/:id/customers/:customerId',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id).select('_id name'), 'Business not found');
      const customer = assertFound(
        await Customer.findOne({ _id: req.params.customerId, businessId: business._id }),
        'Customer not found'
      );
      const bookings = await Booking.find({ businessId: business._id, customerId: customer._id });
      const summary = await cascadeDeleteBookings(business._id, bookings);
      await Customer.deleteOne({ _id: customer._id, businessId: business._id });
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'CUSTOMER_DELETED_CASCADE',
        targetType: 'Customer',
        targetId: String(customer._id),
        details: { businessId: String(business._id), customerName: customer.name, summary },
      });
      return { deleted: true, summary };
    }
  );

  app.post(
    '/admin/businesses/:id/customers/bulk-delete',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id).select('_id name'), 'Business not found');
      const { customerIds } = z.object({ customerIds: z.array(z.string()).min(1) }).parse(req.body || {});
      const bookings = await Booking.find({ businessId: business._id, customerId: { $in: customerIds } });
      const summary = await cascadeDeleteBookings(business._id, bookings);
      const custRes = await Customer.deleteMany({ _id: { $in: customerIds }, businessId: business._id });
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'CUSTOMERS_BULK_DELETED_CASCADE',
        targetType: 'Business',
        targetId: String(business._id),
        details: { customersDeleted: custRes?.deletedCount || 0, summary },
      });
      return { deleted: true, customersDeleted: custRes?.deletedCount || 0, summary };
    }
  );

  app.post(
    '/admin/businesses/:id/equipment/bulk-delete',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id).select('_id name'), 'Business not found');
      const { equipmentIds } = z.object({ equipmentIds: z.array(z.string()).min(1) }).parse(req.body || {});
      let deletedCount = 0;
      const skipped = [];
      for (const eqId of equipmentIds) {
        try {
          await deleteEquipmentSafely({ businessId: business._id, equipmentId: eqId });
          deletedCount += 1;
        } catch (err) {
          skipped.push({ id: eqId, reason: err?.message || 'Cannot delete' });
        }
      }
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'EQUIPMENT_BULK_DELETED',
        targetType: 'Business',
        targetId: String(business._id),
        details: { deletedCount, skippedCount: skipped.length },
      });
      return { deleted: true, deletedCount, skipped };
    }
  );

  app.post(
    '/admin/businesses/:id/staff/bulk-delete',
    { preHandler: requirePlatformPermission('business.verify') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id).select('_id name'), 'Business not found');
      const { memberIds } = z.object({ memberIds: z.array(z.string()).min(1) }).parse(req.body || {});
      const res = await BusinessMember.deleteMany({
        _id: { $in: memberIds },
        businessId: business._id,
        isOwner: { $ne: true },
      });
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'STAFF_BULK_DELETED',
        targetType: 'Business',
        targetId: String(business._id),
        details: { deletedCount: res?.deletedCount || 0 },
      });
      return { deleted: true, deletedCount: res?.deletedCount || 0 };
    }
  );

  // ---------------- ONE-CLICK SUBSCRIPTION / TRIAL EXTENSION ----------------
  app.post(
    '/admin/businesses/:id/extend-subscription',
    { preHandler: requirePlatformPermission('subscription.manage') },
    async (req) => {
      const business = assertFound(await Business.findById(req.params.id).select('_id name'), 'Business not found');
      const schema = z.object({
        days: z.number().int().min(1).max(3650),
      });
      const { days } = schema.parse(req.body || {});
      const sub = assertFound(
        await Subscription.findOne({ businessId: business._id }).populate('planId', 'name'),
        'Subscription not found for this business'
      );
      const now = new Date();
      const baseDate = sub.renewalDate && new Date(sub.renewalDate) > now ? new Date(sub.renewalDate) : now;
      const nextDate = new Date(baseDate.getTime() + days * 86400000);
      sub.renewalDate = nextDate;
      sub.currentPeriodEnd = nextDate;
      if (sub.status === 'trialing') {
        sub.trialEndsAt = nextDate;
      } else if (['expired', 'expiring', 'cancelled', 'suspended'].includes(sub.status)) {
        sub.status = 'active';
      }
      await sub.save();

      await createTenantNotification({
        businessId: business._id,
        type: 'subscription_extended',
        title: `Subscription Extended by ${days} Day(s)`,
        message: `Your ${sub.planId?.name || 'RentFlow'} plan is now active until ${formatIstDate(nextDate)}.`,
      });
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'SUBSCRIPTION_EXTENDED',
        targetType: 'Subscription',
        targetId: String(sub._id),
        details: { businessId: String(business._id), days, nextRenewalDate: nextDate },
      });
      return { subscription: sub, days, renewalDate: nextDate };
    }
  );

  // ---------------- BROADCAST NOTIFICATION TO ALL OWNERS ----------------
  app.post(
    '/admin/notifications/broadcast',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async (req) => {
      const schema = z.object({
        title: z.string().trim().min(2).max(120),
        message: z.string().trim().min(2).max(500),
        targetStatus: z.enum(['active', 'all']).default('active'),
      });
      const { title, message, targetStatus } = schema.parse(req.body || {});
      const filter = targetStatus === 'active' ? { status: 'active' } : {};
      const businesses = await Business.find(filter).select('_id').lean();
      const broadcastId = new mongoose.Types.ObjectId().toString();
      if (businesses.length > 0) {
        await Notification.insertMany(
          businesses.map((b) => ({
            scope: 'tenant',
            businessId: b._id,
            type: 'platform_announcement',
            title,
            message,
            meta: { broadcastId, targetStatus },
          }))
        );
      }
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'PLATFORM_BROADCAST_SENT',
        targetType: 'Notification',
        targetId: broadcastId,
        details: { title, targetStatus, recipientBusinesses: businesses.length },
      });
      return { sent: businesses.length, broadcastId };
    }
  );

  app.get(
    '/admin/notifications/broadcasts',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async () => {
      const broadcasts = await Notification.aggregate([
        { $match: { scope: 'tenant', type: 'platform_announcement' } },
        {
          $group: {
            _id: {
              $ifNull: ['$meta.broadcastId', { $concat: ['$title', '::', '$message'] }],
            },
            broadcastId: { $first: '$meta.broadcastId' },
            title: { $first: '$title' },
            message: { $first: '$message' },
            recipientsCount: { $sum: 1 },
            createdAt: { $max: '$createdAt' },
          },
        },
        { $sort: { createdAt: -1 } },
        { $limit: 50 },
      ]);
      return { broadcasts };
    }
  );

  app.delete(
    '/admin/notifications/broadcasts/:broadcastId',
    { preHandler: requirePlatformPermission('platform.dashboard.view') },
    async (req) => {
      const key = decodeURIComponent(String(req.params.broadcastId || ''));
      const filter = key.includes('::')
        ? {
            scope: 'tenant',
            type: 'platform_announcement',
            title: key.split('::')[0],
            message: key.split('::').slice(1).join('::'),
          }
        : {
            scope: 'tenant',
            type: 'platform_announcement',
            'meta.broadcastId': key,
          };
      const res = await Notification.deleteMany(filter);
      await recordAudit({
        scope: 'platform',
        actorUserId: req.user._id,
        action: 'PLATFORM_BROADCAST_DELETED',
        targetType: 'Notification',
        targetId: key,
        details: { deletedNotifications: res?.deletedCount || 0 },
      });
      return { deleted: true, deletedCount: res?.deletedCount || 0 };
    }
  );
}
