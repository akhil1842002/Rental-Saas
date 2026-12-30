import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api/client';
import { colors, shadow } from '../theme';
import { isValidIndianPhone, sanitizeIndianPhone } from '../utils/format';
import { DatePickerField, toYMD } from './DatePickerField';
import { FastTextInput, flushAllFastInputs } from './FastInput';
import { ReqStar } from './ReqStar';

const PERM_LABELS = {
  'dashboard.view': 'Dashboard',
  'reports.view': 'Reports',
  'equipment.view': 'View Equipment',
  'equipment.create': 'Add Equipment',
  'equipment.edit': 'Edit Equipment',
  'equipment.archive': 'Delete Equipment',
  'assets.view': 'View Assets',
  'assets.manage': 'Manage Assets',
  'customers.view': 'View Customers',
  'customers.create': 'Add Customers',
  'customers.edit': 'Edit Customers',
  'customers.delete': 'Delete Customers',
  'bookings.view': 'View Bookings',
  'bookings.create': 'Create Bookings',
  'bookings.edit': 'Edit Bookings',
  'bookings.confirm': 'Confirm Quotes',
  'bookings.cancel': 'Cancel Bookings',
  'dispatch.manage': 'Dispatch',
  'returns.manage': 'Returns',
  'maintenance.view': 'View Maintenance',
  'maintenance.manage': 'Manage Maintenance',
  'expenses.view': 'View Expenses',
  'expenses.manage': 'Manage Expenses',
  'invoices.view': 'View Invoices',
  'invoices.create': 'Create Invoices',
  'payments.view': 'View Payments',
  'payments.record': 'Record Payments',
  'employees.view': 'View Staff',
  'employees.manage': 'Manage Staff',
  'attendance.view': 'View Attendance',
  'attendance.manage': 'Manage Attendance',
  'roles.view': 'View Roles',
  'roles.manage': 'Manage Roles',
  'branches.view': 'View Branches',
  'branches.manage': 'Manage Branches',
  'support.view': 'View Support',
  'support.manage': 'Manage Support',
  'subscription.view': 'View Subscription',
  'subscription.manage': 'Manage Subscription',
  'settings.view': 'View Settings',
  'settings.manage': 'Manage Settings',
};

const PERM_GROUPS = [
  {
    group: 'Dashboard & Reports',
    items: [
      { key: 'dashboard.view', label: 'Dashboard' },
      { key: 'reports.view', label: 'Reports' },
    ],
  },
  {
    group: 'Equipment & Assets',
    items: [
      { key: 'equipment.view', label: 'View Equipment' },
      { key: 'equipment.create', label: 'Add Equipment' },
      { key: 'equipment.edit', label: 'Edit Equipment' },
      { key: 'equipment.archive', label: 'Delete Equipment' },
      { key: 'assets.view', label: 'View Assets' },
      { key: 'assets.manage', label: 'Manage Assets' },
    ],
  },
  {
    group: 'Customers',
    items: [
      { key: 'customers.view', label: 'View Customers' },
      { key: 'customers.create', label: 'Add Customers' },
      { key: 'customers.edit', label: 'Edit Customers' },
      { key: 'customers.delete', label: 'Delete Customers' },
    ],
  },
  {
    group: 'Bookings & Operations',
    items: [
      { key: 'bookings.view', label: 'View Bookings' },
      { key: 'bookings.create', label: 'Create Bookings' },
      { key: 'bookings.edit', label: 'Edit Bookings' },
      { key: 'bookings.confirm', label: 'Confirm Quotes' },
      { key: 'bookings.cancel', label: 'Cancel Bookings' },
      { key: 'dispatch.manage', label: 'Dispatch' },
      { key: 'returns.manage', label: 'Returns' },
    ],
  },
  {
    group: 'Maintenance & Expenses',
    items: [
      { key: 'maintenance.view', label: 'View Maintenance' },
      { key: 'maintenance.manage', label: 'Manage Maintenance' },
      { key: 'expenses.view', label: 'View Expenses' },
      { key: 'expenses.manage', label: 'Manage Expenses' },
    ],
  },
  {
    group: 'Invoices & Payments',
    items: [
      { key: 'invoices.view', label: 'View Invoices' },
      { key: 'invoices.create', label: 'Create Invoices' },
      { key: 'payments.view', label: 'View Payments' },
      { key: 'payments.record', label: 'Record Payments' },
    ],
  },
  {
    group: 'Team, Branches & Support',
    items: [
      { key: 'employees.view', label: 'View Staff' },
      { key: 'employees.manage', label: 'Manage Staff' },
      { key: 'attendance.view', label: 'View Attendance' },
      { key: 'attendance.manage', label: 'Manage Attendance' },
      { key: 'roles.view', label: 'View Roles' },
      { key: 'roles.manage', label: 'Manage Roles' },
      { key: 'branches.view', label: 'View Branches' },
      { key: 'branches.manage', label: 'Manage Branches' },
      { key: 'support.view', label: 'View Support' },
      { key: 'support.manage', label: 'Manage Support' },
    ],
  },
  {
    group: 'Settings & Subscription',
    items: [
      { key: 'subscription.view', label: 'View Subscription' },
      { key: 'subscription.manage', label: 'Manage Subscription' },
      { key: 'settings.view', label: 'View Settings' },
      { key: 'settings.manage', label: 'Manage Settings' },
    ],
  },
];

const ALL_PERM_KEYS = PERM_GROUPS.flatMap((g) => g.items.map((i) => i.key));

const ROLE_PRESETS = [
  {
    label: 'Field / Driver',
    keys: [
      'dashboard.view',
      'bookings.view',
      'dispatch.manage',
      'returns.manage',
      'customers.view',
      'expenses.view',
    ],
  },
  {
    label: 'Front Desk / Billing',
    keys: [
      'dashboard.view',
      'bookings.view',
      'bookings.create',
      'bookings.edit',
      'bookings.confirm',
      'customers.view',
      'customers.create',
      'customers.edit',
      'invoices.view',
      'invoices.create',
      'payments.view',
      'payments.record',
    ],
  },
  {
    label: 'Yard Manager',
    keys: [
      'dashboard.view',
      'equipment.view',
      'equipment.create',
      'equipment.edit',
      'assets.view',
      'assets.manage',
      'bookings.view',
      'bookings.create',
      'bookings.edit',
      'bookings.confirm',
      'dispatch.manage',
      'returns.manage',
      'maintenance.view',
      'maintenance.manage',
      'expenses.view',
      'expenses.manage',
      'customers.view',
      'customers.create',
      'employees.view',
      'attendance.view',
      'attendance.manage',
    ],
  },
  { label: 'Full Access', keys: ALL_PERM_KEYS },
];

