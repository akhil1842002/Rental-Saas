import { Booking } from '../models/Booking.js';
import { Customer } from '../models/Customer.js';
import { Equipment } from '../models/Equipment.js';
import { MaintenanceRecord } from '../models/MaintenanceRecord.js';
import { Expense } from '../models/Expense.js';
import { Payment } from '../models/Payment.js';
import { StaffSalary } from '../models/StaffSalary.js';
import { requirePermission } from '../middleware/auth.js';
import { assertPlanFeature } from '../utils/planLimits.js';
import {
  addIstDays,
  endOfIstDay,
  formatIstDate,
  getIstDayKey,
  getIstMonthKey,
  parseIstDateEnd,
  parseIstDateStart,
  startOfIstDay,
  startOfIstMonth,
  startOfIstYear,
} from '../utils/timezone.js';

function resolveRange({ period = 'month', fromDate, toDate, clientDate }) {
  const ref = clientDate ? new Date(`${clientDate}T12:00:00.000+05:30`) : new Date();
  if (fromDate || toDate) {
    const start = fromDate ? parseIstDateStart(fromDate) : new Date(0);
    const end = toDate ? parseIstDateEnd(toDate) : endOfIstDay(ref);
    return { start, end };
  }
  const end = endOfIstDay(ref);
  if (period === 'today') {
    return { start: startOfIstDay(ref), end };
  }
  if (period === 'week') {
    return { start: addIstDays(ref, -6), end };
  }
  if (period === 'month') {
    return { start: startOfIstMonth(ref), end };
  }
  if (period === 'year') {
    return { start: startOfIstYear(ref), end };
  }
  return { start: null, end: null };
}

function getBookingFeeTotals(b) {
  const prs = Array.isArray(b.partialReturns) ? b.partialReturns : [];
  if (prs.length > 0) {
    const prDamage = prs.reduce((sum, r) => sum + (r.damageChargePaise || 0), 0);
    const prLate = prs.reduce((sum, r) => sum + (r.lateFeePaise || 0), 0);
    return {
      damage: Math.max(prDamage, b.returnInfo?.damageChargePaise || 0),
      late: Math.max(prLate, b.returnInfo?.lateFeePaise || 0),
    };
  }
  return {
    damage: b.returnInfo?.damageChargePaise || 0,
    late: b.returnInfo?.lateFeePaise || 0,
  };
}

