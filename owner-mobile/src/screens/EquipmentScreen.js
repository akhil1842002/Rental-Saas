import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import { colors, shadow } from '../theme';
import { formatINR } from '../utils/format';
import { FastTextInput } from '../components/FastInput';
import {
  EquipmentAddModal,
  EquipmentDetailModal,
  EquipmentEditModal,
  EquipmentFilterModal,
  getEffectiveAttributes,
} from '../components/EquipmentModals';

const EquipmentCard = memo(function EquipmentCard({
  eq,
  eqCategory,
  selectMode,
  isChecked,
  canEdit,
  canArchive,
  themeColors,
  fs,
  t,
  onPressCard,
  onEdit,
  onDelete,
  onToggleAssetStatus,
}) {
  const activeAttrList = useMemo(
    () => getEffectiveAttributes(eqCategory, eq.subcategorySlug),
    [eqCategory, eq.subcategorySlug]
  );
  const activeAttrMap = useMemo(
    () => new Map(activeAttrList.map((a) => [a.key, a])),
    [activeAttrList]
  );
  const attrs = useMemo(
    () => (eq.attributes ? Object.entries(eq.attributes).filter(([k]) => activeAttrMap.has(k)) : []),
    [eq.attributes, activeAttrMap]
  );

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
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onPressCard(eq)}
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
        <Text
          style={[styles.name, { color: themeColors.text, flex: 1, paddingRight: 8, fontSize: fs(16) }]}
          numberOfLines={1}
        >
          {eq.name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={[styles.availPill, { backgroundColor: themeColors.secondaryLight }]}>
            <Text style={[styles.availText, { color: themeColors.secondary, fontSize: fs(12) }]}>
              {availCount} / {total} Avail
            </Text>
          </View>
          {canEdit && (
            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation?.();
                onEdit(eq);
              }}
              style={[styles.editChip, { backgroundColor: themeColors.primaryLight }]}
            >
              <Ionicons name="create-outline" size={16} color={themeColors.primary} />
            </TouchableOpacity>
          )}
          {canArchive && (
            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation?.();
                onDelete(eq);
              }}
              style={[styles.editChip, { backgroundColor: themeColors.dangerLight }]}
            >
              <Ionicons name="trash-outline" size={16} color={colors.danger} />
            </TouchableOpacity>
          )}
        </View>
      </View>
      <Text style={[styles.meta, { color: themeColors.textMuted, fontSize: fs(13) }]}>
        {eqCategory?.name || eq.categorySlug} • {eq.trackingType} • Daily:{' '}
        {formatINR(eq.rates?.dailyPaise)}
        {eq.branchId?.name ? ` • ${eq.branchId.name}` : ''}
      </Text>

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
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 8,
              backgroundColor: themeColors.successLight,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#16A34A' }}>
              ● {t.availShort}: {availCount}
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 8,
              backgroundColor: '#EDE9FE',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#7C3AED' }}>
              ● Reserved: {reservedCount}
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 8,
              backgroundColor: '#DBEAFE',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#2563EB' }}>
              ● {t.rentedShort}: {rentedCount}
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 8,
              backgroundColor: themeColors.warningLight,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#D97706' }}>
              ● {t.maintShort}: {maintCount}
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 8,
              backgroundColor: themeColors.dangerLight || '#FEE2E2',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626' }}>
              ● Inactive: {inactCount}
            </Text>
          </View>
        </View>
      </View>

      {(attrs.length > 0 || (eq.customFields || []).length > 0) && (
        <View style={styles.assetWrap}>
          {attrs.map(([k, v]) => {
            const attrDef = activeAttrMap.get(k);
            const formattedVal = Array.isArray(v)
              ? v.join(', ')
              : typeof v === 'boolean'
                ? v
                  ? 'Yes'
                  : 'No'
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
            <View
              key={`cf_${idx}`}
              style={[styles.attrBadge, { backgroundColor: themeColors.secondaryLight }]}
            >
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
              onPress={() => onToggleAssetStatus(a)}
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
});

export const EquipmentScreen = memo(function EquipmentScreen({ refreshKey, onMutated }) {
  const { themeColors, fs, t, can } = useAuth();
  const { showAlert, showConfirm } = usePopup();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [branches, setBranches] = useState([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [openAdd, setOpenAdd] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editFocusAsset, setEditFocusAsset] = useState(null);
  const [sessionAdded, setSessionAdded] = useState([]);
  const [returnToAddAfterEdit, setReturnToAddAfterEdit] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [eqPagination, setEqPagination] = useState({ page: 1, total: 0, hasMore: false });
  const eqPageRef = useRef(1);
  eqPageRef.current = eqPagination?.page || 1;

  const hasModalOpen = Boolean(
    openAdd || editTarget || detailTarget || filterModalOpen
  );
  const hasModalOpenRef = useRef(hasModalOpen);
  hasModalOpenRef.current = hasModalOpen;

  const load = useCallback(
    async (silent = false, targetPage = 1, append = false) => {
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
        if (!append) {
          setDetailTarget((prev) =>
            prev ? nextList.find((x) => x._id === prev._id) || prev : null
          );
        }
        if (eqRes.data?.pagination) {
          setEqPagination(eqRes.data.pagination);
        } else {
          setEqPagination({ page: targetPage, total: nextList.length, hasMore: false });
        }
        if (catRes) setCategories(catRes.data.categories || []);
        if (brRes) setBranches(brRes.data.branches || []);
      } catch {
        // ignore silent poll errors
      } finally {
        setInitialLoading(false);
        if (!silent && !append) setRefreshing(false);
        if (append) setLoadingMore(false);
      }
    },
    [branchFilter, search]
  );

  useEffect(() => {
    const timer = setTimeout(() => load(true, 1, false), search.trim() ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, refreshKey]);

  const categoryMap = useMemo(() => {
    const m = {};
    for (const c of categories) m[c.slug] = c;
    return m;
  }, [categories]);

  const filteredEquipment = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((eq) => {
      if (!eq) return false;
      if (statusFilter === 'available' && (eq.assetSummary?.available ?? 0) <= 0) return false;
      if (statusFilter === 'rented' && (eq.assetSummary?.rented || 0) <= 0) return false;
      if (statusFilter === 'maintenance' && (eq.assetSummary?.maintenance ?? 0) <= 0) return false;
      if (statusFilter === 'inactive' && (eq.assetSummary?.inactive ?? 0) <= 0) return false;
      if (!q) return true;
      return (
        (eq.name || '').toLowerCase().includes(q) ||
        (eq.brand || '').toLowerCase().includes(q) ||
        (eq.model || '').toLowerCase().includes(q) ||
        (eq.categorySlug || '').toLowerCase().includes(q) ||
        (eq.assets || []).some((a) => (a?.assetCode || '').toLowerCase().includes(q))
      );
    });
  }, [items, statusFilter, search]);

  useFocusEffect(
    useCallback(() => {
      if (!hasModalOpenRef.current && eqPageRef.current <= 1) load(true, 1, false);
      const timer = setInterval(() => {
        if (!hasModalOpenRef.current && eqPageRef.current <= 1) load(true, 1, false);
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
        setEditTarget(null);
        setEditFocusAsset(null);
        setDetailTarget(null);
        setReturnToAddAfterEdit(false);
        setFilterModalOpen(false);
      };
    }, [])
  );

  const openEditModal = useCallback((eq, focusAsset = null) => {
    setEditFocusAsset(focusAsset);
    setEditTarget(eq);
  }, []);

  const closeEditModal = useCallback(() => {
    setEditTarget(null);
    setEditFocusAsset(null);
    if (returnToAddAfterEdit) {
      setReturnToAddAfterEdit(false);
      setOpenAdd(true);
    }
  }, [returnToAddAfterEdit]);

  const handleUpdatedEquipment = useCallback((updatedEq) => {
    setSessionAdded((prev) => prev.map((x) => (x._id === updatedEq._id ? updatedEq : x)));
    setItems((prev) => prev.map((x) => (x._id === updatedEq._id ? { ...x, ...updatedEq } : x)));
  }, []);

  const handleToggleAssetStatus = useCallback(
    (asset) => {
      if (!['available', 'inactive', 'maintenance'].includes(asset.status)) return;
      if (asset.status === 'maintenance') {
        showAlert({
          title: 'Under Maintenance',
          message:
            'This unit is in maintenance. Go to More → Maintenance to complete or close the open maintenance record.',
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
            onMutated?.();
          } catch (err) {
            showAlert({
              title: 'Update Failed',
              message: err.response?.data?.error || 'Could not update asset',
              type: 'error',
            });
          }
        },
      });
    },
    [load, onMutated, showAlert, showConfirm]
  );

  const handleDeleteEquipment = useCallback(
    (eq) => {
      showConfirm({
        title: 'Delete Equipment?',
        message: `Delete "${eq.name}" and its units? Allowed only when there are no active or confirmed orders.`,
        confirmText: 'Delete',
        danger: true,
        onConfirm: async () => {
          try {
            await api.delete(`/equipment/${eq._id}`);
            setDetailTarget((prev) => (prev?._id === eq._id ? null : prev));
            load();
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
    },
    [load, onMutated, showAlert, showConfirm]
  );

  const toggleSelectId = useCallback((id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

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
          onMutated?.();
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

  const canEdit = can('equipment.edit');
  const canArchive = can('equipment.archive');

  const handlePressCard = useCallback(
    (eq) => {
      if (selectMode) {
        toggleSelectId(eq._id);
      } else {
        setDetailTarget(eq);
      }
    },
    [selectMode, toggleSelectId]
  );

  const renderEquipmentItem = useCallback(
    ({ item: eq }) => (
      <EquipmentCard
        eq={eq}
        eqCategory={categoryMap[eq.categorySlug]}
        selectMode={selectMode}
        isChecked={selectedIds.includes(eq._id)}
        canEdit={canEdit}
        canArchive={canArchive}
        themeColors={themeColors}
        fs={fs}
        t={t}
        onPressCard={handlePressCard}
        onEdit={openEditModal}
        onDelete={handleDeleteEquipment}
        onToggleAssetStatus={handleToggleAssetStatus}
      />
    ),
    [
      categoryMap,
      selectMode,
      selectedIds,
      canEdit,
      canArchive,
      themeColors,
      fs,
      t,
      handlePressCard,
      openEditModal,
      handleDeleteEquipment,
      handleToggleAssetStatus,
    ]
  );

  const keyExtractor = useCallback((item, idx) => String(item?._id || idx), []);

  const handleEditSessionItem = useCallback(
    (item) => {
      setReturnToAddAfterEdit(true);
      setOpenAdd(false);
      openEditModal(item);
    },
    [openEditModal]
  );

  const handleCloseAdd = useCallback(() => setOpenAdd(false), []);
  const handleCloseDetail = useCallback(() => setDetailTarget(null), []);
  const handleCloseFilter = useCallback(() => setFilterModalOpen(false), []);
  const handleReload = useCallback(() => load(), [load]);

  return (
    <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
      <View style={[styles.headerRow, { flexWrap: 'wrap', gap: 8 }]}>
        <Text style={[styles.heading, { color: themeColors.text, flexShrink: 1 }]}>
          Equipment & Assets
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {items.length > 0 && canArchive && (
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
              <Text
                style={[
                  styles.addBtnText,
                  { color: selectMode ? colors.danger : themeColors.text, fontSize: 12 },
                ]}
              >
                {selectMode ? 'Cancel' : 'Select'}
              </Text>
            </TouchableOpacity>
          )}
          {can('equipment.create') && (
            <TouchableOpacity
              style={[styles.addBtn, { backgroundColor: themeColors.primary, paddingHorizontal: 12 }]}
              onPress={() => {
                setSessionAdded([]);
                setReturnToAddAfterEdit(false);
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
            <Ionicons
              name="search"
              size={18}
              color={themeColors.textMuted}
              style={{ marginRight: 8 }}
            />
            <FastTextInput
              style={{ flex: 1, color: themeColors.text, fontSize: fs(14) }}
              placeholder="Search equipment, brand, asset code..."
              placeholderTextColor={themeColors.textMuted}
              debounceMs={150}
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
              backgroundColor:
                statusFilter !== 'all' || branchFilter !== 'all'
                  ? themeColors.primaryLight
                  : themeColors.card,
              borderWidth: 1,
              borderColor:
                statusFilter !== 'all' || branchFilter !== 'all'
                  ? themeColors.primary
                  : themeColors.border,
            }}
          >
            <Ionicons
              name="options-outline"
              size={21}
              color={
                statusFilter !== 'all' || branchFilter !== 'all'
                  ? themeColors.primary
                  : themeColors.text
              }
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
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingBottom: 8,
          }}
        >
          <Text
            style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary, flex: 1 }}
            numberOfLines={1}
          >
            Filter: {statusFilter !== 'all' ? statusFilter.toUpperCase() : 'All Status'}
            {branchFilter !== 'all'
              ? ` • ${branches.find((b) => b._id === branchFilter)?.name || 'Branch'}`
              : ''}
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

      <FlatList
        data={filteredEquipment}
        keyExtractor={keyExtractor}
        renderItem={renderEquipmentItem}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews
        contentContainerStyle={{ padding: 16, paddingBottom: 32, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(false)} />}
        ListEmptyComponent={
          initialLoading ? (
            <View
              style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 60 }}
            >
              <ActivityIndicator size="large" color={themeColors.primary} />
              <Text
                style={{ color: themeColors.textMuted, fontSize: 14, fontWeight: '600', marginTop: 10 }}
              >
                {t.loadingEquipment}
              </Text>
            </View>
          ) : (
            <View
              style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 60 }}
            >
              <Ionicons name="construct-outline" size={40} color={themeColors.textMuted} />
              <Text
                style={{ color: themeColors.textMuted, fontSize: 15, fontWeight: '700', marginTop: 10 }}
              >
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
                {loadingMore
                  ? 'Loading more...'
                  : `Load More (${items.length} of ${eqPagination.total})`}
              </Text>
            </TouchableOpacity>
          ) : null
        }
      />

      <EquipmentFilterModal
        visible={filterModalOpen}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        branchFilter={branchFilter}
        setBranchFilter={setBranchFilter}
        branches={branches}
        onClose={handleCloseFilter}
        themeColors={themeColors}
      />

      <EquipmentAddModal
        visible={openAdd}
        categories={categories}
        branches={branches}
        sessionAdded={sessionAdded}
        setSessionAdded={setSessionAdded}
        onClose={handleCloseAdd}
        onEditSessionItem={handleEditSessionItem}
        onReload={handleReload}
        onMutated={onMutated}
        themeColors={themeColors}
        t={t}
        showAlert={showAlert}
        showConfirm={showConfirm}
      />

      <EquipmentEditModal
        editTarget={editTarget}
        focusAsset={editFocusAsset}
        categories={categories}
        branches={branches}
        onClose={closeEditModal}
        onUpdatedEquipment={handleUpdatedEquipment}
        onReload={handleReload}
        onMutated={onMutated}
        themeColors={themeColors}
        t={t}
        fs={fs}
        showAlert={showAlert}
        showConfirm={showConfirm}
      />

      <EquipmentDetailModal
        detailTarget={detailTarget}
        categories={categories}
        can={can}
        themeColors={themeColors}
        t={t}
        fs={fs}
        onClose={handleCloseDetail}
        onEdit={openEditModal}
        onDelete={handleDeleteEquipment}
        onToggleAssetStatus={handleToggleAssetStatus}
      />
    </View>
  );
});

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
});
