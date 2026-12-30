import { z } from 'zod';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { Expense } from '../models/Expense.js';
import { requireAnyPermission, requirePermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';
import { checkAvailability } from '../utils/availability.js';
import { assertActiveSubscription } from '../utils/planLimits.js';
import { nextSequenceNumber } from '../utils/counters.js';
import { recordAudit } from '../utils/audit.js';
import { buildPaginationMeta, parsePageParams } from '../utils/pagination.js';
import { indianPhoneOptional } from '../utils/validators.js';
import {
  addIstDays,
  endOfIstDay,
  formatIstDate,
  parseIstDateEnd,
  parseIstDateStart,
  startOfIstDay,
  startOfIstMonth,
} from '../utils/timezone.js';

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
  const seq = await nextSequenceNumber({
    key: `booking:${businessId}`,
    seedCountFn: () => Booking.countDocuments({ businessId }),
  });
  return `${prefix}-${String(seq)}`;
}

async function generateInvoiceNumber(businessId, prefix = 'INV') {
  const seq = await nextSequenceNumber({
    key: `invoice:${businessId}`,
    seedCountFn: () => Invoice.countDocuments({ businessId }),
  });
  return `${prefix}-${String(seq)}`;
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function syncInvoiceFromBooking(booking, invoice) {
  if (!invoice || !booking?.pricing) return;
  const p = booking.pricing;
  invoice.subtotalPaise = p.rentalSubtotalPaise || 0;
  invoice.extraChargesPaise =
    (p.deliveryChargePaise || 0) +
    (p.operatorChargePaise || 0) +
    (p.extraChargesPaise || 0);
  invoice.discountPaise = p.discountPaise || 0;
  invoice.taxPaise = p.taxPaise || 0;
  invoice.totalPaise = p.totalAmountPaise || 0;
  invoice.paidPaise = p.paidAmountPaise || 0;
  invoice.balancePaise = p.balancePaise || 0;
  invoice.status =
    booking.status === 'cancelled'
      ? 'cancelled'
      : invoice.balancePaise === 0
      ? 'paid'
      : invoice.paidPaise > 0
      ? 'partial'
      : 'unpaid';
  await invoice.save();
}

async function validateAndBuildBookingItems({
  businessId,
  items,
  startDate,
  endDate,
  excludeBookingId = null,
}) {
  const seenAssetIds = new Set();
  for (const item of items) {
    if (item.assetId) {
      const assetKey = String(item.assetId);
      if (seenAssetIds.has(assetKey)) {
        throw new AppError(
          'Duplicate serialized asset selected in the same booking',
          400,
          'DUPLICATE_ASSET'
        );
      }
      seenAssetIds.add(assetKey);
    }
  }

  const builtItems = [];
  const bulkTotals = new Map();
  let rentalSubtotalPaise = 0;

  for (const item of items) {
    const check = await checkAvailability({
      businessId,
      equipmentId: item.equipmentId,
      assetId: item.assetId || null,
      quantity: item.quantity,
      startDate,
      endDate,
      excludeBookingId,
    });

    if (check.equipment.trackingType === 'quantity') {
      const eqKey = String(check.equipment._id);
      const prev = bulkTotals.get(eqKey) || { quantity: 0, count: 0 };
      bulkTotals.set(eqKey, {
        quantity: prev.quantity + item.quantity,
        count: prev.count + 1,
      });
    }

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

  for (const [eqId, agg] of bulkTotals.entries()) {
    if (agg.count > 1) {
      await checkAvailability({
        businessId,
        equipmentId: eqId,
        quantity: agg.quantity,
        startDate,
        endDate,
        excludeBookingId,
      });
    }
  }

  return { builtItems, rentalSubtotalPaise };
}

async function releaseAssetIfUnused({ businessId, assetId, excludeBookingId = null, nextStatus = 'available' }) {
  const otherActive = await Booking.find({
    businessId,
    status: { $in: ['confirmed', 'dispatched', 'active'] },
    'items.assetId': assetId,
    ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
  })
    .select('items')
    .lean();
  const stillHeld = otherActive.some((b) =>
    (b.items || []).some(
      (it) =>
        String(it.assetId || '') === String(assetId) &&
        (it.returnedQuantity || 0) < (it.quantity || 1)
    )
  );
  if (!stillHeld) {
    await EquipmentAsset.updateOne(
      {
        _id: assetId,
        businessId,
        status: { $in: ['reserved', 'rented', 'dispatched'] },
      },
      { $set: { status: nextStatus } }
    );
  }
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
        const endOfToday = endOfIstDay();
        filter.status = 'confirmed';
        filter.startDate = { $gt: endOfToday };
      } else {
        filter.status = status;
      }
    }
    if (fromDate || toDate) {
      const from = fromDate ? parseIstDateStart(fromDate) : new Date(0);
      const to = toDate ? parseIstDateEnd(toDate) : new Date('2100-01-01T23:59:59.999+05:30');
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { createdAt: { $gte: from, $lte: to } },
          { startDate: { $gte: from, $lte: to } },
        ],
      });
    } else if (dateRange && dateRange !== 'all') {
      const now = new Date();
      const startOfToday = startOfIstDay(now);
      const endOfToday = endOfIstDay(now);
      let from = startOfToday;
      let to = endOfToday;

      if (dateRange === 'yesterday') {
        from = addIstDays(now, -1);
        to = new Date(startOfToday.getTime() - 1);
      } else if (dateRange === 'week') {
        from = addIstDays(now, -6);
      } else if (dateRange === 'month') {
        from = startOfIstMonth(now);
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
      const safeSearch = escapeRegex(search);
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { bookingNumber: { $regex: safeSearch, $options: 'i' } },
          { customerName: { $regex: safeSearch, $options: 'i' } },
          { customerPhone: { $regex: safeSearch, $options: 'i' } },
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
      const collectedPaise = (obj.pricing?.paidAmountPaise || 0) + (obj.returnInfo?.depositDeductedPaise || 0);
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

    const { builtItems, rentalSubtotalPaise } = await validateAndBuildBookingItems({
      businessId: req.businessId,
      items: body.items,
      startDate: body.startDate,
      endDate: body.endDate,
    });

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
      const endOfToday = endOfIstDay();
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
    const oldAssetIds = new Set(
      (booking.items || []).filter((it) => it.assetId).map((it) => String(it.assetId))
    );

    if (body.items) {
      const { builtItems, rentalSubtotalPaise } = await validateAndBuildBookingItems({
        businessId: req.businessId,
        items: body.items,
        startDate: nextStart,
        endDate: nextEnd,
        excludeBookingId: booking._id,
      });
      booking.items = builtItems;
      booking.pricing.rentalSubtotalPaise = rentalSubtotalPaise;
    } else if (body.startDate || body.endDate) {
      await validateAndBuildBookingItems({
        businessId: req.businessId,
        items: booking.items.map((it) => ({
          equipmentId: String(it.equipmentId),
          assetId: it.assetId ? String(it.assetId) : null,
          quantity: it.quantity,
          rentalUnit: it.rentalUnit,
          duration: it.duration,
          unitRatePaise: it.unitRatePaise,
        })),
        startDate: nextStart,
        endDate: nextEnd,
        excludeBookingId: booking._id,
      });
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
      if (body.items || body.startDate || body.endDate) {
        const endOfToday = endOfIstDay();
        const startsTodayOrEarlier = new Date(booking.startDate) <= endOfToday;
        const newAssetIds = new Set(
          (booking.items || []).filter((it) => it.assetId).map((it) => String(it.assetId))
        );
        for (const oldId of oldAssetIds) {
          if (!newAssetIds.has(oldId) || !startsTodayOrEarlier) {
            await releaseAssetIfUnused({
              businessId: req.businessId,
              assetId: oldId,
              excludeBookingId: booking._id,
            });
          }
        }
        if (startsTodayOrEarlier) {
          for (const newId of newAssetIds) {
            await EquipmentAsset.updateOne(
              { _id: newId, businessId: req.businessId, status: 'available' },
              { $set: { status: 'reserved' } }
            );
          }
        }
      }
      const balanceDelta = p.balancePaise - oldBalance;
      if (balanceDelta !== 0) {
        await Customer.updateOne(
          { _id: booking.customerId, businessId: req.businessId },
          { $inc: { outstandingPaise: balanceDelta } }
        );
      }
      const invoice = await Invoice.findOne({ bookingId: booking._id, businessId: req.businessId });
      if (invoice) {
        await syncInvoiceFromBooking(booking, invoice);
      }
    }

    return { booking };
  });

  app.post('/bookings/:id/confirm', { preHandler: requirePermission('bookings.confirm') }, async (req) => {
    await assertActiveSubscription(req.businessId);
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

    const endOfToday = endOfIstDay();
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

    const existingInvoice = await Invoice.findOne({
      businessId: req.businessId,
      bookingId: booking._id,
    });
    if (existingInvoice) {
      await syncInvoiceFromBooking(booking, existingInvoice);
    } else {
      const invoiceNumber = await generateInvoiceNumber(
        req.businessId,
        req.business.settings?.invoicePrefix || 'INV'
      );
      const newInvoice = new Invoice({
        businessId: req.businessId,
        invoiceNumber,
        bookingId: booking._id,
        customerId: booking.customerId,
        customerName: booking.customerName,
        customerPhone: booking.customerPhone,
        subtotalPaise: booking.pricing.rentalSubtotalPaise || 0,
        extraChargesPaise:
          (booking.pricing.deliveryChargePaise || 0) +
          (booking.pricing.operatorChargePaise || 0) +
          (booking.pricing.extraChargesPaise || 0),
        discountPaise: booking.pricing.discountPaise || 0,
        taxPaise: booking.pricing.taxPaise || 0,
        totalPaise: booking.pricing.totalAmountPaise || 0,
        paidPaise: booking.pricing.paidAmountPaise || 0,
        balancePaise: booking.pricing.balancePaise || 0,
        status: 'unpaid',
      });
      await syncInvoiceFromBooking(booking, newInvoice);
    }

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

    for (const item of booking.items) {
      if (item.assetId) {
        const asset = await EquipmentAsset.findOne({ _id: item.assetId, businessId: req.businessId }).select('assetCode status');
        if (asset && (asset.status === 'maintenance' || asset.status === 'inactive')) {
          throw new AppError(
            `Cannot dispatch: asset ${asset.assetCode} is currently ${asset.status}`,
            409,
            'ASSET_UNAVAILABLE'
          );
        }
      }
    }

    const dispatchDate = body.dispatchedAt && !Number.isNaN(new Date(body.dispatchedAt).getTime())
      ? new Date(body.dispatchedAt)
      : new Date();

    const prevDispatch =
      typeof booking.dispatchInfo?.toObject === 'function'
        ? booking.dispatchInfo.toObject()
        : (booking.dispatchInfo || {});

    booking.status = 'active';
    booking.dispatchInfo = {
      ...prevDispatch,
      dispatchedAt: dispatchDate,
      ...(body.startMeterReading !== undefined ? { startMeterReading: body.startMeterReading } : {}),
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
            assetId: z.string().optional().nullable(),
            quantityReturned: z.number().int().min(0),
          })
        )
        .optional(),
      itemHours: z
        .array(
          z.object({
            equipmentId: z.string(),
            assetId: z.string().optional().nullable(),
            hours: z.number().positive(),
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
    const returnedSerializedItems = [];
    if (Array.isArray(body.itemReturns) && body.itemReturns.length > 0) {
      // Pass 1: exact assetId matches
      for (const r of body.itemReturns) {
        if (!r.assetId || r.quantityReturned <= 0) continue;
        const item = booking.items.find(
          (it) => String(it.assetId || '') === String(r.assetId)
        );
        if (!item) {
          throw new AppError(`Asset ${r.assetId} not found on this booking`, 400, 'INVALID_RETURN_ASSET');
        }
        const remaining = Math.max(0, (item.quantity || 1) - (item.returnedQuantity || 0));
        if (r.quantityReturned > remaining) {
          throw new AppError(
            `Cannot return ${r.quantityReturned} of ${item.equipmentName} (${item.assetCode || r.assetId}); only ${remaining} remaining`,
            400,
            'INVALID_RETURN_QUANTITY'
          );
        }
        item.returnedQuantity = (item.returnedQuantity || 0) + r.quantityReturned;
        batchItems.push({
          equipmentId: item.equipmentId,
          equipmentName: item.equipmentName,
          quantityReturned: r.quantityReturned,
        });
        if (item.assetId && (item.returnedQuantity || 0) >= (item.quantity || 1)) {
          returnedSerializedItems.push(item);
        }
      }

      // Pass 2: equipmentId matches without assetId (distribute across remaining lines)
      const requestedByEq = new Map();
      for (const r of body.itemReturns) {
        if (r.assetId || r.quantityReturned <= 0) continue;
        requestedByEq.set(r.equipmentId, (requestedByEq.get(r.equipmentId) || 0) + r.quantityReturned);
      }

      for (const [eqKey, totalWant] of requestedByEq.entries()) {
        let wantLeft = totalWant;
        const matchingItems = booking.items.filter((it) => String(it.equipmentId) === String(eqKey));
        const totalRemaining = matchingItems.reduce(
          (sum, it) => sum + Math.max(0, (it.quantity || 1) - (it.returnedQuantity || 0)),
          0
        );
        if (wantLeft > totalRemaining) {
          const name = matchingItems[0]?.equipmentName || eqKey;
          throw new AppError(
            `Cannot return ${wantLeft} of ${name}; only ${totalRemaining} remaining`,
            400,
            'INVALID_RETURN_QUANTITY'
          );
        }
        for (const item of matchingItems) {
          if (wantLeft <= 0) break;
          const remaining = Math.max(0, (item.quantity || 1) - (item.returnedQuantity || 0));
          if (remaining <= 0) continue;
          const take = Math.min(wantLeft, remaining);
          item.returnedQuantity = (item.returnedQuantity || 0) + take;
          wantLeft -= take;
          batchItems.push({
            equipmentId: item.equipmentId,
            equipmentName: item.equipmentName,
            quantityReturned: take,
          });
          if (item.assetId && (item.returnedQuantity || 0) >= (item.quantity || 1)) {
            returnedSerializedItems.push(item);
          }
        }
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
          if (item.assetId) {
            returnedSerializedItems.push(item);
          }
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
    const hasItemHours = Array.isArray(body.itemHours) && body.itemHours.length > 0;
    if (allReturned && (hasItemHours || body.finalHours !== undefined)) {
      let updatedRentalSubtotal = 0;
      for (const item of booking.items) {
        if (item.rentalUnit === 'hour') {
          let resolvedHours = body.finalHours;
          if (hasItemHours) {
            const byAsset = item.assetId
              ? body.itemHours.find((h) => h.assetId && String(h.assetId) === String(item.assetId))
              : null;
            const byEquip = !byAsset
              ? body.itemHours.find((h) => !h.assetId && String(h.equipmentId) === String(item.equipmentId))
              : null;
            const matched = byAsset || byEquip;
            if (matched) resolvedHours = matched.hours;
          }
          if (resolvedHours !== undefined) {
            item.duration = resolvedHours;
            item.lineTotalPaise = Math.round((item.unitRatePaise || 0) * resolvedHours * (item.quantity || 1));
          }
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

    booking.pricing.extraChargesPaise += extraChargesPaise;
    booking.pricing.totalAmountPaise += extraChargesPaise;
    const amountDueBeforeDeposit = Math.max(
      0,
      booking.pricing.totalAmountPaise - booking.pricing.paidAmountPaise
    );
    const depositDeductedPaise = allReturned
      ? Math.min(body.depositDeductedPaise, heldDepositPaise, amountDueBeforeDeposit)
      : 0;
    const newBalance = Math.max(0, amountDueBeforeDeposit - depositDeductedPaise);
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
      const totalDamageChargePaise = booking.partialReturns.length > 0
        ? booking.partialReturns.reduce((sum, pr) => sum + (pr.damageChargePaise || 0), 0)
        : body.damageChargePaise;
      const totalLateFeePaise = booking.partialReturns.length > 0
        ? booking.partialReturns.reduce((sum, pr) => sum + (pr.lateFeePaise || 0), 0)
        : body.lateFeePaise;
      booking.status = 'completed';
      booking.returnInfo = {
        returnedAt: returnDate,
        endMeterReading: body.endMeterReading,
        condition: body.condition,
        damageDescription: body.damageDescription,
        damageChargePaise: totalDamageChargePaise,
        lateFeePaise: totalLateFeePaise,
        depositRefundedPaise,
        depositDeductedPaise,
        checklistPassed: body.checklistPassed,
        notes: body.notes,
      };
    } else {
      booking.status = 'active';
    }
    await booking.save();

    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });

    if (allReturned && (depositDeductedPaise > 0 || depositRefundedPaise > 0)) {
      let depositMethod = 'cash';
      if (depositDeductedPaise > 0) {
        const depPay = await Payment.findOne({
          businessId: req.businessId,
          bookingId: booking._id,
          paymentType: 'deposit',
        })
          .sort({ paidAt: 1 })
          .select('method');
        if (depPay?.method) depositMethod = depPay.method;

        await Payment.create({
          businessId: req.businessId,
          bookingId: booking._id,
          invoiceId: invoice?._id,
          customerId: booking.customerId,
          amountPaise: depositDeductedPaise,
          paymentType: 'deposit_adjustment',
          method: depositMethod,
          paidAt: returnDate,
          notes: 'Deducted from security deposit on return',
          receivedBy: req.user._id,
        });
      }

      if (depositRefundedPaise > 0) {
        await Payment.create({
          businessId: req.businessId,
          bookingId: booking._id,
          invoiceId: invoice?._id,
          customerId: booking.customerId,
          amountPaise: depositRefundedPaise,
          paymentType: 'deposit_refund',
          method: 'cash',
          paidAt: returnDate,
          notes: 'Security deposit refunded on return',
          receivedBy: req.user._id,
        });
      }
    }

    if (returnedSerializedItems.length > 0) {
      const nextAssetStatus = body.condition === 'needs_repair' ? 'maintenance' : 'available';
      const seenReturnedAssets = new Set();
      for (const item of returnedSerializedItems) {
        if (!item.assetId) continue;
        const aKey = String(item.assetId);
        if (seenReturnedAssets.has(aKey)) continue;
        seenReturnedAssets.add(aKey);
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

    const balanceDelta = newBalance - prevBalance;
    if (balanceDelta !== 0) {
      await Customer.updateOne(
        { _id: booking.customerId, businessId: req.businessId },
        { $inc: { outstandingPaise: balanceDelta } }
      );
    }

    if (invoice) {
      await syncInvoiceFromBooking(booking, invoice);
    }

    return { booking };
  });

  app.post('/bookings/:id/cancel', { preHandler: requirePermission('bookings.cancel') }, async (req) => {
    const schema = z.object({
      refundDeposit: z.boolean().default(true),
      refundAdvance: z.boolean().default(false),
      refundMethod: z.enum(['cash', 'upi', 'bank_transfer', 'card', 'other']).default('cash'),
    });
    const body = schema.parse(req.body || {});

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

    let refundedDepositPaise = 0;
    let refundedAdvancePaise = 0;

    if (wasConfirmed) {
      for (const item of booking.items) {
        if (item.assetId) {
          await releaseAssetIfUnused({
            businessId: req.businessId,
            assetId: item.assetId,
            excludeBookingId: booking._id,
          });
        }
      }

      const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });

      if (body.refundDeposit && (booking.pricing?.securityDepositPaise || 0) > 0) {
        const priorDepRefunds = await Payment.find({
          businessId: req.businessId,
          bookingId: booking._id,
          paymentType: 'deposit_refund',
        }).select('amountPaise');
        const alreadyDepRefunded = (priorDepRefunds || []).reduce((sum, p) => sum + (p.amountPaise || 0), 0);
        const remDeposit = Math.max(
          0,
          (booking.pricing?.securityDepositPaise || 0) -
            (booking.returnInfo?.depositDeductedPaise || 0) -
            alreadyDepRefunded
        );
        if (remDeposit > 0) {
          await Payment.create({
            businessId: req.businessId,
            bookingId: booking._id,
            invoiceId: invoice?._id,
            customerId: booking.customerId,
            amountPaise: remDeposit,
            paymentType: 'deposit_refund',
            method: body.refundMethod,
            notes: 'Security deposit refunded on booking cancellation',
            receivedBy: req.user._id,
          });
          refundedDepositPaise = remDeposit;
        }
      }

      if (body.refundAdvance && (booking.pricing?.paidAmountPaise || 0) > 0) {
        // paidAmountPaise is decremented on every rental_refund, so it tracks remaining refundable advance
        const remAdvance = Math.max(0, booking.pricing?.paidAmountPaise || 0);
        if (remAdvance > 0) {
          await Payment.create({
            businessId: req.businessId,
            bookingId: booking._id,
            invoiceId: invoice?._id,
            customerId: booking.customerId,
            amountPaise: remAdvance,
            paymentType: 'rental_refund',
            method: body.refundMethod,
            notes: 'Advance/rental payment refunded on booking cancellation',
            receivedBy: req.user._id,
          });
          booking.pricing.paidAmountPaise = Math.max(0, booking.pricing.paidAmountPaise - remAdvance);
          await booking.save();
          refundedAdvancePaise = remAdvance;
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
        {
          $set: {
            status: 'cancelled',
            balancePaise: 0,
            ...(refundedAdvancePaise > 0 ? { paidPaise: booking.pricing?.paidAmountPaise || 0 } : {}),
          },
        }
      );
    }

    return { booking, refundedDepositPaise, refundedAdvancePaise };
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
    if (body.staffId) {
      const staffExists = await BusinessMember.exists({ _id: body.staffId, businessId: req.businessId });
      if (!staffExists) {
        throw new AppError('Selected staff member does not belong to this business', 400, 'INVALID_STAFF');
      }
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
      await syncInvoiceFromBooking(booking, invoice);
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
    if (body.staffId) {
      const staffExists = await BusinessMember.exists({ _id: body.staffId, businessId: req.businessId });
      if (!staffExists) {
        throw new AppError('Selected staff member does not belong to this business', 400, 'INVALID_STAFF');
      }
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
      await syncInvoiceFromBooking(booking, invoice);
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
      await syncInvoiceFromBooking(booking, invoice);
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
        label: `Extension (${formatIstDate(nextEnd)})`,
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
      await syncInvoiceFromBooking(booking, invoice);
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
    if (body.totalAmountPaise < paid) {
      throw new AppError(
        'Total amount cannot be less than the amount already paid. Please record a refund first.',
        400,
        'TOTAL_BELOW_PAID'
      );
    }
    const depositDeducted = booking.returnInfo?.depositDeductedPaise || 0;
    const grossPaise =
      (booking.pricing.rentalSubtotalPaise || 0) +
      (booking.pricing.deliveryChargePaise || 0) +
      (booking.pricing.operatorChargePaise || 0) +
      (booking.pricing.extraChargesPaise || 0) +
      (booking.pricing.taxPaise || 0);

    booking.pricing.totalAmountPaise = body.totalAmountPaise;
    booking.pricing.discountPaise = Math.max(0, grossPaise - body.totalAmountPaise);
    booking.pricing.balancePaise = Math.max(0, body.totalAmountPaise - paid - depositDeducted);
    await booking.save();

    const balanceDelta = (booking.pricing.balancePaise || 0) - prevBalance;
    if (balanceDelta !== 0) {
      await Customer.updateOne(
        { _id: booking.customerId, businessId: req.businessId },
        { $inc: { outstandingPaise: balanceDelta } }
      );
    }

    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });
    if (invoice) {
      await syncInvoiceFromBooking(booking, invoice);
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

