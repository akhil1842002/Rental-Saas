import { Subscription } from '../models/Subscription.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { Branch } from '../models/Branch.js';
import { AppError } from './errors.js';

const ALL_FEATURES_TRUE = Object.freeze({
  attendance: true,
  salaries: true,
  expenses: true,
  maintenance: true,
  roles: true,
  branches: true,
  netProfit: true,
  reports: true,
  bulkImport: true,
});

const STARTER_FEATURES = Object.freeze({
  attendance: false,
  salaries: false,
  expenses: false,
  maintenance: false,
  roles: false,
  branches: false,
  netProfit: false,
  reports: false,
  bulkImport: false,
});

const BUSINESS_FEATURES = Object.freeze({
  attendance: true,
  salaries: true,
  expenses: true,
  maintenance: true,
  roles: true,
  branches: true,
  netProfit: true,
  reports: false,
  bulkImport: false,
});

const PROFESSIONAL_ONLY_FEATURES = new Set(['reports', 'bulkImport']);

export function getPlanFeaturesForSlug(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  if (normalized === 'starter') return { ...STARTER_FEATURES };
  if (normalized === 'business') return { ...BUSINESS_FEATURES };
  if (normalized === 'professional') return { ...ALL_FEATURES_TRUE };
  return { ...ALL_FEATURES_TRUE };
}

export function getSubscriptionFeatures(sub) {
  return getPlanFeaturesForSlug(sub?.planId?.slug);
}

export async function assertPlanFeature({ businessId, feature, label }) {
  const sub = await Subscription.findOne({ businessId }).populate('planId');
  if (!sub) return;

  if (sub.renewalDate && new Date(sub.renewalDate) < new Date() && !['cancelled', 'expired', 'suspended'].includes(sub.status)) {
    sub.status = 'expired';
    await sub.save();
  }

  if (['cancelled', 'expired', 'suspended'].includes(sub.status)) {
    throw new AppError(
      'Your subscription is inactive. Please subscribe or renew a plan in More → Subscription.',
      403,
      'SUBSCRIPTION_INACTIVE'
    );
  }

  const slug = sub?.planId?.slug;
  if (!slug) return;

  const features = getPlanFeaturesForSlug(slug);
  if (!features[feature]) {
    const minPlan = PROFESSIONAL_ONLY_FEATURES.has(feature) ? 'Professional' : 'Business';
    throw new AppError(
      `${label} requires the ${minPlan} plan. Please upgrade in More → Subscription.`,
      403,
      'PLAN_FEATURE_LOCKED'
    );
  }
}

export async function assertActiveSubscription(businessId) {
  const sub = await Subscription.findOne({ businessId });
  if (!sub) return null;
  if (sub.renewalDate && new Date(sub.renewalDate) < new Date() && !['cancelled', 'expired', 'suspended'].includes(sub.status)) {
    sub.status = 'expired';
    await sub.save();
  }
  if (['cancelled', 'expired', 'suspended'].includes(sub.status)) {
    throw new AppError(
      'Your subscription is inactive. Please subscribe or renew a plan in More → Subscription.',
      403,
      'SUBSCRIPTION_INACTIVE'
    );
  }
  return sub;
}

export async function assertPlanLimit({ businessId, resource, additional = 1 }) {
  const sub = await Subscription.findOne({ businessId }).populate('planId');
  if (!sub) return;

  if (sub.renewalDate && new Date(sub.renewalDate) < new Date() && !['cancelled', 'expired', 'suspended'].includes(sub.status)) {
    sub.status = 'expired';
    await sub.save();
  }

  if (['cancelled', 'expired', 'suspended'].includes(sub.status)) {
    throw new AppError(
      'Your subscription is inactive. Please subscribe or renew a plan in More → Subscription.',
      403,
      'SUBSCRIPTION_INACTIVE'
    );
  }

  const limits = sub?.entitlements?.maxEquipment !== undefined ? sub.entitlements : sub?.planId?.limits;
  if (!limits) return;

  let count = 0;
  let max = Infinity;
  let label = resource;

  if (resource === 'equipment') {
    count = await Equipment.countDocuments({ businessId, status: 'active' });
    max = limits.maxEquipment ?? Infinity;
    label = 'equipment items';
  } else if (resource === 'assets') {
    count = await EquipmentAsset.countDocuments({ businessId, status: { $ne: 'inactive' } });
    max = sub?.entitlements?.maxAssets ?? sub?.planId?.limits?.maxAssets ?? Infinity;
    label = 'serialized units';
  } else if (resource === 'staff') {
    count = await BusinessMember.countDocuments({ businessId, status: 'active', isOwner: { $ne: true } });
    max = limits.maxStaff ?? Infinity;
    label = 'staff members';
  } else if (resource === 'branches') {
    count = await Branch.countDocuments({ businessId, isActive: true });
    max = limits.maxBranches ?? Infinity;
    label = 'branches';
  }

  const parsedAdd = Number(additional);
  const add = Number.isFinite(parsedAdd) ? Math.max(0, parsedAdd) : 1;
  if (count + add > max) {
    const extraMsg = add > 1 ? ` (trying to add ${add})` : '';
    throw new AppError(
      `Plan limit reached (${count}/${max} ${label})${extraMsg}. Upgrade your plan in More → Subscription.`,
      403,
      'PLAN_LIMIT_REACHED'
    );
  }
}

