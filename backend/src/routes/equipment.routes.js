import { z } from 'zod';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { Booking } from '../models/Booking.js';
import { Branch } from '../models/Branch.js';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';
import { Category } from '../models/Category.js';
import { requirePermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';
import { checkAvailability } from '../utils/availability.js';
import { assertPlanFeature, assertPlanLimit } from '../utils/planLimits.js';
import { bulkImportEquipment, deleteEquipmentSafely, getEffectiveAttributes, resolveUniqueAssetCode } from '../utils/equipmentImport.js';
import { buildPaginationMeta, parsePageParams } from '../utils/pagination.js';
import { endOfIstDay, startOfIstDay } from '../utils/timezone.js';

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ratesPatchSchema = z.object({
  hourlyPaise: z.number().int().min(0).optional(),
  dailyPaise: z.number().int().min(0).optional(),
  weeklyPaise: z.number().int().min(0).optional(),
  monthlyPaise: z.number().int().min(0).optional(),
  acrePaise: z.number().int().min(0).optional(),
  quantityPaise: z.number().int().min(0).optional(),
  customPaise: z.number().int().min(0).optional(),
});

const equipmentSchema = z.object({
  name: z.string().optional().default(''),
  branchId: z.string().optional().nullable(),
  categorySlug: z.string().min(1),
  subcategorySlug: z.string().optional().default(''),
  brand: z.string().optional().default(''),
  model: z.string().optional().default(''),
  description: z.string().optional().default(''),
  trackingType: z.enum(['serialized', 'quantity']).optional(),
  totalQuantity: z.number().int().min(0).optional(),
  rates: z
    .object({
      hourlyPaise: z.number().int().min(0).default(0),
      dailyPaise: z.number().int().min(0).default(0),
      weeklyPaise: z.number().int().min(0).default(0),
      monthlyPaise: z.number().int().min(0).default(0),
      acrePaise: z.number().int().min(0).default(0),
      quantityPaise: z.number().int().min(0).default(0),
      customPaise: z.number().int().min(0).default(0),
    })
    .default({}),
  defaultUnit: z.enum(['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom']).default('day'),
  securityDepositPaise: z.number().int().min(0).default(0),
  lateFeePerDayPaise: z.number().int().min(0).default(0),
  operatorRequired: z.boolean().default(false),
  fuelIncluded: z.boolean().default(false),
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
  initialAssetCode: z.string().optional(),
});

const assetSchema = z.object({
  assetCode: z.string().min(1),
  serialNumber: z.string().optional().default(''),
  registrationNumber: z.string().optional().default(''),
  condition: z.enum(['excellent', 'good', 'fair', 'needs_repair']).default('good'),
  meterReading: z.number().min(0).default(0),
  dailyPaise: z.number().int().min(0).nullable().optional(),
  status: z
    .enum(['available', 'reserved', 'dispatched', 'rented', 'maintenance', 'inactive'])
    .default('available'),
  notes: z.string().optional().default(''),
});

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

async function validateAndFilterAttributes(categorySlug, rawAttributes, subcategorySlug = '') {
  const category = await Category.findOne({ slug: categorySlug });
  const activeAttrs = getEffectiveAttributes(category, subcategorySlug);
  const activeKeys = new Set(activeAttrs.map((a) => a.key));
  for (const rk of RATE_ATTR_KEYS) activeKeys.add(rk);
  const filteredAttributes = {};

  for (const [k, v] of Object.entries(rawAttributes || {})) {
    if (!activeKeys.has(k) || v === undefined || v === null) continue;
    if (Array.isArray(v)) {
      if (v.length > 0) filteredAttributes[k] = v;
    } else if (String(v).trim() !== '') {
      filteredAttributes[k] = v;
    }
  }

  const rawTracking = String(filteredAttributes.trackingType || '').toLowerCase();
  const isBulk = rawTracking.includes('bulk') || rawTracking === 'quantity';
  const isIndividual = rawTracking.includes('individual') || rawTracking === 'serialized';
  if (isIndividual) delete filteredAttributes.totalQuantity;
  if (isBulk) {
    delete filteredAttributes.machineCode;
    delete filteredAttributes.registrationNumber;
    delete filteredAttributes.serialNumber;
    delete filteredAttributes.assetCode;
  }

  for (const attr of activeAttrs) {
    if (!attr.required) continue;
    if (RATE_ATTR_KEYS.includes(attr.key)) continue;
    if (isIndividual && attr.key === 'totalQuantity') continue;
    if (isBulk && ['machineCode', 'registrationNumber', 'serialNumber', 'assetCode'].includes(attr.key)) continue;
    const val = filteredAttributes[attr.key];
    const missing = Array.isArray(val)
      ? val.length === 0
      : val === undefined || val === null || String(val).trim() === '';
    if (missing) {
      throw new AppError(
        attr.errorMessage || `${attr.label} is required for ${category?.name || categorySlug}`,
        400,
        'REQUIRED_ATTRIBUTE_MISSING'
      );
    }
  }

  return filteredAttributes;
}

function syncRatesFromAttributes(rates = {}, attrs = {}, overwrite = false) {
  const next = { ...(typeof rates?.toObject === 'function' ? rates.toObject() : rates) };
  const toPaise = (val) => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  };
  if ((overwrite || !next.dailyPaise) && attrs.dailyRate !== undefined) {
    next.dailyPaise = toPaise(attrs.dailyRate);
    if (overwrite || !next.quantityPaise) next.quantityPaise = next.dailyPaise;
  }
  if ((overwrite || !next.hourlyPaise) && attrs.hourlyRate !== undefined) {
    next.hourlyPaise = toPaise(attrs.hourlyRate);
  }
  if ((overwrite || !next.weeklyPaise) && attrs.weeklyRate !== undefined) {
    next.weeklyPaise = toPaise(attrs.weeklyRate);
  }
  if ((overwrite || !next.monthlyPaise) && attrs.monthlyRate !== undefined) {
    next.monthlyPaise = toPaise(attrs.monthlyRate);
  }
  if ((overwrite || !next.acrePaise) && attrs.perAcreRate !== undefined) {
    next.acrePaise = toPaise(attrs.perAcreRate);
  }
  const customVal = attrs.customRate ?? attrs.custom_rate ?? attrs.custom_rental_rate;
  if ((overwrite || !next.customPaise) && customVal !== undefined) {
    next.customPaise = toPaise(customVal);
  }
  if ((overwrite || !next.quantityPaise) && attrs.quantityRate !== undefined) {
    next.quantityPaise = toPaise(attrs.quantityRate);
  }
  return next;
}

