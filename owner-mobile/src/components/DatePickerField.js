import { memo, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { renderLabelWithStar } from './ReqStar';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function toYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDMY(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const [y, m, d] = value.trim().split('-');
    return `${d}-${m}-${y}`;
  }
  return value;
}

function parseDateParts(value) {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const [y, m, d] = value.trim().split('-').map(Number);
    return { day: d, month: m, year: y };
  }
  const now = new Date();
  return { day: now.getDate(), month: now.getMonth() + 1, year: now.getFullYear() };
}

function parseTimeParts(timeStr) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((timeStr || '').trim());
  if (m) {
    return {
      hour: Math.min(23, Math.max(0, Number(m[1]))),
      minute: Math.min(59, Math.max(0, Number(m[2]))),
    };
  }
  return { hour: 9, minute: 0 };
}

function formatTime12(hour, minute) {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${ampm}`;
}

export const DatePickerField = memo(function DatePickerField({
  label,
  value,
  onChange,
  error,
  themeColors,
  style,
  minDate,
  showTime = false,
  timeValue = '09:00',
  onTimeChange,
}) {
  const [open, setOpen] = useState(false);
  const initial = parseDateParts(value);
  const initTime = parseTimeParts(timeValue);
  const [day, setDay] = useState(initial.day);
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [hour, setHour] = useState(initTime.hour);
  const [minute, setMinute] = useState(initTime.minute);

  useEffect(() => {
    if (open) {
      const p = parseDateParts(value);
      setDay(p.day);
      setMonth(p.month);
      setYear(p.year);
      const tp = parseTimeParts(timeValue);
      setHour(tp.hour);
      setMinute(tp.minute);
    }
  }, [open, value, timeValue]);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 12 }, (_, i) => currentYear - 2 + i);
  const daysInMonth = new Date(year, month, 0).getDate();
  const safeDay = Math.min(day, daysInMonth);

  const selectedYmd = `${year}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  const isBeforeMin = Boolean(minDate && selectedYmd < minDate);

  const formattedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  const confirm = () => {
    if (isBeforeMin) return;
    onChange(selectedYmd);
    if (showTime && onTimeChange) onTimeChange(formattedTime, selectedYmd);
    setOpen(false);
  };

  const pickOffset = (offsetDays) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + offsetDays);
    const ymd = toYMD(dt);
    const finalYmd = minDate && ymd < minDate ? minDate : ymd;
    onChange(finalYmd);
    if (showTime && onTimeChange) onTimeChange(formattedTime, finalYmd);
    setOpen(false);
  };

  const btnTimeParts = parseTimeParts(timeValue);

  return (
    <View style={style}>
      {!!label && <Text style={[styles.label, { color: themeColors.text }]}>{renderLabelWithStar(label)}</Text>}
      <TouchableOpacity
        onPress={() => setOpen(true)}
        style={[
          styles.btn,
          {
            backgroundColor: themeColors.card,
            borderColor: error ? themeColors.danger : themeColors.border,
          },
        ]}
      >
        <Text style={{ color: value ? themeColors.text : themeColors.textMuted, fontSize: showTime ? 13 : 14, fontWeight: '600', flex: 1 }} numberOfLines={1}>
          {value ? `${formatDMY(value)}${showTime ? ` • ${formatTime12(btnTimeParts.hour, btnTimeParts.minute)}` : ''}` : 'DD-MM-YYYY'}
        </Text>
        <Ionicons name={showTime ? 'time-outline' : 'calendar-outline'} size={18} color={themeColors.textMuted} />
      </TouchableOpacity>
      {!!error && <Text style={[styles.err, { color: themeColors.danger }]}>{error}</Text>}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        {open ? (
          <View style={styles.overlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
            <View style={[styles.card, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <View style={styles.header}>
                <Text style={[styles.title, { color: themeColors.text }]}>Select Date (DD-MM-YYYY)</Text>
                <TouchableOpacity onPress={() => setOpen(false)}>
                  <Ionicons name="close" size={22} color={themeColors.textMuted} />
                </TouchableOpacity>
              </View>

              <View style={styles.quickRow}>
                {[
                  { label: 'Today', offset: 0 },
                  { label: 'Tomorrow', offset: 1 },
                ].map((q) => (
                  <TouchableOpacity
                    key={q.label}
                    onPress={() => pickOffset(q.offset)}
                    style={[styles.quickBtn, { backgroundColor: themeColors.primaryLight }]}
                  >
                    <Text style={{ color: themeColors.primary, fontWeight: '700', fontSize: 12 }}>{q.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.cols}>
                <View style={styles.col}>
                  <Text style={[styles.colTitle, { color: themeColors.textMuted }]}>Day</Text>
                  <ScrollView style={styles.list} nestedScrollEnabled showsVerticalScrollIndicator>
                    {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                      const active = d === safeDay;
                      const candidateYmd = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                      const disabled = Boolean(minDate && candidateYmd < minDate);
                      return (
                        <TouchableOpacity
                          key={d}
                          disabled={disabled}
                          onPress={() => setDay(d)}
                          style={[styles.item, active && { backgroundColor: themeColors.primary }, disabled && { opacity: 0.3 }]}
                        >
                          <Text style={{ color: active ? '#fff' : themeColors.text, fontWeight: '700', fontSize: 13 }}>
                            {String(d).padStart(2, '0')}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.col}>
                  <Text style={[styles.colTitle, { color: themeColors.textMuted }]}>Month</Text>
                  <ScrollView style={styles.list} nestedScrollEnabled showsVerticalScrollIndicator>
                    {MONTHS.map((mName, idx) => {
                      const mNum = idx + 1;
                      const active = mNum === month;
                      return (
                        <TouchableOpacity
                          key={mName}
                          onPress={() => setMonth(mNum)}
                          style={[styles.item, active && { backgroundColor: themeColors.primary }]}
                        >
                          <Text style={{ color: active ? '#fff' : themeColors.text, fontWeight: '700', fontSize: 13 }}>
                            {mName}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.col}>
                  <Text style={[styles.colTitle, { color: themeColors.textMuted }]}>Year</Text>
                  <ScrollView style={styles.list} nestedScrollEnabled showsVerticalScrollIndicator>
                    {years.map((y) => {
                      const active = y === year;
                      return (
                        <TouchableOpacity
                          key={y}
                          onPress={() => setYear(y)}
                          style={[styles.item, active && { backgroundColor: themeColors.primary }]}
                        >
                          <Text style={{ color: active ? '#fff' : themeColors.text, fontWeight: '700', fontSize: 13 }}>
                            {y}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              </View>

              {showTime && (
                <View style={{ marginTop: 10, paddingTop: 12, paddingBottom: 4, borderTopWidth: 1, borderTopColor: themeColors.border }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <Text style={{ color: themeColors.textMuted, fontSize: 12, fontWeight: '700' }}>Time</Text>
                    <Text style={{ color: themeColors.primary, fontSize: 14, fontWeight: '800' }}>
                      {formatTime12(hour, minute)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TouchableOpacity
                        onPress={() => setHour((h) => (h + 23) % 24)}
                        style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border }}
                      >
                        <Text style={{ color: themeColors.text, fontWeight: '800', fontSize: 14 }}>-</Text>
                      </TouchableOpacity>
                      <Text style={{ color: themeColors.text, fontWeight: '700', fontSize: 13, minWidth: 46, textAlign: 'center' }}>
                        {hour % 12 === 0 ? 12 : hour % 12} {hour >= 12 ? 'PM' : 'AM'}
                      </Text>
                      <TouchableOpacity
                        onPress={() => setHour((h) => (h + 1) % 24)}
                        style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border }}
                      >
                        <Text style={{ color: themeColors.text, fontWeight: '800', fontSize: 14 }}>+</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 4 }}>
                      {[0, 15, 30, 45].map((mOpt) => {
                        const activeMin = minute === mOpt;
                        return (
                          <TouchableOpacity
                            key={mOpt}
                            onPress={() => setMinute(mOpt)}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 6,
                              borderRadius: 8,
                              backgroundColor: activeMin ? themeColors.primary : themeColors.bg,
                              borderWidth: 1,
                              borderColor: activeMin ? themeColors.primary : themeColors.border,
                            }}
                          >
                            <Text style={{ color: activeMin ? '#fff' : themeColors.text, fontWeight: '700', fontSize: 12 }}>
                              :{String(mOpt).padStart(2, '0')}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                </View>
              )}

              {isBeforeMin && (
                <Text style={{ color: themeColors.danger, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 8 }}>
                  Select {formatDMY(minDate)} or a future date
                </Text>
              )}
              <TouchableOpacity
                disabled={isBeforeMin}
                style={[styles.confirmBtn, { backgroundColor: themeColors.primary, opacity: isBeforeMin ? 0.5 : 1 }]}
                onPress={confirm}
              >
                <Text style={styles.confirmText}>
                  Confirm ({String(safeDay).padStart(2, '0')}-{String(month).padStart(2, '0')}-{year}
                  {showTime ? ` • ${formatTime12(hour, minute)}` : ''})
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </Modal>
    </View>
  );
});

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '700', marginBottom: 6 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 12,
  },
  err: { fontSize: 12, fontWeight: '600', marginTop: -8, marginBottom: 10 },
  overlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'center', padding: 20 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  title: { fontSize: 16, fontWeight: '800' },
  quickRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  quickBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  cols: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  col: { flex: 1 },
  colTitle: { fontSize: 11, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  list: { maxHeight: 190 },
  item: { paddingVertical: 8, borderRadius: 8, alignItems: 'center', marginBottom: 3 },
  confirmBtn: { marginTop: 14, paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  confirmText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});

