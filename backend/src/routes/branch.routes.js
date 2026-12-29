import { z } from 'zod';
import { Branch } from '../models/Branch.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { Equipment } from '../models/Equipment.js';
import { requireAnyPermission } from '../middleware/auth.js';
import { assertFound } from '../utils/errors.js';
import { assertPlanLimit } from '../utils/planLimits.js';
import { indianPhoneOptional } from '../utils/validators.js';

const branchSchema = z.object({
  name: z.string().min(2),
  code: z.string().optional().default(''),
  phone: indianPhoneOptional,
  address: z.string().optional().default(''),
  town: z.string().optional().default(''),
  district: z.string().optional().default(''),
  isMain: z.boolean().default(false),
  staffIds: z.array(z.string()).optional(),
});

export async function branchRoutes(app) {
  app.get('/branches', { preHandler: requireAnyPermission(['branches.view', 'settings.view']) }, async (req) => {
    const branches = await Branch.find({ businessId: req.businessId }).sort({ isMain: -1, createdAt: 1 });
    return { branches };
  });

  app.post('/branches', { preHandler: requireAnyPermission(['branches.manage', 'settings.manage']) }, async (req, reply) => {
    await assertPlanLimit({ businessId: req.businessId, resource: 'branches' });
    const { staffIds, ...branchData } = branchSchema.parse(req.body);
    const branch = await Branch.create({
      ...branchData,
      businessId: req.businessId,
    });
    if (Array.isArray(staffIds) && staffIds.length > 0) {
      await BusinessMember.updateMany(
        { _id: { $in: staffIds }, businessId: req.businessId, isOwner: false },
        { $addToSet: { branchIds: branch._id } }
      );
    }
    return reply.code(201).send({ branch });
  });

  app.patch('/branches/:id', { preHandler: requireAnyPermission(['branches.manage', 'settings.manage']) }, async (req) => {
    const { staffIds, ...branchData } = branchSchema.partial().parse(req.body);
    const branch = assertFound(
      await Branch.findOneAndUpdate(
        { _id: req.params.id, businessId: req.businessId },
        { $set: branchData },
        { new: true }
      ),
      'Branch not found'
    );
    if (Array.isArray(staffIds)) {
      await BusinessMember.updateMany(
        { businessId: req.businessId, isOwner: false, _id: { $nin: staffIds } },
        { $pull: { branchIds: branch._id } }
      );
      if (staffIds.length > 0) {
        await BusinessMember.updateMany(
          { _id: { $in: staffIds }, businessId: req.businessId, isOwner: false },
          { $addToSet: { branchIds: branch._id } }
        );
      }
    }
    return { branch };
  });

  app.delete('/branches/:id', { preHandler: requireAnyPermission(['branches.manage', 'settings.manage']) }, async (req) => {
    const branch = assertFound(
      await Branch.findOneAndDelete({ _id: req.params.id, businessId: req.businessId }),
      'Branch not found'
    );
    await BusinessMember.updateMany(
      { businessId: req.businessId },
      { $pull: { branchIds: branch._id } }
    );
    await Equipment.updateMany(
      { businessId: req.businessId, branchId: branch._id },
      { $unset: { branchId: 1 } }
    );
    return { deleted: true, branchId: branch._id };
  });
}

