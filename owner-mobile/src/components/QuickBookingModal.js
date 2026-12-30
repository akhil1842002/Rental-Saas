import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import { shadow } from '../theme';
import { formatDate, formatINR, isValidIndianPhone, sanitizeIndianPhone } from '../utils/format';
import { scheduleBookingReminders } from '../utils/notifications';
import { DatePickerField } from './DatePickerField';
import { FastTextInput, flushAllFastInputs } from './FastInput';
import { ReqStar, renderLabelWithStar } from './ReqStar';

function toYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseYMD(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test((str || '').trim())) return null;
  const [y, m, d] = str.trim().split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

const UNIT_ORDER = ['hour', 'day', 'week', 'month', 'acre', 'fixed'];

const DropdownField = memo(function DropdownField({
  label,
  valueLabel,
  placeholder,
  onPress,
  error,
  themeColors,
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
        {renderLabelWithStar(label)}
      </Text>
      <TouchableOpacity
        onPress={onPress}
        style={[
          styles.dropdownBtn,
          {
            backgroundColor: themeColors.card,
            borderColor: error ? themeColors.danger : themeColors.border,
          },
        ]}
      >
        <Text
          style={[
            styles.dropdownText,
            { color: valueLabel ? themeColors.text : themeColors.textMuted },
          ]}
          numberOfLines={1}
        >
          {valueLabel || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={20} color={themeColors.textMuted} />
      </TouchableOpacity>
      {!!error && <Text style={[styles.errorText, { color: themeColors.danger }]}>{error}</Text>}
    </View>
  );
});

const QuickBookingCustomerSection = memo(function QuickBookingCustomerSection({
  useNewCustomer,
  onToggleNewCustomer,
  newName,
  onChangeNewName,
  newPhone,
  onChangeNewPhone,
  newIsWhatsapp,
  onToggleWhatsapp,
  newTown,
  onChangeNewTown,
  selectedCustomer,
  onOpenCustomerPicker,
  newNameError,
  newPhoneError,
  customerIdError,
  themeColors,
}) {
  return (
    <>
      <View style={styles.switchRow}>
        <Text style={[styles.label, { color: themeColors.text }]}>Walk-in / New Customer</Text>
        <Switch value={useNewCustomer} onValueChange={onToggleNewCustomer} />
      </View>

      {useNewCustomer ? (
        <View
          style={{
            backgroundColor: themeColors.primaryLight || '#EEF2FF',
            borderWidth: 1,
            borderColor: themeColors.primary,
            borderRadius: 14,
            padding: 12,
            marginBottom: 14,
          }}
        >
          <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
            Customer Name<ReqStar />
          </Text>
          <FastTextInput
            style={[
              styles.input,
              {
                backgroundColor: themeColors.card,
                borderColor: newNameError ? themeColors.danger : themeColors.border,
                color: themeColors.text,
              },
            ]}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Customer Name"
            value={newName}
            onChangeText={onChangeNewName}
          />
          {!!newNameError && (
            <Text style={[styles.errorText, { color: themeColors.danger }]}>{newNameError}</Text>
          )}

          <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
            Mobile Number (Optional)
          </Text>
          <FastTextInput
            style={[
              styles.input,
              {
                backgroundColor: themeColors.card,
                borderColor: newPhoneError ? themeColors.danger : themeColors.border,
                color: themeColors.text,
              },
            ]}
            placeholderTextColor={themeColors.textMuted}
            placeholder="10-digit Mobile (optional for walk-in)"
            keyboardType="phone-pad"
            maxLength={14}
            value={newPhone}
            onChangeText={onChangeNewPhone}
            onBlur={(e) => {
              const raw = e?.nativeEvent?.text ?? newPhone;
              const cleaned = sanitizeIndianPhone(raw);
              if (cleaned !== raw) onChangeNewPhone(cleaned);
            }}
          />
          {!!newPhoneError && (
            <Text style={[styles.errorText, { color: themeColors.danger }]}>{newPhoneError}</Text>
          )}

          {newPhone.trim().length > 0 && (
            <TouchableOpacity
              onPress={onToggleWhatsapp}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingVertical: 8,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: themeColors.card,
                borderWidth: 1,
                borderColor: newIsWhatsapp ? '#16A34A' : themeColors.border,
                marginBottom: 10,
              }}
            >
              <Ionicons
                name={newIsWhatsapp ? 'checkbox' : 'square-outline'}
                size={20}
                color={newIsWhatsapp ? '#16A34A' : themeColors.textMuted}
              />
              <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.text, flex: 1 }}>
                This is a WhatsApp number
              </Text>
            </TouchableOpacity>
          )}

          <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
            Town / Place (Optional)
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
            placeholder="e.g. Marthandam, Nagercoil (optional)"
            value={newTown}
            onChangeText={onChangeNewTown}
          />
        </View>
      ) : (
        <DropdownField
          label="Select Customer *"
          valueLabel={
            selectedCustomer
              ? `${selectedCustomer.name}${selectedCustomer.phone ? ` (${selectedCustomer.phone})` : ''}`
              : ''
          }
          placeholder="Choose customer..."
          onPress={onOpenCustomerPicker}
          error={customerIdError}
          themeColors={themeColors}
        />
      )}
    </>
  );
});

