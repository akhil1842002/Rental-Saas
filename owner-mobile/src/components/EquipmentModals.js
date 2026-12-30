import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { api } from '../api/client';
import { colors } from '../theme';
import { formatINR } from '../utils/format';
import { DatePickerField } from './DatePickerField';
import { FastTextInput, flushAllFastInputs } from './FastInput';
import { ReqStar } from './ReqStar';

export const UNIT_ORDER = ['hour', 'day', 'week', 'month', 'acre', 'fixed'];

export const getAllowedUnits = (category) => {
  const raw = (category?.enabledRentalUnits || [])
    .map((u) => (u === 'quantity' ? 'day' : u === 'custom' ? 'fixed' : u))
    .filter((u) => UNIT_ORDER.includes(u));
  const unique = Array.from(new Set(raw.length ? raw : ['day']));
  return unique.sort((a, b) => UNIT_ORDER.indexOf(a) - UNIT_ORDER.indexOf(b));
};

export const formatPaiseForInput = (paise) =>
  paise > 0 ? String(Number((paise / 100).toFixed(2))) : '';

export const UNIT_RATE_META = {
  hour: {
    attrKey: 'hourlyRate',
    rateKey: 'hourlyPaise',
    label: 'Hourly Rental Rate (₹)',
    placeholder: 'e.g. 250',
  },
  day: {
    attrKey: 'dailyRate',
    rateKey: 'dailyPaise',
    label: 'Daily Rental Rate (₹)',
    placeholder: 'e.g. 1200',
  },
  week: {
    attrKey: 'weeklyRate',
    rateKey: 'weeklyPaise',
    label: 'Weekly Rental Rate (₹)',
    placeholder: 'e.g. 6000',
  },
  month: {
    attrKey: 'monthlyRate',
    rateKey: 'monthlyPaise',
    label: 'Monthly Rental Rate (₹)',
    placeholder: 'e.g. 20000',
  },
  acre: {
    attrKey: 'perAcreRate',
    rateKey: 'acrePaise',
    label: 'Per Acre Rate (₹)',
    placeholder: 'e.g. 800',
  },
  quantity: {
    attrKey: 'quantityRate',
    rateKey: 'quantityPaise',
    label: 'Per Unit / Day Rate (₹)',
    placeholder: 'e.g. 50',
  },
  fixed: {
    attrKey: 'customRate',
    rateKey: 'customPaise',
    label: 'Load / Fixed Rate (₹)',
    placeholder: 'e.g. 1500',
  },
  custom: {
    attrKey: 'customRate',
    rateKey: 'customPaise',
    label: 'Custom Unit Rate (₹)',
    placeholder: 'e.g. 500',
  },
};

export const ALL_RATE_ATTR_KEYS = [
  'dailyRate',
  'hourlyRate',
  'weeklyRate',
  'monthlyRate',
  'perAcreRate',
  'quantityRate',
  'customRate',
  'custom_rate',
  'custom_rental_rate',
];

export const getEffectiveAttributes = (category, subSlug = '') => {
  if (!category) return [];
  if (subSlug) {
    const sub = (category.subcategories || []).find(
      (s) => s.slug === subSlug && s.isActive !== false
    );
    const subAttrs = (sub?.attributes || [])
      .filter((a) => a.isActive !== false)
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    if (subAttrs.length > 0) return subAttrs;
  }
  return (category.attributes || [])
    .filter((a) => a.isActive !== false)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
};

export const isAttrHiddenForTracking = (key, trackingVal) => {
  const raw = String(trackingVal || '').toLowerCase();
  const isBulk = raw.includes('bulk') || raw === 'quantity';
  const isIndividual = raw.includes('individual') || raw === 'serialized';
  if (isIndividual && key === 'totalQuantity') return true;
  if (isBulk && ['machineCode', 'registrationNumber', 'serialNumber', 'assetCode'].includes(key)) {
    return true;
  }
  return false;
};

export const validateDynamicAttrs = (category, subSlug, values, nextErrors) => {
  for (const attr of getEffectiveAttributes(category, subSlug)) {
    if (!attr.required) continue;
    if (ALL_RATE_ATTR_KEYS.includes(attr.key)) continue;
    if (isAttrHiddenForTracking(attr.key, values.trackingType)) continue;
    const val = values[attr.key];
    const missing = Array.isArray(val)
      ? val.length === 0
      : val === undefined || val === null || String(val).trim() === '';
    if (missing) {
      nextErrors[`attr_${attr.key}`] =
        attr.errorMessage ||
        `Please ${attr.type === 'dropdown' || attr.type === 'multi_select' ? 'select' : 'enter'} ${attr.label}`;
    }
  }
};

export const getEffectiveUnit = (category, selectedUnit) => {
  const units = getAllowedUnits(category);
  const normalized =
    selectedUnit === 'quantity' ? 'day' : selectedUnit === 'custom' ? 'fixed' : selectedUnit;
  return units.includes(normalized) ? normalized : units[0];
};

export const buildRatesPayload = (values) => {
  const rates = {};
  for (const meta of Object.values(UNIT_RATE_META)) {
    const n = Number(values?.[meta.attrKey]);
    if (Number.isFinite(n) && n > 0) {
      rates[meta.rateKey] = Math.round(n * 100);
    }
  }
  if (!rates.quantityPaise && rates.dailyPaise) {
    rates.quantityPaise = rates.dailyPaise;
  }
  return rates;
};

const getInitialCategoryUnit = (category) => {
  const allowed = getAllowedUnits(category);
  const rawFirst = category?.enabledRentalUnits?.[0];
  const normFirst = rawFirst === 'quantity' ? 'day' : rawFirst === 'custom' ? 'fixed' : rawFirst;
  return allowed.includes(normFirst) ? normFirst : allowed[0] || 'day';
};

