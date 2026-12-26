import { z } from 'zod';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';
import { Expense } from '../models/Expense.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { requirePermission, requireAnyPermission } from '../middleware/auth.js';
import { assertFound } from '../utils/errors.js';
import { buildPaginationMeta, parsePageParams } from '../utils/pagination.js';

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
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const search = String(req.query?.search || '').trim();
    const filter = { businessId: req.businessId };
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { serviceProvider: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }
    const baseQuery = MaintenanceRecord.find(filter)
      .sort({ createdAt: -1 })
      .populate('equipmentId', 'name')
      .populate('assetId', 'assetCode status');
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
    const body = createSchema.parse(req.body);
    const record = await MaintenanceRecord.create({
      ...body,
      assetId: body.assetId || undefined,
      scheduledDate: body.scheduledDate ? new Date(body.scheduledDate) : new Date(),
      expectedReturnDate: body.expectedReturnDate ? new Date(body.expectedReturnDate) : undefined,
      businessId: req.businessId,
      createdBy: req.user._id,
    });

    if (body.assetId) {
      await EquipmentAsset.updateOne(
        { _id: body.assetId, businessId: req.businessId },
        { $set: { status: 'maintenance' } }
      );
    } else if (body.equipmentId) {
      const eq = await Equipment.findOne({ _id: body.equipmentId, businessId: req.businessId });
      const qty = Math.max(1, Number(body.quantity || 1));
      if (eq && eq.trackingType === 'quantity') {
        eq.totalQuantity = Math.max(0, (eq.totalQuantity || 0) - qty);
        await eq.save();
      } else if (eq && eq.trackingType === 'serialized') {
        const availAssets = await EquipmentAsset.find({
          equipmentId: eq._id,
          businessId: req.businessId,
          status: 'available',
        }).limit(qty);
        if (availAssets.length > 0) {
          const ids = availAssets.map((a) => a._id);
          await EquipmentAsset.updateMany(
            { _id: { $in: ids }, businessId: req.businessId },
            { $set: { status: 'maintenance' } }
          );
          if (ids.length === 1) {
            record.assetId = ids[0];
            await record.save();
          }
        }
      }
    }

    const populated = await MaintenanceRecord.findById(record._id)
      .populate('equipmentId', 'name')
      .populate('assetId', 'assetCode status');
    return reply.code(201).send({ record: populated });
  });

  app.patch('/maintenance/:id', { preHandler: requirePermission('maintenance.manage') }, async (req) => {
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
        update.status = 'in_progress';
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
      if (record.assetId) {
        await EquipmentAsset.updateOne(
          { _id: record.assetId, businessId: req.businessId, status: 'maintenance' },
          { $set: { status: 'available', condition: 'good' } }
        );
      } else {
        const eq = await Equipment.findOne({ _id: record.equipmentId, businessId: req.businessId });
        if (eq && eq.trackingType === 'quantity') {
          eq.totalQuantity = (eq.totalQuantity || 0) + returnedNow;
          await eq.save();
        } else if (eq && eq.trackingType === 'serialized') {
          const maintAssets = await EquipmentAsset.find({
            equipmentId: eq._id,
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
    }

    return { record };
  });

  app.delete('/maintenance/:id', { preHandler: requirePermission('maintenance.manage') }, async (req) => {
    const record = assertFound(
      await MaintenanceRecord.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Maintenance record not found'
    );
    if (record.status !== 'completed') {
      if (record.assetId) {
        await EquipmentAsset.updateOne(
          { _id: record.assetId, businessId: req.businessId, status: 'maintenance' },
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
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const search = String(req.query?.search || '').trim();
    const filter = { businessId: req.businessId };
    if (req.query?.bookingId) filter.bookingId = req.query.bookingId;
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { notes: { $regex: search, $options: 'i' } },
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
    const expense = assertFound(
      await Expense.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Expense not found'
    );
    await Expense.deleteOne({ _id: expense._id, businessId: req.businessId });
    return { deleted: true };
  });
}