export async function reportsRoutes(app) {
  app.get('/reports/summary', { preHandler: requirePermission('reports.view') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'reports', label: 'Advanced reports' });
    const businessId = req.businessId;
    const { period = 'month', fromDate, toDate, clientDate } = req.query || {};
    const { start, end } = resolveRange({ period, fromDate, toDate, clientDate });
    const dateFilter = (field) => (start && end ? { [field]: { $gte: start, $lte: end } } : {});
    const bookingDateFilter =
      start && end
        ? {
            $or: [
              { createdAt: { $gte: start, $lte: end } },
              { startDate: { $gte: start, $lte: end } },
              { 'returnInfo.returnedAt': { $gte: start, $lte: end } },
            ],
          }
        : {};

    const [allBookings, payments, equipmentList, customers, maintenance, staffSalaries, expenses] = await Promise.all([
      Booking.find({
        businessId,
        ...bookingDateFilter,
      }).select('customerId customerName customerPhone status startDate endDate pricing returnInfo partialReturns additionalCharges items createdAt'),
      Payment.find({
        businessId,
        paymentType: { $nin: ['deposit', 'deposit_refund'] },
        ...dateFilter('paidAt'),
      }).select('amountPaise method paymentType paidAt createdAt'),
      Equipment.find({ businessId, status: 'active' }).select('name categorySlug'),
      Customer.find({ businessId }).sort({ totalBookings: -1 }).limit(20).select('name phone totalBookings outstandingPaise'),
      MaintenanceRecord.find({
        businessId,
        ...dateFilter('scheduledDate'),
      }).select('equipmentId title costPaise status scheduledDate createdAt'),
      StaffSalary.find({
        businessId,
        ...dateFilter('paidDate'),
      }).select('staffId staffName amountPaise paidDate payoutType note createdAt'),
      Expense.find({
        businessId,
        ...dateFilter('expenseDate'),
      }).select('category staffId staffName title amountPaise expenseDate createdAt'),
    ]);

    const now = new Date();
    const startOfToday = startOfIstDay(now);
    const quotationsCount = allBookings.filter((b) => b.status === 'quotation').length;
    const bookings = allBookings.filter((b) => b.status !== 'quotation');
    const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
    const overdueCount = activeBookings.filter(
      (b) => ['dispatched', 'active'].includes(b.status) && b.endDate && new Date(b.endDate) < startOfToday
    ).length;

    const totalRevenuePaise = activeBookings.reduce((acc, b) => acc + (b.pricing?.totalAmountPaise || 0), 0);
    const pendingPaise = activeBookings.reduce((acc, b) => acc + (b.pricing?.balancePaise || 0), 0);
    const discountPaise = activeBookings.reduce((acc, b) => acc + (b.pricing?.discountPaise || 0), 0);
    const grossTotalPaise = totalRevenuePaise + discountPaise;
    const damageChargesPaise = activeBookings.reduce((acc, b) => acc + getBookingFeeTotals(b).damage, 0);
    const lateChargesPaise = activeBookings.reduce((acc, b) => acc + getBookingFeeTotals(b).late, 0);
    const extraChargesPaise = activeBookings.reduce((acc, b) => acc + (b.pricing?.extraChargesPaise || 0), 0);

    const collectedPaise = payments
      .filter((p) => p.paymentType !== 'deposit' && p.paymentType !== 'deposit_refund')
      .reduce(
        (acc, p) => acc + (p.paymentType === 'rental_refund' ? -(p.amountPaise || 0) : (p.amountPaise || 0)),
        0
      );
    const maintenanceCostPaise = maintenance.reduce((acc, m) => acc + (m.costPaise || 0), 0);

    const byMethod = { upi: 0, cash: 0, bank_transfer: 0, card: 0, other: 0 };
    for (const p of payments) {
      if (p.paymentType === 'deposit' || p.paymentType === 'deposit_refund') continue;
      const signedAmt = p.paymentType === 'rental_refund' ? -(p.amountPaise || 0) : (p.amountPaise || 0);
      byMethod[p.method] = (byMethod[p.method] || 0) + signedAmt;
    }

    const maintByEquip = new Map();
    for (const m of maintenance) {
      if (!m.equipmentId) continue;
      const key = String(m.equipmentId);
      maintByEquip.set(key, (maintByEquip.get(key) || 0) + (m.costPaise || 0));
    }

    const equipRevMap = new Map();
    const custMap = new Map();
    const staffMap = new Map();
    let staffChargesPaise = 0;

    for (const b of activeBookings) {
      const cKey = String(b.customerId || b.customerPhone || b.customerName);
      const cCur = custMap.get(cKey) || {
        name: b.customerName || 'Customer',
        phone: b.customerPhone || '',
        bookingsCount: 0,
        billedPaise: 0,
        paidPaise: 0,
        duePaise: 0,
      };
      cCur.bookingsCount += 1;
      cCur.billedPaise += b.pricing?.totalAmountPaise || 0;
      cCur.paidPaise += b.pricing?.paidAmountPaise || 0;
      cCur.duePaise += b.pricing?.balancePaise || 0;
      custMap.set(cKey, cCur);

      for (const ch of b.additionalCharges || []) {
        if (ch.staffId || ch.staffName) {
          const billedPaise = ch.amountPaise || 0;
          const sKey = String(ch.staffId || ch.staffName);
          const sCur = staffMap.get(sKey) || {
            staffName: ch.staffName || 'Staff',
            bookingsCount: 0,
            bookingPaise: 0,
            customerBilledPaise: 0,
            salaryCount: 0,
            salaryPaise: 0,
            totalPaise: 0,
          };
          sCur.customerBilledPaise += billedPaise;
          staffMap.set(sKey, sCur);
        }
      }

      const sumLines = (b.items || []).reduce((acc, it) => acc + (it.lineTotalPaise || 0), 0);
      const netRentalForEquip =
        b.pricing?.totalAmountPaise != null && b.pricing.totalAmountPaise < sumLines
          ? b.pricing.totalAmountPaise
          : Math.max(0, sumLines - (b.pricing?.discountPaise || 0));
      const equipScale = sumLines > 0 ? netRentalForEquip / sumLines : 1;
      const paidRatio =
        (b.pricing?.totalAmountPaise || 0) > 0
          ? Math.min(1, (b.pricing?.paidAmountPaise || 0) / b.pricing.totalAmountPaise)
          : 0;

      for (const item of b.items || []) {
        const key = String(item.equipmentId);
        const cur = equipRevMap.get(key) || {
          name: item.equipmentName,
          bookings: 0,
          completedBookings: 0,
          activeBookings: 0,
          totalQuantity: 0,
          totalDuration: 0,
          rentalUnit: item.rentalUnit || 'day',
          grossRevenuePaise: 0,
          discountPaise: 0,
          revenuePaise: 0,
          collectedPaise: 0,
          pendingPaise: 0,
          maintenanceCostPaise: maintByEquip.get(key) || 0,
          netProfitPaise: 0,
        };
        const lineGross = item.lineTotalPaise || 0;
        const lineBilled = Math.round(lineGross * equipScale);
        const lineDiscount = Math.max(0, lineGross - lineBilled);
        const lineCollected = Math.round(lineBilled * paidRatio);
        const linePending = Math.max(0, lineBilled - lineCollected);

        cur.bookings += 1;
        if (b.status === 'completed') cur.completedBookings += 1;
        else cur.activeBookings += 1;
        cur.totalQuantity += item.quantity || 1;
        cur.totalDuration = Math.round((cur.totalDuration + (item.duration || 0)) * 100) / 100;
        cur.grossRevenuePaise += lineGross;
        cur.discountPaise += lineDiscount;
        cur.revenuePaise += lineBilled;
        cur.collectedPaise += lineCollected;
        cur.pendingPaise += linePending;
        cur.netProfitPaise = cur.revenuePaise - cur.maintenanceCostPaise;
        equipRevMap.set(key, cur);
      }
    }

    let staffSalariesPaise = 0;
    for (const s of staffSalaries) {
      const sKey = String(s.staffId || s.staffName);
      const sCur = staffMap.get(sKey) || {
        staffName: s.staffName || 'Staff',
        bookingsCount: 0,
        bookingPaise: 0,
        customerBilledPaise: 0,
        salaryCount: 0,
        salaryPaise: 0,
        totalPaise: 0,
      };
      sCur.salaryCount += 1;
      sCur.salaryPaise += s.amountPaise || 0;
      sCur.totalPaise += s.amountPaise || 0;
      staffMap.set(sKey, sCur);
      staffSalariesPaise += s.amountPaise || 0;
    }

    // Staff payouts from Booking Expenses (no double deduction with additionalCharges)
    for (const ex of expenses) {
      if (ex.staffId || ex.category === 'staff') {
        const sKey = String(ex.staffId || ex.staffName || ex.title || 'Staff');
        const sCur = staffMap.get(sKey) || {
          staffName: ex.staffName || ex.title || 'Staff',
          bookingsCount: 0,
          bookingPaise: 0,
          customerBilledPaise: 0,
          salaryCount: 0,
          salaryPaise: 0,
          totalPaise: 0,
        };
        sCur.bookingsCount += 1;
        sCur.bookingPaise += ex.amountPaise || 0;
        sCur.totalPaise += ex.amountPaise || 0;
        staffMap.set(sKey, sCur);
        staffChargesPaise += ex.amountPaise || 0;
      }
    }

    const expensesCostPaise = expenses.reduce((acc, e) => acc + (e.amountPaise || 0), 0);
    // staffChargesPaise from expenses is already included inside expensesCostPaise
    const netProfitPaise = collectedPaise - maintenanceCostPaise - staffSalariesPaise - expensesCostPaise;
    const spanDays = start && end ? Math.ceil((end.getTime() - start.getTime()) / 86400000) : 365;
    const byMonth = period === 'year' || period === 'all' || spanDays > 45;
    const bucketMap = new Map();
    const getBucket = (dt) => {
      const d = new Date(dt || Date.now());
      const key = byMonth ? getIstMonthKey(d) : getIstDayKey(d);
      if (!bucketMap.has(key)) {
        const label = byMonth
          ? formatIstDate(d, { month: 'short', year: 'numeric' })
          : formatIstDate(d, { day: '2-digit', month: 'short', year: 'numeric' });
        bucketMap.set(key, { key, label, bookings: 0, billedPaise: 0, collectedPaise: 0, maintenancePaise: 0, expensesPaise: 0, staffPaise: 0, salaryPaise: 0, netPaise: 0 });
      }
      return bucketMap.get(key);
    };

    const inRange = (dt) => {
      if (!dt || !start || !end) return Boolean(dt);
      const t = new Date(dt).getTime();
      return t >= start.getTime() && t <= end.getTime();
    };
    for (const b of activeBookings) {
      const refDt = inRange(b.createdAt)
        ? b.createdAt
        : inRange(b.startDate)
          ? b.startDate
          : inRange(b.returnInfo?.returnedAt)
            ? b.returnInfo.returnedAt
            : b.createdAt;
      const row = getBucket(refDt);
      row.bookings += 1;
      row.billedPaise += b.pricing?.totalAmountPaise || 0;
    }
    for (const p of payments) {
      if (p.paymentType === 'deposit' || p.paymentType === 'deposit_refund') continue;
      const row = getBucket(p.paidAt || p.createdAt);
      row.collectedPaise += p.paymentType === 'rental_refund' ? -(p.amountPaise || 0) : (p.amountPaise || 0);
    }
    for (const m of maintenance) {
      const row = getBucket(m.scheduledDate || m.createdAt);
      row.maintenancePaise += m.costPaise || 0;
    }
    for (const s of staffSalaries) {
      const row = getBucket(s.paidDate || s.createdAt);
      row.salaryPaise += s.amountPaise || 0;
    }
    for (const ex of expenses) {
      const row = getBucket(ex.expenseDate || ex.createdAt);
      row.expensesPaise += ex.amountPaise || 0;
      if (ex.staffId || ex.category === 'staff') {
        row.staffPaise += ex.amountPaise || 0;
      }
    }
    const periodBreakdown = Array.from(bucketMap.values())
      .map((r) => ({ ...r, netPaise: r.collectedPaise - r.maintenancePaise - r.expensesPaise - r.salaryPaise }))
      .sort((a, b) => b.key.localeCompare(a.key));

    return {
      summary: {
        totalBookings: bookings.length,
        activeBookings: bookings.filter((b) => ['confirmed', 'dispatched', 'active'].includes(b.status)).length,
        completedBookings: bookings.filter((b) => b.status === 'completed').length,
        cancelledBookings: bookings.filter((b) => b.status === 'cancelled').length,
        quotationsCount,
        overdueCount,
        grossTotalPaise,
        totalRevenuePaise,
        collectedPaise,
        pendingPaise,
        discountPaise,
        damageChargesPaise,
        lateChargesPaise,
        extraChargesPaise,
        staffChargesPaise,
        staffSalariesPaise,
        maintenanceCostPaise,
        expensesCostPaise,
        netProfitPaise,
        activeEquipmentCount: equipmentList.length,
      },
      paymentMethods: byMethod,
      periodBreakdown,
      equipmentUtilization: Array.from(equipRevMap.values()).sort((a, b) => b.revenuePaise - a.revenuePaise),
      customerBreakdown: Array.from(custMap.values()).sort((a, b) => b.paidPaise - a.paidPaise),
      staffPayouts: Array.from(staffMap.values()).sort((a, b) => b.totalPaise - a.totalPaise),
      maintenanceRecords: maintenance.slice(0, 20),
      topCustomers: customers,
    };
  });
}
