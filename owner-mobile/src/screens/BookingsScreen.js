import { useCallback, useEffect, useRef, useState } from 'react';
import { ReqStar } from '../components/ReqStar';
import { useFocusEffect } from '@react-navigation/native';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import { colors, shadow } from '../theme';
import { formatDate, formatDateTime, formatINR, shareBookingBySms, shareBookingOnWhatsApp } from '../utils/format';
import { printBookingPdf, shareBookingPdf } from '../utils/invoicePdf';
import { DatePickerField, toYMD } from '../components/DatePickerField';

const METER_FUEL_CATEGORIES = new Set([
  'vehicles-car-rental',
  'construction-equipment',
  'agricultural-equipment',
  'power-energy',
  'logistics-material-handling',
  'marine-water-equipment',
  'mining-quarry-equipment',
]);

function needsMeterAndFuel(booking, categoryMap = {}) {
  return (booking?.items || []).some((i) => {
    const eq = i.equipmentId;
    if (!eq || eq.trackingType === 'quantity') return false;
    const cat = categoryMap[eq.categorySlug];
    if (cat) return !!cat.requiresMeterFuel;
    return METER_FUEL_CATEGORIES.has(eq.categorySlug);
  });
}

function getBookingStatusStyle(status, themeColors) {
  switch (status) {
    case 'completed':
      return { bg: themeColors.successLight, text: themeColors.success };
    case 'cancelled':
      return { bg: themeColors.dangerLight, text: themeColors.danger };
    case 'confirmed':
      return { bg: themeColors.secondaryLight, text: themeColors.secondary };
    case 'quotation':
      return { bg: themeColors.warningLight, text: themeColors.warning };
    case 'active':
    case 'dispatched':
    default:
      return { bg: themeColors.primaryLight, text: themeColors.primary };
  }
}

