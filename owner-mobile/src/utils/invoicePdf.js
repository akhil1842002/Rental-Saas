import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { formatDate, formatDateTime, formatINR } from './format';

export function buildBookingInvoiceHtml(booking, businessOrName = 'RentFlow Rental', options = {}) {
  const biz = typeof businessOrName === 'object' && businessOrName !== null
    ? businessOrName
    : { name: businessOrName };
  const bizName = biz.name || 'RentFlow Rental';
  const bizAddress = [biz.address, biz.town, biz.district, biz.pinCode].filter(Boolean).join(', ');
  const p = booking.pricing || {};
  const ri = booking.returnInfo || {};
  const payments = Array.isArray(options.payments) ? options.payments : [];
  const invoiceNumber = options.invoice?.invoiceNumber || booking.bookingNumber;

  const itemsRows = (booking.items || [])
    .map(
      (i) =>
        `<tr>
          <td>${i.equipmentName}${i.assetCode ? ` (${i.assetCode})` : ''}</td>
          <td style="text-align:center">${i.quantity}</td>
          <td style="text-align:center">${i.duration} ${i.rentalUnit}</td>
          <td style="text-align:right">${formatINR(i.unitRatePaise || 0)}</td>
          <td style="text-align:right; font-weight:600;">${formatINR(i.lineTotalPaise)}</td>
        </tr>`
    )
    .join('');

  const extraRows = (booking.additionalCharges || [])
    .map(
      (c) =>
        `<tr><td colspan="4">+ ${c.label}</td><td style="text-align:right">${formatINR(c.amountPaise)}</td></tr>`
    )
    .join('');

  const paymentRows = payments
    .map(
      (pm) =>
        `<tr>
          <td>${formatDateTime(pm.paidAt || pm.createdAt)}</td>
          <td style="text-transform:uppercase">${String(pm.method || 'cash').replace('_', ' ')}</td>
          <td>${pm.transactionRef || '-'}</td>
          <td style="text-align:right; color:${pm.paymentType === 'deposit_refund' ? '#D97706' : '#16A34A'}; font-weight:600;">
            ${pm.paymentType === 'deposit_refund' ? '-' : ''}${formatINR(pm.amountPaise)}
          </td>
        </tr>`
    )
    .join('');

  const html = `
    <html>
      <body style="font-family: Arial, sans-serif; padding: 24px; color: #0F172A; font-size: 13px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom: 2px solid #4F46E5; padding-bottom: 12px; margin-bottom: 14px;">
          <div>
            <h2 style="margin: 0; color: #4F46E5;">${bizName}</h2>
            ${biz.phone ? `<p style="margin: 3px 0 0; color: #475569;">Phone: ${biz.phone}</p>` : ''}
            ${bizAddress ? `<p style="margin: 2px 0 0; color: #475569;">${bizAddress}</p>` : ''}
            ${biz.gstin ? `<p style="margin: 2px 0 0; color: #0F172A; font-weight:600;">GSTIN: ${biz.gstin}</p>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:16px; font-weight:800; color:#0F172A;">${booking.status === 'quotation' ? 'QUOTATION' : 'TAX / RENTAL INVOICE'}</div>
            <p style="margin: 4px 0 0; color: #475569;"><strong>No:</strong> ${invoiceNumber}</p>
            <p style="margin: 2px 0 0; color: #475569;"><strong>Booking:</strong> ${booking.bookingNumber}</p>
            <p style="margin: 2px 0 0; color: #475569;"><strong>Date:</strong> ${formatDate(booking.createdAt || booking.startDate)}</p>
          </div>
        </div>

        <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:10px 12px; margin-bottom:14px;">
          <p style="margin:0 0 4px;"><strong>Customer:</strong> ${booking.customerName} (${booking.customerPhone})</p>
          ${booking.siteLocation ? `<p style="margin:0 0 4px;"><strong>Site / Delivery Location:</strong> ${booking.siteLocation}</p>` : ''}
          <p style="margin:0;"><strong>Rental Period:</strong> ${formatDate(booking.startDate)} → ${formatDate(booking.endDate)}${ri.returnedAt ? ` &nbsp;|&nbsp; <strong>Returned:</strong> ${formatDate(ri.returnedAt)}` : ''}</p>
        </div>

        <table style="width:100%; border-collapse: collapse; margin-top: 8px;" border="1" bordercolor="#CBD5E1" cellpadding="7">
          <thead style="background:#EEF2FF;">
            <tr>
              <th align="left">Item</th>
              <th>Qty</th>
              <th>Duration</th>
              <th align="right">Rate</th>
              <th align="right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemsRows}
            ${p.deliveryChargePaise > 0 ? `<tr><td colspan="4">Delivery Charge</td><td style="text-align:right">${formatINR(p.deliveryChargePaise)}</td></tr>` : ''}
            ${p.operatorChargePaise > 0 ? `<tr><td colspan="4">Operator Charge</td><td style="text-align:right">${formatINR(p.operatorChargePaise)}</td></tr>` : ''}
            ${extraRows}
            ${p.taxPaise > 0 ? `<tr><td colspan="4">GST / Tax</td><td style="text-align:right">${formatINR(p.taxPaise)}</td></tr>` : ''}
            ${ri.damageChargePaise > 0 ? `<tr><td colspan="4" style="color:#DC2626;">Damage Charge</td><td style="text-align:right; color:#DC2626;">${formatINR(ri.damageChargePaise)}</td></tr>` : ''}
            ${ri.lateFeePaise > 0 ? `<tr><td colspan="4" style="color:#DC2626;">Late Fee</td><td style="text-align:right; color:#DC2626;">${formatINR(ri.lateFeePaise)}</td></tr>` : ''}
          </tbody>
        </table>

        <div style="margin-top: 14px; text-align: right; line-height: 1.6;">
          <div><strong>Total Bill:</strong> ${formatINR(p.totalAmountPaise)}</div>
          <div style="color:#16A34A;"><strong>Paid:</strong> ${formatINR(p.paidAmountPaise)}</div>
          <div><strong>Security Deposit Held:</strong> ${formatINR(p.securityDepositPaise)}</div>
          ${ri.depositDeductedPaise > 0 ? `<div style="color:#D97706;"><strong>Deposit Deducted:</strong> ${formatINR(ri.depositDeductedPaise)}</div>` : ''}
          ${ri.depositRefundedPaise > 0 ? `<div style="color:#0D9488;"><strong>Deposit Refunded:</strong> ${formatINR(ri.depositRefundedPaise)}</div>` : ''}
          <h3 style="margin:6px 0 0; color:${(p.balancePaise || 0) > 0 ? '#DC2626' : '#16A34A'};">
            Balance Due: ${formatINR(p.balancePaise)}
          </h3>
        </div>

        ${
          payments.length > 0
            ? `<div style="margin-top:16px;">
                <h4 style="margin:0 0 6px; color:#334155;">Payment History</h4>
                <table style="width:100%; border-collapse:collapse; font-size:12px;" border="1" bordercolor="#CBD5E1" cellpadding="6">
                  <thead style="background:#F8FAFC;">
                    <tr><th align="left">Date</th><th align="left">Method</th><th align="left">Ref</th><th align="right">Amount</th></tr>
                  </thead>
                  <tbody>${paymentRows}</tbody>
                </table>
              </div>`
            : ''
        }

        ${
          biz.settings?.termsAndConditions
            ? `<p style="margin-top:16px; font-size:11px; color:#64748B; border-top:1px solid #E2E8F0; padding-top:8px;"><strong>Terms:</strong> ${biz.settings.termsAndConditions}</p>`
            : `<p style="margin-top:18px; text-align:center; font-size:11px; color:#94A3B8;">Thank you for your business!</p>`
        }
      </body>
    </html>
  `;
  return html;
}

export async function printBookingPdf(booking, businessOrName = 'RentFlow Rental', options = {}) {
  const html = buildBookingInvoiceHtml(booking, businessOrName, options);
  await Print.printAsync({ html });
}

export async function shareBookingPdf(booking, businessOrName = 'RentFlow Rental', options = {}) {
  const html = buildBookingInvoiceHtml(booking, businessOrName, options);
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${booking.bookingNumber} Invoice` });
  }
}