function sanitizeCustomFields(customFields = []) {
  return (customFields || [])
    .filter((f) => f && String(f.label || '').trim() && String(f.value ?? '').trim() !== '')
    .map((f) => {
      const label = String(f.label).trim();
      const key = String(f.key || label.toLowerCase().replace(/[^a-z0-9]+/g, '_')).trim();
      return { key, label, value: f.value };
    });
}

export async function equipmentRoutes(app) {
  app.get('/equipment', { preHandler: requirePermission('equipment.view') }, async (req) => {
    const { category, search, branchId } = req.query;
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const filter = { businessId: req.businessId, status: { $ne: 'archived' } };
    if (category) filter.categorySlug = category;
    if (branchId && branchId !== 'all') filter.branchId = branchId;
    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { brand: { $regex: safeSearch, $options: 'i' } },
        { model: { $regex: safeSearch, $options: 'i' } },
        { categorySlug: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const baseQuery = Equipment.find(filter).populate('branchId', 'name town').sort({ createdAt: -1 });
    const [items, total] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      Equipment.countDocuments(filter),
    ]);
    const endOfToday = endOfIstDay();
    const [assets, activeBookings, openMaint] = await Promise.all([
      EquipmentAsset.find({
        businessId: req.businessId,
        equipmentId: { $in: items.map((i) => i._id) },
      }),
      Booking.find({
        businessId: req.businessId,
        $or: [
          { status: { $in: ['dispatched', 'active'] } },
          { status: 'confirmed', startDate: { $lte: endOfToday } },
        ],
      }).select('items status'),
      MaintenanceRecord.find({
        businessId: req.businessId,
        equipmentId: { $in: items.map((i) => i._id) },
        status: { $ne: 'completed' },
      }).select('equipmentId quantity returnedQuantity'),
    ]);

    const maintQtyByEquip = new Map();
    for (const m of openMaint) {
      const key = String(m.equipmentId);
      const rem = Math.max(0, (m.quantity || 1) - (m.returnedQuantity || 0));
      maintQtyByEquip.set(key, (maintQtyByEquip.get(key) || 0) + rem);
    }

    const assetsByEquip = new Map();
    for (const a of assets) {
      const key = String(a.equipmentId);
      if (!assetsByEquip.has(key)) assetsByEquip.set(key, []);
      assetsByEquip.get(key).push(a);
    }

    const rentedQtyByEquip = new Map();
    const reservedQtyByEquip = new Map();
    for (const b of activeBookings) {
      const isDispatched = ['dispatched', 'active'].includes(b.status);
      for (const line of b.items || []) {
        const key = String(line.equipmentId);
        const unreturned = Math.max(0, (line.quantity || 1) - (line.returnedQuantity || 0));
        if (isDispatched) {
          rentedQtyByEquip.set(key, (rentedQtyByEquip.get(key) || 0) + unreturned);
        } else {
          reservedQtyByEquip.set(key, (reservedQtyByEquip.get(key) || 0) + unreturned);
        }
      }
    }

    return {
      pagination: buildPaginationMeta(page, limit, total, items.length),
      equipment: items.map((item) => {
        const eqAssets = assetsByEquip.get(String(item._id)) || [];
        const rentedQty = rentedQtyByEquip.get(String(item._id)) || 0;
        const reservedQty = reservedQtyByEquip.get(String(item._id)) || 0;
        const maintQty =
          item.trackingType === 'quantity'
            ? maintQtyByEquip.get(String(item._id)) || 0
            : eqAssets.filter((a) => a.status === 'maintenance').length;
        const availQty = Math.max(0, (item.totalQuantity || 0) - rentedQty - reservedQty);
        return {
          ...item.toObject({ flattenMaps: true }),
          assets: eqAssets,
          assetSummary: {
            total: item.trackingType === 'quantity' ? (item.totalQuantity || 0) + maintQty : eqAssets.length,
            available:
              item.trackingType === 'quantity'
                ? availQty
                : eqAssets.filter((a) => a.status === 'available').length,
            reserved:
              item.trackingType === 'quantity'
                ? reservedQty
                : eqAssets.filter((a) => a.status === 'reserved').length,
            rented:
              item.trackingType === 'quantity'
                ? rentedQty
                : eqAssets.filter((a) => ['dispatched', 'rented'].includes(a.status)).length,
            maintenance: maintQty,
            inactive:
              item.trackingType === 'quantity'
                ? 0
                : eqAssets.filter((a) => a.status === 'inactive').length,
          },
        };
      }),
    };
  });

  app.post('/equipment/bulk-import', { preHandler: requirePermission('equipment.create') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'bulkImport', label: 'CSV bulk import' });
    const schema = z.object({
      categorySlug: z.string().min(1),
      csvText: z.string().optional().default(''),
      rows: z.array(z.record(z.any())).optional(),
    });
    const body = schema.parse(req.body);
    return bulkImportEquipment({
      businessId: req.businessId,
      categorySlug: body.categorySlug,
      csvText: body.csvText,
      rows: body.rows,
      enforcePlanLimit: true,
    });
  });

  app.post('/equipment', { preHandler: requirePermission('equipment.create') }, async (req, reply) => {
    await assertPlanLimit({ businessId: req.businessId, resource: 'equipment' });
    const body = equipmentSchema.parse(req.body);
    const { initialAssetCode, ...rest } = body;
    if (rest.branchId) {
      const branchExists = await Branch.exists({ _id: rest.branchId, businessId: req.businessId });
      if (!branchExists) {
        throw new AppError('Selected branch does not belong to this business', 400, 'INVALID_BRANCH');
      }
    }

    const filteredAttributes = await validateAndFilterAttributes(
      body.categorySlug,
      body.attributes,
      body.subcategorySlug
    );
    const syncedRates = syncRatesFromAttributes(rest.rates, filteredAttributes);
    const cleanedCustomFields = sanitizeCustomFields(rest.customFields);

    const resolvedName =
      String(rest.name || '').trim() ||
      String(filteredAttributes.equipmentName || filteredAttributes.name || filteredAttributes.brandSpecs || filteredAttributes.brand || '').trim() ||
      body.categorySlug;

    const rawTracking = String(rest.trackingType || filteredAttributes.trackingType || '').toLowerCase();
    const resolvedTracking =
      rawTracking.includes('bulk') || rawTracking === 'quantity'
        ? 'quantity'
        : rawTracking.includes('individual') || rawTracking === 'serialized'
          ? 'serialized'
          : Number(filteredAttributes.totalQuantity || 0) > 1
            ? 'quantity'
            : 'serialized';

    const resolvedQty =
      rest.totalQuantity !== undefined
        ? rest.totalQuantity
        : Math.max(1, Number(filteredAttributes.totalQuantity || 1) || 1);

    const explicitCode =
      initialAssetCode ||
      filteredAttributes.machineCode ||
      filteredAttributes.registrationNumber ||
      filteredAttributes.serialNumber ||
      filteredAttributes.assetCode ||
      '';
    const resolvedAssetCode =
      resolvedTracking === 'serialized'
        ? await resolveUniqueAssetCode({
          businessId: req.businessId,
          explicitCode,
          baseName: resolvedName,
        })
        : '';

    const assetCount =
      resolvedTracking === 'serialized' && resolvedAssetCode
        ? Math.min(Math.max(1, resolvedQty), 100)
        : 0;
    if (assetCount > 0) {
      await assertPlanLimit({ businessId: req.businessId, resource: 'assets', additional: assetCount });
    }

    const equipment = await Equipment.create({
      ...rest,
      name: resolvedName,
      trackingType: resolvedTracking,
      totalQuantity: resolvedQty,
      rates: syncedRates,
      attributes: filteredAttributes,
      customFields: cleanedCustomFields,
      businessId: req.businessId,
    });

    if (assetCount > 0) {
      for (let idx = 0; idx < assetCount; idx++) {
        const code =
          idx === 0
            ? resolvedAssetCode
            : await resolveUniqueAssetCode({
              businessId: req.businessId,
              explicitCode: `${resolvedAssetCode}-${idx + 1}`,
              baseName: resolvedName,
            });
        await EquipmentAsset.create({
          businessId: req.businessId,
          equipmentId: equipment._id,
          assetCode: code,
          status: 'available',
        });
      }
    }

    return reply.code(201).send({ equipment });
  });

  app.get('/equipment/:id', { preHandler: requirePermission('equipment.view') }, async (req) => {
    const equipment = assertFound(
      await Equipment.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Equipment not found'
    );
    const assets = await EquipmentAsset.find({
      businessId: req.businessId,
      equipmentId: equipment._id,
    }).sort({ assetCode: 1 });
    return { equipment, assets };
  });

  app.patch('/equipment/:id', { preHandler: requirePermission('equipment.edit') }, async (req) => {
    const patchSchema = equipmentSchema
      .omit({ rates: true })
      .partial()
      .extend({ rates: ratesPatchSchema.optional() });
    const body = patchSchema.parse(req.body);
    const existing = assertFound(
      await Equipment.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Equipment not found'
    );
    if (body.branchId) {
      const branchExists = await Branch.exists({ _id: body.branchId, businessId: req.businessId });
      if (!branchExists) {
        throw new AppError('Selected branch does not belong to this business', 400, 'INVALID_BRANCH');
      }
    }
    const existingRates =
      typeof existing.rates?.toObject === 'function' ? existing.rates.toObject() : (existing.rates || {});
    if (body.rates !== undefined) {
      body.rates = { ...existingRates, ...body.rates };
    }
    if (body.attributes !== undefined) {
      const catSlug = body.categorySlug || existing.categorySlug;
      const subSlug = body.subcategorySlug !== undefined ? body.subcategorySlug : existing.subcategorySlug;
      body.attributes = await validateAndFilterAttributes(catSlug, body.attributes, subSlug);
      body.rates = syncRatesFromAttributes(body.rates || existingRates, body.attributes, !req.body?.rates);
      if (!body.name && (body.attributes.equipmentName || body.attributes.name)) {
        body.name = String(body.attributes.equipmentName || body.attributes.name).trim();
      }
      if (!body.trackingType && body.attributes.trackingType) {
        const rawT = String(body.attributes.trackingType).toLowerCase();
        body.trackingType = rawT.includes('bulk') || rawT === 'quantity' ? 'quantity' : 'serialized';
      }
      if (body.totalQuantity === undefined && body.attributes.totalQuantity !== undefined) {
        body.totalQuantity = Math.max(1, Number(body.attributes.totalQuantity) || 1);
      }
    }
    if (body.customFields !== undefined) {
      body.customFields = sanitizeCustomFields(body.customFields);
    }
    const equipment = await Equipment.findOneAndUpdate(
      { _id: req.params.id, businessId: req.businessId },
      { $set: body },
      { new: true }
    );
    return { equipment };
  });

  app.delete('/equipment/:id', { preHandler: requirePermission('equipment.edit') }, async (req) => {
    await deleteEquipmentSafely({ businessId: req.businessId, equipmentId: req.params.id });
    return { deleted: true };
  });

  app.post('/equipment/:id/assets', { preHandler: requirePermission('assets.manage') }, async (req, reply) => {
    await assertPlanLimit({ businessId: req.businessId, resource: 'assets' });
    const equipment = assertFound(
      await Equipment.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Equipment not found'
    );
    const body = assetSchema.parse(req.body);
    const asset = await EquipmentAsset.create({
      ...body,
      businessId: req.businessId,
      equipmentId: equipment._id,
    });
    return reply.code(201).send({ asset });
  });

  app.patch('/assets/:assetId', { preHandler: requirePermission('assets.manage') }, async (req) => {
    const body = assetSchema.partial().parse(req.body);
    const existing = assertFound(
      await EquipmentAsset.findOne({ _id: req.params.assetId, businessId: req.businessId }),
      'Asset not found'
    );
    if (existing.status === 'inactive' && body.status && body.status !== 'inactive') {
      await assertPlanLimit({ businessId: req.businessId, resource: 'assets' });
    }
    const asset = await EquipmentAsset.findOneAndUpdate(
      { _id: req.params.assetId, businessId: req.businessId },
      { $set: body },
      { new: true }
    );
    return { asset };
  });

  app.delete('/assets/:assetId', { preHandler: requirePermission('assets.manage') }, async (req) => {
    const asset = assertFound(
      await EquipmentAsset.findOne({ _id: req.params.assetId, businessId: req.businessId }),
      'Asset not found'
    );
    const activeCount = await Booking.countDocuments({
      businessId: req.businessId,
      'items.assetId': asset._id,
      status: { $in: ['confirmed', 'dispatched', 'active'] },
    });
    if (activeCount > 0) {
      throw new AppError('Cannot delete asset unit with active or confirmed bookings', 400, 'ASSET_HAS_ACTIVE_BOOKINGS');
    }
    await EquipmentAsset.deleteOne({ _id: asset._id, businessId: req.businessId });
    return { deleted: true };
  });

  app.get('/equipment/:id/availability', { preHandler: requirePermission('bookings.view') }, async (req) => {
    const { assetId, quantity = '1', startDate, endDate } = req.query;
    const startOfToday = startOfIstDay();

    const upcomingFilter = {
      businessId: req.businessId,
      status: { $in: ['confirmed', 'dispatched', 'active'] },
      'items.equipmentId': req.params.id,
      endDate: { $gte: startOfToday },
    };
    if (assetId) {
      upcomingFilter['items.assetId'] = assetId;
    }

    const upcomingBookings = await Booking.find(upcomingFilter)
      .sort({ startDate: 1 })
      .limit(8)
      .select('bookingNumber customerName startDate endDate status items')
      .lean();

    const bookedSlots = [];
    for (const b of upcomingBookings) {
      for (const it of b.items || []) {
        if (String(it.equipmentId) !== String(req.params.id)) continue;
        if (assetId && String(it.assetId || '') !== String(assetId)) continue;
        const remQty = Math.max(0, (it.quantity || 1) - (it.returnedQuantity || 0));
        if (remQty <= 0) continue;
        bookedSlots.push({
          bookingNumber: b.bookingNumber,
          customerName: b.customerName,
          startDate: b.startDate,
          endDate: b.endDate,
          status: b.status,
          quantity: remQty,
          assetCode: it.assetCode || '',
        });
      }
    }

    if (!startDate || !endDate) {
      const eq = await Equipment.findOne({ _id: req.params.id, businessId: req.businessId }).select('totalQuantity trackingType');
      return {
        available: true,
        totalQuantity: eq?.totalQuantity || 0,
        bookedSlots,
      };
    }

    try {
      const result = await checkAvailability({
        businessId: req.businessId,
        equipmentId: req.params.id,
        assetId: assetId || null,
        quantity: Number(quantity) || 1,
        startDate,
        endDate,
      });
      return {
        available: true,
        availableQuantity: result.remaining ?? (result.asset ? 1 : 0),
        totalQuantity: result.equipment?.totalQuantity || 0,
        bookedSlots,
      };
    } catch (err) {
      const eq = await Equipment.findOne({ _id: req.params.id, businessId: req.businessId }).select('totalQuantity trackingType');
      return {
        available: false,
        conflictMessage: err?.message || 'Unavailable for selected dates',
        totalQuantity: eq?.totalQuantity || 0,
        bookedSlots,
      };
    }
  });
}

