import { z } from 'zod';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { Expense } from '../models/Expense.js';
import { requireAnyPermission, requirePermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';
import { checkAvailability } from '../utils/availability.js';
import { assertActiveSubscription } from '../utils/planLimits.js';
import { recordAudit } from '../utils/audit.js';
import { buildPaginationMeta, parsePageParams } from '../utils/pagination.js';
import { indianPhoneOptional } from '../utils/validators.js';

const bookingItemInput = z.object({
  equipmentId: z.string(),
  assetId: z.string().optional().nullable(),
  quantity: z.number().int().min(1).default(1),
  rentalUnit: z.enum(['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom']).default('day'),
  duration: z.number().positive().default(1),
  unitRatePaise: z.number().int().min(0),
});

const createBookingSchema = z.object({
  isQuotation: z.boolean().default(false),
  customerId: z.string().optional(),
  newCustomer: z
    .object({
      name: z.string().min(2),
      phone: indianPhoneOptional,
      isWhatsappNumber: z.boolean().optional().default(true),
      town: z.string().optional().default(''),
    })
    .optional(),
  items: z.array(bookingItemInput).min(1),
  startDate: z.string(),
  endDate: z.string(),
  deliveryMode: z.enum(['pickup', 'delivery']).default('pickup'),
  siteLocation: z.string().optional().default(''),
  operatorRequired: z.boolean().default(false),
  assignedOperator: z.string().optional().default(''),
  deliveryChargePaise: z.number().int().min(0).default(0),
  operatorChargePaise: z.number().int().min(0).default(0),
  discountPaise: z.number().int().min(0).default(0),
  taxPaise: z.number().int().min(0).default(0),
  securityDepositPaise: z.number().int().min(0).default(0),
  advancePaidPaise: z.number().int().min(0).default(0),
  advanceMethod: z.enum(['cash', 'upi', 'bank_transfer', 'card', 'other']).default('upi'),
  notes: z.string().optional().default(''),
  customAttributes: z.record(z.string(), z.any()).optional().default({}),
});

async function generateBookingNumber(businessId, prefix = 'BK') {
  const count = await Booking.countDocuments({ businessId });
  return `${prefix}-${String(count + 1001)}`;
}

async function generateInvoiceNumber(businessId, prefix = 'INV') {
  const count = await Invoice.countDocuments({ businessId });
  return `${prefix}-${String(count + 1001)}`;
}

export async function bookingRoutes(app) {
  app.get('/bookings', { preHandler: requirePermission('bookings.view') }, async (req) => {
    const { status, search, dateRange, fromDate, toDate } = req.query;
    const filter = { businessId: req.businessId };
    if (status && status !== 'all') {
      if (status === 'unpaid') {
        filter['pricing.balancePaise'] = { $gt: 0 };
        filter.status = { $nin: ['cancelled', 'quotation'] };
      } else if (status === 'upcoming') {
        const endOfToday = new Date();
        endOfToday.setHours(23, 59, 59, 999);
        filter.status = 'confirmed';
        filter.startDate = { $gt: endOfToday };
      } else {
        filter.status = status;
      }
    }
    if (fromDate || toDate) {
      const from = fromDate ? new Date(`${fromDate}T00:00:00.000`) : new Date(0);
      const to = toDate ? new Date(`${toDate}T23:59:59.999`) : new Date('2100-01-01T23:59:59.999');
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { createdAt: { $gte: from, $lte: to } },
          { startDate: { $gte: from, $lte: to } },
        ],
      });
    } else if (dateRange && dateRange !== 'all') {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      let from = startOfToday;
      let to = endOfToday;

      if (dateRange === 'yesterday') {
        from = new Date(startOfToday.getTime() - 86400000);
        to = new Date(startOfToday.getTime() - 1);
      } else if (dateRange === 'week') {
        from = new Date(startOfToday.getTime() - 6 * 86400000);
      } else if (dateRange === 'month') {
        from = new Date(now.getFullYear(), now.getMonth(), 1);
      }

      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { createdAt: { $gte: from, $lte: to } },
          { startDate: { $gte: from, $lte: to } },
        ],
      });
    }
    if (search) {
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { bookingNumber: { $regex: search, $options: 'i' } },
          { customerName: { $regex: search, $options: 'i' } },
          { customerPhone: { $regex: search, $options: 'i' } },
        ],
      });
    }
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const baseQuery = Booking.find(filter)
      .sort({ createdAt: -1 })
      .populate('items.equipmentId', 'categorySlug trackingType')
      .populate('customerId', 'name phone email isWhatsappNumber');
    const [bookings, total] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      Booking.countDocuments(filter),
    ]);

    const bookingIds = bookings.map((b) => b._id);
    const expAgg = bookingIds.length
      ? await Expense.aggregate([
        { $match: { businessId: bookings[0].businessId, bookingId: { $in: bookingIds } } },
        { $group: { _id: '$bookingId', totalPaise: { $sum: '$amountPaise' } } },
      ])
      : [];
    const expMap = new Map(expAgg.map((e) => [String(e._id), e.totalPaise || 0]));

    const enrichedBookings = bookings.map((b) => {
      const obj = b.toObject();
      const collectedPaise = obj.pricing?.paidAmountPaise || 0;
      const bookingExpensePaise = expMap.get(String(obj._id)) || 0;
      obj.bookingExpensePaise = bookingExpensePaise;
      obj.netProfitPaise = collectedPaise - bookingExpensePaise;
      return obj;
    });

    return {
      bookings: enrichedBookings,
      pagination: buildPaginationMeta(page, limit, total, enrichedBookings.length),
    };
  });

  app.get('/bookings/calendar', { preHandler: requirePermission('bookings.view') }, async (req) => {
    const bookings = await Booking.find({
      businessId: req.businessId,
      status: { $in: ['confirmed', 'dispatched', 'active', 'returned', 'completed', 'cancelled', 'quotation'] },
    })
      .sort({ startDate: 1 })
      .select('bookingNumber customerName items startDate endDate status');
    return { events: bookings };
  });

  app.post('/bookings', { preHandler: requirePermission('bookings.create') }, async (req, reply) => {
    await assertActiveSubscription(req.businessId);
    const body = createBookingSchema.parse(req.body);

    let customer;
    if (body.customerId) {
      customer = assertFound(
        await Customer.findOne({ _id: body.customerId, businessId: req.businessId }),
        'Customer not found'
      );
    } else if (body.newCustomer) {
      const cleanPhone = String(body.newCustomer.phone || '').trim();
      if (cleanPhone) {
        customer = await Customer.findOne({
          businessId: req.businessId,
          phone: cleanPhone,
        });
      }
      if (!customer) {
        try {
          customer = await Customer.create({
            businessId: req.businessId,
            name: body.newCustomer.name.trim(),
            phone: cleanPhone,
            isWhatsappNumber: cleanPhone ? body.newCustomer.isWhatsappNumber !== false : false,
            town: body.newCustomer.town || '',
          });
        } catch (err) {
          if (err?.code === 11000 && !cleanPhone) {
            await Customer.syncIndexes().catch(() => {});
            customer = await Customer.create({
              businessId: req.businessId,
              name: body.newCustomer.name.trim(),
              phone: '',
              isWhatsappNumber: false,
              town: body.newCustomer.town || '',
            });
          } else {
            throw err;
          }
        }
      }
    } else {
      throw new AppError('Please select or create a customer', 400, 'CUSTOMER_REQUIRED');
    }

    const builtItems = [];
    let rentalSubtotalPaise = 0;

    for (const item of body.items) {
      const check = await checkAvailability({
        businessId: req.businessId,
        equipmentId: item.equipmentId,
        assetId: item.assetId || null,
        quantity: item.quantity,
        startDate: body.startDate,
        endDate: body.endDate,
      });

      const lineTotalPaise = Math.round(item.unitRatePaise * item.duration * item.quantity);
      rentalSubtotalPaise += lineTotalPaise;

      builtItems.push({
        equipmentId: check.equipment._id,
        equipmentName: check.equipment.name,
        assetId: check.asset ? check.asset._id : undefined,
        assetCode: check.asset ? check.asset.assetCode : '',
        quantity: item.quantity,
        rentalUnit: item.rentalUnit,
        duration: item.duration,
        unitRatePaise: item.unitRatePaise,
        lineTotalPaise,
      });
    }

    const totalAmountPaise = Math.max(
      0,
      rentalSubtotalPaise +
      body.deliveryChargePaise +
      body.operatorChargePaise +
      body.taxPaise -
      body.discountPaise
    );
    const paidAmountPaise = body.advancePaidPaise;
    const balancePaise = Math.max(0, totalAmountPaise - paidAmountPaise);

    const prefix = body.isQuotation ? 'QT' : req.business.settings?.bookingPrefix || 'BK';
    const bookingNumber = await generateBookingNumber(req.businessId, prefix);

    const booking = await Booking.create({
      businessId: req.businessId,
      bookingNumber,
      isQuotation: body.isQuotation,
      customerId: customer._id,
      customerName: customer.name,
      customerPhone: customer.phone,
      items: builtItems,
      startDate: new Date(body.startDate),
      endDate: new Date(body.endDate),
      deliveryMode: body.deliveryMode,
      siteLocation: body.siteLocation,
      operatorRequired: body.operatorRequired,
      assignedOperator: body.assignedOperator,
      pricing: {
        rentalSubtotalPaise,
        deliveryChargePaise: body.deliveryChargePaise,
        operatorChargePaise: body.operatorChargePaise,
        discountPaise: body.discountPaise,
        taxPaise: body.taxPaise,
        extraChargesPaise: 0,
        totalAmountPaise,
        securityDepositPaise: body.securityDepositPaise,
        advancePaidPaise: body.advancePaidPaise,
        paidAmountPaise,
        balancePaise,
      },
      status: body.isQuotation ? 'quotation' : 'confirmed',
      notes: body.notes,
      customAttributes: body.customAttributes || {},
      createdBy: req.user._id,
    });

    if (!body.isQuotation) {
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);
      const startsTodayOrEarlier = new Date(body.startDate) <= endOfToday;

      if (startsTodayOrEarlier) {
        for (const item of builtItems) {
          if (item.assetId) {
            await EquipmentAsset.updateOne(
              { _id: item.assetId, businessId: req.businessId, status: 'available' },
              { $set: { status: 'reserved' } }
            );
          }
        }
      }

      customer.totalBookings += 1;
      customer.outstandingPaise += balancePaise;
      await customer.save();

      const invoiceNumber = await generateInvoiceNumber(
        req.businessId,
        req.business.settings?.invoicePrefix || 'INV'
      );
      const invoice = await Invoice.create({
        businessId: req.businessId,
        invoiceNumber,
        bookingId: booking._id,
        customerId: customer._id,
        customerName: customer.name,
        customerPhone: customer.phone,
        subtotalPaise: rentalSubtotalPaise,
        extraChargesPaise: body.deliveryChargePaise + body.operatorChargePaise,
        discountPaise: body.discountPaise,
        taxPaise: body.taxPaise,
        totalPaise: totalAmountPaise,
        paidPaise: paidAmountPaise,
        balancePaise,
        status: balancePaise === 0 ? 'paid' : paidAmountPaise > 0 ? 'partial' : 'unpaid',
      });

      if (body.advancePaidPaise > 0) {
        await Payment.create({
          businessId: req.businessId,
          bookingId: booking._id,
          invoiceId: invoice._id,
          customerId: customer._id,
          amountPaise: body.advancePaidPaise,
          paymentType: 'advance',
          method: body.advanceMethod,
          receivedBy: req.user._id,
        });
      }

      if (body.securityDepositPaise > 0) {
        await Payment.create({
          businessId: req.businessId,
          bookingId: booking._id,
          invoiceId: invoice._id,
          customerId: customer._id,
          amountPaise: body.securityDepositPaise,
          paymentType: 'deposit',
          method: body.advanceMethod,
          notes: 'Security deposit collected',
          receivedBy: req.user._id,
        });
      }
    }

    await recordAudit({
      scope: 'tenant',
      businessId: req.businessId,
      actor: req.user,
      action: body.isQuotation ? 'quotation.create' : 'booking.create',
      targetType: 'Booking',
      targetId: booking._id,
      details: { bookingNumber: booking.bookingNumber, totalAmountPaise },
    });

    return reply.code(201).send({ booking });
  });

  app.get('/bookings/:id', { preHandler: requirePermission('bookings.view') }, async (req) => {
    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId })
        .populate({
          path: 'items.equipmentId',
          select: 'categorySlug trackingType branchId',
          populate: { path: 'branchId', select: 'name town' },
        })
        .populate('customerId', 'name phone email isWhatsappNumber'),
      'Booking not found'
    );
    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });
    const payments = await Payment.find({ businessId: req.businessId, bookingId: booking._id }).sort({
      paidAt: -1,
    });
    const expenses = await Expense.find({ businessId: req.businessId, bookingId: booking._id }).sort({
      expenseDate: -1,
      createdAt: -1,
    });
    return { booking, invoice, payments, expenses };
  });

  app.patch('/bookings/:id', { preHandler: requireAnyPermission(['bookings.edit', 'bookings.create']) }, async (req) => {
    const editItemSchema = z.object({
      equipmentId: z.string(),
      assetId: z.string().optional().nullable(),
      quantity: z.number().int().min(1),
      rentalUnit: z.enum(['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom']),
      duration: z.number().positive(),
      unitRatePaise: z.number().int().min(0),
    });
    const schema = z.object({
      siteLocation: z.string().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      deliveryMode: z.enum(['pickup', 'delivery']).optional(),
      notes: z.string().optional(),
      securityDepositPaise: z.number().int().min(0).optional(),
      deliveryChargePaise: z.number().int().min(0).optional(),
      discountPaise: z.number().int().min(0).optional(),
      taxPaise: z.number().int().min(0).optional(),
      items: z.array(editItemSchema).min(1).optional(),
      customAttributes: z.record(z.string(), z.any()).optional(),
    });
    const body = schema.parse(req.body);
    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (!['quotation', 'confirmed'].includes(booking.status)) {
      throw new AppError('Only quotation or confirmed bookings can be edited', 400, 'INVALID_STATUS');
    }

    const nextStart = body.startDate ? new Date(body.startDate) : booking.startDate;
    const nextEnd = body.endDate ? new Date(body.endDate) : booking.endDate;
    if (Number.isNaN(nextStart.getTime()) || Number.isNaN(nextEnd.getTime()) || nextEnd <= nextStart) {
      throw new AppError('End date must be after start date', 400, 'INVALID_DATES');
    }

    const oldBalance = booking.pricing?.balancePaise || 0;

    if (body.items) {
      const builtItems = [];
      let rentalSubtotalPaise = 0;
      for (const item of body.items) {
        const check = await checkAvailability({
          businessId: req.businessId,
          equipmentId: item.equipmentId,
          assetId: item.assetId || null,
          quantity: item.quantity,
          startDate: nextStart,
          endDate: nextEnd,
          excludeBookingId: booking._id,
        });
        const lineTotalPaise = Math.round(item.unitRatePaise * item.duration * item.quantity);
        rentalSubtotalPaise += lineTotalPaise;
        builtItems.push({
          equipmentId: check.equipment._id,
          equipmentName: check.equipment.name,
          assetId: check.asset ? check.asset._id : undefined,
          assetCode: check.asset ? check.asset.assetCode : '',
          quantity: item.quantity,
          rentalUnit: item.rentalUnit,
          duration: item.duration,
          unitRatePaise: item.unitRatePaise,
          lineTotalPaise,
        });
      }
      booking.items = builtItems;
      booking.pricing.rentalSubtotalPaise = rentalSubtotalPaise;
    } else if (body.startDate || body.endDate) {
      for (const item of booking.items) {
        await checkAvailability({
          businessId: req.businessId,
          equipmentId: item.equipmentId,
          assetId: item.assetId || null,
          quantity: item.quantity,
          startDate: nextStart,
          endDate: nextEnd,
          excludeBookingId: booking._id,
        });
      }
    }

    if (body.siteLocation !== undefined) booking.siteLocation = body.siteLocation.trim();
    if (body.deliveryMode !== undefined) booking.deliveryMode = body.deliveryMode;
    if (body.notes !== undefined) booking.notes = body.notes;
    booking.startDate = nextStart;
    booking.endDate = nextEnd;
    if (body.securityDepositPaise !== undefined && booking.pricing) {
      booking.pricing.securityDepositPaise = body.securityDepositPaise;
    }
    if (body.deliveryChargePaise !== undefined && booking.pricing) {
      booking.pricing.deliveryChargePaise = body.deliveryChargePaise;
    }
    if (body.discountPaise !== undefined && booking.pricing) {
      booking.pricing.discountPaise = body.discountPaise;
    }
    if (body.taxPaise !== undefined && booking.pricing) {
      booking.pricing.taxPaise = body.taxPaise;
    }
    if (body.customAttributes !== undefined) {
      booking.customAttributes = { ...(booking.customAttributes || {}), ...body.customAttributes };
    }

    const p = booking.pricing;
    const newTotal = Math.max(
      0,
      (p.rentalSubtotalPaise || 0) +
        (p.deliveryChargePaise || 0) +
        (p.operatorChargePaise || 0) +
        (p.extraChargesPaise || 0) +
        (p.taxPaise || 0) -
        (p.discountPaise || 0)
    );
    p.totalAmountPaise = newTotal;
    p.balancePaise = Math.max(0, newTotal - (p.paidAmountPaise || 0));

    await booking.save();

    if (booking.status === 'confirmed') {
      const balanceDelta = p.balancePaise - oldBalance;
      if (balanceDelta !== 0) {
        await Customer.updateOne(
          { _id: booking.customerId, businessId: req.businessId },
          { $inc: { outstandingPaise: balanceDelta } }
        );
      }
      const invoice = await Invoice.findOne({ bookingId: booking._id, businessId: req.businessId });
      if (invoice) {
        invoice.subtotalPaise = p.rentalSubtotalPaise || 0;
        invoice.extraChargesPaise = (p.deliveryChargePaise || 0) + (p.operatorChargePaise || 0) + (p.extraChargesPaise || 0);
        invoice.discountPaise = p.discountPaise || 0;
        invoice.taxPaise = p.taxPaise || 0;
        invoice.totalPaise = newTotal;
        invoice.balancePaise = p.balancePaise;
        invoice.status = p.balancePaise === 0 ? 'paid' : (p.paidAmountPaise || 0) > 0 ? 'partial' : 'unpaid';
        await invoice.save();
      }
    }

    return { booking };
  });

  app.post('/bookings/:id/confirm', { preHandler: requirePermission('bookings.confirm') }, async (req) => {
    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (booking.status !== 'quotation') {
      throw new AppError('Only quotations can be confirmed', 400, 'INVALID_STATUS');
    }

    for (const item of booking.items) {
      await checkAvailability({
        businessId: req.businessId,
        equipmentId: item.equipmentId,
        assetId: item.assetId || null,
        quantity: item.quantity,
        startDate: booking.startDate,
        endDate: booking.endDate,
        excludeBookingId: booking._id,
      });
    }

    booking.isQuotation = false;
    booking.status = 'confirmed';
    await booking.save();

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    if (new Date(booking.startDate) <= endOfToday) {
      for (const item of booking.items) {
        if (item.assetId) {
          await EquipmentAsset.updateOne(
            { _id: item.assetId, businessId: req.businessId, status: 'available' },
            { $set: { status: 'reserved' } }
          );
        }
      }
    }

    await Customer.updateOne(
      { _id: booking.customerId, businessId: req.businessId },
      { $inc: { totalBookings: 1, outstandingPaise: booking.pricing.balancePaise } }
    );

    const invoiceNumber = await generateInvoiceNumber(
      req.businessId,
      req.business.settings?.invoicePrefix || 'INV'
    );
    await Invoice.create({
      businessId: req.businessId,
      invoiceNumber,
      bookingId: booking._id,
      customerId: booking.customerId,
      customerName: booking.customerName,
      customerPhone: booking.customerPhone,
      subtotalPaise: booking.pricing.rentalSubtotalPaise,
      extraChargesPaise: booking.pricing.deliveryChargePaise + booking.pricing.operatorChargePaise,
      discountPaise: booking.pricing.discountPaise,
      taxPaise: booking.pricing.taxPaise,
      totalPaise: booking.pricing.totalAmountPaise,
      paidPaise: booking.pricing.paidAmountPaise,
      balancePaise: booking.pricing.balancePaise,
      status: booking.pricing.balancePaise === 0 ? 'paid' : 'unpaid',
    });

    return { booking };
  });

  app.post('/bookings/:id/dispatch', { preHandler: requirePermission('dispatch.manage') }, async (req) => {
    const schema = z.object({
      dispatchedAt: z.string().optional(),
      startMeterReading: z.number().optional(),
      fuelLevel: z.string().optional().default(''),
      checklistPassed: z.boolean().default(true),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body || {});

    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (!['confirmed', 'dispatched'].includes(booking.status)) {
      throw new AppError('Booking must be confirmed before dispatch', 400, 'INVALID_STATUS');
    }

    const dispatchDate = body.dispatchedAt && !Number.isNaN(new Date(body.dispatchedAt).getTime())
      ? new Date(body.dispatchedAt)
      : new Date();

    booking.status = 'active';
    booking.dispatchInfo = {
      dispatchedAt: dispatchDate,
      startMeterReading: body.startMeterReading,
      fuelLevel: body.fuelLevel,
      checklistPassed: body.checklistPassed,
      notes: body.notes,
    };
    await booking.save();

    for (const item of booking.items) {
      if (item.assetId) {
        await EquipmentAsset.updateOne(
          { _id: item.assetId, businessId: req.businessId },
          {
            $set: {
              status: 'rented',
              ...(body.startMeterReading !== undefined ? { meterReading: body.startMeterReading } : {}),
            },
          }
        );
      }
    }

    return { booking };
  });

  app.post('/bookings/:id/toggle-timer', { preHandler: requireAnyPermission(['dispatch.manage', 'bookings.edit']) }, async (req) => {
    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (!['dispatched', 'active'].includes(booking.status) || !booking.dispatchInfo?.dispatchedAt) {
      throw new AppError('Timer can only be paused or resumed on active dispatched bookings', 400, 'INVALID_STATUS');
    }

    const now = new Date();
    if (!booking.dispatchInfo.isTimerPaused) {
      booking.dispatchInfo.isTimerPaused = true;
      booking.dispatchInfo.pausedAt = now;
    } else {
      const pausedMs = booking.dispatchInfo.pausedAt
        ? Math.max(0, now.getTime() - new Date(booking.dispatchInfo.pausedAt).getTime())
        : 0;
      booking.dispatchInfo.totalPausedMs = (booking.dispatchInfo.totalPausedMs || 0) + pausedMs;
      booking.dispatchInfo.isTimerPaused = false;
      booking.dispatchInfo.pausedAt = undefined;
    }
    await booking.save();

    await recordAudit({
      scope: 'tenant',
      businessId: req.businessId,
      actor: req.user,
      action: booking.dispatchInfo.isTimerPaused ? 'booking.timer_pause' : 'booking.timer_resume',
      targetType: 'Booking',
      targetId: booking._id,
      details: { totalPausedMs: booking.dispatchInfo.totalPausedMs || 0 },
    });

    return { booking };
  });

  app.post('/bookings/:id/return', { preHandler: requirePermission('returns.manage') }, async (req) => {
    const schema = z.object({
      returnedAt: z.string().optional(),
      finalHours: z.number().positive().optional(),
      endMeterReading: z.number().optional(),
      condition: z.enum(['excellent', 'good', 'fair', 'needs_repair']).default('good'),
      damageDescription: z.string().optional().default(''),
      damageChargePaise: z.number().int().min(0).default(0),
      lateFeePaise: z.number().int().min(0).default(0),
      depositDeductedPaise: z.number().int().min(0).default(0),
      checklistPassed: z.boolean().default(true),
      notes: z.string().optional().default(''),
      itemReturns: z
        .array(
          z.object({
            equipmentId: z.string(),
            quantityReturned: z.number().int().min(0),
          })
        )
        .optional(),
    });
    const body = schema.parse(req.body || {});

    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (!['dispatched', 'active', 'confirmed'].includes(booking.status)) {
      throw new AppError('Only active or dispatched bookings can be returned', 400, 'INVALID_STATUS');
    }

    const batchItems = [];
    if (Array.isArray(body.itemReturns) && body.itemReturns.length > 0) {
      const requestedByEq = new Map();
      for (const r of body.itemReturns) {
        if (r.quantityReturned > 0) {
          requestedByEq.set(r.equipmentId, (requestedByEq.get(r.equipmentId) || 0) + r.quantityReturned);
        }
      }

      for (const item of booking.items) {
        const eqKey = String(item.equipmentId);
        const want = requestedByEq.get(eqKey) || 0;
        if (want <= 0) continue;
        const remaining = Math.max(0, (item.quantity || 1) - (item.returnedQuantity || 0));
        if (want > remaining) {
          throw new AppError(
            `Cannot return ${want} of ${item.equipmentName}; only ${remaining} remaining`,
            400,
            'INVALID_RETURN_QUANTITY'
          );
        }
        item.returnedQuantity = (item.returnedQuantity || 0) + want;
        requestedByEq.set(eqKey, 0);
        batchItems.push({
          equipmentId: item.equipmentId,
          equipmentName: item.equipmentName,
          quantityReturned: want,
        });
      }

      if (batchItems.length === 0) {
        throw new AppError('Please enter at least 1 unit to return', 400, 'INVALID_RETURN_QUANTITY');
      }
    } else {
      for (const item of booking.items) {
        const remaining = Math.max(0, (item.quantity || 1) - (item.returnedQuantity || 0));
        if (remaining > 0) {
          item.returnedQuantity = item.quantity || 1;
          batchItems.push({
            equipmentId: item.equipmentId,
            equipmentName: item.equipmentName,
            quantityReturned: remaining,
          });
        }
      }
    }

    const allReturned = booking.items.every(
      (item) => (item.returnedQuantity || 0) >= (item.quantity || 1)
    );

    const returnDate = body.returnedAt && !Number.isNaN(new Date(body.returnedAt).getTime())
      ? new Date(body.returnedAt)
      : new Date();

    if (allReturned && booking.dispatchInfo?.isTimerPaused && booking.dispatchInfo?.pausedAt) {
      const extraPause = Math.max(0, returnDate.getTime() - new Date(booking.dispatchInfo.pausedAt).getTime());
      booking.dispatchInfo.totalPausedMs = (booking.dispatchInfo.totalPausedMs || 0) + extraPause;
      booking.dispatchInfo.isTimerPaused = false;
      booking.dispatchInfo.pausedAt = undefined;
    }

    const prevRentalSubtotal = booking.pricing.rentalSubtotalPaise || 0;
    if (allReturned && body.finalHours !== undefined) {
      let updatedRentalSubtotal = 0;
      for (const item of booking.items) {
        if (item.rentalUnit === 'hour') {
          item.duration = body.finalHours;
          item.lineTotalPaise = Math.round((item.unitRatePaise || 0) * body.finalHours * (item.quantity || 1));
        }
        updatedRentalSubtotal += item.lineTotalPaise || 0;
      }
      booking.pricing.rentalSubtotalPaise = updatedRentalSubtotal;
      booking.pricing.totalAmountPaise = Math.max(
        0,
        (booking.pricing.totalAmountPaise || 0) + (updatedRentalSubtotal - prevRentalSubtotal)
      );
    }

    const extraChargesPaise = body.damageChargePaise + body.lateFeePaise;
    const prevBalance = booking.pricing.balancePaise || 0;
    const heldDepositPaise = booking.pricing.securityDepositPaise || 0;
    const depositDeductedPaise = allReturned
      ? Math.min(body.depositDeductedPaise, heldDepositPaise)
      : 0;

    booking.pricing.extraChargesPaise += extraChargesPaise;
    booking.pricing.totalAmountPaise += extraChargesPaise;
    const newBalance = Math.max(
      0,
      booking.pricing.totalAmountPaise - booking.pricing.paidAmountPaise - depositDeductedPaise
    );
    booking.pricing.balancePaise = newBalance;

    const depositRefundedPaise = allReturned
      ? Math.max(0, heldDepositPaise - depositDeductedPaise)
      : 0;

    booking.partialReturns = booking.partialReturns || [];
    if (batchItems.length > 0) {
      booking.partialReturns.push({
        returnedAt: returnDate,
        items: batchItems,
        condition: body.condition,
        damageDescription: body.damageDescription,
        damageChargePaise: body.damageChargePaise,
        lateFeePaise: body.lateFeePaise,
        notes: body.notes,
      });
    }

    if (allReturned) {
      booking.status = 'completed';
      booking.returnInfo = {
        returnedAt: returnDate,
        endMeterReading: body.endMeterReading,
        condition: body.condition,
        damageDescription: body.damageDescription,
        damageChargePaise: body.damageChargePaise,
        lateFeePaise: body.lateFeePaise,
        depositRefundedPaise,
        depositDeductedPaise,
        checklistPassed: body.checklistPassed,
        notes: body.notes,
      };
    } else {
      booking.status = 'active';
    }
    await booking.save();

    if (allReturned && depositRefundedPaise > 0) {
      await Payment.create({
        businessId: req.businessId,
        bookingId: booking._id,
        customerId: booking.customerId,
        amountPaise: depositRefundedPaise,
        paymentType: 'deposit_refund',
        method: 'cash',
        notes: 'Security deposit refunded on return',
        receivedBy: req.user._id,
      });
    }

    if (allReturned) {
      const nextAssetStatus = body.condition === 'needs_repair' ? 'maintenance' : 'available';
      for (const item of booking.items) {
        if (item.assetId) {
          await EquipmentAsset.updateOne(
            { _id: item.assetId, businessId: req.businessId },
            {
              $set: {
                status: nextAssetStatus,
                condition: body.condition,
                ...(body.endMeterReading !== undefined ? { meterReading: body.endMeterReading } : {}),
              },
            }
          );
        }
      }
    }

    const balanceDelta = newBalance - prevBalance;
    if (balanceDelta !== 0) {
      await Customer.updateOne(
        { _id: booking.customerId, businessId: req.businessId },
        { $inc: { outstandingPaise: balanceDelta } }
      );
    }

    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });
    if (invoice) {
      invoice.extraChargesPaise += extraChargesPaise;
      invoice.totalPaise = booking.pricing.totalAmountPaise;
      invoice.balancePaise = newBalance;
      invoice.status = newBalance === 0 ? 'paid' : invoice.paidPaise > 0 ? 'partial' : 'unpaid';
      await invoice.save();
    }

    return { booking };
  });

  app.post('/bookings/:id/cancel', { preHandler: requirePermission('bookings.cancel') }, async (req) => {
    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (['completed', 'cancelled'].includes(booking.status)) {
      throw new AppError('Booking cannot be cancelled', 400, 'INVALID_STATUS');
    }

    const wasConfirmed = booking.status !== 'quotation';
    const prevBalance = booking.pricing?.balancePaise || 0;
    booking.status = 'cancelled';
    if (booking.pricing) booking.pricing.balancePaise = 0;
    await booking.save();

    if (wasConfirmed) {
      for (const item of booking.items) {
        if (item.assetId) {
          await EquipmentAsset.updateOne(
            { _id: item.assetId, businessId: req.businessId },
            { $set: { status: 'available' } }
          );
        }
      }
      if (prevBalance > 0) {
        await Customer.updateOne(
          { _id: booking.customerId, businessId: req.businessId },
          { $inc: { outstandingPaise: -prevBalance } }
        );
      }
      await Invoice.updateOne(
        { businessId: req.businessId, bookingId: booking._id },
        { $set: { status: 'cancelled', balancePaise: 0 } }
      );
    }

    return { booking };
  });

  app.post('/bookings/:id/charges', { preHandler: requireAnyPermission(['bookings.edit', 'bookings.create']) }, async (req) => {
    const schema = z.object({
      label: z.string().min(2),
      amountPaise: z.number().int().min(100),
      staffPayoutPaise: z.number().int().min(0).optional().nullable(),
      staffId: z.string().optional().nullable(),
      staffName: z.string().optional().default(''),
    });
    const body = schema.parse(req.body || {});
    if (body.staffPayoutPaise != null && body.staffPayoutPaise > body.amountPaise) {
      throw new AppError('Staff payout cannot exceed customer charge amount', 400, 'INVALID_STAFF_PAYOUT');
    }

    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (booking.status === 'cancelled') {
      throw new AppError('Cannot add charges to a cancelled booking', 400, 'BOOKING_CANCELLED');
    }

    const prevBalance = booking.pricing.balancePaise || 0;
    const depositDeducted = booking.returnInfo?.depositDeductedPaise || 0;

    const hasStaff = Boolean(body.staffId || body.staffName?.trim());
    booking.additionalCharges.push({
      label: body.label.trim(),
      amountPaise: body.amountPaise,
      staffPayoutPaise: hasStaff ? (body.staffPayoutPaise ?? body.amountPaise) : 0,
      staffId: body.staffId || undefined,
      staffName: body.staffName?.trim() || '',
      addedAt: new Date(),
    });
    booking.pricing.extraChargesPaise += body.amountPaise;
    booking.pricing.totalAmountPaise += body.amountPaise;
    booking.pricing.balancePaise = Math.max(
      0,
      booking.pricing.totalAmountPaise - booking.pricing.paidAmountPaise - depositDeducted
    );
    await booking.save();

    const balanceDelta = booking.pricing.balancePaise - prevBalance;
    if (!booking.isQuotation && balanceDelta !== 0) {
      await Customer.updateOne(
        { _id: booking.customerId, businessId: req.businessId },
        { $inc: { outstandingPaise: balanceDelta } }
      );
    }

    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });
    if (invoice) {
      invoice.extraChargesPaise += body.amountPaise;
      invoice.totalPaise = booking.pricing.totalAmountPaise;
      invoice.balancePaise = booking.pricing.balancePaise;
      invoice.status =
        invoice.balancePaise === 0 ? 'paid' : invoice.paidPaise > 0 ? 'partial' : 'unpaid';
      await invoice.save();
    }

    await recordAudit({
      scope: 'tenant',
      businessId: req.businessId,
      actor: req.user,
      action: 'booking.add_charge',
      targetType: 'Booking',
      targetId: booking._id,
      details: { label: body.label.trim(), amountPaise: body.amountPaise },
    });

    return { booking };
  });

  app.patch('/bookings/:id/charges/:chargeId', { preHandler: requireAnyPermission(['bookings.edit', 'bookings.create']) }, async (req) => {
    const schema = z.object({
      label: z.string().min(2),
      amountPaise: z.number().int().min(100),
      staffPayoutPaise: z.number().int().min(0).optional().nullable(),
      staffId: z.string().optional().nullable(),
      staffName: z.string().optional().default(''),
    });
    const body = schema.parse(req.body || {});
    if (body.staffPayoutPaise != null && body.staffPayoutPaise > body.amountPaise) {
      throw new AppError('Staff payout cannot exceed customer charge amount', 400, 'INVALID_STAFF_PAYOUT');
    }

    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (booking.status === 'cancelled') {
      throw new AppError('Cannot edit charges on a cancelled booking', 400, 'BOOKING_CANCELLED');
    }
    const charge = booking.additionalCharges.id(req.params.chargeId);
    if (!charge) {
      throw new AppError('Charge not found', 404, 'CHARGE_NOT_FOUND');
    }

    const diff = body.amountPaise - (charge.amountPaise || 0);
    const prevBalance = booking.pricing.balancePaise || 0;
    const depositDeducted = booking.returnInfo?.depositDeductedPaise || 0;

    const hasStaff = Boolean(body.staffId || body.staffName?.trim());
    charge.label = body.label.trim();
    charge.amountPaise = body.amountPaise;
    charge.staffPayoutPaise = hasStaff ? (body.staffPayoutPaise ?? body.amountPaise) : 0;
    charge.staffId = body.staffId || undefined;
    charge.staffName = body.staffName?.trim() || '';
    booking.pricing.extraChargesPaise = Math.max(0, (booking.pricing.extraChargesPaise || 0) + diff);
    booking.pricing.totalAmountPaise = Math.max(0, (booking.pricing.totalAmountPaise || 0) + diff);
    booking.pricing.balancePaise = Math.max(
      0,
      booking.pricing.totalAmountPaise - booking.pricing.paidAmountPaise - depositDeducted
    );
    await booking.save();

    const balanceDelta = booking.pricing.balancePaise - prevBalance;
    if (!booking.isQuotation && balanceDelta !== 0) {
      await Customer.updateOne(
        { _id: booking.customerId, businessId: req.businessId },
        { $inc: { outstandingPaise: balanceDelta } }
      );
    }
    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });
    if (invoice) {
      invoice.extraChargesPaise = booking.pricing.extraChargesPaise;
      invoice.totalPaise = booking.pricing.totalAmountPaise;
      invoice.balancePaise = booking.pricing.balancePaise;
      invoice.status =
        invoice.balancePaise === 0 ? 'paid' : invoice.paidPaise > 0 ? 'partial' : 'unpaid';
      await invoice.save();
    }

    return { booking };
  });

  app.delete('/bookings/:id/charges/:chargeId', { preHandler: requireAnyPermission(['bookings.edit', 'bookings.create']) }, async (req) => {
    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (booking.status === 'cancelled') {
      throw new AppError('Cannot delete charges on a cancelled booking', 400, 'BOOKING_CANCELLED');
    }
    const charge = booking.additionalCharges.id(req.params.chargeId);
    if (!charge) {
      throw new AppError('Charge not found', 404, 'CHARGE_NOT_FOUND');
    }

    const removedAmount = charge.amountPaise || 0;
    const prevBalance = booking.pricing.balancePaise || 0;
    const depositDeducted = booking.returnInfo?.depositDeductedPaise || 0;

    booking.additionalCharges.pull({ _id: req.params.chargeId });
    booking.pricing.extraChargesPaise = Math.max(0, (booking.pricing.extraChargesPaise || 0) - removedAmount);
    booking.pricing.totalAmountPaise = Math.max(0, (booking.pricing.totalAmountPaise || 0) - removedAmount);
    booking.pricing.balancePaise = Math.max(
      0,
      booking.pricing.totalAmountPaise - booking.pricing.paidAmountPaise - depositDeducted
    );
    await booking.save();

    const balanceDelta = booking.pricing.balancePaise - prevBalance;
    if (!booking.isQuotation && balanceDelta !== 0) {
      await Customer.updateOne(
        { _id: booking.customerId, businessId: req.businessId },
        { $inc: { outstandingPaise: balanceDelta } }
      );
    }
    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });
    if (invoice) {
      invoice.extraChargesPaise = booking.pricing.extraChargesPaise;
      invoice.totalPaise = booking.pricing.totalAmountPaise;
      invoice.balancePaise = booking.pricing.balancePaise;
      invoice.status =
        invoice.balancePaise === 0 ? 'paid' : invoice.paidPaise > 0 ? 'partial' : 'unpaid';
      await invoice.save();
    }

    return { booking };
  });

  app.post('/bookings/:id/extend', { preHandler: requireAnyPermission(['bookings.edit', 'bookings.create']) }, async (req) => {
    const schema = z.object({
      newEndDate: z.string(),
      extraChargePaise: z.number().int().min(0).default(0),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body || {});

    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (!['confirmed', 'dispatched', 'active'].includes(booking.status)) {
      throw new AppError('Only confirmed or active bookings can be extended', 400, 'INVALID_STATUS');
    }

    const nextEnd = new Date(body.newEndDate);
    if (Number.isNaN(nextEnd.getTime()) || nextEnd <= new Date(booking.endDate)) {
      throw new AppError('New end date must be after current end date', 400, 'INVALID_DATES');
    }

    for (const item of booking.items) {
      await checkAvailability({
        businessId: req.businessId,
        equipmentId: item.equipmentId,
        assetId: item.assetId || null,
        quantity: item.quantity,
        startDate: booking.startDate,
        endDate: nextEnd.toISOString(),
        excludeBookingId: booking._id,
      });
    }

    const prevBalance = booking.pricing.balancePaise || 0;
    const depositDeducted = booking.returnInfo?.depositDeductedPaise || 0;

    booking.endDate = nextEnd;
    if (body.extraChargePaise > 0) {
      booking.additionalCharges.push({
        label: `Extension (${nextEnd.toLocaleDateString('en-IN')})`,
        amountPaise: body.extraChargePaise,
        addedAt: new Date(),
      });
      booking.pricing.extraChargesPaise += body.extraChargePaise;
      booking.pricing.totalAmountPaise += body.extraChargePaise;
      booking.pricing.balancePaise = Math.max(
        0,
        booking.pricing.totalAmountPaise - booking.pricing.paidAmountPaise - depositDeducted
      );
    }
    if (body.notes) {
      booking.notes = booking.notes ? `${booking.notes}\n${body.notes}` : body.notes;
    }
    await booking.save();

    const balanceDelta = (booking.pricing.balancePaise || 0) - prevBalance;
    if (balanceDelta !== 0) {
      await Customer.updateOne(
        { _id: booking.customerId, businessId: req.businessId },
        { $inc: { outstandingPaise: balanceDelta } }
      );
    }

    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });
    if (invoice && body.extraChargePaise > 0) {
      invoice.extraChargesPaise = booking.pricing.extraChargesPaise;
      invoice.totalPaise = booking.pricing.totalAmountPaise;
      invoice.balancePaise = booking.pricing.balancePaise;
      invoice.status =
        invoice.balancePaise === 0 ? 'paid' : invoice.paidPaise > 0 ? 'partial' : 'unpaid';
      await invoice.save();
    }

    await recordAudit({
      scope: 'tenant',
      businessId: req.businessId,
      actor: req.user,
      action: 'booking.extend',
      targetType: 'Booking',
      targetId: booking._id,
      details: { newEndDate: nextEnd, extraChargePaise: body.extraChargePaise },
    });

    return { booking };
  });

  app.patch('/bookings/:id/total', { preHandler: requirePermission('bookings.edit') }, async (req) => {
    const schema = z.object({
      totalAmountPaise: z.number().int().min(0),
    });
    const body = schema.parse(req.body || {});
    const booking = assertFound(
      await Booking.findOne({ _id: req.params.id, businessId: req.businessId }),
      'Booking not found'
    );
    if (booking.status === 'cancelled') {
      throw new AppError('Cancelled bookings cannot be adjusted', 400, 'INVALID_STATUS');
    }

    const prevTotal = booking.pricing.totalAmountPaise || 0;
    const prevBalance = booking.pricing.balancePaise || 0;
    const paid = booking.pricing.paidAmountPaise || 0;
    const depositDeducted = booking.returnInfo?.depositDeductedPaise || 0;
    const grossPaise =
      (booking.pricing.rentalSubtotalPaise || 0) +
      (booking.pricing.deliveryChargePaise || 0) +
      (booking.pricing.operatorChargePaise || 0) +
      (booking.pricing.extraChargesPaise || 0) +
      (booking.pricing.taxPaise || 0);

    const effectivePaidPaise = Math.min(paid, body.totalAmountPaise);
    const excessPaidPaise = Math.max(0, paid - body.totalAmountPaise);

    booking.pricing.totalAmountPaise = body.totalAmountPaise;
    booking.pricing.paidAmountPaise = effectivePaidPaise;
    booking.pricing.discountPaise = Math.max(0, grossPaise - body.totalAmountPaise);
    booking.pricing.balancePaise = Math.max(0, body.totalAmountPaise - effectivePaidPaise - depositDeducted);
    await booking.save();

    if (excessPaidPaise > 0) {
      let remainingReduce = excessPaidPaise;
      const rentalPayments = await Payment.find({
        businessId: req.businessId,
        bookingId: booking._id,
        paymentType: { $in: ['final', 'rental', 'advance'] },
      }).sort({ paidAt: -1, createdAt: -1 });
      for (const payDoc of rentalPayments) {
        if (remainingReduce <= 0) break;
        if (payDoc.amountPaise <= remainingReduce) {
          remainingReduce -= payDoc.amountPaise;
          await payDoc.deleteOne();
        } else {
          payDoc.amountPaise -= remainingReduce;
          remainingReduce = 0;
          await payDoc.save();
        }
      }
    }

    const balanceDelta = (booking.pricing.balancePaise || 0) - prevBalance;
    if (balanceDelta !== 0) {
      await Customer.updateOne(
        { _id: booking.customerId, businessId: req.businessId },
        { $inc: { outstandingPaise: balanceDelta } }
      );
    }

    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });
    if (invoice) {
      invoice.totalPaise = booking.pricing.totalAmountPaise;
      invoice.paidPaise = Math.min(invoice.paidPaise || 0, body.totalAmountPaise);
      invoice.balancePaise = booking.pricing.balancePaise;
      invoice.status =
        invoice.balancePaise === 0 ? 'paid' : invoice.paidPaise > 0 ? 'partial' : 'unpaid';
      await invoice.save();
    }

    await recordAudit({
      scope: 'tenant',
      businessId: req.businessId,
      actor: req.user,
      action: 'booking.adjust_total',
      targetType: 'Booking',
      targetId: booking._id,
      details: { prevTotal, newTotal: body.totalAmountPaise },
    });

    return { booking };
  });
}

