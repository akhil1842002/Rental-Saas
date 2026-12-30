import { z } from 'zod';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';
import { Booking } from '../models/Booking.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { Expense } from '../models/Expense.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { requirePermission, requireAnyPermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';
import { assertPlanFeature } from '../utils/planLimits.js';
import { buildPaginationMeta, parsePageParams } from '../utils/pagination.js';

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const createSchema = z.object({
  equipmentId: z.string(),
  assetId: z.string().optional().nullable(),
  quantity: z.number().int().min(1).default(1),
  customFields: z.record(z.string(), z.any()).optional().default({}),
  recordType: z.enum(['scheduled', 'breakdown']).default('scheduled'),
  title: z.string().min(2),
  description: z.string().optional().default(''),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  scheduledDate: z.string().optional(),
  expectedReturnDate: z.string().optional().nullable(),
  serviceProvider: z.string().optional().default(''),
  costPaise: z.number().int().min(0).default(0),
});

export async function maintenanceRoutes(app) {
  app.get('/maintenance', { preHandler: requirePermission('maintenance.view') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'maintenance', label: 'Maintenance tracking' });
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const search = String(req.query?.search || '').trim();
    const filter = { businessId: req.businessId };
    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { title: { $regex: safeSearch, $options: 'i' } },
        { serviceProvider: { $regex: safeSearch, $options: 'i' } },
        { description: { $regex: safeSearch, $options: 'i' } },
      ];
    }
    const baseQuery = MaintenanceRecord.find(filter)
      .sort({ createdAt: -1 })
      .populate('equipmentId', 'name')
      .populate('assetId', 'assetCode status')
      .populate('assetIds', 'assetCode status');
    const [records, total] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      MaintenanceRecord.countDocuments(filter),
    ]);
    return {
      records,
      pagination: buildPaginationMeta(page, limit, total, records.length),
    };
  });

  app.post('/maintenance', { preHandler: requirePermission('maintenance.manage') }, async (req, reply) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'maintenance', label: 'Maintenance tracking' });
    const body = createSchema.parse(req.body);
    const eq = await Equipment.findOne({ _id: body.equipmentId, businessId: req.businessId });
    if (!eq) {
      throw new AppError('Equipment not found', 404, 'EQUIPMENT_NOT_FOUND');
    }

    const qty = Math.max(1, Number(body.quantity || 1));
    let selectedAssetIds = [];
    if (body.assetId) {
      const asset = await EquipmentAsset.findOne({
        _id: body.assetId,
        equipmentId: eq._id,
        businessId: req.businessId,
      });
      if (!asset) {
        throw new AppError('Selected asset not found for this equipment', 404, 'ASSET_NOT_FOUND');
      }
      selectedAssetIds = [asset._id];
    } else if (eq.trackingType === 'quantity') {
      if (qty > (eq.totalQuantity || 0)) {
        throw new AppError(
          `Only ${eq.totalQuantity || 0} unit(s) of ${eq.name} available in stock for maintenance`,
          400,
          'INSUFFICIENT_STOCK'
        );
      }
    } else if (eq.trackingType === 'serialized') {
      const availAssets = await EquipmentAsset.find({
        equipmentId: eq._id,
        businessId: req.businessId,
        status: 'available',
      }).limit(qty);
      selectedAssetIds = availAssets.map((a) => a._id);
    }

    const record = await MaintenanceRecord.create({
      ...body,
      assetId: body.assetId || (selectedAssetIds.length === 1 ? selectedAssetIds[0] : undefined),
      assetIds: selectedAssetIds,
      scheduledDate: body.scheduledDate ? new Date(body.scheduledDate) : new Date(),
      expectedReturnDate: body.expectedReturnDate ? new Date(body.expectedReturnDate) : undefined,
      businessId: req.businessId,
      createdBy: req.user._id,
    });

    if (selectedAssetIds.length > 0) {
      await EquipmentAsset.updateMany(
        { _id: { $in: selectedAssetIds }, businessId: req.businessId },
        { $set: { status: 'maintenance' } }
      );
    } else if (eq.trackingType === 'quantity') {
      eq.totalQuantity = (eq.totalQuantity || 0) - qty;
      await eq.save();
    }

    const populated = await MaintenanceRecord.findById(record._id)
      .populate('equipmentId', 'name')
      .populate('assetId', 'assetCode status')
      .populate('assetIds', 'assetCode status');
    return reply.code(201).send({ record: populated });
  });

  app.patch('/maintenance/:id', { preHandler: requirePermission('maintenance.manage') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'maintenance', label: 'Maintenance tracking' });
    const schema = z.object({
      title: z.string().min(2).optional(),
      quantity: z.number().int().min(1).optional(),
      returnQuantity: z.number().int().min(1).optional(),
      customFields: z.record(z.string(), z.any()).optional(),
      scheduledDate: z.string().optional(),
      expectedReturnDate: z.string().optional().nullable(),
      status: z.enum(['reported', 'in_progress', 'waiting_parts', 'completed']).optional(),
      costPaise: z.number().int().min(0).optional(),
      description: z.string().optional(),
      serviceProvider: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const existing = assertFound(
      await MaintenanceRecord.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Maintenance record not found'
    );

    const { returnQuantity, ...restBody } = body;
    const update = { ...restBody };
    if (body.scheduledDate) update.scheduledDate = new Date(body.scheduledDate);
    if (body.expectedReturnDate !== undefined) {
      update.expectedReturnDate = body.expectedReturnDate ? new Date(body.expectedReturnDate) : null;
    }

    const eqDoc = existing.equipmentId
      ? await Equipment.findOne({ _id: existing.equipmentId, businessId: req.businessId })
      : null;

    if (
      existing.status !== 'completed' &&
      body.quantity !== undefined &&
      !existing.assetId &&
      (!existing.assetIds || existing.assetIds.length === 0) &&
      eqDoc?.trackingType === 'quantity'
    ) {
      const qtyDelta = body.quantity - Math.max(1, Number(existing.quantity || 1));
      if (qtyDelta > 0 && qtyDelta > (eqDoc.totalQuantity || 0)) {
        throw new AppError(
          `Only ${eqDoc.totalQuantity || 0} additional unit(s) of ${eqDoc.name} available in stock`,
          400,
          'INSUFFICIENT_STOCK'
        );
      }
      if (qtyDelta !== 0) {
        eqDoc.totalQuantity = Math.max(0, (eqDoc.totalQuantity || 0) - qtyDelta);
        await eqDoc.save();
      }
    }

    let returnedNow = 0;
    const totalQty = Math.max(1, Number(body.quantity ?? existing.quantity ?? 1));
    const alreadyReturned = Math.max(0, Number(existing.returnedQuantity || 0));
    const remaining = Math.max(0, totalQty - alreadyReturned);

    if (existing.status !== 'completed' && (body.status === 'completed' || returnQuantity !== undefined)) {
      returnedNow = returnQuantity !== undefined ? Math.min(returnQuantity, remaining) : remaining;
      const nextReturned = alreadyReturned + returnedNow;
      update.returnedQuantity = nextReturned;
      if (nextReturned >= totalQty) {
        update.status = 'completed';
        update.completedDate = new Date();
      } else {
        update.status = body.status === 'waiting_parts' ? 'waiting_parts' : 'in_progress';
      }
    } else if (body.status === 'completed') {
      update.completedDate = new Date();
    }

    const record = await MaintenanceRecord.findOneAndUpdate(
      { _id: req.params.id, businessId: req.businessId },
      { $set: update },
      { new: true }
    );

    if (returnedNow > 0 && record.equipmentId) {
      const trackedIds =
        Array.isArray(record.assetIds) && record.assetIds.length > 0
          ? record.assetIds
          : record.assetId
          ? [record.assetId]
          : [];
      if (trackedIds.length > 0) {
        const assetsToRestore = await EquipmentAsset.find({
          _id: { $in: trackedIds },
          businessId: req.businessId,
          status: 'maintenance',
        }).limit(returnedNow);
        if (assetsToRestore.length > 0) {
          await EquipmentAsset.updateMany(
            { _id: { $in: assetsToRestore.map((a) => a._id) }, businessId: req.businessId },
            { $set: { status: 'available', condition: 'good' } }
          );
        }
      } else if (eqDoc && eqDoc.trackingType === 'quantity') {
        eqDoc.totalQuantity = (eqDoc.totalQuantity || 0) + returnedNow;
        await eqDoc.save();
      } else if (eqDoc && eqDoc.trackingType === 'serialized') {
        const maintAssets = await EquipmentAsset.find({
          equipmentId: eqDoc._id,
          businessId: req.businessId,
          status: 'maintenance',
        }).limit(returnedNow);
        if (maintAssets.length > 0) {
          await EquipmentAsset.updateMany(
            { _id: { $in: maintAssets.map((a) => a._id) }, businessId: req.businessId },
            { $set: { status: 'available', condition: 'good' } }
          );
        }
      }
    }

    return { record };
  });

  app.delete('/maintenance/:id', { preHandler: requirePermission('maintenance.manage') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'maintenance', label: 'Maintenance tracking' });
    const record = assertFound(
      await MaintenanceRecord.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Maintenance record not found'
    );
    if (record.status !== 'completed') {
      const trackedIds =
        Array.isArray(record.assetIds) && record.assetIds.length > 0
          ? record.assetIds
          : record.assetId
          ? [record.assetId]
          : [];
      if (trackedIds.length > 0) {
        await EquipmentAsset.updateMany(
          { _id: { $in: trackedIds }, businessId: req.businessId, status: 'maintenance' },
          { $set: { status: 'available', condition: 'good' } }
        );
      } else if (record.equipmentId) {
        const eq = await Equipment.findOne({ _id: record.equipmentId, businessId: req.businessId });
        if (eq && eq.trackingType === 'quantity') {
          const rem = Math.max(0, Number(record.quantity || 1) - Number(record.returnedQuantity || 0));
          eq.totalQuantity = (eq.totalQuantity || 0) + rem;
          await eq.save();
        }
      }
    }
    await MaintenanceRecord.deleteOne({ _id: record._id, businessId: req.businessId });
    return { deleted: true };
  });

  app.get('/expenses', { preHandler: requireAnyPermission(['expenses.view', 'maintenance.view']) }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'expenses', label: 'Expense tracking' });
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const search = String(req.query?.search || '').trim();
    const filter = { businessId: req.businessId };
    if (req.query?.bookingId) filter.bookingId = req.query.bookingId;
    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { title: { $regex: safeSearch, $options: 'i' } },
        { category: { $regex: safeSearch, $options: 'i' } },
        { notes: { $regex: safeSearch, $options: 'i' } },
      ];
    }
    const baseQuery = Expense.find(filter)
      .populate('bookingId', 'bookingNumber customerName')
      .sort({ expenseDate: -1, createdAt: -1 });
    const [expenses, total] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      Expense.countDocuments(filter),
    ]);
    return {
      expenses,
      pagination: buildPaginationMeta(page, limit, total, expenses.length),
    };
  });

  app.post('/expenses', { preHandler: requireAnyPermission(['expenses.manage', 'maintenance.manage', 'bookings.create', 'bookings.edit']) }, async (req, reply) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'expenses', label: 'Expense tracking' });
    const schema = z.object({
      category: z.enum(['fuel', 'spares', 'transport', 'staff', 'food', 'shop', 'other']).default('fuel'),
      title: z.string().min(2),
      amountPaise: z.number().int().min(1),
      expenseDate: z.string().optional(),
      notes: z.string().optional().default(''),
      bookingId: z.string().optional().nullable(),
      staffId: z.string().optional().nullable(),
      staffName: z.string().optional().default(''),
    });
    const body = schema.parse(req.body || {});
    if (body.bookingId) {
      const bookingExists = await Booking.exists({ _id: body.bookingId, businessId: req.businessId });
      if (!bookingExists) throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    }
    if (body.staffId) {
      const staffExists = await BusinessMember.exists({ _id: body.staffId, businessId: req.businessId });
      if (!staffExists) throw new AppError('Staff member not found', 404, 'STAFF_NOT_FOUND');
    }
    const expense = await Expense.create({
      businessId: req.businessId,
      bookingId: body.bookingId || null,
      staffId: body.staffId || null,
      staffName: body.staffName?.trim() || '',
      category: body.category,
      title: body.title.trim(),
      amountPaise: body.amountPaise,
      expenseDate: body.expenseDate ? new Date(body.expenseDate) : new Date(),
      notes: body.notes.trim(),
      createdBy: req.user._id,
    });
    return reply.code(201).send({ expense });
  });

  app.patch('/expenses/:id', { preHandler: requireAnyPermission(['expenses.manage', 'maintenance.manage']) }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'expenses', label: 'Expense tracking' });
    const schema = z.object({
      category: z.enum(['fuel', 'spares', 'transport', 'staff', 'food', 'shop', 'other']).optional(),
      title: z.string().min(2).optional(),
      amountPaise: z.number().int().min(1).optional(),
      expenseDate: z.string().optional(),
      notes: z.string().optional(),
      staffId: z.string().optional().nullable(),
      staffName: z.string().optional(),
    });
    const body = schema.parse(req.body || {});
    if (body.staffId) {
      const staffExists = await BusinessMember.exists({ _id: body.staffId, businessId: req.businessId });
      if (!staffExists) throw new AppError('Staff member not found', 404, 'STAFF_NOT_FOUND');
    }
    const update = {};
    if (body.category !== undefined) update.category = body.category;
    if (body.title !== undefined) update.title = body.title.trim();
    if (body.amountPaise !== undefined) update.amountPaise = body.amountPaise;
    if (body.expenseDate !== undefined) update.expenseDate = new Date(body.expenseDate);
    if (body.notes !== undefined) update.notes = body.notes.trim();
    if (body.staffId !== undefined) update.staffId = body.staffId || null;
    if (body.staffName !== undefined) update.staffName = body.staffName.trim();

    const expense = assertFound(
      await Expense.findOneAndUpdate(
        { _id: req.params.id, businessId: req.businessId },
        { $set: update },
        { new: true }
      ).populate('bookingId', 'bookingNumber customerName'),
      'Expense not found'
    );
    return { expense };
  });

  app.delete('/expenses/:id', { preHandler: requireAnyPermission(['expenses.manage', 'maintenance.manage']) }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'expenses', label: 'Expense tracking' });
    const expense = assertFound(
      await Expense.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Expense not found'
    );
    await Expense.deleteOne({ _id: expense._id, businessId: req.businessId });
    return { deleted: true };
  });
}

