import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Business } from '../models/Business.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { Booking } from '../models/Booking.js';
import { Expense } from '../models/Expense.js';
import { StaffSalary } from '../models/StaffSalary.js';
import { StaffAttendance } from '../models/StaffAttendance.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { Branch } from '../models/Branch.js';
import { TenantRole } from '../models/TenantRole.js';
import { Subscription } from '../models/Subscription.js';
import { SubscriptionPlan } from '../models/SubscriptionPlan.js';
import { SubscriptionPayment } from '../models/SubscriptionPayment.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { TENANT_PERMISSIONS } from '../constants/permissions.js';
import { requirePermission, requireAnyPermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';
import { recordAudit } from '../utils/audit.js';
import { createPlatformNotification, createTenantNotification } from '../utils/notifications.js';
import { assertPlanFeature, assertPlanLimit, getSubscriptionFeatures } from '../utils/planLimits.js';
import { buildPaginationMeta, parsePageParams } from '../utils/pagination.js';
import { getIstMonthKey } from '../utils/timezone.js';
import { indianPhoneRequired } from '../utils/validators.js';

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function timingSafeHexEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

async function assertValidBranchIds(businessId, branchIds = []) {
  const uniqueIds = Array.from(new Set((branchIds || []).map(String).filter(Boolean)));
  if (!uniqueIds.length) return;
  const count = await Branch.countDocuments({ businessId, _id: { $in: uniqueIds } });
  if (count !== uniqueIds.length) {
    throw new AppError('One or more selected branches do not belong to this business', 400, 'INVALID_BRANCH');
  }
}

async function assertAssignableRoles(businessId, req, roleIds = []) {
  const uniqueIds = Array.from(new Set((roleIds || []).map(String).filter(Boolean)));
  if (!uniqueIds.length) return;
  const roles = await TenantRole.find({ businessId, _id: { $in: uniqueIds } }).select('permissionKeys').lean();
  if (roles.length !== uniqueIds.length) {
    throw new AppError('One or more selected roles do not belong to this business', 400, 'INVALID_ROLE');
  }
  if (!req.membership?.isOwner) {
    const myPerms = new Set(req.permissions || []);
    for (const r of roles) {
      if ((r.permissionKeys || []).some((k) => !myPerms.has(k))) {
        throw new AppError('Cannot assign a role with permissions you do not hold', 403, 'PRIVILEGE_ESCALATION');
      }
    }
  }
}

async function assertCanManageMember(businessId, req, existingMember) {
  if (req.membership?.isOwner) return;
  if (!existingMember.roleIds?.length) return;
  const roles = await TenantRole.find({ businessId, _id: { $in: existingMember.roleIds } })
    .select('permissionKeys')
    .lean();
  const myPerms = new Set(req.permissions || []);
  for (const r of roles) {
    if ((r.permissionKeys || []).some((k) => !myPerms.has(k))) {
      throw new AppError('Cannot modify a staff member with higher permissions than yours', 403, 'PRIVILEGE_ESCALATION');
    }
  }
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

export async function teamRoutes(app) {
  app.get('/permissions', { preHandler: requirePermission('roles.view') }, async () => {
    return { permissions: TENANT_PERMISSIONS };
  });

  app.get('/roles', { preHandler: requirePermission('roles.view') }, async (req) => {
    const roles = await TenantRole.find({ businessId: req.businessId }).sort({ createdAt: -1 });
    return { roles };
  });

  app.post('/roles', { preHandler: requirePermission('roles.manage') }, async (req, reply) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'roles', label: 'Custom roles & permissions' });
    const schema = z.object({
      name: z.string().min(2),
      description: z.string().optional().default(''),
      permissionKeys: z.array(z.string()).default([]),
      dataScope: z
        .object({
          type: z.enum(['all_business', 'assigned_branches', 'own_records']).default('all_business'),
          branchIds: z.array(z.string()).default([]),
        })
        .optional(),
    });
    const body = schema.parse(req.body);
    const validKeys = body.permissionKeys.filter((k) => TENANT_PERMISSIONS.includes(k));
    if (!req.membership?.isOwner) {
      const myPerms = new Set(req.permissions || []);
      if (validKeys.some((k) => !myPerms.has(k))) {
        throw new AppError('Cannot grant permissions you do not hold', 403, 'PRIVILEGE_ESCALATION');
      }
    }
    await assertValidBranchIds(req.businessId, body.dataScope?.branchIds || []);

    const role = await TenantRole.create({
      businessId: req.businessId,
      name: body.name.trim(),
      description: body.description,
      permissionKeys: validKeys,
      dataScope: body.dataScope || { type: 'all_business', branchIds: [] },
      createdBy: req.user._id,
    });

    await recordAudit({
      scope: 'tenant',
      businessId: req.businessId,
      actor: req.user,
      action: 'role.create',
      targetType: 'TenantRole',
      targetId: role._id,
      details: { name: role.name, permissionCount: validKeys.length },
    });

    return reply.code(201).send({ role });
  });

  app.patch('/roles/:id', { preHandler: requirePermission('roles.manage') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'roles', label: 'Custom roles & permissions' });
    const schema = z.object({
      name: z.string().min(2).optional(),
      description: z.string().optional(),
      permissionKeys: z.array(z.string()).optional(),
      isActive: z.boolean().optional(),
    });
    const body = schema.parse(req.body);
    if (body.permissionKeys) {
      body.permissionKeys = body.permissionKeys.filter((k) => TENANT_PERMISSIONS.includes(k));
    }

    const existingRole = assertFound(
      await TenantRole.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Role not found'
    );
    if (!req.membership?.isOwner) {
      const myPerms = new Set(req.permissions || []);
      if ((existingRole.permissionKeys || []).some((k) => !myPerms.has(k))) {
        throw new AppError('Cannot modify a role with permissions you do not hold', 403, 'PRIVILEGE_ESCALATION');
      }
      if (body.permissionKeys && body.permissionKeys.some((k) => !myPerms.has(k))) {
        throw new AppError('Cannot grant permissions you do not hold', 403, 'PRIVILEGE_ESCALATION');
      }
    }

    const role = assertFound(
      await TenantRole.findOneAndUpdate(
        { _id: req.params.id, businessId: req.businessId },
        { $set: body },
        { new: true }
      ),
      'Role not found'
    );
    return { role };
  });

  app.delete('/roles/:id', { preHandler: requirePermission('roles.manage') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'roles', label: 'Custom roles & permissions' });
    const role = assertFound(
      await TenantRole.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Role not found'
    );
    await BusinessMember.updateMany(
      { businessId: req.businessId, roleIds: role._id },
      { $pull: { roleIds: role._id } }
    );
    await TenantRole.deleteOne({ _id: role._id, businessId: req.businessId });
    return { deleted: true };
  });

  app.get('/employees', { preHandler: requirePermission('employees.view') }, async (req) => {
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const filter = { businessId: req.businessId };
    const baseQuery = BusinessMember.find(filter)
      .sort({ isOwner: -1, createdAt: -1 })
      .populate('userId', 'name phone email status lastLoginAt')
      .populate('roleIds', 'name permissionKeys')
      .populate('branchIds', 'name town');
    const [members, total] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      BusinessMember.countDocuments(filter),
    ]);
    return {
      employees: members,
      pagination: buildPaginationMeta(page, limit, total, members.length),
    };
  });

  app.post('/employees', { preHandler: requirePermission('employees.manage') }, async (req, reply) => {
    await assertPlanLimit({ businessId: req.businessId, resource: 'staff' });
    const schema = z.object({
      name: z.string().min(2),
      phone: indianPhoneRequired,
      email: z.string().email().optional().or(z.literal('')),
      password: z.string().min(6).optional().or(z.literal('')),
      canLogin: z.boolean().default(true),
      excludeFromBookingStaff: z.boolean().default(false),
      roleIds: z.array(z.string()).default([]),
      branchIds: z.array(z.string()).default([]),
    });
    const body = schema.parse(req.body);
    await assertValidBranchIds(req.businessId, body.branchIds || []);
    if (body.canLogin) {
      await assertAssignableRoles(req.businessId, req, body.roleIds || []);
    }

    let user = await User.findOne({ phone: body.phone.trim() });
    if (user) {
      const sameBiz = await BusinessMember.findOne({
        businessId: req.businessId,
        userId: user._id,
      });
      if (sameBiz) {
        throw new AppError('This staff member is already in your business', 409, 'MEMBER_EXISTS');
      }
      throw new AppError(
        'This mobile number is already registered with another account. Please use a different mobile number.',
        409,
        'PHONE_EXISTS'
      );
    }

    const cleanEmail = body.email ? body.email.trim().toLowerCase() : '';
    if (cleanEmail) {
      const existingEmail = await User.findOne({ email: cleanEmail });
      if (existingEmail) {
        throw new AppError('This email address is already registered with another account', 409, 'EMAIL_EXISTS');
      }
    }
    const rawPw = body.canLogin ? (body.password || 'Staff@123') : `nolgn_${Date.now()}_${Math.random()}`;
    const passwordHash = await bcrypt.hash(rawPw, 10);
    user = await User.create({
      name: body.name.trim(),
      phone: body.phone.trim(),
      email: cleanEmail || undefined,
      passwordHash,
      userType: 'business_employee',
    });

    const member = await BusinessMember.create({
      businessId: req.businessId,
      userId: user._id,
      isOwner: false,
      canLogin: body.canLogin,
      excludeFromBookingStaff: body.excludeFromBookingStaff,
      roleIds: body.canLogin ? body.roleIds : [],
      branchIds: body.branchIds || [],
      invitedBy: req.user._id,
    });

    const populated = await BusinessMember.findById(member._id)
      .populate('userId', 'name phone email status')
      .populate('roleIds', 'name')
      .populate('branchIds', 'name town');

    return reply.code(201).send({ employee: populated });
  });

  app.patch('/employees/:id', { preHandler: requirePermission('employees.manage') }, async (req) => {
    const schema = z.object({
      name: z.string().min(2).optional(),
      phone: indianPhoneRequired.optional(),
      email: z.string().email().optional().or(z.literal('')),
      password: z.string().min(6).optional().or(z.literal('')),
      canLogin: z.boolean().optional(),
      excludeFromBookingStaff: z.boolean().optional(),
      roleIds: z.array(z.string()).optional(),
      branchIds: z.array(z.string()).optional(),
      status: z.enum(['active', 'inactive']).optional(),
    });
    const body = schema.parse(req.body);
    const existing = assertFound(
      await BusinessMember.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Employee not found'
    );
    if (existing.isOwner) {
      throw new AppError('Owner account cannot be modified or deleted', 403, 'OWNER_PROTECTED');
    }
    if (body.status === 'inactive' && String(existing.userId) === String(req.user._id)) {
      throw new AppError('You cannot deactivate your own account', 400, 'SELF_PROTECTED');
    }
    if (body.canLogin === false && String(existing.userId) === String(req.user._id)) {
      throw new AppError('You cannot disable your own login', 400, 'SELF_PROTECTED');
    }
    await assertCanManageMember(req.businessId, req, existing);
    if (body.status === 'active' && existing.status === 'inactive') {
      await assertPlanLimit({ businessId: req.businessId, resource: 'staff' });
    }
    if (body.branchIds !== undefined) {
      await assertValidBranchIds(req.businessId, body.branchIds);
    }
    if (body.roleIds !== undefined) {
      await assertAssignableRoles(req.businessId, req, body.roleIds);
    }

    const update = {};
    if (body.canLogin !== undefined) update.canLogin = body.canLogin;
    if (body.excludeFromBookingStaff !== undefined) update.excludeFromBookingStaff = body.excludeFromBookingStaff;
    if (body.roleIds !== undefined) update.roleIds = body.roleIds;
    if (body.branchIds !== undefined) update.branchIds = body.branchIds;
    if (body.status !== undefined) update.status = body.status;

    if (body.name || body.phone || body.email !== undefined || body.password) {
      const userUpdate = {};
      const userUnset = {};
      if (body.name) userUpdate.name = body.name.trim();
      if (body.phone) {
        const cleanPhone = body.phone.trim();
        const dupPhone = await User.findOne({ phone: cleanPhone, _id: { $ne: existing.userId } });
        if (dupPhone) {
          throw new AppError('Phone number is already used by another user', 409, 'PHONE_EXISTS');
        }
        userUpdate.phone = cleanPhone;
      }
      if (body.email !== undefined) {
        const cleanEmail = body.email ? body.email.trim().toLowerCase() : '';
        const prevUser = await User.findById(existing.userId).select('email').lean();
        const prevEmail = String(prevUser?.email || '').trim().toLowerCase();
        if (cleanEmail) {
          const dupEmail = await User.findOne({ email: cleanEmail, _id: { $ne: existing.userId } });
          if (dupEmail) {
            throw new AppError('Email address is already used by another user', 409, 'EMAIL_EXISTS');
          }
          userUpdate.email = cleanEmail;
          if (prevEmail !== cleanEmail) userUnset.googleId = 1;
        } else {
          userUnset.email = 1;
          userUnset.googleId = 1;
        }
      }
      if (body.password) userUpdate.passwordHash = await bcrypt.hash(body.password, 10);
      const userOps = {};
      if (Object.keys(userUpdate).length) userOps.$set = userUpdate;
      if (Object.keys(userUnset).length) userOps.$unset = userUnset;
      if (Object.keys(userOps).length) await User.updateOne({ _id: existing.userId }, userOps);
    }

    const member = await BusinessMember.findOneAndUpdate(
      { _id: req.params.id, businessId: req.businessId, isOwner: false },
      { $set: update },
      { new: true }
    )
      .populate('userId', 'name phone email status lastLoginAt')
      .populate('roleIds', 'name permissionKeys')
      .populate('branchIds', 'name town');
    return { employee: member };
  });

  app.delete('/employees/:id', { preHandler: requirePermission('employees.manage') }, async (req) => {
    const existing = assertFound(
      await BusinessMember.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Employee not found'
    );
    if (existing.isOwner) {
      throw new AppError('Owner account cannot be deleted', 403, 'OWNER_PROTECTED');
    }
    await BusinessMember.deleteOne({ _id: existing._id, businessId: req.businessId, isOwner: false });
    return { deleted: true };
  });

  app.get('/employees/:id/salaries', { preHandler: requirePermission('employees.view') }, async (req) => {
    const fallbackMonth = getIstMonthKey();
    const rawMonth = String(req.query?.month || fallbackMonth).trim();
    const month = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : fallbackMonth;

    const [salaries, payoutExpenses, attRecords] = await Promise.all([
      StaffSalary.find({
        businessId: req.businessId,
        staffId: req.params.id,
      }).sort({ paidDate: -1, createdAt: -1 }),
      Expense.find({
        businessId: req.businessId,
        staffId: req.params.id,
      })
        .populate('bookingId', 'bookingNumber customerName')
        .sort({ expenseDate: -1, createdAt: -1 }),
      StaffAttendance.find({
        businessId: req.businessId,
        staffId: req.params.id,
        date: { $regex: `^${month}-` },
      })
        .sort({ date: -1 })
        .lean(),
    ]);

    const bookingPayouts = payoutExpenses.map((ex) => ({
      _id: ex._id,
      bookingId: ex.bookingId?._id || ex.bookingId,
      bookingNumber: ex.bookingId?.bookingNumber || 'General',
      customerName: ex.bookingId?.customerName || '',
      date: ex.expenseDate || ex.createdAt,
      label: ex.title,
      customerChargePaise: 0,
      payoutPaise: ex.amountPaise || 0,
    }));

    let presentDays = 0;
    let halfDays = 0;
    let absentDays = 0;
    const dates = attRecords.map((r) => {
      if (r.status === 'present') presentDays += 1;
      else if (r.status === 'half_day') halfDays += 1;
      else if (r.status === 'absent') absentDays += 1;
      return { date: r.date, status: r.status, notes: r.notes || '' };
    });
    const attendanceSummary = {
      month,
      presentDays,
      halfDays,
      absentDays,
      totalWorked: Math.round((presentDays + halfDays * 0.5) * 10) / 10,
      dates,
    };

    return { salaries, bookingPayouts, attendanceSummary };
  });

  app.post('/employees/:id/salaries', { preHandler: requirePermission('employees.manage') }, async (req, reply) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'salaries', label: 'Staff salaries' });
    const member = assertFound(
      await BusinessMember.findOne({ _id: req.params.id, businessId: req.businessId }).populate('userId', 'name'),
      'Staff member not found'
    );
    const schema = z.object({
      amountPaise: z.number().int().positive(),
      paidDate: z.string().optional(),
      payoutType: z.enum(['salary', 'advance', 'off_season', 'bonus', 'other']).default('salary'),
      note: z.string().optional().default(''),
    });
    const body = schema.parse(req.body);
    const salary = await StaffSalary.create({
      businessId: req.businessId,
      staffId: member._id,
      staffName: member.userId?.name || 'Staff',
      amountPaise: body.amountPaise,
      paidDate: body.paidDate ? new Date(`${body.paidDate}T12:00:00.000`) : new Date(),
      payoutType: body.payoutType,
      note: body.note.trim(),
      createdBy: req.user._id,
    });
    return reply.code(201).send({ salary });
  });

  app.delete('/employees/salaries/:salaryId', { preHandler: requirePermission('employees.manage') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'salaries', label: 'Staff salaries' });
    const deleted = await StaffSalary.findOneAndDelete({
      _id: req.params.salaryId,
      businessId: req.businessId,
    });
    assertFound(deleted, 'Salary record not found');
    return { deleted: true };
  });

  app.get('/business/settings', { preHandler: requirePermission('settings.view') }, async (req) => {
    const subscription = await Subscription.findOne({ businessId: req.businessId }).populate('planId');
    return { business: req.business, subscription };
  });

  app.patch('/business/settings', { preHandler: requirePermission('settings.manage') }, async (req) => {
    const schema = z.object({
      name: z.string().min(2).optional(),
      phone: indianPhoneRequired.optional(),
      email: z.string().email().optional().or(z.literal('')),
      isWhatsappNumber: z.boolean().optional(),
      address: z.string().optional(),
      town: z.string().optional(),
      district: z.string().optional(),
      pinCode: z.string().optional(),
      gstin: z.string().optional(),
      settings: z
        .object({
          invoicePrefix: z.string().optional(),
          bookingPrefix: z.string().optional(),
          defaultLanguage: z.enum(['en', 'ta']).optional(),
          termsAndConditions: z.string().optional(),
        })
        .optional(),
      customBookingFields: z
        .array(
          z.object({
            key: z.string().min(1),
            label: z.string().min(1),
            type: z.enum(['text', 'number', 'date', 'boolean']).default('text'),
            required: z.boolean().default(false),
            enabled: z.boolean().default(true),
          })
        )
        .optional(),
    });
    const body = schema.parse(req.body);

    const { isWhatsappNumber, email, ...bizFields } = body;
    const update = { ...bizFields };
    let oldOwnerPhone = '';
    let newOwnerPhone = '';
    if (bizFields.phone !== undefined && req.membership?.isOwner) {
      const cleanPhone = bizFields.phone.trim();
      const dupPhone = await User.findOne({ phone: cleanPhone, _id: { $ne: req.user._id } });
      if (dupPhone) {
        throw new AppError('This mobile number is already registered with another account', 409, 'PHONE_EXISTS');
      }
      update.phone = cleanPhone;
      oldOwnerPhone = String(req.user?.phone || '').trim();
      newOwnerPhone = cleanPhone;
    }
    if (email !== undefined) {
      const cleanEmail = email ? email.trim().toLowerCase() : '';
      if (cleanEmail && req.membership?.isOwner) {
        const dupEmail = await User.findOne({ email: cleanEmail, _id: { $ne: req.user._id } });
        if (dupEmail) {
          throw new AppError('This email address is already registered with another account', 409, 'EMAIL_EXISTS');
        }
      }
      update.email = cleanEmail;
    }
    if (body.settings) {
      update.settings = { ...req.business.settings.toObject(), ...body.settings };
    }

    const business = await Business.findByIdAndUpdate(
      req.businessId,
      { $set: update },
      { new: true }
    );

    let updatedUser = null;
    if (req.membership?.isOwner) {
      const userSet = {};
      const userUnset = {};
      if (bizFields.phone !== undefined) userSet.phone = bizFields.phone.trim();
      if (typeof isWhatsappNumber === 'boolean') userSet.isWhatsappNumber = isWhatsappNumber;
      if (email !== undefined) {
        const cleanEmail = email ? email.trim().toLowerCase() : '';
        const prevUser = await User.findById(req.user._id).select('email').lean();
        const prevEmail = String(prevUser?.email || '').trim().toLowerCase();
        if (cleanEmail) {
          userSet.email = cleanEmail;
        } else {
          userUnset.email = 1;
        }
        if (prevEmail !== cleanEmail) {
          userUnset.googleId = 1;
        }
      }
      const userUpdateDoc = {
        ...(Object.keys(userSet).length ? { $set: userSet } : {}),
        ...(Object.keys(userUnset).length ? { $unset: userUnset } : {}),
      };
      if (Object.keys(userUpdateDoc).length) {
        updatedUser = await User.findByIdAndUpdate(req.user._id, userUpdateDoc, { new: true }).select(
          '-passwordHash -resetOtp'
        );
      }
      if (newOwnerPhone && newOwnerPhone !== oldOwnerPhone) {
        await recordAudit({
          scope: 'tenant',
          businessId: req.businessId,
          actor: req.user,
          action: 'owner.phone_changed',
          targetType: 'User',
          targetId: req.user._id,
          details: { oldPhone: oldOwnerPhone, newPhone: newOwnerPhone },
        });
        await createTenantNotification({
          businessId: req.businessId,
          title: 'Registered Phone Number Updated',
          body: `Owner mobile number changed from ${oldOwnerPhone} to ${newOwnerPhone}.`,
          type: 'security_alert',
          meta: { oldPhone: oldOwnerPhone, newPhone: newOwnerPhone },
        });
      }
    }

    return { business, ...(updatedUser ? { user: updatedUser } : {}) };
  });

  app.get('/support', { preHandler: requireAnyPermission(['support.view', 'settings.view']) }, async (req) => {
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const search = String(req.query?.search || '').trim();
    const filter = { businessId: req.businessId };
    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { ticketNumber: { $regex: safeSearch, $options: 'i' } },
        { subject: { $regex: safeSearch, $options: 'i' } },
        { description: { $regex: safeSearch, $options: 'i' } },
      ];
    }
    const baseQuery = SupportTicket.find(filter).sort({ createdAt: -1 });
    const [tickets, total] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      SupportTicket.countDocuments(filter),
    ]);
    return {
      tickets,
      pagination: buildPaginationMeta(page, limit, total, tickets.length),
    };
  });

  app.post('/support', { preHandler: requireAnyPermission(['support.manage', 'support.view', 'settings.view']) }, async (req, reply) => {
    const schema = z.object({
      subject: z.string().min(3),
      description: z.string().optional().default(''),
      category: z.enum(['billing', 'technical', 'onboarding', 'feature_request', 'other']).default('technical'),
      priority: z.enum(['low', 'medium', 'high']).default('medium'),
    });
    const body = schema.parse(req.body);
    const count = await SupportTicket.countDocuments();
    const ticket = await SupportTicket.create({
      ...body,
      ticketNumber: `TKT-${101 + count}`,
      businessId: req.businessId,
      createdBy: req.user._id,
    });
    await createPlatformNotification({
      title: `New Support Ticket (${ticket.ticketNumber})`,
      body: `${req.business?.name || 'Business'}: ${ticket.subject}`,
      type: 'support_ticket',
      meta: { ticketId: String(ticket._id), businessId: String(req.businessId) },
    });
    return reply.code(201).send({ ticket });
  });

  // ---------------- SUBSCRIPTION LIFECYCLE ----------------
  app.get('/subscriptions/current', { preHandler: requireAnyPermission(['subscription.view', 'settings.view']) }, async (req) => {
    const [subDoc, plans, payments, equipmentCount, assetCount, branchCount, staffCount] = await Promise.all([
      Subscription.findOne({ businessId: req.businessId }).populate('planId'),
      SubscriptionPlan.find({ isActive: true }).sort({ displayOrder: 1, monthlyPricePaise: 1 }),
      SubscriptionPayment.find({ businessId: req.businessId }).sort({ createdAt: -1 }).limit(20),
      Equipment.countDocuments({ businessId: req.businessId, status: 'active' }),
      EquipmentAsset.countDocuments({ businessId: req.businessId, status: { $ne: 'inactive' } }),
      Branch.countDocuments({ businessId: req.businessId, isActive: true }),
      BusinessMember.countDocuments({ businessId: req.businessId, status: 'active', isOwner: { $ne: true } }),
    ]);
    if (subDoc && subDoc.renewalDate && new Date(subDoc.renewalDate) < new Date() && !['cancelled', 'expired', 'suspended'].includes(subDoc.status)) {
      subDoc.status = 'expired';
      await subDoc.save();
    }
    return {
      subscription: subDoc,
      features: getSubscriptionFeatures(subDoc),
      plans,
      payments,
      usage: { equipmentCount, assetCount, branchCount, staffCount },
    };
  });

  app.post('/subscriptions/create-order', { preHandler: requireAnyPermission(['subscription.manage', 'settings.manage']) }, async (req) => {
    const schema = z.object({
      planId: z.string(),
      billingCycle: z.enum(['monthly', 'annual', 'trial']).default('monthly'),
    });
    const body = schema.parse(req.body || {});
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
          receipt: `sub_${req.businessId}_${Date.now()}`,
          notes: {
            businessId: String(req.businessId),
            planId: String(plan._id),
            billingCycle: effectiveCycle,
          },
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

  app.post('/subscriptions/change-plan', { preHandler: requireAnyPermission(['subscription.manage', 'settings.manage']) }, async (req) => {
    const schema = z.object({
      planId: z.string(),
      billingCycle: z.enum(['monthly', 'annual', 'trial']).default('monthly'),
      razorpayOrderId: z.string().optional().default(''),
      razorpayPaymentId: z.string().optional().default(''),
      razorpaySignature: z.string().optional().default(''),
      paymentMethod: z.string().optional().default('upi'),
    });
    const body = schema.parse(req.body);
    const plan = await SubscriptionPlan.findById(body.planId);
    if (!plan || plan.isActive === false) {
      throw new AppError('Plan not found or inactive', 404, 'PLAN_NOT_FOUND');
    }

    const [equipmentCount, assetCount, branchCount, staffCount] = await Promise.all([
      Equipment.countDocuments({ businessId: req.businessId, status: 'active' }),
      EquipmentAsset.countDocuments({ businessId: req.businessId, status: { $ne: 'inactive' } }),
      Branch.countDocuments({ businessId: req.businessId, isActive: true }),
      BusinessMember.countDocuments({ businessId: req.businessId, status: 'active', isOwner: { $ne: true } }),
    ]);

    const blockers = [];
    if (plan.limits?.maxEquipment && equipmentCount > plan.limits.maxEquipment) {
      blockers.push(`delete ${equipmentCount - plan.limits.maxEquipment} Equipment (currently ${equipmentCount}, limit ${plan.limits.maxEquipment})`);
    }
    if (plan.limits?.maxAssets && assetCount > plan.limits.maxAssets) {
      blockers.push(`delete ${assetCount - plan.limits.maxAssets} Serialized unit(s) (currently ${assetCount}, limit ${plan.limits.maxAssets})`);
    }
    if (plan.limits?.maxBranches && branchCount > plan.limits.maxBranches) {
      blockers.push(`delete ${branchCount - plan.limits.maxBranches} Branch(es) (currently ${branchCount}, limit ${plan.limits.maxBranches})`);
    }
    if (plan.limits?.maxStaff && staffCount > plan.limits.maxStaff) {
      blockers.push(`delete ${staffCount - plan.limits.maxStaff} Staff member(s) (currently ${staffCount}, limit ${plan.limits.maxStaff})`);
    }
    if (blockers.length > 0) {
      throw new AppError(
        `Cannot switch to ${plan.name}. Please ${blockers.join(', ')} first.`,
        400,
        'DOWNGRADE_LIMIT_EXCEEDED'
      );
    }

    const isTrial = plan.monthlyPricePaise === 0;
    const effectiveCycle = isTrial ? 'trial' : (body.billingCycle === 'annual' ? 'annual' : 'monthly');
    const now = new Date();
    const amountPaise = isTrial
      ? 0
      : effectiveCycle === 'annual'
      ? plan.annualPricePaise
      : plan.monthlyPricePaise;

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
    const lockedEntitlements = {
      maxEquipment: plan.limits?.maxEquipment ?? 25,
      maxAssets: plan.limits?.maxAssets ?? 25,
      maxStaff: plan.limits?.maxStaff ?? 3,
      maxBranches: plan.limits?.maxBranches ?? 1,
    };

    let sub = await Subscription.findOne({ businessId: req.businessId });
    const prevPlanId = sub?.planId;
    const baseRenewalDate =
      !isTrial &&
      sub &&
      sub.status === 'active' &&
      String(sub.planId) === String(plan._id) &&
      sub.renewalDate
        ? new Date(Math.max(now.getTime(), new Date(sub.renewalDate).getTime()))
        : new Date(now);
    const renewal = new Date(baseRenewalDate);
    renewal.setDate(renewal.getDate() + (isTrial ? (plan.trialDays || 14) : effectiveCycle === 'annual' ? 365 : 30));

    if (!sub) {
      sub = await Subscription.create({
        businessId: req.businessId,
        planId: plan._id,
        billingCycle: effectiveCycle,
        status: isTrial ? 'trialing' : 'active',
        startDate: now,
        renewalDate: renewal,
        amountPaise,
        entitlements: lockedEntitlements,
      });
    } else {
      sub.planId = plan._id;
      sub.billingCycle = effectiveCycle;
      sub.status = isTrial ? 'trialing' : 'active';
      sub.startDate = now;
      sub.renewalDate = renewal;
      sub.amountPaise = amountPaise;
      sub.entitlements = lockedEntitlements;
      await sub.save();
    }

    if (amountPaise > 0) {
      await SubscriptionPayment.create({
        businessId: req.businessId,
        subscriptionId: sub._id,
        planId: plan._id,
        planName: plan.name,
        transactionType: 'payment',
        amountPaise,
        method: body.paymentMethod || 'upi',
        gateway: rzpSecret ? 'razorpay_live' : 'razorpay_demo',
        razorpayOrderId: body.razorpayOrderId || '',
        razorpayPaymentId:
          body.razorpayPaymentId || `pay_demo_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        razorpaySignature: body.razorpaySignature || '',
        status: 'succeeded',
        notes: prevPlanId ? `Plan changed to ${plan.name} (${effectiveCycle})` : `Subscribed to ${plan.name}`,
        createdBy: req.user._id,
      });
    }

    await recordAudit({
      scope: 'tenant',
      businessId: req.businessId,
      actor: req.user,
      action: 'subscription.change_plan',
      targetType: 'Subscription',
      targetId: sub._id,
      details: { planName: plan.name, amountPaise },
    });

    await createPlatformNotification({
      title: 'Subscription Plan Updated',
      body: `${req.business?.name || 'Business'} switched to ${plan.name} (₹${Math.round(amountPaise / 100)}/mo)`,
      type: 'subscription_change',
      meta: { businessId: String(req.businessId), subscriptionId: String(sub._id) },
    });

    const populated = await Subscription.findById(sub._id).populate('planId');
    return { subscription: populated };
  });

  app.post('/subscriptions/cancel', { preHandler: requireAnyPermission(['subscription.manage', 'settings.manage']) }, async (req) => {
    const schema = z.object({
      reason: z.string().optional().default('Cancelled by owner'),
      requestRefund: z.boolean().default(false),
    });
    const body = schema.parse(req.body || {});

    const sub = assertFound(
      await Subscription.findOne({ businessId: req.businessId }).populate('planId'),
      'No active subscription found'
    );

    const prevAmount = sub.amountPaise || 0;
    sub.status = 'cancelled';
    await sub.save();

    let refund = null;
    if (body.requestRefund && prevAmount > 0 && sub.billingCycle !== 'trial') {
      const latestPay = await SubscriptionPayment.findOne({
        businessId: req.businessId,
        subscriptionId: sub._id,
        transactionType: 'payment',
        status: 'succeeded',
      }).sort({ createdAt: -1 });
      refund = await SubscriptionPayment.create({
        businessId: req.businessId,
        subscriptionId: sub._id,
        planId: sub.planId?._id,
        planName: sub.planId?.name || 'Plan',
        transactionType: 'refund',
        amountPaise: prevAmount,
        method: latestPay?.method || 'upi',
        gateway: latestPay?.gateway || 'razorpay_demo',
        razorpayOrderId: latestPay?.razorpayOrderId || '',
        razorpayPaymentId: latestPay?.razorpayPaymentId || '',
        status: 'pending',
        notes: `Refund requested by owner: ${body.reason}`,
        createdBy: req.user._id,
      });
    }

    await recordAudit({
      scope: 'tenant',
      businessId: req.businessId,
      actor: req.user,
      action: 'subscription.cancel',
      targetType: 'Subscription',
      targetId: sub._id,
      details: { reason: body.reason, refunded: !!refund, refundPaise: refund?.amountPaise || 0 },
    });

    if (refund) {
      const refundRupees = Math.round(refund.amountPaise / 100);
      await createPlatformNotification({
        title: 'Refund Requested',
        body: `${req.business?.name || 'Business'} cancelled ${sub.planId?.name || 'plan'} and requested a ₹${refundRupees} refund.`,
        type: 'refund_requested',
        meta: { businessId: String(req.businessId), refundId: String(refund._id) },
      });
    } else {
      await createPlatformNotification({
        title: 'Subscription Cancelled',
        body: `${req.business?.name || 'Business'} cancelled their ${sub.planId?.name || ''} subscription.`,
        type: 'subscription_cancelled',
        meta: { businessId: String(req.businessId), subscriptionId: String(sub._id) },
      });
    }

    return { subscription: sub, refund };
  });

  app.get('/razorpay/checkout', async (req, reply) => {
    const q = req.query || {};
    const keyId = String(q.keyId || process.env.RAZORPAY_KEY_ID || '').replace(/[<>"']/g, '');
    const orderId = String(q.orderId || '').replace(/[<>"']/g, '');
    const rawAmount = Number(q.amount);
    const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount) : 0;
    const bizName = String(q.name || 'RentFlow Subscription').replace(/[<>"']/g, '');
    const planName = String(q.planName || 'Plan').replace(/[<>"']/g, '');
    const phone = String(q.phone || '').replace(/[<>"']/g, '');
    const html = `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>RentFlow Checkout</title>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body style="font-family:sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#F8FAFC;margin:0;padding:20px;">
  <div id="box" style="background:#fff;border-radius:16px;padding:24px;max-width:380px;width:100%;text-align:center;box-shadow:0 6px 24px rgba(15,23,42,.08);">
    <h2 style="margin:0 0 8px;color:#4F46E5;">${bizName}</h2>
    <p style="margin:0 0 18px;color:#475569;font-size:14px;">${planName} • ₹${Math.round(amount / 100)}</p>
    <button id="payBtn" style="background:#4F46E5;color:#fff;border:0;border-radius:10px;padding:12px 20px;font-weight:700;font-size:15px;width:100%;cursor:pointer;">Pay Now</button>
    <p id="msg" style="margin:14px 0 0;color:#16A34A;font-size:13px;font-weight:700;"></p>
  </div>
  <script>
    function openRzp() {
      if (!window.Razorpay || !${JSON.stringify(keyId)} || !${JSON.stringify(orderId)}) return;
      var rzp = new Razorpay({
        key: ${JSON.stringify(keyId)},
        amount: ${amount},
        currency: 'INR',
        name: ${JSON.stringify(bizName)},
        description: ${JSON.stringify(planName)},
        order_id: ${JSON.stringify(orderId)},
        prefill: { contact: ${JSON.stringify(phone)} },
        theme: { color: '#4F46E5' },
        handler: function (resp) {
          document.getElementById('msg').innerText = 'Payment successful! Ref: ' + resp.razorpay_payment_id + '. Return to RentFlow app and tap Verify Payment.';
          document.getElementById('payBtn').style.display = 'none';
        }
      });
      rzp.open();
    }
    document.getElementById('payBtn').onclick = openRzp;
    window.onload = openRzp;
  </script>
</body>
</html>`;
    return reply.type('text/html').send(html);
  });

  app.register(async function razorpayWebhookPlugin(scope) {
    scope.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body, done) => {
      req.rawBody = body;
      try {
        done(null, body.length ? JSON.parse(body.toString('utf8')) : {});
      } catch (err) {
        done(err, undefined);
      }
    });

    scope.post('/webhooks/razorpay', async (req, reply) => {
      const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
      if (!webhookSecret && process.env.NODE_ENV === 'production') {
        return reply.code(503).send({ error: 'Razorpay webhook secret not configured' });
      }
      if (webhookSecret) {
        const sig = String(req.headers['x-razorpay-signature'] || '').trim();
        const rawPayload = Buffer.isBuffer(req.rawBody)
          ? req.rawBody
          : Buffer.from(JSON.stringify(req.body || {}), 'utf8');
        const expected = crypto
          .createHmac('sha256', webhookSecret)
          .update(rawPayload)
          .digest('hex');
        const sigBuf = Buffer.from(sig, 'utf8');
        const expBuf = Buffer.from(expected, 'utf8');
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
          return reply.code(400).send({ error: 'Invalid webhook signature' });
        }
      }

      const event = req.body?.event;
      if (event === 'payment.captured' || event === 'order.paid') {
        const pay = req.body?.payload?.payment?.entity || {};
        const orderId = String(pay.order_id || '');
        const paymentId = String(pay.id || '');
        const notes = pay.notes || {};
        if (paymentId && notes.businessId && notes.planId) {
          const exists = await SubscriptionPayment.findOne({ razorpayPaymentId: paymentId });
          if (!exists) {
            const plan = await SubscriptionPlan.findById(notes.planId);
            if (plan) {
              const billingCycle = notes.billingCycle === 'annual' ? 'annual' : 'monthly';
              const expectedAmountPaise =
                billingCycle === 'annual' ? plan.annualPricePaise : plan.monthlyPricePaise;
              const amountPaise = Math.max(0, Number(pay.amount || 0));
              if (
                Number.isFinite(expectedAmountPaise) &&
                expectedAmountPaise > 0 &&
                amountPaise !== expectedAmountPaise
              ) {
                return reply.code(200).send({ received: true, ignored: 'amount_mismatch' });
              }
              const now = new Date();
              const existingSub = await Subscription.findOne({ businessId: notes.businessId });
              const baseDate =
                existingSub &&
                existingSub.status === 'active' &&
                String(existingSub.planId) === String(plan._id) &&
                existingSub.renewalDate
                  ? new Date(Math.max(now.getTime(), new Date(existingSub.renewalDate).getTime()))
                  : new Date(now);
              const renewalDate = new Date(baseDate);
              renewalDate.setDate(renewalDate.getDate() + (billingCycle === 'annual' ? 365 : 30));
              const sub = await Subscription.findOneAndUpdate(
                { businessId: notes.businessId },
                {
                  $set: {
                    planId: plan._id,
                    billingCycle,
                    status: 'active',
                    startDate: now,
                    renewalDate,
                    amountPaise,
                    entitlements: {
                      maxEquipment: plan.limits?.maxEquipment ?? 25,
                      maxAssets: plan.limits?.maxAssets ?? 25,
                      maxStaff: plan.limits?.maxStaff ?? 3,
                      maxBranches: plan.limits?.maxBranches ?? 1,
                    },
                  },
                },
                { new: true, upsert: true }
              );
              try {
                await SubscriptionPayment.create({
                  businessId: notes.businessId,
                  subscriptionId: sub._id,
                  planId: plan._id,
                  planName: plan.name,
                  transactionType: 'payment',
                  amountPaise,
                  method: pay.method || 'upi',
                  gateway: 'razorpay_live',
                  razorpayOrderId: orderId,
                  razorpayPaymentId: paymentId,
                  status: 'succeeded',
                  notes: `Activated via Razorpay webhook (${event}, ${billingCycle})`,
                });
              } catch (err) {
                if (err?.code === 11000) {
                  return reply.code(200).send({ ok: true, received: true, duplicate: true });
                }
                throw err;
              }
            }
          }
        }
      } else if (event === 'payment.failed') {
        const pay = req.body?.payload?.payment?.entity || {};
        const orderId = String(pay.order_id || '');
        const paymentId = String(pay.id || '');
        const notes = pay.notes || {};
        if (paymentId && notes.businessId) {
          const exists = await SubscriptionPayment.findOne({ razorpayPaymentId: paymentId });
          if (!exists) {
            const sub = await Subscription.findOne({ businessId: notes.businessId });
            if (sub) {
              const plan = notes.planId ? await SubscriptionPlan.findById(notes.planId) : null;
              const failReason = String(
                pay.error_description || pay.error_reason || 'Razorpay payment failed'
              ).slice(0, 250);
              const amountPaise = Math.max(0, Number(pay.amount || 0));
              await SubscriptionPayment.create({
                businessId: notes.businessId,
                subscriptionId: sub._id,
                planId: plan?._id || sub.planId,
                planName: plan?.name || 'Plan',
                transactionType: 'payment',
                amountPaise,
                method: pay.method || 'upi',
                gateway: 'razorpay_live',
                razorpayOrderId: orderId,
                razorpayPaymentId: paymentId,
                status: 'failed',
                notes: failReason,
              });
              await createTenantNotification({
                businessId: notes.businessId,
                title: 'Subscription Payment Failed',
                body: `Payment of ₹${Math.round(amountPaise / 100)} failed (${failReason}). Please retry in More → Subscription.`,
                type: 'subscription_payment_failed',
                meta: { razorpayPaymentId: paymentId },
              }).catch(() => {});
            }
          }
        }
      } else if (event === 'refund.processed') {
        const rf = req.body?.payload?.refund?.entity || {};
        const refundId = String(rf.id || '');
        const paymentId = String(rf.payment_id || '');
        if (refundId || paymentId) {
          let existingRefund = null;
          if (refundId) {
            existingRefund = await SubscriptionPayment.findOne({
              transactionType: 'refund',
              razorpayRefundId: refundId,
            });
          }
          if (!existingRefund && paymentId) {
            existingRefund = await SubscriptionPayment.findOne({
              transactionType: 'refund',
              razorpayPaymentId: paymentId,
            });
          }
          let origPay = null;
          if (!existingRefund && paymentId) {
            origPay = await SubscriptionPayment.findOne({
              razorpayPaymentId: paymentId,
              transactionType: 'payment',
            });
            if (origPay) {
              existingRefund = await SubscriptionPayment.findOne({
                businessId: origPay.businessId,
                subscriptionId: origPay.subscriptionId,
                transactionType: 'refund',
                status: { $in: ['pending', 'processing'] },
              }).sort({ createdAt: 1 });
            }
          }
          if (existingRefund) {
            if (existingRefund.status !== 'refunded') {
              existingRefund.status = 'refunded';
              if (refundId) existingRefund.razorpayRefundId = refundId;
              if (paymentId && !existingRefund.razorpayPaymentId) existingRefund.razorpayPaymentId = paymentId;
              existingRefund.refundHistory = [
                ...(existingRefund.refundHistory || []),
                {
                  status: 'refunded',
                  reason: 'Refund processed via Razorpay webhook',
                  updatedByName: 'Razorpay',
                  updatedAt: new Date(),
                },
              ];
              await existingRefund.save();
              await createTenantNotification({
                businessId: existingRefund.businessId,
                title: 'Refund Credited',
                body: `Your refund of ₹${Math.round((existingRefund.amountPaise || 0) / 100)} has been processed by Razorpay.`,
                type: 'subscription_refund',
                meta: { refundId: String(existingRefund._id) },
              }).catch(() => {});
            }
          } else if (origPay) {
            const amountPaise = Math.max(0, Number(rf.amount || origPay.amountPaise || 0));
            let createdRefund;
            try {
              createdRefund = await SubscriptionPayment.create({
                businessId: origPay.businessId,
                subscriptionId: origPay.subscriptionId,
                planId: origPay.planId,
                planName: origPay.planName || 'Plan',
                transactionType: 'refund',
                amountPaise,
                method: origPay.method || 'upi',
                gateway: 'razorpay_live',
                razorpayOrderId: origPay.razorpayOrderId || '',
                razorpayPaymentId: paymentId,
                razorpayRefundId: refundId,
                status: 'refunded',
                notes: 'Refund processed via Razorpay webhook',
                refundHistory: [
                  {
                    status: 'refunded',
                    reason: 'Refund processed via Razorpay webhook',
                    updatedByName: 'Razorpay',
                    updatedAt: new Date(),
                  },
                ],
              });
            } catch (err) {
              if (err?.code === 11000) {
                return reply.code(200).send({ ok: true, received: true, duplicate: true });
              }
              throw err;
            }
            await createTenantNotification({
              businessId: origPay.businessId,
              title: 'Refund Credited',
              body: `Your refund of ₹${Math.round(amountPaise / 100)} has been processed by Razorpay.`,
              type: 'subscription_refund',
              meta: { refundId: String(createdRefund._id) },
            }).catch(() => {});
          }
        }
      }
      return { received: true };
    });
  });
}

