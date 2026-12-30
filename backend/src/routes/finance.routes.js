import { z } from 'zod';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { requirePermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';
import { buildPaginationMeta, parsePageParams } from '../utils/pagination.js';

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function financeRoutes(app) {
  app.get('/invoices', { preHandler: requirePermission('invoices.view') }, async (req) => {
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const search = String(req.query?.search || '').trim();
    const status = String(req.query?.status || 'all').trim().toLowerCase();
    const filter = { businessId: req.businessId };
    if (['paid', 'partial', 'unpaid', 'cancelled'].includes(status)) {
      filter.status = status;
    }
    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { invoiceNumber: { $regex: safeSearch, $options: 'i' } },
        { customerName: { $regex: safeSearch, $options: 'i' } },
        { customerPhone: { $regex: safeSearch, $options: 'i' } },
      ];
    }
    const baseQuery = Invoice.find(filter)
      .sort({ createdAt: -1 })
      .populate('customerId', 'name phone email isWhatsappNumber')
      .populate(
        'bookingId',
        'bookingNumber customerName customerPhone startDate endDate status items pricing additionalCharges returnInfo dispatchInfo customAttributes notes'
      );
    const [invoices, total, summaryAgg] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      Invoice.countDocuments(filter),
      Invoice.aggregate([
        { $match: filter.status ? filter : { ...filter, status: { $ne: 'cancelled' } } },
        {
          $group: {
            _id: null,
            totalBilledPaise: { $sum: '$totalPaise' },
            totalPaidPaise: { $sum: '$paidPaise' },
            totalBalancePaise: { $sum: '$balancePaise' },
          },
        },
      ]),
    ]);
    const summary = summaryAgg[0]
      ? {
          totalBilledPaise: summaryAgg[0].totalBilledPaise || 0,
          totalPaidPaise: summaryAgg[0].totalPaidPaise || 0,
          totalBalancePaise: summaryAgg[0].totalBalancePaise || 0,
        }
      : { totalBilledPaise: 0, totalPaidPaise: 0, totalBalancePaise: 0 };
    return {
      invoices,
      summary,
      pagination: buildPaginationMeta(page, limit, total, invoices.length),
    };
  });

  app.get('/payments', { preHandler: requirePermission('payments.view') }, async (req) => {
    const { hasPaging, page, limit, skip } = parsePageParams(req.query, 20);
    const filter = { businessId: req.businessId };
    const baseQuery = Payment.find(filter)
      .sort({ paidAt: -1 })
      .populate('customerId', 'name phone')
      .populate('bookingId', 'bookingNumber');
    const [payments, total] = await Promise.all([
      hasPaging ? baseQuery.skip(skip).limit(limit) : baseQuery,
      Payment.countDocuments(filter),
    ]);
    return {
      payments,
      pagination: buildPaginationMeta(page, limit, total, payments.length),
    };
  });

  app.post('/payments', { preHandler: requirePermission('payments.record') }, async (req, reply) => {
    const schema = z.object({
      bookingId: z.string(),
      amountPaise: z.number().int().min(1),
      paymentType: z.enum(['advance', 'rental', 'rental_refund', 'deposit', 'deposit_refund', 'final']).default('rental'),
      method: z.enum(['cash', 'upi', 'bank_transfer', 'card', 'other']).default('upi'),
      referenceNumber: z.string().optional().default(''),
      notes: z.string().optional().default(''),
    });
    const body = schema.parse(req.body);

    const booking = assertFound(
      await Booking.findOne({ _id: body.bookingId, businessId: req.businessId }),
      'Booking not found'
    );
    if (booking.status === 'cancelled') {
      throw new AppError('Cannot record payment for a cancelled booking', 400, 'BOOKING_CANCELLED');
    }
    if (booking.status === 'quotation') {
      throw new AppError(
        'Cannot record payment for a quotation. Please confirm the booking first.',
        400,
        'QUOTATION_PAYMENT_NOT_ALLOWED'
      );
    }
    if (body.paymentType === 'deposit_refund') {
      const heldDeposit = Math.max(
        0,
        (booking.pricing?.securityDepositPaise || 0) - (booking.returnInfo?.depositDeductedPaise || 0)
      );
      const priorRefunds = await Payment.find({
        businessId: req.businessId,
        bookingId: booking._id,
        paymentType: 'deposit_refund',
      }).select('amountPaise');
      const alreadyRefunded = priorRefunds.reduce((sum, p) => sum + (p.amountPaise || 0), 0);
      const refundableRemaining = Math.max(0, heldDeposit - alreadyRefunded);
      if (body.amountPaise > refundableRemaining) {
        throw new AppError(
          `Refund exceeds remaining refundable security deposit (₹${Math.round(refundableRemaining / 100)})`,
          400,
          'REFUND_EXCEEDS_DEPOSIT'
        );
      }
    } else if (body.paymentType === 'rental_refund') {
      // paidAmountPaise is decremented on every rental_refund, so it tracks remaining refundable balance
      const refundableRemaining = Math.max(0, booking.pricing?.paidAmountPaise || 0);
      if (body.amountPaise > refundableRemaining) {
        throw new AppError(
          `Refund exceeds remaining refundable paid amount (₹${Math.round(refundableRemaining / 100)})`,
          400,
          'REFUND_EXCEEDS_PAID'
        );
      }
    }
    const invoice = await Invoice.findOne({ businessId: req.businessId, bookingId: booking._id });

    const payment = await Payment.create({
      businessId: req.businessId,
      bookingId: booking._id,
      invoiceId: invoice?._id,
      customerId: booking.customerId,
      amountPaise: body.amountPaise,
      paymentType: body.paymentType,
      method: body.method,
      referenceNumber: body.referenceNumber,
      notes: body.notes,
      receivedBy: req.user._id,
    });

    if (body.paymentType === 'rental_refund') {
      const prevBalance = booking.pricing.balancePaise || 0;
      const depositDeducted = booking.returnInfo?.depositDeductedPaise || 0;
      booking.pricing.paidAmountPaise = Math.max(0, (booking.pricing.paidAmountPaise || 0) - body.amountPaise);
      booking.pricing.balancePaise = Math.max(
        0,
        (booking.pricing.totalAmountPaise || 0) - booking.pricing.paidAmountPaise - depositDeducted
      );
      await booking.save();

      const balanceDelta = booking.pricing.balancePaise - prevBalance;
      if (balanceDelta !== 0) {
        await Customer.updateOne(
          { _id: booking.customerId, businessId: req.businessId },
          { $inc: { outstandingPaise: balanceDelta } }
        );
      }

      if (invoice) {
        invoice.paidPaise = booking.pricing.paidAmountPaise;
        invoice.balancePaise = booking.pricing.balancePaise;
        invoice.status =
          invoice.balancePaise === 0 ? 'paid' : invoice.paidPaise > 0 ? 'partial' : 'unpaid';
        await invoice.save();
      }
    } else if (body.paymentType !== 'deposit' && body.paymentType !== 'deposit_refund') {
      const prevBalance = booking.pricing.balancePaise;
      const depositDeducted = booking.returnInfo?.depositDeductedPaise || 0;
      booking.pricing.paidAmountPaise += body.amountPaise;
      booking.pricing.balancePaise = Math.max(
        0,
        booking.pricing.totalAmountPaise - booking.pricing.paidAmountPaise - depositDeducted
      );
      await booking.save();

      const reduction = prevBalance - booking.pricing.balancePaise;
      if (reduction > 0) {
        await Customer.updateOne(
          { _id: booking.customerId, businessId: req.businessId },
          { $inc: { outstandingPaise: -reduction } }
        );
      }

      if (invoice) {
        invoice.paidPaise = booking.pricing.paidAmountPaise;
        invoice.balancePaise = booking.pricing.balancePaise;
        invoice.status =
          invoice.balancePaise === 0 ? 'paid' : invoice.paidPaise > 0 ? 'partial' : 'unpaid';
        await invoice.save();
      }
    }

    return reply.code(201).send({ payment, booking });
  });
}

