import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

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

export function DatePickerField({ label, value, onChange, error, themeColors, style, minDate }) {
  const [open, setOpen] = useState(false);
  const initial = parseDateParts(value);
  const [day, setDay] = useState(initial.day);
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);

  useEffect(() => {
    if (open) {
      const p = parseDateParts(value);
      setDay(p.day);
      setMonth(p.month);
      setYear(p.year);
    }
  }, [open, value]);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 12 }, (_, i) => currentYear - 2 + i);
  const daysInMonth = new Date(year, month, 0).getDate();
  const safeDay = Math.min(day, daysInMonth);

  const selectedYmd = `${year}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  const isBeforeMin = Boolean(minDate && selectedYmd < minDate);

  const confirm = () => {
    if (isBeforeMin) return;
    onChange(selectedYmd);
    setOpen(false);
  };

  const pickOffset = (offsetDays) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + offsetDays);
    const ymd = toYMD(dt);
    onChange(minDate && ymd < minDate ? minDate : ymd);
    setOpen(false);
  };

  return (
    <View style={style}>
      {!!label && <Text style={[styles.label, { color: themeColors.text }]}>{label}</Text>}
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
        <Text style={{ color: value ? themeColors.text : themeColors.textMuted, fontSize: 14, fontWeight: '600', flex: 1 }}>
          {value ? formatDMY(value) : 'DD-MM-YYYY'}
        </Text>
        <Ionicons name="calendar-outline" size={18} color={themeColors.textMuted} />
      </TouchableOpacity>
      {!!error && <Text style={[styles.err, { color: themeColors.danger }]}>{error}</Text>}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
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
                <ScrollView style={styles.list}>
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
                <ScrollView style={styles.list}>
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
                <ScrollView style={styles.list}>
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
                Confirm ({String(safeDay).padStart(2, '0')}-{String(month).padStart(2, '0')}-{year})
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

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
  confirmBtn: { paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  confirmText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});