// 1. Expense Form Modal
function ExpenseFormModalBody({ initialExpense, onClose, onSaved, showAlert, themeColors }) {
  const [expForm, setExpForm] = useState(() => ({
    _editId: initialExpense._editId || null,
    category: initialExpense.category || 'fuel',
    title: initialExpense.title || '',
    amountRupees: initialExpense.amountRupees || '',
    expenseDate: initialExpense.expenseDate || toYMD(new Date()),
    notes: initialExpense.notes || '',
  }));
  const [expSaving, setExpSaving] = useState(false);

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const handleSave = async () => {
    flushAllFastInputs();
    if (expSaving) return;
    const title = expForm.title.trim();
    const amt = Number(expForm.amountRupees || 0);
    if (title.length < 2) {
      showAlert({
        title: 'Title Required',
        message: 'Enter an expense title (at least 2 characters).',
        type: 'error',
      });
      return;
    }
    if (!amt || amt <= 0) {
      showAlert({
        title: 'Amount Required',
        message: 'Enter a valid expense amount greater than 0.',
        type: 'error',
      });
      return;
    }
    setExpSaving(true);
    try {
      const payload = {
        category: expForm.category,
        title,
        amountPaise: Math.round(amt * 100),
        expenseDate: expForm.expenseDate
          ? new Date(`${expForm.expenseDate}T12:00:00`).toISOString()
          : new Date().toISOString(),
        notes: expForm.notes.trim(),
        ...(expForm._editId && expForm.category !== 'staff' ? { staffId: null, staffName: '' } : {}),
      };
      if (expForm._editId) {
        await api.patch(`/expenses/${expForm._editId}`, payload);
      } else {
        await api.post('/expenses', payload);
      }
      onClose();
      onSaved?.();
    } catch (err) {
      showAlert({
        title: 'Failed',
        message: err.response?.data?.error || 'Could not save expense',
        type: 'error',
      });
    } finally {
      setExpSaving(false);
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
          {expForm._editId ? 'Edit Expense' : 'Add Expense'}
        </Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.label, { color: themeColors.textMuted }]}>
          Category<ReqStar />
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          {[
            { key: 'fuel', label: 'Fuel / Petrol' },
            { key: 'staff', label: 'Staff Payout' },
            { key: 'transport', label: 'Transport' },
            { key: 'food', label: 'Food' },
            { key: 'spares', label: 'Spare Parts' },
            { key: 'shop', label: 'Shop / EB' },
            { key: 'other', label: 'Other' },
          ].map((c) => {
            const active = expForm.category === c.key;
            return (
              <TouchableOpacity
                key={c.key}
                onPress={() => setExpForm((p) => ({ ...p, category: c.key }))}
                style={[
                  styles.pill,
                  {
                    backgroundColor: themeColors.card,
                    borderColor: themeColors.border,
                    marginRight: 0,
                  },
                  active && { backgroundColor: '#EA580C', borderColor: '#EA580C' },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    { color: themeColors.text },
                    active && styles.pillTextActive,
                  ]}
                >
                  {c.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={[styles.label, { color: themeColors.textMuted }]}>
          Title / Description<ReqStar />
        </Text>
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="e.g. Petrol for Delivery Van"
          value={expForm.title}
          onChangeText={(v) => setExpForm((p) => ({ ...p, title: v }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>
          Amount (₹)<ReqStar />
        </Text>
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="e.g. 500"
          keyboardType="decimal-pad"
          value={expForm.amountRupees}
          onChangeText={(v) => setExpForm((p) => ({ ...p, amountRupees: v }))}
        />
        <DatePickerField
          label="Expense Date *"
          value={expForm.expenseDate}
          onChange={(v) => setExpForm((p) => ({ ...p, expenseDate: v }))}
          themeColors={themeColors}
        />
        <Text style={[styles.label, { color: themeColors.textMuted, marginTop: 10 }]}>
          Notes (optional)
        </Text>
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="Any extra details"
          value={expForm.notes}
          onChangeText={(v) => setExpForm((p) => ({ ...p, notes: v }))}
        />
        <TouchableOpacity
          disabled={expSaving}
          style={[
            styles.primaryBtn,
            { backgroundColor: '#EA580C', marginTop: 10, opacity: expSaving ? 0.6 : 1 },
          ]}
          onPress={handleSave}
        >
          <Text style={styles.primaryBtnText}>
            {expSaving ? 'Saving...' : expForm._editId ? 'Update Expense' : 'Save Expense'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const ExpenseFormModal = memo(function ExpenseFormModal({
  initialExpense,
  onClose,
  onSaved,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={!!initialExpense}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {initialExpense ? (
        <ExpenseFormModalBody
          initialExpense={initialExpense}
          onClose={onClose}
          onSaved={onSaved}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

// 2. Business Edit Modal
function BusinessEditModalBody({
  business,
  user,
  isOwner,
  setBusiness,
  setUser,
  onClose,
  showAlert,
  themeColors,
}) {
  const [bizForm, setBizForm] = useState(() => ({
    name: business?.name || '',
    phone: business?.phone || '',
    email: business?.email || (isOwner ? user?.email || '' : ''),
    isWhatsappNumber: user?.isWhatsappNumber !== false,
    address: business?.address || '',
    town: business?.town || '',
    district: business?.district || '',
    pinCode: business?.pinCode || '',
    gstin: business?.gstin || '',
  }));
  const [bizSaving, setBizSaving] = useState(false);

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const handleSave = async () => {
    flushAllFastInputs();
    if (bizSaving) return;
    const trimmedName = bizForm.name.trim();
    const trimmedPhone = sanitizeIndianPhone(bizForm.phone);
    const trimmedEmail = (bizForm.email || '').trim().toLowerCase();
    if (!trimmedName || trimmedName.length < 2) {
      showAlert({
        title: 'Company Name Required',
        message: 'Please enter a company name (at least 2 characters).',
        type: 'error',
      });
      return;
    }
    if (!isValidIndianPhone(trimmedPhone)) {
      showAlert({
        title: 'Invalid Phone Number',
        message: 'Please enter a valid 10-digit Indian mobile number (starts with 6-9).',
        type: 'error',
      });
      return;
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showAlert({
        title: 'Invalid Email',
        message: 'Please enter a valid email address.',
        type: 'error',
      });
      return;
    }
    setBizSaving(true);
    try {
      const payload = {
        name: trimmedName,
        phone: trimmedPhone,
        email: trimmedEmail,
        ...(isOwner ? { isWhatsappNumber: !!bizForm.isWhatsappNumber } : {}),
        address: bizForm.address.trim(),
        town: bizForm.town.trim(),
        district: bizForm.district.trim(),
        pinCode: bizForm.pinCode.trim(),
        gstin: bizForm.gstin.trim().toUpperCase(),
      };
      const res = await api.patch('/business/settings', payload);
      if (res.data?.business) setBusiness(res.data.business);
      if (res.data?.user) setUser(res.data.user);
      onClose();
    } catch (err) {
      showAlert({
        title: 'Update Failed',
        message: err.response?.data?.error || 'Could not update company details',
        type: 'error',
      });
    } finally {
      setBizSaving(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
      <View
        style={[
          styles.modalHeader,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>Company Details</Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={24} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: themeColors.textMuted, fontSize: 12, marginBottom: 12 }}>
          Required fields are marked with *. Address and GSTIN are optional.
        </Text>
        <Text style={[styles.label, { color: themeColors.textMuted }]}>
          Company Name<ReqStar />
        </Text>
        <FastTextInput
          style={inputStyle}
          placeholder="e.g. Sri Murugan Rentals"
          placeholderTextColor={themeColors.textMuted}
          value={bizForm.name}
          onChangeText={(v) => setBizForm((p) => ({ ...p, name: v }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>
          Company Phone Number<ReqStar />
        </Text>
        <FastTextInput
          style={inputStyle}
          placeholder="e.g. 9876543210"
          placeholderTextColor={themeColors.textMuted}
          keyboardType="phone-pad"
          maxLength={14}
          value={bizForm.phone}
          onChangeText={(v) => setBizForm((p) => ({ ...p, phone: v }))}
          onBlur={(e) => {
            const raw = e?.nativeEvent?.text ?? bizForm.phone;
            const cleaned = sanitizeIndianPhone(raw);
            if (cleaned !== raw) setBizForm((p) => ({ ...p, phone: cleaned }));
          }}
        />
        {isOwner && (
          <TouchableOpacity
            onPress={() => setBizForm((p) => ({ ...p, isWhatsappNumber: !p.isWhatsappNumber }))}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingVertical: 9,
              paddingHorizontal: 10,
              borderRadius: 10,
              backgroundColor: themeColors.card,
              borderWidth: 1,
              borderColor: bizForm.isWhatsappNumber ? '#16A34A' : themeColors.border,
              marginBottom: 12,
            }}
          >
            <Ionicons
              name={bizForm.isWhatsappNumber ? 'checkbox' : 'square-outline'}
              size={20}
              color={bizForm.isWhatsappNumber ? '#16A34A' : themeColors.textMuted}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.text }}>
                This is my WhatsApp number
              </Text>
              <Text style={{ fontSize: 11, color: themeColors.textMuted }}>
                Used for sharing invoice bills on WhatsApp vs SMS
              </Text>
            </View>
          </TouchableOpacity>
        )}
        <Text style={[styles.label, { color: themeColors.textMuted }]}>Email (Optional)</Text>
        <FastTextInput
          style={inputStyle}
          placeholder="e.g. owner@business.com (optional)"
          placeholderTextColor={themeColors.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
          value={bizForm.email}
          onChangeText={(v) => setBizForm((p) => ({ ...p, email: v.trim() }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>Address</Text>
        <FastTextInput
          style={inputStyle}
          placeholder="Street / Area"
          placeholderTextColor={themeColors.textMuted}
          value={bizForm.address}
          onChangeText={(v) => setBizForm((p) => ({ ...p, address: v }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>Town / City</Text>
        <FastTextInput
          style={inputStyle}
          placeholder="e.g. Madurai"
          placeholderTextColor={themeColors.textMuted}
          value={bizForm.town}
          onChangeText={(v) => setBizForm((p) => ({ ...p, town: v }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>District</Text>
        <FastTextInput
          style={inputStyle}
          placeholder="District"
          placeholderTextColor={themeColors.textMuted}
          value={bizForm.district}
          onChangeText={(v) => setBizForm((p) => ({ ...p, district: v }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>PIN Code</Text>
        <FastTextInput
          style={inputStyle}
          placeholder="e.g. 625001"
          placeholderTextColor={themeColors.textMuted}
          keyboardType="number-pad"
          value={bizForm.pinCode}
          onChangeText={(v) => setBizForm((p) => ({ ...p, pinCode: v }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>GSTIN (Optional)</Text>
        <FastTextInput
          style={inputStyle}
          placeholder="e.g. 33AAAAA0000A1Z5"
          placeholderTextColor={themeColors.textMuted}
          autoCapitalize="characters"
          value={bizForm.gstin}
          onChangeText={(v) => setBizForm((p) => ({ ...p, gstin: v }))}
        />
        <TouchableOpacity
          disabled={bizSaving}
          style={{
            backgroundColor: themeColors.primary,
            paddingVertical: 14,
            borderRadius: 12,
            alignItems: 'center',
            marginTop: 8,
            opacity: bizSaving ? 0.6 : 1,
          }}
          onPress={handleSave}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>
            {bizSaving ? 'Saving...' : 'Save Company Details'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const BusinessEditModal = memo(function BusinessEditModal({
  visible,
  business,
  user,
  isOwner,
  setBusiness,
  setUser,
  onClose,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {visible ? (
        <BusinessEditModalBody
          business={business}
          user={user}
          isOwner={isOwner}
          setBusiness={setBusiness}
          setUser={setUser}
          onClose={onClose}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

// 3. Change Password Modal
function ChangePasswordModalBody({ onClose, showAlert, themeColors }) {
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [showPwFields, setShowPwFields] = useState(false);

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const handleSave = async () => {
    flushAllFastInputs();
    if (pwSaving) return;
    if (!pwForm.current) {
      showAlert({ title: 'Required', message: 'Enter your current password.', type: 'error' });
      return;
    }
    if (!pwForm.next || pwForm.next.length < 6) {
      showAlert({
        title: 'Too Short',
        message: 'New password must be at least 6 characters.',
        type: 'error',
      });
      return;
    }
    if (pwForm.next !== pwForm.confirm) {
      showAlert({
        title: 'Mismatch',
        message: 'New password and confirm password do not match.',
        type: 'error',
      });
      return;
    }
    setPwSaving(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword: pwForm.current,
        newPassword: pwForm.next,
      });
      onClose();
      showAlert({
        title: 'Password Updated',
        message: 'Your login password has been changed successfully.',
        type: 'success',
      });
    } catch (err) {
      showAlert({
        title: 'Update Failed',
        message: err.response?.data?.error || 'Could not change password',
        type: 'error',
      });
    } finally {
      setPwSaving(false);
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
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>Change Password</Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={24} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={[styles.label, { color: themeColors.textMuted }]}>
          Current Password<ReqStar />
        </Text>
        <FastTextInput
          style={inputStyle}
          placeholder="Enter current password"
          placeholderTextColor={themeColors.textMuted}
          secureTextEntry={!showPwFields}
          value={pwForm.current}
          onChangeText={(v) => setPwForm((p) => ({ ...p, current: v }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>
          New Password (min 6 chars)<ReqStar />
        </Text>
        <FastTextInput
          style={inputStyle}
          placeholder="Enter new password"
          placeholderTextColor={themeColors.textMuted}
          secureTextEntry={!showPwFields}
          value={pwForm.next}
          onChangeText={(v) => setPwForm((p) => ({ ...p, next: v }))}
        />
        <Text style={[styles.label, { color: themeColors.textMuted }]}>
          Confirm New Password<ReqStar />
        </Text>
        <FastTextInput
          style={inputStyle}
          placeholder="Re-enter new password"
          placeholderTextColor={themeColors.textMuted}
          secureTextEntry={!showPwFields}
          value={pwForm.confirm}
          onChangeText={(v) => setPwForm((p) => ({ ...p, confirm: v }))}
        />
        <TouchableOpacity
          onPress={() => setShowPwFields((v) => !v)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14 }}
        >
          <Ionicons
            name={showPwFields ? 'checkbox' : 'square-outline'}
            size={18}
            color={showPwFields ? themeColors.primary : themeColors.textMuted}
          />
          <Text style={{ fontSize: 12, fontWeight: '600', color: themeColors.textMuted }}>
            Show passwords
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          disabled={pwSaving}
          style={[
            styles.primaryBtn,
            { backgroundColor: themeColors.primary, opacity: pwSaving ? 0.6 : 1 },
          ]}
          onPress={handleSave}
        >
          <Text style={styles.primaryBtnText}>{pwSaving ? 'Updating...' : 'Update Password'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const ChangePasswordModal = memo(function ChangePasswordModal({
  visible,
  onClose,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {visible ? (
        <ChangePasswordModalBody onClose={onClose} showAlert={showAlert} themeColors={themeColors} />
      ) : null}
    </Modal>
  );
});

// 4. Customer Form Modal
function CustomerFormModalBody({ initialCustomer, onClose, onSaved, showAlert, themeColors }) {
  const [custForm, setCustForm] = useState(() => ({
    _editId: initialCustomer._editId || null,
    name: initialCustomer.name || '',
    phone: initialCustomer.phone || '',
    isWhatsappNumber: initialCustomer.isWhatsappNumber !== false,
    town: initialCustomer.town || '',
  }));
  const [custSaving, setCustSaving] = useState(false);

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const createCustomer = async () => {
    flushAllFastInputs();
    if (custSaving) return;
    const cleanPhone = sanitizeIndianPhone(custForm.phone);
    if (!custForm.name.trim() || custForm.name.trim().length < 2) {
      showAlert({
        title: 'Name Required',
        message: 'Enter customer name (at least 2 characters).',
        type: 'error',
      });
      return;
    }
    if (cleanPhone && !isValidIndianPhone(cleanPhone)) {
      showAlert({
        title: 'Invalid Mobile Number',
        message: 'Enter a valid 10-digit Indian mobile number (starts with 6-9).',
        type: 'error',
      });
      return;
    }
    setCustSaving(true);
    try {
      if (custForm._editId) {
        await api.patch(`/customers/${custForm._editId}`, {
          name: custForm.name.trim(),
          phone: cleanPhone,
          isWhatsappNumber: cleanPhone ? custForm.isWhatsappNumber !== false : false,
          town: custForm.town.trim(),
        });
      } else {
        await api.post('/customers', {
          name: custForm.name.trim(),
          phone: cleanPhone,
          isWhatsappNumber: cleanPhone ? custForm.isWhatsappNumber !== false : false,
          town: custForm.town.trim(),
        });
      }
      onClose();
      onSaved?.();
    } catch (err) {
      showAlert({
        title: 'Failed',
        message: err.response?.data?.error || 'Could not save customer',
        type: 'error',
      });
    } finally {
      setCustSaving(false);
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
          {custForm._editId ? 'Edit Customer' : 'Add Customer'}
        </Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled">
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="Customer Name"
          value={custForm.name}
          onChangeText={(v) => setCustForm((p) => ({ ...p, name: v }))}
        />
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="10-digit Mobile (optional)"
          keyboardType="phone-pad"
          maxLength={14}
          value={custForm.phone}
          onChangeText={(v) => setCustForm((p) => ({ ...p, phone: v }))}
          onBlur={(e) => {
            const raw = e?.nativeEvent?.text ?? custForm.phone;
            const cleaned = sanitizeIndianPhone(raw);
            if (cleaned !== raw) setCustForm((p) => ({ ...p, phone: cleaned }));
          }}
        />
        {custForm.phone.trim().length > 0 && (
          <TouchableOpacity
            onPress={() =>
              setCustForm((p) => ({ ...p, isWhatsappNumber: p.isWhatsappNumber === false }))
            }
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingVertical: 9,
              paddingHorizontal: 10,
              borderRadius: 10,
              backgroundColor: themeColors.card,
              borderWidth: 1,
              borderColor: custForm.isWhatsappNumber !== false ? '#16A34A' : themeColors.border,
              marginBottom: 12,
            }}
          >
            <Ionicons
              name={custForm.isWhatsappNumber !== false ? 'checkbox' : 'square-outline'}
              size={20}
              color={custForm.isWhatsappNumber !== false ? '#16A34A' : themeColors.textMuted}
            />
            <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.text }}>
              This is a WhatsApp number
            </Text>
          </TouchableOpacity>
        )}
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="Town / Area"
          value={custForm.town}
          onChangeText={(v) => setCustForm((p) => ({ ...p, town: v }))}
        />
        <TouchableOpacity
          disabled={custSaving}
          style={[
            styles.primaryBtn,
            { backgroundColor: themeColors.primary, opacity: custSaving ? 0.6 : 1 },
          ]}
          onPress={createCustomer}
        >
          <Text style={styles.primaryBtnText}>
            {custSaving ? 'Saving...' : custForm._editId ? 'Update Customer' : 'Save Customer'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const CustomerFormModal = memo(function CustomerFormModal({
  initialCustomer,
  onClose,
  onSaved,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={!!initialCustomer}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {initialCustomer ? (
        <CustomerFormModalBody
          initialCustomer={initialCustomer}
          onClose={onClose}
          onSaved={onSaved}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

// 5. Maintenance Return Quantity Modal
function MaintReturnModalBody({
  maintReturnTarget,
  onClose,
  onSaved,
  showAlert,
  themeColors,
  fs,
}) {
  const rem = Math.max(
    1,
    Number(maintReturnTarget?.quantity || 1) - Number(maintReturnTarget?.returnedQuantity || 0)
  );
  const [maintReturnQty, setMaintReturnQty] = useState(() => String(rem));
  const [maintSaving, setMaintSaving] = useState(false);

  const cardStyle = [
    styles.listCard,
    shadow,
    { backgroundColor: themeColors.card, borderColor: themeColors.border },
  ];
  const inputStyle = [
    styles.input,
    { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
  ];

  const submitMaintReturn = async () => {
    flushAllFastInputs();
    if (!maintReturnTarget || maintSaving) return;
    const qty = Math.floor(Number(maintReturnQty || 0));
    if (!qty || qty < 1 || qty > rem) {
      showAlert({
        title: 'Invalid Quantity',
        message: `Enter a quantity between 1 and ${rem}.`,
        type: 'error',
      });
      return;
    }
    setMaintSaving(true);
    try {
      await api.patch(`/maintenance/${maintReturnTarget._id}`, {
        returnQuantity: qty,
        ...(qty >= rem ? { status: 'completed' } : {}),
      });
      onClose();
      onSaved?.();
    } catch (err) {
      showAlert({
        title: 'Failed',
        message: err.response?.data?.error || 'Could not update maintenance',
        type: 'error',
      });
    } finally {
      setMaintSaving(false);
    }
  };

  return (
    <TouchableOpacity
      style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
      activeOpacity={1}
      onPress={onClose}
    >
      <TouchableOpacity activeOpacity={1} style={[cardStyle, { padding: 18 }]}>
        <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: fs(16), marginBottom: 6 }]}>
          Return from Maintenance
        </Text>
        <Text style={{ color: themeColors.textMuted, fontSize: fs(13), marginBottom: 12 }}>
          {maintReturnTarget?.equipmentId?.name} • Remaining: {rem} / {maintReturnTarget?.quantity || 1}
        </Text>
        <FastTextInput
          style={inputStyle}
          keyboardType="number-pad"
          placeholder="Quantity Returned *"
          placeholderTextColor={themeColors.textMuted}
          value={maintReturnQty}
          onChangeText={setMaintReturnQty}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity
            style={[
              styles.smallBtn,
              { flex: 1, backgroundColor: themeColors.border, paddingVertical: 12, alignItems: 'center' },
            ]}
            onPress={onClose}
          >
            <Text style={{ color: themeColors.text, fontWeight: '700' }}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={maintSaving}
            style={[
              styles.smallBtn,
              {
                flex: 1,
                backgroundColor: themeColors.success,
                paddingVertical: 12,
                alignItems: 'center',
                opacity: maintSaving ? 0.6 : 1,
              },
            ]}
            onPress={submitMaintReturn}
          >
            {maintSaving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.smallBtnText}>Confirm Return</Text>
            )}
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

export const MaintReturnModal = memo(function MaintReturnModal({
  maintReturnTarget,
  onClose,
  onSaved,
  showAlert,
  themeColors,
  fs,
}) {
  return (
    <Modal
      visible={!!maintReturnTarget}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {maintReturnTarget ? (
        <MaintReturnModalBody
          maintReturnTarget={maintReturnTarget}
          onClose={onClose}
          onSaved={onSaved}
          showAlert={showAlert}
          themeColors={themeColors}
          fs={fs}
        />
      ) : null}
    </Modal>
  );
});

// 6. Add / Edit Maintenance Modal
function MaintenanceFormModalBody({
  initialMaint,
  equipmentList,
  onClose,
  onSaved,
  showAlert,
  themeColors,
  pickerCloseRef,
}) {
  const defaultEq = equipmentList[0];
  const defaultAsset = (defaultEq?.assets || []).find((a) => a.status === 'available');
  const [maintForm, setMaintForm] = useState(() => ({
    _editId: initialMaint._editId || null,
    equipmentId: initialMaint.equipmentId || defaultEq?._id || '',
    assetId: initialMaint.assetId || (initialMaint.equipmentId ? '' : defaultAsset?._id || ''),
    title: initialMaint.title || '',
    costRupees: initialMaint.costRupees || '',
    quantity: initialMaint.quantity || '1',
    scheduledDate: initialMaint.scheduledDate || toYMD(new Date()),
    expectedReturnDate: initialMaint.expectedReturnDate || '',
    customFields: initialMaint.customFields || [],
    _cfKey: '',
    _cfVal: '',
    _pickerOpen: false,
    _assetPickerOpen: false,
  }));
  const [maintSaving, setMaintSaving] = useState(false);

  pickerCloseRef.current =
    maintForm._pickerOpen || maintForm._assetPickerOpen
      ? () => setMaintForm((p) => ({ ...p, _pickerOpen: false, _assetPickerOpen: false }))
      : null;

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const selectedEq = useMemo(
    () => equipmentList.find((e) => e._id === maintForm.equipmentId),
    [equipmentList, maintForm.equipmentId]
  );

  const createMaintenance = async () => {
    flushAllFastInputs();
    if (maintSaving) return;
    if (!maintForm.equipmentId) {
      showAlert({
        title: 'Equipment Required',
        message: 'Please select an equipment item first.',
        type: 'error',
      });
      return;
    }
    if (!maintForm.title || maintForm.title.trim().length < 2) {
      showAlert({
        title: 'Title Required',
        message: 'Please enter an issue / service title (at least 2 characters).',
        type: 'error',
      });
      return;
    }
    if (
      maintForm.expectedReturnDate &&
      maintForm.scheduledDate &&
      maintForm.expectedReturnDate < maintForm.scheduledDate
    ) {
      showAlert({
        title: 'Invalid Date',
        message: 'Expected return date cannot be before start date.',
        type: 'error',
      });
      return;
    }
    const isSerialized = selectedEq?.trackingType === 'serialized';
    const availAssets = isSerialized
      ? (selectedEq?.assets || []).filter((a) => a.status === 'available')
      : [];
    const rawQty = String(maintForm.quantity ?? '1').trim();
    const parsedQty = Number(rawQty);
    if (
      !isSerialized &&
      (!rawQty || !/^\d+$/.test(rawQty) || !Number.isInteger(parsedQty) || parsedQty < 1)
    ) {
      showAlert({
        title: 'Invalid Quantity',
        message: 'Enter a positive whole number quantity (at least 1).',
        type: 'error',
      });
      return;
    }
    const rawCost = String(maintForm.costRupees ?? '').trim();
    const parsedCost = rawCost === '' ? 0 : Number(rawCost);
    if (
      rawCost !== '' &&
      (!/^\d+(\.\d{1,2})?$/.test(rawCost) || !Number.isFinite(parsedCost) || parsedCost < 0)
    ) {
      showAlert({
        title: 'Invalid Cost',
        message: 'Enter a valid non-negative maintenance cost.',
        type: 'error',
      });
      return;
    }
    const qty = isSerialized ? 1 : parsedQty;
    const costPaise = Math.round(parsedCost * 100);
    const avail = selectedEq?.assetSummary?.available ?? selectedEq?.totalQuantity ?? 0;
    if (isSerialized && !maintForm._editId) {
      if (availAssets.length === 0) {
        showAlert({
          title: 'No Available Units',
          message: 'No available unit to send for maintenance.',
          type: 'warning',
        });
        return;
      }
      if (!maintForm.assetId) {
        showAlert({
          title: 'Select Unit',
          message: 'Please select which unit/asset is going for maintenance.',
          type: 'warning',
        });
        return;
      }
    } else if (!isSerialized && !maintForm._editId && qty > avail) {
      showAlert({
        title: 'Invalid Quantity',
        message: `Only ${avail} available for maintenance.`,
        type: 'error',
      });
      return;
    }
    const customObj = {};
    (maintForm.customFields || []).forEach((cf) => {
      if (cf.key?.trim()) customObj[cf.key.trim()] = cf.value ?? '';
    });
    if (maintForm._cfKey?.trim()) {
      customObj[maintForm._cfKey.trim()] = maintForm._cfVal ?? '';
    }
    setMaintSaving(true);
    try {
      if (maintForm._editId) {
        await api.patch(`/maintenance/${maintForm._editId}`, {
          title: maintForm.title.trim(),
          quantity: qty,
          scheduledDate: maintForm.scheduledDate || undefined,
          expectedReturnDate: maintForm.expectedReturnDate || null,
          customFields: customObj,
          costPaise,
        });
      } else {
        await api.post('/maintenance', {
          equipmentId: maintForm.equipmentId,
          ...(isSerialized && maintForm.assetId ? { assetId: maintForm.assetId } : {}),
          recordType: 'breakdown',
          title: maintForm.title.trim(),
          quantity: qty,
          scheduledDate: maintForm.scheduledDate || undefined,
          expectedReturnDate: maintForm.expectedReturnDate || null,
          customFields: customObj,
          costPaise,
        });
      }
      onClose();
      onSaved?.();
    } catch (err) {
      showAlert({
        title: 'Save Failed',
        message: err.response?.data?.error || 'Could not save maintenance record',
        type: 'error',
      });
    } finally {
      setMaintSaving(false);
    }
  };

  const availCount = selectedEq?.assetSummary?.available ?? selectedEq?.totalQuantity ?? 0;

  return (
    <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
      <View
        style={[
          styles.modalHeader,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>
          {maintForm._editId ? 'Edit Maintenance' : 'Log Maintenance'}
        </Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
          Select Equipment<ReqStar />
        </Text>
        <TouchableOpacity
          disabled={!!maintForm._editId}
          onPress={() => !maintForm._editId && setMaintForm((p) => ({ ...p, _pickerOpen: true }))}
          style={[
            inputStyle,
            {
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              opacity: maintForm._editId ? 0.65 : 1,
            },
          ]}
        >
          <Text style={{ color: selectedEq ? themeColors.text : themeColors.textMuted, fontWeight: '600' }}>
            {selectedEq ? selectedEq.name : 'Choose equipment *...'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
        </TouchableOpacity>
        {selectedEq && (
          <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary, marginBottom: 10 }}>
            Existing Available Count: {availCount}
          </Text>
        )}
        {selectedEq?.trackingType === 'serialized' ? (
          maintForm._editId ? (
            <View style={{ marginBottom: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
                Unit / Asset
              </Text>
              {(() => {
                const selectedAsset = (selectedEq.assets || []).find(
                  (a) => a._id === maintForm.assetId
                );
                return (
                  <View
                    style={[
                      inputStyle,
                      {
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        opacity: 0.65,
                      },
                    ]}
                  >
                    <Text style={{ color: themeColors.text, fontWeight: '600' }}>
                      {selectedAsset
                        ? `${selectedAsset.assetCode}${selectedAsset.serialNumber ? ` (${selectedAsset.serialNumber})` : ''}`
                        : 'Serialized Unit (1)'}
                    </Text>
                  </View>
                );
              })()}
            </View>
          ) : (
            <View style={{ marginBottom: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
                Select Unit / Asset<ReqStar />
              </Text>
              {(() => {
                const availAssets = (selectedEq.assets || []).filter((a) => a.status === 'available');
                const selectedAsset = availAssets.find((a) => a._id === maintForm.assetId);
                if (availAssets.length === 0) {
                  return (
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: themeColors.danger,
                        marginBottom: 10,
                      }}
                    >
                      No available units for maintenance.
                    </Text>
                  );
                }
                return (
                  <TouchableOpacity
                    onPress={() => setMaintForm((p) => ({ ...p, _assetPickerOpen: true }))}
                    style={[
                      inputStyle,
                      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
                    ]}
                  >
                    <Text
                      style={{
                        color: selectedAsset ? themeColors.text : themeColors.textMuted,
                        fontWeight: '600',
                      }}
                    >
                      {selectedAsset
                        ? `${selectedAsset.assetCode}${selectedAsset.serialNumber ? ` (${selectedAsset.serialNumber})` : ''}`
                        : 'Choose unit / asset *...'}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
                  </TouchableOpacity>
                );
              })()}
            </View>
          )
        ) : (
          <FastTextInput
            style={inputStyle}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Quantity in Maintenance (e.g. 1)"
            keyboardType="number-pad"
            value={String(maintForm.quantity ?? '1')}
            onChangeText={(v) => setMaintForm((p) => ({ ...p, quantity: v }))}
          />
        )}

        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="Issue / Service Title *"
          value={maintForm.title}
          onChangeText={(v) => setMaintForm((p) => ({ ...p, title: v }))}
        />
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="Cost (₹)"
          keyboardType="decimal-pad"
          value={maintForm.costRupees}
          onChangeText={(v) => setMaintForm((p) => ({ ...p, costRupees: v }))}
        />

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
          <DatePickerField
            label="Sent / Start Date"
            value={maintForm.scheduledDate}
            minDate={maintForm._editId ? undefined : toYMD(new Date())}
            onChange={(v) =>
              setMaintForm((p) => {
                const nextExp =
                  p.expectedReturnDate && v > p.expectedReturnDate ? v : p.expectedReturnDate;
                return { ...p, scheduledDate: v, expectedReturnDate: nextExp };
              })
            }
            themeColors={themeColors}
            style={{ flex: 1 }}
          />
          <DatePickerField
            label="Expected Return Date"
            value={maintForm.expectedReturnDate}
            minDate={maintForm.scheduledDate || (maintForm._editId ? undefined : toYMD(new Date()))}
            onChange={(v) => setMaintForm((p) => ({ ...p, expectedReturnDate: v }))}
            themeColors={themeColors}
            style={{ flex: 1 }}
          />
        </View>

        <Text
          style={{
            fontSize: 12,
            fontWeight: '700',
            color: themeColors.textMuted,
            marginBottom: 6,
            marginTop: 4,
          }}
        >
          Custom Fields (Optional)
        </Text>
        {(maintForm.customFields || []).map((cf, idx) => (
          <View
            key={idx}
            style={[
              styles.rowBetween,
              {
                marginBottom: 6,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 8,
                backgroundColor: themeColors.card,
                borderWidth: 1,
                borderColor: themeColors.border,
              },
            ]}
          >
            <Text style={{ color: themeColors.text, fontSize: 13, flex: 1, paddingRight: 8 }}>
              <Text style={{ fontWeight: '700' }}>{cf.key}:</Text> {cf.value}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TouchableOpacity
                onPress={() =>
                  setMaintForm((p) => ({
                    ...p,
                    _cfKey: cf.key || '',
                    _cfVal: String(cf.value ?? ''),
                    customFields: (p.customFields || []).filter((_, i) => i !== idx),
                  }))
                }
              >
                <Ionicons name="create-outline" size={16} color={themeColors.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  setMaintForm((p) => ({
                    ...p,
                    customFields: (p.customFields || []).filter((_, i) => i !== idx),
                  }))
                }
              >
                <Ionicons name="trash-outline" size={16} color={themeColors.danger} />
              </TouchableOpacity>
            </View>
          </View>
        ))}
        <View style={{ gap: 8, marginBottom: 14 }}>
          <FastTextInput
            style={[inputStyle, { marginBottom: 0 }]}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Field Name (e.g. Mechanic, Warranty, Bill No)"
            value={maintForm._cfKey || ''}
            onChangeText={(v) => setMaintForm((p) => ({ ...p, _cfKey: v }))}
          />
          <FastTextInput
            style={[inputStyle, { marginBottom: 0 }]}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Value (e.g. Ravi, 6 Months)"
            value={maintForm._cfVal || ''}
            onChangeText={(v) => setMaintForm((p) => ({ ...p, _cfVal: v }))}
          />
          <TouchableOpacity
            style={{
              backgroundColor: themeColors.primaryLight,
              borderWidth: 1,
              borderColor: themeColors.primary,
              paddingVertical: 11,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 10,
              flexDirection: 'row',
              gap: 6,
            }}
            onPress={() => {
              flushAllFastInputs();
              setMaintForm((p) => {
                if (!p._cfKey?.trim()) return p;
                return {
                  ...p,
                  customFields: [
                    ...(p.customFields || []),
                    { key: p._cfKey.trim(), value: p._cfVal || '' },
                  ],
                  _cfKey: '',
                  _cfVal: '',
                };
              });
            }}
          >
            <Ionicons name="add-circle-outline" size={17} color={themeColors.primary} />
            <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13 }}>
              Add Custom Field
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          disabled={maintSaving}
          style={[
            styles.primaryBtn,
            { backgroundColor: themeColors.primary, opacity: maintSaving ? 0.6 : 1 },
          ]}
          onPress={createMaintenance}
        >
          {maintSaving ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>Save Record</Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      {!!maintForm._pickerOpen && (
        <View style={[StyleSheet.absoluteFillObject, { zIndex: 999, elevation: 20 }]}>
          <TouchableOpacity
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.45)',
              justifyContent: 'center',
              padding: 20,
            }}
            activeOpacity={1}
            onPress={() => setMaintForm((p) => ({ ...p, _pickerOpen: false }))}
          >
            <View
              onStartShouldSetResponder={() => true}
              style={{
                backgroundColor: themeColors.card,
                borderRadius: 14,
                maxHeight: 360,
                padding: 14,
              }}
            >
              <Text
                style={{ fontSize: 15, fontWeight: '800', color: themeColors.text, marginBottom: 10 }}
              >
                Select Equipment
              </Text>
              <ScrollView keyboardShouldPersistTaps="handled">
                {equipmentList.map((eq) => (
                  <TouchableOpacity
                    key={eq._id}
                    onPress={() => {
                      const firstAvail = (eq.assets || []).find((a) => a.status === 'available');
                      setMaintForm((p) => ({
                        ...p,
                        equipmentId: eq._id,
                        assetId: firstAvail?._id || '',
                        _pickerOpen: false,
                      }));
                    }}
                    style={{
                      paddingVertical: 12,
                      borderBottomWidth: 1,
                      borderBottomColor: themeColors.border,
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text style={{ color: themeColors.text, fontWeight: '600' }}>{eq.name}</Text>
                    <Text style={{ color: themeColors.textMuted, fontSize: 12 }}>
                      Avail: {eq.assetSummary?.available ?? eq.totalQuantity ?? 0}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </View>
      )}

      {!!maintForm._assetPickerOpen && (
        <View style={[StyleSheet.absoluteFillObject, { zIndex: 999, elevation: 20 }]}>
          <TouchableOpacity
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.45)',
              justifyContent: 'center',
              padding: 20,
            }}
            activeOpacity={1}
            onPress={() => setMaintForm((p) => ({ ...p, _assetPickerOpen: false }))}
          >
            <View
              onStartShouldSetResponder={() => true}
              style={{
                backgroundColor: themeColors.card,
                borderRadius: 14,
                maxHeight: 360,
                padding: 14,
              }}
            >
              <Text
                style={{ fontSize: 15, fontWeight: '800', color: themeColors.text, marginBottom: 10 }}
              >
                Select Unit / Asset
              </Text>
              <ScrollView keyboardShouldPersistTaps="handled">
                {(() => {
                  const availAssets = (selectedEq?.assets || []).filter(
                    (a) => a.status === 'available'
                  );
                  return availAssets.map((a) => {
                    const active = maintForm.assetId === a._id;
                    return (
                      <TouchableOpacity
                        key={a._id}
                        onPress={() =>
                          setMaintForm((p) => ({ ...p, assetId: a._id, _assetPickerOpen: false }))
                        }
                        style={{
                          paddingVertical: 12,
                          borderBottomWidth: 1,
                          borderBottomColor: themeColors.border,
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <Text
                          style={{
                            color: active ? '#D97706' : themeColors.text,
                            fontWeight: active ? '800' : '600',
                          }}
                        >
                          {a.assetCode}
                          {a.serialNumber ? ` (${a.serialNumber})` : ''}
                        </Text>
                        {active && <Ionicons name="checkmark-circle" size={18} color="#D97706" />}
                      </TouchableOpacity>
                    );
                  });
                })()}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

export const MaintenanceFormModal = memo(function MaintenanceFormModal({
  initialMaint,
  equipmentList,
  onClose,
  onSaved,
  showAlert,
  themeColors,
}) {
  const pickerCloseRef = useRef(null);
  const handleReqClose = useCallback(() => {
    if (pickerCloseRef.current) {
      pickerCloseRef.current();
      return;
    }
    onClose();
  }, [onClose]);

  return (
    <Modal
      visible={!!initialMaint}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleReqClose}
    >
      {initialMaint ? (
        <MaintenanceFormModalBody
          initialMaint={initialMaint}
          equipmentList={equipmentList}
          onClose={onClose}
          onSaved={onSaved}
          showAlert={showAlert}
          themeColors={themeColors}
          pickerCloseRef={pickerCloseRef}
        />
      ) : null}
    </Modal>
  );
});

// 7. Support Ticket Modal
function TicketFormModalBody({ onClose, onSaved, showAlert, themeColors }) {
  const [ticketForm, setTicketForm] = useState({ subject: '', description: '' });
  const [ticketSaving, setTicketSaving] = useState(false);

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const createTicket = async () => {
    flushAllFastInputs();
    if (ticketSaving) return;
    const subject = (ticketForm.subject || '').trim();
    const description = (ticketForm.description || '').trim();
    if (subject.length < 3) {
      showAlert({
        title: 'Subject Required',
        message: 'Enter a support ticket subject (at least 3 characters).',
        type: 'error',
      });
      return;
    }
    setTicketSaving(true);
    try {
      await api.post('/support', { subject, description });
      onClose();
      showAlert({
        title: 'Ticket Submitted',
        message: 'Support ticket sent to platform team',
        type: 'success',
      });
      onSaved?.();
    } catch (err) {
      showAlert({
        title: 'Submit Failed',
        message:
          err.response?.data?.error ||
          err.response?.data?.message ||
          'Could not submit support ticket',
        type: 'error',
      });
    } finally {
      setTicketSaving(false);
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
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>Raise Support Ticket</Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled">
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="Subject *"
          value={ticketForm.subject}
          onChangeText={(v) => setTicketForm((p) => ({ ...p, subject: v }))}
        />
        <FastTextInput
          style={[inputStyle, { height: 90, textAlignVertical: 'top' }]}
          multiline
          placeholderTextColor={themeColors.textMuted}
          placeholder="Describe your issue or request..."
          value={ticketForm.description}
          onChangeText={(v) => setTicketForm((p) => ({ ...p, description: v }))}
        />
        <TouchableOpacity
          disabled={ticketSaving}
          style={[
            styles.primaryBtn,
            { backgroundColor: themeColors.primary, opacity: ticketSaving ? 0.6 : 1 },
          ]}
          onPress={createTicket}
        >
          <Text style={styles.primaryBtnText}>{ticketSaving ? 'Submitting...' : 'Submit Ticket'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const TicketFormModal = memo(function TicketFormModal({
  visible,
  onClose,
  onSaved,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {visible ? (
        <TicketFormModalBody
          onClose={onClose}
          onSaved={onSaved}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

// 8. Staff Form Modal
function StaffFormModalBody({
  initialStaff,
  roles,
  branches,
  hasRolesFeature,
  onGuardRolesFeature,
  onRequestCreateRole,
  onClose,
  onSaved,
  showAlert,
  themeColors,
  pickerCloseRef,
}) {
  const [staffForm, setStaffForm] = useState(() => ({
    _editId: initialStaff._editId || null,
    name: initialStaff.name || '',
    phone: initialStaff.phone || '',
    email: initialStaff.email || '',
    password: initialStaff.password || '',
    canLogin: initialStaff.canLogin !== false,
    excludeFromBookingStaff: !!initialStaff.excludeFromBookingStaff,
    roleIds: initialStaff.roleIds || [],
    branchIds: initialStaff.branchIds || [],
  }));
  const [staffSaving, setStaffSaving] = useState(false);
  const [showStaffPw, setShowStaffPw] = useState(false);
  const [staffRolePickerOpen, setStaffRolePickerOpen] = useState(false);

  pickerCloseRef.current = staffRolePickerOpen ? () => setStaffRolePickerOpen(false) : null;

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const handleSave = async () => {
    flushAllFastInputs();
    if (staffSaving) return;
    const cleanStaffPhone = sanitizeIndianPhone(staffForm.phone);
    if (!staffForm.name.trim() || staffForm.name.trim().length < 2) {
      showAlert({
        title: 'Name Required',
        message: 'Enter staff name (at least 2 characters).',
        type: 'error',
      });
      return;
    }
    if (!isValidIndianPhone(cleanStaffPhone)) {
      showAlert({
        title: 'Invalid Mobile Number',
        message: 'Enter a valid 10-digit Indian mobile number (starts with 6-9).',
        type: 'error',
      });
      return;
    }
    const allowLogin = staffForm.canLogin !== false;
    if (allowLogin && (staffForm.roleIds || []).length === 0) {
      showAlert({
        title: 'Role Required',
        message: 'Assign at least one role for app login staff.',
        type: 'error',
      });
      return;
    }
    if (allowLogin && !staffForm._editId && (!staffForm.password || staffForm.password.length < 6)) {
      showAlert({
        title: 'Password Required',
        message: 'Enter an app password of at least 6 characters.',
        type: 'error',
      });
      return;
    }
    if (allowLogin && staffForm._editId && staffForm.password && staffForm.password.length < 6) {
      showAlert({
        title: 'Invalid Password',
        message: 'New password must be at least 6 characters.',
        type: 'error',
      });
      return;
    }
    setStaffSaving(true);
    try {
      if (staffForm._editId) {
        await api.patch(`/employees/${staffForm._editId}`, {
          name: staffForm.name.trim(),
          phone: cleanStaffPhone,
          canLogin: allowLogin,
          excludeFromBookingStaff: allowLogin ? !!staffForm.excludeFromBookingStaff : false,
          branchIds: staffForm.branchIds || [],
          ...(allowLogin
            ? { email: staffForm.email.trim(), roleIds: staffForm.roleIds || [] }
            : { roleIds: [] }),
          ...(allowLogin && staffForm.password ? { password: staffForm.password } : {}),
        });
      } else {
        await api.post('/employees', {
          name: staffForm.name.trim(),
          phone: cleanStaffPhone,
          canLogin: allowLogin,
          excludeFromBookingStaff: allowLogin ? !!staffForm.excludeFromBookingStaff : false,
          branchIds: staffForm.branchIds || [],
          ...(allowLogin
            ? { email: staffForm.email.trim(), password: staffForm.password, roleIds: staffForm.roleIds || [] }
            : {}),
        });
      }
      onClose();
      onSaved?.();
    } catch (err) {
      showAlert({
        title: 'Could Not Save Staff',
        message: err.response?.data?.error || 'Failed to save staff',
        type: 'error',
      });
    } finally {
      setStaffSaving(false);
    }
  };

  const permList = useMemo(
    () =>
      Array.from(
        new Set(
          roles
            .filter((r) => (staffForm.roleIds || []).includes(r._id))
            .flatMap((r) => r.permissionKeys || [])
        )
      ),
    [roles, staffForm.roleIds]
  );

  return (
    <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
      <View
        style={[
          styles.modalHeader,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <Text style={[styles.modalTitle, { color: themeColors.text }]}>
          {staffForm._editId ? 'Edit Staff Member' : 'Add Staff Member'}
        </Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            {[
              { val: true, label: 'App Login Staff' },
              { val: false, label: 'Field Staff (No Login)' },
            ].map((opt) => {
              const active = (staffForm.canLogin !== false) === opt.val;
              return (
                <TouchableOpacity
                  key={String(opt.val)}
                  onPress={() => setStaffForm((p) => ({ ...p, canLogin: opt.val }))}
                  style={[
                    styles.pill,
                    {
                      flex: 1,
                      alignItems: 'center',
                      marginRight: 0,
                      backgroundColor: themeColors.card,
                      borderColor: themeColors.border,
                    },
                    active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: themeColors.text },
                      active && styles.pillTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <FastTextInput
            style={inputStyle}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Staff Name *"
            value={staffForm.name}
            onChangeText={(v) => setStaffForm((p) => ({ ...p, name: v }))}
          />
          <FastTextInput
            style={inputStyle}
            placeholderTextColor={themeColors.textMuted}
            placeholder="10-digit Mobile Number *"
            keyboardType="phone-pad"
            maxLength={14}
            value={staffForm.phone}
            onChangeText={(v) => setStaffForm((p) => ({ ...p, phone: v }))}
            onBlur={(e) => {
              const raw = e?.nativeEvent?.text ?? staffForm.phone;
              const cleaned = sanitizeIndianPhone(raw);
              if (cleaned !== raw) setStaffForm((p) => ({ ...p, phone: cleaned }));
            }}
          />
          {staffForm.canLogin !== false && (
            <>
              <FastTextInput
                style={[inputStyle, { marginBottom: 4 }]}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Email (optional)"
                keyboardType="email-address"
                autoCapitalize="none"
                value={staffForm.email}
                onChangeText={(v) => setStaffForm((p) => ({ ...p, email: v }))}
              />
              <Text style={{ fontSize: 11, color: themeColors.textMuted, marginBottom: 10, marginLeft: 2 }}>
                Optional — Add staff&apos;s Gmail to enable Google Login.
              </Text>
              <View
                style={[
                  inputStyle,
                  { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 },
                ]}
              >
                <FastTextInput
                  style={{ flex: 1, paddingVertical: 11, fontSize: 15, color: themeColors.text }}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="App Password (min 6 chars)"
                  secureTextEntry={!showStaffPw}
                  value={staffForm.password}
                  onChangeText={(v) => setStaffForm((p) => ({ ...p, password: v }))}
                />
                <TouchableOpacity onPress={() => setShowStaffPw((v) => !v)} style={{ padding: 6 }}>
                  <Ionicons
                    name={showStaffPw ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={themeColors.textMuted}
                  />
                </TouchableOpacity>
              </View>
              <View style={{ marginBottom: 14 }}>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: themeColors.textMuted,
                    marginBottom: 6,
                  }}
                >
                  Assign Role & Permissions<ReqStar />
                </Text>
                <TouchableOpacity
                  onPress={() => setStaffRolePickerOpen(true)}
                  style={[
                    inputStyle,
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 6,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: (staffForm.roleIds || []).length > 0 ? themeColors.text : themeColors.textMuted,
                      fontWeight: '600',
                      flex: 1,
                    }}
                    numberOfLines={1}
                  >
                    {(staffForm.roleIds || []).length > 0
                      ? roles
                          .filter((r) => (staffForm.roleIds || []).includes(r._id))
                          .map((r) => r.name)
                          .join(', ')
                      : 'Select Role (e.g. Yard Supervisor)'}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
                </TouchableOpacity>
                {(staffForm.roleIds || []).length > 0 && (
                  <View
                    style={{
                      backgroundColor: themeColors.card,
                      borderWidth: 1,
                      borderColor: themeColors.border,
                      borderRadius: 12,
                      padding: 10,
                      marginTop: 4,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: themeColors.textMuted,
                        marginBottom: 6,
                      }}
                    >
                      INCLUDED PERMISSIONS ({permList.length})
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {permList.length === 0 ? (
                        <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                          No permissions assigned to this role.
                        </Text>
                      ) : (
                        permList.map((k) => (
                          <View
                            key={k}
                            style={{
                              backgroundColor: themeColors.primaryLight,
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: 8,
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.primary }}>
                              {PERM_LABELS[k] || k}
                            </Text>
                          </View>
                        ))
                      )}
                    </View>
                  </View>
                )}
              </View>
            </>
          )}

          {branches.length > 0 && (
            <View style={{ marginBottom: 14 }}>
              <Text
                style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}
              >
                Assign Branch / Yard (Optional)
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {branches.map((br) => {
                  const active = (staffForm.branchIds || []).includes(br._id);
                  return (
                    <TouchableOpacity
                      key={br._id}
                      onPress={() =>
                        setStaffForm((prev) => ({
                          ...prev,
                          branchIds: active
                            ? (prev.branchIds || []).filter((id) => id !== br._id)
                            : [...(prev.branchIds || []), br._id],
                        }))
                      }
                      style={[
                        styles.pill,
                        {
                          backgroundColor: themeColors.card,
                          borderColor: themeColors.border,
                          marginRight: 0,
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
                        {br.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
          {staffForm.canLogin !== false && (
            <TouchableOpacity
              onPress={() =>
                setStaffForm((p) => ({
                  ...p,
                  excludeFromBookingStaff: !p.excludeFromBookingStaff,
                }))
              }
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: themeColors.border,
                backgroundColor: themeColors.card,
                marginBottom: 12,
              }}
            >
              <Ionicons
                name={staffForm.excludeFromBookingStaff ? 'checkbox' : 'square-outline'}
                size={20}
                color={staffForm.excludeFromBookingStaff ? themeColors.primary : themeColors.textMuted}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>
                  Login Only (Hide from Booking Staff list)
                </Text>
                <Text style={{ color: themeColors.textMuted, fontSize: 11 }}>
                  Enable for Partners/Admins who log in but are not assigned to booking charges.
                </Text>
              </View>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            disabled={staffSaving}
            style={[
              styles.primaryBtn,
              { backgroundColor: themeColors.primary, opacity: staffSaving ? 0.6 : 1 },
            ]}
            onPress={handleSave}
          >
            <Text style={styles.primaryBtnText}>
              {staffSaving ? 'Saving...' : staffForm._editId ? 'Update Staff' : 'Save Staff'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {staffRolePickerOpen && (
        <View style={[StyleSheet.absoluteFillObject, { zIndex: 999, elevation: 20 }]}>
          <TouchableOpacity
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.45)',
              justifyContent: 'center',
              padding: 20,
            }}
            activeOpacity={1}
            onPress={() => setStaffRolePickerOpen(false)}
          >
            <View
              onStartShouldSetResponder={() => true}
              style={{
                backgroundColor: themeColors.card,
                borderRadius: 14,
                maxHeight: 380,
                padding: 16,
              }}
            >
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: themeColors.text }}>
                  Select Staff Role
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    onGuardRolesFeature(() => {
                      flushAllFastInputs();
                      setStaffRolePickerOpen(false);
                      onRequestCreateRole(staffForm);
                    })
                  }
                >
                  <Text
                    style={{
                      color: hasRolesFeature ? themeColors.primary : themeColors.textMuted,
                      fontWeight: '700',
                      fontSize: 13,
                    }}
                  >
                    {hasRolesFeature ? '+ New Role' : 'Lock • New Role'}
                  </Text>
                </TouchableOpacity>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled">
                {roles.length === 0 ? (
                  <Text style={{ color: themeColors.textMuted, paddingVertical: 14 }}>
                    No roles created yet. Tap &quot;+ New Role&quot; above to create one.
                  </Text>
                ) : (
                  roles.map((r) => {
                    const active = (staffForm.roleIds || []).includes(r._id);
                    return (
                      <TouchableOpacity
                        key={r._id}
                        onPress={() => {
                          setStaffForm((prev) => ({
                            ...prev,
                            roleIds: active
                              ? (prev.roleIds || []).filter((id) => id !== r._id)
                              : [...(prev.roleIds || []), r._id],
                          }));
                        }}
                        style={{
                          paddingVertical: 12,
                          borderBottomWidth: 1,
                          borderBottomColor: themeColors.border,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ color: themeColors.text, fontWeight: '700', fontSize: 14 }}>
                            {r.name}
                          </Text>
                          <Text style={{ color: themeColors.textMuted, fontSize: 11 }} numberOfLines={1}>
                            {(r.permissionKeys || []).length} permissions
                          </Text>
                        </View>
                        <Ionicons
                          name={active ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={active ? themeColors.primary : themeColors.textMuted}
                        />
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: themeColors.primary, marginTop: 12, marginBottom: 0 },
                ]}
                onPress={() => setStaffRolePickerOpen(false)}
              >
                <Text style={styles.primaryBtnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

export const StaffFormModal = memo(function StaffFormModal({
  initialStaff,
  roles,
  branches,
  hasRolesFeature,
  onGuardRolesFeature,
  onRequestCreateRole,
  onClose,
  onSaved,
  showAlert,
  themeColors,
}) {
  const pickerCloseRef = useRef(null);
  const handleReqClose = useCallback(() => {
    if (pickerCloseRef.current) {
      pickerCloseRef.current();
      return;
    }
    onClose();
  }, [onClose]);

  return (
    <Modal
      visible={!!initialStaff}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleReqClose}
    >
      {initialStaff ? (
        <StaffFormModalBody
          initialStaff={initialStaff}
          roles={roles}
          branches={branches}
          hasRolesFeature={hasRolesFeature}
          onGuardRolesFeature={onGuardRolesFeature}
          onRequestCreateRole={onRequestCreateRole}
          onClose={onClose}
          onSaved={onSaved}
          showAlert={showAlert}
          themeColors={themeColors}
          pickerCloseRef={pickerCloseRef}
        />
      ) : null}
    </Modal>
  );
});

// 9. Role Form Modal
function RoleFormModalBody({ initialRole, onClose, onSaved, showAlert, themeColors }) {
  const [roleForm, setRoleForm] = useState(() => ({
    _editId: initialRole._editId || null,
    name: initialRole.name || '',
    permissionKeys: initialRole.permissionKeys || [
      'dashboard.view',
      'bookings.view',
      'bookings.create',
      'dispatch.manage',
      'returns.manage',
      'customers.view',
    ],
  }));
  const [roleSaving, setRoleSaving] = useState(false);

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const selectedCount = (roleForm.permissionKeys || []).length;

  const handleSave = async () => {
    flushAllFastInputs();
    if (roleSaving) return;
    if (roleForm.name.trim().length < 2) {
      showAlert({
        title: 'Role Name Required',
        message: 'Enter a role name (at least 2 characters).',
        type: 'error',
      });
      return;
    }
    setRoleSaving(true);
    try {
      let createdRoleId = null;
      if (roleForm._editId) {
        await api.patch(`/roles/${roleForm._editId}`, {
          name: roleForm.name.trim(),
          permissionKeys: roleForm.permissionKeys,
        });
      } else {
        const res = await api.post('/roles', {
          name: roleForm.name.trim(),
          permissionKeys: roleForm.permissionKeys,
        });
        createdRoleId = res?.data?.role?._id || null;
      }
      onSaved?.(createdRoleId);
    } catch (err) {
      showAlert({
        title: 'Error',
        message: err.response?.data?.error || 'Could not save role',
        type: 'error',
      });
    } finally {
      setRoleSaving(false);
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
          {roleForm._editId ? 'Edit Staff Role' : 'Create Staff Role'}
        </Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <FastTextInput
          style={inputStyle}
          placeholderTextColor={themeColors.textMuted}
          placeholder="Role Name (e.g. Yard Supervisor, Driver)"
          value={roleForm.name}
          onChangeText={(v) => setRoleForm((p) => ({ ...p, name: v }))}
        />
        <Text
          style={{
            fontSize: 12,
            fontWeight: '800',
            color: themeColors.textMuted,
            marginBottom: 6,
          }}
        >
          Quick Role Templates (1-Tap)
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          {ROLE_PRESETS.map((pr) => (
            <TouchableOpacity
              key={pr.label}
              onPress={() =>
                setRoleForm((prev) => ({
                  ...prev,
                  name: prev.name || pr.label,
                  permissionKeys: pr.keys,
                }))
              }
              style={[
                styles.pill,
                { backgroundColor: themeColors.primaryLight, borderColor: themeColors.primary },
              ]}
            >
              <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.primary }}>
                {pr.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={[styles.rowBetween, { marginBottom: 10 }]}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted }}>
            Select Permissions ({selectedCount}/{ALL_PERM_KEYS.length})
          </Text>
          <TouchableOpacity
            onPress={() =>
              setRoleForm((prev) => ({
                ...prev,
                permissionKeys:
                  (prev.permissionKeys || []).length === ALL_PERM_KEYS.length ? [] : ALL_PERM_KEYS,
              }))
            }
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary }}>
              {selectedCount === ALL_PERM_KEYS.length ? 'Clear All' : 'Select All'}
            </Text>
          </TouchableOpacity>
        </View>
        {PERM_GROUPS.map((sec) => {
          const secKeys = sec.items.map((i) => i.key);
          const secSelected = secKeys.filter((k) =>
            (roleForm.permissionKeys || []).includes(k)
          ).length;
          const allSecSelected = secSelected === secKeys.length;
          return (
            <View
              key={sec.group}
              style={{
                marginBottom: 12,
                padding: 12,
                borderRadius: 12,
                backgroundColor: themeColors.card,
                borderWidth: 1,
                borderColor: themeColors.border,
              }}
            >
              <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.text }}>
                  {sec.group}{' '}
                  <Text style={{ color: themeColors.primary, fontSize: 12 }}>
                    ({secSelected}/{secKeys.length})
                  </Text>
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    setRoleForm((prev) => {
                      const cur = new Set(prev.permissionKeys || []);
                      if (allSecSelected) {
                        secKeys.forEach((k) => cur.delete(k));
                      } else {
                        secKeys.forEach((k) => cur.add(k));
                      }
                      return { ...prev, permissionKeys: Array.from(cur) };
                    })
                  }
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: allSecSelected ? themeColors.danger : themeColors.primary,
                    }}
                  >
                    {allSecSelected ? 'Clear' : 'Select All'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {sec.items.map((p) => {
                  const active = (roleForm.permissionKeys || []).includes(p.key);
                  return (
                    <TouchableOpacity
                      key={p.key}
                      onPress={() =>
                        setRoleForm((prev) => ({
                          ...prev,
                          permissionKeys: active
                            ? prev.permissionKeys.filter((k) => k !== p.key)
                            : [...prev.permissionKeys, p.key],
                        }))
                      }
                      style={[
                        styles.pill,
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          backgroundColor: themeColors.bg,
                          borderColor: themeColors.border,
                          marginRight: 0,
                        },
                        active && {
                          backgroundColor: themeColors.primary,
                          borderColor: themeColors.primary,
                        },
                      ]}
                    >
                      <Ionicons
                        name={active ? 'checkmark-circle' : 'ellipse-outline'}
                        size={14}
                        color={active ? '#fff' : themeColors.textMuted}
                      />
                      <Text
                        style={[
                          styles.pillText,
                          { color: themeColors.text },
                          active && styles.pillTextActive,
                        ]}
                      >
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        })}

        <TouchableOpacity
          disabled={roleSaving}
          style={[
            styles.primaryBtn,
            { backgroundColor: themeColors.primary, opacity: roleSaving ? 0.6 : 1 },
          ]}
          onPress={handleSave}
        >
          <Text style={styles.primaryBtnText}>
            {roleSaving ? 'Saving...' : roleForm._editId ? 'Update Role' : 'Save Role'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export const RoleFormModal = memo(function RoleFormModal({
  initialRole,
  onClose,
  onSaved,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={!!initialRole}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {initialRole ? (
        <RoleFormModalBody
          initialRole={initialRole}
          onClose={onClose}
          onSaved={onSaved}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

// 10. Branch Form Modal
function BranchFormModalBody({
  initialBranch,
  employees,
  employeesLoadedForBranch,
  onClose,
  onSaved,
  showAlert,
  themeColors,
}) {
  const [branchForm, setBranchForm] = useState(() => ({
    _editId: initialBranch._editId || null,
    name: initialBranch.name || '',
    town: initialBranch.town || '',
    phone: initialBranch.phone || '',
    staffIds: initialBranch.staffIds || [],
  }));
  const [branchSaving, setBranchSaving] = useState(false);

  const inputStyle = useMemo(
    () => [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ],
    [themeColors]
  );

  const handleSave = async () => {
    flushAllFastInputs();
    if (branchSaving) return;
    if (!branchForm.name.trim()) {
      showAlert({ title: 'Name Required', message: 'Enter branch name.', type: 'error' });
      return;
    }
    const cleanBranchPhone = branchForm.phone.trim() ? sanitizeIndianPhone(branchForm.phone) : '';
    if (cleanBranchPhone && !isValidIndianPhone(cleanBranchPhone)) {
      showAlert({
        title: 'Invalid Phone',
        message: 'Branch phone must be a valid 10-digit Indian mobile number (starts with 6-9).',
        type: 'error',
      });
      return;
    }
    setBranchSaving(true);
    try {
      const payload = {
        name: branchForm.name.trim(),
        town: branchForm.town.trim(),
        phone: cleanBranchPhone,
        ...(employeesLoadedForBranch ? { staffIds: branchForm.staffIds || [] } : {}),
      };
      if (branchForm._editId) {
        await api.patch(`/branches/${branchForm._editId}`, payload);
      } else {
        await api.post('/branches', payload);
      }
      onClose();
      onSaved?.();
    } catch (err) {
      showAlert({
        title: 'Could Not Save Branch',
        message: err.response?.data?.error || 'Failed to save branch',
        type: 'error',
      });
    } finally {
      setBranchSaving(false);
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
          {branchForm._editId ? 'Edit Branch / Yard' : 'Add Branch / Yard'}
        </Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close" size={26} color={themeColors.text} />
        </TouchableOpacity>
      </View>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
        >
          <FastTextInput
            style={inputStyle}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Branch Name *"
            value={branchForm.name}
            onChangeText={(v) => setBranchForm((p) => ({ ...p, name: v }))}
          />
          <FastTextInput
            style={inputStyle}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Town / City"
            value={branchForm.town}
            onChangeText={(v) => setBranchForm((p) => ({ ...p, town: v }))}
          />
          <FastTextInput
            style={inputStyle}
            placeholderTextColor={themeColors.textMuted}
            placeholder="Contact Phone"
            keyboardType="phone-pad"
            maxLength={14}
            value={branchForm.phone}
            onChangeText={(v) => setBranchForm((p) => ({ ...p, phone: v }))}
            onBlur={(e) => {
              const raw = e?.nativeEvent?.text ?? branchForm.phone;
              const cleaned = sanitizeIndianPhone(raw);
              if (cleaned !== raw) setBranchForm((p) => ({ ...p, phone: cleaned }));
            }}
          />
          {employeesLoadedForBranch && employees.some((m) => !m.isOwner) && (
            <View style={{ marginBottom: 14 }}>
              <Text
                style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}
              >
                Assign Staff (Optional)
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {employees
                  .filter((m) => !m.isOwner)
                  .map((m) => {
                    const active = (branchForm.staffIds || []).includes(m._id);
                    return (
                      <TouchableOpacity
                        key={m._id}
                        onPress={() =>
                          setBranchForm((prev) => ({
                            ...prev,
                            staffIds: active
                              ? (prev.staffIds || []).filter((id) => id !== m._id)
                              : [...(prev.staffIds || []), m._id],
                          }))
                        }
                        style={[
                          styles.pill,
                          {
                            backgroundColor: themeColors.card,
                            borderColor: themeColors.border,
                            marginRight: 0,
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
                          {m.userId?.name || 'Staff'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
              </View>
            </View>
          )}
          <TouchableOpacity
            disabled={branchSaving}
            style={[
              styles.primaryBtn,
              { backgroundColor: themeColors.primary, opacity: branchSaving ? 0.6 : 1 },
            ]}
            onPress={handleSave}
          >
            <Text style={styles.primaryBtnText}>
              {branchSaving
                ? 'Saving...'
                : branchForm._editId
                  ? 'Update Branch'
                  : 'Save Branch'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export const BranchFormModal = memo(function BranchFormModal({
  initialBranch,
  employees,
  employeesLoadedForBranch,
  onClose,
  onSaved,
  showAlert,
  themeColors,
}) {
  return (
    <Modal
      visible={!!initialBranch}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {initialBranch ? (
        <BranchFormModalBody
          initialBranch={initialBranch}
          employees={employees}
          employeesLoadedForBranch={employeesLoadedForBranch}
          onClose={onClose}
          onSaved={onSaved}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      ) : null}
    </Modal>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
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
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
  },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.text },
  pillTextActive: { color: '#fff' },
  primaryBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginBottom: 14,
  },
  primaryBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  smallBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  smallBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  listCard: {
    backgroundColor: colors.card,
    padding: 14,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  itemTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
});

