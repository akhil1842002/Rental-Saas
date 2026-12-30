import { memo, useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api/client';
import { colors, shadow } from '../theme';
import { formatDateTime, formatINR } from '../utils/format';
import { DatePickerField, toYMD } from './DatePickerField';
import { FastTextInput, flushAllFastInputs } from './FastInput';
import { ReqStar } from './ReqStar';

export const METER_FUEL_CATEGORIES = new Set([
  'vehicles-car-rental',
  'construction-equipment',
  'agricultural-equipment',
  'power-energy',
  'logistics-material-handling',
  'marine-water-equipment',
  'mining-quarry-equipment',
]);

export function needsMeterAndFuel(booking, categoryMap = {}) {
  return (booking?.items || []).some((i) => {
    const eq = i.equipmentId;
    if (!eq || eq.trackingType === 'quantity') return false;
    const cat = categoryMap[eq.categorySlug];
    if (cat) return !!cat.requiresMeterFuel;
    return METER_FUEL_CATEGORIES.has(eq.categorySlug);
  });
}

export function getRangeForPreset(preset) {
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
}

export function buildDateWithTime(baseDate, timeStr) {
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
}

export function formatTime12(dt) {
  const d = dt ? new Date(dt) : new Date();
  const h24 = d.getHours();
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${ampm}`;
}

export function applyAmPm(str, targetAmPm) {
  const cleaned = String(str || '').replace(/\s*(AM|PM)\s*$/i, '').trim() || '09:00';
  return `${cleaned} ${targetAmPm}`;
}

export function time12To24(str) {
  const dt = buildDateWithTime(new Date(), str);
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

export function getAmPm(str) {
  return /\bPM\b/i.test(str || '') ? 'PM' : 'AM';
}

export function parseYMD(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return new Date();
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export function getEffectiveElapsedMs(b, endMs) {
  const startMs = new Date(b.dispatchInfo.dispatchedAt).getTime();
  const basePaused = b.dispatchInfo?.totalPausedMs || 0;
  const activePause =
    b.dispatchInfo?.isTimerPaused && b.dispatchInfo?.pausedAt
      ? Math.max(0, endMs - new Date(b.dispatchInfo.pausedAt).getTime())
      : 0;
  return Math.max(0, endMs - startMs - basePaused - activePause);
}

export function computeReturnAutoHours(bk, endDateStr, endTimeStr, endMeterStr) {
  if (!bk) return '';
  const hasHourly = (bk.items || []).some((it) => it.rentalUnit === 'hour');
  if (!hasHourly) return '';
  const startMeter = bk.dispatchInfo?.startMeterReading;
  const endMeter = Number(endMeterStr);
  if (
    startMeter !== undefined &&
    startMeter !== null &&
    endMeterStr !== '' &&
    Number.isFinite(endMeter) &&
    endMeter > startMeter
  ) {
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
}

export const formatPaiseForInput = (paise) =>
  paise > 0 ? String(Number((paise / 100).toFixed(2))) : '';

export const getReturnItemKey = (it, idx) =>
  String(
    it._id || it.assetId?._id || it.assetId || `${it.equipmentId?._id || it.equipmentId}-${idx}`
  );

export const parseOptionalNonNegRupees = (str) => {
  const trimmed = String(str ?? '').trim();
  if (trimmed === '') return { ok: true, value: 0 };
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return { ok: false, value: 0 };
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return { ok: false, value: 0 };
  return { ok: true, value: n };
};

export const parseOptionalMeter = (str) => {
  const trimmed = String(str ?? '').trim();
  if (trimmed === '') return { ok: true, value: undefined };
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return { ok: false, value: undefined };
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return { ok: false, value: undefined };
  return { ok: true, value: n };
};

export const getBookedItemHoursMap = (items) => {
  const next = {};
  (items || []).forEach((it, idx) => {
    if (it.rentalUnit === 'hour') {
      next[getReturnItemKey(it, idx)] = String(it.duration || 1);
    }
  });
  return next;
};

export const applyAllItemHours = (items, val) => {
  const next = {};
  (items || []).forEach((it, idx) => {
    if (it.rentalUnit === 'hour') {
      next[getReturnItemKey(it, idx)] = val;
    }
  });
  return next;
};

export const computeReturnPreview = (bk, form, qtyMap, hrsMap) => {
  const items = bk?.items || [];
  const showPartialQty = items.length > 1 || items.some((it) => (it.quantity || 1) > 1);
  const isAllReturning = items.every((it, idx) => {
    const total = it.quantity || 1;
    const alreadyReturned = it.returnedQuantity || 0;
    const remaining = Math.max(0, total - alreadyReturned);
    if (remaining === 0) return true;
    if (!showPartialQty) return true;
    const key = getReturnItemKey(it, idx);
    const raw = qtyMap[key] !== undefined ? String(qtyMap[key]).trim() : String(remaining);
    const qtyNow = raw === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
    return alreadyReturned + qtyNow >= total;
  });
  const hourlyEntries = items
    .map((it, idx) => ({ it, idx, key: getReturnItemKey(it, idx) }))
    .filter((e) => e.it.rentalUnit === 'hour');
  let hourlyDeltaPaise = 0;
  if (isAllReturning && hourlyEntries.length > 0) {
    const prevHourlyPaise = hourlyEntries.reduce((acc, { it }) => acc + (it.lineTotalPaise || 0), 0);
    const nextHourlyPaise =
      hourlyEntries.length >= 2
        ? hourlyEntries.reduce((acc, { it, key }) => {
            const rawH = String(hrsMap[key] ?? it.duration ?? '').trim();
            const h = Number(rawH);
            const usedH = Number.isFinite(h) && h > 0 ? h : it.duration || 0;
            return acc + Math.round((it.unitRatePaise || 0) * usedH * (it.quantity || 1));
          }, 0)
        : (() => {
            const rawH = String(form.finalHours ?? '').trim();
            const h = Number(rawH);
            if (!rawH || !Number.isFinite(h) || h <= 0) return prevHourlyPaise;
            return hourlyEntries.reduce(
              (acc, { it }) => acc + Math.round((it.unitRatePaise || 0) * h * (it.quantity || 1)),
              0
            );
          })();
    hourlyDeltaPaise = nextHourlyPaise - prevHourlyPaise;
  }
  const dmgRes = parseOptionalNonNegRupees(form.damageRupees);
  const lateRes = parseOptionalNonNegRupees(form.lateRupees);
  const depRes = parseOptionalNonNegRupees(form.depositDeductRupees);
  const damagePaise = dmgRes.ok ? Math.round(dmgRes.value * 100) : 0;
  const latePaise = lateRes.ok ? Math.round(lateRes.value * 100) : 0;
  const typedDeductPaise = depRes.ok ? Math.round(depRes.value * 100) : 0;
  const projectedTotalPaise =
    Math.max(0, (bk?.pricing?.totalAmountPaise || 0) + hourlyDeltaPaise) + damagePaise + latePaise;
  const paidPaise = bk?.pricing?.paidAmountPaise || 0;
  const heldDepositPaise = bk?.pricing?.securityDepositPaise || 0;
  const dueBeforeDepositPaise = Math.max(0, projectedTotalPaise - paidPaise);
  const effectiveDeductPaise = isAllReturning ? Math.min(typedDeductPaise, heldDepositPaise) : 0;
  const depositRefundPaise = isAllReturning
    ? Math.max(0, heldDepositPaise - effectiveDeductPaise)
    : 0;
  const balanceAfterPaise = dueBeforeDepositPaise;
  const totalCollectedPaise = paidPaise + heldDepositPaise;
  const totalRefundedPaise = depositRefundPaise;
  const netRetainedPaise = Math.max(0, totalCollectedPaise - totalRefundedPaise);
  return {
    showPartialQty,
    isAllReturning,
    damagePaise,
    latePaise,
    typedDeductPaise,
    projectedTotalPaise,
    paidPaise,
    heldDepositPaise,
    dueBeforeDepositPaise,
    effectiveDeductPaise,
    depositRefundPaise,
    balanceAfterPaise,
    totalCollectedPaise,
    totalRefundedPaise,
    netRetainedPaise,
  };
};

export const BookingFilterModal = memo(function BookingFilterModal({
  visible,
  statuses,
  statusLabelMap,
  status,
  setStatus,
  dateMode,
  setDateMode,
  fromDate,
  setFromDate,
  toDate,
  setToDate,
  onClose,
  showAlert,
  themeColors,
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible ? (
        <TouchableOpacity
          activeOpacity={1}
          onPress={onClose}
          style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'flex-end' }}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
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
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <Text style={{ fontSize: 16, fontWeight: '800', color: themeColors.text }}>
                Filter Bookings
              </Text>
              <TouchableOpacity onPress={onClose}>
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
                      {
                        marginRight: 0,
                        backgroundColor: themeColors.bg,
                        borderColor: themeColors.border,
                      },
                      active && {
                        backgroundColor: themeColors.primary,
                        borderColor: themeColors.primary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: themeColors.text },
                        active && styles.chipTextActive,
                      ]}
                    >
                      {(statusLabelMap[st] || st).toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Date Period</Text>
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: dateMode === 'custom' ? 12 : 18,
              }}
            >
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
                      showAlert({
                        title: 'Invalid Date Range',
                        message: 'To date cannot be before From date',
                        type: 'error',
                      });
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
                style={[
                  styles.submitBtn,
                  {
                    flex: 1,
                    marginTop: 0,
                    backgroundColor: themeColors.bg,
                    borderWidth: 1,
                    borderColor: themeColors.border,
                  },
                ]}
              >
                <Text style={[styles.submitText, { color: themeColors.text }]}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onClose}
                style={[styles.submitBtn, { flex: 2, marginTop: 0, backgroundColor: themeColors.primary }]}
              >
                <Text style={styles.submitText}>Apply Filters</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      ) : null}
    </Modal>
  );
});

function DispatchModalBody({
  dispatchTarget,
  categoryMap,
  onClose,
  onSuccess,
  showAlert,
  themeColors,
}) {
  const [dispatchForm, setDispatchForm] = useState(() => ({
    startMeter: '',
    fuelLevel: 'Full',
    notes: '',
    startTimeStr: formatTime12(new Date()),
    showMeterFuel: needsMeterAndFuel(dispatchTarget, categoryMap),
  }));
  const [submitting, setSubmitting] = useState(false);

  const submitDispatch = async () => {
    flushAllFastInputs();
    if (submitting) return;
    const startMeterRes = dispatchForm.showMeterFuel
      ? parseOptionalMeter(dispatchForm.startMeter)
      : { ok: true, value: undefined };
    if (!startMeterRes.ok) {
      showAlert({
        title: 'Invalid Reading',
        message: 'Enter a valid non-negative starting meter reading.',
        type: 'error',
      });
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
      onClose();
      showAlert({ title: 'Dispatched', message: 'Equipment marked as active rental', type: 'success' });
      onSuccess?.();
    } catch (err) {
      showAlert({
        title: 'Dispatch Failed',
        message: err.response?.data?.error || 'Could not dispatch',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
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
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled">
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 6,
          }}
        >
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
          <FastTextInput
            style={[
              styles.input,
              {
                flex: 1,
                marginBottom: 0,
                backgroundColor: themeColors.card,
                borderColor: themeColors.border,
                color: themeColors.text,
              },
            ]}
            placeholderTextColor={themeColors.textMuted}
            placeholder="09:00 AM"
            value={dispatchForm.startTimeStr}
            onChangeText={(v) => setDispatchForm((p) => ({ ...p, startTimeStr: v }))}
          />
          {['AM', 'PM'].map((mer) => {
            const active = getAmPm(dispatchForm.startTimeStr) === mer;
            return (
              <TouchableOpacity
                key={mer}
                onPress={() =>
                  setDispatchForm((p) => ({ ...p, startTimeStr: applyAmPm(p.startTimeStr, mer) }))
                }
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 12,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: active ? themeColors.primary : themeColors.border,
                  backgroundColor: active ? themeColors.primary : themeColors.card,
                }}
              >
                <Text style={{ color: active ? '#fff' : themeColors.text, fontWeight: '800', fontSize: 12 }}>
                  {mer}
                </Text>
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
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
              Starting Meter Reading (optional)
            </Text>
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholderTextColor={themeColors.textMuted}
              keyboardType="decimal-pad"
              placeholder="e.g. 1420"
              value={dispatchForm.startMeter}
              onChangeText={(v) => setDispatchForm((p) => ({ ...p, startMeter: v }))}
            />
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Fuel Level</Text>
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholderTextColor={themeColors.textMuted}
              value={dispatchForm.fuelLevel}
              onChangeText={(v) => setDispatchForm((p) => ({ ...p, fuelLevel: v }))}
            />
          </>
        )}
        <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
          Checklist / Handover Notes
        </Text>
        <FastTextInput
          style={[
            styles.input,
            {
              backgroundColor: themeColors.card,
              borderColor: themeColors.border,
              color: themeColors.text,
            },
          ]}
          placeholderTextColor={themeColors.textMuted}
          placeholder="Condition & accessories checked"
          value={dispatchForm.notes}
          onChangeText={(v) => setDispatchForm((p) => ({ ...p, notes: v }))}
        />
        <TouchableOpacity
          disabled={submitting}
          style={[styles.submitBtn, { backgroundColor: themeColors.primary, opacity: submitting ? 0.6 : 1 }]}
          onPress={submitDispatch}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.submitText}>Confirm Dispatch</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const BookingDispatchModal = memo(function BookingDispatchModal({
  dispatchTarget,
  categoryMap,
  onClose,
  onSuccess,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={!!dispatchTarget}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {dispatchTarget ? (
        <DispatchModalBody
          dispatchTarget={dispatchTarget}
          categoryMap={categoryMap}
          onClose={onClose}
          onSuccess={onSuccess}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

function ReturnModalBody({
  returnTarget,
  categoryMap,
  onClose,
  onSuccess,
  showAlert,
  themeColors,
}) {
  const [returnQtyMap, setReturnQtyMap] = useState(() => {
    const initQty = {};
    (returnTarget.items || []).forEach((it, idx) => {
      const rem = Math.max(0, (it.quantity || 1) - (it.returnedQuantity || 0));
      initQty[getReturnItemKey(it, idx)] = String(rem);
    });
    return initQty;
  });
  const [itemHoursMap, setItemHoursMap] = useState(() =>
    getBookedItemHoursMap(returnTarget.items)
  );
  const [returnForm, setReturnForm] = useState(() => {
    const nowDate = toYMD(new Date());
    const nowTime = formatTime12(new Date());
    const firstHourly = (returnTarget.items || []).find((it) => it.rentalUnit === 'hour');
    const bookedHrs = firstHourly?.duration ? String(firstHourly.duration) : '1';
    const hadStartMeter =
      returnTarget.dispatchInfo?.startMeterReading !== undefined &&
      returnTarget.dispatchInfo?.startMeterReading !== null;
    return {
      endMeter: '',
      condition: 'good',
      damageRupees: '',
      lateRupees: '',
      depositDeductRupees: '',
      endDateStr: nowDate,
      endTimeStr: nowTime,
      billingMode: 'booked',
      finalHours: bookedHrs,
      showMeterFuel: needsMeterAndFuel(returnTarget, categoryMap) || hadStartMeter,
    };
  });
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(
    () => computeReturnPreview(returnTarget, returnForm, returnQtyMap, itemHoursMap),
    [returnTarget, returnForm, returnQtyMap, itemHoursMap]
  );

  const handleReturnTimeChange = useCallback(
    (nextTime24, nextDate) => {
      const nextT12 = formatTime12(buildDateWithTime(new Date(), nextTime24));
      setReturnForm((p) => {
        const dStr = nextDate || p.endDateStr;
        const nextEst = computeReturnAutoHours(returnTarget, dStr, nextT12, p.endMeter);
        if (p.billingMode === 'estimated' && nextEst) {
          setItemHoursMap(applyAllItemHours(returnTarget?.items, nextEst));
        }
        return {
          ...p,
          endDateStr: dStr,
          endTimeStr: nextT12,
          ...(p.billingMode === 'estimated' && nextEst ? { finalHours: nextEst } : {}),
        };
      });
    },
    [returnTarget]
  );

  const handleReturnDateChange = useCallback(
    (v) => {
      setReturnForm((p) => {
        const nextEst = computeReturnAutoHours(returnTarget, v, p.endTimeStr, p.endMeter);
        if (p.billingMode === 'estimated' && nextEst) {
          setItemHoursMap(applyAllItemHours(returnTarget?.items, nextEst));
        }
        return {
          ...p,
          endDateStr: v,
          ...(p.billingMode === 'estimated' && nextEst ? { finalHours: nextEst } : {}),
        };
      });
    },
    [returnTarget]
  );

  const submitReturn = async () => {
    flushAllFastInputs();
    if (submitting) return;
    const damageRes = parseOptionalNonNegRupees(returnForm.damageRupees);
    const lateRes = parseOptionalNonNegRupees(returnForm.lateRupees);
    const depositDeductRes = parseOptionalNonNegRupees(returnForm.depositDeductRupees);
    if (!damageRes.ok || !lateRes.ok || !depositDeductRes.ok) {
      showAlert({
        title: 'Invalid Amount',
        message: 'Enter valid non-negative amounts for Damage, Late Fee, and Deposit Deduction.',
        type: 'error',
      });
      return;
    }
    const curPreview = computeReturnPreview(returnTarget, returnForm, returnQtyMap, itemHoursMap);
    if (!curPreview.isAllReturning && curPreview.typedDeductPaise > 0) {
      showAlert({
        title: 'Partial Return',
        message:
          'Security deposit settles only when the final item is returned. Set Deposit Deduction to 0 for this partial return.',
        type: 'error',
      });
      return;
    }
    if (curPreview.isAllReturning && curPreview.typedDeductPaise > curPreview.heldDepositPaise) {
      showAlert({
        title: 'Exceeds Deposit Held',
        message: `Security deposit held is ${formatINR(curPreview.heldDepositPaise)}. Cannot deduct ${formatINR(curPreview.typedDeductPaise)}.`,
        type: 'error',
      });
      return;
    }
    const endMeterRes = returnForm.showMeterFuel
      ? parseOptionalMeter(returnForm.endMeter)
      : { ok: true, value: undefined };
    if (!endMeterRes.ok) {
      showAlert({
        title: 'Invalid Reading',
        message: 'Enter a valid non-negative ending meter reading.',
        type: 'error',
      });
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
    } else if (
      hasHourly &&
      rawFinalHrs !== '' &&
      (!/^\d+(\.\d+)?$/.test(rawFinalHrs) || !Number.isFinite(parsedFinalHrs) || parsedFinalHrs <= 0)
    ) {
      showAlert({
        title: 'Invalid Hours',
        message: 'Enter a valid positive number of billable hours.',
        type: 'error',
      });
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
      await api.post(`/bookings/${returnTarget._id}/return`, {
        returnedAt: returnDt.toISOString(),
        ...(isMultiHourly && itemHoursPayload
          ? { itemHours: itemHoursPayload }
          : hasHourly &&
              rawFinalHrs !== '' &&
              Number.isFinite(parsedFinalHrs) &&
              parsedFinalHrs > 0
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
      onClose();
      onSuccess?.(returnedId);
    } catch (err) {
      showAlert({
        title: 'Return Failed',
        message: err.response?.data?.error || 'Could not complete return',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const partialWithDeposit = !preview.isAllReturning && preview.heldDepositPaise > 0;
  const overHeld = preview.isAllReturning && preview.typedDeductPaise > preview.heldDepositPaise;
  const bothDamageAndDepositCut =
    preview.isAllReturning &&
    preview.effectiveDeductPaise > 0 &&
    (preview.damagePaise > 0 || preview.latePaise > 0);

  return (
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
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled">
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 4,
          }}
        >
          <Text style={[styles.fieldLabel, { color: themeColors.textMuted, marginBottom: 0 }]}>
            Return Date & Time
          </Text>
          <TouchableOpacity
            onPress={() => {
              const nowD = toYMD(new Date());
              const nowT = formatTime12(new Date());
              const nextEst = computeReturnAutoHours(
                returnTarget,
                nowD,
                nowT,
                returnForm.endMeter
              );
              setReturnForm((p) => ({
                ...p,
                endDateStr: nowD,
                endTimeStr: nowT,
                ...(p.billingMode === 'estimated' && nextEst ? { finalHours: nextEst } : {}),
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
          onTimeChange={handleReturnTimeChange}
          onChange={handleReturnDateChange}
          themeColors={themeColors}
        />

        {(returnTarget?.items || []).some((it) => it.rentalUnit === 'hour') &&
          (() => {
            const hourlyEntries = (returnTarget?.items || [])
              .map((it, idx) => ({ it, idx, key: getReturnItemKey(it, idx) }))
              .filter((e) => e.it.rentalUnit === 'hour');
            const hourlyItems = hourlyEntries.map((e) => e.it);
            const isMultiHourly = hourlyEntries.length >= 2;
            const bookedHrs = hourlyItems[0]?.duration ? String(hourlyItems[0].duration) : '1';
            const bookedPaise = hourlyItems.reduce(
              (acc, it) =>
                acc +
                (it.lineTotalPaise ||
                  Math.round((it.unitRatePaise || 0) * (it.duration || 1) * (it.quantity || 1))),
              0
            );
            const estHrs =
              computeReturnAutoHours(
                returnTarget,
                returnForm.endDateStr,
                returnForm.endTimeStr,
                returnForm.endMeter
              ) || bookedHrs;
            const estPaise = hourlyItems.reduce(
              (acc, it) =>
                acc + Math.round((it.unitRatePaise || 0) * Number(estHrs || 0) * (it.quantity || 1)),
              0
            );
            const finalPaise = isMultiHourly
              ? hourlyEntries.reduce((acc, { it, key }) => {
                  const h = Number(itemHoursMap[key] ?? it.duration ?? 0);
                  return (
                    acc +
                    (Number.isFinite(h) && h > 0
                      ? Math.round((it.unitRatePaise || 0) * h * (it.quantity || 1))
                      : 0)
                  );
                }, 0)
              : Number(returnForm.finalHours) > 0
                ? hourlyItems.reduce(
                    (acc, it) =>
                      acc +
                      Math.round(
                        (it.unitRatePaise || 0) * Number(returnForm.finalHours) * (it.quantity || 1)
                      ),
                    0
                  )
                : bookedPaise;
            return (
              <View
                style={{
                  backgroundColor: themeColors.primaryLight,
                  padding: 12,
                  borderRadius: 12,
                  marginBottom: 12,
                }}
              >
                <Text
                  style={{ color: themeColors.primary, fontSize: 12, fontWeight: '800', marginBottom: 4 }}
                >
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
                      borderColor:
                        returnForm.billingMode === 'booked' ? themeColors.primary : themeColors.border,
                      backgroundColor: themeColors.card,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>
                      Booked Amount
                    </Text>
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
                      borderColor:
                        returnForm.billingMode === 'estimated'
                          ? themeColors.primary
                          : themeColors.border,
                      backgroundColor: themeColors.card,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>
                      Time Estimated
                    </Text>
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
                      const linePaise =
                        Number.isFinite(hNum) && hNum > 0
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
                              {it.equipmentName}
                              {it.assetCode ? ` (${it.assetCode})` : ''}
                            </Text>
                            <Text style={{ fontSize: 11, color: themeColors.textMuted, marginTop: 2 }}>
                              {formatINR(it.unitRatePaise || 0)}/hr
                              {(it.quantity || 1) > 1 ? ` × ${it.quantity}` : ''} • {formatINR(linePaise)}
                            </Text>
                          </View>
                          <View style={{ width: 84 }}>
                            <FastTextInput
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
                                setReturnForm((p) =>
                                  p.billingMode === 'custom' ? p : { ...p, billingMode: 'custom' }
                                );
                                setItemHoursMap((prev) => ({ ...prev, [key]: v }));
                              }}
                            />
                            <Text
                              style={{
                                fontSize: 10,
                                textAlign: 'center',
                                color: themeColors.textMuted,
                                marginTop: 2,
                              }}
                            >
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
                    <FastTextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: themeColors.card,
                          borderColor: themeColors.primary,
                          color: themeColors.text,
                          marginBottom: 4,
                        },
                      ]}
                      keyboardType="decimal-pad"
                      value={returnForm.finalHours}
                      onChangeText={(v) =>
                        setReturnForm((p) => ({ ...p, billingMode: 'custom', finalHours: v }))
                      }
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
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
              Ending Meter Reading
            </Text>
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholderTextColor={themeColors.textMuted}
              keyboardType="decimal-pad"
              placeholder="e.g. 1428"
              value={returnForm.endMeter}
              onChangeText={(v) => {
                const nextEst = computeReturnAutoHours(
                  returnTarget,
                  returnForm.endDateStr,
                  returnForm.endTimeStr,
                  v
                );
                setReturnForm((p) => ({
                  ...p,
                  endMeter: v,
                  ...(p.billingMode === 'estimated' && nextEst ? { finalHours: nextEst } : {}),
                }));
                if (returnForm.billingMode === 'estimated' && nextEst) {
                  setItemHoursMap(applyAllItemHours(returnTarget?.items, nextEst));
                }
              }}
            />
          </>
        )}

        {((returnTarget?.items || []).length > 1 ||
          (returnTarget?.items || []).some((it) => (it.quantity || 1) > 1)) && (
          <View style={{ marginBottom: 10 }}>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
              Return Quantities (Partial Return Supported)
            </Text>
            {(returnTarget?.items || []).map((it, idx) => {
              const total = it.quantity || 1;
              const returned = it.returnedQuantity || 0;
              const remaining = Math.max(0, total - returned);
              if (remaining === 0) return null;
              const itemKey = getReturnItemKey(it, idx);
              return (
                <View
                  key={itemKey}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}
                >
                  <Text style={{ flex: 1, color: themeColors.text, fontSize: 13, fontWeight: '600' }}>
                    {it.equipmentName}
                    {it.assetCode ? ` (${it.assetCode})` : ''} (Remaining: {remaining}/{total})
                  </Text>
                  <FastTextInput
                    style={[
                      styles.input,
                      {
                        width: 84,
                        marginBottom: 0,
                        textAlign: 'center',
                        backgroundColor: themeColors.card,
                        borderColor: themeColors.border,
                        color: themeColors.text,
                      },
                    ]}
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
              onPress={() => setReturnForm((p) => ({ ...p, condition: c }))}
              style={[
                styles.condPill,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
                returnForm.condition === c && {
                  backgroundColor: themeColors.primary,
                  borderColor: themeColors.primary,
                },
              ]}
            >
              <Text
                style={[
                  styles.condText,
                  { color: themeColors.textMuted },
                  returnForm.condition === c && styles.condTextActive,
                ]}
              >
                {c.replace('_', ' ').toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Damage Charge (₹)</Text>
        <FastTextInput
          style={[
            styles.input,
            {
              backgroundColor: themeColors.card,
              borderColor: themeColors.border,
              color: themeColors.text,
            },
          ]}
          placeholderTextColor={themeColors.textMuted}
          placeholder="0"
          keyboardType="decimal-pad"
          value={returnForm.damageRupees}
          onChangeText={(v) => setReturnForm((p) => ({ ...p, damageRupees: v }))}
        />

        <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Late Fee (₹)</Text>
        <FastTextInput
          style={[
            styles.input,
            {
              backgroundColor: themeColors.card,
              borderColor: themeColors.border,
              color: themeColors.text,
            },
          ]}
          placeholderTextColor={themeColors.textMuted}
          placeholder="0"
          keyboardType="decimal-pad"
          value={returnForm.lateRupees}
          onChangeText={(v) => setReturnForm((p) => ({ ...p, lateRupees: v }))}
        />

        <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
          Amount You Keep from Deposit (₹)
        </Text>
        <Text style={{ fontSize: 11, color: themeColors.textMuted, marginTop: -4, marginBottom: 6 }}>
          Deposit Collected: {formatINR(preview.heldDepositPaise)} • Enter 0 to refund full deposit to client. Separate from rental balance.
        </Text>
        <FastTextInput
          editable={!partialWithDeposit}
          style={[
            styles.input,
            {
              backgroundColor: partialWithDeposit ? themeColors.bg : themeColors.card,
              borderColor: overHeld ? themeColors.warning : themeColors.border,
              color: partialWithDeposit ? themeColors.textMuted : themeColors.text,
              opacity: partialWithDeposit ? 0.65 : 1,
              marginBottom: !partialWithDeposit && preview.heldDepositPaise > 0 ? 6 : 12,
            },
          ]}
          placeholderTextColor={themeColors.textMuted}
          placeholder="0 (refund all to client)"
          keyboardType="decimal-pad"
          value={returnForm.depositDeductRupees}
          onChangeText={(v) => setReturnForm((p) => ({ ...p, depositDeductRupees: v }))}
        />
        {!partialWithDeposit && preview.heldDepositPaise > 0 && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: themeColors.primaryLight,
              borderRadius: 10,
              paddingVertical: 8,
              paddingHorizontal: 12,
              marginBottom: 12,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.warning }}>
              You Keep: {formatINR(preview.effectiveDeductPaise)}
            </Text>
            <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.secondary }}>
              Refund to Client: {formatINR(preview.depositRefundPaise)}
            </Text>
          </View>
        )}
        {partialWithDeposit && (
          <View
            style={{
              backgroundColor: themeColors.primaryLight,
              borderRadius: 10,
              padding: 10,
              marginBottom: 12,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <Text style={{ color: themeColors.primary, fontSize: 12, fontWeight: '700', flex: 1 }}>
              Partial return: Deposit ({formatINR(preview.heldDepositPaise)}) settles automatically when the final item is returned.
            </Text>
            {preview.typedDeductPaise > 0 && (
              <TouchableOpacity
                onPress={() => setReturnForm((p) => ({ ...p, depositDeductRupees: '' }))}
                style={{
                  backgroundColor: themeColors.card,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 8,
                }}
              >
                <Text style={{ color: themeColors.primary, fontSize: 11, fontWeight: '800' }}>
                  Clear
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {preview.isAllReturning &&
          (preview.heldDepositPaise > 0 ||
            preview.damagePaise > 0 ||
            preview.latePaise > 0 ||
            preview.dueBeforeDepositPaise > 0) && (
            <View
              style={{
                backgroundColor: themeColors.card,
                borderColor: overHeld ? themeColors.warning : themeColors.border,
                borderWidth: 1,
                borderRadius: 12,
                padding: 12,
                marginBottom: 12,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.text, marginBottom: 6 }}>
                Live Return Settlement Preview
              </Text>
              {[
                {
                  label: 'Rental Bill (incl. Damage / Late)',
                  value: formatINR(preview.projectedTotalPaise),
                  color: themeColors.text,
                },
                {
                  label: 'Rental Paid (Cash/UPI)',
                  value: formatINR(preview.paidPaise),
                  color: themeColors.success,
                },
                {
                  label: 'Rental Balance Due',
                  value: formatINR(preview.balanceAfterPaise),
                  color: preview.balanceAfterPaise > 0 ? themeColors.danger : themeColors.success,
                  bold: true,
                },
                ...(preview.heldDepositPaise > 0
                  ? [
                      {
                        label: 'Deposit Collected',
                        value: formatINR(preview.heldDepositPaise),
                        color: themeColors.primary,
                        divider: true,
                      },
                      {
                        label: 'Deposit Deducted (Retained)',
                        value: formatINR(preview.effectiveDeductPaise),
                        color: themeColors.warning,
                      },
                      {
                        label: 'Deposit to Refund',
                        value: formatINR(preview.depositRefundPaise),
                        color: themeColors.secondary,
                      },
                      {
                        label: 'Total Collected',
                        value: formatINR(preview.totalCollectedPaise),
                        color: themeColors.text,
                        divider: true,
                      },
                      {
                        label: 'Total Refunded',
                        value: formatINR(preview.totalRefundedPaise),
                        color: themeColors.warning,
                      },
                      {
                        label: 'Net Amount Retained',
                        value: formatINR(preview.netRetainedPaise),
                        color: themeColors.success,
                        bold: true,
                      },
                    ]
                  : []),
              ].map((row) => (
                <View
                  key={row.label}
                  style={[
                    { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
                    row.divider && {
                      marginTop: 5,
                      paddingTop: 5,
                      borderTopWidth: 1,
                      borderTopColor: themeColors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: themeColors.textMuted,
                      fontWeight: row.bold ? '800' : '600',
                    }}
                  >
                    {row.label}
                  </Text>
                  <Text style={{ fontSize: 12, color: row.color, fontWeight: '800' }}>
                    {row.value}
                  </Text>
                </View>
              ))}
              {(overHeld || bothDamageAndDepositCut) && (
                <View
                  style={{
                    marginTop: 8,
                    padding: 9,
                    borderRadius: 8,
                    backgroundColor: '#FEF3C7',
                    borderWidth: 1,
                    borderColor: '#F59E0B',
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#92400E', lineHeight: 16 }}>
                    {overHeld
                      ? `Deposit held is only ${formatINR(preview.heldDepositPaise)}. Reduce Deposit Deduction to ${formatINR(preview.heldDepositPaise)} or less.`
                      : `Note: Damage/Late Fee is added to Rental Balance Due separately from the deposit deduction. Leave Damage/Late Fee as ₹0 if you only want to deduct from the deposit.`}
                  </Text>
                </View>
              )}
            </View>
          )}

        <TouchableOpacity
          disabled={submitting}
          style={[styles.submitBtn, { backgroundColor: themeColors.primary, opacity: submitting ? 0.6 : 1 }]}
          onPress={submitReturn}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.submitText}>Complete Return</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const BookingReturnModal = memo(function BookingReturnModal({
  returnTarget,
  categoryMap,
  onClose,
  onSuccess,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={!!returnTarget}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {returnTarget ? (
        <ReturnModalBody
          returnTarget={returnTarget}
          categoryMap={categoryMap}
          onClose={onClose}
          onSuccess={onSuccess}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

function PayModalBody({ payTarget, onClose, onSuccess, showAlert, themeColors }) {
  const [payForm, setPayForm] = useState(() => ({
    amountRupees: formatPaiseForInput(payTarget.pricing?.balancePaise),
    method: 'upi',
    ref: '',
  }));
  const [submitting, setSubmitting] = useState(false);

  const submitPayment = async () => {
    flushAllFastInputs();
    if (submitting) return;
    const amountPaise = Math.round(Number(payForm.amountRupees || 0) * 100);
    if (!amountPaise || amountPaise < 100) {
      showAlert({
        title: 'Invalid Amount',
        message: 'Please enter an amount of at least ₹1',
        type: 'error',
      });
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
      onClose();
      onSuccess?.(paidBkId);
    } catch (err) {
      showAlert({
        title: 'Payment Failed',
        message: err.response?.data?.error || 'Could not record payment',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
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
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled">
        <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
          Amount (₹)<ReqStar />
        </Text>
        <FastTextInput
          style={[
            styles.input,
            {
              backgroundColor: themeColors.card,
              borderColor: themeColors.border,
              color: themeColors.text,
            },
          ]}
          keyboardType="decimal-pad"
          value={payForm.amountRupees}
          onChangeText={(v) => setPayForm((p) => ({ ...p, amountRupees: v }))}
        />
        <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Method</Text>
        <View style={styles.condRow}>
          {['upi', 'cash', 'bank_transfer'].map((m) => (
            <TouchableOpacity
              key={m}
              onPress={() => setPayForm((p) => ({ ...p, method: m }))}
              style={[
                styles.condPill,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
                payForm.method === m && {
                  backgroundColor: themeColors.primary,
                  borderColor: themeColors.primary,
                },
              ]}
            >
              <Text
                style={[
                  styles.condText,
                  { color: themeColors.textMuted },
                  payForm.method === m && styles.condTextActive,
                ]}
              >
                {m.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
          UPI / Reference No. (optional)
        </Text>
        <FastTextInput
          style={[
            styles.input,
            {
              backgroundColor: themeColors.card,
              borderColor: themeColors.border,
              color: themeColors.text,
            },
          ]}
          value={payForm.ref}
          onChangeText={(v) => setPayForm((p) => ({ ...p, ref: v }))}
        />
        <TouchableOpacity
          disabled={submitting}
          style={[styles.submitBtn, { backgroundColor: themeColors.primary, opacity: submitting ? 0.6 : 1 }]}
          onPress={submitPayment}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.submitText}>Save Payment</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const BookingPayModal = memo(function BookingPayModal({
  payTarget,
  onClose,
  onSuccess,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={!!payTarget}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {payTarget ? (
        <PayModalBody
          payTarget={payTarget}
          onClose={onClose}
          onSuccess={onSuccess}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

function EditBookingModalBody({ editBookingTarget, onClose, onSuccess, showAlert, themeColors }) {
  const [editBookingForm, setEditBookingForm] = useState(() => ({
    siteLocation: editBookingTarget.siteLocation || '',
    startDateStr: editBookingTarget.startDate ? toYMD(new Date(editBookingTarget.startDate)) : '',
    endDateStr: editBookingTarget.endDate ? toYMD(new Date(editBookingTarget.endDate)) : '',
    depositRupees: formatPaiseForInput(editBookingTarget.pricing?.securityDepositPaise),
    deliveryRupees: formatPaiseForInput(editBookingTarget.pricing?.deliveryChargePaise),
    discountRupees: formatPaiseForInput(editBookingTarget.pricing?.discountPaise),
    taxRupees: formatPaiseForInput(editBookingTarget.pricing?.taxPaise),
    items: (editBookingTarget.items || []).map((it) => ({
      equipmentId: String(it.equipmentId?._id || it.equipmentId),
      equipmentName: it.equipmentName || 'Equipment',
      assetId: it.assetId ? String(it.assetId?._id || it.assetId) : null,
      assetCode: it.assetCode || '',
      isSerialized: Boolean(it.assetId || it.equipmentId?.trackingType === 'serialized'),
      quantity: String(it.quantity || 1),
      rentalUnit: it.rentalUnit || 'day',
      duration: String(it.duration || 1),
      rateRupees:
        it.unitRatePaise != null ? String(Number(((it.unitRatePaise || 0) / 100).toFixed(2))) : '0',
    })),
    customAttributes: { ...(editBookingTarget.customAttributes || {}) },
  }));
  const [submitting, setSubmitting] = useState(false);

  const submitEditBooking = async () => {
    flushAllFastInputs();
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
      showAlert({
        title: 'Invalid Amount',
        message: 'Enter valid non-negative numbers for Delivery, Discount, Tax, and Deposit.',
        type: 'error',
      });
      return;
    }
    const itemsPayload = [];
    for (const it of editBookingForm.items || []) {
      const qtyStr = String(it.quantity ?? '').trim();
      const qtyVal = Number(qtyStr);
      if (!qtyStr || !/^\d+$/.test(qtyStr) || !Number.isFinite(qtyVal) || qtyVal < 1) {
        showAlert({
          title: 'Invalid Quantity',
          message: `Quantity for ${it.equipmentName} must be a whole number of at least 1.`,
          type: 'error',
        });
        return;
      }
      let durVal = 1;
      if (it.rentalUnit !== 'fixed') {
        const durStr = String(it.duration ?? '').trim();
        durVal = Number(durStr);
        if (!durStr || !/^\d+(\.\d+)?$/.test(durStr) || !Number.isFinite(durVal) || durVal <= 0) {
          showAlert({
            title: 'Invalid Duration',
            message: `Duration for ${it.equipmentName} must be greater than 0.`,
            type: 'error',
          });
          return;
        }
      }
      const rateStr = String(it.rateRupees ?? '').trim();
      const rateVal = Number(rateStr);
      if (!rateStr || !/^\d+(\.\d{1,2})?$/.test(rateStr) || !Number.isFinite(rateVal) || rateVal < 0) {
        showAlert({
          title: 'Invalid Rate',
          message: `Rate for ${it.equipmentName} must be a valid non-negative amount.`,
          type: 'error',
        });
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
      onClose();
      onSuccess?.(editedId);
    } catch (err) {
      showAlert({
        title: 'Update Failed',
        message: err.response?.data?.error || 'Could not update booking',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
      <View
        style={[
          styles.modalHeader,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>
          Edit {editBookingTarget?.bookingNumber}
        </Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        {(editBookingForm.items || []).length > 0 && (
          <View style={{ marginBottom: 14 }}>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
              Items, Quantity & Price
            </Text>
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
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 8,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.text, flex: 1 }}>
                      {it.equipmentName}
                      {it.assetCode ? ` (${it.assetCode})` : ''}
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
                            onPress={() =>
                              updateItem({ rentalUnit: u, ...(u === 'fixed' ? { duration: '1' } : {}) })
                            }
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: 14,
                              borderWidth: 1,
                              backgroundColor: active ? themeColors.primary : themeColors.bg,
                              borderColor: active ? themeColors.primary : themeColors.border,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: '700',
                                color: active ? '#fff' : themeColors.text,
                                textTransform: 'capitalize',
                              }}
                            >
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
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: themeColors.textMuted,
                            marginBottom: 4,
                          }}
                        >
                          Qty
                        </Text>
                        <FastTextInput
                          style={[
                            styles.input,
                            {
                              marginBottom: 0,
                              backgroundColor: themeColors.bg,
                              borderColor: themeColors.border,
                              color: themeColors.text,
                            },
                          ]}
                          keyboardType="number-pad"
                          value={it.quantity}
                          onChangeText={(v) => updateItem({ quantity: v })}
                        />
                      </View>
                    )}
                    {it.rentalUnit !== 'fixed' && (
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: themeColors.textMuted,
                            marginBottom: 4,
                          }}
                        >
                          {it.rentalUnit}s
                        </Text>
                        <FastTextInput
                          style={[
                            styles.input,
                            {
                              marginBottom: 0,
                              backgroundColor: themeColors.bg,
                              borderColor: themeColors.border,
                              color: themeColors.text,
                            },
                          ]}
                          keyboardType="decimal-pad"
                          value={it.duration}
                          onChangeText={(v) => updateItem({ duration: v })}
                        />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color: themeColors.textMuted,
                          marginBottom: 4,
                        }}
                      >
                        {it.rentalUnit === 'fixed' ? 'Amount (₹)' : 'Rate (₹)'}
                      </Text>
                      <FastTextInput
                        style={[
                          styles.input,
                          {
                            marginBottom: 0,
                            backgroundColor: themeColors.bg,
                            borderColor: themeColors.border,
                            color: themeColors.text,
                          },
                        ]}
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
        <FastTextInput
          style={[
            styles.input,
            {
              backgroundColor: themeColors.card,
              borderColor: themeColors.border,
              color: themeColors.text,
            },
          ]}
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
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="0"
              keyboardType="decimal-pad"
              value={editBookingForm.deliveryRupees}
              onChangeText={(v) => setEditBookingForm((p) => ({ ...p, deliveryRupees: v }))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Discount (₹)</Text>
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="0"
              keyboardType="decimal-pad"
              value={editBookingForm.discountRupees}
              onChangeText={(v) => setEditBookingForm((p) => ({ ...p, discountRupees: v }))}
            />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>Tax / GST (₹)</Text>
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="0"
              keyboardType="decimal-pad"
              value={editBookingForm.taxRupees}
              onChangeText={(v) => setEditBookingForm((p) => ({ ...p, taxRupees: v }))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
              Security Deposit (₹)
            </Text>
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="0"
              keyboardType="decimal-pad"
              value={editBookingForm.depositRupees}
              onChangeText={(v) => setEditBookingForm((p) => ({ ...p, depositRupees: v }))}
            />
          </View>
        </View>
        {editBookingForm.customAttributes &&
          Object.keys(editBookingForm.customAttributes).length > 0 && (
            <View style={{ marginBottom: 10 }}>
              <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>
                Custom Booking Fields
              </Text>
              {Object.entries(editBookingForm.customAttributes).map(([k, v]) => (
                <View key={k} style={{ marginBottom: 8 }}>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '600',
                      color: themeColors.textMuted,
                      marginBottom: 4,
                    }}
                  >
                    {k.replace(/_/g, ' ')}
                  </Text>
                  <FastTextInput
                    style={[
                      styles.input,
                      {
                        marginBottom: 0,
                        backgroundColor: themeColors.card,
                        borderColor: themeColors.border,
                        color: themeColors.text,
                      },
                    ]}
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
  );
}

export const BookingEditModal = memo(function BookingEditModal({
  editBookingTarget,
  onClose,
  onSuccess,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={!!editBookingTarget}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {editBookingTarget ? (
        <EditBookingModalBody
          editBookingTarget={editBookingTarget}
          onClose={onClose}
          onSuccess={onSuccess}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

function CancelModalBody({ cancelTarget, onClose, onSuccess, showAlert, themeColors, fs }) {
  const depositPaise = cancelTarget?.pricing?.securityDepositPaise || 0;
  const paidPaise = cancelTarget?.pricing?.paidAmountPaise || 0;
  const [cancelForm, setCancelForm] = useState(() => ({
    refundDeposit: depositPaise > 0,
    refundAdvance: false,
    refundMethod: 'cash',
  }));
  const [submitting, setSubmitting] = useState(false);

  const willRefundDep = depositPaise > 0 && cancelForm.refundDeposit;
  const willRefundAdv = paidPaise > 0 && cancelForm.refundAdvance;
  const totalRefundPaise = (willRefundDep ? depositPaise : 0) + (willRefundAdv ? paidPaise : 0);

  const submitCancelBooking = async () => {
    if (!cancelTarget || submitting) return;
    setSubmitting(true);
    try {
      await api.post(`/bookings/${cancelTarget._id}/cancel`, {
        refundDeposit: depositPaise > 0 ? Boolean(cancelForm.refundDeposit) : false,
        refundAdvance: paidPaise > 0 ? Boolean(cancelForm.refundAdvance) : false,
        refundMethod: cancelForm.refundMethod,
      });
      const cancelledId = cancelTarget._id;
      onClose();
      onSuccess?.(cancelledId);
    } catch (err) {
      showAlert({
        title: 'Cancel Failed',
        message: err.response?.data?.error || 'Could not cancel booking',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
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
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 6,
          }}
        >
          <Text style={{ fontSize: fs(17), fontWeight: '800', color: themeColors.text }}>
            Cancel {cancelTarget?.bookingNumber}
          </Text>
          <TouchableOpacity onPress={onClose}>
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
          <Text
            style={{
              fontSize: fs(15),
              fontWeight: '800',
              color: totalRefundPaise > 0 ? themeColors.primary : themeColors.textMuted,
            }}
          >
            {formatINR(totalRefundPaise)}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity
            disabled={submitting}
            onPress={onClose}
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
      </View>
    </View>
  );
}

export const BookingCancelModal = memo(function BookingCancelModal({
  cancelTarget,
  onClose,
  onSuccess,
  showAlert,
  themeColors,
  fs,
}) {
  return (
    <Modal
      visible={!!cancelTarget}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {cancelTarget ? (
        <CancelModalBody
          cancelTarget={cancelTarget}
          onClose={onClose}
          onSuccess={onSuccess}
          showAlert={showAlert}
          themeColors={themeColors}
          fs={fs}
        />
      ) : null}
    </Modal>
  );
});

const styles = StyleSheet.create({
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
  chipText: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  chipTextActive: { color: '#fff' },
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

