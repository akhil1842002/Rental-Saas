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

export function shareBookingOnWhatsApp(booking, businessName = 'RentFlow Rental') {
  const phone = String(booking.customerPhone || '').replace(/\D/g, '');
  const fullPhone = phone.length === 10 ? `91${phone}` : phone;
  const itemsText = (booking.items || [])
    .map((i) => `• ${i.equipmentName}${i.assetCode ? ` (${i.assetCode})` : ''} × ${i.quantity}`)
    .join('\n');

  const msg = [
    `*${businessName}*`,
    `Booking: *${booking.bookingNumber}*`,
    `Customer: ${booking.customerName}`,
    itemsText,
    `Total: ${formatINR(booking.pricing?.totalAmountPaise)}`,
    `Paid: ${formatINR(booking.pricing?.paidAmountPaise)}`,
    `Balance: *${formatINR(booking.pricing?.balancePaise)}*`,
  ].join('\n');

  Linking.openURL(`https://wa.me/${fullPhone}?text=${encodeURIComponent(msg)}`);
}

