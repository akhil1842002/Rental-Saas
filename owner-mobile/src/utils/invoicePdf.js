import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { formatDate, formatDateTime, formatINR } from './format';

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getStatusBadge(booking, p) {
  if (booking.status === 'quotation') {
    return { label: 'QUOTATION', bg: '#EEF2FF', color: '#4338CA', border: '#C7D2FE' };
  }
  if (booking.status === 'cancelled') {
    return { label: 'CANCELLED', bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5' };
  }
  const total = p.totalAmountPaise || 0;
  const paid = p.paidAmountPaise || 0;
  const bal = p.balancePaise || 0;
  if (total > 0 && bal === 0) {
    return { label: 'PAID', bg: '#DCFCE7', color: '#166534', border: '#86EFAC' };
  }
  if (paid > 0 && bal > 0) {
    return { label: 'PARTIAL', bg: '#FEF3C7', color: '#92400E', border: '#FCD34D' };
  }
  return { label: 'UNPAID', bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5' };
}

function formatItemDuration(item) {
  const unit = item.rentalUnit || 'day';
  if (unit === 'fixed') return 'Load / Fixed';
  const d = item.duration || 1;
  return `${d} ${unit}${d > 1 ? 's' : ''}`;
}

export function computeBookingSettlement(booking, payments = []) {
  const p = booking?.pricing || {};
  const ri = booking?.returnInfo || {};
  const list = Array.isArray(payments) ? payments : [];
  const hasRentalPayRows = list.some((pm) =>
    ['advance', 'rental', 'final'].includes(pm.paymentType)
  );
  const hasDepositPayRows = list.some((pm) => pm.paymentType === 'deposit');
  const hasRefundPayRows = list.some((pm) =>
    ['deposit_refund', 'rental_refund'].includes(pm.paymentType)
  );
  const grossRentalPaidPaise = hasRentalPayRows
    ? list
        .filter((pm) => ['advance', 'rental', 'final'].includes(pm.paymentType))
        .reduce((sum, pm) => sum + (pm.amountPaise || 0), 0)
    : (p.paidAmountPaise || 0);
  const depositCollectedPaise = hasDepositPayRows
    ? list
        .filter((pm) => pm.paymentType === 'deposit')
        .reduce((sum, pm) => sum + (pm.amountPaise || 0), 0)
    : (p.securityDepositPaise || 0);
  // deposit_adjustment is a non-cash reclassification from the already-collected deposit (never add to totalCollected)
  const totalCollectedPaise = grossRentalPaidPaise + depositCollectedPaise;
  const totalRefundedPaise = hasRefundPayRows
    ? list
        .filter((pm) => ['deposit_refund', 'rental_refund'].includes(pm.paymentType))
        .reduce((sum, pm) => sum + (pm.amountPaise || 0), 0)
    : (ri.depositRefundedPaise || 0);
  const netRetainedPaise = Math.max(0, totalCollectedPaise - totalRefundedPaise);
  return {
    rentalPaidPaise: p.paidAmountPaise || 0,
    depositCollectedPaise,
    depositDeductedPaise: ri.depositDeductedPaise || 0,
    depositRefundedPaise: ri.depositRefundedPaise || 0,
    totalCollectedPaise,
    totalRefundedPaise,
    netRetainedPaise,
    balanceDuePaise: p.balancePaise || 0,
  };
}

export function getPaymentTypeDisplay(paymentType) {
  switch (paymentType) {
    case 'advance':
      return { label: 'Advance', prefix: '+', color: '#15803D' };
    case 'deposit':
      return { label: 'Security Deposit', prefix: '+', color: '#4338CA' };
    case 'deposit_adjustment':
      return { label: 'Deposit Deducted (Adj)', prefix: '', color: '#B45309' };
    case 'deposit_refund':
      return { label: 'Deposit Refund', prefix: '-', color: '#B45309' };
    case 'rental_refund':
      return { label: 'Rental Refund', prefix: '-', color: '#B45309' };
    case 'final':
      return { label: 'Final Rental', prefix: '+', color: '#15803D' };
    case 'rental':
    default:
      return { label: 'Rental', prefix: '+', color: '#15803D' };
  }
}

export function buildBookingInvoiceHtml(booking, businessOrName = 'RentFlow Rental', options = {}) {
  const biz =
    typeof businessOrName === 'object' && businessOrName !== null
      ? businessOrName
      : { name: businessOrName };
  const bizName = esc(biz.name || 'RentFlow Rental');
  const bizAddress = esc(
    [biz.address, biz.town, biz.district, biz.pinCode].filter(Boolean).join(', ')
  );
  const p = booking.pricing || {};
  const ri = booking.returnInfo || {};
  const di = booking.dispatchInfo || {};
  const payments = Array.isArray(options.payments) ? options.payments : [];
  const invoiceNumber = esc(options.invoice?.invoiceNumber || booking.bookingNumber);
  const bookingNumber = esc(booking.bookingNumber || 'BOOKING');
  const badge = getStatusBadge(booking, p);

  const isHourly = (booking.items || []).some((it) => it.rentalUnit === 'hour');
  const isFixedOnly =
    (booking.items || []).length > 0 &&
    (booking.items || []).every((it) => it.rentalUnit === 'fixed');
  const periodText = isFixedOnly
    ? formatDate(booking.startDate)
    : isHourly
      ? `${formatDateTime(booking.startDate)} → ${formatDateTime(booking.endDate)}`
      : `${formatDate(booking.startDate)} → ${formatDate(booking.endDate)}`;
  const actualRunText =
    isHourly && di.dispatchedAt && ri.returnedAt
      ? `${formatDateTime(di.dispatchedAt)} → ${formatDateTime(ri.returnedAt)}`
      : '';

  const hasStartMeter = di.startMeterReading !== undefined && di.startMeterReading !== null;
  const hasEndMeter = ri.endMeterReading !== undefined && ri.endMeterReading !== null;
  const meterDiff =
    hasStartMeter && hasEndMeter && Number(ri.endMeterReading) >= Number(di.startMeterReading)
      ? Math.round((Number(ri.endMeterReading) - Number(di.startMeterReading)) * 100) / 100
      : null;
  const hasMeterBlock = hasStartMeter || hasEndMeter || !!di.fuelLevel;

  const customEntries = Object.entries(booking.customAttributes || {}).filter(
    ([, v]) => String(v ?? '').trim() !== ''
  );

  const itemsRows = (booking.items || [])
    .map((i) => {
      const rateSuffix =
        i.rentalUnit === 'fixed'
          ? ''
          : `/${i.rentalUnit === 'hour' ? 'hr' : i.rentalUnit === 'week' ? 'wk' : i.rentalUnit === 'month' ? 'mo' : i.rentalUnit || 'day'}`;
      const subParts = [];
      if ((i.returnedQuantity || 0) > 0) {
        subParts.push(`Returned: ${i.returnedQuantity} / ${i.quantity}`);
      }
      if (i.rentalUnit === 'hour' && di.dispatchedAt && ri.returnedAt && !actualRunText) {
        subParts.push(`Actual: ${formatDateTime(di.dispatchedAt)} → ${formatDateTime(ri.returnedAt)}`);
      }
      return `
        <tr>
          <td class="cell-item">
            <div class="item-name">${esc(i.equipmentName)}${i.assetCode ? ` <span class="muted">(${esc(i.assetCode)})</span>` : ''}</div>
            ${subParts.length ? `<div class="item-sub">${esc(subParts.join(' • '))}</div>` : ''}
          </td>
          <td class="tc">${i.quantity}</td>
          <td class="tc">${esc(formatItemDuration(i))}</td>
          <td class="tr">${formatINR(i.unitRatePaise || 0)}${rateSuffix}</td>
          <td class="tr fw-bold">${formatINR(i.lineTotalPaise)}</td>
        </tr>`;
    })
    .join('');

  const chargeRows = [
    ...(p.deliveryChargePaise > 0
      ? [{ label: '+ Delivery Charge', amt: formatINR(p.deliveryChargePaise), cls: '' }]
      : []),
    ...(p.operatorChargePaise > 0
      ? [{ label: '+ Operator Charge', amt: formatINR(p.operatorChargePaise), cls: '' }]
      : []),
    ...(booking.additionalCharges || []).map((c) => ({
      label: `+ ${esc(c.label)}`,
      amt: formatINR(c.amountPaise),
      cls: '',
    })),
    ...(ri.damageChargePaise > 0
      ? [{ label: '+ Damage Charge', amt: formatINR(ri.damageChargePaise), cls: 'text-red' }]
      : []),
    ...(ri.lateFeePaise > 0
      ? [{ label: '+ Late Fee', amt: formatINR(ri.lateFeePaise), cls: 'text-red' }]
      : []),
    ...(p.discountPaise > 0
      ? [{ label: 'Discount', amt: `-${formatINR(p.discountPaise)}`, cls: 'text-green' }]
      : []),
    ...(p.taxPaise > 0
      ? [{ label: '+ GST / Tax', amt: formatINR(p.taxPaise), cls: '' }]
      : []),
  ]
    .map(
      (r) =>
        `<div class="sum-row ${r.cls}"><span>${r.label}</span><span class="fw-semi">${r.amt}</span></div>`
    )
    .join('');

  const paymentRows = payments
    .map((pm) => {
      const meta = getPaymentTypeDisplay(pm.paymentType);
      return `
        <tr>
          <td>${formatDateTime(pm.paidAt || pm.createdAt)}</td>
          <td style="font-weight:600; color:${meta.color};">${esc(meta.label)}</td>
          <td style="text-transform:uppercase; font-weight:600;">${esc(String(pm.method || 'cash').replace('_', ' '))}</td>
          <td class="muted">${esc(pm.referenceNumber || pm.transactionRef || '-')}</td>
          <td class="tr fw-bold" style="color:${meta.color};">
            ${meta.prefix}${formatINR(pm.amountPaise)}
          </td>
        </tr>`;
    })
    .join('');
  const settlement = computeBookingSettlement(booking, payments);
  const hasDepositActivity =
    settlement.depositCollectedPaise > 0 ||
    settlement.depositDeductedPaise > 0 ||
    settlement.depositRefundedPaise > 0;

  const docTitle =
    booking.status === 'quotation'
      ? 'QUOTATION'
      : biz.gstin
        ? 'TAX / RENTAL INVOICE'
        : 'RENTAL INVOICE';

  const returnNoteParts = [];
  if (ri.returnedAt) returnNoteParts.push(`Returned: ${formatDate(ri.returnedAt)}`);
  if (ri.condition) returnNoteParts.push(`Condition: ${String(ri.condition).toUpperCase()}`);
  if (ri.notes) returnNoteParts.push(ri.notes);

  const termsText =
    biz.settings?.termsAndConditions ||
    'Equipment must be returned in good working condition. Damages or extra hours will be charged separately.';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <style>
      @page { size: A4; margin: 12mm; }
      * { box-sizing: border-box; }
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; font-size: 12px; margin: 0; padding: 0; line-height: 1.45; }
      .top-bar { height: 5px; background: #4F46E5; border-radius: 4px 4px 0 0; margin-bottom: 14px; }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #E2E8F0; padding-bottom: 12px; margin-bottom: 12px; }
      .biz-name { font-size: 20px; font-weight: 800; color: #4338CA; margin: 0 0 3px; }
      .biz-meta { font-size: 11px; color: #475569; margin: 1px 0; }
      .inv-right { text-align: right; }
      .badge { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: 0.4px; border: 1px solid; }
      .doc-title { font-size: 13px; font-weight: 800; color: #0F172A; margin: 6px 0 4px; }
      .inv-meta { font-size: 11px; color: #475569; margin: 1px 0; }
      .info-card { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; font-size: 11.5px; break-inside: avoid; }
      .info-row { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 3px; }
      .sub-strip { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 6px; padding-top: 6px; border-top: 1px solid #E2E8F0; font-size: 11px; }
      table { width: 100%; border-collapse: collapse; border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden; margin-bottom: 12px; }
      thead { background: #EEF2FF; color: #312E81; }
      th { font-size: 11px; font-weight: 800; padding: 7px 9px; border-bottom: 1px solid #C7D2FE; text-align: left; }
      td { padding: 6px 9px; border-bottom: 1px solid #F1F5F9; vertical-align: top; }
      tr { break-inside: avoid; page-break-inside: avoid; }
      .item-name { font-weight: 600; color: #0F172A; }
      .item-sub { font-size: 10px; color: #64748B; margin-top: 1px; }
      .tc { text-align: center; }
      .tr { text-align: right; }
      .fw-bold { font-weight: 700; }
      .fw-semi { font-weight: 600; }
      .muted { color: #64748B; font-weight: 400; }
      .summary-wrap { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; margin-bottom: 12px; break-inside: avoid; page-break-inside: avoid; }
      .notes-col { flex: 1; font-size: 11px; color: #475569; }
      .note-box { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; }
      .note-green { background: #ECFDF5; border-color: #A7F3D0; color: #065F46; font-weight: 600; }
      .sum-box { width: 255px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 12px; }
      .sum-row { display: flex; justify-content: space-between; padding: 2.5px 0; font-size: 11.5px; color: #334155; }
      .sum-total { display: flex; justify-content: space-between; padding: 6px 0 4px; margin-top: 5px; border-top: 1px solid #CBD5E1; font-size: 13px; font-weight: 800; color: #0F172A; }
      .sum-bal { display: flex; justify-content: space-between; padding: 6px 0 0; margin-top: 5px; border-top: 1px solid #CBD5E1; font-size: 13.5px; font-weight: 800; }
      .text-green { color: #15803D; }
      .text-red { color: #DC2626; }
      .text-amber { color: #B45309; }
      .text-indigo { color: #4338CA; }
      .sec-label { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #64748B; margin: 0 0 5px; }
      .sign-row { display: flex; justify-content: space-between; gap: 40px; margin-top: 22px; padding-top: 12px; border-top: 1px solid #E2E8F0; break-inside: avoid; page-break-inside: avoid; }
      .sign-box { flex: 1; font-size: 11px; color: #475569; }
      .sign-line { height: 28px; border-bottom: 1px dashed #94A3B8; margin-bottom: 4px; }
      .footer { text-align: center; font-size: 10.5px; color: #94A3B8; margin-top: 12px; }
    </style>
  </head>
  <body>
    <div class="top-bar"></div>

    <div class="header">
      <div>
        <div class="biz-name">${bizName}</div>
        ${bizAddress ? `<div class="biz-meta">${bizAddress}</div>` : ''}
        ${biz.phone || biz.email ? `<div class="biz-meta">${[biz.phone ? `Ph: ${esc(biz.phone)}` : '', biz.email ? esc(biz.email) : ''].filter(Boolean).join(' • ')}</div>` : ''}
        ${biz.gstin ? `<div class="biz-meta" style="color:#0F172A; font-weight:700;">GSTIN: ${esc(biz.gstin)}</div>` : ''}
      </div>
      <div class="inv-right">
        <span class="badge" style="background:${badge.bg}; color:${badge.color}; border-color:${badge.border};">${badge.label}</span>
        <div class="doc-title">${docTitle}</div>
        <div class="inv-meta">Invoice: <strong style="color:#0F172A;">${invoiceNumber}</strong></div>
        <div class="inv-meta">Booking: <strong style="color:#0F172A;">${bookingNumber}</strong></div>
        <div class="inv-meta">Date: <strong style="color:#0F172A;">${formatDate(booking.createdAt || booking.startDate)}</strong></div>
      </div>
    </div>

    <div class="info-card">
      <div class="info-row">
        <div>
          <span class="muted">Billed To:</span>
          <strong style="font-size:13px; margin-left:4px;">${esc(booking.customerName)}</strong>${booking.customerPhone ? ` <span class="muted">(${esc(booking.customerPhone)})</span>` : ''}
        </div>
        ${booking.siteLocation ? `<div><span class="muted">Site:</span> <strong>${esc(booking.siteLocation)}</strong></div>` : ''}
      </div>
      <div><span class="muted">Rental Period:</span> <strong>${periodText}</strong></div>
      ${actualRunText ? `<div><span class="muted">Actual Used:</span> <strong>${actualRunText}</strong></div>` : ''}
      ${
        hasMeterBlock
          ? `<div class="sub-strip">
              ${hasStartMeter ? `<span><span class="muted">Start Meter:</span> <strong>${esc(di.startMeterReading)}</strong></span>` : ''}
              ${hasEndMeter ? `<span><span class="muted">End Meter:</span> <strong>${esc(ri.endMeterReading)}</strong>${meterDiff !== null ? ` <strong class="text-indigo">(${meterDiff} run)</strong>` : ''}</span>` : ''}
              ${di.fuelLevel ? `<span><span class="muted">Fuel Level:</span> <strong>${esc(di.fuelLevel)}</strong></span>` : ''}
            </div>`
          : ''
      }
      ${
        customEntries.length > 0
          ? `<div class="sub-strip">
              ${customEntries.map(([k, v]) => `<span><span class="muted">${esc(k.replace(/_/g, ' '))}:</span> <strong>${esc(v)}</strong></span>`).join('')}
            </div>`
          : ''
      }
    </div>

    <table>
      <thead>
        <tr>
          <th>Item / Vehicle</th>
          <th class="tc" style="width:52px;">Qty</th>
          <th class="tc" style="width:92px;">Duration</th>
          <th class="tr" style="width:95px;">Rate</th>
          <th class="tr" style="width:95px;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRows}
      </tbody>
    </table>

    <div class="summary-wrap">
      <div class="notes-col">
        ${returnNoteParts.length > 0 ? `<div class="note-box note-green">${esc(returnNoteParts.join(' • '))}</div>` : ''}
        <div class="note-box">
          <div style="font-weight:700; color:#334155; margin-bottom:2px;">Terms & Conditions</div>
          <div>${esc(termsText)}</div>
        </div>
      </div>

      <div class="sum-box">
        <div class="sum-row"><span>Rental Subtotal</span><span class="fw-semi">${formatINR(p.rentalSubtotalPaise || 0)}</span></div>
        ${chargeRows}
        <div class="sum-total"><span>Total Bill</span><span>${formatINR(p.totalAmountPaise || 0)}</span></div>
        <div class="sum-row text-green"><span>Rental Paid (Cash/UPI)</span><span class="fw-bold">${formatINR(settlement.rentalPaidPaise)}</span></div>
        <div class="sum-bal ${(p.balancePaise || 0) > 0 ? 'text-red' : 'text-green'}">
          <span>Balance Due</span>
          <span>${formatINR(p.balancePaise || 0)}</span>
        </div>
        ${
          hasDepositActivity || settlement.totalRefundedPaise > 0
            ? `<div style="margin-top:8px; padding-top:8px; border-top:1px dashed #CBD5E1;">
                ${settlement.depositCollectedPaise > 0 ? `<div class="sum-row text-indigo"><span>Security Deposit Collected</span><span class="fw-bold">${formatINR(settlement.depositCollectedPaise)}</span></div>` : ''}
                ${settlement.depositDeductedPaise > 0 ? `<div class="sum-row text-amber"><span>Deposit Deducted (Retained)</span><span class="fw-bold">${formatINR(settlement.depositDeductedPaise)}</span></div>` : ''}
                ${settlement.depositRefundedPaise > 0 ? `<div class="sum-row text-green"><span>Deposit Refunded</span><span class="fw-bold">${formatINR(settlement.depositRefundedPaise)}</span></div>` : ''}
                <div class="sum-row"><span>Total Collected</span><span class="fw-bold">${formatINR(settlement.totalCollectedPaise)}</span></div>
                <div class="sum-row text-amber"><span>Total Refunded</span><span class="fw-bold">${formatINR(settlement.totalRefundedPaise)}</span></div>
                <div class="sum-total"><span>Net Amount Retained</span><span>${formatINR(settlement.netRetainedPaise)}</span></div>
              </div>`
            : ''
        }
      </div>
    </div>

    ${
      payments.length > 0
        ? `<div style="break-inside:avoid; page-break-inside:avoid;">
            <div class="sec-label">Payment History</div>
            <table>
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Type</th>
                  <th>Method</th>
                  <th>Ref</th>
                  <th class="tr">Amount</th>
                </tr>
              </thead>
              <tbody>${paymentRows}</tbody>
            </table>
          </div>`
        : ''
    }

    <div class="sign-row">
      <div class="sign-box">
        <div class="sign-line"></div>
        <div style="font-weight:700; color:#334155;">Customer Signature</div>
      </div>
      <div class="sign-box" style="text-align:right;">
        <div class="sign-line"></div>
        <div style="font-weight:700; color:#334155;">Authorized Signatory</div>
      </div>
    </div>

    <div class="footer">Thank you for your business!</div>
  </body>
</html>`;
}

export async function printBookingPdf(booking, businessOrName = 'RentFlow Rental', options = {}) {
  const html = buildBookingInvoiceHtml(booking, businessOrName, options);
  await Print.printAsync({ html });
}

export async function shareBookingPdf(booking, businessOrName = 'RentFlow Rental', options = {}) {
  const html = buildBookingInvoiceHtml(booking, businessOrName, options);
  const { uri } = await Print.printToFileAsync({ html });
  let shareUri = uri;
  try {
    const safeNo = String(booking.bookingNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
    const targetUri = `${FileSystem.cacheDirectory}${safeNo}_Invoice.pdf`;
    await FileSystem.copyAsync({ from: uri, to: targetUri });
    shareUri = targetUri;
  } catch {
    // fallback to original Print uri if copy fails
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(shareUri, {
      mimeType: 'application/pdf',
      dialogTitle: `${booking.bookingNumber || 'Booking'} Invoice PDF`,
      UTI: 'com.adobe.pdf',
    });
  }
}
