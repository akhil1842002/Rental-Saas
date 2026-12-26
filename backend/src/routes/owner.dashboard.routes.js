import { Equipment } from '../models/Equipment.js';
import { EquipmentAsset } from '../models/EquipmentAsset.js';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';
import { Expense } from '../models/Expense.js';
import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Category } from '../models/Category.js';
import { Payment } from '../models/Payment.js';
import { SubscriptionPlan } from '../models/SubscriptionPlan.js';
import { Subscription } from '../models/Subscription.js';
import { StaffSalary } from '../models/StaffSalary.js';
import { createTenantNotification } from '../utils/notifications.js';
import { Notification } from '../models/Notification.js';
import { requirePermission } from '../middleware/auth.js';
import { buildCategoryCsvTemplate } from '../utils/equipmentImport.js';
import { assertFound } from '../utils/errors.js';

export async function ownerDashboardRoutes(app) {
  app.get('/categories', async () => {
    const categories = await Category.find({ isActive: true }).sort({ displayOrder: 1, name: 1 });
    return {
      categories: categories.map((cat) => {
        const obj = cat.toObject();
        obj.attributes = (obj.attributes || [])
          .filter((a) => a.isActive !== false)
          .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
        obj.subcategories = (obj.subcategories || [])
          .filter((s) => s.isActive !== false)
          .map((s) => ({
            ...s,
            attributes: (s.attributes || [])
              .filter((a) => a.isActive !== false)
              .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)),
          }));
        return obj;
      }),
    };
  });

  app.get('/categories/:slug/template', async (req, reply) => {
    const category = assertFound(
      await Category.findOne({ slug: req.params.slug, isActive: true }),
      'Category not found'
    );
    const tpl = buildCategoryCsvTemplate(category, String(req.query.subcategory || ''));
    if (req.query.download === '1') {
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${tpl.filename}"`)
        .send(tpl.csv);
    }
    return tpl;
  });

  app.get('/plans', async () => {
    const plans = await SubscriptionPlan.find({ isActive: true }).sort({ monthlyPricePaise: 1, displayOrder: 1 });
    return { plans };
  });

  app.get(
    '/dashboard',
    { preHandler: requirePermission('dashboard.view') },
    async (req) => {
      const businessId = req.businessId;
      const period = String(req.query.period || 'month').toLowerCase();
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      const next7Days = new Date(endOfDay.getTime() + 7 * 24 * 60 * 60 * 1000);

      let since = startOfMonth;
      if (period === 'today') {
        since = startOfDay;
      } else if (period === 'week') {
        since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      } else if (period === 'year') {
        since = new Date(now.getFullYear(), 0, 1);
      } else if (period === 'all') {
        since = null;
      }

      const [
        activeEquipment,
        assets,
        activeBookingsList,
        quotationsCount,
        periodBookingsCount,
        todayBookingsCount,
        todayReturnsDue,
        overdueCount,
        unpaidBookings,
        periodPayments,
        recentBookings,
        upcomingBookings,
        dueAlerts,
        openMaintenance,
        subDoc,
        periodMaintenanceRecords,
        periodChargeBookings,
        periodSalaries,
        periodExpenses,
      ] = await Promise.all([
        Equipment.find({ businessId, status: 'active' }).select('name categorySlug trackingType totalQuantity'),
        EquipmentAsset.find({ businessId }).select('equipmentId status'),
        Booking.find({ businessId, status: { $in: ['confirmed', 'dispatched', 'active'] } }).select('items status startDate'),
        Booking.countDocuments({ businessId, status: 'quotation' }),
        Booking.countDocuments({
          businessId,
          status: { $nin: ['cancelled', 'quotation'] },
          ...(since ? { createdAt: { $gte: since } } : {}),
        }),
        Booking.countDocuments({
          businessId,
          status: { $nin: ['cancelled', 'quotation'] },
          createdAt: { $gte: startOfDay },
        }),
        Booking.countDocuments({
          businessId,
          status: { $in: ['dispatched', 'active'] },
          endDate: { $gte: startOfDay, $lte: endOfDay },
        }),
        Booking.countDocuments({
          businessId,
          status: { $in: ['dispatched', 'active'] },
          endDate: { $lt: startOfDay },
        }),
        Booking.find({
          businessId,
          status: { $nin: ['cancelled', 'quotation'] },
          'pricing.balancePaise': { $gt: 0 },
        }).select('pricing.balancePaise'),
        Payment.find({
          businessId,
          paymentType: { $nin: ['deposit', 'deposit_refund'] },
          ...(since ? { paidAt: { $gte: since } } : {}),
        }).select('amountPaise paidAt'),
        Booking.find({
          businessId,
          ...(since ? { createdAt: { $gte: since } } : {}),
        })
          .sort({ createdAt: -1 })
          .limit(8)
          .select('bookingNumber customerName customerPhone status startDate endDate createdAt pricing items'),
        Booking.find({
          businessId,
          status: 'confirmed',
          startDate: { $gte: startOfDay, $lte: next7Days },
        })
          .sort({ startDate: 1 })
          .limit(6)
          .select('bookingNumber customerName customerPhone status startDate endDate items'),
        Booking.find({
          businessId,
          status: { $in: ['dispatched', 'active'] },
          endDate: { $lte: endOfDay },
        })
          .sort({ endDate: 1 })
          .limit(6)
          .select('bookingNumber customerName customerPhone status startDate endDate items pricing'),
        MaintenanceRecord.find({
          businessId,
          status: { $ne: 'completed' },
          assetId: { $exists: false },
        }).select('equipmentId quantity returnedQuantity'),
        Subscription.findOne({ businessId }).populate('planId', 'name'),
        MaintenanceRecord.find({
          businessId,
          ...(since ? { scheduledDate: { $gte: since } } : {}),
        }).select('costPaise'),
        Booking.find({
          businessId,
          status: { $nin: ['cancelled', 'quotation'] },
          ...(since
            ? {
                $or: [
                  { createdAt: { $gte: since } },
                  { startDate: { $gte: since } },
                  { 'returnInfo.returnedAt': { $gte: since } },
                ],
              }
            : {}),
        }).select('additionalCharges'),
        StaffSalary.find({
          businessId,
          ...(since ? { paidDate: { $gte: since } } : {}),
        }).select('amountPaise'),
        Expense.find({
          businessId,
          ...(since ? { expenseDate: { $gte: since } } : {}),
        }).select('amountPaise category staffId staffName'),
      ]);

      const assetCounts = {
        available: 0,
        reserved: 0,
        rented: 0,
        maintenance: 0,
        inactive: 0,
      };
      const assetsByEquipment = new Map();
      for (const a of assets) {
        const eqKey = String(a.equipmentId);
        if (!assetsByEquipment.has(eqKey)) {
          assetsByEquipment.set(eqKey, { total: 0, available: 0, reserved: 0, rented: 0, maintenance: 0, inactive: 0 });
        }
        const entry = assetsByEquipment.get(eqKey);
        entry.total += 1;

        if (a.status === 'available') {
          assetCounts.available += 1;
          entry.available += 1;
        } else if (['dispatched', 'rented'].includes(a.status)) {
          assetCounts.rented += 1;
          entry.rented += 1;
        } else if (a.status === 'reserved') {
          assetCounts.reserved += 1;
          entry.reserved += 1;
        } else if (a.status === 'maintenance') {
          assetCounts.maintenance += 1;
          entry.maintenance += 1;
        } else if (a.status === 'inactive') {
          assetCounts.inactive += 1;
          entry.inactive += 1;
        }
      }

      // Include quantity-based stock in total/available counts and build per-equipment breakdown
      let qtyTotal = 0;
      const qtyEquipIds = new Set();
      const qtyBookedByEquip = new Map();
      for (const eq of activeEquipment) {
        if (eq.trackingType === 'quantity') {
          qtyTotal += eq.totalQuantity || 0;
          qtyEquipIds.add(String(eq._id));
        }
      }
      let qtyRented = 0;
      let qtyReservedToday = 0;
      const qtyReservedByEquip = new Map();
      for (const b of activeBookingsList) {
        const isDispatched = ['dispatched', 'active'].includes(b.status);
        const isReservedToday = b.status === 'confirmed' && b.startDate && new Date(b.startDate) <= endOfDay;
        if (!isDispatched && !isReservedToday) continue;
        for (const line of b.items || []) {
          const eqKey = String(line.equipmentId);
          if (qtyEquipIds.has(eqKey)) {
            const q = Math.max(0, (line.quantity || 1) - (line.returnedQuantity || 0));
            if (isDispatched) {
              qtyRented += q;
              qtyBookedByEquip.set(eqKey, (qtyBookedByEquip.get(eqKey) || 0) + q);
            } else {
              qtyReservedToday += q;
              qtyReservedByEquip.set(eqKey, (qtyReservedByEquip.get(eqKey) || 0) + q);
            }
          }
        }
      }

      const qtyMaintByEquip = new Map();
      let totalQtyMaint = 0;
      for (const m of openMaintenance || []) {
        const k = String(m.equipmentId);
        const q = Math.max(0, Number(m.quantity || 1) - Number(m.returnedQuantity || 0));
        qtyMaintByEquip.set(k, (qtyMaintByEquip.get(k) || 0) + q);
        totalQtyMaint += q;
      }

      const equipmentBreakdown = activeEquipment
        .map((eq) => {
          const eqKey = String(eq._id);
          if (eq.trackingType === 'quantity') {
            const maint = qtyMaintByEquip.get(eqKey) || 0;
            const availTotal = eq.totalQuantity || 0;
            const rented = qtyBookedByEquip.get(eqKey) || 0;
            const reserved = qtyReservedByEquip.get(eqKey) || 0;
            const available = Math.max(0, availTotal - rented - reserved);
            return {
              _id: eq._id,
              name: eq.name,
              categorySlug: eq.categorySlug,
              trackingType: eq.trackingType,
              total: availTotal + maint,
              available,
              rented,
              reserved,
              maintenance: maint,
              inactive: 0,
            };
          }
          const aStats = assetsByEquipment.get(eqKey) || {
            total: 0,
            available: 0,
            reserved: 0,
            rented: 0,
            maintenance: 0,
          };
          return {
            _id: eq._id,
            name: eq.name,
            categorySlug: eq.categorySlug,
            trackingType: eq.trackingType,
            ...aStats,
          };
        })
        .sort((a, b) => b.rented - a.rented || b.total - a.total || a.name.localeCompare(b.name));

      const totalAssets = assets.length + qtyTotal + totalQtyMaint;
      const availableAssets = assetCounts.available + Math.max(0, qtyTotal - qtyRented - qtyReservedToday);

      const outstandingPaise = unpaidBookings.reduce(
        (acc, b) => acc + (b.pricing?.balancePaise || 0),
        0
      );
      let periodRevenuePaise = 0;
      let todayRevenuePaise = 0;
      for (const p of periodPayments) {
        const amt = p.amountPaise || 0;
        periodRevenuePaise += amt;
        if (p.paidAt && new Date(p.paidAt) >= startOfDay) {
          todayRevenuePaise += amt;
        }
      }

      const maintenanceCostPaise = periodMaintenanceRecords.reduce((acc, m) => acc + (m.costPaise || 0), 0);
      // Top booking charges only increase customer bill; actual staff payouts are recorded in Expenses/Salaries
      const staffBookingPayoutPaise = periodExpenses.reduce(
        (acc, e) => acc + (e.category === 'staff' || e.staffId ? (e.amountPaise || 0) : 0),
        0
      );
      const staffSalaryPaise = periodSalaries.reduce((acc, s) => acc + (s.amountPaise || 0), 0);
      const staffTotalPaidPaise = staffBookingPayoutPaise + staffSalaryPaise;
      const expensesCostPaise = periodExpenses.reduce((acc, e) => acc + (e.amountPaise || 0), 0);
      // staffBookingPayoutPaise is already included inside expensesCostPaise (no double deduction)
      const netProfitPaise = periodRevenuePaise - maintenanceCostPaise - staffSalaryPaise - expensesCostPaise;

      let subscriptionSummary = null;
      if (subDoc) {
        if (subDoc.renewalDate && new Date(subDoc.renewalDate) < new Date() && !['cancelled', 'expired', 'suspended'].includes(subDoc.status)) {
          subDoc.status = 'expired';
          await subDoc.save();
        }
        const daysLeft = subDoc.renewalDate
          ? Math.max(0, Math.ceil((new Date(subDoc.renewalDate).getTime() - Date.now()) / 86400000))
          : 0;
        subscriptionSummary = {
          status: subDoc.status,
          renewalDate: subDoc.renewalDate,
          daysLeft,
          planName: subDoc.planId?.name || 'Plan',
          billingCycle: subDoc.billingCycle,
        };
        const milestone =
          subDoc.status === 'expired'
            ? 'expired'
            : !['cancelled', 'suspended'].includes(subDoc.status) && [7, 3, 1].includes(daysLeft)
            ? `${daysLeft}d`
            : null;
        if (milestone) {
          const milestoneKey = `${subDoc._id}_${new Date(subDoc.renewalDate).toISOString().slice(0, 10)}_${milestone}`;
          const alreadySent = await Notification.findOne({
            scope: 'tenant',
            businessId,
            type: 'subscription_renewal',
            'meta.milestoneKey': milestoneKey,
          }).select('_id');
          if (!alreadySent) {
            await createTenantNotification({
              businessId,
              title: milestone === 'expired' ? 'Subscription Expired' : `Subscription Expires in ${daysLeft} Day${daysLeft === 1 ? '' : 's'}`,
              body:
                milestone === 'expired'
                  ? `Your ${subscriptionSummary.planName} plan has expired. Renew in More → Subscription to continue creating bookings.`
                  : `Your ${subscriptionSummary.planName} plan expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}. Renew now to avoid interruption.`,
              type: 'subscription_renewal',
              meta: { subscriptionId: String(subDoc._id), status: subDoc.status, milestoneKey },
            });
          }
        }
      }

      return {
        stats: {
          totalEquipment: activeEquipment.length,
          totalAssets,
          availableAssets,
          reservedAssets: assetCounts.reserved + qtyReservedToday,
          rentedAssets: assetCounts.rented + qtyRented,
          maintenanceAssets: assetCounts.maintenance + totalQtyMaint,
          inactiveAssets: assetCounts.inactive,
          activeBookings: activeBookingsList.filter((b) => ['dispatched', 'active'].includes(b.status)).length,
          quotationsCount,
          periodBookingsCount,
          todayBookingsCount,
          todayReturnsDue,
          overdueCount,
          outstandingPaise,
          periodRevenuePaise,
          monthlyRevenuePaise: periodRevenuePaise,
          todayRevenuePaise,
          maintenanceCostPaise,
          expensesCostPaise,
          staffBookingPayoutPaise,
          staffSalaryPaise,
          staffTotalPaidPaise,
          netProfitPaise,
        },
        equipmentBreakdown,
        upcomingBookings,
        dueAlerts,
        recentBookings,
        subscription: subscriptionSummary,
      };
    }
  );

  app.get('/notifications', { preHandler: requirePermission('dashboard.view') }, async (req) => {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ scope: 'tenant', businessId: req.businessId })
        .sort({ createdAt: -1 })
        .limit(30),
      Notification.countDocuments({ scope: 'tenant', businessId: req.businessId, isRead: false }),
    ]);
    return { notifications, unreadCount };
  });

  app.post('/notifications/read-all', { preHandler: requirePermission('dashboard.view') }, async (req) => {
    await Notification.updateMany(
      { scope: 'tenant', businessId: req.businessId, isRead: false },
      { $set: { isRead: true } }
    );
    return { ok: true };
  });

  app.post('/notifications/:id/read', { preHandler: requirePermission('dashboard.view') }, async (req) => {
    await Notification.updateOne(
      { _id: req.params.id, scope: 'tenant', businessId: req.businessId },
      { $set: { isRead: true } }
    );
    return { ok: true };
  });
}

