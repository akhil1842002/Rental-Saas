import { Linking } from 'react-native';

export function formatINR(paise = 0) {
  const rupees = Math.round((Number(paise) || 0) / 100);
  return `₹${rupees.toLocaleString('en-IN')}`;
}

export function formatDate(value) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value) {
  if (!value) return '-';
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function sanitizeIndianPhone(val) {
  let digits = String(val || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function isValidIndianPhone(val) {
  return /^[6-9]\d{9}$/.test(sanitizeIndianPhone(val));
}

function buildBookingInvoiceLines(booking, businessName = 'RentFlow Rental', bold = true) {
  const b = (s) => (bold ? `*${s}*` : s);
  const p = booking.pricing || {};
  const isHourly = (booking.items || []).some((it) => it.rentalUnit === 'hour');
  const isFixedOnly =
    (booking.items || []).length > 0 &&
    (booking.items || []).every((it) => it.rentalUnit === 'fixed');
  const periodStr = isFixedOnly
    ? formatDate(booking.startDate)
    : isHourly
      ? `${formatDateTime(booking.startDate)} → ${formatDateTime(booking.endDate)}`
      : `${formatDate(booking.startDate)} → ${formatDate(booking.endDate)}`;

  const itemsText = (booking.items || [])
    .map((i) => {
      const unitStr =
        i.rentalUnit === 'fixed'
          ? 'Load / Fixed'
          : `${i.duration} ${i.rentalUnit}${i.duration > 1 ? 's' : ''}`;
      return `• ${i.equipmentName}${i.assetCode ? ` (${i.assetCode})` : ''} × ${i.quantity} (${unitStr}) — ${formatINR(i.lineTotalPaise)}`;
    })
    .join('\n');

  const extraLines = (booking.additionalCharges || []).map(
    (c) => `+ ${c.label}: ${formatINR(c.amountPaise)}`
  );

  return [
    b(businessName),
    `Invoice / Booking: ${b(booking.bookingNumber)}`,
    `Customer: ${booking.customerName}`,
    `Period: ${periodStr}`,
    '',
    itemsText,
    ...(p.deliveryChargePaise > 0 ? [`+ Delivery: ${formatINR(p.deliveryChargePaise)}`] : []),
    ...(p.operatorChargePaise > 0 ? [`+ Operator: ${formatINR(p.operatorChargePaise)}`] : []),
    ...extraLines,
    ...(booking.returnInfo?.damageChargePaise > 0 ? [`+ Damage: ${formatINR(booking.returnInfo.damageChargePaise)}`] : []),
    ...(booking.returnInfo?.lateFeePaise > 0 ? [`+ Late Fee: ${formatINR(booking.returnInfo.lateFeePaise)}`] : []),
    ...(p.discountPaise > 0 ? [`Discount: -${formatINR(p.discountPaise)}`] : []),
    ...(p.taxPaise > 0 ? [`GST/Tax: ${formatINR(p.taxPaise)}`] : []),
    '',
    `Total Bill: ${b(formatINR(p.totalAmountPaise))}`,
    `Paid: ${formatINR(p.paidAmountPaise)}`,
    `Balance Due: ${b(formatINR(p.balancePaise))}`,
  ];
}

export function shareBookingOnWhatsApp(booking, businessName = 'RentFlow Rental') {
  const phone = String(booking.customerPhone || '').replace(/\D/g, '');
  const fullPhone = phone.length === 10 ? `91${phone}` : phone;
  const lines = buildBookingInvoiceLines(booking, businessName, true);
  const url = fullPhone
    ? `https://wa.me/${fullPhone}?text=${encodeURIComponent(lines.join('\n'))}`
    : `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  Linking.openURL(url).catch(() => {});
}

export function shareBookingBySms(booking, businessName = 'RentFlow Rental') {
  const phone = String(booking.customerPhone || '').replace(/\D/g, '');
  const fullPhone = phone.length === 10 ? `+91${phone}` : phone;
  const body = buildBookingInvoiceLines(booking, businessName, false).join('\n');
  const url = fullPhone
    ? `sms:${fullPhone}?body=${encodeURIComponent(body)}`
    : `sms:?body=${encodeURIComponent(body)}`;
  Linking.openURL(url).catch(() => {});
}

