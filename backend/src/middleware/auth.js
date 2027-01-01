import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Business } from '../models/Business.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { TenantRole } from '../models/TenantRole.js';
import { AppError } from '../utils/errors.js';

export function signTokens(user) {
  const payload = { sub: String(user._id), userType: user.userType };
  const accessToken = jwt.sign(payload, env.jwtSecret, { expiresIn: '12h' });
  const refreshToken = jwt.sign(payload, env.jwtRefreshSecret, { expiresIn: '30d' });
  return { accessToken, refreshToken };
}

export async function requireAuth(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError('Invalid or expired token', 401, 'INVALID_TOKEN');
  }

  const user = await User.findById(decoded.sub).select('-passwordHash');
  if (!user || user.status !== 'active') {
    throw new AppError('User account is inactive or not found', 401, 'UNAUTHORIZED');
  }
  const lastSeenMs = user.lastLoginAt ? new Date(user.lastLoginAt).getTime() : 0;
  if (!lastSeenMs || Date.now() - lastSeenMs > 60 * 1000) {
    const now = new Date();
    user.lastLoginAt = now;
    User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } }).catch(() => {});
  }
  req.user = user;
}

export async function requireTenant(req) {
  await requireAuth(req);

  const requestedBusinessId = req.headers['x-business-id'];
  const membershipQuery = {
    userId: req.user._id,
    status: 'active',
  };
  if (requestedBusinessId) {
    membershipQuery.businessId = requestedBusinessId;
  }

  const membership = await BusinessMember.findOne(membershipQuery);
  if (!membership) {
    throw new AppError('No active membership for this business', 403, 'FORBIDDEN_TENANT');
  }
  if (!membership.isOwner && membership.canLogin === false) {
    throw new AppError('App login is disabled for this staff member', 403, 'LOGIN_DISABLED');
  }

  const business = await Business.findById(membership.businessId);
  if (!business) {
    throw new AppError('Business not found', 404, 'BUSINESS_NOT_FOUND');
  }
  if (business.status === 'suspended') {
    throw new AppError('Business account is suspended', 403, 'BUSINESS_SUSPENDED');
  }

  let permissions = [];
  if (!membership.isOwner && membership.roleIds?.length) {
    const roles = await TenantRole.find({
      _id: { $in: membership.roleIds },
      businessId: business._id,
      isActive: true,
    });
    const keySet = new Set();
    for (const role of roles) {
      for (const key of role.permissionKeys) keySet.add(key);
    }
    permissions = Array.from(keySet);
  }

  req.business = business;
  req.businessId = business._id;
  req.membership = membership;
  req.permissions = permissions;
}

export function requirePermission(permissionKey) {
  return async function (req) {
    await requireTenant(req);
    if (req.membership.isOwner) return;
    if (!req.permissions.includes(permissionKey)) {
      throw new AppError(`Missing permission: ${permissionKey}`, 403, 'FORBIDDEN_PERMISSION');
    }
  };
}

export function requireAnyPermission(permissionKeys = []) {
  return async function (req) {
    await requireTenant(req);
    if (req.membership.isOwner) return;
    if (!permissionKeys.some((k) => req.permissions.includes(k))) {
      throw new AppError(`Missing permission: ${permissionKeys[0] || 'access'}`, 403, 'FORBIDDEN_PERMISSION');
    }
  };
}

export function requirePlatformPermission(permissionKey) {
  return async function (req) {
    await requireAuth(req);
    if (req.user.userType === 'super_admin') return;
    if (
      req.user.userType === 'platform_staff' &&
      req.user.platformPermissions.includes(permissionKey)
    ) {
      return;
    }
    throw new AppError('Platform admin access required', 403, 'FORBIDDEN_PLATFORM');
  };
}

