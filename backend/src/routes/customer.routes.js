import { z } from 'zod';
import { Customer } from '../models/Customer.js';
import { Booking } from '../models/Booking.js';
import { Invoice } from '../models/Invoice.js';
import { requirePermission, requireAnyPermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';
import { buildPaginationMeta, parsePageParams } from '../utils/pagination.js';
import { indianPhoneOptional } from '../utils/validators.js';

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const customerSchema = z.object({
  name: z.string().min(2),
  phone: indianPhoneOptional,
  isWhatsappNumber: z.boolean().optional().default(true),
  alternatePhone: indianPhoneOptional,
  email: z.string().email().optional().or(z.literal('')),
  customerType: z.enum(['individual', 'business', 'contractor', 'institution']).default('individual'),
  companyName: z.string().optional().default(''),
  gstin: z.string().optional().default(''),
  address: z.string().optional().default(''),
  town: z.string().optional().default(''),
  pinCode: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});

export async function customerRoutes(app) {
  app.get('/customers', { preHandler: requirePermission('customers.view') }, async (req) => {
    const { search, outstandingOnly } = req.query;
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const filter = { businessId: req.businessId };
    if (outstandingOnly === 'true') {
      filter.outstandingPaise = { $gt: 0 };
    }
    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { phone: { $regex: safeSearch, $options: 'i' } },
      ];
    }
    const baseQuery = Customer.find(filter).sort({ createdAt: -1 });
    const [customers, total] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      Customer.countDocuments(filter),
    ]);
    return {
      customers,
      pagination: buildPaginationMeta(page, limit, total, customers.length),
    };
  });

  app.post('/customers', { preHandler: requirePermission('customers.create') }, async (req, reply) => {
    const body = customerSchema.parse(req.body);
    const cleanPhone = String(body.phone || '').trim();
    if (cleanPhone) {
      const dupPhone = await Customer.findOne({ businessId: req.businessId, phone: cleanPhone });
      if (dupPhone) {
        throw new AppError('A customer with this phone number already exists', 409, 'CUSTOMER_PHONE_EXISTS');
      }
    }
    const cleanEmail = body.email ? body.email.trim().toLowerCase() : '';
    if (cleanEmail) {
      const dupEmail = await Customer.findOne({ businessId: req.businessId, email: cleanEmail });
      if (dupEmail) {
        throw new AppError('A customer with this email already exists', 409, 'CUSTOMER_EMAIL_EXISTS');
      }
    }

    const customer = await Customer.create({
      ...body,
      phone: cleanPhone,
      isWhatsappNumber: cleanPhone ? body.isWhatsappNumber !== false : false,
      email: cleanEmail,
      businessId: req.businessId,
    });
    return reply.code(201).send({ customer });
  });

  app.get('/customers/:id', { preHandler: requirePermission('customers.view') }, async (req) => {
    const customer = assertFound(
      await Customer.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Customer not found'
    );
    const page = Math.max(1, Number(req.query?.page || 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query?.limit || 20) || 20));
    const skip = (page - 1) * limit;
    const status = String(req.query?.status || 'all').toLowerCase();
    const search = String(req.query?.search || '').trim();

    const filter = { businessId: req.businessId, customerId: customer._id };
    if (status === 'active') {
      filter.status = { $in: ['confirmed', 'dispatched', 'active'] };
    } else if (status === 'completed') {
      filter.status = 'completed';
    } else if (status === 'cancelled') {
      filter.status = 'cancelled';
    } else if (status === 'unpaid') {
      filter.status = { $nin: ['cancelled', 'quotation'] };
      filter['pricing.balancePaise'] = { $gt: 0 };
    }
    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { bookingNumber: { $regex: safeSearch, $options: 'i' } },
        { 'items.equipmentName': { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const [bookings, total] = await Promise.all([
      Booking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Booking.countDocuments(filter),
    ]);

    return {
      customer,
      bookings,
      pagination: {
        page,
        limit,
        total,
        hasMore: skip + bookings.length < total,
      },
    };
  });

  app.patch('/customers/:id', { preHandler: requirePermission('customers.edit') }, async (req) => {
    const body = customerSchema.partial().parse(req.body);
    if (body.phone !== undefined) {
      const cleanPhone = String(body.phone || '').trim();
      if (cleanPhone) {
        const dupPhone = await Customer.findOne({
          businessId: req.businessId,
          phone: cleanPhone,
          _id: { $ne: req.params.id },
        });
        if (dupPhone) {
          throw new AppError('A customer with this phone number already exists', 409, 'CUSTOMER_PHONE_EXISTS');
        }
      } else {
        body.isWhatsappNumber = false;
      }
      body.phone = cleanPhone;
    }
    if (body.email !== undefined) {
      const cleanEmail = body.email ? body.email.trim().toLowerCase() : '';
      if (cleanEmail) {
        const dupEmail = await Customer.findOne({
          businessId: req.businessId,
          email: cleanEmail,
          _id: { $ne: req.params.id },
        });
        if (dupEmail) {
          throw new AppError('A customer with this email already exists', 409, 'CUSTOMER_EMAIL_EXISTS');
        }
      }
      body.email = cleanEmail;
    }
    const customer = assertFound(
      await Customer.findOneAndUpdate(
        { _id: req.params.id, businessId: req.businessId },
        { $set: body },
        { new: true }
      ),
      'Customer not found'
    );
    // Sync updated name/phone to existing bookings & invoices for this customer
    const syncFields = {};
    if (body.name !== undefined) syncFields.customerName = customer.name;
    if (body.phone !== undefined) syncFields.customerPhone = customer.phone;
    if (Object.keys(syncFields).length > 0) {
      await Promise.all([
        Booking.updateMany(
          { businessId: req.businessId, customerId: customer._id },
          { $set: syncFields }
        ),
        Invoice.updateMany(
          { businessId: req.businessId, customerId: customer._id },
          { $set: syncFields }
        ),
      ]);
    }
    return { customer };
  });

  app.delete('/customers/:id', { preHandler: requireAnyPermission(['customers.delete', 'customers.edit']) }, async (req) => {
    const customer = assertFound(
      await Customer.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Customer not found'
    );
    const activeCount = await Booking.countDocuments({
      businessId: req.businessId,
      customerId: customer._id,
      status: { $in: ['confirmed', 'dispatched', 'active'] },
    });
    if (activeCount > 0) {
      throw new AppError('Cannot delete customer with active or confirmed bookings', 400, 'CUSTOMER_HAS_ACTIVE_BOOKINGS');
    }
    if ((customer.outstandingPaise || 0) > 0) {
      throw new AppError(
        'Cannot delete customer with an unpaid balance. Collect or adjust the balance first.',
        400,
        'CUSTOMER_HAS_OUTSTANDING_BALANCE'
      );
    }
    await Customer.deleteOne({ _id: customer._id, businessId: req.businessId });
    return { deleted: true };
  });
}

