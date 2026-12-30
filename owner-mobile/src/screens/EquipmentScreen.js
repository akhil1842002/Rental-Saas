import { useCallback, useEffect, useRef, useState } from 'react';
import { ReqStar } from '../components/ReqStar';
import { useFocusEffect } from '@react-navigation/native';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import { colors, shadow } from '../theme';
import { formatINR } from '../utils/format';
import { DatePickerField } from '../components/DatePickerField';

const UNIT_ORDER = ['hour', 'day', 'week', 'month', 'acre', 'fixed'];

const getAllowedUnits = (category) => {
  const raw = (category?.enabledRentalUnits || [])
    .map((u) => (u === 'quantity' ? 'day' : u === 'custom' ? 'fixed' : u))
    .filter((u) => UNIT_ORDER.includes(u));
  const unique = Array.from(new Set(raw.length ? raw : ['day']));
  return unique.sort((a, b) => UNIT_ORDER.indexOf(a) - UNIT_ORDER.indexOf(b));
};

const formatPaiseForInput = (paise) => (paise > 0 ? String(Number((paise / 100).toFixed(2))) : '');

const UNIT_RATE_META = {
  hour: { attrKey: 'hourlyRate', rateKey: 'hourlyPaise', label: 'Hourly Rental Rate (₹)', placeholder: 'e.g. 250' },
  day: { attrKey: 'dailyRate', rateKey: 'dailyPaise', label: 'Daily Rental Rate (₹)', placeholder: 'e.g. 1200' },
  week: { attrKey: 'weeklyRate', rateKey: 'weeklyPaise', label: 'Weekly Rental Rate (₹)', placeholder: 'e.g. 6000' },
  month: { attrKey: 'monthlyRate', rateKey: 'monthlyPaise', label: 'Monthly Rental Rate (₹)', placeholder: 'e.g. 20000' },
  acre: { attrKey: 'perAcreRate', rateKey: 'acrePaise', label: 'Per Acre Rate (₹)', placeholder: 'e.g. 800' },
  quantity: { attrKey: 'quantityRate', rateKey: 'quantityPaise', label: 'Per Unit / Day Rate (₹)', placeholder: 'e.g. 50' },
  fixed: { attrKey: 'customRate', rateKey: 'customPaise', label: 'Load / Fixed Rate (₹)', placeholder: 'e.g. 1500' },
  custom: { attrKey: 'customRate', rateKey: 'customPaise', label: 'Custom Unit Rate (₹)', placeholder: 'e.g. 500' },
};

