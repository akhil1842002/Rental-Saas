import { z } from 'zod';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';
import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { requirePermission } from '../middleware/auth.js';
import { assertFound } from '../utils/errors.js';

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
    const records = await MaintenanceRecord.find({ businessId: req.businessId })
      .sort({ createdAt: -1 })
      .populate('equipmentId', 'name')
      .populate('assetId', 'assetCode status');
    return { records };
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
      customFields: z.record(z.string(), z.any()).optional(),
      scheduledDate: z.string().optional(),
      expectedReturnDate: z.string().optional().nullable(),
      status: z.enum(['reported', 'in_progress', 'waiting_parts', 'completed']).optional(),
      costPaise: z.number().int().min(0).optional(),
      description: z.string().optional(),
      serviceProvider: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const update = { ...body };
    if (body.scheduledDate) update.scheduledDate = new Date(body.scheduledDate);
    if (body.expectedReturnDate !== undefined) {
      update.expectedReturnDate = body.expectedReturnDate ? new Date(body.expectedReturnDate) : null;
    }
    if (body.status === 'completed') {
      update.completedDate = new Date();
    }

    const existing = assertFound(
      await MaintenanceRecord.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Maintenance record not found'
    );
    const record = await MaintenanceRecord.findOneAndUpdate(
      { _id: req.params.id, businessId: req.businessId },
      { $set: update },
      { new: true }
    );
    if (body.status === 'completed' && existing.status !== 'completed' && !record.assetId && record.equipmentId) {
      const eq = await Equipment.findOne({ _id: record.equipmentId, businessId: req.businessId });
      if (eq && eq.trackingType === 'quantity') {
        const qty = Math.max(1, Number(record.quantity || 1));
        eq.totalQuantity = (eq.totalQuantity || 0) + qty;
        await eq.save();
      }
    }

    if (body.status === 'completed' && record.assetId) {
      await EquipmentAsset.updateOne(
        { _id: record.assetId, businessId: req.businessId, status: 'maintenance' },
        { $set: { status: 'available', condition: 'good' } }
      );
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
          eq.totalQuantity = (eq.totalQuantity || 0) + Math.max(1, Number(record.quantity || 1));
          await eq.save();
        }
      }
    }
    await MaintenanceRecord.deleteOne({ _id: record._id, businessId: req.businessId });
    return { deleted: true };
  });
}

