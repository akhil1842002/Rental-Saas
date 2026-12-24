import { Booking } from '../models/Booking.js';
import { PlatformExpense } from '../models/PlatformExpense.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { User } from '../models/User.js';
import { Notification } from '../models/Notification.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export async function sendExpoPushNotifications(messages) {
  if (!messages.length) return;
  const chunkSize = 100;
  for (let i = 0; i < messages.length; i += chunkSize) {
    const chunk = messages.slice(i, i + chunkSize);
    try {
      await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });
    } catch (err) {
      console.error('Expo push send failed:', err.message);
    }
  }
}

async function getBusinessPushTokens(businessIds) {
  if (!businessIds.length) return new Map();
  const members = await BusinessMember.find({
    businessId: { $in: businessIds },
    status: 'active',
  }).select('businessId userId');

  const userIds = [...new Set(members.map((m) => String(m.userId)))];
  if (!userIds.length) return new Map();

  const users = await User.find({
    _id: { $in: userIds },
    status: 'active',
    expoPushTokens: { $exists: true, $not: { $size: 0 } },
  }).select('expoPushTokens');

  const tokensByUser = new Map(users.map((u) => [String(u._id), u.expoPushTokens || []]));
  const tokensByBiz = new Map();
  for (const m of members) {
    const bizKey = String(m.businessId);
    const uTokens = tokensByUser.get(String(m.userId)) || [];
    if (!tokensByBiz.has(bizKey)) tokensByBiz.set(bizKey, new Set());
    for (const tk of uTokens) tokensByBiz.get(bizKey).add(tk);
  }
  return tokensByBiz;
}

export async function notifyBusinessUsers(businessId, title, body, data = {}) {
  try {
    const tokensByBiz = await getBusinessPushTokens([businessId]);
    const tokens = tokensByBiz.get(String(businessId));
    if (!tokens || tokens.size === 0) return;
    const messages = [];
    for (const to of tokens) {
      messages.push({ to, sound: 'default', title, body, data });
    }
    await sendExpoPushNotifications(messages);
  } catch (err) {
    console.error('notifyBusinessUsers error:', err.message);
  }
}

export async function createPlatformNotification({ title, body, type = 'info', meta = {} }) {
  try {
    return await Notification.create({
      scope: 'platform',
      title,
      body,
      type,
      meta,
    });
  } catch (err) {
    console.error('createPlatformNotification error:', err.message);
    return null;
  }
}

export async function createTenantNotification({
  businessId,
  title,
  body,
  type = 'info',
  meta = {},
  push = true,
}) {
  try {
    const doc = await Notification.create({
      scope: 'tenant',
      businessId,
      title,
      body,
      type,
      meta,
    });
    if (push && businessId) {
      await notifyBusinessUsers(businessId, title, body, { type, ...meta });
    }
    return doc;
  } catch (err) {
    console.error('createTenantNotification error:', err.message);
    return null;
  }
}

export async function runBookingRemindersJob() {
  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const endOfTomorrow = new Date(endOfToday.getTime() + 24 * 60 * 60 * 1000);

  const [upcomingPickups, dueTodayReturns, overdueReturns] = await Promise.all([
    Booking.find({
      status: 'confirmed',
      startDate: { $gte: startOfToday, $lte: endOfTomorrow },
      'remindersSent.pickupDayKey': { $ne: todayKey },
    }).select('businessId bookingNumber customerName startDate items'),
    Booking.find({
      status: { $in: ['dispatched', 'active'] },
      endDate: { $gte: startOfToday, $lte: endOfToday },
      'remindersSent.returnDayKey': { $ne: todayKey },
    }).select('businessId bookingNumber customerName endDate items'),
    Booking.find({
      status: { $in: ['dispatched', 'active'] },
      endDate: { $lt: startOfToday },
      'remindersSent.overdueDayKey': { $ne: todayKey },
    }).select('businessId bookingNumber customerName endDate items'),
  ]);

  const allBizIds = [
    ...new Set([
      ...upcomingPickups.map((b) => String(b.businessId)),
      ...dueTodayReturns.map((b) => String(b.businessId)),
      ...overdueReturns.map((b) => String(b.businessId)),
    ]),
  ];
  if (!allBizIds.length) return;

  const tokensByBiz = await getBusinessPushTokens(allBizIds);
  const messages = [];

  const enqueue = (booking, title, body, type) => {
    const tokens = tokensByBiz.get(String(booking.businessId));
    if (!tokens || tokens.size === 0) return;
    for (const to of tokens) {
      messages.push({
        to,
        sound: 'default',
        title,
        body,
        data: { bookingId: String(booking._id), type },
      });
    }
  };

  for (const b of upcomingPickups) {
    const itemLabel = b.items?.[0]?.equipmentName || 'Equipment';
    const isToday = new Date(b.startDate) <= endOfToday;
    enqueue(
      b,
      isToday ? 'Pickup / Dispatch Today' : 'Upcoming Pickup Tomorrow',
      `${b.bookingNumber} • ${b.customerName} (${itemLabel})`,
      'pickup_reminder'
    );
  }
  for (const b of dueTodayReturns) {
    const itemLabel = b.items?.[0]?.equipmentName || 'Equipment';
    enqueue(
      b,
      'Return Due Today',
      `${b.bookingNumber} • ${b.customerName} (${itemLabel}) is due back today`,
      'return_due'
    );
  }
  for (const b of overdueReturns) {
    const itemLabel = b.items?.[0]?.equipmentName || 'Equipment';
    enqueue(
      b,
      'Overdue Return Alert',
      `${b.bookingNumber} • ${b.customerName} (${itemLabel}) is overdue for return`,
      'return_overdue'
    );
  }

  await sendExpoPushNotifications(messages);

  await Promise.all([
    upcomingPickups.length
      ? Booking.updateMany(
          { _id: { $in: upcomingPickups.map((b) => b._id) } },
          { $set: { 'remindersSent.pickupDayKey': todayKey } }
        )
      : null,
    dueTodayReturns.length
      ? Booking.updateMany(
          { _id: { $in: dueTodayReturns.map((b) => b._id) } },
          { $set: { 'remindersSent.returnDayKey': todayKey } }
        )
      : null,
    overdueReturns.length
      ? Booking.updateMany(
          { _id: { $in: overdueReturns.map((b) => b._id) } },
          { $set: { 'remindersSent.overdueDayKey': todayKey } }
        )
      : null,
  ]);
}

export async function runPlatformBillRemindersJob() {
  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const in3Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 23, 59, 59, 999);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const dueBills = await PlatformExpense.find({
    status: 'pending',
    dueDate: { $ne: null, $lte: in3Days },
    reminderDayKey: { $ne: todayKey },
  });

  for (const bill of dueBills) {
    const dueDt = new Date(bill.dueDate);
    const isOverdue = dueDt < startOfToday;
    const isToday = dueDt.toISOString().slice(0, 10) === todayKey;
    const rupees = Math.round((bill.amountPaise || 0) / 100);
    await createPlatformNotification({
      title: isOverdue
        ? `Overdue Server/Platform Bill: ${bill.title}`
        : isToday
        ? `Bill Due Today: ${bill.title}`
        : `Upcoming Bill Due: ${bill.title}`,
      body: `₹${rupees.toLocaleString('en-IN')} due on ${dueDt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}. Mark paid in Subscription Reports.`,
      type: 'platform_bill_due',
      meta: { expenseId: String(bill._id), category: bill.category },
    });
    bill.reminderDayKey = todayKey;
    await bill.save();
  }
}