const ALL_RATE_ATTR_KEYS = [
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

export function EquipmentScreen({ refreshKey }) {
  const { themeColors, fs, t, can, hasFeature } = useAuth();
  const { showAlert, showConfirm } = usePopup();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [branches, setBranches] = useState([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [branchId, setBranchId] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [openAdd, setOpenAdd] = useState(false);
  const [openBulk, setOpenBulk] = useState(false);
  const [bulkCatSlug, setBulkCatSlug] = useState('');
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkCatPickerOpen, setBulkCatPickerOpen] = useState(false);
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [catSearch, setCatSearch] = useState('');
  const [branchPickerTarget, setBranchPickerTarget] = useState(null);
  const [branchSearch, setBranchSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ branchId: '', subcategorySlug: '', defaultUnit: 'day' });
  const [editAttrValues, setEditAttrValues] = useState({});
  const [editCustomFields, setEditCustomFields] = useState([]);
  const [editErrors, setEditErrors] = useState({});
  const [newAssetCode, setNewAssetCode] = useState('');
  const [editingAssetId, setEditingAssetId] = useState(null);

  const [categorySlug, setCategorySlug] = useState('');
  const [subcategorySlug, setSubcategorySlug] = useState('');
  const [defaultUnit, setDefaultUnit] = useState('day');
  const [attrValues, setAttrValues] = useState({});
  const [customFields, setCustomFields] = useState([]);
  const [sessionAdded, setSessionAdded] = useState([]);
  const [returnToAddAfterEdit, setReturnToAddAfterEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newCustomLabel, setNewCustomLabel] = useState('');
  const [newCustomValue, setNewCustomValue] = useState('');
  const [errors, setErrors] = useState({});
  const [loadingMore, setLoadingMore] = useState(false);
  const [eqPagination, setEqPagination] = useState({ page: 1, total: 0, hasMore: false });
  const eqPageRef = useRef(1);
  eqPageRef.current = eqPagination?.page || 1;

  const load = useCallback(async (silent = false, targetPage = 1, append = false) => {
    if (!silent && !append) setRefreshing(true);
    if (append) setLoadingMore(true);
    try {
      const params = {
        page: targetPage,
        limit: 20,
        ...(branchFilter !== 'all' ? { branchId: branchFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      };
      const [eqRes, catRes, brRes] = await Promise.all([
        api.get('/equipment', { params }),
        append ? Promise.resolve(null) : api.get('/categories'),
        append ? Promise.resolve(null) : api.get('/branches').catch(() => ({ data: { branches: [] } })),
      ]);
      const nextList = eqRes.data.equipment || [];
      setItems((prev) => (append ? [...prev, ...nextList] : nextList));
      if (eqRes.data?.pagination) {
        setEqPagination(eqRes.data.pagination);
      } else {
        setEqPagination({ page: targetPage, total: nextList.length, hasMore: false });
      }
      if (catRes) {
        const cats = catRes.data.categories || [];
        setCategories(cats);
        if (cats[0]) {
          setCategorySlug((prev) => (cats.find((c) => c.slug === prev) ? prev : cats[0].slug));
        }
      }
      if (brRes) {
        const brs = brRes.data.branches || [];
        setBranches(brs);
        if (brs[0]) {
          setBranchId((prev) => prev || brs[0]._id);
        }
      }
    } catch {
      // ignore silent poll errors
    } finally {
      setInitialLoading(false);
      if (!silent && !append) setRefreshing(false);
      if (append) setLoadingMore(false);
    }
  }, [branchFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => load(true, 1, false), search.trim() ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, refreshKey]);

  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        if (eqPageRef.current <= 1) load(true, 1, false);
      }, 15000);
      return () => {
        clearInterval(timer);
      };
    }, [load])
  );

  useFocusEffect(
    useCallback(() => {
      return () => {
        setOpenAdd(false);
        setOpenBulk(false);
        setEditTarget(null);
        setDetailTarget(null);
        setReturnToAddAfterEdit(false);
        setCatPickerOpen(false);
        setBranchPickerTarget(null);
        setEditingAssetId(null);
        setNewAssetCode('');
        setEditErrors({});
        setErrors({});
      };
    }, [])
  );

  const selectedCategory = categories.find((c) => c.slug === categorySlug);
  const editCategory = editTarget ? categories.find((c) => c.slug === editTarget.categorySlug) : null;

  const getInitialCategoryUnit = (category) => {
    const allowed = getAllowedUnits(category);
    const rawFirst = category?.enabledRentalUnits?.[0];
    const normFirst = rawFirst === 'quantity' ? 'day' : rawFirst === 'custom' ? 'fixed' : rawFirst;
    return allowed.includes(normFirst) ? normFirst : (allowed[0] || 'day');
  };

  const handleSelectCategory = (slug) => {
    const nextCat = categories.find((c) => c.slug === slug);
    setCategorySlug(slug);
    setSubcategorySlug('');
    setDefaultUnit(getInitialCategoryUnit(nextCat));
    setAttrValues({});
    setErrors({});
  };

  const getEffectiveAttributes = (category, subSlug = '') => {
    if (!category) return [];
    if (subSlug) {
      const sub = (category.subcategories || []).find((s) => s.slug === subSlug && s.isActive !== false);
      const subAttrs = (sub?.attributes || [])
        .filter((a) => a.isActive !== false)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      if (subAttrs.length > 0) return subAttrs;
    }
    return (category.attributes || [])
      .filter((a) => a.isActive !== false)
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  };

  const isAttrHiddenForTracking = (key, trackingVal) => {
    const raw = String(trackingVal || '').toLowerCase();
    const isBulk = raw.includes('bulk') || raw === 'quantity';
    const isIndividual = raw.includes('individual') || raw === 'serialized';
    if (isIndividual && key === 'totalQuantity') return true;
    if (isBulk && ['machineCode', 'registrationNumber', 'serialNumber', 'assetCode'].includes(key)) return true;
    return false;
  };

  const validateDynamicAttrs = (category, subSlug, values, nextErrors) => {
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

  const getEffectiveUnit = (category, selectedUnit) => {
    const units = getAllowedUnits(category);
    const normalized = selectedUnit === 'quantity' ? 'day' : selectedUnit === 'custom' ? 'fixed' : selectedUnit;
    return units.includes(normalized) ? normalized : units[0];
  };

  const buildRatesPayload = (values) => {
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

  const validate = () => {
    const nextErrors = {};
    if (!categorySlug) {
      nextErrors.categorySlug = 'Please select a category';
    }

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

  const mergePendingCustomField = (list) => {
    if (newCustomLabel.trim() && newCustomValue.trim()) {
      const label = newCustomLabel.trim();
      const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      return [...list, { key, label, value: newCustomValue.trim() }];
    }
    return list;
  };

  const resetAddForm = (keepCategory = false) => {
    if (!keepCategory) {
      const defCat = categories[0];
      setCategorySlug(defCat?.slug || '');
      setDefaultUnit(getInitialCategoryUnit(defCat));
      setBranchId(branches[0]?._id || '');
      setSessionAdded([]);
    }
    setSubcategorySlug('');
    setAttrValues({});
    setCustomFields([]);
    setNewCustomLabel('');
    setNewCustomValue('');
    setErrors({});
    setCatSearch('');
    setBranchSearch('');
    setCatPickerOpen(false);
    setBranchPickerTarget(null);
    setReturnToAddAfterEdit(false);
  };

  const handleAdd = async (keepOpen = false) => {
    if (!validate() || saving) return;
    setSaving(true);
    try {
      const finalCustomFields = mergePendingCustomField(customFields);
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
      resetAddForm(keepOpen);
      load();
      if (keepOpen) {
        if (res.data?.equipment) {
          setSessionAdded((prev) => [res.data.equipment, ...prev]);
        }
        showAlert({ title: 'Saved', message: 'Item added! Ready to add another in this category.', type: 'success' });
      } else {
        setOpenAdd(false);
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

  const openEditModal = (eq, focusAsset = null) => {
    const eqCat = categories.find((c) => c.slug === eq.categorySlug);
    const normalizedEqUnit = eq.defaultUnit === 'quantity' ? 'day' : eq.defaultUnit === 'custom' ? 'fixed' : (eq.defaultUnit || 'day');
    setEditTarget(eq);
    setEditingAssetId(focusAsset?._id || null);
    setNewAssetCode(focusAsset?.assetCode || '');
    setEditForm({
      branchId: eq.branchId?._id || eq.branchId || '',
      subcategorySlug: eq.subcategorySlug || '',
      defaultUnit: eqCat ? getEffectiveUnit(eqCat, normalizedEqUnit) : normalizedEqUnit,
    });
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
    setEditAttrValues(prefilled);
    setEditCustomFields(Array.isArray(eq.customFields) ? eq.customFields.map((f) => ({ ...f })) : []);
    setNewCustomLabel('');
    setNewCustomValue('');
    setEditErrors({});
  };

  const closeEditModal = () => {
    setEditTarget(null);
    setEditingAssetId(null);
    setNewAssetCode('');
    setEditErrors({});
    setBranchPickerTarget(null);
    if (returnToAddAfterEdit) {
      setReturnToAddAfterEdit(false);
      setOpenAdd(true);
    }
  };

  const handleSaveEdit = async () => {
    if (saving || !editTarget) return;
    const nextErrors = {};
    const effUnit = getEffectiveUnit(editCategory, editForm.defaultUnit || editTarget.defaultUnit || 'day');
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
      if (editAttrValues.hourlyRate !== undefined) nextRates.hourlyPaise = toPaise(editAttrValues.hourlyRate);
      if (editAttrValues.weeklyRate !== undefined) nextRates.weeklyPaise = toPaise(editAttrValues.weeklyRate);
      if (editAttrValues.monthlyRate !== undefined) nextRates.monthlyPaise = toPaise(editAttrValues.monthlyRate);
      if (editAttrValues.perAcreRate !== undefined) nextRates.acrePaise = toPaise(editAttrValues.perAcreRate);
      const customVal = editAttrValues.customRate ?? editAttrValues.custom_rate ?? editAttrValues.custom_rental_rate;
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

      const finalEditCustomFields = mergePendingCustomField(editCustomFields);
      const res = await api.patch(`/equipment/${editTarget._id}`, {
        branchId: editForm.branchId || null,
        subcategorySlug: editForm.subcategorySlug || '',
        defaultUnit: effUnit,
        rates: nextRates,
        attributes: editAttrValues,
        customFields: finalEditCustomFields,
      });
      const updatedEq = res.data?.equipment;
      if (updatedEq) {
        setSessionAdded((prev) => prev.map((x) => (x._id === updatedEq._id ? updatedEq : x)));
        setItems((prev) =>
          prev.map((x) => (x._id === updatedEq._id ? { ...x, ...updatedEq } : x))
        );
      }
      setNewCustomLabel('');
      setNewCustomValue('');
      closeEditModal();
      showAlert({ title: 'Updated', message: 'Equipment updated successfully', type: 'success' });
      load();
    } catch (err) {
      showAlert({ title: 'Update Failed', message: err.response?.data?.error || 'Could not update equipment', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddAsset = async () => {
    if (saving) return;
    if (!newAssetCode.trim()) {
      showAlert({ title: 'Asset Code Required', message: 'Enter a machine / registration code', type: 'error' });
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
          setEditTarget((prev) =>
            prev
              ? {
                ...prev,
                assets: (prev.assets || []).map((a) => (a._id === editingAssetId ? updatedAsset : a)),
              }
              : prev
          );
        }
        setEditingAssetId(null);
        setNewAssetCode('');
        load();
      } else {
        const res = await api.post(`/equipment/${editTarget._id}/assets`, {
          assetCode: newAssetCode.trim(),
          status: 'available',
        });
        const created = res.data?.asset;
        if (created) {
          setEditTarget((prev) =>
            prev ? { ...prev, assets: [...(prev.assets || []), created] } : prev
          );
        }
        setNewAssetCode('');
        load();
      }
    } catch (err) {
      showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not save asset unit', type: 'error' });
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
          setEditTarget((prev) =>
            prev
              ? { ...prev, assets: (prev.assets || []).filter((a) => a._id !== asset._id) }
              : prev
          );
          load();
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

  const handleToggleAssetStatus = (asset) => {
    if (!['available', 'inactive', 'maintenance'].includes(asset.status)) return;
    if (asset.status === 'maintenance') {
      showAlert({
        title: 'Under Maintenance',
        message: 'This unit is in maintenance. Go to More → Maintenance to complete or close the open maintenance record.',
        type: 'info',
      });
      return;
    }
    const nextStatus = asset.status === 'available' ? 'inactive' : 'available';
    showConfirm({
      title: nextStatus === 'inactive' ? 'Mark Inactive' : 'Mark Available',
      message: `Change ${asset.assetCode} status from ${asset.status} to ${nextStatus}?`,
      confirmText: 'Update',
      onConfirm: async () => {
        try {
          await api.patch(`/assets/${asset._id}`, { status: nextStatus });
          setDetailTarget((prev) => {
            if (!prev) return prev;
            const nextAssets = (prev.assets || []).map((a) =>
              a._id === asset._id ? { ...a, status: nextStatus } : a
            );
            const nextAvail = nextAssets.filter((a) => a.status === 'available').length;
            const nextMaint = nextAssets.filter((a) => a.status === 'maintenance').length;
            const nextInact = nextAssets.filter((a) => a.status === 'inactive').length;
            return {
              ...prev,
              assets: nextAssets,
              assetSummary: {
                ...(prev.assetSummary || {}),
                available: nextAvail,
                maintenance: nextMaint,
                inactive: nextInact,
              },
            };
          });
          load();
        } catch (err) {
          showAlert({ title: 'Update Failed', message: err.response?.data?.error || 'Could not update asset', type: 'error' });
        }
      },
    });
  };

  const handleDeleteEquipment = (eq) => {
    showConfirm({
      title: 'Delete Equipment?',
      message: `Delete "${eq.name}" and its units? Allowed only when there are no active or confirmed orders.`,
      confirmText: 'Delete',
      danger: true,
      onConfirm: async () => {
        try {
          await api.delete(`/equipment/${eq._id}`);
          if (detailTarget?._id === eq._id) setDetailTarget(null);
          load();
        } catch (err) {
          showAlert({
            title: 'Cannot Delete',
            message: err.response?.data?.error || 'Could not delete equipment',
            type: 'error',
          });
        }
      },
    });
  };

  const renderUnitAndRateSelector = (category, currentUnit, onSelectUnit, values, setValues, errorMsg, onClearError) => {
    const units = getAllowedUnits(category);
    const activeUnit = getEffectiveUnit(category, currentUnit);
    const meta = UNIT_RATE_META[activeUnit] || UNIT_RATE_META.day;
    const rateVal = values?.[meta.attrKey];
    const enteredCount = units.filter((u) => {
      const m = UNIT_RATE_META[u];
      return m && Number(values?.[m.attrKey]) > 0;
    }).length;

    return (
      <View style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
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
                  borderColor: active ? themeColors.primary : hasRate ? themeColors.success : themeColors.border,
                }}
              >
                <Text style={{ color: active ? '#fff' : themeColors.text, fontWeight: '700', fontSize: 13, textTransform: 'capitalize' }}>
                  {u === 'fixed' ? 'Load / Fixed' : u}{hasRate && !active ? ' ✓' : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={{ marginTop: 12 }}>
          {(() => {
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
              <>
                <Text style={[styles.sectionLabel, { color: themeColors.text }]}>{rateLabel}<ReqStar /></Text>
                <TextInput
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
                  keyboardType="numeric"
                  value={rateVal !== undefined && rateVal !== null ? String(rateVal) : ''}
                  onChangeText={(v) => {
                    onClearError?.();
                    setValues((p) => ({ ...p, [meta.attrKey]: v }));
                  }}
                />
                <Text style={{ fontSize: 11, color: themeColors.textMuted, fontWeight: '600', marginBottom: 6 }}>
                  {rateHint}
                </Text>
              </>
            );
          })()}
          {!!errorMsg && <Text style={[styles.errorText, { color: themeColors.danger }]}>{errorMsg}</Text>}
        </View>
      </View>
    );
  };

  const renderDynamicFields = (category, subSlug, values, setValues, fieldErrors, setFieldErrors, skipKeys = []) => {
    const activeAttrs = getEffectiveAttributes(category, subSlug);
    if (!activeAttrs.length) return null;
    const subObj = (category?.subcategories || []).find((s) => s.slug === subSlug && s.isActive !== false);

    return (
      <View style={[styles.dynamicBox, { backgroundColor: themeColors.primaryLight }]}>
        <Text style={[styles.dynamicTitle, { color: themeColors.primary }]}>
          {subObj?.name || category.name} Fields
        </Text>
        {activeAttrs.map((attr) => {
          if (ALL_RATE_ATTR_KEYS.includes(attr.key) || skipKeys.includes(attr.key)) return null;
          if (isAttrHiddenForTracking(attr.key, values.trackingType)) return null;
          const val = values[attr.key];
          const errKey = `attr_${attr.key}`;
          const errMsg = fieldErrors[errKey];

          if (attr.type === 'boolean') {
            return (
              <View key={attr.key} style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: themeColors.text }]}>
                  {attr.label}{attr.required && <ReqStar />}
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
                  {attr.label}{attr.required && <ReqStar />}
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
                        val === opt && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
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
                  {attr.label}{attr.required && <ReqStar />}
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
                          { marginRight: 0, backgroundColor: themeColors.card, borderColor: themeColors.border },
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
                {(attr.unit && attr.unit.includes('₹')
                  ? attr.label.replace(/\s*\(₹\)/g, '')
                  : attr.label)}
                {attr.unit ? ` (${attr.unit})` : ''}
                {attr.required && <ReqStar />}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
                  errMsg && styles.inputError,
                ]}
                placeholderTextColor={themeColors.textMuted}
                placeholder={attr.type === 'date' ? 'YYYY-MM-DD' : `Enter ${attr.label}`}
                keyboardType={
                  attr.type === 'number'
                    ? 'numeric'
                    : attr.type === 'decimal'
                      ? 'decimal-pad'
                      : 'default'
                }
                value={val !== undefined ? String(val) : ''}
                onChangeText={(v) => {
                  setFieldErrors((prev) => ({ ...prev, [errKey]: '' }));
                  setValues((prev) => ({ ...prev, [attr.key]: v }));
                }}
              />
              {errMsg && <Text style={styles.errorText}>{errMsg}</Text>}
            </View>
          );
        })}
      </View>
    );
  };

  const renderCustomFieldsEditor = (list, setList) => {
    const addCustom = () => {
      if (!newCustomLabel.trim() || !newCustomValue.trim()) {
        showAlert({ title: 'Required', message: 'Enter both field name and value', type: 'error' });
        return;
      }
      const label = newCustomLabel.trim();
      const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      setList([...list, { key, label, value: newCustomValue.trim() }]);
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
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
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
            <Text style={{ fontSize: 11, fontWeight: '700', color: list.length > 0 ? themeColors.primary : themeColors.textMuted }}>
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
                  <Text style={{ fontSize: 11, fontWeight: '800', color: themeColors.primary, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                    {cf.label}
                  </Text>
                  <TextInput
                    style={{ fontSize: 14, fontWeight: '700', color: themeColors.text, paddingVertical: 2 }}
                    value={String(cf.value ?? '')}
                    placeholder="Enter value..."
                    placeholderTextColor={themeColors.textMuted}
                    onChangeText={(val) =>
                      setList(list.map((item, i) => (i === idx ? { ...item, value: val } : item)))
                    }
                  />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <TouchableOpacity
                    onPress={() => {
                      setNewCustomLabel(cf.label || '');
                      setNewCustomValue(String(cf.value ?? ''));
                      setList(list.filter((_, i) => i !== idx));
                    }}
                    style={{ padding: 6, borderRadius: 8, backgroundColor: themeColors.primaryLight }}
                  >
                    <Ionicons name="create-outline" size={16} color={themeColors.primary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setList(list.filter((_, i) => i !== idx))}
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
                onPress={() => setNewCustomLabel(preset)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 14,
                  backgroundColor: newCustomLabel === preset ? themeColors.primary : themeColors.bg,
                  borderWidth: 1,
                  borderColor: newCustomLabel === preset ? themeColors.primary : themeColors.border,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: newCustomLabel === preset ? '#fff' : themeColors.textMuted }}>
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
            <TextInput
              style={[
                styles.input,
                { marginBottom: 0, paddingVertical: 10, fontSize: 14, borderRadius: 10, backgroundColor: themeColors.bg, borderColor: themeColors.border, color: themeColors.text },
              ]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="e.g. Brand"
              value={newCustomLabel}
              onChangeText={setNewCustomLabel}
            />
          </View>
          <View>
            <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted, marginBottom: 4 }}>
              Value
            </Text>
            <TextInput
              style={[
                styles.input,
                { marginBottom: 0, paddingVertical: 10, fontSize: 14, borderRadius: 10, backgroundColor: themeColors.bg, borderColor: themeColors.border, color: themeColors.text },
              ]}
              placeholderTextColor={themeColors.textMuted}
              placeholder="e.g. Sony"
              value={newCustomValue}
              onChangeText={setNewCustomValue}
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
          <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13 }}>Add Custom Field</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const handleDownloadSample = async () => {
    const slug = bulkCatSlug || categorySlug || categories[0]?.slug;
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
    if (bulkImporting) return;
    const slug = bulkCatSlug || categorySlug || categories[0]?.slug;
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
        load();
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

  const toggleSelectId = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkDelete = () => {
    if (!selectedIds.length || bulkDeleting) return;
    showConfirm({
      title: `Delete ${selectedIds.length} Equipment?`,
      message: 'Selected items with active or confirmed bookings will be skipped.',
      confirmText: 'Delete Selected',
      danger: true,
      onConfirm: async () => {
        setBulkDeleting(true);
        try {
          const results = await Promise.allSettled(
            selectedIds.map((id) => api.delete(`/equipment/${id}`))
          );
          const failed = results.filter((r) => r.status === 'rejected').length;
          setSelectMode(false);
          setSelectedIds([]);
          load();
          if (failed > 0) {
            showAlert({
              title: 'Partial Delete',
              message: `${results.length - failed} deleted, ${failed} skipped (active/confirmed bookings).`,
              type: 'info',
            });
          }
        } finally {
          setBulkDeleting(false);
        }
      },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
      <View style={[styles.headerRow, { flexWrap: 'wrap', gap: 8 }]}>
        <Text style={[styles.heading, { color: themeColors.text, flexShrink: 1 }]}>Equipment & Assets</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {items.length > 0 && can('equipment.archive') && (
            <TouchableOpacity
              style={[
                styles.addBtn,
                {
                  backgroundColor: selectMode ? themeColors.dangerLight : themeColors.card,
                  borderWidth: 1,
                  borderColor: selectMode ? colors.danger : themeColors.border,
                  paddingHorizontal: 10,
                },
              ]}
              onPress={() => {
                setSelectMode((prev) => !prev);
                setSelectedIds([]);
              }}
            >
              <Ionicons
                name={selectMode ? 'close' : 'checkbox-outline'}
                size={16}
                color={selectMode ? colors.danger : themeColors.text}
              />
              <Text style={[styles.addBtnText, { color: selectMode ? colors.danger : themeColors.text, fontSize: 12 }]}>
                {selectMode ? 'Cancel' : 'Select'}
              </Text>
            </TouchableOpacity>
          )}
          {can('equipment.create') && (
            <TouchableOpacity
              style={[
                styles.addBtn,
                {
                  backgroundColor: themeColors.card,
                  borderWidth: 1,
                  borderColor: hasFeature('bulkImport') ? themeColors.primary : themeColors.border,
                  paddingHorizontal: 10,
                },
              ]}
              onPress={() => {
                if (!hasFeature('bulkImport')) {
                  showAlert({
                    title: 'Upgrade Required',
                    message: 'Bulk CSV Import is available on the Professional plan (₹699/mo). Upgrade in More → Subscription.',
                    type: 'info',
                  });
                  return;
                }
                setBulkCatSlug((prev) => (categories.find((c) => c.slug === prev) ? prev : categorySlug || categories[0]?.slug || ''));
                setBulkError('');
                setBulkResult(null);
                setOpenBulk(true);
              }}
            >
              <Ionicons
                name={hasFeature('bulkImport') ? 'cloud-upload-outline' : 'lock-closed-outline'}
                size={15}
                color={hasFeature('bulkImport') ? themeColors.primary : themeColors.textMuted}
              />
              <Text
                style={[
                  styles.addBtnText,
                  {
                    color: hasFeature('bulkImport') ? themeColors.primary : themeColors.textMuted,
                    fontSize: 12,
                  },
                ]}
              >
                CSV Import
              </Text>
            </TouchableOpacity>
          )}
          {can('equipment.create') && (
            <TouchableOpacity
              style={[styles.addBtn, { backgroundColor: themeColors.primary, paddingHorizontal: 12 }]}
              onPress={() => {
                resetAddForm(false);
                setOpenAdd(true);
              }}
            >
              <Ionicons name="add" size={17} color="#fff" />
              <Text style={[styles.addBtnText, { fontSize: 13 }]}>Add</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {selectMode && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            marginTop: 10,
            gap: 8,
          }}
        >
          <TouchableOpacity
            onPress={() => {
              if (selectedIds.length === items.length) {
                setSelectedIds([]);
              } else {
                setSelectedIds(items.map((x) => x._id));
              }
            }}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 10,
              backgroundColor: themeColors.card,
              borderWidth: 1,
              borderColor: themeColors.border,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.text }}>
              {selectedIds.length === items.length ? 'Clear All' : `Select All (${items.length})`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={!selectedIds.length || bulkDeleting}
            onPress={handleBulkDelete}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 10,
              backgroundColor: colors.danger,
              opacity: !selectedIds.length || bulkDeleting ? 0.5 : 1,
            }}
          >
            {bulkDeleting ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Ionicons name="trash-outline" size={15} color="#fff" />
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#fff' }}>
                  Delete ({selectedIds.length})
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      <View style={{ paddingHorizontal: 16, marginTop: 10, marginBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: themeColors.card,
              borderColor: themeColors.border,
              borderWidth: 1,
              borderRadius: 12,
              paddingHorizontal: 12,
              height: 44,
            }}
          >
            <Ionicons name="search" size={18} color={themeColors.textMuted} style={{ marginRight: 8 }} />
            <TextInput
              style={{ flex: 1, color: themeColors.text, fontSize: fs(14) }}
              placeholder="Search equipment, brand, asset code..."
              placeholderTextColor={themeColors.textMuted}
              value={search}
              onChangeText={setSearch}
            />
            {!!search && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={18} color={themeColors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            onPress={() => setFilterModalOpen(true)}
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: (statusFilter !== 'all' || branchFilter !== 'all') ? themeColors.primaryLight : themeColors.card,
              borderWidth: 1,
              borderColor: (statusFilter !== 'all' || branchFilter !== 'all') ? themeColors.primary : themeColors.border,
            }}
          >
            <Ionicons
              name="options-outline"
              size={21}
              color={(statusFilter !== 'all' || branchFilter !== 'all') ? themeColors.primary : themeColors.text}
            />
            {(statusFilter !== 'all' || branchFilter !== 'all') && (
              <View
                style={{
                  position: 'absolute',
                  top: 7,
                  right: 7,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: themeColors.primary,
                }}
              />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {(statusFilter !== 'all' || branchFilter !== 'all') && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary, flex: 1 }} numberOfLines={1}>
            Filter: {statusFilter !== 'all' ? statusFilter.toUpperCase() : 'All Status'}
            {branchFilter !== 'all' ? ` • ${branches.find((b) => b._id === branchFilter)?.name || 'Branch'}` : ''}
          </Text>
          <TouchableOpacity
            onPress={() => {
              setStatusFilter('all');
              setBranchFilter('all');
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.danger }}>Reset</Text>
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
              <Text style={{ fontSize: 16, fontWeight: '800', color: themeColors.text }}>Filter Equipment</Text>
              <TouchableOpacity onPress={() => setFilterModalOpen(false)}>
                <Ionicons name="close" size={24} color={themeColors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 8 }}>Status</Text>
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
                      backgroundColor: active ? (st.key === 'inactive' ? '#DC2626' : themeColors.primary) : themeColors.bg,
                      borderColor: active ? (st.key === 'inactive' ? '#DC2626' : themeColors.primary) : themeColors.border,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#fff' : themeColors.text }}>
                      {st.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {branches.length > 0 && (
              <>
                <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 8 }}>Branch</Text>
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
                    <Text style={{ fontSize: 12, fontWeight: '700', color: branchFilter === 'all' ? '#fff' : themeColors.text }}>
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
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#fff' : themeColors.text }}>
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
                <Text style={{ fontSize: 14, fontWeight: '700', color: themeColors.text }}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setFilterModalOpen(false)}
                style={{
                  flex: 2,
                  paddingVertical: 13,
                  borderRadius: 12,
                  alignItems: 'center',
                  backgroundColor: themeColors.primary,
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#fff' }}>Apply Filters</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <FlatList
        data={items.filter((eq) => {
          if (!eq) return false;
          if (statusFilter === 'available' && (eq.assetSummary?.available ?? 0) <= 0) return false;
          if (statusFilter === 'rented' && (eq.assetSummary?.rented || 0) <= 0) return false;
          if (statusFilter === 'maintenance' && (eq.assetSummary?.maintenance ?? 0) <= 0) return false;
          if (statusFilter === 'inactive' && (eq.assetSummary?.inactive ?? 0) <= 0) return false;
          const q = search.trim().toLowerCase();
          if (!q) return true;
          return (
            (eq.name || '').toLowerCase().includes(q) ||
            (eq.brand || '').toLowerCase().includes(q) ||
            (eq.model || '').toLowerCase().includes(q) ||
            (eq.categorySlug || '').toLowerCase().includes(q) ||
            (eq.assets || []).some((a) => (a?.assetCode || '').toLowerCase().includes(q))
          );
        })}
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
                {t.loadingEquipment}
              </Text>
            </View>
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 60 }}>
              <Ionicons name="construct-outline" size={40} color={themeColors.textMuted} />
              <Text style={{ color: themeColors.textMuted, fontSize: 15, fontWeight: '700', marginTop: 10 }}>
                {t.noDataFound}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          eqPagination?.hasMore ? (
            <TouchableOpacity
              disabled={loadingMore}
              onPress={() => load(true, (eqPagination.page || 1) + 1, true)}
              style={{
                marginHorizontal: 14,
                marginVertical: 12,
                paddingVertical: 12,
                borderRadius: 12,
                backgroundColor: themeColors.primaryLight,
                alignItems: 'center',
              }}
            >
              <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13 }}>
                {loadingMore ? 'Loading more...' : `Load More (${items.length} of ${eqPagination.total})`}
              </Text>
            </TouchableOpacity>
          ) : null
        }
        renderItem={({ item: eq }) => {
          const eqCategory = categories.find((c) => c.slug === eq.categorySlug);
          const activeAttrList = getEffectiveAttributes(eqCategory, eq.subcategorySlug);
          const activeAttrMap = new Map(activeAttrList.map((a) => [a.key, a]));
          const attrs = eq.attributes
            ? Object.entries(eq.attributes).filter(([k]) => activeAttrMap.has(k))
            : [];
          const subcatName = (eqCategory?.subcategories || []).find((s) => s.slug === eq.subcategorySlug)?.name;
          const isChecked = selectedIds.includes(eq._id);
          return (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => (selectMode ? toggleSelectId(eq._id) : setDetailTarget(eq))}
              style={[
                styles.card,
                shadow,
                {
                  backgroundColor: themeColors.card,
                  borderColor: selectMode && isChecked ? themeColors.primary : themeColors.border,
                  borderWidth: selectMode && isChecked ? 1.5 : 1,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                {selectMode && (
                  <Ionicons
                    name={isChecked ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={isChecked ? themeColors.primary : themeColors.textMuted}
                    style={{ marginRight: 8 }}
                  />
                )}
                <Text style={[styles.name, { color: themeColors.text, flex: 1, paddingRight: 8, fontSize: fs(16) }]} numberOfLines={1}>
                  {eq.name}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[styles.availPill, { backgroundColor: themeColors.secondaryLight }]}>
                    <Text style={[styles.availText, { color: themeColors.secondary, fontSize: fs(12) }]}>
                      {eq.assetSummary?.available ?? 0} / {eq.assetSummary?.total ?? 0} Avail
                    </Text>
                  </View>
                  {can('equipment.edit') && (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation?.();
                        openEditModal(eq);
                      }}
                      style={[styles.editChip, { backgroundColor: themeColors.primaryLight }]}
                    >
                      <Ionicons name="create-outline" size={16} color={themeColors.primary} />
                    </TouchableOpacity>
                  )}
                  {can('equipment.archive') && (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation?.();
                        handleDeleteEquipment(eq);
                      }}
                      style={[styles.editChip, { backgroundColor: themeColors.dangerLight }]}
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              <Text style={[styles.meta, { color: themeColors.textMuted, fontSize: fs(13) }]}>
                {eqCategory?.name || eq.categorySlug} • {eq.trackingType} • Daily: {formatINR(eq.rates?.dailyPaise)}
                {eq.branchId?.name ? ` • ${eq.branchId.name}` : ''}
              </Text>

              {(() => {
                const total = eq.assetSummary?.total ?? 0;
                const availCount = eq.assetSummary?.available ?? 0;
                const reservedCount = eq.assetSummary?.reserved || 0;
                const rentedCount = eq.assetSummary?.rented || 0;
                const maintCount = eq.assetSummary?.maintenance ?? 0;
                const inactCount = eq.assetSummary?.inactive ?? 0;
                const availPct = total > 0 ? Math.round((Math.max(0, availCount) / total) * 100) : 0;
                const reservedPct = total > 0 ? Math.round((Math.max(0, reservedCount) / total) * 100) : 0;
                const rentedPct = total > 0 ? Math.round((Math.max(0, rentedCount) / total) * 100) : 0;
                const maintPct = total > 0 ? Math.round((Math.max(0, maintCount) / total) * 100) : 0;
                const inactPct = total > 0 ? Math.round((Math.max(0, inactCount) / total) * 100) : 0;
                return (
                  <View style={{ marginTop: 8, marginBottom: 4 }}>
                    <View
                      style={{
                        height: 8,
                        borderRadius: 6,
                        backgroundColor: themeColors.border,
                        overflow: 'hidden',
                        flexDirection: 'row',
                      }}
                    >
                      {availPct > 0 && (
                        <View style={{ width: `${availPct}%`, height: '100%', backgroundColor: '#16A34A' }} />
                      )}
                      {reservedPct > 0 && (
                        <View style={{ width: `${reservedPct}%`, height: '100%', backgroundColor: '#8B5CF6' }} />
                      )}
                      {rentedPct > 0 && (
                        <View style={{ width: `${rentedPct}%`, height: '100%', backgroundColor: '#2563EB' }} />
                      )}
                      {maintPct > 0 && (
                        <View style={{ width: `${maintPct}%`, height: '100%', backgroundColor: '#F59E0B' }} />
                      )}
                      {inactPct > 0 && (
                        <View style={{ width: `${inactPct}%`, height: '100%', backgroundColor: '#EF4444' }} />
                      )}
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: themeColors.successLight }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#16A34A' }}>
                          ● {t.availShort}: {availCount}
                        </Text>
                      </View>
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: '#EDE9FE' }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#7C3AED' }}>
                          ● Reserved: {reservedCount}
                        </Text>
                      </View>
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: '#DBEAFE' }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#2563EB' }}>
                          ● {t.rentedShort}: {rentedCount}
                        </Text>
                      </View>
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: themeColors.warningLight }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#D97706' }}>
                          ● {t.maintShort}: {maintCount}
                        </Text>
                      </View>
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: themeColors.dangerLight || '#FEE2E2' }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626' }}>
                          ● Inactive: {inactCount}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })()}

              {(attrs.length > 0 || (eq.customFields || []).length > 0) && (
                <View style={styles.assetWrap}>
                  {attrs.map(([k, v]) => {
                    const attrDef = activeAttrMap.get(k);
                    const formattedVal = Array.isArray(v)
                      ? v.join(', ')
                      : typeof v === 'boolean'
                        ? v ? 'Yes' : 'No'
                        : `${v}${attrDef?.unit ? ` ${attrDef.unit}` : ''}`;
                    return (
                      <View key={k} style={[styles.attrBadge, { backgroundColor: themeColors.primaryLight }]}>
                        <Text style={[styles.attrText, { color: themeColors.primary }]}>
                          {attrDef?.label || k}: {formattedVal}
                        </Text>
                      </View>
                    );
                  })}
                  {(eq.customFields || []).map((cf, idx) => (
                    <View key={`cf_${idx}`} style={[styles.attrBadge, { backgroundColor: themeColors.secondaryLight }]}>
                      <Text style={[styles.attrText, { color: themeColors.secondary }]}>
                        {cf.label}: {String(cf.value)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {eq.assets?.length > 0 && (
                <View style={styles.assetWrap}>
                  {eq.assets.map((a) => (
                    <TouchableOpacity
                      key={a._id}
                      onPress={() => handleToggleAssetStatus(a)}
                      disabled={!['available', 'inactive', 'maintenance'].includes(a.status)}
                      style={[
                        styles.assetBadge,
                        { backgroundColor: themeColors.bg, borderColor: themeColors.border },
                      ]}
                    >
                      <Text style={[styles.assetText, { color: themeColors.text }]}>
                        {a.assetCode} ({a.status})
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </TouchableOpacity>
          );
        }}
      />

      <Modal
        visible={openAdd}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          if (catPickerOpen) {
            setCatPickerOpen(false);
          } else {
            setOpenAdd(false);
            setErrors({});
            setBranchPickerTarget(null);
            setReturnToAddAfterEdit(false);
          }
        }}
      >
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
                setOpenAdd(false);
                setErrors({});
                setCatPickerOpen(false);
                setBranchPickerTarget(null);
                setReturnToAddAfterEdit(false);
              }}
            >
              <Ionicons name="close" size={28} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
            <Text style={[styles.sectionLabel, { color: themeColors.text }]}>1. Select Category<ReqStar /></Text>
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
                  onPress={() => {
                    setBranchSearch('');
                    setBranchPickerTarget('add');
                  }}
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

            {/* Unified Rental Unit & Rate Selector (synced from Super Admin Category enabledRentalUnits) */}
            {renderUnitAndRateSelector(
              selectedCategory,
              defaultUnit,
              setDefaultUnit,
              attrValues,
              setAttrValues,
              errors.unitRate,
              () => setErrors((p) => ({ ...p, unitRate: '' }))
            )}

            {/* Dynamic Super Admin Category Fields */}
            {renderDynamicFields(
              selectedCategory,
              subcategorySlug,
              attrValues,
              setAttrValues,
              errors,
              setErrors
            )}

            {/* Owner Additional Custom Fields */}
            {renderCustomFieldsEditor(customFields, setCustomFields)}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                disabled={saving}
                style={[styles.saveBtn, { flex: 1, backgroundColor: themeColors.card, borderWidth: 1.5, borderColor: themeColors.primary, opacity: saving ? 0.6 : 1 }]}
                onPress={() => handleAdd(true)}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={themeColors.primary} />
                ) : (
                  <Text style={[styles.saveText, { color: themeColors.primary, fontSize: 14 }]}>{t.saveAndAddAnother}</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                disabled={saving}
                style={[styles.saveBtn, { flex: 1, backgroundColor: themeColors.primary, opacity: saving ? 0.6 : 1 }]}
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
              <View style={[styles.dynamicBox, { backgroundColor: themeColors.card, borderWidth: 1, borderColor: themeColors.border, marginTop: 14 }]}>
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
                      <Text style={{ fontSize: 14, fontWeight: '700', color: themeColors.text }} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                        {formatINR(item.rates?.dailyPaise)}/day • {item.trackingType}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setReturnToAddAfterEdit(true);
                        setOpenAdd(false);
                        openEditModal(item);
                      }}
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
                              load();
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
        </View>

        {catPickerOpen && (
          <View style={[StyleSheet.absoluteFillObject, { zIndex: 999, elevation: 20 }]}>
            <TouchableOpacity activeOpacity={1} onPress={() => setCatPickerOpen(false)} style={styles.pickerOverlay}>
              <View onStartShouldSetResponder={() => true} style={[styles.pickerCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                  <Text style={[styles.modalTitle, { color: themeColors.text, fontSize: 16 }]}>Select Category</Text>
                  <TouchableOpacity onPress={() => setCatPickerOpen(false)}>
                    <Ionicons name="close" size={22} color={themeColors.textMuted} />
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={[
                    styles.pickerSearch,
                    { backgroundColor: themeColors.bg, borderColor: themeColors.border, color: themeColors.text },
                  ]}
                  placeholder="Search category..."
                  placeholderTextColor={themeColors.textMuted}
                  value={catSearch}
                  onChangeText={setCatSearch}
                />
                <ScrollView style={{ maxHeight: 300 }}>
                  {categories
                    .filter((c) => c.name.toLowerCase().includes(catSearch.toLowerCase()))
                    .map((cat) => {
                      const active = cat.slug === categorySlug;
                      return (
                        <TouchableOpacity
                          key={cat.slug}
                          onPress={() => {
                            handleSelectCategory(cat.slug);
                            setCatPickerOpen(false);
                          }}
                          style={[
                            styles.pickerItem,
                            active && { backgroundColor: themeColors.primaryLight },
                          ]}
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
      </Modal>

      <Modal visible={!!editTarget} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeEditModal}>
        <View style={[styles.modalContainer, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.modalHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>Edit Equipment</Text>
            <TouchableOpacity onPress={closeEditModal}>
              <Ionicons name="close" size={28} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 18 }}>
            {branches.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: themeColors.text }]}>Branch / Yard</Text>
                <TouchableOpacity
                  onPress={() => {
                    setBranchSearch('');
                    setBranchPickerTarget('edit');
                  }}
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

            {renderUnitAndRateSelector(
              editCategory,
              editForm.defaultUnit || 'day',
              (u) => setEditForm((p) => ({ ...p, defaultUnit: u })),
              editAttrValues,
              setEditAttrValues,
              editErrors.unitRate,
              () => setEditErrors((p) => ({ ...p, unitRate: '' }))
            )}

            {renderDynamicFields(
              editCategory,
              editForm.subcategorySlug,
              editAttrValues,
              setEditAttrValues,
              editErrors,
              setEditErrors
            )}

            {renderCustomFieldsEditor(editCustomFields, setEditCustomFields)}

            <TouchableOpacity
              disabled={saving}
              style={[styles.saveBtn, { backgroundColor: themeColors.primary, opacity: saving ? 0.6 : 1 }]}
              onPress={handleSaveEdit}
            >
              {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveText}>{t.updateEquipment}</Text>}
            </TouchableOpacity>

            {editTarget?.trackingType === 'serialized' && (
              <View style={{ marginTop: 24, borderTopWidth: 1, borderTopColor: themeColors.border, paddingTop: 18 }}>
                <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
                  Serialized Units ({(editTarget.assets || []).length})
                </Text>
                {(editTarget.assets || []).map((a) => {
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
                          <Text style={{ fontSize: fs(14), fontWeight: '700', color: isEditingUnit ? themeColors.primary : themeColors.text }}>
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
                <TextInput
                  style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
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
                    style={[styles.saveBtn, { flex: 1, backgroundColor: themeColors.secondary, marginTop: 0, opacity: saving ? 0.6 : 1 }]}
                    onPress={handleAddAsset}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.saveText}>{editingAssetId ? 'Update Unit' : '+ Add Asset Unit'}</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!branchPickerTarget} transparent animationType="fade" onRequestClose={() => setBranchPickerTarget(null)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setBranchPickerTarget(null)} style={styles.pickerOverlay}>
          <View onStartShouldSetResponder={() => true} style={[styles.pickerCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
            <View style={[styles.rowBetween, { marginBottom: 10 }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text, fontSize: 16 }]}>Select Branch / Yard</Text>
              <TouchableOpacity onPress={() => setBranchPickerTarget(null)}>
                <Ionicons name="close" size={22} color={themeColors.textMuted} />
              </TouchableOpacity>
            </View>
            <TextInput
              style={[
                styles.pickerSearch,
                { backgroundColor: themeColors.bg, borderColor: themeColors.border, color: themeColors.text },
              ]}
              placeholder="Search branch..."
              placeholderTextColor={themeColors.textMuted}
              value={branchSearch}
              onChangeText={setBranchSearch}
            />
            <ScrollView style={{ maxHeight: 300 }}>
              {branchPickerTarget === 'filter' && (
                <TouchableOpacity
                  onPress={() => {
                    setBranchFilter('all');
                    setBranchPickerTarget(null);
                  }}
                  style={[styles.pickerItem, branchFilter === 'all' && { backgroundColor: themeColors.primaryLight }]}
                >
                  <Text
                    style={{
                      color: branchFilter === 'all' ? themeColors.primary : themeColors.text,
                      fontWeight: branchFilter === 'all' ? '800' : '600',
                      fontSize: 14,
                      flex: 1,
                    }}
                  >
                    All Branches
                  </Text>
                  {branchFilter === 'all' && <Ionicons name="checkmark" size={18} color={themeColors.primary} />}
                </TouchableOpacity>
              )}
              {branches
                .filter((b) => b.name.toLowerCase().includes(branchSearch.toLowerCase()))
                .map((br) => {
                  const selectedId =
                    branchPickerTarget === 'filter'
                      ? branchFilter
                      : branchPickerTarget === 'edit'
                        ? editForm.branchId
                        : branchId;
                  const active = br._id === selectedId;
                  return (
                    <TouchableOpacity
                      key={br._id}
                      onPress={() => {
                        if (branchPickerTarget === 'filter') {
                          setBranchFilter(br._id);
                        } else if (branchPickerTarget === 'edit') {
                          setEditForm({ ...editForm, branchId: br._id });
                        } else {
                          setBranchId(br._id);
                        }
                        setBranchPickerTarget(null);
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
                        {br.name}{br.town ? ` (${br.town})` : ''}
                      </Text>
                      {active && <Ionicons name="checkmark" size={18} color={themeColors.primary} />}
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={!!detailTarget} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailTarget(null)}>
        <View style={[styles.modalContainer, { backgroundColor: themeColors.bg }]}>
          <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>Equipment Details</Text>
            <TouchableOpacity onPress={() => setDetailTarget(null)}>
              <Ionicons name="close" size={28} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          {detailTarget && (() => {
            const cat = categories.find((c) => c.slug === detailTarget.categorySlug);
            const activeMap = new Map(getEffectiveAttributes(cat, detailTarget.subcategorySlug).map((a) => [a.key, a]));
            const subName = (cat?.subcategories || []).find((s) => s.slug === detailTarget.subcategorySlug)?.name;
            const attrEntries = Object.entries(detailTarget.attributes || {}).filter(([k]) => activeMap.has(k));
            const customList = detailTarget.customFields || [];
            return (
              <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
                {(can('equipment.edit') || can('equipment.archive')) && (
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                    {can('equipment.edit') && (
                      <TouchableOpacity
                        style={[styles.saveBtn, { flex: 1, backgroundColor: themeColors.primary, marginTop: 0 }]}
                        onPress={() => {
                          const eq = detailTarget;
                          setDetailTarget(null);
                          openEditModal(eq);
                        }}
                      >
                        <Text style={[styles.saveText, { fontSize: 14 }]}>{t.editEquipment}</Text>
                      </TouchableOpacity>
                    )}
                    {can('equipment.archive') && (
                      <TouchableOpacity
                        style={[styles.saveBtn, { flex: 1, backgroundColor: colors.danger, marginTop: 0 }]}
                        onPress={() => {
                          const eq = detailTarget;
                          setDetailTarget(null);
                          handleDeleteEquipment(eq);
                        }}
                      >
                        <Text style={[styles.saveText, { fontSize: 14 }]}>{t.deleteLabel}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
                <View style={[styles.card, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                  <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                    <Text style={[styles.name, { color: themeColors.text, fontSize: fs(18), flex: 1, paddingRight: 8 }]}>
                      {detailTarget.name}
                    </Text>
                    <View style={[styles.availPill, { backgroundColor: themeColors.secondaryLight }]}>
                      <Text style={[styles.availText, { color: themeColors.secondary, fontSize: fs(12) }]}>
                        {detailTarget.assetSummary?.available ?? 0} / {detailTarget.assetSummary?.total ?? 0} Avail
                      </Text>
                    </View>
                  </View>
                  {[
                    { label: 'Category', value: cat?.name || detailTarget.categorySlug },
                    { label: 'Branch', value: detailTarget.branchId?.name || 'Default' },
                    { label: 'Tracking', value: detailTarget.trackingType === 'serialized' ? 'Serialized' : 'Quantity' },
                    { label: 'Reserved (Not Dispatched)', value: String(detailTarget.assetSummary?.reserved ?? 0) },
                    { label: 'Rented (Dispatched)', value: String(detailTarget.assetSummary?.rented ?? 0) },
                    { label: 'In Maintenance', value: String(detailTarget.assetSummary?.maintenance ?? 0) },
                    ...(detailTarget.assetSummary?.inactive ? [{ label: 'Inactive (Unavailable)', value: String(detailTarget.assetSummary.inactive) }] : []),
                    { label: 'Daily Rate', value: formatINR(detailTarget.rates?.dailyPaise) },
                    ...(detailTarget.rates?.hourlyPaise ? [{ label: 'Hourly Rate', value: formatINR(detailTarget.rates.hourlyPaise) }] : []),
                    ...(detailTarget.rates?.customPaise ? [{ label: 'Custom Rate', value: formatINR(detailTarget.rates.customPaise) }] : []),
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
                      <Text style={{ color: themeColors.textMuted, fontSize: 13, fontWeight: '600' }}>{row.label}</Text>
                      <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>{row.value}</Text>
                    </View>
                  ))}
                </View>

                {attrEntries.length > 0 && (
                  <View style={[styles.dynamicBox, { backgroundColor: themeColors.primaryLight }]}>
                    <Text style={[styles.dynamicTitle, { color: themeColors.primary }]}>Category Fields</Text>
                    {attrEntries.map(([k, v]) => {
                      const def = activeMap.get(k);
                      const valStr = Array.isArray(v)
                        ? v.join(', ')
                        : typeof v === 'boolean'
                          ? v ? 'Yes' : 'No'
                          : `${v}${def?.unit ? ` ${def.unit}` : ''}`;
                      return (
                        <View key={k} style={[styles.rowBetween, { paddingVertical: 6 }]}>
                          <Text style={{ color: themeColors.textMuted, fontSize: 13, fontWeight: '600' }}>
                            {def?.label || k}
                          </Text>
                          <Text style={{ color: themeColors.text, fontSize: 14, fontWeight: '800' }}>{valStr}</Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {customList.length > 0 && (
                  <View style={[styles.dynamicBox, { backgroundColor: themeColors.card, borderWidth: 1, borderColor: themeColors.border }]}>
                    <Text style={[styles.dynamicTitle, { color: themeColors.text }]}>Your Custom Fields</Text>
                    {customList.map((cf, idx) => (
                      <View key={`d_cf_${idx}`} style={[styles.rowBetween, { paddingVertical: 6 }]}>
                        <Text style={{ color: themeColors.textMuted, fontSize: 13, fontWeight: '600' }}>{cf.label}</Text>
                        <Text style={{ color: themeColors.text, fontSize: 14, fontWeight: '800' }}>{String(cf.value)}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {detailTarget.assets?.length > 0 && (
                  <View style={[styles.card, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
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
                              onPress={() => handleToggleAssetStatus(a)}
                              disabled={!canToggle}
                              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                            >
                              <Ionicons
                                name={isAvail ? 'checkmark-circle' : isMaint ? 'build' : isInact ? 'ban-outline' : 'lock-closed'}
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
                                  setDetailTarget(null);
                                  openEditModal(targetEq, a);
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
      </Modal>

      {/* Bulk CSV Import Modal */}
      <Modal
        visible={openBulk}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setOpenBulk(false)}
      >
        <View style={[styles.modalContainer, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.modalHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.text }]}>Bulk CSV Import</Text>
            <TouchableOpacity onPress={() => setOpenBulk(false)}>
              <Ionicons name="close" size={26} color={themeColors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Text style={[styles.sectionLabel, { color: themeColors.text }]}>
              Select Category<ReqStar />
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {categories.map((cat) => {
                  const activeSlug = bulkCatSlug || categorySlug || categories[0]?.slug;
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
            <TextInput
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
                  <Text style={{ fontSize: 13, fontWeight: '700', color: bulkResult.failedCount > 0 ? themeColors.danger : themeColors.textMuted }}>
                    Failed: {bulkResult.failedCount}
                  </Text>
                </View>
                {Array.isArray(bulkResult.errors) && bulkResult.errors.length > 0 && (
                  <View style={{ marginTop: 4, gap: 4 }}>
                    {bulkResult.errors.slice(0, 15).map((e, i) => (
                      <Text key={`bulk_err_${i}`} style={{ fontSize: 12, color: themeColors.danger, fontWeight: '600' }}>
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
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  heading: { fontSize: 18, fontWeight: '800', color: colors.text },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
  },
  addBtnText: { color: '#fff', fontWeight: '700', marginLeft: 4 },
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
  editChip: {
    padding: 6,
    borderRadius: 8,
  },
  availText: { fontSize: 12, fontWeight: '700', color: colors.secondary },
  meta: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  assetWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  assetBadge: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  assetText: { fontSize: 11, fontWeight: '600', color: colors.text },
  attrBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  attrText: { fontSize: 11, fontWeight: '600', color: colors.primary },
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
  rowGap: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
  },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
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