export function BookingsScreen({ onOpenNewBooking, refreshKey, filterRequest, onMutated }) {
  const { user, business, can, isOwner, t, themeColors, fs } = useAuth();
  const { showAlert, showConfirm } = usePopup();
  const getRangeForPreset = (preset) => {
    const now = new Date();
    const today = toYMD(now);
    if (preset === 'today') return { from: today, to: today };
    if (preset === 'week') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      return { from: toYMD(start), to: today };
    }
    if (preset === 'month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { from: toYMD(first), to: toYMD(last) };
    }
    return { from: '', to: '' };
  };

  const [bookings, setBookings] = useState([]);
  const [categoryMap, setCategoryMap] = useState({});
  const [status, setStatus] = useState('all');
  const [dateMode, setDateMode] = useState('month');
  const [fromDate, setFromDate] = useState(() => getRangeForPreset('month').from);
  const [toDate, setToDate] = useState(() => getRangeForPreset('month').to);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!filterRequest) return;
    if (filterRequest.status) setStatus(filterRequest.status);
    if (filterRequest.dateRange === 'all') {
      setDateMode('all');
      setFromDate('');
      setToDate('');
    }
  }, [filterRequest]);
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [bkPagination, setBkPagination] = useState({ page: 1, total: 0, hasMore: false });
  const bkPageRef = useRef(1);
  bkPageRef.current = bkPagination?.page || 1;

  const [nowTick, setNowTick] = useState(() => Date.now());
  const hasRunningHourly = bookings.some(
    (b) =>
      ['active', 'dispatched'].includes(b.status) &&
      b.dispatchInfo?.dispatchedAt &&
      !b.dispatchInfo?.isTimerPaused &&
      (b.items || []).some((it) => it.rentalUnit === 'hour')
  );
  const hasRunningPeriod = bookings.some(
    (b) =>
      ['active', 'dispatched'].includes(b.status) &&
      !(b.items || []).some((it) => it.rentalUnit === 'hour') &&
      !['fixed', 'custom'].includes(b.items?.[0]?.rentalUnit || 'day') &&
      b.endDate
  );
  useEffect(() => {
    if (!hasRunningHourly && !hasRunningPeriod) return undefined;
    setNowTick(Date.now());
    const intervalMs = hasRunningHourly ? 1000 : 15000;
    const timer = setInterval(() => setNowTick(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [hasRunningHourly, hasRunningPeriod]);

  const formatTime12 = (dt) => {
    const d = dt ? new Date(dt) : new Date();
    const h24 = d.getHours();
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${ampm}`;
  };

  const applyAmPm = (str, targetAmPm) => {
    const cleaned = String(str || '').replace(/\s*(AM|PM)\s*$/i, '').trim() || '09:00';
    return `${cleaned} ${targetAmPm}`;
  };

  const time12To24 = (str) => {
    const dt = buildDateWithTime(new Date(), str);
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  };

  const getAmPm = (str) => (/\bPM\b/i.test(str || '') ? 'PM' : 'AM');

  const buildDateWithTime = (baseDate, timeStr) => {
    const d = baseDate ? new Date(baseDate) : new Date();
    const m = /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i.exec((timeStr || '').trim());
    if (m) {
      let hr = Number(m[1]);
      const min = Math.min(59, Math.max(0, Number(m[2])));
      const mer = m[3] ? m[3].toUpperCase() : null;
      if (mer === 'PM' && hr < 12) hr += 12;
      else if (mer === 'AM' && hr === 12) hr = 0;
      else if (mer === 'AM' && hr > 12) hr = hr % 12;
      d.setHours(Math.min(23, Math.max(0, hr)), min, 0, 0);
    }
    return d;
  };

  const formatDurationSpan = (ms) => {
    const totalMins = Math.max(0, Math.floor(ms / 60000));
    const days = Math.floor(totalMins / 1440);
    const hrs = Math.floor((totalMins % 1440) / 60);
    const mins = totalMins % 60;
    if (days >= 7) {
      const wks = Math.floor(days / 7);
      const remD = days % 7;
      return remD > 0 ? `${wks}w ${remD}d ${hrs}h` : `${wks}w ${hrs}h`;
    }
    if (days > 0) return `${days}d ${hrs}h`;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins}m`;
  };

  const getLivePeriodInfo = (b, tickMs) => {
    if (!b || !['active', 'dispatched'].includes(b.status)) return null;
    if ((b.items || []).some((it) => it.rentalUnit === 'hour')) return null;
    const primaryUnit = b.items?.[0]?.rentalUnit || 'day';
    if (['fixed', 'custom'].includes(primaryUnit)) return null;
    const startRef = b.dispatchInfo?.dispatchedAt || b.startDate;
    if (!startRef || !b.endDate) return null;
    const startMs = new Date(startRef).getTime();
    const endMs = new Date(b.endDate).getTime();
    const elapsedMs = Math.max(0, tickMs - startMs);
    const isOverdue = tickMs > endMs;
    const diffMs = Math.abs(endMs - tickMs);
    return {
      unit: primaryUnit,
      elapsedLabel: formatDurationSpan(elapsedMs),
      statusLabel: isOverdue
        ? `Late by ${formatDurationSpan(diffMs)}`
        : `Due in ${formatDurationSpan(diffMs)}`,
      isOverdue,
      startedAt: startRef,
    };
  };

  const getEffectiveElapsedMs = (b, endMs) => {
    const startMs = new Date(b.dispatchInfo.dispatchedAt).getTime();
    const basePaused = b.dispatchInfo?.totalPausedMs || 0;
    const activePause =
      b.dispatchInfo?.isTimerPaused && b.dispatchInfo?.pausedAt
        ? Math.max(0, endMs - new Date(b.dispatchInfo.pausedAt).getTime())
        : 0;
    return Math.max(0, endMs - startMs - basePaused - activePause);
  };

  const getLiveHourlyInfo = (b, tickMs) => {
    if (!b || !['active', 'dispatched'].includes(b.status) || !b.dispatchInfo?.dispatchedAt) return null;
    const hourlyItems = (b.items || []).filter((it) => it.rentalUnit === 'hour');
    if (hourlyItems.length === 0) return null;
    const isPaused = Boolean(b.dispatchInfo?.isTimerPaused);
    const elapsedMs = getEffectiveElapsedMs(b, tickMs);
    const totalSecs = Math.floor(elapsedMs / 1000);
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    const decimalHrs = Math.max(0.25, Math.round((elapsedMs / 3600000) * 100) / 100);
    const bookedHrs = hourlyItems[0]?.duration || 0;
    const overtimeHrs = bookedHrs > 0 && decimalHrs > bookedHrs ? Math.round((decimalHrs - bookedHrs) * 100) / 100 : 0;
    const estPaise = hourlyItems.reduce(
      (acc, it) => acc + Math.round((it.unitRatePaise || 0) * decimalHrs * (it.quantity || 1)),
      0
    );
    return {
      label: `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s (${decimalHrs} hrs)`,
      decimalHrs,
      overtimeHrs,
      isPaused,
      estPaise,
    };
  };

  const parseYMD = (ymd) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
    if (!m) return new Date();
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? new Date() : d;
  };

  const computeReturnAutoHours = (bk, endDateStr, endTimeStr, endMeterStr) => {
    if (!bk) return '';
    const hasHourly = (bk.items || []).some((it) => it.rentalUnit === 'hour');
    if (!hasHourly) return '';
    const startMeter = bk.dispatchInfo?.startMeterReading;
    const endMeter = Number(endMeterStr);
    if (startMeter !== undefined && startMeter !== null && endMeterStr !== '' && Number.isFinite(endMeter) && endMeter > startMeter) {
      return String(Math.round((endMeter - startMeter) * 100) / 100);
    }
    if (bk.dispatchInfo?.dispatchedAt) {
      const now = new Date();
      const endDt = buildDateWithTime(parseYMD(endDateStr), endTimeStr);
      const isLiveNow =
        (!endDateStr || endDateStr === toYMD(now)) && endTimeStr === formatTime12(now);
      const effectiveEndMs = Math.max(endDt.getTime(), isLiveNow ? Date.now() : endDt.getTime());
      const diffMs = getEffectiveElapsedMs(bk, effectiveEndMs);
      return String(Math.max(0.25, Math.round((diffMs / 3600000) * 100) / 100));
    }
    const firstHourly = (bk.items || []).find((it) => it.rentalUnit === 'hour');
    return firstHourly?.duration ? String(firstHourly.duration) : '1';
  };

  const toggleBookingTimer = async (bk) => {
    try {
      const res = await api.post(`/bookings/${bk._id}/toggle-timer`);
      const updated = res.data?.booking;
      if (updated && detailData?.booking?._id === bk._id) {
        setDetailData((prev) => (prev ? { ...prev, booking: updated } : prev));
      }
      onMutated?.();
      load(true);
    } catch (err) {
      showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not update timer', type: 'error' });
    }
  };

  const openDispatchModal = (b) => {
    setDispatchForm({
      startMeter: '',
      fuelLevel: 'Full',
      notes: '',
      startTimeStr: formatTime12(new Date()),
      showMeterFuel: needsMeterAndFuel(b, categoryMap),
    });
    setDispatchTarget(b);
  };

  const formatPaiseForInput = (paise) => (paise > 0 ? String(Number((paise / 100).toFixed(2))) : '');

  const getReturnItemKey = (it, idx) =>
    String(it._id || it.assetId?._id || it.assetId || `${it.equipmentId?._id || it.equipmentId}-${idx}`);

  const parseOptionalNonNegRupees = (str) => {
    const trimmed = String(str ?? '').trim();
    if (trimmed === '') return { ok: true, value: 0 };
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return { ok: false, value: 0 };
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return { ok: false, value: 0 };
    return { ok: true, value: n };
  };

  const parseOptionalMeter = (str) => {
    const trimmed = String(str ?? '').trim();
    if (trimmed === '') return { ok: true, value: undefined };
    if (!/^\d+(\.\d+)?$/.test(trimmed)) return { ok: false, value: undefined };
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return { ok: false, value: undefined };
    return { ok: true, value: n };
  };

  const getBookedItemHoursMap = (items) => {
    const next = {};
    (items || []).forEach((it, idx) => {
      if (it.rentalUnit === 'hour') {
        next[getReturnItemKey(it, idx)] = String(it.duration || 1);
      }
    });
    return next;
  };

  const applyAllItemHours = (items, val) => {
    const next = {};
    (items || []).forEach((it, idx) => {
      if (it.rentalUnit === 'hour') {
        next[getReturnItemKey(it, idx)] = val;
      }
    });
    return next;
  };

  const openReturnModal = (b) => {
    const initQty = {};
    (b.items || []).forEach((it, idx) => {
      const rem = Math.max(0, (it.quantity || 1) - (it.returnedQuantity || 0));
      initQty[getReturnItemKey(it, idx)] = String(rem);
    });
    const nowDate = toYMD(new Date());
    const nowTime = formatTime12(new Date());
    const firstHourly = (b.items || []).find((it) => it.rentalUnit === 'hour');
    const bookedHrs = firstHourly?.duration ? String(firstHourly.duration) : '1';
    const hadStartMeter =
      b.dispatchInfo?.startMeterReading !== undefined && b.dispatchInfo?.startMeterReading !== null;
    setReturnQtyMap(initQty);
    setItemHoursMap(getBookedItemHoursMap(b.items));
    setReturnForm({
      endMeter: '',
      condition: 'good',
      damageRupees: '',
      lateRupees: '',
      depositDeductRupees: '',
      endDateStr: nowDate,
      endTimeStr: nowTime,
      billingMode: 'booked',
      finalHours: bookedHrs,
      showMeterFuel: needsMeterAndFuel(b, categoryMap) || hadStartMeter,
    });
    setReturnTarget(b);
  };

  const [dispatchTarget, setDispatchTarget] = useState(null);
  const [dispatchForm, setDispatchForm] = useState({ startMeter: '', fuelLevel: 'Full', notes: '', startTimeStr: '', showMeterFuel: false });

  const [returnTarget, setReturnTarget] = useState(null);
  const [returnQtyMap, setReturnQtyMap] = useState({});
  const [itemHoursMap, setItemHoursMap] = useState({});
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelForm, setCancelForm] = useState({ refundDeposit: true, refundAdvance: false, refundMethod: 'cash' });
  const [submitting, setSubmitting] = useState(false);
  const [invoicePreviewBk, setInvoicePreviewBk] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [returnForm, setReturnForm] = useState({
    endMeter: '',
    condition: 'good',
    damageRupees: '',
    lateRupees: '',
    depositDeductRupees: '',
    endDateStr: '',
    endTimeStr: '',
    finalHours: '',
  });

  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({ amountRupees: '', method: 'upi', ref: '' });
  const [detailData, setDetailData] = useState(null);
  const [showAddCharge, setShowAddCharge] = useState(false);
  const [editingChargeId, setEditingChargeId] = useState(null);
  const [showEditTotal, setShowEditTotal] = useState(false);
  const [editTotalRupees, setEditTotalRupees] = useState('');
  const [totalSaving, setTotalSaving] = useState(false);
  const [chargeForm, setChargeForm] = useState({ label: '', amountRupees: '', staffPayoutRupees: '', staffId: '', staffName: '' });
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [bkExpSaving, setBkExpSaving] = useState(false);
  const [bkExpForm, setBkExpForm] = useState({
    _editId: null,
    category: 'fuel',
    staffId: '',
    staffName: '',
    title: '',
    amountRupees: '',
    expenseDate: toYMD(new Date()),
    notes: '',
  });
  const [staffList, setStaffList] = useState([]);
  const [chargeStaffPickerOpen, setChargeStaffPickerOpen] = useState(false);
  const [expStaffPickerOpen, setExpStaffPickerOpen] = useState(false);
  const [showExtend, setShowExtend] = useState(false);
  const [extendForm, setExtendForm] = useState({ newEndDateStr: '', extraRupees: '' });
  const [editBookingTarget, setEditBookingTarget] = useState(null);
  const [editBookingForm, setEditBookingForm] = useState({
    siteLocation: '',
    startDateStr: '',
    endDateStr: '',
    depositRupees: '',
  });

  const openBookingDetail = async (b) => {
    setShowAddCharge(false);
    setShowEditTotal(false);
    setEditTotalRupees('');
    setShowAddExpense(false);
    setShowExtend(false);
    setEditingChargeId(null);
    setChargeStaffPickerOpen(false);
    setExpStaffPickerOpen(false);
    setChargeForm({ label: '', amountRupees: '', staffPayoutRupees: '', staffId: '', staffName: '' });
    setBkExpForm({
      _editId: null,
      category: 'fuel',
      staffId: '',
      staffName: '',
      title: '',
      amountRupees: '',
      expenseDate: toYMD(new Date()),
      notes: '',
    });
    const nextDay = new Date(new Date(b.endDate).getTime() + 86400000);
    setExtendForm({
      newEndDateStr: toYMD(nextDay),
      extraRupees: '',
    });
    try {
      const [res, empRes, expRes] = await Promise.all([
        api.get(`/bookings/${b._id}`),
        api.get('/employees').catch(() => ({ data: { employees: [] } })),
        api.get('/expenses', { params: { bookingId: b._id } }).catch(() => ({ data: { expenses: null } })),
      ]);
      if (empRes?.data?.employees) {
        setStaffList(empRes.data.employees);
      }
      const nextData = { ...(res.data || {}) };
      if (!Array.isArray(nextData.expenses)) {
        nextData.expenses = Array.isArray(expRes?.data?.expenses) ? expRes.data.expenses : [];
      }
      setDetailData(nextData);
    } catch {
      setDetailData({ booking: b, payments: [], invoice: null, expenses: [] });
    }
  };

  const openEditBooking = (bk) => {
    setEditBookingForm({
      siteLocation: bk.siteLocation || '',
      startDateStr: bk.startDate ? toYMD(new Date(bk.startDate)) : '',
      endDateStr: bk.endDate ? toYMD(new Date(bk.endDate)) : '',
      depositRupees: formatPaiseForInput(bk.pricing?.securityDepositPaise),
      deliveryRupees: formatPaiseForInput(bk.pricing?.deliveryChargePaise),
      discountRupees: formatPaiseForInput(bk.pricing?.discountPaise),
      taxRupees: formatPaiseForInput(bk.pricing?.taxPaise),
      items: (bk.items || []).map((it) => ({
        equipmentId: String(it.equipmentId?._id || it.equipmentId),
        equipmentName: it.equipmentName || 'Equipment',
        assetId: it.assetId ? String(it.assetId?._id || it.assetId) : null,
        assetCode: it.assetCode || '',
        isSerialized: Boolean(it.assetId || it.equipmentId?.trackingType === 'serialized'),
        quantity: String(it.quantity || 1),
        rentalUnit: it.rentalUnit || 'day',
        duration: String(it.duration || 1),
        rateRupees: it.unitRatePaise != null ? String(Number(((it.unitRatePaise || 0) / 100).toFixed(2))) : '0',
      })),
      customAttributes: { ...(bk.customAttributes || {}) },
    });
    setEditBookingTarget(bk);
  };

  const submitEditBooking = async () => {
    if (!editBookingTarget || submitting) return;
    if (
      editBookingForm.startDateStr &&
      editBookingForm.endDateStr &&
      editBookingForm.endDateStr < editBookingForm.startDateStr
    ) {
      showAlert({ title: 'Invalid Dates', message: 'End date cannot be before start date', type: 'error' });
      return;
    }
    const depositRes = parseOptionalNonNegRupees(editBookingForm.depositRupees);
    const deliveryRes = parseOptionalNonNegRupees(editBookingForm.deliveryRupees);
    const discountRes = parseOptionalNonNegRupees(editBookingForm.discountRupees);
    const taxRes = parseOptionalNonNegRupees(editBookingForm.taxRupees);
    if (!depositRes.ok || !deliveryRes.ok || !discountRes.ok || !taxRes.ok) {
      showAlert({ title: 'Invalid Amount', message: 'Enter valid non-negative numbers for Delivery, Discount, Tax, and Deposit.', type: 'error' });
      return;
    }
    const itemsPayload = [];
    for (const it of editBookingForm.items || []) {
      const qtyStr = String(it.quantity ?? '').trim();
      const qtyVal = Number(qtyStr);
      if (!qtyStr || !/^\d+$/.test(qtyStr) || !Number.isFinite(qtyVal) || qtyVal < 1) {
        showAlert({ title: 'Invalid Quantity', message: `Quantity for ${it.equipmentName} must be a whole number of at least 1.`, type: 'error' });
        return;
      }
      let durVal = 1;
      if (it.rentalUnit !== 'fixed') {
        const durStr = String(it.duration ?? '').trim();
        durVal = Number(durStr);
        if (!durStr || !/^\d+(\.\d+)?$/.test(durStr) || !Number.isFinite(durVal) || durVal <= 0) {
          showAlert({ title: 'Invalid Duration', message: `Duration for ${it.equipmentName} must be greater than 0.`, type: 'error' });
          return;
        }
      }
      const rateStr = String(it.rateRupees ?? '').trim();
      const rateVal = Number(rateStr);
      if (!rateStr || !/^\d+(\.\d{1,2})?$/.test(rateStr) || !Number.isFinite(rateVal) || rateVal < 0) {
        showAlert({ title: 'Invalid Rate', message: `Rate for ${it.equipmentName} must be a valid non-negative amount.`, type: 'error' });
        return;
      }
      itemsPayload.push({
        equipmentId: it.equipmentId,
        assetId: it.assetId || null,
        quantity: Math.floor(qtyVal),
        rentalUnit: it.rentalUnit || 'day',
        duration: it.rentalUnit === 'fixed' ? 1 : durVal,
        unitRatePaise: Math.round(rateVal * 100),
      });
    }
    setSubmitting(true);
    try {
      const payload = {
        siteLocation: editBookingForm.siteLocation,
        securityDepositPaise: Math.round(depositRes.value * 100),
        deliveryChargePaise: Math.round(deliveryRes.value * 100),
        discountPaise: Math.round(discountRes.value * 100),
        taxPaise: Math.round(taxRes.value * 100),
        ...(itemsPayload.length > 0 ? { items: itemsPayload } : {}),
        customAttributes: editBookingForm.customAttributes || {},
      };
      if (/^\d{4}-\d{2}-\d{2}$/.test(editBookingForm.startDateStr)) {
        const [y, m, d] = editBookingForm.startDateStr.split('-').map(Number);
        const origStart = editBookingTarget.startDate ? new Date(editBookingTarget.startDate) : null;
        const sh = origStart && !Number.isNaN(origStart.getTime()) ? origStart.getHours() : 9;
        const sm = origStart && !Number.isNaN(origStart.getTime()) ? origStart.getMinutes() : 0;
        payload.startDate = new Date(y, m - 1, d, sh, sm, 0, 0).toISOString();
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(editBookingForm.endDateStr)) {
        const [y, m, d] = editBookingForm.endDateStr.split('-').map(Number);
        const origEnd = editBookingTarget.endDate ? new Date(editBookingTarget.endDate) : null;
        const eh = origEnd && !Number.isNaN(origEnd.getTime()) ? origEnd.getHours() : 18;
        const em = origEnd && !Number.isNaN(origEnd.getTime()) ? origEnd.getMinutes() : 0;
        payload.endDate = new Date(y, m - 1, d, eh, em, 0, 0).toISOString();
      }
      await api.patch(`/bookings/${editBookingTarget._id}`, payload);
      const editedId = editBookingTarget._id;
      setEditBookingTarget(null);
      await openBookingDetail({ _id: editedId });
      onMutated?.();
      load(true);
    } catch (err) {
      showAlert({ title: 'Update Failed', message: err.response?.data?.error || 'Could not update booking', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitExtend = async () => {
    const bk = detailData?.booking;
    if (!bk || submitting) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(extendForm.newEndDateStr.trim())) {
      showAlert({ title: 'Invalid Date', message: 'Use YYYY-MM-DD format', type: 'error' });
      return;
    }
    const currentEndYmd = bk.endDate ? toYMD(new Date(bk.endDate)) : '';
    if (currentEndYmd && extendForm.newEndDateStr.trim() < currentEndYmd) {
      showAlert({
        title: 'Invalid Date',
        message: 'New return date cannot be before current return date',
        type: 'error',
      });
      return;
    }
    const extraRes = parseOptionalNonNegRupees(extendForm.extraRupees);
    if (!extraRes.ok) {
      showAlert({ title: 'Invalid Amount', message: 'Enter a valid non-negative extension charge.', type: 'error' });
      return;
    }
    const [y, m, d] = extendForm.newEndDateStr.trim().split('-').map(Number);
    const nextEnd = new Date(y, m - 1, d, 18, 0, 0, 0);
    setSubmitting(true);
    try {
      await api.post(`/bookings/${bk._id}/extend`, {
        newEndDate: nextEnd.toISOString(),
        extraChargePaise: Math.round(extraRes.value * 100),
      });
      setShowExtend(false);
      await openBookingDetail(bk);
      onMutated?.();
      load(true);
    } catch (err) {
      showAlert({ title: 'Extend Failed', message: err.response?.data?.error || 'Could not extend booking', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitExtraCharge = async () => {
    const bk = detailData?.booking;
    if (!bk || submitting) return;
    if (!chargeForm.label.trim() || chargeForm.label.trim().length < 2) {
      showAlert({ title: 'Charge Name Required', message: 'Enter a charge name (e.g. Manpower, Transport)', type: 'error' });
      return;
    }
    const amtStr = String(chargeForm.amountRupees ?? '').trim();
    const amtNum = Number(amtStr);
    const amountPaise = amtStr && /^\d+(\.\d{1,2})?$/.test(amtStr) && Number.isFinite(amtNum)
      ? Math.round(amtNum * 100)
      : 0;
    if (!amountPaise || amountPaise < 100) {
      showAlert({ title: 'Invalid Amount', message: 'Enter an amount of at least ₹1', type: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      if (editingChargeId) {
        await api.patch(`/bookings/${bk._id}/charges/${editingChargeId}`, {
          label: chargeForm.label.trim(),
          amountPaise,
          staffId: chargeForm.staffId || null,
          staffName: chargeForm.staffName || '',
        });
      } else {
        await api.post(`/bookings/${bk._id}/charges`, {
          label: chargeForm.label.trim(),
          amountPaise,
          staffId: chargeForm.staffId || null,
          staffName: chargeForm.staffName || '',
        });
      }
      setShowAddCharge(false);
      setEditingChargeId(null);
      setChargeForm({ label: '', amountRupees: '', staffPayoutRupees: '', staffId: '', staffName: '' });
      await openBookingDetail(bk);
      onMutated?.();
      load(true);
      showAlert({
        title: editingChargeId ? 'Charge Updated' : 'Charge Added',
        message: editingChargeId ? 'Additional charge updated' : 'Additional charge added to booking bill',
        type: 'success',
      });
    } catch (err) {
      showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not save charge', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const deleteExtraCharge = (charge) => {
    const bk = detailData?.booking;
    if (!bk) return;
    showConfirm({
      title: 'Delete Extra Charge?',
      message: `Remove "${charge.label}" (${formatINR(charge.amountPaise)}) from ${bk.bookingNumber}?`,
      confirmText: 'Delete',
      danger: true,
      onConfirm: async () => {
        try {
          await api.delete(`/bookings/${bk._id}/charges/${charge._id}`);
          await openBookingDetail(bk);
          onMutated?.();
          load(true);
        } catch (err) {
          showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete charge', type: 'error' });
        }
      },
    });
  };

  const markFullPaidInDetail = (bk) => {
    const balPaise = bk?.pricing?.balancePaise || 0;
    if (balPaise <= 0) return;
    showConfirm({
      title: 'Mark Full Paid?',
      message: `Record full remaining balance of ${formatINR(balPaise)} for ${bk.bookingNumber}?`,
      confirmText: 'Mark Paid',
      onConfirm: async () => {
        try {
          await api.post('/payments', {
            bookingId: bk._id,
            amountPaise: balPaise,
            paymentType: 'final',
            method: 'upi',
            notes: 'Full balance paid from Booking Details',
          });
          await openBookingDetail(bk);
          onMutated?.();
          load(true);
        } catch (err) {
          showAlert({ title: 'Payment Failed', message: err.response?.data?.error || 'Could not record payment', type: 'error' });
        }
      },
    });
  };

  const load = useCallback(async (silent = false, targetPage = 1, append = false) => {
    if (!silent && !append) setRefreshing(true);
    if (append) setLoadingMore(true);
    try {
      const apiStatus = status === 'upcoming' ? 'confirmed' : status;
      const params = { status: apiStatus, search, page: targetPage, limit: 20 };
      if (status !== 'upcoming') {
        if (fromDate) params.fromDate = fromDate;
        if (toDate) params.toDate = toDate;
      } else {
        params.fromDate = fromDate || toYMD(new Date());
        if (toDate) params.toDate = toDate;
      }
      const [res, catRes] = await Promise.all([
        api.get('/bookings', { params }),
        api.get('/categories').catch(() => ({ data: { categories: [] } })),
      ]);
      const cMap = {};
      for (const c of catRes.data?.categories || []) cMap[c.slug] = c;
      setCategoryMap(cMap);
      let list = res.data.bookings || [];
      if (status === 'upcoming') {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const from = fromDate ? new Date(`${fromDate}T00:00:00.000`) : startOfToday;
        const to = toDate ? new Date(`${toDate}T23:59:59.999`) : null;

        list = list
          .filter((b) => {
            const sd = new Date(b.startDate);
            if (to) return sd >= from && sd <= to;
            return sd >= from;
          })
          .sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
      }
      setBookings((prev) => (append ? [...prev, ...list] : list));
      if (res.data?.pagination) {
        setBkPagination(res.data.pagination);
      } else {
        setBkPagination({ page: targetPage, total: list.length, hasMore: false });
      }
    } catch {
      // ignore silent poll errors
    } finally {
      setInitialLoading(false);
      if (!silent && !append) setRefreshing(false);
      if (append) setLoadingMore(false);
    }
  }, [status, fromDate, toDate, search]);

  useEffect(() => {
    load(true);
  }, [load, refreshKey]);

  useFocusEffect(
    useCallback(() => {
      setNowTick(Date.now());
      load(true, 1, false);
      const timer = setInterval(() => {
        setNowTick(Date.now());
        if (bkPageRef.current <= 1) load(true, 1, false);
      }, 15000);
      return () => {
        clearInterval(timer);
        setDetailData(null);
        setDispatchTarget(null);
        setReturnTarget(null);
        setItemHoursMap({});
        setCancelTarget(null);
        setPayTarget(null);
        setEditBookingTarget(null);
        setInvoicePreviewBk(null);
        setChargeStaffPickerOpen(false);
        setExpStaffPickerOpen(false);
        setFilterModalOpen(false);
      };
    }, [load])
  );

  const handleQuickDispatch = (b) => {
    const hasHourly = (b.items || []).some((it) => it.rentalUnit === 'hour');
    if (needsMeterAndFuel(b, categoryMap) || hasHourly) {
      openDispatchModal(b);
      return;
    }
    showConfirm({
      title: `Dispatch ${b.bookingNumber}?`,
      message: `Confirm handover of ${(b.items || []).map((i) => i.equipmentName).join(', ')} to ${b.customerName}?`,
      confirmText: 'Confirm Dispatch',
      onConfirm: async () => {
        try {
          await api.post(`/bookings/${b._id}/dispatch`, {
            checklistPassed: true,
            notes: '',
          });
          onMutated?.();
          load(true);
        } catch (err) {
          showAlert({ title: 'Dispatch Failed', message: err.response?.data?.error || 'Could not dispatch', type: 'error' });
        }
      },
    });
  };

  const submitDispatch = async () => {
    if (submitting) return;
    const startMeterRes = dispatchForm.showMeterFuel
      ? parseOptionalMeter(dispatchForm.startMeter)
      : { ok: true, value: undefined };
    if (!startMeterRes.ok) {
      showAlert({ title: 'Invalid Reading', message: 'Enter a valid non-negative starting meter reading.', type: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      const dispatchDt = buildDateWithTime(new Date(), dispatchForm.startTimeStr);
      await api.post(`/bookings/${dispatchTarget._id}/dispatch`, {
        dispatchedAt: dispatchDt.toISOString(),
        startMeterReading: startMeterRes.value,
        fuelLevel: dispatchForm.showMeterFuel ? dispatchForm.fuelLevel : undefined,
        checklistPassed: true,
        notes: dispatchForm.notes,
      });
      setDispatchTarget(null);
      showAlert({ title: 'Dispatched', message: 'Equipment marked as active rental', type: 'success' });
      onMutated?.();
      load();
    } catch (err) {
      showAlert({ title: 'Dispatch Failed', message: err.response?.data?.error || 'Could not dispatch', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitReturn = async () => {
    if (submitting) return;
    const damageRes = parseOptionalNonNegRupees(returnForm.damageRupees);
    const lateRes = parseOptionalNonNegRupees(returnForm.lateRupees);
    const depositDeductRes = parseOptionalNonNegRupees(returnForm.depositDeductRupees);
    if (!damageRes.ok || !lateRes.ok || !depositDeductRes.ok) {
      showAlert({ title: 'Invalid Amount', message: 'Enter valid non-negative amounts for Damage, Late Fee, and Deposit Deduction.', type: 'error' });
      return;
    }
    const endMeterRes = returnForm.showMeterFuel
      ? parseOptionalMeter(returnForm.endMeter)
      : { ok: true, value: undefined };
    if (!endMeterRes.ok) {
      showAlert({ title: 'Invalid Reading', message: 'Enter a valid non-negative ending meter reading.', type: 'error' });
      return;
    }
    const hourlyEntries = (returnTarget?.items || [])
      .map((it, idx) => ({ it, idx, key: getReturnItemKey(it, idx) }))
      .filter((e) => e.it.rentalUnit === 'hour');
    const hasHourly = hourlyEntries.length > 0;
    const isMultiHourly = hourlyEntries.length >= 2;
    const rawFinalHrs = String(returnForm.finalHours ?? '').trim();
    const parsedFinalHrs = Number(rawFinalHrs);
    let itemHoursPayload = null;
    if (isMultiHourly) {
      itemHoursPayload = [];
      for (const { it, key } of hourlyEntries) {
        const rawH = String(itemHoursMap[key] ?? it.duration ?? '').trim();
        const numH = Number(rawH);
        if (!rawH || !/^\d+(\.\d+)?$/.test(rawH) || !Number.isFinite(numH) || numH <= 0) {
          showAlert({
            title: 'Invalid Hours',
            message: `Enter a valid positive number of hours for ${it.equipmentName || 'item'}.`,
            type: 'error',
          });
          return;
        }
        itemHoursPayload.push({
          equipmentId: String(it.equipmentId?._id || it.equipmentId),
          assetId: it.assetId ? String(it.assetId?._id || it.assetId) : null,
          hours: numH,
        });
      }
    } else if (hasHourly && rawFinalHrs !== '' && (!/^\d+(\.\d+)?$/.test(rawFinalHrs) || !Number.isFinite(parsedFinalHrs) || parsedFinalHrs <= 0)) {
      showAlert({ title: 'Invalid Hours', message: 'Enter a valid positive number of billable hours.', type: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      const itemReturns = (returnTarget?.items || [])
        .map((it, idx) => {
          const itemKey = getReturnItemKey(it, idx);
          const eqKey = String(it.equipmentId?._id || it.equipmentId);
          const remaining = Math.max(0, (it.quantity || 1) - (it.returnedQuantity || 0));
          const val = returnQtyMap[itemKey];
          const raw = val !== undefined ? String(val).trim() : String(remaining);
          const qty = raw === '' ? 0 : Number(raw);
          return {
            equipmentId: eqKey,
            ...(it.assetId ? { assetId: String(it.assetId?._id || it.assetId) } : {}),
            quantityReturned: Number.isFinite(qty) ? Math.max(0, Math.floor(qty)) : 0,
          };
        })
        .filter((r) => r.quantityReturned > 0);

      const returnDt = buildDateWithTime(parseYMD(returnForm.endDateStr), returnForm.endTimeStr);
      const res = await api.post(`/bookings/${returnTarget._id}/return`, {
        returnedAt: returnDt.toISOString(),
        ...(isMultiHourly && itemHoursPayload
          ? { itemHours: itemHoursPayload }
          : hasHourly && rawFinalHrs !== '' && Number.isFinite(parsedFinalHrs) && parsedFinalHrs > 0
            ? { finalHours: parsedFinalHrs }
            : {}),
        endMeterReading: endMeterRes.value,
        condition: returnForm.condition,
        damageChargePaise: Math.round(damageRes.value * 100),
        lateFeePaise: Math.round(lateRes.value * 100),
        depositDeductedPaise: Math.round(depositDeductRes.value * 100),
        checklistPassed: true,
        ...(itemReturns.length > 0 ? { itemReturns } : {}),
      });
      const returnedId = returnTarget._id;
      setReturnTarget(null);
      if (detailData?.booking?._id === returnedId) {
        openBookingDetail({ _id: returnedId });
      }
      onMutated?.();
      load();
    } catch (err) {
      showAlert({ title: 'Return Failed', message: err.response?.data?.error || 'Could not complete return', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitPayment = async () => {
    if (submitting) return;
    const amountPaise = Math.round(Number(payForm.amountRupees || 0) * 100);
    if (!amountPaise || amountPaise < 100) {
      showAlert({ title: 'Invalid Amount', message: 'Please enter an amount of at least ₹1', type: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/payments', {
        bookingId: payTarget._id,
        amountPaise,
        method: payForm.method,
        referenceNumber: payForm.ref,
      });
      const paidBkId = payTarget._id;
      setPayTarget(null);
      if (detailData?.booking?._id === paidBkId) {
        openBookingDetail({ _id: paidBkId });
      }
      onMutated?.();
      load();
    } catch (err) {
      showAlert({ title: 'Payment Failed', message: err.response?.data?.error || 'Could not record payment', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const confirmQuotation = (b) => {
    showConfirm({
      title: 'Confirm Quotation',
      message: `Convert ${b.bookingNumber} for ${b.customerName} into a confirmed booking?`,
      confirmText: 'Confirm',
      onConfirm: async () => {
        try {
          await api.post(`/bookings/${b._id}/confirm`);
          onMutated?.();
          load();
        } catch (err) {
          showAlert({ title: 'Confirm Failed', message: err.response?.data?.error || 'Could not confirm quotation', type: 'error' });
        }
      },
    });
  };

  const cancelBooking = (b) => {
    const depositPaise = b?.pricing?.securityDepositPaise || 0;
    const paidPaise = b?.pricing?.paidAmountPaise || 0;
    if (depositPaise > 0 || paidPaise > 0) {
      setCancelForm({
        refundDeposit: depositPaise > 0,
        refundAdvance: false,
        refundMethod: 'cash',
      });
      setCancelTarget(b);
      return;
    }
    showConfirm({
      title: 'Cancel Booking',
      message: `Cancel ${b.bookingNumber} (${b.customerName})? Reserved stock and unpaid balance will be released.`,
      confirmText: 'Cancel Booking',
      danger: true,
      onConfirm: async () => {
        try {
          await api.post(`/bookings/${b._id}/cancel`);
          onMutated?.();
          load();
        } catch (err) {
          showAlert({ title: 'Cancel Failed', message: err.response?.data?.error || 'Could not cancel booking', type: 'error' });
        }
      },
    });
  };

  const submitCancelBooking = async () => {
    if (!cancelTarget || submitting) return;
    const depositPaise = cancelTarget?.pricing?.securityDepositPaise || 0;
    const paidPaise = cancelTarget?.pricing?.paidAmountPaise || 0;
    setSubmitting(true);
    try {
      await api.post(`/bookings/${cancelTarget._id}/cancel`, {
        refundDeposit: depositPaise > 0 ? Boolean(cancelForm.refundDeposit) : false,
        refundAdvance: paidPaise > 0 ? Boolean(cancelForm.refundAdvance) : false,
        refundMethod: cancelForm.refundMethod,
      });
      const cancelledId = cancelTarget._id;
      setCancelTarget(null);
      if (detailData?.booking?._id === cancelledId) {
        openBookingDetail({ _id: cancelledId });
      }
      onMutated?.();
      load();
    } catch (err) {
      showAlert({ title: 'Cancel Failed', message: err.response?.data?.error || 'Could not cancel booking', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const statuses = ['all', 'active', 'unpaid', 'upcoming', 'confirmed', 'completed', 'quotation', 'cancelled'];
  const statusLabelMap = {
    all: t.allFilter,
    active: t.activeFilter,
    unpaid: 'Unpaid',
    upcoming: t.upcomingFilter,
    confirmed: t.confirmedFilter,
    completed: t.completedFilter,
    quotation: t.quotations,
    cancelled: 'Cancelled',
  };
  const activeFilterCount = (status !== 'all' ? 1 : 0) + (dateMode !== 'month' ? 1 : 0);

  return (
    <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
      <View style={styles.topBar}>
        <TextInput
          style={[
            styles.searchInput,
            { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
          ]}
          placeholderTextColor={themeColors.textMuted}
          placeholder={t.searchBookings}
          value={search}
          onChangeText={setSearch}
        />
        <TouchableOpacity
          onPress={() => setFilterModalOpen(true)}
          style={[
            styles.addIconBtn,
            {
              backgroundColor: activeFilterCount > 0 ? themeColors.primaryLight : themeColors.card,
              borderWidth: 1,
              borderColor: activeFilterCount > 0 ? themeColors.primary : themeColors.border,
              marginRight: can('bookings.create') ? 8 : 0,
            },
          ]}
        >
          <Ionicons
            name="options-outline"
            size={21}
            color={activeFilterCount > 0 ? themeColors.primary : themeColors.text}
          />
          {activeFilterCount > 0 && (
            <View
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: themeColors.primary,
              }}
            />
          )}
        </TouchableOpacity>
        {can('bookings.create') && (
          <TouchableOpacity style={[styles.addIconBtn, { backgroundColor: themeColors.primary }]} onPress={onOpenNewBooking}>
            <Ionicons name="add" size={24} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {activeFilterCount > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary, flex: 1 }} numberOfLines={1}>
            Filter: {status !== 'all' ? (statusLabelMap[status] || status) : 'All'}
            {' • '}
            {dateMode === 'custom'
              ? `${fromDate} to ${toDate}`
              : ({ month: 'This Month', today: 'Today', week: '7 Days', all: 'All Dates' }[dateMode] || dateMode)}
          </Text>
          <TouchableOpacity
            onPress={() => {
              setStatus('all');
              setDateMode('month');
              const r = getRangeForPreset('month');
              setFromDate(r.from);
              setToDate(r.to);
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.danger }}>Reset</Text>
          </TouchableOpacity>
        </View>
      )}

      <Modal
        visible={filterModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFilterModalOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setFilterModalOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'flex-end' }}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => { }}
            style={{
              backgroundColor: themeColors.card,
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              padding: 18,
              paddingBottom: 28,
              borderTopWidth: 1,
              borderColor: themeColors.border,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: themeColors.text }}>Filter Bookings</Text>
              <TouchableOpacity onPress={() => setFilterModalOpen(false)}>
                <Ionicons name="close" size={24} color={themeColors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Status</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              {statuses.map((st) => {
                const active = status === st;
                return (
                  <TouchableOpacity
                    key={st}
                    onPress={() => setStatus(st)}
                    style={[
                      styles.chip,
                      { marginRight: 0, backgroundColor: themeColors.bg, borderColor: themeColors.border },
                      active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: themeColors.text }, active && styles.chipTextActive]}>
                      {(statusLabelMap[st] || st).toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Date Period</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: dateMode === 'custom' ? 12 : 18 }}>
              {[
                { key: 'month', label: 'This Month' },
                { key: 'today', label: 'Today' },
                { key: 'week', label: '7 Days' },
                { key: 'all', label: 'All' },
                { key: 'custom', label: 'Custom Date' },
              ].map((dm) => {
                const active = dateMode === dm.key;
                return (
                  <TouchableOpacity
                    key={dm.key}
                    onPress={() => {
                      setDateMode(dm.key);
                      if (dm.key !== 'custom') {
                        const r = getRangeForPreset(dm.key);
                        setFromDate(r.from);
                        setToDate(r.to);
                      }
                    }}
                    style={[
                      styles.chip,
                      {
                        marginRight: 0,
                        backgroundColor: active ? themeColors.secondary : themeColors.bg,
                        borderColor: active ? themeColors.secondary : themeColors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? '#fff' : themeColors.text }]}>
                      {dm.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {dateMode === 'custom' && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                <DatePickerField
                  value={fromDate}
                  onChange={(v) => {
                    setFromDate(v);
                    if (toDate && v > toDate) setToDate(v);
                  }}
                  themeColors={themeColors}
                  style={{ flex: 1 }}
                />
                <DatePickerField
                  value={toDate}
                  onChange={(v) => {
                    if (fromDate && v < fromDate) {
                      showAlert({ title: 'Invalid Date Range', message: 'To date cannot be before From date', type: 'error' });
                      return;
                    }
                    setToDate(v);
                  }}
                  themeColors={themeColors}
                  style={{ flex: 1 }}
                />
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={() => {
                  setStatus('all');
                  setDateMode('month');
                  const r = getRangeForPreset('month');
                  setFromDate(r.from);
                  setToDate(r.to);
                }}
                style={[styles.submitBtn, { flex: 1, marginTop: 0, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border }]}
              >
                <Text style={[styles.submitText, { color: themeColors.text }]}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setFilterModalOpen(false)}
                style={[styles.submitBtn, { flex: 2, marginTop: 0, backgroundColor: themeColors.primary }]}
              >
                <Text style={styles.submitText}>Apply Filters</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <FlatList
        data={bookings.filter(Boolean)}
        keyExtractor={(item, idx) => String(item?._id || idx)}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews
        contentContainerStyle={{ padding: 16, paddingBottom: 32, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(false)} />}
        ListEmptyComponent={
          initialLoading ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 60 }}>
              <ActivityIndicator size="large" color={themeColors.primary} />
              <Text style={{ color: themeColors.textMuted, fontSize: 14, fontWeight: '600', marginTop: 10 }}>
                {t.loadingBookings}
              </Text>
            </View>
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 60 }}>
              <Ionicons name="calendar-outline" size={40} color={themeColors.textMuted} />
              <Text style={{ color: themeColors.textMuted, fontSize: 15, fontWeight: '700', marginTop: 10 }}>
                {t.noDataFound}
              </Text>
            </View>
          )
        }
        renderItem={({ item: b }) => {
          const stStyle = getBookingStatusStyle(b.status, themeColors);
          return (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => openBookingDetail(b)}
              style={[
                styles.card,
                shadow,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.bkNum, { color: themeColors.text, fontSize: fs(15) }]}>{b.bookingNumber}</Text>
                <View style={[styles.statusPill, { backgroundColor: stStyle.bg }]}>
                  <Text style={[styles.statusText, { color: stStyle.text, fontSize: fs(11) }]}>{b.status.toUpperCase()}</Text>
                </View>
              </View>
              <Text style={[styles.custName, { color: themeColors.text, fontSize: fs(16) }]}>
                {b.customerName}{b.customerPhone ? ` • ${b.customerPhone}` : ''}
              </Text>
              <Text style={[styles.itemsText, { color: themeColors.textMuted, fontSize: fs(13) }]} numberOfLines={2}>
                {(b.items || [])
                  .map((i) => `${i.equipmentName}${i.assetCode ? ` (${i.assetCode})` : ''} × ${i.quantity}`)
                  .join(', ')}
              </Text>
              {(() => {
                const live = getLiveHourlyInfo(b, nowTick);
                if (live) {
                  const bg = live.isPaused ? '#FEF3C7' : live.overtimeHrs > 0 ? '#FEE2E2' : themeColors.primaryLight;
                  const fg = live.isPaused ? '#B45309' : live.overtimeHrs > 0 ? colors.danger : themeColors.primary;
                  return (
                    <View style={{ marginTop: 8, backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, gap: 6 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <Text style={{ color: fg, fontSize: fs(12), fontWeight: '800', flex: 1 }}>
                          {live.isPaused ? 'PAUSED • ' : '⏱ '}{live.label}{live.overtimeHrs > 0 ? ` (+${live.overtimeHrs}h)` : ''}
                        </Text>
                        <Text style={{ color: fg, fontSize: fs(13), fontWeight: '800' }}>
                          Est. {formatINR(live.estPaise)}
                        </Text>
                      </View>
                      {can(['dispatch.manage', 'bookings.edit']) && (
                        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                          <TouchableOpacity
                            onPress={(e) => {
                              e?.stopPropagation?.();
                              toggleBookingTimer(b);
                            }}
                            style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, backgroundColor: fg }}
                          >
                            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>
                              {live.isPaused ? 'Resume Timer' : 'Pause Timer'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                }
                const period = getLivePeriodInfo(b, nowTick);
                if (!period) return null;
                return (
                  <View style={{ marginTop: 6, backgroundColor: period.isOverdue ? '#FEE2E2' : themeColors.primaryLight, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: period.isOverdue ? colors.danger : themeColors.primary, fontSize: fs(12), fontWeight: '800' }}>
                      {period.isOverdue ? '⚠' : '⏱'} Out: {period.elapsedLabel}
                    </Text>
                    <Text style={{ color: period.isOverdue ? colors.danger : themeColors.primary, fontSize: fs(12), fontWeight: '800' }}>
                      {period.statusLabel}
                    </Text>
                  </View>
                );
              })()}
              <View style={[styles.rowBetween, { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }]}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.meta, { color: themeColors.textMuted, fontSize: fs(12) }]}>
                    {(b.items || []).some((it) => it.rentalUnit === 'hour')
                      ? `${formatDateTime(b.startDate)} → ${formatDateTime(b.endDate)}`
                      : `${formatDate(b.startDate)} → ${formatDate(b.endDate)}`}
                  </Text>
                  {['active', 'dispatched'].includes(b.status) && !(b.items || []).some((it) => it.rentalUnit === 'hour') && b.endDate && (
                    <Text style={[styles.meta, { color: themeColors.textMuted, fontSize: fs(11), marginTop: 2 }]}>
                      Return due: {formatDateTime(b.endDate)}
                    </Text>
                  )}
                  <Text style={[styles.meta, { color: themeColors.textMuted, fontSize: fs(11), marginTop: 2 }]}>
                    Created: {formatDateTime(b.createdAt)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.total, { color: themeColors.text, fontSize: fs(17) }]}>
                    {formatINR(b.pricing?.totalAmountPaise)}
                  </Text>
                  {(b.pricing?.discountPaise || 0) > 0 && (
                    <Text style={{ fontSize: fs(11), fontWeight: '700', color: themeColors.warning, marginTop: 1 }}>
                      Booking: {formatINR((b.pricing?.totalAmountPaise || 0) + (b.pricing?.discountPaise || 0))} • Disc: -{formatINR(b.pricing?.discountPaise)}
                    </Text>
                  )}
                  <Text style={{ fontSize: fs(12), fontWeight: '700', color: b.pricing?.balancePaise > 0 ? themeColors.danger : themeColors.success }}>
                    Bal {formatINR(b.pricing?.balancePaise)}
                  </Text>
                  {b.status !== 'quotation' && b.status !== 'cancelled' && (isOwner || can('reports.view')) && (() => {
                    const netPaise = b.netProfitPaise ?? (((b.pricing?.paidAmountPaise || 0) + (b.returnInfo?.depositDeductedPaise || 0)) - (b.bookingExpensePaise || 0));
                    return (
                      <Text style={{ fontSize: fs(11), fontWeight: '800', color: netPaise >= 0 ? themeColors.success : themeColors.danger, marginTop: 2 }}>
                        Net Profit: {formatINR(netPaise)}
                      </Text>
                    );
                  })()}
                </View>
              </View>

              <View style={styles.actions}>
                {b.status === 'quotation' && can('bookings.confirm') && (
                  <TouchableOpacity
                    style={[styles.actBtn, { backgroundColor: colors.primary }]}
                    onPress={() => confirmQuotation(b)}
                  >
                    <Text style={styles.actText}>Confirm</Text>
                  </TouchableOpacity>
                )}
                {b.status === 'confirmed' && can('dispatch.manage') && (
                  <TouchableOpacity
                    style={[styles.actBtn, { backgroundColor: colors.secondary }]}
                    onPress={() => handleQuickDispatch(b)}
                  >
                    <Text style={styles.actText}>{t.dispatch}</Text>
                  </TouchableOpacity>
                )}
                {(b.status === 'active' || b.status === 'dispatched') && can('returns.manage') && (
                  <TouchableOpacity
                    style={[styles.actBtn, { backgroundColor: colors.warning }]}
                    onPress={() => openReturnModal(b)}
                  >
                    <Text style={styles.actText}>{t.returnItem}</Text>
                  </TouchableOpacity>
                )}
                {b.pricing?.balancePaise > 0 && b.status !== 'cancelled' && can('payments.record') && (
                  <TouchableOpacity
                    style={[styles.actBtn, { backgroundColor: colors.primary }]}
                    onPress={() => {
                      setPayForm({
                        amountRupees: formatPaiseForInput(b.pricing?.balancePaise),
                        method: 'upi',
                        ref: '',
                      });
                      setPayTarget(b);
                    }}
                  >
                    <Text style={styles.actText}>{t.pay}</Text>
                  </TouchableOpacity>
                )}
                {user?.isWhatsappNumber === false || (b.customerPhone && b.customerId?.isWhatsappNumber === false) ? (
                  <TouchableOpacity
                    style={[styles.actBtn, { backgroundColor: '#0284C7' }]}
                    onPress={() => shareBookingBySms(b, business?.name)}
                  >
                    <Text style={styles.actText}>SMS</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.actBtn, { backgroundColor: '#16A34A' }]}
                    onPress={() => shareBookingOnWhatsApp(b, business?.name)}
                  >
                    <Text style={styles.actText}>{t.whatsapp}</Text>
                  </TouchableOpacity>
                )}
                {!['completed', 'cancelled'].includes(b.status) && can('bookings.cancel') && (
                  <TouchableOpacity
                    style={[styles.actBtn, { backgroundColor: themeColors.danger }]}
                    onPress={() => cancelBooking(b)}
                  >
                    <Text style={styles.actText}>Cancel</Text>
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
          );
        }}
        ListFooterComponent={
          bkPagination?.hasMore ? (
            <TouchableOpacity
              disabled={loadingMore}
              onPress={() => load(true, (bkPagination.page || 1) + 1, true)}
              style={{
                marginHorizontal: 16,
                marginVertical: 12,
                paddingVertical: 12,
                borderRadius: 12,
                backgroundColor: themeColors.primaryLight,
                alignItems: 'center',
              }}
            >
              <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13 }}>
                {loadingMore ? 'Loading more...' : `Load More (${bookings.length} of ${bkPagination.total})`}
              </Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Dispatch Modal */}
      <Modal visible={!!dispatchTarget} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDispatchTarget(null)}>
        <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.modalHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>
              Dispatch {dispatchTarget?.bookingNumber}
            </Text>
            <TouchableOpacity onPress={() => setDispatchTarget(null)}>
              <Ionicons name="close" size={26} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={[styles.fieldLabel, { color: themeColors.textMuted, marginBottom: 0 }]}>
                Dispatch Start Time (12-Hour)
              </Text>
              <TouchableOpacity
                onPress={() => setDispatchForm((p) => ({ ...p, startTimeStr: formatTime12(new Date()) }))}
              >
                <Text style={{ color: themeColors.primary, fontSize: 12, fontWeight: '700' }}>Set Now</Text>
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 12 }}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                placeholderTextColor={themeColors.textMuted}
                placeholder="09:00 AM"
                value={dispatchForm.startTimeStr}
                onChangeText={(v) => setDispatchForm({ ...dispatchForm, startTimeStr: v })}
              />
              {['AM', 'PM'].map((mer) => {
                const active = getAmPm(dispatchForm.startTimeStr) === mer;
                return (
                  <TouchableOpacity
                    key={mer}
                    onPress={() => setDispatchForm((p) => ({ ...p, startTimeStr: applyAmPm(p.startTimeStr, mer) }))}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 12,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: active ? themeColors.primary : themeColors.border,
                      backgroundColor: active ? themeColors.primary : themeColors.card,
                    }}
                  >
                    <Text style={{ color: active ? '#fff' : themeColors.text, fontWeight: '800', fontSize: 12 }}>{mer}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: themeColors.border,
                backgroundColor: themeColors.card,
                marginBottom: 12,
              }}
            >
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.text }}>
                  Track Meter & Fuel
                </Text>
                <Text style={{ fontSize: 11, color: themeColors.textMuted, marginTop: 2 }}>
                  Optional odometer / hour-meter & fuel check
                </Text>
              </View>
              <Switch
                value={!!dispatchForm.showMeterFuel}
                onValueChange={(v) => setDispatchForm((p) => ({ ...p, showMeterFuel: v }))}
                trackColor={{ false: themeColors.border, true: themeColors.primary }}
                thumbColor="#fff"
              />
            </View>
            {dispatchForm.showMeterFuel && (
              <>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Starting Meter Reading (optional)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                  placeholderTextColor={themeColors.textMuted}
                  keyboardType="numeric"
                  placeholder="e.g. 1420"
                  value={dispatchForm.startMeter}
                  onChangeText={(v) => setDispatchForm({ ...dispatchForm, startMeter: v })}
                />
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Fuel Level</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                  placeholderTextColor={themeColors.textMuted}
                  value={dispatchForm.fuelLevel}
                  onChangeText={(v) => setDispatchForm({ ...dispatchForm, fuelLevel: v })}
                />
              </>
            )}
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Checklist / Handover Notes</Text>
            <TextInput
              style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="Condition & accessories checked"
              value={dispatchForm.notes}
              onChangeText={(v) => setDispatchForm({ ...dispatchForm, notes: v })}
            />
            <TouchableOpacity
              disabled={submitting}
              style={[styles.submitBtn, { backgroundColor: themeColors.primary, opacity: submitting ? 0.6 : 1 }]}
              onPress={submitDispatch}
            >
              {submitting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.submitText}>Confirm Dispatch</Text>}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Return Modal */}
      <Modal visible={!!returnTarget} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setReturnTarget(null)}>
        <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.modalHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>
              Return {returnTarget?.bookingNumber}
            </Text>
            <TouchableOpacity onPress={() => setReturnTarget(null)}>
              <Ionicons name="close" size={26} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={[styles.fieldLabel, { color: themeColors.textMuted, marginBottom: 0 }]}>
                Return Date & Time
              </Text>
              <TouchableOpacity
                onPress={() => {
                  const nowD = toYMD(new Date());
                  const nowT = formatTime12(new Date());
                  const nextEst = computeReturnAutoHours(returnTarget, nowD, nowT, returnForm.endMeter);
                  setReturnForm((p) => ({
                    ...p,
                    endDateStr: nowD,
                    endTimeStr: nowT,
                    ...(p.billingMode === 'estimated' && nextEst
                      ? { finalHours: nextEst }
                      : {}),
                  }));
                  if (returnForm.billingMode === 'estimated' && nextEst) {
                    setItemHoursMap(applyAllItemHours(returnTarget?.items, nextEst));
                  }
                }}
              >
                <Text style={{ color: themeColors.primary, fontSize: 12, fontWeight: '700' }}>Set Now</Text>
              </TouchableOpacity>
            </View>
            <DatePickerField
              value={returnForm.endDateStr}
              showTime
              timeValue={time12To24(returnForm.endTimeStr)}
              onTimeChange={(nextTime24, nextDate) => {
                const nextT12 = formatTime12(buildDateWithTime(new Date(), nextTime24));
                const dStr = nextDate || returnForm.endDateStr;
                const nextEst = computeReturnAutoHours(returnTarget, dStr, nextT12, returnForm.endMeter);
                setReturnForm((p) => ({
                  ...p,
                  endDateStr: dStr,
                  endTimeStr: nextT12,
                  ...(p.billingMode === 'estimated' && nextEst
                    ? { finalHours: nextEst }
                    : {}),
                }));
                if (returnForm.billingMode === 'estimated' && nextEst) {
                  setItemHoursMap(applyAllItemHours(returnTarget?.items, nextEst));
                }
              }}
              onChange={(v) => {
                const nextEst = computeReturnAutoHours(returnTarget, v, returnForm.endTimeStr, returnForm.endMeter);
                setReturnForm((p) => ({
                  ...p,
                  endDateStr: v,
                  ...(p.billingMode === 'estimated' && nextEst
                    ? { finalHours: nextEst }
                    : {}),
                }));
                if (returnForm.billingMode === 'estimated' && nextEst) {
                  setItemHoursMap(applyAllItemHours(returnTarget?.items, nextEst));
                }
              }}
              themeColors={themeColors}
            />
            {(returnTarget?.items || []).some((it) => it.rentalUnit === 'hour') && (() => {
              const hourlyEntries = (returnTarget?.items || [])
                .map((it, idx) => ({ it, idx, key: getReturnItemKey(it, idx) }))
                .filter((e) => e.it.rentalUnit === 'hour');
              const hourlyItems = hourlyEntries.map((e) => e.it);
              const isMultiHourly = hourlyEntries.length >= 2;
              const bookedHrs = hourlyItems[0]?.duration ? String(hourlyItems[0].duration) : '1';
              const bookedPaise = hourlyItems.reduce(
                (acc, it) => acc + (it.lineTotalPaise || Math.round((it.unitRatePaise || 0) * (it.duration || 1) * (it.quantity || 1))),
                0
              );
              const estHrs = computeReturnAutoHours(returnTarget, returnForm.endDateStr, returnForm.endTimeStr, returnForm.endMeter) || bookedHrs;
              const estPaise = hourlyItems.reduce(
                (acc, it) => acc + Math.round((it.unitRatePaise || 0) * Number(estHrs || 0) * (it.quantity || 1)),
                0
              );
              const finalPaise = isMultiHourly
                ? hourlyEntries.reduce((acc, { it, key }) => {
                    const h = Number(itemHoursMap[key] ?? it.duration ?? 0);
                    return acc + (Number.isFinite(h) && h > 0 ? Math.round((it.unitRatePaise || 0) * h * (it.quantity || 1)) : 0);
                  }, 0)
                : Number(returnForm.finalHours) > 0
                  ? hourlyItems.reduce(
                      (acc, it) => acc + Math.round((it.unitRatePaise || 0) * Number(returnForm.finalHours) * (it.quantity || 1)),
                      0
                    )
                  : bookedPaise;
              return (
                <View style={{ backgroundColor: themeColors.primaryLight, padding: 12, borderRadius: 12, marginBottom: 12 }}>
                  <Text style={{ color: themeColors.primary, fontSize: 12, fontWeight: '800', marginBottom: 4 }}>
                    Choose Final Hourly Amount
                  </Text>
                  {returnTarget?.dispatchInfo?.dispatchedAt && (
                    <Text style={{ color: themeColors.textMuted, fontSize: 11, marginBottom: 8 }}>
                      Started: {formatDateTime(returnTarget.dispatchInfo.dispatchedAt)}
                    </Text>
                  )}
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                    <TouchableOpacity
                      onPress={() => {
                        setReturnForm((p) => ({ ...p, billingMode: 'booked', finalHours: bookedHrs }));
                        if (isMultiHourly) setItemHoursMap(getBookedItemHoursMap(returnTarget?.items));
                      }}
                      style={{
                        flex: 1,
                        padding: 10,
                        borderRadius: 10,
                        borderWidth: returnForm.billingMode === 'booked' ? 2 : 1,
                        borderColor: returnForm.billingMode === 'booked' ? themeColors.primary : themeColors.border,
                        backgroundColor: themeColors.card,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>Booked Amount</Text>
                      <Text style={{ fontSize: 14, fontWeight: '800', color: themeColors.text, marginTop: 2 }}>
                        {formatINR(bookedPaise)}
                      </Text>
                      <Text style={{ fontSize: 11, color: themeColors.primary, fontWeight: '600' }}>
                        {isMultiHourly ? 'Per item booked' : `${bookedHrs} hrs`}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        setReturnForm((p) => ({ ...p, billingMode: 'estimated', finalHours: estHrs }));
                        if (isMultiHourly) setItemHoursMap(applyAllItemHours(returnTarget?.items, estHrs));
                      }}
                      style={{
                        flex: 1,
                        padding: 10,
                        borderRadius: 10,
                        borderWidth: returnForm.billingMode === 'estimated' ? 2 : 1,
                        borderColor: returnForm.billingMode === 'estimated' ? themeColors.primary : themeColors.border,
                        backgroundColor: themeColors.card,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>Time Estimated</Text>
                      <Text style={{ fontSize: 14, fontWeight: '800', color: themeColors.text, marginTop: 2 }}>
                        {formatINR(estPaise)}
                      </Text>
                      <Text style={{ fontSize: 11, color: themeColors.primary, fontWeight: '600' }}>
                        {estHrs} hrs
                      </Text>
                    </TouchableOpacity>
                  </View>
                  {isMultiHourly ? (
                    <View style={{ marginBottom: 6 }}>
                      <Text style={[styles.fieldLabel, { color: themeColors.textMuted, marginBottom: 6 }]}>
                        Final Hours per Item (editable)
                      </Text>
                      {hourlyEntries.map(({ it, key }) => {
                        const rawVal = itemHoursMap[key] ?? String(it.duration || 1);
                        const hNum = Number(rawVal);
                        const linePaise = Number.isFinite(hNum) && hNum > 0
                          ? Math.round((it.unitRatePaise || 0) * hNum * (it.quantity || 1))
                          : 0;
                        return (
                          <View
                            key={key}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              paddingVertical: 8,
                              paddingHorizontal: 10,
                              borderRadius: 10,
                              backgroundColor: themeColors.card,
                              borderWidth: 1,
                              borderColor: themeColors.border,
                              marginBottom: 8,
                            }}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.text }}>
                                {it.equipmentName}{it.assetCode ? ` (${it.assetCode})` : ''}
                              </Text>
                              <Text style={{ fontSize: 11, color: themeColors.textMuted, marginTop: 2 }}>
                                {formatINR(it.unitRatePaise || 0)}/hr{(it.quantity || 1) > 1 ? ` × ${it.quantity}` : ''} • {formatINR(linePaise)}
                              </Text>
                            </View>
                            <View style={{ width: 84 }}>
                              <TextInput
                                style={[
                                  styles.input,
                                  {
                                    marginBottom: 0,
                                    textAlign: 'center',
                                    paddingVertical: 8,
                                    paddingHorizontal: 8,
                                    backgroundColor: themeColors.bg,
                                    borderColor: themeColors.primary,
                                    color: themeColors.text,
                                  },
                                ]}
                                keyboardType="decimal-pad"
                                value={String(rawVal)}
                                onChangeText={(v) => {
                                  setReturnForm((p) => ({ ...p, billingMode: 'custom' }));
                                  setItemHoursMap((prev) => ({ ...prev, [key]: v }));
                                }}
                              />
                              <Text style={{ fontSize: 10, textAlign: 'center', color: themeColors.textMuted, marginTop: 2 }}>
                                hrs
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : (
                    <>
                      <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
                        Final Billable Hours (editable)
                      </Text>
                      <TextInput
                        style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.primary, color: themeColors.text, marginBottom: 4 }]}
                        keyboardType="decimal-pad"
                        value={returnForm.finalHours}
                        onChangeText={(v) => setReturnForm((p) => ({ ...p, billingMode: 'custom', finalHours: v }))}
                      />
                    </>
                  )}
                  <Text style={{ color: themeColors.primary, fontSize: 12, fontWeight: '800' }}>
                    Selected Hourly Charge: {formatINR(finalPaise)}
                  </Text>
                </View>
              );
            })()}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: themeColors.border,
                backgroundColor: themeColors.card,
                marginBottom: 12,
              }}
            >
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.text }}>
                  Track Meter & Fuel
                </Text>
                <Text style={{ fontSize: 11, color: themeColors.textMuted, marginTop: 2 }}>
                  {returnTarget?.dispatchInfo?.startMeterReading !== undefined &&
                    returnTarget?.dispatchInfo?.startMeterReading !== null
                    ? `Start Meter: ${returnTarget.dispatchInfo.startMeterReading}`
                    : 'Optional ending meter reading'}
                </Text>
              </View>
              <Switch
                value={!!returnForm.showMeterFuel}
                onValueChange={(v) => setReturnForm((p) => ({ ...p, showMeterFuel: v }))}
                trackColor={{ false: themeColors.border, true: themeColors.primary }}
                thumbColor="#fff"
              />
            </View>
            {returnForm.showMeterFuel && (
              <>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Ending Meter Reading</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                  placeholderTextColor={themeColors.textMuted}
                  keyboardType="numeric"
                  placeholder="e.g. 1428"
                  value={returnForm.endMeter}
                  onChangeText={(v) => {
                    const nextEst = computeReturnAutoHours(returnTarget, returnForm.endDateStr, returnForm.endTimeStr, v);
                    setReturnForm((p) => ({
                      ...p,
                      endMeter: v,
                      ...(p.billingMode === 'estimated' && nextEst
                        ? { finalHours: nextEst }
                        : {}),
                    }));
                    if (returnForm.billingMode === 'estimated' && nextEst) {
                      setItemHoursMap(applyAllItemHours(returnTarget?.items, nextEst));
                    }
                  }}
                />
              </>
            )}
            {(returnTarget?.items || []).some((it) => (it.quantity || 1) > 1) && (
              <View style={{ marginBottom: 10 }}>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Return Quantities (Partial Return Supported)</Text>
                {(returnTarget?.items || []).map((it, idx) => {
                  const total = it.quantity || 1;
                  const returned = it.returnedQuantity || 0;
                  const remaining = Math.max(0, total - returned);
                  if (remaining === 0) return null;
                  const itemKey = getReturnItemKey(it, idx);
                  return (
                    <View key={itemKey} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <Text style={{ flex: 1, color: themeColors.text, fontSize: 13, fontWeight: '600' }}>
                        {it.equipmentName}{it.assetCode ? ` (${it.assetCode})` : ''} (Remaining: {remaining}/{total})
                      </Text>
                      <TextInput
                        style={[styles.input, { width: 84, marginBottom: 0, textAlign: 'center', backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                        keyboardType="number-pad"
                        value={returnQtyMap[itemKey] ?? String(remaining)}
                        onChangeText={(v) => setReturnQtyMap((prev) => ({ ...prev, [itemKey]: v }))}
                      />
                    </View>
                  );
                })}
              </View>
            )}
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Return Condition</Text>
            <View style={styles.condRow}>
              {['good', 'fair', 'needs_repair'].map((c) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => setReturnForm({ ...returnForm, condition: c })}
                  style={[
                    styles.condPill,
                    { backgroundColor: themeColors.card, borderColor: themeColors.border },
                    returnForm.condition === c && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                  ]}
                >
                  <Text style={[styles.condText, { color: themeColors.textMuted }, returnForm.condition === c && styles.condTextActive]}>
                    {c.replace('_', ' ').toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Damage Charge (₹)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="0"
              keyboardType="numeric"
              value={returnForm.damageRupees}
              onChangeText={(v) => setReturnForm({ ...returnForm, damageRupees: v })}
            />
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Late Fee (₹)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="0"
              keyboardType="numeric"
              value={returnForm.lateRupees}
              onChangeText={(v) => setReturnForm({ ...returnForm, lateRupees: v })}
            />
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
              Deduct from Security Deposit (₹) • Held: {formatINR(returnTarget?.pricing?.securityDepositPaise || 0)}
            </Text>
            <TextInput
              style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="0"
              keyboardType="numeric"
              value={returnForm.depositDeductRupees}
              onChangeText={(v) => setReturnForm({ ...returnForm, depositDeductRupees: v })}
            />
            <TouchableOpacity
              disabled={submitting}
              style={[styles.submitBtn, { backgroundColor: themeColors.primary, opacity: submitting ? 0.6 : 1 }]}
              onPress={submitReturn}
            >
              {submitting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.submitText}>Complete Return</Text>}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Payment Modal */}
      <Modal visible={!!payTarget} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPayTarget(null)}>
        <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.modalHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>
              Record Payment — {payTarget?.bookingNumber}
            </Text>
            <TouchableOpacity onPress={() => setPayTarget(null)}>
              <Ionicons name="close" size={26} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 18 }}>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Amount (₹)<ReqStar /></Text>
            <TextInput
              style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
              keyboardType="numeric"
              value={payForm.amountRupees}
              onChangeText={(v) => setPayForm({ ...payForm, amountRupees: v })}
            />
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Method</Text>
            <View style={styles.condRow}>
              {['upi', 'cash', 'bank_transfer'].map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => setPayForm({ ...payForm, method: m })}
                  style={[
                    styles.condPill,
                    { backgroundColor: themeColors.card, borderColor: themeColors.border },
                    payForm.method === m && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                  ]}
                >
                  <Text style={[styles.condText, { color: themeColors.textMuted }, payForm.method === m && styles.condTextActive]}>
                    {m.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>UPI / Reference No. (optional)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
              value={payForm.ref}
              onChangeText={(v) => setPayForm({ ...payForm, ref: v })}
            />
            <TouchableOpacity
              disabled={submitting}
              style={[styles.submitBtn, { backgroundColor: themeColors.primary, opacity: submitting ? 0.6 : 1 }]}
              onPress={submitPayment}
            >
              {submitting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.submitText}>Save Payment</Text>}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Booking Details Modal */}
      <Modal
        visible={!!detailData && !invoicePreviewBk && !editBookingTarget}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => (chargeStaffPickerOpen ? setChargeStaffPickerOpen(false) : expStaffPickerOpen ? setExpStaffPickerOpen(false) : setDetailData(null))}
      >
        <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.modalHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.text, fontSize: fs(18) }]}>
              {detailData?.booking?.bookingNumber || 'Booking Details'}
            </Text>
            <TouchableOpacity onPress={() => setDetailData(null)}>
              <Ionicons name="close" size={26} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          {detailData?.booking && (() => {
            const bk = detailData.booking;
            const p = bk.pricing || {};
            const ri = bk.returnInfo || {};
            const stStyle = getBookingStatusStyle(bk.status, themeColors);
            return (
              <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
                <View style={[styles.card, shadow, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.bkNum, { color: themeColors.text, fontSize: fs(16), flex: 1, paddingRight: 8 }]}>{bk.customerName}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {(() => {
                        const unitLabels = Array.from(
                          new Set((bk.items || []).map((it) => String(it.rentalUnit || 'day').toUpperCase()))
                        );
                        if (unitLabels.length === 0) return null;
                        return (
                          <View style={[styles.statusPill, { backgroundColor: themeColors.primaryLight }]}>
                            <Text style={[styles.statusText, { color: themeColors.primary, fontSize: fs(10) }]}>
                              {unitLabels.join(' / ')}
                            </Text>
                          </View>
                        );
                      })()}
                      <View style={[styles.statusPill, { backgroundColor: stStyle.bg }]}>
                        <Text style={[styles.statusText, { color: stStyle.text, fontSize: fs(11) }]}>{bk.status.toUpperCase()}</Text>
                      </View>
                    </View>
                  </View>
                  <Text style={[styles.meta, { color: themeColors.textMuted, marginTop: 4, fontSize: fs(13) }]}>
                    {bk.customerPhone}
                  </Text>
                  {!!bk.siteLocation && (
                    <Text style={[styles.meta, { color: themeColors.textMuted, marginTop: 2, fontSize: fs(13) }]}>
                      Site Location: {bk.siteLocation}
                    </Text>
                  )}
                  {bk.customAttributes && Object.keys(bk.customAttributes).length > 0 && (
                    <View style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: themeColors.border }}>
                      {Object.entries(bk.customAttributes).map(([k, v]) => (
                        <Text key={k} style={[styles.meta, { color: themeColors.textMuted, marginTop: 2 }]}>
                          {k.replace(/_/g, ' ')}: {String(v)}
                        </Text>
                      ))}
                    </View>
                  )}
                  {(() => {
                    const isHourlyBk = (bk.items || []).some((it) => it.rentalUnit === 'hour');
                    const startText = isHourlyBk ? formatDateTime(bk.startDate) : formatDate(bk.startDate);
                    const endText = isHourlyBk ? formatDateTime(bk.endDate) : formatDate(bk.endDate);
                    return (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                        <View style={{ flex: 1, backgroundColor: themeColors.bg, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: themeColors.border }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: themeColors.textMuted, textTransform: 'uppercase' }}>Start</Text>
                          <Text style={{ fontSize: fs(12), fontWeight: '700', color: themeColors.text, marginTop: 2 }}>{startText}</Text>
                        </View>
                        <View style={{ flex: 1, backgroundColor: themeColors.bg, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: themeColors.border }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: themeColors.textMuted, textTransform: 'uppercase' }}>End</Text>
                          <Text style={{ fontSize: fs(12), fontWeight: '700', color: themeColors.text, marginTop: 2 }}>{endText}</Text>
                        </View>
                      </View>
                    );
                  })()}
                  <Text style={[styles.meta, { color: themeColors.textMuted, marginTop: 6 }]}>
                    Created: {formatDateTime(bk.createdAt)}
                  </Text>
                  {(() => {
                    const live = getLiveHourlyInfo(bk, nowTick);
                    if (live) {
                      const bg = live.isPaused ? '#FEF3C7' : live.overtimeHrs > 0 ? '#FEE2E2' : themeColors.primaryLight;
                      const fg = live.isPaused ? '#B45309' : live.overtimeHrs > 0 ? colors.danger : themeColors.primary;
                      return (
                        <View style={{ marginTop: 8, backgroundColor: bg, padding: 10, borderRadius: 10 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <View style={{ flex: 1, marginRight: 8 }}>
                              <Text style={{ color: fg, fontSize: fs(12), fontWeight: '800' }}>
                                {live.isPaused ? 'Timer Paused: ' : '⏱ Live Running: '}{live.label}
                              </Text>
                              {live.overtimeHrs > 0 && (
                                <Text style={{ color: colors.danger, fontSize: fs(11), fontWeight: '800', marginTop: 2 }}>
                                  ⚠ Crossed booked hours by +{live.overtimeHrs} hrs
                                </Text>
                              )}
                              <Text style={{ color: themeColors.textMuted, fontSize: fs(11), marginTop: 2 }}>
                                Started: {formatDateTime(bk.dispatchInfo.dispatchedAt)}
                              </Text>
                            </View>
                            <View style={{ alignItems: 'flex-end', gap: 6 }}>
                              <Text style={{ color: fg, fontSize: fs(14), fontWeight: '800' }}>
                                Est. {formatINR(live.estPaise)}
                              </Text>
                              {can(['dispatch.manage', 'bookings.edit']) && (
                                <TouchableOpacity
                                  onPress={() => toggleBookingTimer(bk)}
                                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: fg }}
                                >
                                  <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>
                                    {live.isPaused ? 'Resume Timer' : 'Pause Timer'}
                                  </Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        </View>
                      );
                    }
                    const period = getLivePeriodInfo(bk, nowTick);
                    if (period) {
                      return (
                        <View style={{ marginTop: 8, backgroundColor: period.isOverdue ? '#FEE2E2' : themeColors.primaryLight, padding: 10, borderRadius: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={{ color: period.isOverdue ? colors.danger : themeColors.primary, fontSize: fs(12), fontWeight: '800' }}>
                              {period.isOverdue ? '⚠' : '⏱'} {period.unit.toUpperCase()} Tracking • Out: {period.elapsedLabel}
                            </Text>
                            <Text style={{ color: themeColors.textMuted, fontSize: fs(11), marginTop: 2 }}>
                              Started: {formatDateTime(period.startedAt)}
                            </Text>
                          </View>
                          <Text style={{ color: period.isOverdue ? colors.danger : themeColors.primary, fontSize: fs(13), fontWeight: '800' }}>
                            {period.statusLabel}
                          </Text>
                        </View>
                      );
                    }
                    const hourlyItems = (bk.items || []).filter((it) => it.rentalUnit === 'hour');
                    if (bk.status === 'completed' && hourlyItems.length > 0 && bk.dispatchInfo?.dispatchedAt && ri.returnedAt) {
                      const elapsedMs = Math.max(
                        0,
                        new Date(ri.returnedAt).getTime() - new Date(bk.dispatchInfo.dispatchedAt).getTime() - (bk.dispatchInfo?.totalPausedMs || 0)
                      );
                      const totalSecs = Math.floor(elapsedMs / 1000);
                      const hrs = Math.floor(totalSecs / 3600);
                      const mins = Math.floor((totalSecs % 3600) / 60);
                      const secs = totalSecs % 60;
                      const decimalHrs = Math.max(0.25, Math.round((elapsedMs / 3600000) * 100) / 100);
                      const estPaise = hourlyItems.reduce(
                        (acc, it) => acc + Math.round((it.unitRatePaise || 0) * decimalHrs * (it.quantity || 1)),
                        0
                      );
                      return (
                        <View style={{ marginTop: 8, backgroundColor: themeColors.primaryLight, padding: 10, borderRadius: 10 }}>
                          <View style={styles.rowBetween}>
                            <Text style={{ color: themeColors.primary, fontSize: fs(12), fontWeight: '800' }}>
                              ⏱ Time Used: {hrs}h {String(mins).padStart(2, '0')}m {String(secs).padStart(2, '0')}s ({decimalHrs} hrs)
                            </Text>
                            <Text style={{ color: themeColors.primary, fontSize: fs(13), fontWeight: '800' }}>
                              Est. {formatINR(estPaise)}
                            </Text>
                          </View>
                          <Text style={{ color: themeColors.textMuted, fontSize: fs(11), marginTop: 3 }}>
                            Started: {formatDateTime(bk.dispatchInfo.dispatchedAt)} • Returned: {formatDateTime(ri.returnedAt)}
                          </Text>
                        </View>
                      );
                    }
                    return null;
                  })()}
                  <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: themeColors.border, paddingTop: 8 }}>
                    {(bk.items || []).map((item, idx) => {
                      const catSlug = item.equipmentId?.categorySlug;
                      const catName = catSlug ? (categoryMap[catSlug]?.name || catSlug) : '';
                      const brName = item.equipmentId?.branchId?.name;
                      const unitName = item.rentalUnit || 'day';
                      const dur = item.duration || 1;
                      const unitLabelMap = { hour: 'hr', day: 'day', week: 'wk', month: 'mo' };
                      const unitShort = unitLabelMap[unitName] || unitName;
                      const unitTitleMap = { hour: 'Hourly', day: 'Daily', week: 'Weekly', month: 'Monthly' };
                      const unitTitle = unitTitleMap[unitName] || unitName;
                      return (
                        <View key={idx} style={{ marginBottom: 6 }}>
                          <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '600' }}>
                            • {item.equipmentName}{item.assetCode ? ` (${item.assetCode})` : ''} × {item.quantity} — {formatINR(item.lineTotalPaise)}
                          </Text>
                          <Text style={{ color: themeColors.primary, fontSize: 11, fontWeight: '700', marginLeft: 10, marginTop: 1 }}>
                            {unitName === 'fixed'
                              ? `Load / Fixed • ${formatINR(item.unitRatePaise || 0)}`
                              : `${unitTitle} • ${dur} ${unitName}${dur > 1 ? 's' : ''} × ${formatINR(item.unitRatePaise || 0)}/${unitShort}`}
                          </Text>
                          {(item.returnedQuantity || 0) > 0 && (
                            <Text style={{ color: (item.returnedQuantity || 0) >= (item.quantity || 1) ? themeColors.success : themeColors.warning, fontSize: 11, fontWeight: '700', marginLeft: 10 }}>
                              Returned: {item.returnedQuantity} / {item.quantity}
                            </Text>
                          )}
                          {(!!catName || !!brName) && (
                            <Text style={{ color: themeColors.textMuted, fontSize: 11, marginLeft: 10 }}>
                              {catName ? `Category: ${catName}` : ''}
                              {catName && brName ? ' • ' : ''}
                              {brName ? `Branch: ${brName}${item.equipmentId.branchId.town ? ` (${item.equipmentId.branchId.town})` : ''}` : ''}
                            </Text>
                          )}
                        </View>
                      );
                    })}
                  </View>
                </View>

                <View style={[styles.card, shadow, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                  <View style={[styles.rowBetween, { marginBottom: 10, alignItems: 'center', gap: 8 }]}>
                    <Text style={[styles.bkNum, { color: themeColors.text, flex: 1 }]}>{t.billBreakdown}</Text>
                    {bk.status !== 'cancelled' && can(['bookings.create', 'bookings.edit']) && (
                      <TouchableOpacity
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={() => {
                          setEditingChargeId(null);
                          setChargeForm({ label: '', amountRupees: '', staffPayoutRupees: '', staffId: '', staffName: '' });
                          setShowAddCharge((prev) => !prev);
                        }}
                        style={{
                          backgroundColor: showAddCharge ? themeColors.dangerLight : themeColors.primaryLight,
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          borderRadius: 10,
                          flexShrink: 0,
                        }}
                      >
                        <Text style={{ color: showAddCharge ? themeColors.danger : themeColors.primary, fontSize: 12, fontWeight: '800' }}>
                          {showAddCharge ? 'Close' : t.addCharge}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {showAddCharge && (
                    <View style={{ padding: 12, borderRadius: 12, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border, marginBottom: 12 }}>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                        {['Staff Salary', 'Driver Batta', 'Manpower', 'Transport', 'Fuel', 'Overtime'].map((preset) => (
                          <TouchableOpacity
                            key={preset}
                            onPress={() => setChargeForm((p) => ({ ...p, label: preset }))}
                            style={[
                              styles.chip,
                              { backgroundColor: themeColors.card, borderColor: themeColors.border, paddingVertical: 5, paddingHorizontal: 10 },
                              chargeForm.label === preset && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                            ]}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: chargeForm.label === preset ? '#fff' : themeColors.text }}>
                              {preset}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                      <TouchableOpacity
                        onPress={() => setChargeStaffPickerOpen(true)}
                        style={[
                          styles.input,
                          {
                            backgroundColor: themeColors.card,
                            borderColor: themeColors.border,
                            marginBottom: 8,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          },
                        ]}
                      >
                        <Text style={{ color: chargeForm.staffName ? themeColors.text : themeColors.textMuted, fontSize: 13, fontWeight: '600' }}>
                          {chargeForm.staffName ? `Staff: ${chargeForm.staffName}` : 'Assign Staff (Optional — e.g. Driver / Event Staff)'}
                        </Text>
                        <Ionicons name="chevron-down" size={16} color={themeColors.textMuted} />
                      </TouchableOpacity>
                      <TextInput
                        style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text, marginBottom: 8 }]}
                        placeholder="Charge Name (e.g. Manpower / Helper)"
                        placeholderTextColor={themeColors.textMuted}
                        value={chargeForm.label}
                        onChangeText={(v) => setChargeForm((p) => ({ ...p, label: v }))}
                      />
                      <TextInput
                        style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text, marginBottom: 8 }]}
                        placeholder="Customer Charge Amount (₹) *"
                        placeholderTextColor={themeColors.textMuted}
                        keyboardType="numeric"
                        value={chargeForm.amountRupees}
                        onChangeText={(v) => setChargeForm((p) => ({ ...p, amountRupees: v }))}
                      />
                      {!!(chargeForm.staffId || chargeForm.staffName) && (
                        <Text style={{ fontSize: 11, color: themeColors.textMuted, marginBottom: 8, fontWeight: '600' }}>
                          Added to customer bill (+). Record actual staff payout in Booking Expenses below so it is not double-deducted.
                        </Text>
                      )}
                      <TouchableOpacity
                        disabled={submitting}
                        style={[styles.submitBtn, { backgroundColor: themeColors.primary, marginTop: 2, paddingVertical: 11, opacity: submitting ? 0.6 : 1 }]}
                        onPress={submitExtraCharge}
                      >
                        {submitting ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Text style={[styles.submitText, { fontSize: 14 }]}>
                            {editingChargeId ? 'Update Extra Charge' : 'Save Extra Charge'}
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}

                  {[
                    { label: 'Rental Subtotal', val: formatINR(p.rentalSubtotalPaise) },
                    ...(p.deliveryChargePaise > 0 ? [{ label: 'Delivery Charge', val: formatINR(p.deliveryChargePaise) }] : []),
                    ...(p.operatorChargePaise > 0 ? [{ label: 'Operator Charge', val: formatINR(p.operatorChargePaise) }] : []),
                    ...(p.taxPaise > 0 ? [{ label: 'GST / Tax', val: formatINR(p.taxPaise) }] : []),
                    ...(bk.additionalCharges || []).map((c, idx) => ({
                      key: `chg-${c._id || idx}`,
                      label: `+ ${c.label}${c.staffName ? ` (${c.staffName})` : ''}`,
                      val: formatINR(c.amountPaise),
                      color: themeColors.primary,
                      charge: c,
                    })),
                    ...(ri.damageChargePaise > 0 ? [{ label: 'Damage Charge', val: formatINR(ri.damageChargePaise), color: themeColors.danger }] : []),
                    ...(ri.lateFeePaise > 0 ? [{ label: 'Late Fee', val: formatINR(ri.lateFeePaise), color: themeColors.danger }] : []),
                    ...(p.discountPaise > 0 ? [{ label: 'Discount', val: `-${formatINR(p.discountPaise)}`, color: themeColors.success }] : []),
                    { label: 'Total Bill', val: formatINR(p.totalAmountPaise), bold: true, isTotalRow: true },
                    { label: 'Total Paid', val: formatINR(p.paidAmountPaise), color: themeColors.success },
                    { label: 'Security Deposit Held', val: formatINR(p.securityDepositPaise) },
                    ...(ri.depositDeductedPaise > 0 ? [{ label: 'Deposit Deducted', val: formatINR(ri.depositDeductedPaise), color: themeColors.warning }] : []),
                    ...(ri.depositRefundedPaise > 0 ? [{ label: 'Deposit Refunded', val: formatINR(ri.depositRefundedPaise), color: themeColors.secondary }] : []),
                    { label: 'Balance Due', val: formatINR(p.balancePaise), bold: true, color: p.balancePaise > 0 ? themeColors.danger : themeColors.success },
                  ].map((row, idx) => (
                    <View
                      key={row.key || `${row.label}-${idx}`}
                      style={[
                        styles.rowBetween,
                        { paddingVertical: 5, alignItems: 'flex-start' },
                        row.bold && {
                          borderTopWidth: 1,
                          borderTopColor: themeColors.border,
                          marginTop: 4,
                          paddingTop: 8,
                        },
                      ]}
                    >
                      <Text style={{ color: themeColors.textMuted, fontSize: fs(13), flex: 1, flexShrink: 1, marginRight: 10 }}>
                        {row.label}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        <Text
                          style={{
                            color: row.color || themeColors.text,
                            fontSize: row.bold ? fs(14) : fs(13),
                            fontWeight: row.bold ? '800' : '600',
                            textAlign: 'right',
                          }}
                        >
                          {row.val}
                        </Text>
                        {row.isTotalRow && bk.status !== 'cancelled' && can('bookings.edit') && (
                          <TouchableOpacity
                            onPress={() => {
                              setEditTotalRupees(
                                p.totalAmountPaise != null
                                  ? String(Number(((p.totalAmountPaise || 0) / 100).toFixed(2)))
                                  : ''
                              );
                              setShowEditTotal((v) => !v);
                            }}
                          >
                            <Ionicons name="create-outline" size={16} color={themeColors.primary} />
                          </TouchableOpacity>
                        )}
                        {row.charge && bk.status !== 'cancelled' && can(['bookings.create', 'bookings.edit']) && (
                          <>
                            <TouchableOpacity
                              onPress={() => {
                                setEditingChargeId(row.charge._id);
                                setChargeForm({
                                  label: row.charge.label,
                                  amountRupees: formatPaiseForInput(row.charge.amountPaise),
                                  staffPayoutRupees: '',
                                  staffId: row.charge.staffId || '',
                                  staffName: row.charge.staffName || '',
                                });
                                setShowAddCharge(true);
                              }}
                            >
                              <Ionicons name="create-outline" size={16} color={themeColors.primary} />
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => deleteExtraCharge(row.charge)}>
                              <Ionicons name="trash-outline" size={16} color={themeColors.danger} />
                            </TouchableOpacity>
                          </>
                        )}
                      </View>
                    </View>
                  ))}

                  {showEditTotal && bk.status !== 'cancelled' && (
                    <View style={{ backgroundColor: themeColors.bg, padding: 10, borderRadius: 10, marginTop: 8 }}>
                      <Text style={{ color: themeColors.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>
                        Adjust Final Total Bill (₹)
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <TextInput
                          style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                          keyboardType="numeric"
                          placeholder="e.g. 2200"
                          placeholderTextColor={themeColors.textMuted}
                          value={editTotalRupees}
                          onChangeText={setEditTotalRupees}
                        />
                        <TouchableOpacity
                          disabled={totalSaving}
                          style={[styles.submitBtn, { backgroundColor: themeColors.primary, marginTop: 0, paddingHorizontal: 16, paddingVertical: 11, opacity: totalSaving ? 0.6 : 1 }]}
                          onPress={async () => {
                            const rawTotal = String(editTotalRupees ?? '').trim();
                            if (!rawTotal || !/^\d+(\.\d{1,2})?$/.test(rawTotal)) {
                              showAlert({ title: 'Invalid Amount', message: 'Enter a valid total amount (0 or more, up to 2 decimal places).', type: 'error' });
                              return;
                            }
                            const amt = Number(rawTotal);
                            if (!Number.isFinite(amt) || amt < 0) {
                              showAlert({ title: 'Invalid Amount', message: 'Enter a valid total amount (0 or more).', type: 'error' });
                              return;
                            }
                            setTotalSaving(true);
                            try {
                              await api.patch(`/bookings/${bk._id}/total`, {
                                totalAmountPaise: Math.round(amt * 100),
                              });
                              setShowEditTotal(false);
                              await openBookingDetail(bk);
                              onMutated?.();
                              load(true);
                            } catch (err) {
                              showAlert({ title: 'Update Failed', message: err.response?.data?.error || 'Could not update total bill', type: 'error' });
                            } finally {
                              setTotalSaving(false);
                            }
                          }}
                        >
                          <Text style={[styles.submitText, { fontSize: 13 }]}>{totalSaving ? '...' : 'Save'}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {p.balancePaise > 0 && bk.status !== 'cancelled' && can('payments.record') && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                      <TouchableOpacity
                        style={[styles.submitBtn, { flexGrow: 1, minWidth: 180, backgroundColor: themeColors.success, marginTop: 0, paddingVertical: 11, paddingHorizontal: 12 }]}
                        onPress={() => markFullPaidInDetail(bk)}
                      >
                        <Text style={[styles.submitText, { fontSize: 13 }]} numberOfLines={1} adjustsFontSizeToFit>
                          Mark Full Paid ({formatINR(p.balancePaise)})
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.submitBtn, { backgroundColor: themeColors.primary, marginTop: 0, paddingVertical: 11, paddingHorizontal: 14 }]}
                        onPress={() => {
                          setDetailData(null);
                          setPayForm({
                            amountRupees: formatPaiseForInput(p.balancePaise),
                            method: 'upi',
                            ref: '',
                          });
                          setPayTarget(bk);
                        }}
                      >
                        <Text style={[styles.submitText, { fontSize: 13 }]}>Custom Pay</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                    {['quotation', 'confirmed'].includes(bk.status) && can('bookings.edit') && (
                      <TouchableOpacity
                        style={[styles.submitBtn, { flexGrow: 1, minWidth: 120, backgroundColor: themeColors.primary, marginTop: 0, paddingVertical: 11 }]}
                        onPress={() => openEditBooking(bk)}
                      >
                        <Text style={[styles.submitText, { fontSize: 13 }]}>Edit Booking</Text>
                      </TouchableOpacity>
                    )}
                    {['active', 'dispatched'].includes(bk.status) && can('returns.manage') && (
                      <TouchableOpacity
                        style={[styles.submitBtn, { flexGrow: 1, minWidth: 110, backgroundColor: colors.warning, marginTop: 0, paddingVertical: 11 }]}
                        onPress={() => {
                          setDetailData(null);
                          openReturnModal(bk);
                        }}
                      >
                        <Text style={[styles.submitText, { fontSize: 13 }]}>{t.returnItem}</Text>
                      </TouchableOpacity>
                    )}
                    {['confirmed', 'dispatched', 'active'].includes(bk.status) && can('bookings.create') && (
                      <TouchableOpacity
                        style={[styles.submitBtn, { flexGrow: 1, minWidth: 120, backgroundColor: themeColors.secondary, marginTop: 0, paddingVertical: 11 }]}
                        onPress={() => setShowExtend((prev) => !prev)}
                      >
                        <Text style={[styles.submitText, { fontSize: 13 }]}>
                          {showExtend ? 'Close Extend' : 'Extend Dates'}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {can('invoices.view') && (
                      <TouchableOpacity
                        style={[styles.submitBtn, { flexGrow: 1, minWidth: 110, backgroundColor: '#0F172A', marginTop: 0, paddingVertical: 11 }]}
                        onPress={() => setInvoicePreviewBk(bk)}
                      >
                        <Text style={[styles.submitText, { fontSize: 13 }]}>{t.pdfInvoice}</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {showExtend && (
                    <View style={{ padding: 12, borderRadius: 12, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border, marginTop: 10 }}>
                      <DatePickerField
                        label="New Return Date *"
                        value={extendForm.newEndDateStr}
                        minDate={toYMD(new Date())}
                        onChange={(v) => setExtendForm((p) => ({ ...p, newEndDateStr: v }))}
                        themeColors={themeColors}
                      />
                      <Text style={[styles.fieldLabel, { color: themeColors.textMuted, marginTop: 0 }]}>Extension Charge (₹)</Text>
                      <TextInput
                        style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text, marginBottom: 8 }]}
                        keyboardType="numeric"
                        value={extendForm.extraRupees}
                        onChangeText={(v) => setExtendForm((p) => ({ ...p, extraRupees: v }))}
                      />
                      <TouchableOpacity
                        disabled={submitting}
                        style={[styles.submitBtn, { backgroundColor: themeColors.secondary, marginTop: 2, paddingVertical: 11, opacity: submitting ? 0.6 : 1 }]}
                        onPress={submitExtend}
                      >
                        {submitting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={[styles.submitText, { fontSize: 14 }]}>Save Extension</Text>}
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                {(bk.partialReturns || []).length > 0 && (
                  <View style={[styles.card, shadow, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                    <Text style={[styles.bkNum, { color: themeColors.text, marginBottom: 8, fontSize: fs(15) }]}>
                      {t.returnBatches} ({bk.partialReturns.length})
                    </Text>
                    {bk.partialReturns.map((batch, bIdx) => (
                      <View
                        key={batch._id || bIdx}
                        style={{
                          paddingVertical: 8,
                          borderTopWidth: bIdx > 0 ? 1 : 0,
                          borderTopColor: themeColors.border,
                        }}
                      >
                        <View style={[styles.rowBetween, { alignItems: 'flex-start', gap: 8 }]}>
                          <Text style={{ color: themeColors.text, fontSize: fs(13), fontWeight: '700', flex: 1 }}>
                            Batch #{bIdx + 1} • {String(batch.condition || 'good').replace('_', ' ').toUpperCase()}
                          </Text>
                          <Text style={{ color: themeColors.textMuted, fontSize: fs(11), flexShrink: 0 }}>
                            {formatDateTime(batch.returnedAt)}
                          </Text>
                        </View>
                        {(batch.items || []).map((bi, biIdx) => (
                          <Text key={biIdx} style={{ color: themeColors.textMuted, fontSize: fs(12), marginTop: 2 }}>
                            • {bi.equipmentName}: {bi.quantityReturned} returned
                          </Text>
                        ))}
                        {((batch.damageChargePaise || 0) > 0 || (batch.lateFeePaise || 0) > 0) && (
                          <Text style={{ color: themeColors.danger, fontSize: fs(11), marginTop: 2, fontWeight: '600' }}>
                            {batch.damageChargePaise > 0 ? `Damage: ${formatINR(batch.damageChargePaise)}` : ''}
                            {batch.damageChargePaise > 0 && batch.lateFeePaise > 0 ? ' • ' : ''}
                            {batch.lateFeePaise > 0 ? `Late Fee: ${formatINR(batch.lateFeePaise)}` : ''}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>
                )}

                {(isOwner || can('reports.view')) && (() => {
                  const collectedPaise = p.paidAmountPaise || 0;
                  const bookingExpPaise = (detailData.expenses || []).reduce((acc, e) => acc + (e.amountPaise || 0), 0);
                  const bookingNetProfitPaise = collectedPaise - bookingExpPaise;
                  const expectedNetProfitPaise = (p.totalAmountPaise || 0) - bookingExpPaise;
                  return (
                    <View
                      style={[
                        styles.card,
                        shadow,
                        {
                          backgroundColor: themeColors.card,
                          borderColor: bookingNetProfitPaise >= 0 ? themeColors.success : themeColors.danger,
                          borderLeftWidth: 4,
                          borderLeftColor: bookingNetProfitPaise >= 0 ? themeColors.success : themeColors.danger,
                        },
                      ]}
                    >
                      <Text style={[styles.bkNum, { color: themeColors.text, marginBottom: 8, fontSize: fs(15) }]}>
                        Booking Net Profit (Owner View)
                      </Text>
                      <View style={[styles.rowBetween, { paddingVertical: 3 }]}>
                        <Text style={{ color: themeColors.textMuted, fontSize: fs(13) }}>Collected</Text>
                        <Text style={{ color: themeColors.success, fontWeight: '700', fontSize: fs(13) }}>{formatINR(collectedPaise)}</Text>
                      </View>
                      <View style={[styles.rowBetween, { paddingVertical: 3 }]}>
                        <Text style={{ color: themeColors.textMuted, fontSize: fs(13) }}>Booking Expenses</Text>
                        <Text style={{ color: bookingExpPaise > 0 ? '#EA580C' : themeColors.textMuted, fontWeight: '700', fontSize: fs(13) }}>
                          {bookingExpPaise > 0 ? `-${formatINR(bookingExpPaise)}` : formatINR(0)}
                        </Text>
                      </View>
                      <View style={[styles.rowBetween, { paddingTop: 8, marginTop: 6, borderTopWidth: 1, borderTopColor: themeColors.border }]}>
                        <Text style={{ color: themeColors.text, fontWeight: '800', fontSize: fs(14) }}>Net Profit</Text>
                        <Text style={{ color: bookingNetProfitPaise >= 0 ? themeColors.success : themeColors.danger, fontWeight: '800', fontSize: fs(16) }}>
                          {formatINR(bookingNetProfitPaise)}
                        </Text>
                      </View>
                      {(p.balancePaise || 0) > 0 && (
                        <View style={[styles.rowBetween, { paddingTop: 4 }]}>
                          <Text style={{ color: themeColors.textMuted, fontSize: fs(12) }}>Expected Net Profit (on Total Bill)</Text>
                          <Text style={{ color: expectedNetProfitPaise >= 0 ? themeColors.primary : themeColors.danger, fontWeight: '700', fontSize: fs(13) }}>
                            {formatINR(expectedNetProfitPaise)}
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })()}

                <View style={[styles.card, shadow, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                  <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={[styles.bkNum, { color: themeColors.text, fontSize: fs(15) }]}>
                        Booking Expenses (Owner Cost)
                      </Text>
                      <Text style={{ color: themeColors.textMuted, fontSize: fs(11) }}>
                        Staff payout, petrol, food & transport — reduces Net Profit only
                      </Text>
                    </View>
                    {bk.status !== 'cancelled' && can(['bookings.create', 'bookings.edit']) && (
                      <TouchableOpacity
                        onPress={() => {
                          setBkExpForm({
                            _editId: null,
                            category: 'fuel',
                            staffId: '',
                            staffName: '',
                            title: '',
                            amountRupees: '',
                            expenseDate: toYMD(new Date()),
                            notes: '',
                          });
                          setShowAddExpense((v) => !v);
                        }}
                      >
                        <Text style={{ color: '#EA580C', fontWeight: '700', fontSize: 13 }}>
                          {showAddExpense ? 'Cancel' : '+ Add Expense'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {showAddExpense && (
                    <View style={{ backgroundColor: themeColors.bg, padding: 10, borderRadius: 10, marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                        {[
                          { key: 'fuel', label: 'Fuel' },
                          { key: 'staff', label: 'Staff' },
                          { key: 'transport', label: 'Transport' },
                          { key: 'food', label: 'Food' },
                          { key: 'spares', label: 'Spares' },
                          { key: 'shop', label: 'Shop' },
                          { key: 'other', label: 'Other' },
                        ].map((c) => {
                          const active = bkExpForm.category === c.key;
                          return (
                            <TouchableOpacity
                              key={c.key}
                              onPress={() =>
                                setBkExpForm((p) => ({
                                  ...p,
                                  category: c.key,
                                  ...(c.key !== 'staff'
                                    ? {
                                        staffId: '',
                                        staffName: '',
                                        title: /^Staff (Charge|Payout) \(.+\)$/.test(p.title.trim()) ? '' : p.title,
                                      }
                                    : {}),
                                }))
                              }
                              style={{
                                paddingHorizontal: 10,
                                paddingVertical: 5,
                                borderRadius: 14,
                                borderWidth: 1,
                                backgroundColor: active ? '#EA580C' : themeColors.card,
                                borderColor: active ? '#EA580C' : themeColors.border,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#fff' : themeColors.text }}>
                                {c.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      {bkExpForm.category === 'staff' && (
                        <>
                          <TouchableOpacity
                            onPress={() => setExpStaffPickerOpen(true)}
                            style={[
                              styles.input,
                              {
                                backgroundColor: themeColors.card,
                                borderColor: bkExpForm.staffId ? '#EA580C' : themeColors.border,
                                marginBottom: 8,
                                flexDirection: 'row',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                              },
                            ]}
                          >
                            <Text style={{ color: bkExpForm.staffName ? themeColors.text : themeColors.textMuted, fontWeight: '600' }}>
                              {bkExpForm.staffName || 'Select Staff / Driver...'}
                            </Text>
                            <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
                          </TouchableOpacity>
                        </>
                      )}
                      <TextInput
                        style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text, marginBottom: 8 }]}
                        placeholder={bkExpForm.category === 'staff' ? 'Expense Title * (e.g. Driver Bata / Helper)' : 'Expense Title * (e.g. Delivery Petrol)'}
                        placeholderTextColor={themeColors.textMuted}
                        value={bkExpForm.title}
                        onChangeText={(v) => setBkExpForm((p) => ({ ...p, title: v }))}
                      />
                      <TextInput
                        style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text, marginBottom: 8 }]}
                        placeholder="Amount (₹) *"
                        placeholderTextColor={themeColors.textMuted}
                        keyboardType="numeric"
                        value={bkExpForm.amountRupees}
                        onChangeText={(v) => setBkExpForm((p) => ({ ...p, amountRupees: v }))}
                      />
                      <DatePickerField
                        label="Expense Date *"
                        value={bkExpForm.expenseDate}
                        onChange={(v) => setBkExpForm((p) => ({ ...p, expenseDate: v }))}
                        themeColors={themeColors}
                      />
                      <TextInput
                        style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text, marginTop: 8, marginBottom: 8 }]}
                        placeholder="Notes (optional)"
                        placeholderTextColor={themeColors.textMuted}
                        value={bkExpForm.notes}
                        onChangeText={(v) => setBkExpForm((p) => ({ ...p, notes: v }))}
                      />
                      <TouchableOpacity
                        disabled={bkExpSaving}
                        style={[styles.submitBtn, { backgroundColor: '#EA580C', marginTop: 2, paddingVertical: 11, opacity: bkExpSaving ? 0.6 : 1 }]}
                        onPress={async () => {
                          const title = bkExpForm.title.trim();
                          const amt = Number(bkExpForm.amountRupees || 0);
                          if (title.length < 2) {
                            showAlert({ title: 'Title Required', message: 'Enter an expense title (at least 2 characters).', type: 'error' });
                            return;
                          }
                          if (!amt || amt <= 0) {
                            showAlert({ title: 'Amount Required', message: 'Enter a valid expense amount greater than 0.', type: 'error' });
                            return;
                          }
                          setBkExpSaving(true);
                          try {
                            const payload = {
                              category: bkExpForm.category,
                              staffId: bkExpForm.category === 'staff' ? (bkExpForm.staffId || null) : null,
                              staffName: bkExpForm.category === 'staff' ? (bkExpForm.staffName || '') : '',
                              title,
                              amountPaise: Math.round(amt * 100),
                              expenseDate: bkExpForm.expenseDate ? new Date(`${bkExpForm.expenseDate}T12:00:00`).toISOString() : new Date().toISOString(),
                              notes: bkExpForm.notes.trim(),
                            };
                            if (bkExpForm._editId) {
                              await api.patch(`/expenses/${bkExpForm._editId}`, payload);
                            } else {
                              await api.post('/expenses', { ...payload, bookingId: bk._id });
                            }
                            setShowAddExpense(false);
                            await openBookingDetail(bk);
                            onMutated?.();
                          } catch (err) {
                            const detailMsg = err.response?.data?.details?.[0]?.message;
                            const msg = detailMsg
                              ? `${err.response?.data?.error || 'Validation failed'}: ${detailMsg}`
                              : err.response?.data?.error || err.message || 'Could not save expense';
                            showAlert({ title: 'Failed', message: msg, type: 'error' });
                          } finally {
                            setBkExpSaving(false);
                          }
                        }}
                      >
                        <Text style={[styles.submitText, { fontSize: 14 }]}>
                          {bkExpSaving ? 'Saving...' : bkExpForm._editId ? 'Update Expense' : 'Save Expense'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {(detailData.expenses || []).length === 0 ? (
                    <Text style={{ color: themeColors.textMuted, fontSize: fs(12) }}>No booking expenses added yet.</Text>
                  ) : (
                    <>
                      {(detailData.expenses || []).map((ex) => (
                        <View
                          key={ex._id}
                          style={[
                            styles.rowBetween,
                            { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: themeColors.border },
                          ]}
                        >
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={{ color: themeColors.text, fontWeight: '700', fontSize: fs(13) }}>{ex.title}</Text>
                            <Text style={{ color: themeColors.textMuted, fontSize: fs(11) }}>
                              {ex.category}{ex.staffName ? ` • ${ex.staffName}` : ''} • {formatDate(ex.expenseDate)}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <Text style={{ color: '#EA580C', fontWeight: '800', fontSize: fs(13) }}>
                              {formatINR(ex.amountPaise)}
                            </Text>
                            {can(['expenses.manage', 'maintenance.manage']) && (
                              <>
                                <TouchableOpacity
                                  onPress={() => {
                                    const d = ex.expenseDate ? new Date(ex.expenseDate) : new Date();
                                    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                                    setBkExpForm({
                                      _editId: ex._id,
                                      category: ex.category || 'fuel',
                                      staffId: ex.staffId || '',
                                      staffName: ex.staffName || '',
                                      title: ex.title || '',
                                      amountRupees: formatPaiseForInput(ex.amountPaise),
                                      expenseDate: ymd,
                                      notes: ex.notes || '',
                                    });
                                    setShowAddExpense(true);
                                  }}
                                >
                                  <Ionicons name="create-outline" size={16} color={themeColors.primary} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() =>
                                    showConfirm({
                                      title: 'Delete Expense?',
                                      message: `Remove "${ex.title}" (${formatINR(ex.amountPaise)})?`,
                                      confirmText: 'Delete',
                                      danger: true,
                                      onConfirm: async () => {
                                        try {
                                          await api.delete(`/expenses/${ex._id}`);
                                          await openBookingDetail(bk);
                                          onMutated?.();
                                        } catch (err) {
                                          showAlert({
                                            title: 'Delete Failed',
                                            message: err.response?.data?.error || 'Could not delete expense',
                                            type: 'error',
                                          });
                                        }
                                      },
                                    })
                                  }
                                >
                                  <Ionicons name="trash-outline" size={16} color={themeColors.danger} />
                                </TouchableOpacity>
                              </>
                            )}
                          </View>
                        </View>
                      ))}
                      <View style={[styles.rowBetween, { marginTop: 8 }]}>
                        <Text style={{ color: themeColors.textMuted, fontWeight: '700', fontSize: fs(12) }}>
                          Total Booking Expenses
                        </Text>
                        <Text style={{ color: '#EA580C', fontWeight: '800', fontSize: fs(13) }}>
                          {formatINR((detailData.expenses || []).reduce((acc, e) => acc + (e.amountPaise || 0), 0))}
                        </Text>
                      </View>
                    </>
                  )}
                </View>

                {(bk.dispatchInfo?.dispatchedAt || ri.returnedAt) && (
                  <View style={[styles.card, shadow, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                    <Text style={[styles.bkNum, { color: themeColors.text, marginBottom: 8, fontSize: fs(15) }]}>
                      {t.readings}
                    </Text>
                    {[
                      ...(bk.dispatchInfo?.dispatchedAt ? [{ label: 'Dispatched At', val: formatDateTime(bk.dispatchInfo.dispatchedAt) }] : []),
                      ...(bk.dispatchInfo?.startMeterReading !== undefined && bk.dispatchInfo?.startMeterReading !== null
                        ? [{ label: 'Starting Meter', val: String(bk.dispatchInfo.startMeterReading) }]
                        : []),
                      ...(bk.dispatchInfo?.fuelLevel ? [{ label: 'Fuel Level', val: bk.dispatchInfo.fuelLevel }] : []),
                      ...(bk.dispatchInfo?.notes ? [{ label: 'Handover Notes', val: bk.dispatchInfo.notes }] : []),
                      ...(ri.returnedAt ? [{ label: 'Returned At', val: formatDateTime(ri.returnedAt) }] : []),
                      ...(ri.endMeterReading !== undefined && ri.endMeterReading !== null
                        ? [{ label: 'Ending Meter', val: String(ri.endMeterReading) }]
                        : []),
                      ...(ri.returnedAt ? [{ label: 'Return Condition', val: String(ri.condition || 'good').replace('_', ' ').toUpperCase() }] : []),
                      ...(ri.damageDescription ? [{ label: 'Damage Note', val: ri.damageDescription, color: themeColors.danger }] : []),
                      ...(ri.notes ? [{ label: 'Return Notes', val: ri.notes }] : []),
                    ].map((row, idx) => (
                      <View key={`${row.label}-${idx}`} style={[styles.rowBetween, { paddingVertical: 4, alignItems: 'flex-start' }]}>
                        <Text style={{ color: themeColors.textMuted, fontSize: fs(13), flexShrink: 0 }}>{row.label}</Text>
                        <Text style={{ color: row.color || themeColors.text, fontSize: fs(13), fontWeight: '700', textAlign: 'right', flex: 1, marginLeft: 12 }}>
                          {row.val}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={[styles.card, shadow, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                  <Text style={[styles.bkNum, { color: themeColors.text, marginBottom: 8, fontSize: fs(15) }]}>
                    {t.paymentHistory} ({(detailData.payments || []).length})
                  </Text>
                  {(detailData.payments || []).length === 0 ? (
                    <Text style={{ color: themeColors.textMuted, fontSize: fs(13) }}>No payments recorded yet.</Text>
                  ) : (
                    detailData.payments.map((pay) => (
                      <View
                        key={pay._id}
                        style={[
                          styles.rowBetween,
                          {
                            paddingVertical: 8,
                            alignItems: 'flex-start',
                            borderBottomWidth: 1,
                            borderBottomColor: themeColors.border,
                          },
                        ]}
                      >
                        <View style={{ flex: 1, flexShrink: 1, marginRight: 12 }}>
                          <Text style={{ color: themeColors.text, fontSize: fs(13), fontWeight: '700' }}>
                            {String(pay.paymentType || 'rental').replace('_', ' ').toUpperCase()} ({pay.method})
                          </Text>
                          <Text style={{ color: themeColors.textMuted, fontSize: fs(11), marginTop: 2 }}>
                            {formatDateTime(pay.paidAt || pay.createdAt)}
                            {pay.notes ? ` • ${pay.notes}` : ''}
                          </Text>
                        </View>
                        <Text
                          style={{
                            color: pay.paymentType === 'deposit_refund' ? themeColors.danger : themeColors.success,
                            fontSize: fs(14),
                            fontWeight: '800',
                            flexShrink: 0,
                            textAlign: 'right',
                          }}
                        >
                          {pay.paymentType === 'deposit_refund' ? '-' : '+'}{formatINR(pay.amountPaise)}
                        </Text>
                      </View>
                    ))
                  )}
                </View>
              </ScrollView>
            );
          })()}

          {chargeStaffPickerOpen && (
            <View style={[StyleSheet.absoluteFillObject, { zIndex: 999, elevation: 20 }]}>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
                activeOpacity={1}
                onPress={() => setChargeStaffPickerOpen(false)}
              >
                <View
                  onStartShouldSetResponder={() => true}
                  style={{ backgroundColor: themeColors.card, borderRadius: 14, maxHeight: 360, padding: 14 }}
                >
                  <Text style={{ fontSize: 15, fontWeight: '800', color: themeColors.text, marginBottom: 10 }}>
                    Select Staff (Optional)
                  </Text>
                  <ScrollView>
                    <TouchableOpacity
                      onPress={() => {
                        setChargeForm((p) => ({
                          ...p,
                          staffId: '',
                          staffName: '',
                          label: /^Staff (Charge|Payout) \(.+\)$/.test(p.label.trim()) ? '' : p.label,
                        }));
                        setChargeStaffPickerOpen(false);
                      }}
                      style={{ paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: themeColors.border }}
                    >
                      <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>None (General Charge)</Text>
                    </TouchableOpacity>
                    {staffList.filter((m) => !m.excludeFromBookingStaff).map((m) => {
                      const sName = m.userId?.name || 'Staff';
                      const rNames = (m.roleIds || []).map((r) => r.name).filter(Boolean).join(', ');
                      const isInactive = m.status === 'inactive' || m.status === 'suspended';
                      return (
                        <TouchableOpacity
                          key={m._id}
                          disabled={isInactive}
                          onPress={() => {
                            if (isInactive) return;
                            setChargeForm((p) => ({
                              ...p,
                              staffId: m._id,
                              staffName: sName,
                              label: !p.label.trim() || /^Staff (Charge|Payout) \(.+\)$/.test(p.label.trim())
                                ? `Staff Charge (${sName})`
                                : p.label,
                            }));
                            setChargeStaffPickerOpen(false);
                          }}
                          style={{
                            paddingVertical: 11,
                            borderBottomWidth: 1,
                            borderBottomColor: themeColors.border,
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            opacity: isInactive ? 0.5 : 1,
                          }}
                        >
                          <Text style={{ color: themeColors.text, fontWeight: '700' }}>{sName}</Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            {isInactive && (
                              <Text
                                style={{
                                  color: themeColors.danger,
                                  fontSize: 11,
                                  fontWeight: '800',
                                  backgroundColor: themeColors.dangerLight,
                                  paddingHorizontal: 6,
                                  paddingVertical: 2,
                                  borderRadius: 6,
                                }}
                              >
                                Inactive
                              </Text>
                            )}
                            <Text style={{ color: themeColors.textMuted, fontSize: 12 }}>
                              {m.isOwner ? 'Owner' : rNames || 'Staff'}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              </TouchableOpacity>
            </View>
          )}

          {expStaffPickerOpen && (
            <View style={[StyleSheet.absoluteFillObject, { zIndex: 999, elevation: 20 }]}>
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => setExpStaffPickerOpen(false)}
                style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
              >
                <View
                  onStartShouldSetResponder={() => true}
                  style={{ backgroundColor: themeColors.card, borderRadius: 14, maxHeight: 360, padding: 14 }}
                >
                  <Text style={{ fontSize: 15, fontWeight: '800', color: themeColors.text, marginBottom: 10 }}>
                    Select Staff Payout
                  </Text>
                  <ScrollView>
                    {staffList.filter((m) => !m.excludeFromBookingStaff).map((m) => {
                      const sName = m.userId?.name || m.name || 'Staff';
                      const rNames = (m.roleIds || []).map((r) => r.name).filter(Boolean).join(', ');
                      const active = bkExpForm.staffId === m._id;
                      return (
                        <TouchableOpacity
                          key={m._id}
                          onPress={() => {
                            setBkExpForm((p) => ({
                              ...p,
                              staffId: m._id,
                              staffName: sName,
                              title: !p.title.trim() || /^Staff (Charge|Payout) \(.+\)$/.test(p.title.trim())
                                ? `Staff Payout (${sName})`
                                : p.title,
                            }));
                            setExpStaffPickerOpen(false);
                          }}
                          style={{
                            paddingVertical: 11,
                            borderBottomWidth: 1,
                            borderBottomColor: themeColors.border,
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <Text style={{ color: active ? '#EA580C' : themeColors.text, fontWeight: '700' }}>
                            {sName}
                          </Text>
                          <Text style={{ color: themeColors.textMuted, fontSize: 12 }}>
                            {m.isOwner ? 'Owner' : rNames || 'Staff'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>
      {/* Invoice Preview Modal */}
      <Modal
        visible={!!invoicePreviewBk}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setInvoicePreviewBk(null)}
      >
        <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.modalHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>
              Invoice Preview • {invoicePreviewBk?.bookingNumber}
            </Text>
            <TouchableOpacity onPress={() => setInvoicePreviewBk(null)}>
              <Ionicons name="close" size={26} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          {invoicePreviewBk && (() => {
            const invBk = invoicePreviewBk;
            const ip = invBk.pricing || {};
            const iri = invBk.returnInfo || {};
            const idi = invBk.dispatchInfo || {};
            const isHourlyInv = (invBk.items || []).some((it) => it.rentalUnit === 'hour');
            const isFixedInv = (invBk.items || []).length > 0 && (invBk.items || []).every((it) => it.rentalUnit === 'fixed');
            const invBadge =
              invBk.status === 'quotation'
                ? { label: 'QUOTATION', bg: '#EEF2FF', color: '#4338CA', border: '#C7D2FE' }
                : invBk.status === 'cancelled'
                  ? { label: 'CANCELLED', bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5' }
                  : (ip.totalAmountPaise || 0) > 0 && (ip.balancePaise || 0) === 0
                    ? { label: 'PAID', bg: '#DCFCE7', color: '#166534', border: '#86EFAC' }
                    : (ip.paidAmountPaise || 0) > 0 && (ip.balancePaise || 0) > 0
                      ? { label: 'PARTIAL', bg: '#FEF3C7', color: '#92400E', border: '#FCD34D' }
                      : { label: 'UNPAID', bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5' };
            const periodLabel = isFixedInv
              ? formatDate(invBk.startDate)
              : isHourlyInv
                ? `${formatDateTime(invBk.startDate)} → ${formatDateTime(invBk.endDate)}`
                : `${formatDate(invBk.startDate)} → ${formatDate(invBk.endDate)}`;
            const hasMeter = (idi.startMeterReading !== undefined && idi.startMeterReading !== null) || (iri.endMeterReading !== undefined && iri.endMeterReading !== null) || !!idi.fuelLevel;
            const customEntries = Object.entries(invBk.customAttributes || {}).filter(([, v]) => String(v ?? '').trim() !== '');

            return (
              <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
                <View
                  style={[
                    shadow,
                    {
                      backgroundColor: '#FFFFFF',
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: '#E2E8F0',
                      overflow: 'hidden',
                    },
                  ]}
                >
                  <View style={{ height: 5, backgroundColor: '#4F46E5' }} />
                  <View style={{ padding: 16 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', borderBottomWidth: 1, borderColor: '#E2E8F0', paddingBottom: 12, marginBottom: 12 }}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={{ fontSize: 18, fontWeight: '800', color: '#4338CA' }}>
                          {business?.name || 'RentFlow Rental'}
                        </Text>
                        {!![business?.address, business?.town, business?.district, business?.pinCode].filter(Boolean).length && (
                          <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                            {[business?.address, business?.town, business?.district, business?.pinCode].filter(Boolean).join(', ')}
                          </Text>
                        )}
                        {!!(business?.phone || business?.email) && (
                          <Text style={{ fontSize: 11, color: '#475569', marginTop: 1 }}>
                            {[business?.phone ? `Ph: ${business.phone}` : '', business?.email || ''].filter(Boolean).join(' • ')}
                          </Text>
                        )}
                        {!!business?.gstin && (
                          <Text style={{ fontSize: 11, color: '#0F172A', fontWeight: '700', marginTop: 2 }}>
                            GSTIN: {business.gstin}
                          </Text>
                        )}
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, backgroundColor: invBadge.bg, borderWidth: 1, borderColor: invBadge.border }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: invBadge.color }}>{invBadge.label}</Text>
                        </View>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A', marginTop: 6 }}>
                          {invBk.status === 'quotation' ? 'QUOTATION' : business?.gstin ? 'TAX INVOICE' : 'RENTAL INVOICE'}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                          No: <Text style={{ fontWeight: '700', color: '#0F172A' }}>{detailData?.invoice?.invoiceNumber || invBk.bookingNumber}</Text>
                        </Text>
                        <Text style={{ fontSize: 11, color: '#475569' }}>
                          Date: <Text style={{ fontWeight: '700', color: '#0F172A' }}>{formatDate(invBk.createdAt || invBk.startDate)}</Text>
                        </Text>
                      </View>
                    </View>

                    <View style={{ backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 10, marginBottom: 12 }}>
                      <Text style={{ fontSize: 12, color: '#0F172A' }}>
                        <Text style={{ color: '#64748B', fontWeight: '600' }}>Billed To: </Text>
                        <Text style={{ fontWeight: '800' }}>{invBk.customerName}</Text>
                        {invBk.customerPhone ? ` (${invBk.customerPhone})` : ''}
                      </Text>
                      {!!invBk.siteLocation && (
                        <Text style={{ fontSize: 11, color: '#0F172A', marginTop: 3 }}>
                          <Text style={{ color: '#64748B', fontWeight: '600' }}>Site: </Text>{invBk.siteLocation}
                        </Text>
                      )}
                      <Text style={{ fontSize: 11, color: '#0F172A', marginTop: 3 }}>
                        <Text style={{ color: '#64748B', fontWeight: '600' }}>Period: </Text>{periodLabel}
                      </Text>
                      {hasMeter && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderColor: '#E2E8F0' }}>
                          {idi.startMeterReading != null && <Text style={{ fontSize: 11, color: '#0F172A' }}><Text style={{ color: '#64748B' }}>Start: </Text>{idi.startMeterReading}</Text>}
                          {iri.endMeterReading != null && <Text style={{ fontSize: 11, color: '#0F172A' }}><Text style={{ color: '#64748B' }}>End: </Text>{iri.endMeterReading}</Text>}
                          {!!idi.fuelLevel && <Text style={{ fontSize: 11, color: '#0F172A' }}><Text style={{ color: '#64748B' }}>Fuel: </Text>{idi.fuelLevel}</Text>}
                        </View>
                      )}
                      {customEntries.length > 0 && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderColor: '#E2E8F0' }}>
                          {customEntries.map(([k, v]) => (
                            <Text key={k} style={{ fontSize: 11, color: '#0F172A' }}>
                              <Text style={{ color: '#64748B' }}>{k.replace(/_/g, ' ')}: </Text>{String(v)}
                            </Text>
                          ))}
                        </View>
                      )}
                    </View>

                    <View style={{ borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, overflow: 'hidden', marginBottom: 12 }}>
                      <View style={{ flexDirection: 'row', backgroundColor: '#EEF2FF', padding: 8, borderBottomWidth: 1, borderColor: '#C7D2FE' }}>
                        <Text style={{ flex: 2, fontSize: 11, fontWeight: '800', color: '#312E81' }}>Item</Text>
                        <Text style={{ width: 32, fontSize: 11, fontWeight: '800', color: '#312E81', textAlign: 'center' }}>Qty</Text>
                        <Text style={{ flex: 1.1, fontSize: 11, fontWeight: '800', color: '#312E81', textAlign: 'center' }}>Dur</Text>
                        <Text style={{ flex: 1, fontSize: 11, fontWeight: '800', color: '#312E81', textAlign: 'right' }}>Rate</Text>
                        <Text style={{ flex: 1.1, fontSize: 11, fontWeight: '800', color: '#312E81', textAlign: 'right' }}>Amount</Text>
                      </View>
                      {(invBk.items || []).map((it, idx) => (
                        <View key={idx} style={{ flexDirection: 'row', padding: 8, borderBottomWidth: idx === (invBk.items.length - 1) ? 0 : 1, borderColor: '#F1F5F9' }}>
                          <View style={{ flex: 2 }}>
                            <Text style={{ fontSize: 11, fontWeight: '600', color: '#0F172A' }}>
                              {it.equipmentName}{it.assetCode ? ` (${it.assetCode})` : ''}
                            </Text>
                            {(it.returnedQuantity || 0) > 0 && (
                              <Text style={{ fontSize: 10, color: '#64748B' }}>Returned: {it.returnedQuantity} / {it.quantity}</Text>
                            )}
                          </View>
                          <Text style={{ width: 32, fontSize: 11, color: '#0F172A', textAlign: 'center' }}>{it.quantity}</Text>
                          <Text style={{ flex: 1.1, fontSize: 11, color: '#0F172A', textAlign: 'center' }}>
                            {it.rentalUnit === 'fixed' ? 'Load / Fixed' : `${it.duration} ${it.rentalUnit}`}
                          </Text>
                          <Text style={{ flex: 1, fontSize: 11, color: '#475569', textAlign: 'right' }}>
                            {formatINR(it.unitRatePaise || 0)}
                          </Text>
                          <Text style={{ flex: 1.1, fontSize: 11, color: '#0F172A', textAlign: 'right', fontWeight: '700' }}>
                            {formatINR(it.lineTotalPaise)}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <View style={{ backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 12, gap: 4 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#475569' }}>Rental Subtotal</Text>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: '#0F172A' }}>{formatINR(ip.rentalSubtotalPaise || 0)}</Text>
                      </View>
                      {ip.deliveryChargePaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#475569' }}>+ Delivery Charge</Text>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: '#0F172A' }}>{formatINR(ip.deliveryChargePaise)}</Text>
                        </View>
                      )}
                      {ip.operatorChargePaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#475569' }}>+ Operator Charge</Text>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: '#0F172A' }}>{formatINR(ip.operatorChargePaise)}</Text>
                        </View>
                      )}
                      {(invBk.additionalCharges || []).map((c, idx) => (
                        <View key={`ex-${idx}`} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#475569' }}>+ {c.label}</Text>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: '#0F172A' }}>{formatINR(c.amountPaise)}</Text>
                        </View>
                      ))}
                      {iri.damageChargePaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#DC2626' }}>+ Damage Charge</Text>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: '#DC2626' }}>{formatINR(iri.damageChargePaise)}</Text>
                        </View>
                      )}
                      {iri.lateFeePaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#DC2626' }}>+ Late Fee</Text>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: '#DC2626' }}>{formatINR(iri.lateFeePaise)}</Text>
                        </View>
                      )}
                      {ip.discountPaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#15803D' }}>Discount</Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#15803D' }}>-{formatINR(ip.discountPaise)}</Text>
                        </View>
                      )}
                      {ip.taxPaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#475569' }}>+ GST / Tax</Text>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: '#0F172A' }}>{formatINR(ip.taxPaise)}</Text>
                        </View>
                      )}
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6, marginTop: 4, borderTopWidth: 1, borderColor: '#CBD5E1' }}>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A' }}>Total Bill</Text>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A' }}>{formatINR(ip.totalAmountPaise || 0)}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#15803D' }}>Total Paid</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#15803D' }}>{formatINR(ip.paidAmountPaise || 0)}</Text>
                      </View>
                      {ip.securityDepositPaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#4338CA' }}>Security Deposit Held</Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#4338CA' }}>{formatINR(ip.securityDepositPaise)}</Text>
                        </View>
                      )}
                      {iri.depositDeductedPaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#D97706' }}>Deposit Deducted</Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#D97706' }}>{formatINR(iri.depositDeductedPaise)}</Text>
                        </View>
                      )}
                      {iri.depositRefundedPaise > 0 && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#0D9488' }}>Deposit Refunded</Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#0D9488' }}>{formatINR(iri.depositRefundedPaise)}</Text>
                        </View>
                      )}
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6, marginTop: 4, borderTopWidth: 1, borderColor: '#CBD5E1' }}>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: (ip.balancePaise || 0) > 0 ? '#DC2626' : '#16A34A' }}>Balance Due</Text>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: (ip.balancePaise || 0) > 0 ? '#DC2626' : '#16A34A' }}>{formatINR(ip.balancePaise || 0)}</Text>
                      </View>
                    </View>

                    {(detailData?.payments || []).length > 0 && (
                      <View style={{ marginTop: 12, borderTopWidth: 1, borderColor: '#E2E8F0', paddingTop: 10 }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#64748B', textTransform: 'uppercase', marginBottom: 6 }}>
                          Payment History
                        </Text>
                        {(detailData.payments || []).map((pm, pIdx) => (
                          <View key={pm._id || pIdx} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                            <Text style={{ fontSize: 11, color: '#475569', flex: 1 }}>
                              {formatDateTime(pm.paidAt || pm.createdAt)} • {String(pm.method || 'cash').toUpperCase()}{(pm.referenceNumber || pm.transactionRef) ? ` (${pm.referenceNumber || pm.transactionRef})` : ''}
                            </Text>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: pm.paymentType === 'deposit_refund' ? '#D97706' : '#16A34A' }}>
                              {pm.paymentType === 'deposit_refund' ? '-' : ''}{formatINR(pm.amountPaise)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 24, marginTop: 18, paddingTop: 10, borderTopWidth: 1, borderColor: '#E2E8F0' }}>
                      <View style={{ flex: 1 }}>
                        <View style={{ height: 22, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: '#94A3B8', marginBottom: 4 }} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>Customer Signature</Text>
                      </View>
                      <View style={{ flex: 1, alignItems: 'flex-end' }}>
                        <View style={{ width: '100%', height: 22, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: '#94A3B8', marginBottom: 4 }} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>Authorized Signatory</Text>
                      </View>
                    </View>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                  <TouchableOpacity
                    disabled={pdfBusy}
                    style={[styles.submitBtn, { flex: 1, backgroundColor: themeColors.card, borderWidth: 1.5, borderColor: themeColors.primary, marginTop: 0, opacity: pdfBusy ? 0.6 : 1 }]}
                    onPress={async () => {
                      setPdfBusy(true);
                      try {
                        await printBookingPdf(invBk, business || business?.name, {
                          invoice: detailData?.invoice,
                          payments: detailData?.payments || [],
                        });
                      } catch (err) {
                        showAlert({
                          title: 'Print Failed',
                          message: err?.message || 'Could not print invoice PDF',
                          type: 'error',
                        });
                      } finally {
                        setPdfBusy(false);
                      }
                    }}
                  >
                    <Text style={[styles.submitText, { color: themeColors.primary }]}>Print / Save</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={pdfBusy}
                    style={[styles.submitBtn, { flex: 1, backgroundColor: themeColors.primary, marginTop: 0, opacity: pdfBusy ? 0.6 : 1 }]}
                    onPress={async () => {
                      setPdfBusy(true);
                      try {
                        await shareBookingPdf(invBk, business || business?.name, {
                          invoice: detailData?.invoice,
                          payments: detailData?.payments || [],
                        });
                      } catch (err) {
                        showAlert({
                          title: 'Share Failed',
                          message: err?.message || 'Could not share invoice PDF',
                          type: 'error',
                        });
                      } finally {
                        setPdfBusy(false);
                      }
                    }}
                  >
                    {pdfBusy ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.submitText}>Share / Download PDF</Text>
                    )}
                  </TouchableOpacity>
                </View>

                {(() => {
                  const ownerNoWa = user?.isWhatsappNumber === false;
                  const custNoWa =
                    Boolean(String(invBk.customerPhone || '').trim()) &&
                    invBk.customerId?.isWhatsappNumber === false;
                  const canWa = !ownerNoWa && !custNoWa;
                  return (
                    <>
                      {!canWa && (
                        <Text style={{ fontSize: 11, color: themeColors.textMuted, textAlign: 'center', marginTop: 8 }}>
                          {ownerNoWa
                            ? 'Your account has No WhatsApp — use SMS or Share PDF'
                            : 'Customer has no WhatsApp — use SMS or Share PDF'}
                        </Text>
                      )}
                      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                        {canWa ? (
                          <TouchableOpacity
                            style={[styles.submitBtn, { flex: 1, backgroundColor: '#16A34A', marginTop: 0 }]}
                            onPress={() => shareBookingOnWhatsApp(invBk, business?.name)}
                          >
                            <Text style={styles.submitText}>Send WhatsApp</Text>
                          </TouchableOpacity>
                        ) : (
                          <TouchableOpacity
                            style={[styles.submitBtn, { flex: 1, backgroundColor: '#0284C7', marginTop: 0 }]}
                            onPress={() => shareBookingBySms(invBk, business?.name)}
                          >
                            <Text style={styles.submitText}>Send SMS</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </>
                  );
                })()}
              </ScrollView>
            );
          })()}
        </View>
      </Modal>
      <Modal visible={!!editBookingTarget} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setEditBookingTarget(null)}>
        <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
          <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>
              Edit {editBookingTarget?.bookingNumber}
            </Text>
            <TouchableOpacity onPress={() => setEditBookingTarget(null)}>
              <Ionicons name="close" size={26} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
            {(editBookingForm.items || []).length > 0 && (
              <View style={{ marginBottom: 14 }}>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Items, Quantity & Price</Text>
                {(editBookingForm.items || []).map((it, idx) => {
                  const qtyNum = Math.max(1, Math.floor(Number(it.quantity || 1)));
                  const durNum = it.rentalUnit === 'fixed' ? 1 : Math.max(0.25, Number(it.duration || 1));
                  const rateNum = Math.max(0, Number(it.rateRupees || 0));
                  const lineTotal = Math.round(rateNum * durNum * qtyNum * 100);
                  const updateItem = (patch) =>
                    setEditBookingForm((p) => ({
                      ...p,
                      items: (p.items || []).map((x, i) => (i === idx ? { ...x, ...patch } : x)),
                    }));
                  return (
                    <View
                      key={`${it.equipmentId}-${idx}`}
                      style={{
                        backgroundColor: themeColors.card,
                        borderColor: themeColors.border,
                        borderWidth: 1,
                        borderRadius: 12,
                        padding: 12,
                        marginBottom: 10,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.text, flex: 1 }}>
                          {it.equipmentName}{it.assetCode ? ` (${it.assetCode})` : ''}
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.primary }}>
                          {formatINR(lineTotal)}
                        </Text>
                      </View>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          {['hour', 'day', 'week', 'month', 'fixed'].map((u) => {
                            const active = it.rentalUnit === u;
                            return (
                              <TouchableOpacity
                                key={u}
                                onPress={() => updateItem({ rentalUnit: u, ...(u === 'fixed' ? { duration: '1' } : {}) })}
                                style={{
                                  paddingHorizontal: 10,
                                  paddingVertical: 5,
                                  borderRadius: 14,
                                  borderWidth: 1,
                                  backgroundColor: active ? themeColors.primary : themeColors.bg,
                                  borderColor: active ? themeColors.primary : themeColors.border,
                                }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#fff' : themeColors.text, textTransform: 'capitalize' }}>
                                  {u === 'fixed' ? 'Load / Fixed' : u}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </ScrollView>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {!it.isSerialized && (
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted, marginBottom: 4 }}>Qty</Text>
                            <TextInput
                              style={[styles.input, { marginBottom: 0, backgroundColor: themeColors.bg, borderColor: themeColors.border, color: themeColors.text }]}
                              keyboardType="number-pad"
                              value={it.quantity}
                              onChangeText={(v) => updateItem({ quantity: v })}
                            />
                          </View>
                        )}
                        {it.rentalUnit !== 'fixed' && (
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted, marginBottom: 4 }}>
                              {it.rentalUnit}s
                            </Text>
                            <TextInput
                              style={[styles.input, { marginBottom: 0, backgroundColor: themeColors.bg, borderColor: themeColors.border, color: themeColors.text }]}
                              keyboardType="decimal-pad"
                              value={it.duration}
                              onChangeText={(v) => updateItem({ duration: v })}
                            />
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted, marginBottom: 4 }}>
                            {it.rentalUnit === 'fixed' ? 'Amount (₹)' : 'Rate (₹)'}
                          </Text>
                          <TextInput
                            style={[styles.input, { marginBottom: 0, backgroundColor: themeColors.bg, borderColor: themeColors.border, color: themeColors.text }]}
                            keyboardType="decimal-pad"
                            placeholder="0"
                            placeholderTextColor={themeColors.textMuted}
                            value={it.rateRupees}
                            onChangeText={(v) => updateItem({ rateRupees: v })}
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Site Location</Text>
            <TextInput
              style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="e.g. Marthandam Bypass"
              value={editBookingForm.siteLocation}
              onChangeText={(v) => setEditBookingForm((p) => ({ ...p, siteLocation: v }))}
            />
            <DatePickerField
              label="Start Date"
              value={editBookingForm.startDateStr}
              onChange={(v) => setEditBookingForm((p) => ({ ...p, startDateStr: v }))}
              themeColors={themeColors}
            />
            <DatePickerField
              label="End Date"
              value={editBookingForm.endDateStr}
              onChange={(v) => setEditBookingForm((p) => ({ ...p, endDateStr: v }))}
              themeColors={themeColors}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Delivery (₹)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="0"
                  keyboardType="numeric"
                  value={editBookingForm.deliveryRupees}
                  onChangeText={(v) => setEditBookingForm((p) => ({ ...p, deliveryRupees: v }))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Discount (₹)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="0"
                  keyboardType="numeric"
                  value={editBookingForm.discountRupees}
                  onChangeText={(v) => setEditBookingForm((p) => ({ ...p, discountRupees: v }))}
                />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Tax / GST (₹)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="0"
                  keyboardType="numeric"
                  value={editBookingForm.taxRupees}
                  onChangeText={(v) => setEditBookingForm((p) => ({ ...p, taxRupees: v }))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Security Deposit (₹)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="0"
                  keyboardType="numeric"
                  value={editBookingForm.depositRupees}
                  onChangeText={(v) => setEditBookingForm((p) => ({ ...p, depositRupees: v }))}
                />
              </View>
            </View>
            {editBookingForm.customAttributes && Object.keys(editBookingForm.customAttributes).length > 0 && (
              <View style={{ marginBottom: 10 }}>
                <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Custom Booking Fields</Text>
                {Object.entries(editBookingForm.customAttributes).map(([k, v]) => (
                  <View key={k} style={{ marginBottom: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: themeColors.textMuted, marginBottom: 4 }}>
                      {k.replace(/_/g, ' ')}
                    </Text>
                    <TextInput
                      style={[styles.input, { marginBottom: 0, backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                      placeholderTextColor={themeColors.textMuted}
                      value={String(v ?? '')}
                      onChangeText={(val) =>
                        setEditBookingForm((p) => ({
                          ...p,
                          customAttributes: { ...(p.customAttributes || {}), [k]: val },
                        }))
                      }
                    />
                  </View>
                ))}
              </View>
            )}
            <TouchableOpacity
              disabled={submitting}
              style={[styles.submitBtn, { backgroundColor: themeColors.primary, opacity: submitting ? 0.6 : 1 }]}
              onPress={submitEditBooking}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.submitText}>Save Booking Changes</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Cancel Booking Refund Modal */}
      <Modal
        visible={!!cancelTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setCancelTarget(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 20,
          }}
        >
          <View
            style={[
              shadow,
              {
                width: '100%',
                maxWidth: 420,
                backgroundColor: themeColors.card,
                borderColor: themeColors.border,
                borderWidth: 1,
                borderRadius: 20,
                padding: 20,
              },
            ]}
          >
            {(() => {
              const depositPaise = cancelTarget?.pricing?.securityDepositPaise || 0;
              const paidPaise = cancelTarget?.pricing?.paidAmountPaise || 0;
              const willRefundDep = depositPaise > 0 && cancelForm.refundDeposit;
              const willRefundAdv = paidPaise > 0 && cancelForm.refundAdvance;
              const totalRefundPaise = (willRefundDep ? depositPaise : 0) + (willRefundAdv ? paidPaise : 0);
              return (
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <Text style={{ fontSize: fs(17), fontWeight: '800', color: themeColors.text }}>
                      Cancel {cancelTarget?.bookingNumber}
                    </Text>
                    <TouchableOpacity onPress={() => setCancelTarget(null)}>
                      <Ionicons name="close" size={24} color={themeColors.textMuted} />
                    </TouchableOpacity>
                  </View>
                  <Text style={{ fontSize: fs(13), color: themeColors.textMuted, marginBottom: 14 }}>
                    {cancelTarget?.customerName} • Reserved stock and unpaid balance will be released.
                  </Text>

                  {depositPaise > 0 && (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: 12,
                        borderRadius: 12,
                        backgroundColor: themeColors.bg,
                        borderWidth: 1,
                        borderColor: themeColors.border,
                        marginBottom: 10,
                      }}
                    >
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: fs(14), fontWeight: '700', color: themeColors.text }}>
                          Refund Security Deposit
                        </Text>
                        <Text style={{ fontSize: fs(12), color: themeColors.textMuted, marginTop: 2 }}>
                          Held: {formatINR(depositPaise)}
                        </Text>
                      </View>
                      <Switch
                        value={Boolean(cancelForm.refundDeposit)}
                        onValueChange={(v) => setCancelForm((p) => ({ ...p, refundDeposit: v }))}
                        trackColor={{ false: themeColors.border, true: themeColors.primary }}
                        thumbColor="#fff"
                      />
                    </View>
                  )}

                  {paidPaise > 0 && (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: 12,
                        borderRadius: 12,
                        backgroundColor: themeColors.bg,
                        borderWidth: 1,
                        borderColor: themeColors.border,
                        marginBottom: 12,
                      }}
                    >
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: fs(14), fontWeight: '700', color: themeColors.text }}>
                          Refund Advance/Rental Paid
                        </Text>
                        <Text style={{ fontSize: fs(12), color: themeColors.textMuted, marginTop: 2 }}>
                          Paid: {formatINR(paidPaise)}
                        </Text>
                      </View>
                      <Switch
                        value={Boolean(cancelForm.refundAdvance)}
                        onValueChange={(v) => setCancelForm((p) => ({ ...p, refundAdvance: v }))}
                        trackColor={{ false: themeColors.border, true: themeColors.primary }}
                        thumbColor="#fff"
                      />
                    </View>
                  )}

                  {(willRefundDep || willRefundAdv) && (
                    <View style={{ marginBottom: 14 }}>
                      <Text style={[styles.fieldLabel, { color: themeColors.textMuted, marginBottom: 6 }]}>
                        Refund Method
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {[
                          { key: 'cash', label: 'Cash' },
                          { key: 'upi', label: 'UPI' },
                          { key: 'bank_transfer', label: 'Bank Transfer' },
                        ].map((m) => {
                          const active = cancelForm.refundMethod === m.key;
                          return (
                            <TouchableOpacity
                              key={m.key}
                              onPress={() => setCancelForm((p) => ({ ...p, refundMethod: m.key }))}
                              style={{
                                flex: 1,
                                paddingVertical: 10,
                                borderRadius: 10,
                                alignItems: 'center',
                                borderWidth: 1.5,
                                backgroundColor: active ? themeColors.primary : themeColors.bg,
                                borderColor: active ? themeColors.primary : themeColors.border,
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 12,
                                  fontWeight: '700',
                                  color: active ? '#fff' : themeColors.text,
                                }}
                              >
                                {m.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 12,
                      borderRadius: 12,
                      backgroundColor: totalRefundPaise > 0 ? themeColors.primaryLight : themeColors.bg,
                      marginBottom: 16,
                    }}
                  >
                    <Text style={{ fontSize: fs(13), fontWeight: '700', color: themeColors.text }}>
                      Total Refund
                    </Text>
                    <Text style={{ fontSize: fs(15), fontWeight: '800', color: totalRefundPaise > 0 ? themeColors.primary : themeColors.textMuted }}>
                      {formatINR(totalRefundPaise)}
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity
                      disabled={submitting}
                      onPress={() => setCancelTarget(null)}
                      style={{
                        flex: 1,
                        paddingVertical: 13,
                        borderRadius: 12,
                        alignItems: 'center',
                        backgroundColor: themeColors.bg,
                        borderWidth: 1,
                        borderColor: themeColors.border,
                      }}
                    >
                      <Text style={{ fontWeight: '700', color: themeColors.text }}>Keep Booking</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={submitting}
                      onPress={submitCancelBooking}
                      style={{
                        flex: 1,
                        paddingVertical: 13,
                        borderRadius: 12,
                        alignItems: 'center',
                        backgroundColor: themeColors.danger,
                        opacity: submitting ? 0.6 : 1,
                      }}
                    >
                      {submitting ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={{ fontWeight: '800', color: '#fff' }}>Cancel Booking</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    marginRight: 10,
  },
  addIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterRow: { flexGrow: 0, flexShrink: 0, marginBottom: 6 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
    alignSelf: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  chipTextActive: { color: '#fff' },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bkNum: { fontSize: 16, fontWeight: '800', color: colors.text },
  statusPill: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  custName: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: 6 },
  itemsText: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  meta: { fontSize: 12, color: colors.textMuted },
  total: { fontSize: 13, fontWeight: '800', color: colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, gap: 8 },
  actBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  actText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  modalWrap: { flex: 1, backgroundColor: colors.bg },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 14,
  },
  condRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  condPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  condPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  condText: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  condTextActive: { color: '#fff' },
  submitBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
