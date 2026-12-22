import { z } from 'zod';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { requirePermission } from '../middleware/auth.js';
import { AppError, assertFound } from '../utils/errors.js';

export async function financeRoutes(app) {
  app.get('/invoices', { preHandler: requirePermission('invoices.view') }, async (req) => {
    const invoices = await Invoice.find({ businessId: req.businessId }).sort({ createdAt: -1 });
    return { invoices };
  });

  app.get('/payments', { preHandler: requirePermission('payments.view') }, async (req) => {
    const payments = await Payment.find({ businessId: req.businessId })
      .sort({ paidAt: -1 })
      .populate('customerId', 'name phone')
      .populate('bookingId', 'bookingNumber');
    return { payments };
  });

  app.post('/payments', { preHandler: requirePermission('payments.record') }, async (req, reply) => {
    const schema = z.object({
      bookingId: z.string(),
      amountPaise: z.number().int().min(1),
      paymentType: z.enum(['advance', 'rental', 'deposit', 'deposit_refund', 'final']).default('rental'),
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

    if (body.paymentType !== 'deposit' && body.paymentType !== 'deposit_refund') {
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