const QuickBookingAvailabilityBanner = memo(function QuickBookingAvailabilityBanner({
  selectedEquipment,
  availInfo,
  isBulkSelected,
  isBulkOverLimit,
  remainingQtyToAdd,
  totalStockForSelected,
  alreadyInCartQty,
  themeColors,
}) {
  if (!selectedEquipment) return null;
  const isErr =
    availInfo?.available === false ||
    isBulkOverLimit ||
    (isBulkSelected && remainingQtyToAdd === 0);

  return (
    <View
      style={{
        borderRadius: 12,
        padding: 10,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: isErr
          ? themeColors.danger
          : availInfo?.bookedSlots?.length
            ? '#D97706'
            : themeColors.success,
        backgroundColor: isErr
          ? 'rgba(239,68,68,0.08)'
          : availInfo?.bookedSlots?.length
            ? 'rgba(245,158,11,0.08)'
            : 'rgba(22,163,74,0.08)',
      }}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: '800',
          color: isErr ? themeColors.danger : themeColors.success,
        }}
      >
        {availInfo?.available === false
          ? `⚠️ ${availInfo.conflictMessage}`
          : isBulkSelected
            ? isBulkOverLimit
              ? `⚠️ Only ${remainingQtyToAdd} / ${totalStockForSelected} remaining${alreadyInCartQty > 0 ? ` (${alreadyInCartQty} in this booking)` : ''}`
              : `✓ Available for selected dates: ${remainingQtyToAdd} / ${totalStockForSelected}${alreadyInCartQty > 0 ? ` (${alreadyInCartQty} in this booking)` : ''}`
            : `✓ Available Units Now: ${selectedEquipment.assetSummary?.available ?? 0} / ${selectedEquipment.assetSummary?.total ?? (selectedEquipment.assets?.length || 0)}`}
      </Text>
      {availInfo?.bookedSlots?.length > 0 && (
        <View
          style={{
            marginTop: 6,
            paddingTop: 6,
            borderTopWidth: 1,
            borderTopColor: 'rgba(148,163,184,0.3)',
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: '800', color: '#B45309', marginBottom: 2 }}>
            Already Booked Dates:
          </Text>
          {availInfo.bookedSlots.slice(0, 4).map((sl, idx) => (
            <Text
              key={`${sl.bookingNumber}-${idx}`}
              style={{ fontSize: 11, color: themeColors.text, fontWeight: '600' }}
            >
              • {formatDate(sl.startDate)} → {formatDate(sl.endDate)}
              {sl.assetCode ? ` (${sl.assetCode})` : ` • ${sl.quantity} qty`} • {sl.bookingNumber}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
});

const QuickBookingCartList = memo(function QuickBookingCartList({
  cartItems,
  onEditItem,
  onRemoveItem,
  themeColors,
}) {
  if (!cartItems.length) return null;
  return (
    <View
      style={{
        backgroundColor: themeColors.card,
        borderWidth: 1,
        borderColor: themeColors.border,
        borderRadius: 14,
        padding: 12,
        marginBottom: 14,
      }}
    >
      <Text style={[styles.sectionLabel, { color: themeColors.text, marginBottom: 8 }]}>
        Items in This Booking ({cartItems.length})
      </Text>
      {cartItems.map((it, idx) => (
        <View
          key={`${it.equipmentId}_${it.assetId || idx}_${idx}`}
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
            <Text style={{ fontSize: 14, fontWeight: '700', color: themeColors.text }}>
              {it.equipmentName}
              {it.assetCode ? ` (${it.assetCode})` : ''}
            </Text>
            <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
              Qty: {it.quantity} • {it.duration} {it.rentalUnit} • {formatINR(it.unitRatePaise)}
            </Text>
          </View>
          <Text
            style={{ fontSize: 13, fontWeight: '800', color: themeColors.primary, marginRight: 10 }}
          >
            {formatINR(it.unitRatePaise * it.duration * it.quantity)}
          </Text>
          <TouchableOpacity onPress={() => onEditItem(it, idx)} style={{ marginRight: 10 }}>
            <Ionicons name="create-outline" size={18} color={themeColors.primary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onRemoveItem(idx)}>
            <Ionicons name="trash-outline" size={18} color={themeColors.danger} />
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
});

const PRESET_CUSTOM_FIELDS = [
  'Site Location',
  'Event Venue',
  'Contact Phone',
  'Operator / Driver',
  'Notes',
].map((label) => ({
  key: label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
  label,
  type: 'text',
  required: false,
}));

const QuickBookingCustomFields = memo(function QuickBookingCustomFields({
  categoryList,
  selectedCategorySlug,
  business,
  setBusiness,
  canManageSettings,
  showAlert,
  customAttributes,
  setCustomAttributes,
  themeColors,
}) {
  const [newCustomLabel, setNewCustomLabel] = useState('');
  const [newCustomValue, setNewCustomValue] = useState('');
  const [editingCustomKey, setEditingCustomKey] = useState(null);
  const [editedLabels, setEditedLabels] = useState({});
  const [extraOwnerFields, setExtraOwnerFields] = useState([]);
  const [activeOptionalKeys, setActiveOptionalKeys] = useState([]);

  const {
    requiredCatFields,
    allOwnerFields,
    ownerKeys,
    poolMap,
    optionalPool,
    activeSet,
    merged,
  } = useMemo(() => {
    const catSlug = selectedCategorySlug || business?.primaryCategorySlug;
    const catObj = categoryList.find((c) => c.slug === catSlug);
    const catFields = (catObj?.bookingAttributes || []).filter((f) => f.isActive !== false);
    const reqFields = catFields.filter((f) => f.required === true);
    const optCatFields = catFields.filter((f) => f.required !== true);

    const rawOwnerFields = [
      ...(business?.customBookingFields || []).filter((f) => f.enabled !== false),
      ...extraOwnerFields,
    ];
    const ownerFields = Array.from(new Map(rawOwnerFields.map((f) => [f.key, f])).values());
    const allOwner = [...(business?.customBookingFields || [])];
    for (const ef of extraOwnerFields) {
      if (!allOwner.some((x) => x.key === ef.key)) allOwner.push(ef);
    }
    const oKeys = new Set(ownerFields.map((f) => f.key));

    const map = new Map();
    [...optCatFields, ...ownerFields, ...PRESET_CUSTOM_FIELDS].forEach((f) => {
      if (f?.key && !map.has(f.key) && !reqFields.some((r) => r.key === f.key)) {
        map.set(f.key, f);
      }
    });
    const pool = Array.from(map.values());
    const actSet = new Set(activeOptionalKeys);
    const actOptional = pool.filter((f) => actSet.has(f.key));
    return {
      requiredCatFields: reqFields,
      allOwnerFields: allOwner,
      ownerKeys: oKeys,
      poolMap: map,
      optionalPool: pool,
      activeSet: actSet,
      merged: [...reqFields, ...actOptional],
    };
  }, [categoryList, selectedCategorySlug, business, extraOwnerFields, activeOptionalKeys]);

  const addCustomBookingField = async (lblInput, valInput = '') => {
    const lbl = String(lblInput || '').trim();
    if (!lbl) return;
    if (editingCustomKey) {
      const updatedList = allOwnerFields.map((x) =>
        x.key === editingCustomKey ? { ...x, label: lbl } : x
      );
      setExtraOwnerFields((prev) =>
        prev.map((x) => (x.key === editingCustomKey ? { ...x, label: lbl } : x))
      );
      setEditedLabels((prev) => ({ ...prev, [editingCustomKey]: lbl }));
      if (String(valInput).trim()) {
        setCustomAttributes((prev) => ({ ...prev, [editingCustomKey]: String(valInput).trim() }));
      }
      setEditingCustomKey(null);
      setNewCustomLabel('');
      setNewCustomValue('');
      if (!canManageSettings) {
        showAlert({
          title: 'Applied to This Booking',
          message:
            'Saving permanent custom booking fields requires Settings permission. This change applies to this booking only.',
          type: 'info',
        });
        return;
      }
      try {
        const res = await api.patch('/business/settings', { customBookingFields: updatedList });
        if (res.data?.business) {
          setBusiness?.(res.data.business);
          setExtraOwnerFields([]);
        }
      } catch (err) {
        showAlert({
          title: 'Saved for This Booking Only',
          message:
            err.response?.status === 403
              ? 'You do not have permission to rename permanent booking fields.'
              : err.response?.data?.error || 'Could not persist field rename.',
          type: 'info',
        });
      }
      return;
    }

    const key = lbl.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!key) return;
    setActiveOptionalKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    if (String(valInput).trim()) {
      setCustomAttributes((prev) => ({ ...prev, [key]: String(valInput).trim() }));
    }
    if (!poolMap.has(key) && !requiredCatFields.some((r) => r.key === key)) {
      const newField = { key, label: lbl, type: 'text', required: false, enabled: true };
      const nextList = allOwnerFields.some((x) => x.key === key)
        ? allOwnerFields.map((x) => (x.key === key ? { ...x, label: lbl, enabled: true } : x))
        : [...allOwnerFields, newField];
      setExtraOwnerFields((prev) => (prev.some((x) => x.key === key) ? prev : [...prev, newField]));
      if (!canManageSettings) {
        showAlert({
          title: 'Applied to This Booking',
          message:
            'Saving permanent custom booking fields requires Settings permission. This field is enabled for this booking only.',
          type: 'info',
        });
      } else {
        try {
          const res = await api.patch('/business/settings', { customBookingFields: nextList });
          if (res.data?.business) {
            setBusiness?.(res.data.business);
            setExtraOwnerFields([]);
          }
        } catch (err) {
          showAlert({
            title: 'Saved for This Booking Only',
            message:
              err.response?.status === 403
                ? 'You do not have permission to save permanent booking fields.'
                : err.response?.data?.error || 'Could not persist custom field.',
            type: 'info',
          });
        }
      }
    }
    setNewCustomLabel('');
    setNewCustomValue('');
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
            Custom Booking Fields
          </Text>
        </View>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 12,
            backgroundColor: merged.length > 0 ? themeColors.primaryLight : themeColors.bg,
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '700',
              color: merged.length > 0 ? themeColors.primary : themeColors.textMuted,
            }}
          >
            {merged.length > 0 ? `${merged.length} selected` : 'Optional'}
          </Text>
        </View>
      </View>
      <Text style={{ fontSize: 12, color: themeColors.textMuted, marginBottom: 10 }}>
        Tap any optional field below only if needed for this booking
      </Text>

      {merged.map((f) => (
        <View
          key={f.key}
          style={{
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: 12,
            backgroundColor: themeColors.bg,
            borderWidth: 1,
            borderColor: themeColors.border,
            borderLeftWidth: 3,
            borderLeftColor: themeColors.primary,
            marginBottom: 8,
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
            <Text
              style={{
                fontSize: 11,
                fontWeight: '800',
                color: themeColors.primary,
                textTransform: 'uppercase',
                letterSpacing: 0.4,
              }}
            >
              {editedLabels[f.key] || f.label}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {ownerKeys.has(f.key) && (
                <TouchableOpacity
                  onPress={() => {
                    setEditingCustomKey(f.key);
                    setNewCustomLabel(editedLabels[f.key] || f.label);
                  }}
                  style={{ padding: 5, borderRadius: 8, backgroundColor: themeColors.primaryLight }}
                >
                  <Ionicons name="create-outline" size={14} color={themeColors.primary} />
                </TouchableOpacity>
              )}
              {!f.required && (
                <TouchableOpacity
                  onPress={() => {
                    setActiveOptionalKeys((prev) => prev.filter((k) => k !== f.key));
                    if (editingCustomKey === f.key) {
                      setEditingCustomKey(null);
                      setNewCustomLabel('');
                    }
                    setCustomAttributes((prev) => {
                      const copy = { ...prev };
                      delete copy[f.key];
                      return copy;
                    });
                  }}
                  style={{ padding: 5, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.12)' }}
                >
                  <Ionicons name="close-outline" size={15} color={themeColors.danger} />
                </TouchableOpacity>
              )}
            </View>
          </View>
          <FastTextInput
            style={{ fontSize: 14, fontWeight: '700', color: themeColors.text, paddingVertical: 2 }}
            placeholderTextColor={themeColors.textMuted}
            placeholder={`Enter ${f.label}...`}
            keyboardType={f.type === 'number' ? 'decimal-pad' : 'default'}
            value={String(customAttributes[f.key] ?? '')}
            onChangeText={(val) => setCustomAttributes((prev) => ({ ...prev, [f.key]: val }))}
          />
        </View>
      ))}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {optionalPool.map((opt) => {
            if (activeSet.has(opt.key)) return null;
            return (
              <TouchableOpacity
                key={opt.key}
                onPress={() =>
                  setActiveOptionalKeys((prev) => (prev.includes(opt.key) ? prev : [...prev, opt.key]))
                }
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 14,
                  backgroundColor: themeColors.bg,
                  borderWidth: 1,
                  borderColor: themeColors.border,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>
                  + {editedLabels[opt.key] || opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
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
            placeholder={editingCustomKey ? 'Edit field label...' : 'e.g. Site Location or PO Number'}
            value={newCustomLabel}
            onChangeText={setNewCustomLabel}
          />
        </View>
        <View>
          <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted, marginBottom: 4 }}>
            Value (Optional)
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
            placeholder="e.g. Marthandam Bypass"
            value={newCustomValue}
            onChangeText={setNewCustomValue}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
          {editingCustomKey && (
            <TouchableOpacity
              style={{
                paddingHorizontal: 14,
                paddingVertical: 11,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: themeColors.border,
                justifyContent: 'center',
              }}
              onPress={() => {
                setEditingCustomKey(null);
                setNewCustomLabel('');
                setNewCustomValue('');
              }}
            >
              <Text style={{ color: themeColors.textMuted, fontWeight: '700', fontSize: 13 }}>
                Cancel
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={{
              flex: 1,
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
            onPress={() => {
              flushAllFastInputs();
              addCustomBookingField(newCustomLabel, newCustomValue);
            }}
          >
            <Ionicons name="add-circle-outline" size={17} color={themeColors.primary} />
            <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13 }}>
              {editingCustomKey ? 'Update Field' : 'Add Custom Field'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

const QuickBookingPickerOverlay = memo(function QuickBookingPickerOverlay({
  pickerType,
  customers,
  equipmentList,
  selectedEquipment,
  customerId,
  equipmentId,
  assetId,
  onSelectItem,
  onClose,
  themeColors,
}) {
  const [pickerSearch, setPickerSearch] = useState('');

  useEffect(() => {
    setPickerSearch('');
  }, [pickerType]);

  const items = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (pickerType === 'customer') {
      return customers
        .filter((c) => !q || `${c.name} ${c.phone}`.toLowerCase().includes(q))
        .map((c) => ({
          id: c._id,
          label: `${c.name} (${c.phone})`,
          selected: customerId === c._id,
          raw: c,
        }));
    }
    if (pickerType === 'equipment') {
      return equipmentList
        .filter((e) => !q || e.name.toLowerCase().includes(q))
        .map((e) => {
          const isSerialized = e.trackingType === 'serialized';
          const assets = Array.isArray(e.assets) ? e.assets : [];
          const avail = e.assetSummary?.available ?? e.totalQuantity ?? 0;
          const bookableAssets = isSerialized
            ? assets.filter((a) => !['maintenance', 'inactive'].includes(a.status)).length
            : e.totalQuantity ?? 0;
          const disabled = isSerialized
            ? assets.length > 0
              ? bookableAssets <= 0
              : (e.assetSummary?.total ?? 0) <= 0
            : bookableAssets <= 0;
          const statusLabel =
            avail > 0 ? `Avail: ${avail}` : !disabled ? 'Rented / Reserved now' : 'Unavailable / Inactive';
          return {
            id: e._id,
            label: `${e.name} (${statusLabel})`,
            selected: equipmentId === e._id,
            disabled,
            raw: e,
          };
        });
    }
    if (pickerType === 'asset') {
      return (selectedEquipment?.assets || [])
        .filter((a) => !q || a.assetCode.toLowerCase().includes(q))
        .map((a) => {
          const isOutOfService = ['maintenance', 'inactive'].includes(a.status);
          const statusNote =
            a.status === 'rented' || a.status === 'reserved'
              ? `${String(a.status).toUpperCase()} NOW — ok for free dates`
              : String(a.status || '').toUpperCase();
          return {
            id: a._id,
            label: `${a.assetCode} (${statusNote})`,
            selected: assetId === a._id,
            disabled: isOutOfService,
            raw: a,
          };
        });
    }
    return [];
  }, [pickerType, pickerSearch, customers, equipmentList, selectedEquipment, customerId, equipmentId, assetId]);

  if (!pickerType) return null;

  return (
    <View style={[StyleSheet.absoluteFillObject, { zIndex: 999, elevation: 20 }]}>
      <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={onClose}>
        <View
          style={[
            styles.pickerModal,
            shadow,
            { backgroundColor: themeColors.card, borderColor: themeColors.border },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <Text style={[styles.pickerTitle, { color: themeColors.text }]}>
            {pickerType === 'customer'
              ? 'Select Customer'
              : pickerType === 'equipment'
                ? 'Select Equipment'
                : 'Select Machine'}
          </Text>
          <FastTextInput
            style={[
              styles.pickerSearch,
              { backgroundColor: themeColors.bg, borderColor: themeColors.border, color: themeColors.text },
            ]}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Search..."
            value={pickerSearch}
            onChangeText={setPickerSearch}
          />
          <ScrollView style={{ maxHeight: 300 }} keyboardShouldPersistTaps="handled">
            {items.map((item) => (
              <TouchableOpacity
                key={item.id}
                disabled={Boolean(item.disabled)}
                onPress={() => onSelectItem(item)}
                style={[
                  styles.pickerItem,
                  item.selected && { backgroundColor: themeColors.primaryLight },
                  item.disabled && { opacity: 0.45 },
                ]}
              >
                <Text
                  style={[
                    styles.pickerItemText,
                    {
                      color: item.selected
                        ? themeColors.primary
                        : item.disabled
                          ? themeColors.textMuted
                          : themeColors.text,
                    },
                    item.selected && { fontWeight: '700' },
                  ]}
                >
                  {item.label}
                </Text>
                {item.selected && (
                  <Ionicons name="checkmark-circle" size={20} color={themeColors.primary} />
                )}
                {item.disabled && (
                  <Ionicons name="lock-closed-outline" size={18} color={themeColors.textMuted} />
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </TouchableOpacity>
    </View>
  );
});

const isValidNonNegRate = (str) => {
  const trimmed = String(str ?? '').trim();
  if (!trimmed || !/^\d+(\.\d{1,2})?$/.test(trimmed)) return false;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0;
};

const QuickBookingRatePreview = memo(function QuickBookingRatePreview({
  rentalUnit,
  parsedDuration,
  safeQtyNum,
  pricingRefs,
  previewUpdaterRef,
  themeColors,
}) {
  const [, setTick] = useState(0);
  previewUpdaterRef.current = () => setTick((t) => (t + 1) % 1000000);

  const trimmed = String(pricingRefs.current.rateRupees ?? '').trim();
  const num = trimmed !== '' ? Number(trimmed) : 0;
  const previewPaise =
    Number.isFinite(num) && num > 0
      ? Math.round(Math.round(num * 100) * parsedDuration * safeQtyNum)
      : 0;

  return (
    <Text
      style={{
        fontSize: 11,
        fontWeight: '700',
        color: themeColors.primary,
        marginBottom: 8,
        minHeight: 16,
      }}
    >
      {Number.isFinite(num) && num > 0
        ? `${safeQtyNum} qty × ${parsedDuration} ${rentalUnit === 'quantity' ? 'day' : rentalUnit}${parsedDuration > 1 ? 's' : ''} × ₹${trimmed} = ${formatINR(previewPaise)}`
        : ' '}
    </Text>
  );
});

const QuickBookingRateField = memo(function QuickBookingRateField({
  rentalUnit,
  parsedDuration,
  safeQtyNum,
  pricingRefs,
  rateSetterRef,
  totalUpdaterRef,
  rateError,
  onClearRateError,
  themeColors,
}) {
  const [externalRate, setExternalRate] = useState(() => pricingRefs.current.rateRupees || '');
  const previewUpdaterRef = useRef(null);
  rateSetterRef.current = (nextRate) => {
    setExternalRate(nextRate);
    previewUpdaterRef.current?.();
  };

  const handleChange = (v) => {
    pricingRefs.current.rateRupees = v;
    if (rateError) onClearRateError();
    previewUpdaterRef.current?.();
    totalUpdaterRef.current?.();
  };

  if (rentalUnit === 'fixed') {
    return (
      <View style={{ marginBottom: 4 }}>
        <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
          Load / Fixed Amount (₹)<ReqStar />
        </Text>
        <FastTextInput
          style={[
            styles.input,
            {
              backgroundColor: themeColors.card,
              borderColor: rateError ? themeColors.danger : themeColors.border,
              color: themeColors.text,
            },
          ]}
          keyboardType="decimal-pad"
          placeholder="Enter total load amount (e.g. 1500)"
          placeholderTextColor={themeColors.textMuted}
          value={externalRate}
          onChangeText={handleChange}
        />
        {!!rateError && (
          <Text style={[styles.errorText, { color: themeColors.danger }]}>{rateError}</Text>
        )}
      </View>
    );
  }

  return (
    <View style={{ marginBottom: 4 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 6,
        }}
      >
        <Text style={[styles.sectionLabel, { color: themeColors.text, marginBottom: 0 }]}>
          Rate per {rentalUnit === 'quantity' ? 'day' : rentalUnit || 'day'} (₹)<ReqStar />
        </Text>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 10,
            backgroundColor: themeColors.primaryLight,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: '800', color: themeColors.primary }}>
            Auto: {parsedDuration} {rentalUnit === 'quantity' ? 'day' : rentalUnit}
            {parsedDuration > 1 ? 's' : ''}
          </Text>
        </View>
      </View>
      <FastTextInput
        style={[
          styles.input,
          {
            backgroundColor: themeColors.card,
            borderColor: rateError ? themeColors.danger : themeColors.border,
            color: themeColors.text,
            marginBottom: 4,
          },
        ]}
        keyboardType="decimal-pad"
        value={externalRate}
        onChangeText={handleChange}
      />
      <QuickBookingRatePreview
        rentalUnit={rentalUnit}
        parsedDuration={parsedDuration}
        safeQtyNum={safeQtyNum}
        pricingRefs={pricingRefs}
        previewUpdaterRef={previewUpdaterRef}
        themeColors={themeColors}
      />
      {!!rateError && (
        <Text style={[styles.errorText, { color: themeColors.danger }]}>{rateError}</Text>
      )}
    </View>
  );
});

const QuickBookingChargesSection = memo(function QuickBookingChargesSection({
  pricingRefs,
  themeColors,
}) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, marginRight: 8 }}>
        <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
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
          defaultValue={pricingRefs.current.depositRupees || ''}
          onChangeText={(v) => {
            pricingRefs.current.depositRupees = v;
          }}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.sectionLabel, { color: themeColors.text }]}>Advance Paid (₹)</Text>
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
          defaultValue={pricingRefs.current.advanceRupees || ''}
          onChangeText={(v) => {
            pricingRefs.current.advanceRupees = v;
          }}
        />
      </View>
    </View>
  );
});

const QuickBookingEstimatedTotal = memo(function QuickBookingEstimatedTotal({
  hasCartItems,
  cartSubtotalPaise,
  parsedDuration,
  safeQtyNum,
  pricingRefs,
  totalUpdaterRef,
  themeColors,
}) {
  const [, setTick] = useState(0);
  totalUpdaterRef.current = () => setTick((t) => (t + 1) % 1000000);

  const rawRate = pricingRefs.current.rateRupees;
  const safeRateNum = isValidNonNegRate(rawRate) ? Number(String(rawRate).trim()) : 0;
  const currentItemSubtotalPaise = Math.round(
    Math.round(safeRateNum * 100) * parsedDuration * safeQtyNum
  );
  const totalPaise = hasCartItems ? cartSubtotalPaise : currentItemSubtotalPaise;

  return (
    <View style={[styles.totalBox, { backgroundColor: themeColors.primaryLight }]}>
      <Text style={[styles.totalLabel, { color: themeColors.text }]}>Estimated Total</Text>
      <Text style={[styles.totalValue, { color: themeColors.primary }]}>
        {formatINR(totalPaise)}
      </Text>
    </View>
  );
});

function QuickBookingModalBody({ onClose, onCreated, initialStartDate, pickerCloseRef }) {
  const { themeColors, business, setBusiness, can } = useAuth();
  const { showAlert } = usePopup();

  const todayYmd = useMemo(() => toYMD(new Date()), []);
  const initialDates = useMemo(() => {
    const defStart =
      initialStartDate && /^\d{4}-\d{2}-\d{2}$/.test(initialStartDate) && initialStartDate >= todayYmd
        ? initialStartDate
        : todayYmd;
    const [sy, sm, sd] = defStart.split('-').map(Number);
    return {
      start: defStart,
      end: toYMD(new Date(sy, sm - 1, sd + 1)),
    };
  }, [initialStartDate, todayYmd]);

  const [categoryList, setCategoryList] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [isQuotation, setIsQuotation] = useState(false);
  const [customAttributes, setCustomAttributes] = useState({});
  const [cartItems, setCartItems] = useState([]);
  const [useNewCustomer, setUseNewCustomer] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newIsWhatsapp, setNewIsWhatsapp] = useState(true);
  const [newTown, setNewTown] = useState('');
  const [equipmentId, setEquipmentId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [rentalUnit, setRentalUnit] = useState('day');
  const [quantity, setQuantity] = useState('1');
  const [duration, setDuration] = useState('1');
  const [startDateStr, setStartDateStr] = useState(initialDates.start);
  const [endDateStr, setEndDateStr] = useState(initialDates.end);
  const [startTimeStr, setStartTimeStr] = useState('09:00');
  const [endTimeStr, setEndTimeStr] = useState('14:00');
  const pricingRefs = useRef({
    rateRupees: '',
    depositRupees: '',
    advanceRupees: '',
  });
  const rateSetterRef = useRef(null);
  const totalUpdaterRef = useRef(null);
  const setRateFromParent = useCallback((nextRate) => {
    pricingRefs.current.rateRupees = nextRate;
    rateSetterRef.current?.(nextRate);
    totalUpdaterRef.current?.();
  }, []);
  const handleClearRateError = useCallback(() => {
    setErrors((prev) => (prev.rateRupees ? { ...prev, rateRupees: '' } : prev));
  }, []);
  const [siteLocation, setSiteLocation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [availInfo, setAvailInfo] = useState(null);
  const [errors, setErrors] = useState({});
  const [pickerType, setPickerType] = useState(null); // 'customer' | 'equipment' | 'asset' | null

  pickerCloseRef.current = pickerType ? () => setPickerType(null) : null;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get('/customers'),
      api.get('/equipment'),
      api.get('/categories').catch(() => ({ data: { categories: [] } })),
    ])
      .then(([cRes, eRes, catRes]) => {
        if (cancelled) return;
        setCategoryList(catRes.data.categories || []);
        setCustomers(cRes.data.customers || []);
        setEquipmentList(eRes.data.equipment || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c._id === customerId),
    [customers, customerId]
  );
  const selectedEquipment = useMemo(
    () => equipmentList.find((e) => e._id === equipmentId),
    [equipmentList, equipmentId]
  );
  const selectedAsset = useMemo(
    () => (selectedEquipment?.assets || []).find((a) => a._id === assetId),
    [selectedEquipment, assetId]
  );

  useEffect(() => {
    if (!equipmentId) {
      setAvailInfo(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const s = parseYMD(startDateStr) || new Date();
        const e = parseYMD(endDateStr) || new Date(s.getTime() + 86400000);
        if (rentalUnit === 'hour') {
          const sm = /^(\d{1,2}):(\d{2})$/.exec((startTimeStr || '').trim());
          const em = /^(\d{1,2}):(\d{2})$/.exec((endTimeStr || '').trim());
          if (sm) s.setHours(Math.min(23, Number(sm[1])), Math.min(59, Number(sm[2])), 0, 0);
          if (em) e.setHours(Math.min(23, Number(em[1])), Math.min(59, Number(em[2])), 0, 0);
        } else {
          s.setHours(9, 0, 0, 0);
          e.setHours(18, 0, 0, 0);
        }
        const res = await api.get(`/equipment/${equipmentId}/availability`, {
          params: {
            ...(selectedEquipment?.trackingType === 'serialized' && assetId ? { assetId } : {}),
            quantity: 1,
            startDate: s.toISOString(),
            endDate: e.toISOString(),
          },
        });
        setAvailInfo(res.data || null);
      } catch {
        setAvailInfo(null);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [equipmentId, assetId, startDateStr, endDateStr, startTimeStr, endTimeStr, rentalUnit, selectedEquipment?.trackingType]);

  const availableUnits = useMemo(() => {
    const selectedEqCategory = categoryList.find((c) => c.slug === selectedEquipment?.categorySlug);
    const rawEqUnits = (selectedEqCategory?.enabledRentalUnits || []).filter(
      (u) => u !== 'quantity' && u !== 'custom'
    );
    return Array.from(new Set(['hour', 'day', 'week', 'month', ...rawEqUnits, 'fixed'])).sort(
      (a, b) => {
        const ia = UNIT_ORDER.indexOf(a);
        const ib = UNIT_ORDER.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      }
    );
  }, [categoryList, selectedEquipment?.categorySlug]);

  const computeAutoHours = (sDate, sTime, eDate, eTime) => {
    const sd = parseYMD(sDate);
    const ed = parseYMD(eDate);
    const tm1 = /^(\d{1,2}):(\d{2})$/.exec((sTime || '').trim());
    const tm2 = /^(\d{1,2}):(\d{2})$/.exec((eTime || '').trim());
    if (!sd || !ed || !tm1 || !tm2) return null;
    const h1 = Number(tm1[1]);
    const m1 = Number(tm1[2]);
    const h2 = Number(tm2[1]);
    const m2 = Number(tm2[2]);
    if (h1 > 23 || m1 > 59 || h2 > 23 || m2 > 59) return null;
    sd.setHours(h1, m1, 0, 0);
    ed.setHours(h2, m2, 0, 0);
    const diffMs = ed.getTime() - sd.getTime();
    if (diffMs <= 0) return null;
    return String(Math.round((diffMs / 3600000) * 100) / 100);
  };

  const formatPaise = (paise) => (paise > 0 ? String(Number((paise / 100).toFixed(2))) : '');

  const getRateForUnit = (eq, unit) => {
    const unitRateMap = {
      hour: eq?.rates?.hourlyPaise,
      day: eq?.rates?.dailyPaise,
      week: eq?.rates?.weeklyPaise,
      month: eq?.rates?.monthlyPaise,
      acre: eq?.rates?.acrePaise,
      quantity: eq?.rates?.quantityPaise,
      fixed: eq?.rates?.customPaise,
      custom: eq?.rates?.customPaise,
    };
    if (unit === 'day') return unitRateMap.day || unitRateMap.quantity || 0;
    if (unit === 'quantity') return unitRateMap.quantity || unitRateMap.day || 0;
    return unitRateMap[unit] || 0;
  };

  const computeEndDateForUnit = (startYmd, unit, durVal = 1) => {
    const base = parseYMD(startYmd) || new Date();
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    const count = Math.max(1, Math.round(Number(durVal) || 1));
    if (unit === 'hour' || unit === 'fixed' || unit === 'custom') {
      return toYMD(d);
    }
    if (unit === 'week') {
      d.setDate(d.getDate() + count * 7);
      return toYMD(d);
    }
    if (unit === 'month') {
      d.setMonth(d.getMonth() + count);
      return toYMD(d);
    }
    d.setDate(d.getDate() + count);
    return toYMD(d);
  };

  const computeDurationFromDates = (sDate, eDate, unit) => {
    if (unit === 'fixed' || unit === 'custom') return '1';
    const sd = parseYMD(sDate);
    const ed = parseYMD(eDate);
    if (!sd || !ed) return '1';
    const diffDays = Math.max(1, Math.round((ed.getTime() - sd.getTime()) / 86400000));
    if (unit === 'week') {
      return String(Math.max(1, Math.round((diffDays / 7) * 10) / 10));
    }
    if (unit === 'month') {
      if (sd.getDate() === ed.getDate()) {
        const months = (ed.getFullYear() - sd.getFullYear()) * 12 + (ed.getMonth() - sd.getMonth());
        if (months >= 1) return String(months);
      }
      return String(Math.max(1, Math.round((diffDays / 30) * 10) / 10));
    }
    return String(diffDays);
  };

  const syncCartDurations = (sDate, sTime, eDate, eTime) => {
    setCartItems((prev) =>
      prev.length === 0
        ? prev
        : prev.map((it) => {
            if (it.rentalUnit === 'fixed') return it;
            if (it.rentalUnit === 'hour') {
              const hrs = computeAutoHours(sDate, sTime, eDate, eTime);
              return hrs ? { ...it, duration: Number(hrs) || it.duration } : it;
            }
            return {
              ...it,
              duration: Number(computeDurationFromDates(sDate, eDate, it.rentalUnit)) || it.duration,
            };
          })
    );
  };

  const applyRentalUnit = (unit, eq = selectedEquipment) => {
    setRentalUnit(unit);
    if (eq) {
      const ratePaise = getRateForUnit(eq, unit);
      setRateFromParent(formatPaise(ratePaise));
    }
    const baseStart = startDateStr || toYMD(new Date());
    if (unit === 'hour') {
      setEndDateStr(baseStart);
      const hrs = computeAutoHours(baseStart, startTimeStr, baseStart, endTimeStr);
      if (hrs) setDuration(hrs);
      syncCartDurations(baseStart, startTimeStr, baseStart, endTimeStr);
    } else {
      const nextEnd = computeEndDateForUnit(baseStart, unit, 1);
      setDuration('1');
      setEndDateStr(nextEnd);
      syncCartDurations(baseStart, startTimeStr, nextEnd, endTimeStr);
    }
  };

  const selectEquipment = (eq) => {
    setEquipmentId(eq._id);
    const rawUnit = eq.defaultUnit || 'day';
    const unit = rawUnit === 'quantity' ? 'day' : rawUnit === 'custom' ? 'fixed' : rawUnit;
    setRentalUnit(unit);
    const ratePaise = getRateForUnit(eq, unit);
    setRateFromParent(formatPaise(ratePaise));
    const avail =
      (eq.assets || []).find((a) => a.status === 'available') ||
      (eq.assets || []).find((a) => !['maintenance', 'inactive'].includes(a.status));
    setAssetId(avail?._id || '');
    const baseStart = startDateStr || toYMD(new Date());
    if (unit === 'hour') {
      setEndDateStr(baseStart);
      const hrs = computeAutoHours(baseStart, startTimeStr, baseStart, endTimeStr);
      if (hrs) setDuration(hrs);
    } else {
      setDuration('1');
      setEndDateStr(computeEndDateForUnit(baseStart, unit, 1));
    }
  };

  const rawDurNum = Number(duration);
  const parsedDuration =
    rentalUnit === 'fixed' ? 1 : Number.isFinite(rawDurNum) && rawDurNum > 0 ? rawDurNum : 1;
  const safeQtyNum = Math.max(1, Number.isFinite(Number(quantity)) && Number(quantity) > 0 ? Number(quantity) : 1);

  const cartSubtotalPaise = useMemo(
    () =>
      cartItems.reduce(
        (sum, it) => sum + Math.round(it.unitRatePaise * it.duration * it.quantity),
        0
      ),
    [cartItems]
  );

  const isBulkSelected = selectedEquipment?.trackingType === 'quantity';
  const alreadyInCartQty = isBulkSelected
    ? cartItems
        .filter((c) => c.trackingType !== 'serialized' && c.equipmentId === equipmentId)
        .reduce((sum, c) => sum + (Number(c.quantity) || 0), 0)
    : 0;
  const totalStockForSelected =
    selectedEquipment?.assetSummary?.total ??
    availInfo?.totalQuantity ??
    selectedEquipment?.totalQuantity ??
    0;
  const rawDateAvailQty = isBulkSelected
    ? availInfo?.available === false
      ? 0
      : availInfo?.availableQuantity ??
        selectedEquipment?.assetSummary?.available ??
        selectedEquipment?.totalQuantity ??
        0
    : 0;
  const remainingQtyToAdd = isBulkSelected ? Math.max(0, rawDateAvailQty - alreadyInCartQty) : 0;
  const isQtyIntegerValid = /^\d+$/.test(String(quantity ?? '').trim()) && Number(quantity) >= 1;
  const isBulkOverLimit = isBulkSelected && safeQtyNum > remainingQtyToAdd;

  // Keep latest date/time/unit state in a ref so DatePickerField callbacks never invalidate memo
  const dateContextRef = useRef({});
  dateContextRef.current = { startDateStr, endDateStr, startTimeStr, endTimeStr, rentalUnit };

  const handleStartTimeChange = useCallback((nextTime, nextDate) => {
    const ctx = dateContextRef.current;
    setStartTimeStr(nextTime);
    const sDate = nextDate || ctx.startDateStr;
    const hrs = computeAutoHours(sDate, nextTime, ctx.endDateStr, ctx.endTimeStr);
    if (hrs) setDuration(hrs);
    syncCartDurations(sDate, nextTime, ctx.endDateStr, ctx.endTimeStr);
  }, []);

  const handleStartDateChange = useCallback((v) => {
    const ctx = dateContextRef.current;
    setErrors((prev) => (prev.startDate ? { ...prev, startDate: '' } : prev));
    setStartDateStr(v);
    const nextEnd = ctx.endDateStr && v > ctx.endDateStr ? v : ctx.endDateStr;
    if (ctx.endDateStr && v > ctx.endDateStr) setEndDateStr(v);
    if (ctx.rentalUnit === 'hour') {
      const hrs = computeAutoHours(v, ctx.startTimeStr, nextEnd, ctx.endTimeStr);
      if (hrs) setDuration(hrs);
    } else {
      setDuration(computeDurationFromDates(v, nextEnd, ctx.rentalUnit));
    }
    syncCartDurations(v, ctx.startTimeStr, nextEnd, ctx.endTimeStr);
  }, []);

  const handleEndTimeChange = useCallback((nextTime, nextDate) => {
    const ctx = dateContextRef.current;
    setEndTimeStr(nextTime);
    const eDate = nextDate || ctx.endDateStr;
    const hrs = computeAutoHours(ctx.startDateStr, ctx.startTimeStr, eDate, nextTime);
    if (hrs) setDuration(hrs);
    syncCartDurations(ctx.startDateStr, ctx.startTimeStr, eDate, nextTime);
  }, []);

  const handleEndDateChange = useCallback((v) => {
    const ctx = dateContextRef.current;
    setErrors((prev) => (prev.endDate ? { ...prev, endDate: '' } : prev));
    setEndDateStr(v);
    if (ctx.rentalUnit === 'hour') {
      const hrs = computeAutoHours(ctx.startDateStr, ctx.startTimeStr, v, ctx.endTimeStr);
      if (hrs) setDuration(hrs);
    } else {
      setDuration(computeDurationFromDates(ctx.startDateStr, v, ctx.rentalUnit));
    }
    syncCartDurations(ctx.startDateStr, ctx.startTimeStr, v, ctx.endTimeStr);
  }, []);

  const handleAddItemToCart = () => {
    flushAllFastInputs();
    const errs = {};
    if (!equipmentId) errs.equipmentId = 'Please select equipment';
    if (selectedEquipment?.trackingType === 'serialized' && !assetId) {
      errs.assetId = 'Please select a physical machine';
    }
    if (isBulkSelected && !isQtyIntegerValid) {
      errs.quantity = 'Enter a whole number quantity (1 or more)';
    }
    const currentRateStr = pricingRefs.current.rateRupees;
    if (!isValidNonNegRate(currentRateStr)) errs.rateRupees = 'Enter a valid rate (0 or more)';
    if (Object.keys(errs).length > 0) {
      setErrors((prev) => ({ ...prev, ...errs }));
      return;
    }

    if (
      selectedEquipment?.trackingType === 'serialized' &&
      cartItems.some((c) => c.assetId && c.assetId === assetId)
    ) {
      showAlert({
        title: 'Already Added',
        message: 'This machine is already in the booking list',
        type: 'info',
      });
      return;
    }

    const parsedQty = Math.floor(Number(quantity));
    if (isBulkSelected && parsedQty > remainingQtyToAdd) {
      showAlert({
        title: remainingQtyToAdd <= 0 ? 'No More Stock Available' : 'Exceeds Available Stock',
        message:
          remainingQtyToAdd <= 0
            ? alreadyInCartQty > 0
              ? `All ${rawDateAvailQty} available unit(s) of ${selectedEquipment?.name || 'item'} are already added in this booking.`
              : `No units of ${selectedEquipment?.name || 'item'} are available for the selected dates.`
            : `Only ${remainingQtyToAdd} of ${rawDateAvailQty} unit(s) of ${selectedEquipment?.name || 'item'} remaining${alreadyInCartQty > 0 ? ` (${alreadyInCartQty} already in this booking)` : ''}.`,
        type: 'error',
      });
      setErrors((prev) => ({
        ...prev,
        quantity: remainingQtyToAdd <= 0 ? 'No stock remaining' : `Max ${remainingQtyToAdd} allowed`,
      }));
      return;
    }

    const nextUnit = rentalUnit || 'day';
    const nextUnitRatePaise = Math.round(Number(String(pricingRefs.current.rateRupees).trim()) * 100);
    setCartItems((prev) => {
      if (isBulkSelected) {
        const matchIdx = prev.findIndex(
          (c) =>
            c.trackingType !== 'serialized' &&
            c.equipmentId === equipmentId &&
            c.rentalUnit === nextUnit &&
            c.duration === parsedDuration &&
            c.unitRatePaise === nextUnitRatePaise
        );
        if (matchIdx !== -1) {
          return prev.map((c, idx) =>
            idx === matchIdx ? { ...c, quantity: c.quantity + parsedQty } : c
          );
        }
      }
      return [
        ...prev,
        {
          equipmentId,
          equipmentName: selectedEquipment?.name || 'Equipment',
          trackingType: selectedEquipment?.trackingType || 'serialized',
          assetId: selectedEquipment?.trackingType === 'serialized' ? assetId : null,
          assetCode: selectedAsset?.assetCode || '',
          quantity: isBulkSelected ? parsedQty : safeQtyNum,
          rentalUnit: nextUnit,
          duration: parsedDuration,
          unitRatePaise: nextUnitRatePaise,
        },
      ];
    });
    setQuantity('1');
    setErrors((prev) => ({ ...prev, equipmentId: '', assetId: '', quantity: '' }));
  };

  const validate = () => {
    const errs = {};
    if (useNewCustomer) {
      if (!newName.trim() || newName.trim().length < 2) errs.newName = 'Customer name is compulsory';
      if (newPhone.trim() && !isValidIndianPhone(newPhone)) {
        errs.newPhone = 'Enter valid 10-digit Indian mobile (starts with 6-9)';
      }
    } else if (!customerId) {
      errs.customerId = 'Please select an existing customer';
    }
    if (cartItems.length === 0) {
      if (!equipmentId) errs.equipmentId = 'Please select equipment';
      if (selectedEquipment?.trackingType === 'serialized' && !assetId) {
        errs.assetId = 'Please select a physical machine';
      }
      if (isBulkSelected && !isQtyIntegerValid) {
        errs.quantity = 'Enter a whole number quantity (1 or more)';
      } else if (isBulkSelected && Number(quantity) > remainingQtyToAdd) {
        errs.quantity = `Only ${remainingQtyToAdd} unit(s) available for selected dates`;
      }
      if (!isValidNonNegRate(pricingRefs.current.rateRupees)) {
        errs.rateRupees = 'Enter a valid rate (0 or more)';
      }
    }
    const parsedStart = parseYMD(startDateStr);
    const parsedEnd = parseYMD(endDateStr);
    if (!parsedStart) errs.startDate = 'Use YYYY-MM-DD';
    if (!parsedEnd) errs.endDate = 'Use YYYY-MM-DD';
    if (parsedStart && parsedEnd && parsedEnd < parsedStart) {
      errs.endDate = 'End date cannot be before start';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const applyDatePreset = (offsetDays, spanDays) => {
    const base = new Date();
    base.setDate(base.getDate() + offsetDays);
    const end = new Date(base);
    end.setDate(end.getDate() + spanDays);
    const sYmd = toYMD(base);
    const eYmd = toYMD(end);
    setStartDateStr(sYmd);
    setEndDateStr(eYmd);
    if (rentalUnit === 'hour') {
      const hrs = computeAutoHours(sYmd, startTimeStr, eYmd, endTimeStr);
      if (hrs) setDuration(hrs);
    } else {
      setDuration(computeDurationFromDates(sYmd, eYmd, rentalUnit));
    }
    syncCartDurations(sYmd, startTimeStr, eYmd, endTimeStr);
    setErrors((prev) => ({ ...prev, startDate: '', endDate: '' }));
  };

  const handleSubmit = async () => {
    flushAllFastInputs();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const start = parseYMD(startDateStr) || new Date();
      const sMatch = /^(\d{1,2}):(\d{2})$/.exec((startTimeStr || '').trim());
      if (rentalUnit === 'hour' && sMatch) {
        start.setHours(Math.min(23, Number(sMatch[1])), Math.min(59, Number(sMatch[2])), 0, 0);
      } else {
        start.setHours(9, 0, 0, 0);
      }
      const end = parseYMD(endDateStr) || new Date(start.getTime() + 86400000);
      const eMatch = /^(\d{1,2}):(\d{2})$/.exec((endTimeStr || '').trim());
      if (rentalUnit === 'hour' && eMatch) {
        end.setHours(Math.min(23, Number(eMatch[1])), Math.min(59, Number(eMatch[2])), 0, 0);
      } else {
        end.setHours(18, 0, 0, 0);
      }
      const currentRateStr = pricingRefs.current.rateRupees;
      const safeRateNum = isValidNonNegRate(currentRateStr) ? Number(String(currentRateStr).trim()) : 0;
      const rawDeposit = pricingRefs.current.depositRupees;
      const rawAdvance = pricingRefs.current.advanceRupees;

      const itemsPayload =
        cartItems.length > 0
          ? cartItems.map((it) => ({
              equipmentId: it.equipmentId,
              assetId: it.assetId || null,
              quantity: it.quantity,
              rentalUnit: it.rentalUnit,
              duration: it.duration,
              unitRatePaise: it.unitRatePaise,
            }))
          : [
              {
                equipmentId,
                assetId: selectedEquipment?.trackingType === 'serialized' ? assetId : null,
                quantity: safeQtyNum,
                rentalUnit: rentalUnit || 'day',
                duration: parsedDuration,
                unitRatePaise: Math.round(safeRateNum * 100),
              },
            ];

      const cleanedCustomAttrs = Object.fromEntries(
        Object.entries(customAttributes || {}).filter(([, v]) => String(v ?? '').trim() !== '')
      );
      const res = await api.post('/bookings', {
        ...(useNewCustomer
          ? {
              newCustomer: {
                name: newName.trim(),
                phone: newPhone.trim(),
                isWhatsappNumber: newPhone.trim() ? newIsWhatsapp : false,
                town: newTown.trim(),
              },
            }
          : { customerId }),
        items: itemsPayload,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        siteLocation: siteLocation || cleanedCustomAttrs.site_location || '',
        taxPaise: 0,
        securityDepositPaise:
          Number.isFinite(Number(rawDeposit)) && Number(rawDeposit) > 0
            ? Math.round(Number(rawDeposit) * 100)
            : 0,
        advancePaidPaise:
          Number.isFinite(Number(rawAdvance)) && Number(rawAdvance) > 0
            ? Math.round(Number(rawAdvance) * 100)
            : 0,
        isQuotation,
        customAttributes: cleanedCustomAttrs,
      });
      await scheduleBookingReminders(res.data?.booking);
      onCreated?.();
      onClose();
    } catch (err) {
      showAlert({
        title: 'Booking Error',
        message: err.response?.data?.error || 'Could not create booking',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleNewCustomer = useCallback((v) => {
    setErrors({});
    setUseNewCustomer(v);
  }, []);
  const handleNewNameChange = useCallback((v) => {
    setErrors((prev) => (prev.newName ? { ...prev, newName: '' } : prev));
    setNewName(v);
  }, []);
  const handleNewPhoneChange = useCallback((v) => {
    setErrors((prev) => (prev.newPhone ? { ...prev, newPhone: '' } : prev));
    setNewPhone(v);
  }, []);
  const handleToggleWhatsapp = useCallback(() => setNewIsWhatsapp((v) => !v), []);
  const handleOpenCustomerPicker = useCallback(() => setPickerType('customer'), []);
  const handleOpenEquipmentPicker = useCallback(() => setPickerType('equipment'), []);
  const handleOpenAssetPicker = useCallback(() => setPickerType('asset'), []);
  const handleClosePicker = useCallback(() => setPickerType(null), []);

  const handleSelectPickerItem = useCallback((item) => {
    if (pickerType === 'customer') {
      setCustomerId(item.id);
      setErrors((prev) => (prev.customerId ? { ...prev, customerId: '' } : prev));
    } else if (pickerType === 'equipment') {
      selectEquipment(item.raw);
      setErrors((prev) => ({ ...prev, equipmentId: '', assetId: '' }));
    } else if (pickerType === 'asset') {
      setAssetId(item.id);
      setErrors((prev) => (prev.assetId ? { ...prev, assetId: '' } : prev));
    }
    setPickerType(null);
  }, [pickerType]);

  const handleEditCartItem = useCallback((it, idx) => {
    setEquipmentId(it.equipmentId);
    setAssetId(it.assetId || '');
    setRentalUnit(it.rentalUnit || 'day');
    setQuantity(String(it.quantity || 1));
    setDuration(String(it.duration || 1));
    setRateFromParent(
      it.unitRatePaise !== undefined && it.unitRatePaise !== null
        ? String(Number((it.unitRatePaise / 100).toFixed(2)))
        : ''
    );
    setCartItems((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const handleRemoveCartItem = useCallback((idx) => {
    setCartItems((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const canManageSettings = can('settings.manage');

  return (
    <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <Text style={[styles.title, { color: themeColors.text }]}>Fast Booking</Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <QuickBookingCustomerSection
          useNewCustomer={useNewCustomer}
          onToggleNewCustomer={handleToggleNewCustomer}
          newName={newName}
          onChangeNewName={handleNewNameChange}
          newPhone={newPhone}
          onChangeNewPhone={handleNewPhoneChange}
          newIsWhatsapp={newIsWhatsapp}
          onToggleWhatsapp={handleToggleWhatsapp}
          newTown={newTown}
          onChangeNewTown={setNewTown}
          selectedCustomer={selectedCustomer}
          onOpenCustomerPicker={handleOpenCustomerPicker}
          newNameError={errors.newName}
          newPhoneError={errors.newPhone}
          customerIdError={errors.customerId}
          themeColors={themeColors}
        />

        <DropdownField
          label="Select Equipment *"
          valueLabel={selectedEquipment?.name || ''}
          placeholder="Choose equipment..."
          onPress={handleOpenEquipmentPicker}
          error={errors.equipmentId}
          themeColors={themeColors}
        />

        {selectedEquipment?.trackingType === 'serialized' ? (
          <DropdownField
            label="Select Machine / Asset *"
            valueLabel={selectedAsset ? `${selectedAsset.assetCode} (${selectedAsset.status})` : ''}
            placeholder="Choose machine..."
            onPress={handleOpenAssetPicker}
            error={errors.assetId}
            themeColors={themeColors}
          />
        ) : selectedEquipment ? (
          <>
            <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
              Quantity<ReqStar />
            </Text>
            <FastTextInput
              style={[
                styles.input,
                {
                  backgroundColor: themeColors.card,
                  borderColor: errors.quantity || isBulkOverLimit ? themeColors.danger : themeColors.border,
                  color: themeColors.text,
                },
              ]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="Quantity"
              keyboardType="number-pad"
              value={quantity}
              onChangeText={(v) => {
                if (errors.quantity) setErrors((prev) => ({ ...prev, quantity: '' }));
                setQuantity(v);
              }}
            />
            {!!errors.quantity && (
              <Text style={[styles.errorText, { color: themeColors.danger }]}>{errors.quantity}</Text>
            )}
          </>
        ) : null}

        <QuickBookingAvailabilityBanner
          selectedEquipment={selectedEquipment}
          availInfo={availInfo}
          isBulkSelected={isBulkSelected}
          isBulkOverLimit={isBulkOverLimit}
          remainingQtyToAdd={remainingQtyToAdd}
          totalStockForSelected={totalStockForSelected}
          alreadyInCartQty={alreadyInCartQty}
          themeColors={themeColors}
        />

        {!!selectedEquipment && availableUnits.length > 1 && (
          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.sectionLabel, { color: themeColors.text, marginBottom: 8 }]}>
              Rental Unit
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {availableUnits.map((u) => {
                const active = rentalUnit === u;
                return (
                  <TouchableOpacity
                    key={u}
                    onPress={() => applyRentalUnit(u)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: 20,
                      borderWidth: 1.5,
                      backgroundColor: active ? themeColors.primary : themeColors.card,
                      borderColor: active ? themeColors.primary : themeColors.border,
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
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {!!selectedEquipment && (
          <QuickBookingRateField
            rentalUnit={rentalUnit}
            parsedDuration={parsedDuration}
            safeQtyNum={safeQtyNum}
            pricingRefs={pricingRefs}
            rateSetterRef={rateSetterRef}
            totalUpdaterRef={totalUpdaterRef}
            rateError={errors.rateRupees}
            onClearRateError={handleClearRateError}
            themeColors={themeColors}
          />
        )}

        {!!selectedEquipment && (
          <TouchableOpacity
            onPress={handleAddItemToCart}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 11,
              borderRadius: 12,
              borderWidth: 1.5,
              borderColor: themeColors.primary,
              backgroundColor: themeColors.primaryLight,
              marginBottom: 14,
            }}
          >
            <Ionicons name="add-circle-outline" size={18} color={themeColors.primary} />
            <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13, marginLeft: 6 }}>
              Add Item to Booking ({cartItems.length} added)
            </Text>
          </TouchableOpacity>
        )}

        <QuickBookingCartList
          cartItems={cartItems}
          onEditItem={handleEditCartItem}
          onRemoveItem={handleRemoveCartItem}
          themeColors={themeColors}
        />

        <View style={styles.row}>
          <DatePickerField
            style={{ flex: 1, marginRight: 8 }}
            label={rentalUnit === 'hour' ? 'Start Date & Time *' : 'Start Date *'}
            value={startDateStr}
            minDate={todayYmd}
            showTime={rentalUnit === 'hour'}
            timeValue={startTimeStr}
            onTimeChange={handleStartTimeChange}
            onChange={handleStartDateChange}
            error={errors.startDate}
            themeColors={themeColors}
          />
          <DatePickerField
            style={{ flex: 1 }}
            label={rentalUnit === 'hour' ? 'End Date & Time *' : 'End Date *'}
            value={endDateStr}
            minDate={startDateStr || todayYmd}
            showTime={rentalUnit === 'hour'}
            timeValue={endTimeStr}
            onTimeChange={handleEndTimeChange}
            onChange={handleEndDateChange}
            error={errors.endDate}
            themeColors={themeColors}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {[
            { label: 'Today (1d)', offset: 0, span: 1 },
            { label: 'Tomorrow', offset: 1, span: 1 },
            { label: '+3 Days', offset: 0, span: 3 },
            { label: '+7 Days', offset: 0, span: 7 },
          ].map((p) => (
            <TouchableOpacity
              key={p.label}
              onPress={() => applyDatePreset(p.offset, p.span)}
              style={[
                styles.presetChip,
                { backgroundColor: themeColors.primaryLight, borderColor: themeColors.primary },
              ]}
            >
              <Text style={[styles.presetText, { color: themeColors.primary }]}>{p.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <QuickBookingChargesSection
          pricingRefs={pricingRefs}
          themeColors={themeColors}
        />

        <QuickBookingCustomFields
          categoryList={categoryList}
          selectedCategorySlug={selectedEquipment?.categorySlug}
          business={business}
          setBusiness={setBusiness}
          canManageSettings={canManageSettings}
          showAlert={showAlert}
          customAttributes={customAttributes}
          setCustomAttributes={setCustomAttributes}
          themeColors={themeColors}
        />

        <TouchableOpacity
          onPress={() => setIsQuotation((v) => !v)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: isQuotation ? themeColors.primary : themeColors.border,
            backgroundColor: isQuotation ? themeColors.primaryLight : themeColors.card,
            marginBottom: 12,
          }}
        >
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.text }}>
              Save as Quotation
            </Text>
            <Text style={{ fontSize: 11, color: themeColors.textMuted }}>
              Estimate only — does not reserve equipment stock
            </Text>
          </View>
          <Ionicons
            name={isQuotation ? 'checkbox' : 'square-outline'}
            size={22}
            color={isQuotation ? themeColors.primary : themeColors.textMuted}
          />
        </TouchableOpacity>

        <QuickBookingEstimatedTotal
          hasCartItems={cartItems.length > 0}
          cartSubtotalPaise={cartSubtotalPaise}
          parsedDuration={parsedDuration}
          safeQtyNum={safeQtyNum}
          pricingRefs={pricingRefs}
          totalUpdaterRef={totalUpdaterRef}
          themeColors={themeColors}
        />

        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: themeColors.primary }]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          <Text style={styles.submitText}>
            {submitting ? 'Saving...' : isQuotation ? 'Save Quotation' : 'Confirm Booking'}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <QuickBookingPickerOverlay
        pickerType={pickerType}
        customers={customers}
        equipmentList={equipmentList}
        selectedEquipment={selectedEquipment}
        customerId={customerId}
        equipmentId={equipmentId}
        assetId={assetId}
        onSelectItem={handleSelectPickerItem}
        onClose={handleClosePicker}
        themeColors={themeColors}
      />
    </View>
  );
}

export const QuickBookingModal = memo(function QuickBookingModal({
  visible,
  onClose,
  onCreated,
  initialStartDate,
}) {
  const pickerCloseRef = useRef(null);

  const handleRequestClose = useCallback(() => {
    if (pickerCloseRef.current) {
      pickerCloseRef.current();
      return;
    }
    onClose?.();
  }, [onClose]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleRequestClose}
    >
      {visible ? (
        <QuickBookingModalBody
          onClose={onClose}
          onCreated={onCreated}
          initialStartDate={initialStartDate}
          pickerCloseRef={pickerCloseRef}
        />
      ) : null}
    </Modal>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: '800' },
  body: { padding: 18, paddingBottom: 40 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  label: { fontSize: 14, fontWeight: '600' },
  sectionLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  dropdownBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  dropdownText: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: 8 },
  errorText: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  row: { flexDirection: 'row' },
  totalBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 14,
    marginTop: 4,
    marginBottom: 16,
  },
  totalLabel: { fontSize: 15, fontWeight: '700' },
  totalValue: { fontSize: 20, fontWeight: '800' },
  submitBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 22,
  },
  pickerModal: {
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
  },
  pickerTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10 },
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
  pickerItemText: { fontSize: 14, flex: 1 },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    marginRight: 8,
  },
  presetText: { fontSize: 12, fontWeight: '700' },
});
