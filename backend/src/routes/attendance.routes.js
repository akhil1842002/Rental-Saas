import { z } from 'zod';
import { StaffAttendance } from '../models/StaffAttendance.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { requireAnyPermission, requirePermission } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import { assertPlanFeature } from '../utils/planLimits.js';
import { getIstMonthKey } from '../utils/timezone.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

function isValidIsoDate(str) {
  if (!DATE_RE.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isValidYearMonth(str) {
  if (!MONTH_RE.test(str)) return false;
  const [, m] = str.split('-').map(Number);
  return m >= 1 && m <= 12;
}

const markSchema = z.object({
  staffId: z.string().min(1),
  staffName: z.string().optional().default(''),
  date: z.string().regex(DATE_RE, 'Use YYYY-MM-DD format').refine(isValidIsoDate, 'Invalid calendar date'),
  status: z.enum(['present', 'half_day', 'absent', 'off']),
  notes: z.string().max(300).optional().default(''),
});

export async function attendanceRoutes(app) {
  app.get('/attendance', { preHandler: requireAnyPermission(['attendance.view', 'attendance.manage']) }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'attendance', label: 'Staff attendance' });
    const date = String(req.query?.date || '').trim();
    if (!isValidIsoDate(date)) {
      throw new AppError('Invalid date format (use YYYY-MM-DD)', 400, 'INVALID_DATE');
    }
    const [records, members] = await Promise.all([
      StaffAttendance.find({
        businessId: req.businessId,
        date,
      }).lean(),
      BusinessMember.find({ businessId: req.businessId, status: 'active' })
        .populate('userId', 'name phone')
        .lean(),
    ]);
    const staff = members
      .filter((m) => !m.isOwner && !m.excludeFromBookingStaff)
      .map((m) => ({
        _id: m._id,
        name: m.userId?.name || 'Staff',
        phone: m.userId?.phone || '',
        status: m.status,
        isOwner: false,
        isSelf: String(m._id) === String(req.membership?._id),
        excludeFromBookingStaff: !!m.excludeFromBookingStaff,
        userId: { name: m.userId?.name || 'Staff', phone: m.userId?.phone || '' },
      }));
    return { date, records, staff };
  });

  app.post('/attendance', { preHandler: requirePermission('attendance.manage') }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'attendance', label: 'Staff attendance' });
    const body = markSchema.parse(req.body || {});
    const targetMember = await BusinessMember.findOne({ _id: body.staffId, businessId: req.businessId })
      .populate('userId', 'name')
      .lean();
    if (!targetMember) {
      throw new AppError('Staff member not found', 404, 'STAFF_NOT_FOUND');
    }
    if (targetMember.isOwner) {
      throw new AppError('Attendance is tracked for staff only, not the owner', 403, 'OWNER_ATTENDANCE_EXCLUDED');
    }
    if (!req.membership?.isOwner && String(targetMember._id) === String(req.membership?._id)) {
      throw new AppError('You cannot mark your own attendance', 403, 'SELF_ATTENDANCE_FORBIDDEN');
    }

    if (body.status === 'off') {
      await StaffAttendance.deleteOne({
        businessId: req.businessId,
        staffId: body.staffId,
        date: body.date,
      });
      return { cleared: true, staffId: body.staffId, date: body.date };
    }

    const staffName = body.staffName?.trim() || targetMember.userId?.name || 'Staff';

    const record = await StaffAttendance.findOneAndUpdate(
      { businessId: req.businessId, staffId: body.staffId, date: body.date },
      {
        $set: {
          staffName,
          status: body.status,
          notes: body.notes?.trim() || '',
          markedBy: req.user._id,
        },
      },
      { upsert: true, new: true }
    ).lean();

    return { record };
  });

  app.get('/attendance/summary', { preHandler: requireAnyPermission(['attendance.view', 'attendance.manage']) }, async (req) => {
    await assertPlanFeature({ businessId: req.businessId, feature: 'attendance', label: 'Staff attendance' });
    const fallbackMonth = getIstMonthKey();
    const month = String(req.query?.month || fallbackMonth).trim();
    if (!isValidYearMonth(month)) {
      throw new AppError('Invalid month format (use YYYY-MM)', 400, 'INVALID_MONTH');
    }

    const [members, records] = await Promise.all([
      BusinessMember.find({ businessId: req.businessId, status: 'active' })
        .populate('userId', 'name phone')
        .lean(),
      StaffAttendance.find({
        businessId: req.businessId,
        date: { $regex: `^${month}-` },
      })
        .sort({ date: -1 })
        .lean(),
    ]);

    const ownerIds = new Set(members.filter((m) => m.isOwner).map((m) => String(m._id)));
    const summaryMap = new Map();
    for (const m of members) {
      if (m.isOwner || m.excludeFromBookingStaff) continue;
      summaryMap.set(String(m._id), {
        staffId: String(m._id),
        staffName: m.userId?.name || 'Staff',
        phone: m.userId?.phone || '',
        presentDays: 0,
        halfDays: 0,
        absentDays: 0,
        totalWorked: 0,
        dates: [],
      });
    }

    for (const r of records) {
      const k = String(r.staffId);
      if (ownerIds.has(k)) continue;
      const cur = summaryMap.get(k) || {
        staffId: k,
        staffName: r.staffName || 'Staff',
        phone: '',
        presentDays: 0,
        halfDays: 0,
        absentDays: 0,
        totalWorked: 0,
        dates: [],
      };
      if (r.status === 'present') cur.presentDays += 1;
      else if (r.status === 'half_day') cur.halfDays += 1;
      else if (r.status === 'absent') cur.absentDays += 1;
      cur.totalWorked = Math.round((cur.presentDays + cur.halfDays * 0.5) * 10) / 10;
      cur.dates.push({ date: r.date, status: r.status, notes: r.notes || '' });
      summaryMap.set(k, cur);
    }

    const summary = Array.from(summaryMap.values()).sort(
      (a, b) => b.totalWorked - a.totalWorked || a.staffName.localeCompare(b.staffName)
    );

    return { month, summary };
  });
}

