import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { formatDate, formatINR } from './format';

export function buildBookingInvoiceHtml(booking, businessName = 'RentFlow Rental') {
  const p = booking.pricing || {};
  const ri = booking.returnInfo || {};
  const itemsRows = (booking.items || [])
    .map(
      (i) =>
        `<tr>
          <td>${i.equipmentName}${i.assetCode ? ` (${i.assetCode})` : ''}</td>
          <td style="text-align:center">${i.quantity}</td>
          <td style="text-align:center">${i.duration} ${i.rentalUnit}</td>
          <td style="text-align:right">${formatINR(i.lineTotalPaise)}</td>
        </tr>`
    )
    .join('');

  const extraRows = (booking.additionalCharges || [])
    .map(
      (c) =>
        `<tr><td colspan="3">+ ${c.label}</td><td style="text-align:right">${formatINR(c.amountPaise)}</td></tr>`
    )
    .join('');

  const html = `
    <html>
      <body style="font-family: Arial, sans-serif; padding: 24px; color: #0F172A;">
        <h2 style="margin: 0; color: #4F46E5;">${businessName}</h2>
        <p style="margin: 4px 0 16px; color: #64748B;">Rental Invoice • ${booking.bookingNumber}</p>
        <p><strong>Customer:</strong> ${booking.customerName} (${booking.customerPhone})</p>
        <p><strong>Rental Period:</strong> ${formatDate(booking.startDate)} → ${formatDate(booking.endDate)}</p>
        <table style="width:100%; border-collapse: collapse; margin-top: 16px;" border="1" cellpadding="8">
          <thead style="background:#EEF2FF;">
            <tr><th align="left">Item</th><th>Qty</th><th>Duration</th><th align="right">Amount</th></tr>
          </thead>
          <tbody>
            ${itemsRows}
            ${extraRows}
            ${p.taxPaise > 0 ? `<tr><td colspan="3">GST / Tax</td><td style="text-align:right">${formatINR(p.taxPaise)}</td></tr>` : ''}
            ${ri.damageChargePaise > 0 ? `<tr><td colspan="3">Damage Charge</td><td style="text-align:right">${formatINR(ri.damageChargePaise)}</td></tr>` : ''}
            ${ri.lateFeePaise > 0 ? `<tr><td colspan="3">Late Fee</td><td style="text-align:right">${formatINR(ri.lateFeePaise)}</td></tr>` : ''}
          </tbody>
        </table>
        <div style="margin-top: 16px; text-align: right;">
          <p><strong>Total Bill:</strong> ${formatINR(p.totalAmountPaise)}</p>
          <p><strong>Paid:</strong> ${formatINR(p.paidAmountPaise)}</p>
          <p><strong>Security Deposit Held:</strong> ${formatINR(p.securityDepositPaise)}</p>
          ${ri.depositDeductedPaise > 0 ? `<p><strong>Deposit Deducted:</strong> ${formatINR(ri.depositDeductedPaise)}</p>` : ''}
          ${ri.depositRefundedPaise > 0 ? `<p><strong>Deposit Refunded:</strong> ${formatINR(ri.depositRefundedPaise)}</p>` : ''}
          <h3 style="color:#DC2626;">Balance Due: ${formatINR(p.balancePaise)}</h3>
        </div>
      </body>
    </html>
  `;
  return html;
}

export async function printBookingPdf(booking, businessName = 'RentFlow Rental') {
  const html = buildBookingInvoiceHtml(booking, businessName);
  await Print.printAsync({ html });
}

export async function shareBookingPdf(booking, businessName = 'RentFlow Rental') {
  const html = buildBookingInvoiceHtml(booking, businessName);
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${booking.bookingNumber} Invoice` });
  }
}