const UnitAndRateSelector = memo(function UnitAndRateSelector({
  category,
  currentUnit,
  onSelectUnit,
  values,
  setValues,
  errorMsg,
  onClearError,
  themeColors,
}) {
  const units = useMemo(() => getAllowedUnits(category), [category]);
  const activeUnit = getEffectiveUnit(category, currentUnit);
  const meta = UNIT_RATE_META[activeUnit] || UNIT_RATE_META.day;
  const rateVal = values?.[meta.attrKey];
  const enteredCount = units.filter((u) => {
    const m = UNIT_RATE_META[u];
    return m && Number(values?.[m.attrKey]) > 0;
  }).length;

  const tr = String(values?.trackingType || '').toLowerCase();
  const isBulk = tr.includes('bulk') || tr === 'quantity';
  const isFixed = activeUnit === 'fixed';
  const rateLabel = isFixed
    ? 'Load / Fixed Rate (₹)'
    : isBulk
      ? `Per 1 Piece ${meta.label}`
      : `${meta.label}`;
  const rateHint = isFixed
    ? 'Total lump sum amount per booking / load'
    : isBulk
      ? `Price for 1 single piece only — booking multiplies by Qty × ${activeUnit}(s)`
      : `Price for 1 individual machine / vehicle per ${activeUnit}`;

  return (
    <View style={{ marginBottom: 14 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
        }}
      >
        <Text style={[styles.sectionLabel, { color: themeColors.text, marginBottom: 0 }]}>
          Default Rental Unit & Rate
        </Text>
        {enteredCount > 0 && (
          <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.success }}>
            {enteredCount} rate{enteredCount > 1 ? 's' : ''} set
          </Text>
        )}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {units.map((u) => {
          const active = activeUnit === u;
          const m = UNIT_RATE_META[u];
          const hasRate = m && Number(values?.[m.attrKey]) > 0;
          return (
            <TouchableOpacity
              key={u}
              onPress={() => {
                onSelectUnit(u);
                onClearError?.();
              }}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 20,
                borderWidth: 1.5,
                backgroundColor: active ? themeColors.primary : themeColors.card,
                borderColor: active
                  ? themeColors.primary
                  : hasRate
                    ? themeColors.success
                    : themeColors.border,
              }}
            >
              <Text
                style={{
                  color: active ? '#fff' : themeColors.text,
                  fontWeight: '700',
                  fontSize: 13,
                  textTransform: 'capitalize',
                }}
              >
                {u === 'fixed' ? 'Load / Fixed' : u}
                {hasRate && !active ? ' ✓' : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={{ marginTop: 12 }}>
        <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
          {rateLabel}
          <ReqStar />
        </Text>
        <FastTextInput
          style={[
            styles.input,
            {
              backgroundColor: themeColors.card,
              borderColor: errorMsg ? themeColors.danger : themeColors.border,
              color: themeColors.text,
              marginBottom: 4,
            },
          ]}
          placeholderTextColor={themeColors.textMuted}
          placeholder={meta.placeholder}
          keyboardType="decimal-pad"
          value={rateVal !== undefined && rateVal !== null ? String(rateVal) : ''}
          onChangeText={(v) => {
            if (errorMsg) onClearError?.();
            setValues((p) => ({ ...p, [meta.attrKey]: v }));
          }}
        />
        <Text style={{ fontSize: 11, color: themeColors.textMuted, fontWeight: '600', marginBottom: 6 }}>
          {rateHint}
        </Text>
        {!!errorMsg && (
          <Text style={[styles.errorText, { color: themeColors.danger }]}>{errorMsg}</Text>
        )}
      </View>
    </View>
  );
});

const DynamicCategoryFields = memo(function DynamicCategoryFields({
  category,
  subSlug,
  values,
  setValues,
  fieldErrors,
  setFieldErrors,
  themeColors,
}) {
  const activeAttrs = useMemo(
    () => getEffectiveAttributes(category, subSlug),
    [category, subSlug]
  );
  if (!activeAttrs.length) return null;
  const subObj = (category?.subcategories || []).find(
    (s) => s.slug === subSlug && s.isActive !== false
  );

  return (
    <View style={[styles.dynamicBox, { backgroundColor: themeColors.primaryLight }]}>
      <Text style={[styles.dynamicTitle, { color: themeColors.primary }]}>
        {subObj?.name || category.name} Fields
      </Text>
      {activeAttrs.map((attr) => {
        if (ALL_RATE_ATTR_KEYS.includes(attr.key)) return null;
        if (isAttrHiddenForTracking(attr.key, values.trackingType)) return null;
        const val = values[attr.key];
        const errKey = `attr_${attr.key}`;
        const errMsg = fieldErrors[errKey];

        if (attr.type === 'boolean') {
          return (
            <View key={attr.key} style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: themeColors.text }]}>
                {attr.label}
                {attr.required && <ReqStar />}
              </Text>
              <Switch
                value={!!val}
                onValueChange={(v) => {
                  setFieldErrors((prev) => ({ ...prev, [errKey]: '' }));
                  setValues((prev) => ({ ...prev, [attr.key]: v }));
                }}
              />
            </View>
          );
        }

        if (attr.type === 'dropdown' && attr.options?.length) {
          return (
            <View key={attr.key} style={{ marginBottom: 14 }}>
              <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
                {attr.label}
                {attr.required && <ReqStar />}
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {attr.options.map((opt) => (
                  <TouchableOpacity
                    key={opt}
                    onPress={() => {
                      setFieldErrors((prev) => ({ ...prev, [errKey]: '' }));
                      setValues((prev) => ({ ...prev, [attr.key]: opt }));
                    }}
                    style={[
                      styles.pill,
                      { backgroundColor: themeColors.card, borderColor: themeColors.border },
                      val === opt && {
                        backgroundColor: themeColors.primary,
                        borderColor: themeColors.primary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        { color: themeColors.text },
                        val === opt && styles.pillTextActive,
                      ]}
                    >
                      {opt}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {errMsg && <Text style={styles.errorText}>{errMsg}</Text>}
            </View>
          );
        }

        if (attr.type === 'multi_select' && attr.options?.length) {
          const selectedArr = Array.isArray(val) ? val : [];
          return (
            <View key={attr.key} style={{ marginBottom: 14 }}>
              <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
                {attr.label}
                {attr.required && <ReqStar />}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {attr.options.map((opt) => {
                  const active = selectedArr.includes(opt);
                  return (
                    <TouchableOpacity
                      key={opt}
                      onPress={() => {
                        setFieldErrors((prev) => ({ ...prev, [errKey]: '' }));
                        setValues((prev) => {
                          const cur = Array.isArray(prev[attr.key]) ? prev[attr.key] : [];
                          const next = cur.includes(opt)
                            ? cur.filter((x) => x !== opt)
                            : [...cur, opt];
                          return { ...prev, [attr.key]: next };
                        });
                      }}
                      style={[
                        styles.pill,
                        {
                          marginRight: 0,
                          backgroundColor: themeColors.card,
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
                          styles.pillText,
                          { color: themeColors.text },
                          active && styles.pillTextActive,
                        ]}
                      >
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {errMsg && <Text style={styles.errorText}>{errMsg}</Text>}
            </View>
          );
        }

        if (attr.type === 'date') {
          return (
            <DatePickerField
              key={attr.key}
              label={`${attr.label}${attr.required ? ' *' : ''}`}
              value={val ? String(val) : ''}
              onChange={(v) => {
                setFieldErrors((prev) => ({ ...prev, [errKey]: '' }));
                setValues((prev) => ({ ...prev, [attr.key]: v }));
              }}
              error={errMsg}
              themeColors={themeColors}
            />
          );
        }

        return (
          <View key={attr.key}>
            <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
              {attr.unit && attr.unit.includes('₹')
                ? attr.label.replace(/\s*\(₹\)/g, '')
                : attr.label}
              {attr.unit ? ` (${attr.unit})` : ''}
              {attr.required && <ReqStar />}
            </Text>
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
                errMsg && styles.inputError,
              ]}
              placeholderTextColor={themeColors.textMuted}
              placeholder={attr.type === 'date' ? 'YYYY-MM-DD' : `Enter ${attr.label}`}
              keyboardType={
                attr.type === 'number' || attr.type === 'decimal' ? 'decimal-pad' : 'default'
              }
              value={val !== undefined ? String(val) : ''}
              onChangeText={(v) => {
                if (errMsg) setFieldErrors((prev) => ({ ...prev, [errKey]: '' }));
                setValues((prev) => ({ ...prev, [attr.key]: v }));
              }}
            />
            {errMsg && <Text style={styles.errorText}>{errMsg}</Text>}
          </View>
        );
      })}
    </View>
  );
});

const CustomFieldsEditor = memo(function CustomFieldsEditor({
  list,
  setList,
  pendingRef,
  showAlert,
  themeColors,
}) {
  const [newLabel, setNewLabel] = useState('');
  const [newValue, setNewValue] = useState('');

  if (pendingRef) {
    pendingRef.current = {
      label: newLabel,
      value: newValue,
      clear: () => {
        setNewLabel('');
        setNewValue('');
      },
    };
  }

  const addCustom = () => {
    flushAllFastInputs();
    if (!newLabel.trim() || !newValue.trim()) {
      showAlert({ title: 'Required', message: 'Enter both field name and value', type: 'error' });
      return;
    }
    const label = newLabel.trim();
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    setList((prev) => [...prev, { key, label, value: newValue.trim() }]);
    setNewLabel('');
    setNewValue('');
  };

  return (
    <View
      style={{
        borderRadius: 16,
        padding: 14,
        marginBottom: 14,
        backgroundColor: themeColors.card,
        borderWidth: 1,
        borderColor: themeColors.border,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 4,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="options-outline" size={16} color={themeColors.primary} />
          <Text style={{ fontSize: 14, fontWeight: '800', color: themeColors.text }}>
            Custom Fields
          </Text>
        </View>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 12,
            backgroundColor: list.length > 0 ? themeColors.primaryLight : themeColors.bg,
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '700',
              color: list.length > 0 ? themeColors.primary : themeColors.textMuted,
            }}
          >
            {list.length > 0 ? `${list.length} added` : 'Optional'}
          </Text>
        </View>
      </View>
      <Text style={{ fontSize: 12, color: themeColors.textMuted, marginBottom: 10 }}>
        Add your own specs like Brand, Model, Fuel, or Accessories
      </Text>

      {list.length > 0 && (
        <View style={{ gap: 8, marginBottom: 12 }}>
          {list.map((cf, idx) => (
            <View
              key={`${cf.key}_${idx}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 8,
                paddingHorizontal: 12,
                borderRadius: 12,
                backgroundColor: themeColors.bg,
                borderWidth: 1,
                borderColor: themeColors.border,
                borderLeftWidth: 3,
                borderLeftColor: themeColors.primary,
              }}
            >
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '800',
                    color: themeColors.primary,
                    textTransform: 'uppercase',
                    letterSpacing: 0.4,
                  }}
                >
                  {cf.label}
                </Text>
                <FastTextInput
                  style={{ fontSize: 14, fontWeight: '700', color: themeColors.text, paddingVertical: 2 }}
                  value={String(cf.value ?? '')}
                  placeholder="Enter value..."
                  placeholderTextColor={themeColors.textMuted}
                  onChangeText={(val) =>
                    setList((prev) => prev.map((item, i) => (i === idx ? { ...item, value: val } : item)))
                  }
                />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TouchableOpacity
                  onPress={() => {
                    setNewLabel(cf.label || '');
                    setNewValue(String(cf.value ?? ''));
                    setList((prev) => prev.filter((_, i) => i !== idx));
                  }}
                  style={{ padding: 6, borderRadius: 8, backgroundColor: themeColors.primaryLight }}
                >
                  <Ionicons name="create-outline" size={16} color={themeColors.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setList((prev) => prev.filter((_, i) => i !== idx))}
                  style={{ padding: 6, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.12)' }}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {['Brand', 'Model', 'Fuel', 'Condition', 'Accessories'].map((preset) => (
            <TouchableOpacity
              key={preset}
              onPress={() => setNewLabel(preset)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 14,
                backgroundColor: newLabel === preset ? themeColors.primary : themeColors.bg,
                borderWidth: 1,
                borderColor: newLabel === preset ? themeColors.primary : themeColors.border,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: newLabel === preset ? '#fff' : themeColors.textMuted,
                }}
              >
                + {preset}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <View style={{ gap: 8 }}>
        <View>
          <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted, marginBottom: 4 }}>
            Field Name
          </Text>
          <FastTextInput
            style={[
              styles.input,
              {
                marginBottom: 0,
                paddingVertical: 10,
                fontSize: 14,
                borderRadius: 10,
                backgroundColor: themeColors.bg,
                borderColor: themeColors.border,
                color: themeColors.text,
              },
            ]}
            placeholderTextColor={themeColors.textMuted}
            placeholder="e.g. Brand"
            value={newLabel}
            onChangeText={setNewLabel}
          />
        </View>
        <View>
          <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted, marginBottom: 4 }}>
            Value
          </Text>
          <FastTextInput
            style={[
              styles.input,
              {
                marginBottom: 0,
                paddingVertical: 10,
                fontSize: 14,
                borderRadius: 10,
                backgroundColor: themeColors.bg,
                borderColor: themeColors.border,
                color: themeColors.text,
              },
            ]}
            placeholderTextColor={themeColors.textMuted}
            placeholder="e.g. Sony"
            value={newValue}
            onChangeText={setNewValue}
          />
        </View>
      </View>
      <TouchableOpacity
        onPress={addCustom}
        style={{
          marginTop: 10,
          paddingVertical: 11,
          borderRadius: 12,
          backgroundColor: themeColors.primaryLight,
          borderWidth: 1,
          borderColor: themeColors.primary,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
        }}
      >
        <Ionicons name="add-circle-outline" size={17} color={themeColors.primary} />
        <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13 }}>
          Add Custom Field
        </Text>
      </TouchableOpacity>
    </View>
  );
});

export const BranchPickerModal = memo(function BranchPickerModal({
  visible,
  branches,
  selectedId,
  includeAllOption = false,
  onSelect,
  onClose,
  themeColors,
}) {
  const [branchSearch, setBranchSearch] = useState('');

  useEffect(() => {
    if (visible) setBranchSearch('');
  }, [visible]);

  const filtered = useMemo(
    () =>
      (branches || []).filter((b) =>
        (b.name || '').toLowerCase().includes(branchSearch.toLowerCase())
      ),
    [branches, branchSearch]
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible ? (
        <TouchableOpacity activeOpacity={1} onPress={onClose} style={styles.pickerOverlay}>
          <View
            onStartShouldSetResponder={() => true}
            style={[
              styles.pickerCard,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <View style={[styles.rowBetween, { marginBottom: 10 }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text, fontSize: 16 }]}>
                Select Branch / Yard
              </Text>
              <TouchableOpacity onPress={onClose}>
                <Ionicons name="close" size={22} color={themeColors.textMuted} />
              </TouchableOpacity>
            </View>
            <FastTextInput
              style={[
                styles.pickerSearch,
                {
                  backgroundColor: themeColors.bg,
                  borderColor: themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholder="Search branch..."
              placeholderTextColor={themeColors.textMuted}
              value={branchSearch}
              onChangeText={setBranchSearch}
            />
            <ScrollView style={{ maxHeight: 300 }} keyboardShouldPersistTaps="handled">
              {includeAllOption && (
                <TouchableOpacity
                  onPress={() => {
                    onSelect('all');
                    onClose();
                  }}
                  style={[
                    styles.pickerItem,
                    selectedId === 'all' && { backgroundColor: themeColors.primaryLight },
                  ]}
                >
                  <Text
                    style={{
                      color: selectedId === 'all' ? themeColors.primary : themeColors.text,
                      fontWeight: selectedId === 'all' ? '800' : '600',
                      fontSize: 14,
                      flex: 1,
                    }}
                  >
                    All Branches
                  </Text>
                  {selectedId === 'all' && (
                    <Ionicons name="checkmark" size={18} color={themeColors.primary} />
                  )}
                </TouchableOpacity>
              )}
              {filtered.map((br) => {
                const active = br._id === selectedId;
                return (
                  <TouchableOpacity
                    key={br._id}
                    onPress={() => {
                      onSelect(br._id);
                      onClose();
                    }}
                    style={[styles.pickerItem, active && { backgroundColor: themeColors.primaryLight }]}
                  >
                    <Text
                      style={{
                        color: active ? themeColors.primary : themeColors.text,
                        fontWeight: active ? '800' : '600',
                        fontSize: 14,
                        flex: 1,
                      }}
                    >
                      {br.name}
                      {br.town ? ` (${br.town})` : ''}
                    </Text>
                    {active && <Ionicons name="checkmark" size={18} color={themeColors.primary} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      ) : null}
    </Modal>
  );
});

function AddEquipmentModalBody({
  categories,
  branches,
  sessionAdded,
  setSessionAdded,
  onClose,
  onEditSessionItem,
  onReload,
  onMutated,
  themeColors,
  t,
  showAlert,
  showConfirm,
  catCloseRef,
}) {
  const [categorySlug, setCategorySlug] = useState(() => categories[0]?.slug || '');
  const [subcategorySlug, setSubcategorySlug] = useState('');
  const [branchId, setBranchId] = useState(() => branches[0]?._id || '');
  const [defaultUnit, setDefaultUnit] = useState(() => getInitialCategoryUnit(categories[0]));
  const [attrValues, setAttrValues] = useState({});
  const [customFields, setCustomFields] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [catSearch, setCatSearch] = useState('');
  const [branchPickerOpen, setBranchPickerOpen] = useState(false);
  const pendingCustomRef = useRef({ label: '', value: '', clear: () => {} });

  catCloseRef.current = catPickerOpen ? () => setCatPickerOpen(false) : null;

  useEffect(() => {
    if (!categorySlug && categories[0]) {
      setCategorySlug(categories[0].slug);
      setDefaultUnit(getInitialCategoryUnit(categories[0]));
    }
  }, [categories, categorySlug]);

  useEffect(() => {
    if (!branchId && branches[0]) {
      setBranchId(branches[0]._id);
    }
  }, [branches, branchId]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.slug === categorySlug),
    [categories, categorySlug]
  );

  const handleSelectCategory = useCallback(
    (slug) => {
      const nextCat = categories.find((c) => c.slug === slug);
      setCategorySlug(slug);
      setSubcategorySlug('');
      setDefaultUnit(getInitialCategoryUnit(nextCat));
      setAttrValues({});
      setErrors({});
    },
    [categories]
  );

  const clearUnitRateError = useCallback(
    () => setErrors((p) => (p.unitRate ? { ...p, unitRate: '' } : p)),
    []
  );

  const validate = () => {
    const nextErrors = {};
    if (!categorySlug) nextErrors.categorySlug = 'Please select a category';

    const effUnit = getEffectiveUnit(selectedCategory, defaultUnit);
    const rateMeta = UNIT_RATE_META[effUnit] || UNIT_RATE_META.day;
    const rawRate = String(attrValues[rateMeta.attrKey] ?? '').trim();
    const rateVal = Number(rawRate);
    if (!rawRate || !/^\d+(\.\d{1,2})?$/.test(rawRate) || !Number.isFinite(rateVal) || rateVal <= 0) {
      nextErrors.unitRate = `Please enter a valid ${rateMeta.label} greater than 0`;
    }

    validateDynamicAttrs(selectedCategory, subcategorySlug, attrValues, nextErrors);
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleAdd = async (keepOpen = false) => {
    flushAllFastInputs();
    if (!validate() || saving) return;
    setSaving(true);
    try {
      const pending = pendingCustomRef.current;
      const finalCustomFields =
        pending.label?.trim() && pending.value?.trim()
          ? [
              ...customFields,
              {
                key: pending.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                label: pending.label.trim(),
                value: pending.value.trim(),
              },
            ]
          : customFields;
      const effUnit = getEffectiveUnit(selectedCategory, defaultUnit);
      const ratesPayload = buildRatesPayload(attrValues);
      const res = await api.post('/equipment', {
        branchId: branchId || null,
        categorySlug,
        subcategorySlug,
        defaultUnit: effUnit,
        ...(Object.keys(ratesPayload).length > 0 ? { rates: ratesPayload } : {}),
        attributes: attrValues,
        customFields: finalCustomFields,
      });
      onReload?.();
      onMutated?.();
      if (keepOpen) {
        setSubcategorySlug('');
        setAttrValues({});
        setCustomFields([]);
        pending.clear?.();
        setErrors({});
        if (res.data?.equipment) {
          setSessionAdded((prev) => [res.data.equipment, ...prev]);
        }
        showAlert({
          title: 'Saved',
          message: 'Item added! Ready to add another in this category.',
          type: 'success',
        });
      } else {
        setSessionAdded([]);
        onClose();
      }
    } catch (err) {
      showAlert({
        title: 'Validation Error',
        message: err.response?.data?.error || 'Failed to add equipment',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const filteredCats = useMemo(
    () =>
      categories.filter((c) => c.name.toLowerCase().includes(catSearch.toLowerCase())),
    [categories, catSearch]
  );

  return (
    <View style={[styles.modalContainer, { backgroundColor: themeColors.bg }]}>
      <View
        style={[
          styles.modalHeader,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>Add New Equipment</Text>
        <TouchableOpacity
          onPress={() => {
            setSessionAdded([]);
            onClose();
          }}
        >
          <Ionicons name="close" size={28} color={themeColors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
          1. Select Category<ReqStar />
        </Text>
        <TouchableOpacity
          onPress={() => {
            setCatSearch('');
            setCatPickerOpen(true);
          }}
          style={[
            styles.dropdownBtn,
            { backgroundColor: themeColors.card, borderColor: themeColors.border },
          ]}
        >
          <Text
            style={{
              color: selectedCategory ? themeColors.text : themeColors.textMuted,
              fontSize: 15,
              fontWeight: '600',
              flex: 1,
            }}
            numberOfLines={1}
          >
            {selectedCategory ? selectedCategory.name : 'Choose category...'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
        </TouchableOpacity>

        {branches.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: themeColors.text }]}>Branch / Yard</Text>
            <TouchableOpacity
              onPress={() => setBranchPickerOpen(true)}
              style={[
                styles.dropdownBtn,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
              ]}
            >
              <Text
                style={{
                  color: branchId ? themeColors.text : themeColors.textMuted,
                  fontSize: 15,
                  fontWeight: '600',
                  flex: 1,
                }}
                numberOfLines={1}
              >
                {branches.find((b) => b._id === branchId)?.name || 'Choose branch...'}
              </Text>
              <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
            </TouchableOpacity>
          </>
        )}

        <UnitAndRateSelector
          category={selectedCategory}
          currentUnit={defaultUnit}
          onSelectUnit={setDefaultUnit}
          values={attrValues}
          setValues={setAttrValues}
          errorMsg={errors.unitRate}
          onClearError={clearUnitRateError}
          themeColors={themeColors}
        />

        <DynamicCategoryFields
          category={selectedCategory}
          subSlug={subcategorySlug}
          values={attrValues}
          setValues={setAttrValues}
          fieldErrors={errors}
          setFieldErrors={setErrors}
          themeColors={themeColors}
        />

        <CustomFieldsEditor
          list={customFields}
          setList={setCustomFields}
          pendingRef={pendingCustomRef}
          showAlert={showAlert}
          themeColors={themeColors}
        />

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity
            disabled={saving}
            style={[
              styles.saveBtn,
              {
                flex: 1,
                backgroundColor: themeColors.card,
                borderWidth: 1.5,
                borderColor: themeColors.primary,
                opacity: saving ? 0.6 : 1,
              },
            ]}
            onPress={() => handleAdd(true)}
          >
            {saving ? (
              <ActivityIndicator size="small" color={themeColors.primary} />
            ) : (
              <Text style={[styles.saveText, { color: themeColors.primary, fontSize: 14 }]}>
                {t.saveAndAddAnother}
              </Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            disabled={saving}
            style={[
              styles.saveBtn,
              { flex: 1, backgroundColor: themeColors.primary, opacity: saving ? 0.6 : 1 },
            ]}
            onPress={() => handleAdd(false)}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={[styles.saveText, { fontSize: 14 }]}>{t.saveEquipment}</Text>
            )}
          </TouchableOpacity>
        </View>

        {sessionAdded.length > 0 && (
          <View
            style={[
              styles.dynamicBox,
              {
                backgroundColor: themeColors.card,
                borderWidth: 1,
                borderColor: themeColors.border,
                marginTop: 14,
              },
            ]}
          >
            <Text style={[styles.dynamicTitle, { color: themeColors.text }]}>
              Added in This Session ({sessionAdded.length})
            </Text>
            {sessionAdded.map((item, idx) => (
              <View
                key={item._id || idx}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: 8,
                  borderTopWidth: idx === 0 ? 0 : 1,
                  borderTopColor: themeColors.border,
                }}
              >
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text
                    style={{ fontSize: 14, fontWeight: '700', color: themeColors.text }}
                    numberOfLines={1}
                  >
                    {item.name}
                  </Text>
                  <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                    {formatINR(item.rates?.dailyPaise)}/day • {item.trackingType}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => onEditSessionItem(item)}
                  style={{ marginRight: 10 }}
                >
                  <Ionicons name="create-outline" size={18} color={themeColors.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    showConfirm({
                      title: 'Delete Equipment?',
                      message: `Delete "${item.name}"?`,
                      confirmText: 'Delete',
                      danger: true,
                      onConfirm: async () => {
                        try {
                          await api.delete(`/equipment/${item._id}`);
                          setSessionAdded((prev) => prev.filter((x) => x._id !== item._id));
                          onReload?.();
                          onMutated?.();
                        } catch (err) {
                          showAlert({
                            title: 'Cannot Delete',
                            message: err.response?.data?.error || 'Could not delete equipment',
                            type: 'error',
                          });
                        }
                      },
                    });
                  }}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {catPickerOpen && (
        <View style={[StyleSheet.absoluteFillObject, { zIndex: 999, elevation: 20 }]}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setCatPickerOpen(false)}
            style={styles.pickerOverlay}
          >
            <View
              onStartShouldSetResponder={() => true}
              style={[
                styles.pickerCard,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
              ]}
            >
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <Text style={[styles.modalTitle, { color: themeColors.text, fontSize: 16 }]}>
                  Select Category
                </Text>
                <TouchableOpacity onPress={() => setCatPickerOpen(false)}>
                  <Ionicons name="close" size={22} color={themeColors.textMuted} />
                </TouchableOpacity>
              </View>
              <FastTextInput
                style={[
                  styles.pickerSearch,
                  {
                    backgroundColor: themeColors.bg,
                    borderColor: themeColors.border,
                    color: themeColors.text,
                  },
                ]}
                placeholder="Search category..."
                placeholderTextColor={themeColors.textMuted}
                value={catSearch}
                onChangeText={setCatSearch}
              />
              <ScrollView style={{ maxHeight: 300 }} keyboardShouldPersistTaps="handled">
                {filteredCats.map((cat) => {
                  const active = cat.slug === categorySlug;
                  return (
                    <TouchableOpacity
                      key={cat.slug}
                      onPress={() => {
                        handleSelectCategory(cat.slug);
                        setCatPickerOpen(false);
                      }}
                      style={[styles.pickerItem, active && { backgroundColor: themeColors.primaryLight }]}
                    >
                      <Text
                        style={{
                          color: active ? themeColors.primary : themeColors.text,
                          fontWeight: active ? '800' : '600',
                          fontSize: 14,
                          flex: 1,
                        }}
                      >
                        {cat.name}
                      </Text>
                      {active && <Ionicons name="checkmark" size={18} color={themeColors.primary} />}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </View>
      )}

      <BranchPickerModal
        visible={branchPickerOpen}
        branches={branches}
        selectedId={branchId}
        onSelect={setBranchId}
        onClose={() => setBranchPickerOpen(false)}
        themeColors={themeColors}
      />
    </View>
  );
}

export const EquipmentAddModal = memo(function EquipmentAddModal({
  visible,
  categories,
  branches,
  sessionAdded,
  setSessionAdded,
  onClose,
  onEditSessionItem,
  onReload,
  onMutated,
  themeColors,
  t,
  showAlert,
  showConfirm,
}) {
  const catCloseRef = useRef(null);
  const handleReqClose = useCallback(() => {
    if (catCloseRef.current) {
      catCloseRef.current();
      return;
    }
    setSessionAdded([]);
    onClose();
  }, [onClose, setSessionAdded]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleReqClose}
    >
      {visible ? (
        <AddEquipmentModalBody
          categories={categories}
          branches={branches}
          sessionAdded={sessionAdded}
          setSessionAdded={setSessionAdded}
          onClose={onClose}
          onEditSessionItem={onEditSessionItem}
          onReload={onReload}
          onMutated={onMutated}
          themeColors={themeColors}
          t={t}
          showAlert={showAlert}
          showConfirm={showConfirm}
          catCloseRef={catCloseRef}
        />
      ) : null}
    </Modal>
  );
});

function buildInitialEditState(eq, categories) {
  const eqCat = categories.find((c) => c.slug === eq.categorySlug);
  const normalizedEqUnit =
    eq.defaultUnit === 'quantity'
      ? 'day'
      : eq.defaultUnit === 'custom'
        ? 'fixed'
        : eq.defaultUnit || 'day';
  const prefilled = eq.attributes ? { ...eq.attributes } : {};
  if (!prefilled.equipmentName && eq.name) prefilled.equipmentName = eq.name;
  if (!prefilled.trackingType && eq.trackingType) {
    prefilled.trackingType = eq.trackingType === 'quantity' ? 'Bulk Quantity' : 'Individual Unit';
  }
  if (!prefilled.totalQuantity && eq.totalQuantity !== undefined) {
    prefilled.totalQuantity = String(eq.totalQuantity);
  }
  if (!prefilled.dailyRate && eq.rates?.dailyPaise > 0) {
    prefilled.dailyRate = formatPaiseForInput(eq.rates.dailyPaise);
  }
  if (!prefilled.hourlyRate && eq.rates?.hourlyPaise > 0) {
    prefilled.hourlyRate = formatPaiseForInput(eq.rates.hourlyPaise);
  }
  if (!prefilled.customRate && eq.rates?.customPaise > 0) {
    prefilled.customRate = formatPaiseForInput(eq.rates.customPaise);
  }
  if (!prefilled.custom_rate && eq.rates?.customPaise > 0) {
    prefilled.custom_rate = formatPaiseForInput(eq.rates.customPaise);
  }
  if (!prefilled.quantityRate && eq.rates?.quantityPaise > 0) {
    prefilled.quantityRate = formatPaiseForInput(eq.rates.quantityPaise);
  }
  if (!prefilled.weeklyRate && eq.rates?.weeklyPaise > 0) {
    prefilled.weeklyRate = formatPaiseForInput(eq.rates.weeklyPaise);
  }
  if (!prefilled.monthlyRate && eq.rates?.monthlyPaise > 0) {
    prefilled.monthlyRate = formatPaiseForInput(eq.rates.monthlyPaise);
  }
  if (!prefilled.perAcreRate && eq.rates?.acrePaise > 0) {
    prefilled.perAcreRate = formatPaiseForInput(eq.rates.acrePaise);
  }
  if (!prefilled.brand && eq.brand) prefilled.brand = eq.brand;
  if (!prefilled.model && eq.model) prefilled.model = eq.model;
  if (!prefilled.description && eq.description) prefilled.description = eq.description;
  if (prefilled.operatorIncluded === undefined && eq.operatorRequired !== undefined) {
    prefilled.operatorIncluded = !!eq.operatorRequired;
  }
  if (prefilled.fuelIncluded === undefined && eq.fuelIncluded !== undefined) {
    prefilled.fuelIncluded = !!eq.fuelIncluded;
  }
  if (!prefilled.machineCode && eq.assets?.[0]?.assetCode) {
    prefilled.machineCode = eq.assets[0].assetCode;
  }
  if (!prefilled.registrationNumber && eq.assets?.[0]?.assetCode) {
    prefilled.registrationNumber = eq.assets[0].assetCode;
  }
  if (!prefilled.assetCode && eq.assets?.[0]?.assetCode) {
    prefilled.assetCode = eq.assets[0].assetCode;
  }
  if (!prefilled.serialNumber && eq.assets?.[0]?.serialNumber) {
    prefilled.serialNumber = eq.assets[0].serialNumber;
  }
  return {
    form: {
      branchId: eq.branchId?._id || eq.branchId || '',
      subcategorySlug: eq.subcategorySlug || '',
      defaultUnit: eqCat ? getEffectiveUnit(eqCat, normalizedEqUnit) : normalizedEqUnit,
    },
    attrValues: prefilled,
    customFields: Array.isArray(eq.customFields) ? eq.customFields.map((f) => ({ ...f })) : [],
  };
}

function EditEquipmentModalBody({
  editTarget,
  focusAsset,
  categories,
  branches,
  onClose,
  onUpdatedEquipment,
  onReload,
  onMutated,
  themeColors,
  t,
  fs,
  showAlert,
  showConfirm,
}) {
  const init = useMemo(
    () => buildInitialEditState(editTarget, categories),
    [editTarget._id]
  );
  const [localAssets, setLocalAssets] = useState(() => editTarget.assets || []);
  const [editForm, setEditForm] = useState(init.form);
  const [editAttrValues, setEditAttrValues] = useState(init.attrValues);
  const [editCustomFields, setEditCustomFields] = useState(init.customFields);
  const [editErrors, setEditErrors] = useState({});
  const [newAssetCode, setNewAssetCode] = useState(focusAsset?.assetCode || '');
  const [editingAssetId, setEditingAssetId] = useState(focusAsset?._id || null);
  const [saving, setSaving] = useState(false);
  const [branchPickerOpen, setBranchPickerOpen] = useState(false);
  const pendingCustomRef = useRef({ label: '', value: '', clear: () => {} });

  const editCategory = useMemo(
    () => categories.find((c) => c.slug === editTarget.categorySlug),
    [categories, editTarget.categorySlug]
  );

  const handleSelectUnit = useCallback(
    (u) => setEditForm((p) => ({ ...p, defaultUnit: u })),
    []
  );
  const clearUnitRateError = useCallback(
    () => setEditErrors((p) => (p.unitRate ? { ...p, unitRate: '' } : p)),
    []
  );

  const handleSaveEdit = async () => {
    flushAllFastInputs();
    if (saving || !editTarget) return;
    const nextErrors = {};
    const effUnit = getEffectiveUnit(
      editCategory,
      editForm.defaultUnit || editTarget.defaultUnit || 'day'
    );
    const rateMeta = UNIT_RATE_META[effUnit] || UNIT_RATE_META.day;
    const rawRate = String(editAttrValues[rateMeta.attrKey] ?? '').trim();
    const rateVal = Number(rawRate);
    if (!rawRate || !/^\d+(\.\d{1,2})?$/.test(rawRate) || !Number.isFinite(rateVal) || rateVal <= 0) {
      nextErrors.unitRate = `Please enter a valid ${rateMeta.label} greater than 0`;
    }
    validateDynamicAttrs(editCategory, editForm.subcategorySlug, editAttrValues, nextErrors);
    setEditErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const toPaise = (v) => {
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
      };
      const trackingRaw = String(editAttrValues.trackingType || '').toLowerCase();
      const isBulkItem =
        editTarget.trackingType === 'quantity' ||
        trackingRaw.includes('bulk') ||
        trackingRaw === 'quantity';
      const nextRates = { ...(editTarget.rates || {}) };
      if (editAttrValues.dailyRate !== undefined) {
        nextRates.dailyPaise = toPaise(editAttrValues.dailyRate);
      }
      if (editAttrValues.hourlyRate !== undefined) {
        nextRates.hourlyPaise = toPaise(editAttrValues.hourlyRate);
      }
      if (editAttrValues.weeklyRate !== undefined) {
        nextRates.weeklyPaise = toPaise(editAttrValues.weeklyRate);
      }
      if (editAttrValues.monthlyRate !== undefined) {
        nextRates.monthlyPaise = toPaise(editAttrValues.monthlyRate);
      }
      if (editAttrValues.perAcreRate !== undefined) {
        nextRates.acrePaise = toPaise(editAttrValues.perAcreRate);
      }
      const customVal =
        editAttrValues.customRate ?? editAttrValues.custom_rate ?? editAttrValues.custom_rental_rate;
      if (customVal !== undefined) nextRates.customPaise = toPaise(customVal);
      if (isBulkItem) {
        if (editAttrValues.dailyRate !== undefined) {
          nextRates.quantityPaise = nextRates.dailyPaise;
        } else if (editAttrValues.quantityRate !== undefined) {
          nextRates.quantityPaise = toPaise(editAttrValues.quantityRate);
        }
      } else if (editAttrValues.quantityRate !== undefined) {
        nextRates.quantityPaise = toPaise(editAttrValues.quantityRate);
      }

      const pending = pendingCustomRef.current;
      const finalEditCustomFields =
        pending.label?.trim() && pending.value?.trim()
          ? [
              ...editCustomFields,
              {
                key: pending.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                label: pending.label.trim(),
                value: pending.value.trim(),
              },
            ]
          : editCustomFields;

      const res = await api.patch(`/equipment/${editTarget._id}`, {
        branchId: editForm.branchId || null,
        subcategorySlug: editForm.subcategorySlug || '',
        defaultUnit: effUnit,
        rates: nextRates,
        attributes: editAttrValues,
        customFields: finalEditCustomFields,
      });
      const updatedEq = res.data?.equipment;
      if (updatedEq) onUpdatedEquipment?.(updatedEq);
      pending.clear?.();
      onClose();
      showAlert({ title: 'Updated', message: 'Equipment updated successfully', type: 'success' });
      onReload?.();
      onMutated?.();
    } catch (err) {
      showAlert({
        title: 'Update Failed',
        message: err.response?.data?.error || 'Could not update equipment',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddAsset = async () => {
    flushAllFastInputs();
    if (saving) return;
    if (!newAssetCode.trim()) {
      showAlert({
        title: 'Asset Code Required',
        message: 'Enter a machine / registration code',
        type: 'error',
      });
      return;
    }
    setSaving(true);
    try {
      if (editingAssetId) {
        const res = await api.patch(`/assets/${editingAssetId}`, {
          assetCode: newAssetCode.trim(),
        });
        const updatedAsset = res.data?.asset;
        if (updatedAsset) {
          setLocalAssets((prev) =>
            prev.map((a) => (a._id === editingAssetId ? updatedAsset : a))
          );
        }
        setEditingAssetId(null);
        setNewAssetCode('');
        onReload?.();
        onMutated?.();
      } else {
        const res = await api.post(`/equipment/${editTarget._id}/assets`, {
          assetCode: newAssetCode.trim(),
          status: 'available',
        });
        const created = res.data?.asset;
        if (created) {
          setLocalAssets((prev) => [...prev, created]);
        }
        setNewAssetCode('');
        onReload?.();
        onMutated?.();
      }
    } catch (err) {
      showAlert({
        title: 'Failed',
        message: err.response?.data?.error || 'Could not save asset unit',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAsset = (asset) => {
    showConfirm({
      title: 'Delete Unit?',
      message: `Delete serialized unit "${asset.assetCode}"? Allowed only when it has no active or confirmed bookings.`,
      confirmText: 'Delete',
      danger: true,
      onConfirm: async () => {
        try {
          await api.delete(`/assets/${asset._id}`);
          setLocalAssets((prev) => prev.filter((a) => a._id !== asset._id));
          onReload?.();
          onMutated?.();
        } catch (err) {
          showAlert({
            title: 'Cannot Delete Unit',
            message: err.response?.data?.error || 'Could not delete asset unit',
            type: 'error',
          });
        }
      },
    });
  };

  return (
    <View style={[styles.modalContainer, { backgroundColor: themeColors.bg }]}>
      <View
        style={[
          styles.modalHeader,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>Edit Equipment</Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={28} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled">
        {branches.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: themeColors.text }]}>Branch / Yard</Text>
            <TouchableOpacity
              onPress={() => setBranchPickerOpen(true)}
              style={[
                styles.dropdownBtn,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
              ]}
            >
              <Text
                style={{
                  color: editForm.branchId ? themeColors.text : themeColors.textMuted,
                  fontSize: 15,
                  fontWeight: '600',
                  flex: 1,
                }}
                numberOfLines={1}
              >
                {branches.find((b) => b._id === editForm.branchId)?.name || 'Choose branch...'}
              </Text>
              <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
            </TouchableOpacity>
          </>
        )}

        <UnitAndRateSelector
          category={editCategory}
          currentUnit={editForm.defaultUnit || 'day'}
          onSelectUnit={handleSelectUnit}
          values={editAttrValues}
          setValues={setEditAttrValues}
          errorMsg={editErrors.unitRate}
          onClearError={clearUnitRateError}
          themeColors={themeColors}
        />

        <DynamicCategoryFields
          category={editCategory}
          subSlug={editForm.subcategorySlug}
          values={editAttrValues}
          setValues={setEditAttrValues}
          fieldErrors={editErrors}
          setFieldErrors={setEditErrors}
          themeColors={themeColors}
        />

        <CustomFieldsEditor
          list={editCustomFields}
          setList={setEditCustomFields}
          pendingRef={pendingCustomRef}
          showAlert={showAlert}
          themeColors={themeColors}
        />

        <TouchableOpacity
          disabled={saving}
          style={[styles.saveBtn, { backgroundColor: themeColors.primary, opacity: saving ? 0.6 : 1 }]}
          onPress={handleSaveEdit}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.saveText}>{t.updateEquipment}</Text>
          )}
        </TouchableOpacity>

        {editTarget.trackingType === 'serialized' && (
          <View
            style={{
              marginTop: 24,
              borderTopWidth: 1,
              borderTopColor: themeColors.border,
              paddingTop: 18,
            }}
          >
            <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
              Serialized Units ({localAssets.length})
            </Text>
            {localAssets.map((a) => {
              const isEditingUnit = editingAssetId === a._id;
              return (
                <View
                  key={a._id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 9,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                    borderWidth: isEditingUnit ? 2 : 1,
                    borderColor: isEditingUnit ? themeColors.primary : themeColors.border,
                    backgroundColor: isEditingUnit ? themeColors.primaryLight : themeColors.card,
                    marginBottom: 8,
                  }}
                >
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text
                        style={{
                          fontSize: fs(14),
                          fontWeight: '700',
                          color: isEditingUnit ? themeColors.primary : themeColors.text,
                        }}
                      >
                        {a.assetCode}
                      </Text>
                      {isEditingUnit && (
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: '800',
                            color: '#fff',
                            backgroundColor: themeColors.primary,
                            paddingHorizontal: 6,
                            paddingVertical: 1,
                            borderRadius: 6,
                          }}
                        >
                          EDITING
                        </Text>
                      )}
                    </View>
                    <Text style={{ fontSize: fs(11), color: themeColors.textMuted }}>
                      {String(a.status || 'available').toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingAssetId(a._id);
                        setNewAssetCode(a.assetCode || '');
                      }}
                    >
                      <Ionicons name="create-outline" size={18} color={themeColors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteAsset(a)}>
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
            <Text style={[styles.sectionLabel, { color: themeColors.text, marginTop: 8 }]}>
              {editingAssetId ? 'Rename Selected Unit' : 'Add New Serialized Unit'}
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
              placeholder="e.g. JCB-02 / TN75-AB-1234"
              value={newAssetCode}
              onChangeText={setNewAssetCode}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              {editingAssetId && (
                <TouchableOpacity
                  style={[styles.saveBtn, { flex: 1, backgroundColor: themeColors.border, marginTop: 0 }]}
                  onPress={() => {
                    setEditingAssetId(null);
                    setNewAssetCode('');
                  }}
                >
                  <Text style={[styles.saveText, { color: themeColors.text }]}>Cancel</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                disabled={saving}
                style={[
                  styles.saveBtn,
                  {
                    flex: 1,
                    backgroundColor: themeColors.secondary,
                    marginTop: 0,
                    opacity: saving ? 0.6 : 1,
                  },
                ]}
                onPress={handleAddAsset}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveText}>
                    {editingAssetId ? 'Update Unit' : '+ Add Asset Unit'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      <BranchPickerModal
        visible={branchPickerOpen}
        branches={branches}
        selectedId={editForm.branchId}
        onSelect={(id) => setEditForm((p) => ({ ...p, branchId: id }))}
        onClose={() => setBranchPickerOpen(false)}
        themeColors={themeColors}
      />
    </View>
  );
}

export const EquipmentEditModal = memo(function EquipmentEditModal({
  editTarget,
  focusAsset,
  categories,
  branches,
  onClose,
  onUpdatedEquipment,
  onReload,
  onMutated,
  themeColors,
  t,
  fs,
  showAlert,
  showConfirm,
}) {
  return (
    <Modal
      visible={!!editTarget}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {editTarget ? (
        <EditEquipmentModalBody
          editTarget={editTarget}
          focusAsset={focusAsset}
          categories={categories}
          branches={branches}
          onClose={onClose}
          onUpdatedEquipment={onUpdatedEquipment}
          onReload={onReload}
          onMutated={onMutated}
          themeColors={themeColors}
          t={t}
          fs={fs}
          showAlert={showAlert}
          showConfirm={showConfirm}
        />
      ) : null}
    </Modal>
  );
});

export const EquipmentDetailModal = memo(function EquipmentDetailModal({
  detailTarget,
  categories,
  can,
  themeColors,
  t,
  fs,
  onClose,
  onEdit,
  onDelete,
  onToggleAssetStatus,
}) {
  return (
    <Modal
      visible={!!detailTarget}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {detailTarget ? (
        <View style={[styles.modalContainer, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.modalHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>Equipment Details</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={28} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          {(() => {
            const cat = categories.find((c) => c.slug === detailTarget.categorySlug);
            const activeMap = new Map(
              getEffectiveAttributes(cat, detailTarget.subcategorySlug).map((a) => [a.key, a])
            );
            const attrEntries = Object.entries(detailTarget.attributes || {}).filter(([k]) =>
              activeMap.has(k)
            );
            const customList = detailTarget.customFields || [];
            return (
              <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
                {(can('equipment.edit') || can('equipment.archive')) && (
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                    {can('equipment.edit') && (
                      <TouchableOpacity
                        style={[
                          styles.saveBtn,
                          { flex: 1, backgroundColor: themeColors.primary, marginTop: 0 },
                        ]}
                        onPress={() => {
                          const eq = detailTarget;
                          onClose();
                          onEdit(eq);
                        }}
                      >
                        <Text style={[styles.saveText, { fontSize: 14 }]}>{t.editEquipment}</Text>
                      </TouchableOpacity>
                    )}
                    {can('equipment.archive') && (
                      <TouchableOpacity
                        style={[
                          styles.saveBtn,
                          { flex: 1, backgroundColor: colors.danger, marginTop: 0 },
                        ]}
                        onPress={() => {
                          const eq = detailTarget;
                          onClose();
                          onDelete(eq);
                        }}
                      >
                        <Text style={[styles.saveText, { fontSize: 14 }]}>{t.deleteLabel}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
                <View
                  style={[
                    styles.card,
                    { backgroundColor: themeColors.card, borderColor: themeColors.border },
                  ]}
                >
                  <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                    <Text
                      style={[
                        styles.name,
                        { color: themeColors.text, fontSize: fs(18), flex: 1, paddingRight: 8 },
                      ]}
                    >
                      {detailTarget.name}
                    </Text>
                    <View
                      style={[styles.availPill, { backgroundColor: themeColors.secondaryLight }]}
                    >
                      <Text
                        style={[
                          styles.availText,
                          { color: themeColors.secondary, fontSize: fs(12) },
                        ]}
                      >
                        {detailTarget.assetSummary?.available ?? 0} /{' '}
                        {detailTarget.assetSummary?.total ?? 0} Avail
                      </Text>
                    </View>
                  </View>
                  {[
                    { label: 'Category', value: cat?.name || detailTarget.categorySlug },
                    { label: 'Branch', value: detailTarget.branchId?.name || 'Default' },
                    {
                      label: 'Tracking',
                      value: detailTarget.trackingType === 'serialized' ? 'Serialized' : 'Quantity',
                    },
                    {
                      label: 'Reserved (Not Dispatched)',
                      value: String(detailTarget.assetSummary?.reserved ?? 0),
                    },
                    {
                      label: 'Rented (Dispatched)',
                      value: String(detailTarget.assetSummary?.rented ?? 0),
                    },
                    {
                      label: 'In Maintenance',
                      value: String(detailTarget.assetSummary?.maintenance ?? 0),
                    },
                    ...(detailTarget.assetSummary?.inactive
                      ? [
                          {
                            label: 'Inactive (Unavailable)',
                            value: String(detailTarget.assetSummary.inactive),
                          },
                        ]
                      : []),
                    { label: 'Daily Rate', value: formatINR(detailTarget.rates?.dailyPaise) },
                    ...(detailTarget.rates?.hourlyPaise
                      ? [{ label: 'Hourly Rate', value: formatINR(detailTarget.rates.hourlyPaise) }]
                      : []),
                    ...(detailTarget.rates?.customPaise
                      ? [{ label: 'Custom Rate', value: formatINR(detailTarget.rates.customPaise) }]
                      : []),
                  ].map((row, idx, arr) => (
                    <View
                      key={row.label}
                      style={[
                        styles.rowBetween,
                        {
                          paddingVertical: 8,
                          borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                          borderBottomColor: themeColors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: themeColors.textMuted, fontSize: 13, fontWeight: '600' }}>
                        {row.label}
                      </Text>
                      <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>
                        {row.value}
                      </Text>
                    </View>
                  ))}
                </View>

                {attrEntries.length > 0 && (
                  <View style={[styles.dynamicBox, { backgroundColor: themeColors.primaryLight }]}>
                    <Text style={[styles.dynamicTitle, { color: themeColors.primary }]}>
                      Category Fields
                    </Text>
                    {attrEntries.map(([k, v]) => {
                      const def = activeMap.get(k);
                      const valStr = Array.isArray(v)
                        ? v.join(', ')
                        : typeof v === 'boolean'
                          ? v
                            ? 'Yes'
                            : 'No'
                          : `${v}${def?.unit ? ` ${def.unit}` : ''}`;
                      return (
                        <View key={k} style={[styles.rowBetween, { paddingVertical: 6 }]}>
                          <Text
                            style={{ color: themeColors.textMuted, fontSize: 13, fontWeight: '600' }}
                          >
                            {def?.label || k}
                          </Text>
                          <Text style={{ color: themeColors.text, fontSize: 14, fontWeight: '800' }}>
                            {valStr}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {customList.length > 0 && (
                  <View
                    style={[
                      styles.dynamicBox,
                      {
                        backgroundColor: themeColors.card,
                        borderWidth: 1,
                        borderColor: themeColors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.dynamicTitle, { color: themeColors.text }]}>
                      Your Custom Fields
                    </Text>
                    {customList.map((cf, idx) => (
                      <View key={`d_cf_${idx}`} style={[styles.rowBetween, { paddingVertical: 6 }]}>
                        <Text
                          style={{ color: themeColors.textMuted, fontSize: 13, fontWeight: '600' }}
                        >
                          {cf.label}
                        </Text>
                        <Text style={{ color: themeColors.text, fontSize: 14, fontWeight: '800' }}>
                          {String(cf.value)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {detailTarget.assets?.length > 0 && (
                  <View
                    style={[
                      styles.card,
                      { backgroundColor: themeColors.card, borderColor: themeColors.border },
                    ]}
                  >
                    <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
                      Serialized Units (tap Available / Inactive to switch)
                    </Text>
                    <View style={{ gap: 8 }}>
                      {detailTarget.assets.map((a) => {
                        const isMaint = a.status === 'maintenance';
                        const isAvail = a.status === 'available';
                        const isInact = a.status === 'inactive';
                        const canToggle = isAvail || isMaint || isInact;
                        const pillBg = isAvail
                          ? themeColors.successLight
                          : isMaint
                            ? themeColors.warningLight
                            : isInact
                              ? themeColors.bg
                              : themeColors.primaryLight;
                        const pillFg = isAvail
                          ? themeColors.success
                          : isMaint
                            ? themeColors.warning
                            : isInact
                              ? themeColors.textMuted
                              : themeColors.primary;
                        return (
                          <View
                            key={a._id}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              paddingVertical: 10,
                              paddingHorizontal: 12,
                              borderRadius: 10,
                              backgroundColor: pillBg,
                              opacity: canToggle ? 1 : 0.8,
                            }}
                          >
                            <TouchableOpacity
                              onPress={() => onToggleAssetStatus(a)}
                              disabled={!canToggle}
                              style={{
                                flex: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              <Ionicons
                                name={
                                  isAvail
                                    ? 'checkmark-circle'
                                    : isMaint
                                      ? 'build'
                                      : isInact
                                        ? 'ban-outline'
                                        : 'lock-closed'
                                }
                                size={18}
                                color={pillFg}
                              />
                              <Text style={{ fontSize: fs(14), fontWeight: '700', color: themeColors.text }}>
                                {a.assetCode}
                              </Text>
                            </TouchableOpacity>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                              <Text style={{ fontSize: fs(12), fontWeight: '800', color: pillFg }}>
                                {String(a.status || '').toUpperCase()}
                              </Text>
                              <TouchableOpacity
                                onPress={() => {
                                  const targetEq = detailTarget;
                                  onClose();
                                  onEdit(targetEq, a);
                                }}
                                style={{ padding: 4 }}
                              >
                                <Ionicons name="create-outline" size={18} color={themeColors.primary} />
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}
              </ScrollView>
            );
          })()}
        </View>
      ) : null}
    </Modal>
  );
});

function BulkImportModalBody({
  categories,
  initialCatSlug,
  onClose,
  onReload,
  onMutated,
  themeColors,
  showAlert,
}) {
  const [bulkCatSlug, setBulkCatSlug] = useState(
    () => (categories.find((c) => c.slug === initialCatSlug) ? initialCatSlug : categories[0]?.slug || '')
  );
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkResult, setBulkResult] = useState(null);

  const handleDownloadSample = async () => {
    const slug = bulkCatSlug || categories[0]?.slug;
    if (!slug) return;
    try {
      if (Platform.OS === 'web') {
        const res = await api.get(`/categories/${slug}/template`);
        const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.data.filename || `${slug}-template.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const base = api.defaults.baseURL || '';
        const url = `${base}/categories/${slug}/template?download=1`;
        await Linking.openURL(url);
      }
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not download sample CSV';
      setBulkError(msg);
      showAlert({ title: 'Download Error', message: msg, type: 'error' });
    }
  };

  const handlePickCsvFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      let content = '';
      if (Platform.OS === 'web' && asset.file) {
        content = await asset.file.text();
      } else {
        content = await FileSystem.readAsStringAsync(asset.uri);
      }
      setBulkFileName(asset.name || 'selected.csv');
      setBulkCsvText(content);
      setBulkError('');
      setBulkResult(null);
    } catch (err) {
      const msg = err.message || 'Could not read selected CSV file';
      setBulkError(msg);
      showAlert({ title: 'File Error', message: msg, type: 'error' });
    }
  };

  const handleBulkImport = async () => {
    flushAllFastInputs();
    if (bulkImporting) return;
    const slug = bulkCatSlug || categories[0]?.slug;
    if (!slug) {
      setBulkError('Please select a category.');
      return;
    }
    if (!bulkCsvText.trim()) {
      setBulkError('Please pick a CSV file or paste CSV data.');
      return;
    }
    setBulkImporting(true);
    setBulkError('');
    setBulkResult(null);
    try {
      const res = await api.post('/equipment/bulk-import', {
        categorySlug: slug,
        csvText: bulkCsvText,
      });
      const createdCount = res.data?.createdCount ?? res.data?.importedCount ?? 0;
      const failedCount = res.data?.failedCount ?? 0;
      const rowErrs = Array.isArray(res.data?.errors) ? res.data.errors : [];
      setBulkResult({ createdCount, failedCount, errors: rowErrs });
      if (createdCount > 0) {
        onReload?.();
        onMutated?.();
        if (failedCount === 0) {
          setBulkCsvText('');
          setBulkFileName('');
        }
      }
    } catch (err) {
      setBulkError(err.response?.data?.error || 'Could not import equipment');
    } finally {
      setBulkImporting(false);
    }
  };

  return (
    <View style={[styles.modalContainer, { backgroundColor: themeColors.bg }]}>
      <View
        style={[
          styles.modalHeader,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>Bulk CSV Import</Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
          Select Category<ReqStar />
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {categories.map((cat) => {
              const activeSlug = bulkCatSlug || categories[0]?.slug;
              const active = activeSlug === cat.slug;
              return (
                <TouchableOpacity
                  key={cat.slug}
                  onPress={() => {
                    setBulkCatSlug(cat.slug);
                    setBulkError('');
                    setBulkResult(null);
                  }}
                  style={[
                    styles.pill,
                    {
                      marginRight: 0,
                      backgroundColor: active ? themeColors.primary : themeColors.card,
                      borderColor: active ? themeColors.primary : themeColors.border,
                    },
                  ]}
                >
                  <Text style={[styles.pillText, { color: active ? '#fff' : themeColors.text }]}>
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
          <TouchableOpacity
            onPress={handleDownloadSample}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingVertical: 12,
              paddingHorizontal: 10,
              borderRadius: 12,
              backgroundColor: themeColors.card,
              borderWidth: 1,
              borderColor: themeColors.border,
            }}
          >
            <Ionicons name="download-outline" size={18} color={themeColors.primary} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.primary }}>
              Sample CSV
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handlePickCsvFile}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingVertical: 12,
              paddingHorizontal: 10,
              borderRadius: 12,
              backgroundColor: themeColors.primaryLight,
              borderWidth: 1,
              borderColor: themeColors.primary,
            }}
          >
            <Ionicons name="document-text-outline" size={18} color={themeColors.primary} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.primary }}>
              Pick CSV File
            </Text>
          </TouchableOpacity>
        </View>

        {!!bulkFileName && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 10,
              backgroundColor: themeColors.card,
              borderWidth: 1,
              borderColor: themeColors.border,
              marginBottom: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, paddingRight: 8 }}>
              <Ionicons name="attach" size={16} color={themeColors.primary} />
              <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: themeColors.text }}>
                {bulkFileName}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setBulkFileName('');
                setBulkCsvText('');
                setBulkError('');
                setBulkResult(null);
              }}
            >
              <Ionicons name="close-circle" size={18} color={themeColors.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
          Paste CSV Data<ReqStar />
        </Text>
        <FastTextInput
          style={[
            styles.input,
            {
              minHeight: 160,
              textAlignVertical: 'top',
              fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
              fontSize: 12,
              backgroundColor: themeColors.card,
              borderColor: bulkError ? themeColors.danger : themeColors.border,
              color: themeColors.text,
            },
          ]}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Paste CSV rows including the header line..."
          placeholderTextColor={themeColors.textMuted}
          value={bulkCsvText}
          onChangeText={(v) => {
            setBulkCsvText(v);
            if (bulkError) setBulkError('');
          }}
        />

        {!!bulkError && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              padding: 12,
              borderRadius: 12,
              backgroundColor: themeColors.dangerLight || '#FEE2E2',
              borderWidth: 1,
              borderColor: themeColors.danger,
              marginBottom: 14,
            }}
          >
            <Ionicons name="alert-circle" size={18} color={themeColors.danger} />
            <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: themeColors.danger }}>
              {bulkError}
            </Text>
          </View>
        )}

        {!!bulkResult && (
          <View
            style={{
              padding: 14,
              borderRadius: 14,
              backgroundColor:
                bulkResult.failedCount > 0 && bulkResult.createdCount === 0
                  ? themeColors.dangerLight || '#FEE2E2'
                  : bulkResult.failedCount > 0
                    ? themeColors.warningLight
                    : themeColors.successLight,
              borderWidth: 1,
              borderColor:
                bulkResult.failedCount > 0 && bulkResult.createdCount === 0
                  ? themeColors.danger
                  : bulkResult.failedCount > 0
                    ? themeColors.warning
                    : themeColors.success,
              marginBottom: 14,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '800', color: themeColors.text, marginBottom: 6 }}>
              Import Summary
            </Text>
            <View style={{ flexDirection: 'row', gap: 16, marginBottom: bulkResult.errors?.length ? 8 : 0 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.success }}>
                Created: {bulkResult.createdCount}
              </Text>
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '700',
                  color: bulkResult.failedCount > 0 ? themeColors.danger : themeColors.textMuted,
                }}
              >
                Failed: {bulkResult.failedCount}
              </Text>
            </View>
            {Array.isArray(bulkResult.errors) && bulkResult.errors.length > 0 && (
              <View style={{ marginTop: 4, gap: 4 }}>
                {bulkResult.errors.slice(0, 15).map((e, i) => (
                  <Text
                    key={`bulk_err_${i}`}
                    style={{ fontSize: 12, color: themeColors.danger, fontWeight: '600' }}
                  >
                    • Row {e.row ?? i + 1}: {e.message || String(e)}
                  </Text>
                ))}
                {bulkResult.errors.length > 15 && (
                  <Text style={{ fontSize: 12, color: themeColors.textMuted, fontWeight: '600' }}>
                    +{bulkResult.errors.length - 15} more error(s)
                  </Text>
                )}
              </View>
            )}
          </View>
        )}

        <TouchableOpacity
          disabled={bulkImporting || !bulkCsvText.trim()}
          onPress={handleBulkImport}
          style={[
            styles.saveBtn,
            {
              backgroundColor: themeColors.primary,
              opacity: bulkImporting || !bulkCsvText.trim() ? 0.55 : 1,
              flexDirection: 'row',
              justifyContent: 'center',
              gap: 8,
            },
          ]}
        >
          {bulkImporting ? (
            <>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={styles.saveText}>Importing...</Text>
            </>
          ) : (
            <>
              <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
              <Text style={styles.saveText}>Import CSV</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const EquipmentBulkImportModal = memo(function EquipmentBulkImportModal({
  visible,
  categories,
  initialCatSlug,
  onClose,
  onReload,
  onMutated,
  themeColors,
  showAlert,
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {visible ? (
        <BulkImportModalBody
          categories={categories}
          initialCatSlug={initialCatSlug}
          onClose={onClose}
          onReload={onReload}
          onMutated={onMutated}
          themeColors={themeColors}
          showAlert={showAlert}
        />
      ) : null}
    </Modal>
  );
});

export const EquipmentFilterModal = memo(function EquipmentFilterModal({
  visible,
  statusFilter,
  setStatusFilter,
  branchFilter,
  setBranchFilter,
  branches,
  onClose,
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
                Filter Equipment
              </Text>
              <TouchableOpacity onPress={onClose}>
                <Ionicons name="close" size={24} color={themeColors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 8 }}>
              Status
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              {[
                { key: 'all', label: 'All' },
                { key: 'available', label: 'Available' },
                { key: 'rented', label: 'Rented' },
                { key: 'maintenance', label: 'Maintenance' },
                { key: 'inactive', label: 'Inactive' },
              ].map((st) => {
                const active = statusFilter === st.key;
                return (
                  <TouchableOpacity
                    key={st.key}
                    onPress={() => setStatusFilter(st.key)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: 16,
                      borderWidth: 1,
                      backgroundColor: active
                        ? st.key === 'inactive'
                          ? '#DC2626'
                          : themeColors.primary
                        : themeColors.bg,
                      borderColor: active
                        ? st.key === 'inactive'
                          ? '#DC2626'
                          : themeColors.primary
                        : themeColors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? '#fff' : themeColors.text,
                      }}
                    >
                      {st.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {branches.length > 0 && (
              <>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: themeColors.textMuted,
                    marginBottom: 8,
                  }}
                >
                  Branch
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
                  <TouchableOpacity
                    onPress={() => setBranchFilter('all')}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: 16,
                      borderWidth: 1,
                      backgroundColor: branchFilter === 'all' ? themeColors.primary : themeColors.bg,
                      borderColor: branchFilter === 'all' ? themeColors.primary : themeColors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: branchFilter === 'all' ? '#fff' : themeColors.text,
                      }}
                    >
                      All Branches
                    </Text>
                  </TouchableOpacity>
                  {branches.map((b) => {
                    const active = branchFilter === b._id;
                    return (
                      <TouchableOpacity
                        key={b._id}
                        onPress={() => setBranchFilter(b._id)}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 8,
                          borderRadius: 16,
                          borderWidth: 1,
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
                          {b.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={() => {
                  setStatusFilter('all');
                  setBranchFilter('all');
                }}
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
                <Text style={{ fontSize: 14, fontWeight: '700', color: themeColors.text }}>
                  Reset
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onClose}
                style={{
                  flex: 2,
                  paddingVertical: 13,
                  borderRadius: 12,
                  alignItems: 'center',
                  backgroundColor: themeColors.primary,
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#fff' }}>
                  Apply Filters
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      ) : null}
    </Modal>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 16, fontWeight: '800', color: colors.text, flex: 1 },
  availPill: {
    backgroundColor: colors.secondaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  availText: { fontSize: 12, fontWeight: '700', color: colors.secondary },
  modalContainer: { flex: 1, backgroundColor: colors.bg },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: colors.text, marginBottom: 6 },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
  },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.text },
  pillTextActive: { color: '#fff' },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 12,
  },
  inputError: {
    borderColor: colors.danger,
    backgroundColor: '#FEF2F2',
  },
  errorText: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '600',
    marginTop: -8,
    marginBottom: 12,
  },
  dynamicBox: {
    backgroundColor: colors.primaryLight,
    padding: 16,
    borderRadius: 18,
    marginBottom: 16,
  },
  dynamicTitle: { fontSize: 14, fontWeight: '800', color: colors.primary, marginBottom: 12 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  saveBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  dropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginBottom: 16,
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  pickerCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
  },
  pickerSearch: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    marginBottom: 10,
  },
  pickerItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
});

