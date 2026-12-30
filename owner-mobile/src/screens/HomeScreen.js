import { memo, useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { colors, shadow } from '../theme';
import { formatDate, formatDateTime, formatINR } from '../utils/format';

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

export const HomeScreen = memo(function HomeScreen({ onOpenNewBooking, onViewAllBookings, onViewUpcomingBookings, onViewAllEquipment, refreshKey }) {
  const navigation = useNavigation();
  const { business, can, lang, t, themeColors, fs, setLanguage } = useAuth();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState('month');
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [showAllEquip, setShowAllEquip] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch {
      // ignore background poll errors
    }
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const dashRes = await api.get('/dashboard', { params: { period } });
      setData(dashRes.data);
    } catch {
      // ignore silent poll errors
    } finally {
      setInitialLoading(false);
      if (!silent) setRefreshing(false);
    }
  }, [period]);

  useEffect(() => {
    load(true);
  }, [load, refreshKey]);

  useFocusEffect(
    useCallback(() => {
      load(true);
      const timer = setInterval(() => load(true), 15000);
      return () => clearInterval(timer);
    }, [load])
  );

  const markAllRead = async () => {
    await api.post('/notifications/read-all').catch(() => {});
    loadNotifications();
  };

  const markOneRead = async (n) => {
    if (!n.isRead) {
      await api.post(`/notifications/${n._id}/read`).catch(() => {});
      loadNotifications();
    }
  };

  const stats = data?.stats || {};
  const equipmentBreakdown = data?.equipmentBreakdown || [];
  const upcomingBookings = data?.upcomingBookings || [];
  const dueAlerts = data?.dueAlerts || [];
  const recentBookings = data?.recentBookings || [];
  const visibleEquipment = equipmentBreakdown.slice(0, 3);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  if (initialLoading && !data) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: themeColors.bg }}>
        <ActivityIndicator size="large" color={themeColors.primary} />
        <Text style={{ color: themeColors.textMuted, fontSize: 13, fontWeight: '600', marginTop: 10 }}>
          {t.loadingDashboard}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: themeColors.bg }]}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(false)} />}
    >
      <View
        style={[
          styles.hero,
          shadow,
          {
            backgroundColor: themeColors.card,
            borderWidth: 1,
            borderColor: themeColors.border,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.bizSub, { color: themeColors.textMuted, marginTop: 0 }]}>
            {business?.town || 'Rental Yard'} • {t.todayRev}: {formatINR(stats.todayRevenuePaise)}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.langBtn, { backgroundColor: themeColors.primaryLight }]}
          onPress={() => setLangMenuOpen(true)}
        >
          <Ionicons name="language" size={16} color={themeColors.primary} />
          <Text style={[styles.langText, { color: themeColors.primary }]}>
            {lang === 'en' ? 'EN' : lang === 'ta' ? 'தமிழ்' : 'മലയാളം'}
          </Text>
          <Ionicons name="chevron-down" size={14} color={themeColors.primary} />
        </TouchableOpacity>
      </View>

      <Modal visible={langMenuOpen} transparent animationType="fade" onRequestClose={() => setLangMenuOpen(false)}>
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center', padding: 24 }}
          activeOpacity={1}
          onPress={() => setLangMenuOpen(false)}
        >
          <View
            style={[
              shadow,
              {
                width: '100%',
                maxWidth: 300,
                backgroundColor: themeColors.card,
                borderColor: themeColors.border,
                borderWidth: 1,
                borderRadius: 16,
                padding: 14,
              },
            ]}
          >
            <Text style={{ fontSize: 15, fontWeight: '800', color: themeColors.text, marginBottom: 10 }}>
              {t.languageLabel}
            </Text>
            {[
              { key: 'en', label: 'English' },
              { key: 'ta', label: 'தமிழ் (Tamil)' },
              { key: 'ml', label: 'മലയാളം (Malayalam)' },
            ].map((opt) => {
              const active = lang === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => {
                    setLanguage(opt.key);
                    setLangMenuOpen(false);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 11,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                    marginBottom: 4,
                    backgroundColor: active ? themeColors.primaryLight : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: active ? '800' : '600',
                      color: active ? themeColors.primary : themeColors.text,
                    }}
                  >
                    {opt.label}
                  </Text>
                  {active && <Ionicons name="checkmark" size={18} color={themeColors.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {(() => {
        const sub = data?.subscription;
        if (!sub) return null;
        const isExpired = ['expired', 'cancelled', 'suspended'].includes(sub.status);
        const isExpiringSoon = !isExpired && sub.daysLeft <= 3;
        if (!isExpired && !isExpiringSoon) return null;
        const bg = isExpired ? themeColors.dangerLight : themeColors.warningLight;
        const fg = isExpired ? themeColors.danger : themeColors.warning;
        return (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: bg,
              borderColor: fg,
              borderWidth: 1,
              borderRadius: 12,
              padding: 12,
              marginBottom: 12,
            }}
          >
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ color: fg, fontSize: 13, fontWeight: '800' }}>
                {isExpired
                  ? `${sub.planName} ${sub.status.toUpperCase()}`
                  : `${sub.planName} expires in ${sub.daysLeft} day(s)`}
              </Text>
              <Text style={{ color: themeColors.text, fontSize: 11, marginTop: 2 }}>
                {isExpired
                  ? 'New bookings & items paused. Renew to continue.'
                  : 'Renew before expiry to avoid interruption.'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate('More', { section: 'subscription', nonce: Date.now() })}
              style={{ backgroundColor: fg, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 }}
            >
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>Renew</Text>
            </TouchableOpacity>
          </View>
        );
      })()}

      {can('bookings.create') && (
        <TouchableOpacity style={[styles.ctaBtn, shadow]} onPress={onOpenNewBooking}>
          <Ionicons name="add-circle" size={22} color="#fff" />
          <Text style={styles.ctaText}>{t.newBooking}</Text>
        </TouchableOpacity>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
        {[
          { key: 'today', label: 'Today' },
          { key: 'week', label: 'Week' },
          { key: 'month', label: 'Month' },
          { key: 'year', label: 'This Year' },
          { key: 'all', label: 'All Time' },
        ].map((opt) => {
          const active = period === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => setPeriod(opt.key)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 18,
                marginRight: 8,
                borderWidth: 1,
                backgroundColor: active ? themeColors.primary : themeColors.card,
                borderColor: active ? themeColors.primary : themeColors.border,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#fff' : themeColors.textMuted }}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.grid}>
        {[
          {
            label: `${{ today: 'Today', week: 'Week', month: 'Month', year: 'Year', all: 'All-Time' }[period]} Revenue`,
            value: formatINR(stats.periodRevenuePaise ?? stats.monthlyRevenuePaise),
            color: themeColors.primary,
            bg: themeColors.primaryLight,
            icon: 'cash-outline',
          },
          { label: t.pendingBal, value: formatINR(stats.outstandingPaise), color: themeColors.warning, bg: themeColors.warningLight, icon: 'time-outline' },
          {
            label: t.netProfit,
            value: formatINR(stats.netProfitPaise ?? 0),
            color: (stats.netProfitPaise ?? 0) >= 0 ? themeColors.success : themeColors.danger,
            bg: (stats.netProfitPaise ?? 0) >= 0 ? themeColors.successLight : themeColors.dangerLight,
            icon: 'trending-up-outline',
          },
          {
            label: t.staffPaid,
            value: formatINR(stats.staffTotalPaidPaise ?? 0),
            color: themeColors.primary,
            bg: themeColors.primaryLight,
            icon: 'people-outline',
          },
          {
            label: t.maintCost,
            value: formatINR(stats.maintenanceCostPaise ?? 0),
            color: themeColors.danger,
            bg: themeColors.dangerLight,
            icon: 'build-outline',
          },
          {
            label: 'Other Expenses',
            value: formatINR(Math.max(0, (stats.expensesCostPaise ?? 0) - (stats.staffBookingPayoutPaise ?? 0))),
            color: '#EA580C',
            bg: '#FFEDD5',
            icon: 'wallet-outline',
          },
          { label: t.activeRentals, value: stats.activeBookings ?? 0, color: themeColors.secondary, bg: themeColors.secondaryLight, icon: 'calendar-outline' },
          { label: t.availAssets, value: `${stats.availableAssets ?? 0} / ${stats.totalAssets ?? 0}`, color: themeColors.success, bg: themeColors.successLight, icon: 'construct-outline' },
        ].map((kpi) => (
          <View
            key={kpi.label}
            style={[
              styles.kpiCard,
              shadow,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <View style={[styles.kpiIcon, { backgroundColor: kpi.bg }]}>
              <Ionicons name={kpi.icon} size={18} color={kpi.color} />
            </View>
            <Text style={[styles.kpiLabel, { color: themeColors.textMuted, fontSize: fs(12) }]}>{kpi.label}</Text>
            <Text style={[styles.kpiValue, { color: kpi.color, fontSize: fs(19) }]}>{kpi.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.pulseRow}>
        {[
          {
            label: `${{ today: 'Today', week: 'Week', month: 'Month', year: 'Year', all: 'All' }[period]} Orders`,
            value: stats.periodBookingsCount ?? stats.todayBookingsCount ?? 0,
            color: themeColors.primary,
            bg: themeColors.primaryLight,
          },
          { label: t.dueToday, value: stats.todayReturnsDue ?? 0, color: themeColors.secondary, bg: themeColors.secondaryLight },
          {
            label: t.overdue,
            value: stats.overdueCount ?? 0,
            color: (stats.overdueCount || 0) > 0 ? themeColors.danger : themeColors.textMuted,
            bg: (stats.overdueCount || 0) > 0 ? themeColors.dangerLight : themeColors.card,
          },
          { label: t.quotations, value: stats.quotationsCount ?? 0, color: themeColors.warning, bg: themeColors.warningLight },
        ].map((item) => (
          <View
            key={item.label}
            style={[
              styles.pulseTile,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <View style={[styles.pulseDot, { backgroundColor: item.bg }]}>
              <Text style={[styles.pulseVal, { color: item.color }]}>{item.value}</Text>
            </View>
            <Text style={[styles.pulseLabel, { color: themeColors.textMuted }]} numberOfLines={1}>
              {item.label}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.pulseRow}>
        {[
          { label: 'Available', value: stats.availableAssets ?? 0, color: themeColors.success, bg: themeColors.successLight },
          { label: 'Reserved', value: stats.reservedAssets ?? 0, color: themeColors.warning, bg: themeColors.warningLight },
          { label: 'Rented', value: stats.rentedAssets ?? 0, color: themeColors.primary, bg: themeColors.primaryLight },
          { label: 'Maintenance', value: stats.maintenanceAssets ?? 0, color: themeColors.danger, bg: themeColors.dangerLight },
        ].map((item) => (
          <View
            key={item.label}
            style={[
              styles.pulseTile,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <View style={[styles.pulseDot, { backgroundColor: item.bg }]}>
              <Text style={[styles.pulseVal, { color: item.color }]}>{item.value}</Text>
            </View>
            <Text style={[styles.pulseLabel, { color: themeColors.textMuted }]} numberOfLines={1}>
              {item.label}
            </Text>
          </View>
        ))}
      </View>

      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onViewAllEquipment}
        style={[
          shadow,
          {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: themeColors.card,
            borderColor: themeColors.border,
            borderWidth: 1,
            borderLeftWidth: 4,
            borderLeftColor: '#EF4444',
            borderRadius: 16,
            paddingHorizontal: 14,
            paddingVertical: 12,
            marginBottom: 16,
          },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[styles.kpiIcon, { backgroundColor: themeColors.dangerLight || '#FEE2E2', marginBottom: 0 }]}>
            <Ionicons name="ban-outline" size={18} color="#DC2626" />
          </View>
          <View>
            <Text style={{ fontSize: fs(14), fontWeight: '800', color: themeColors.text }}>
              Inactive Equipment Units
            </Text>
            <Text style={{ fontSize: fs(11), color: themeColors.textMuted, marginTop: 1 }}>
              Disabled from booking • Tap to manage
            </Text>
          </View>
        </View>
        <Text style={{ fontSize: fs(20), fontWeight: '800', color: '#DC2626' }}>
          {stats.inactiveAssets ?? 0}
        </Text>
      </TouchableOpacity>

      <View style={[styles.rowBetween, { marginBottom: 10, alignItems: 'center' }]}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: 8 }}>
          <View style={[styles.secIcon, { backgroundColor: themeColors.successLight, flexShrink: 0 }]}>
            <Ionicons name="cube-outline" size={16} color={themeColors.success} />
          </View>
          <Text style={[styles.sectionTitle, { color: themeColors.success, marginBottom: 0, flexShrink: 1, fontSize: fs(15) }]}>
            {t.equipmentStock} ({equipmentBreakdown.length})
          </Text>
        </View>
        {onViewAllEquipment && (
          <TouchableOpacity onPress={onViewAllEquipment} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 }}>
            <Text style={{ color: themeColors.success, fontWeight: '700', fontSize: 13 }}>
              {t.viewAll || 'View All'}
            </Text>
            <Ionicons name="arrow-forward" size={14} color={themeColors.success} />
          </TouchableOpacity>
        )}
      </View>

      {visibleEquipment.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: themeColors.card, borderColor: themeColors.border },
          ]}
        >
          <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{t.noEquipmentYet}</Text>
        </View>
      ) : (
        visibleEquipment.map((eq) => {
          const total = eq.total || 0;
          const reservedCount = eq.reserved || 0;
          const rentedCount = eq.rented || 0;
          const maintCount = eq.maintenance || 0;
          const inactCount = eq.inactive || 0;
          const availPct = total > 0 ? Math.round((Math.max(0, eq.available || 0) / total) * 100) : 0;
          const reservedPct = total > 0 ? Math.round((Math.max(0, reservedCount) / total) * 100) : 0;
          const rentedPct = total > 0 ? Math.round((Math.max(0, rentedCount) / total) * 100) : 0;
          const maintPct = total > 0 ? Math.round((Math.max(0, maintCount) / total) * 100) : 0;
          const inactPct = total > 0 ? Math.round((Math.max(0, inactCount) / total) * 100) : 0;
          const availColor = eq.available > 0 ? themeColors.success : themeColors.danger;
          return (
            <View
              key={eq._id}
              style={[
                styles.equipRowCard,
                shadow,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  borderLeftWidth: 4,
                  borderLeftColor: themeColors.success,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.equipName, { color: themeColors.text, fontSize: fs(15) }]} numberOfLines={1}>
                    {eq.name}
                  </Text>
                  <Text style={[styles.equipMeta, { color: themeColors.textMuted }]}>
                    {eq.trackingType === 'quantity' ? 'Qty' : 'Asset'} • {eq.categorySlug}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.equipRatio, { color: availColor }]}>
                    {eq.available} / {total}
                  </Text>
                  <Text style={{ fontSize: 11, color: themeColors.textMuted }}>{t.availShort}</Text>
                </View>
              </View>

              <View
                style={[
                  styles.progressTrack,
                  {
                    backgroundColor: themeColors.border,
                    flexDirection: 'row',
                    overflow: 'hidden',
                  },
                ]}
              >
                {availPct > 0 && (
                  <View
                    style={{
                      width: `${availPct}%`,
                      height: '100%',
                      backgroundColor: '#16A34A',
                    }}
                  />
                )}
                {reservedPct > 0 && (
                  <View
                    style={{
                      width: `${reservedPct}%`,
                      height: '100%',
                      backgroundColor: '#8B5CF6',
                    }}
                  />
                )}
                {rentedPct > 0 && (
                  <View
                    style={{
                      width: `${rentedPct}%`,
                      height: '100%',
                      backgroundColor: '#2563EB',
                    }}
                  />
                )}
                {maintPct > 0 && (
                  <View
                    style={{
                      width: `${maintPct}%`,
                      height: '100%',
                      backgroundColor: '#D97706',
                    }}
                  />
                )}
                {inactPct > 0 && (
                  <View
                    style={{
                      width: `${inactPct}%`,
                      height: '100%',
                      backgroundColor: '#EF4444',
                    }}
                  />
                )}
              </View>

              <View style={styles.equipPills}>
                <View style={[styles.miniPill, { backgroundColor: themeColors.successLight }]}>
                  <Text style={[styles.miniPillText, { color: '#16A34A' }]}>
                    ● {t.availShort}: {eq.available}
                  </Text>
                </View>
                <View style={[styles.miniPill, { backgroundColor: '#EDE9FE' }]}>
                  <Text style={[styles.miniPillText, { color: '#7C3AED' }]}>
                    ● Reserved: {reservedCount}
                  </Text>
                </View>
                <View style={[styles.miniPill, { backgroundColor: '#DBEAFE' }]}>
                  <Text style={[styles.miniPillText, { color: '#2563EB' }]}>
                    ● {t.rentedShort}: {rentedCount}
                  </Text>
                </View>
                <View style={[styles.miniPill, { backgroundColor: themeColors.warningLight }]}>
                  <Text style={[styles.miniPillText, { color: '#D97706' }]}>
                    ● {t.maintShort}: {maintCount}
                  </Text>
                </View>
                <View style={[styles.miniPill, { backgroundColor: themeColors.dangerLight || '#FEE2E2' }]}>
                  <Text style={[styles.miniPillText, { color: '#DC2626' }]}>
                    ● Inactive: {inactCount}
                  </Text>
                </View>
              </View>
            </View>
          );
        })
      )}

      {dueAlerts.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { color: themeColors.danger, marginTop: 8, fontSize: fs(16) }]}>
            {t.dueAlerts} ({dueAlerts.length})
          </Text>
          {dueAlerts.map((b) => {
            const isOverdue = new Date(b.endDate) < startOfToday;
            return (
              <View
                key={`alert-${b._id}`}
                style={[
                  styles.bookingCard,
                  shadow,
                  {
                    backgroundColor: themeColors.card,
                    borderColor: isOverdue ? themeColors.danger : themeColors.warning,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.bkNum, { color: themeColors.text, fontSize: fs(14) }]}>{b.bookingNumber}</Text>
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: isOverdue ? themeColors.dangerLight : themeColors.warningLight },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: isOverdue ? themeColors.danger : themeColors.warning },
                      ]}
                    >
                      {isOverdue ? t.overdue.toUpperCase() : t.dueToday.toUpperCase()}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.customerName, { color: themeColors.text }]}>
                  {b.customerName} • {b.customerPhone}
                </Text>
                <View style={[styles.rowBetween, { marginTop: 6 }]}>
                  <Text style={[styles.itemText, { color: themeColors.textMuted }]}>
                    {b.items?.[0]?.equipmentName || '-'}
                  </Text>
                  <Text style={[styles.dateText, { color: isOverdue ? themeColors.danger : themeColors.warning, fontWeight: '700' }]}>
                    {t.returnDueLabel}: {formatDate(b.endDate)}
                  </Text>
                </View>
              </View>
            );
          })}
        </>
      )}

      {upcomingBookings.length > 0 && (
        <>
          <View style={[styles.rowBetween, { marginTop: 8, marginBottom: 10, alignItems: 'center' }]}>
            <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: 8 }}>
              <View style={[styles.secIcon, { backgroundColor: themeColors.secondaryLight, flexShrink: 0 }]}>
                <Ionicons name="calendar-outline" size={16} color={themeColors.secondary} />
              </View>
              <Text style={[styles.sectionTitle, { color: themeColors.secondary, marginBottom: 0, flexShrink: 1, fontSize: fs(15) }]}>
                {t.upcomingPickups} ({upcomingBookings.length})
              </Text>
            </View>
            {(onViewUpcomingBookings || onViewAllBookings) && (
              <TouchableOpacity
                onPress={onViewUpcomingBookings || onViewAllBookings}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 }}
              >
                <Text style={{ color: themeColors.secondary, fontWeight: '700', fontSize: 13 }}>
                  {t.viewAll || 'View All'}
                </Text>
                <Ionicons name="arrow-forward" size={14} color={themeColors.secondary} />
              </TouchableOpacity>
            )}
          </View>
          {upcomingBookings.slice(0, 3).map((b) => (
            <View
              key={`up-${b._id}`}
              style={[
                styles.bookingCard,
                shadow,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  borderLeftWidth: 4,
                  borderLeftColor: themeColors.secondary,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.bkNum, { color: themeColors.text, fontSize: fs(14) }]}>{b.bookingNumber}</Text>
                <View style={[styles.badge, { backgroundColor: themeColors.secondaryLight }]}>
                  <Text style={[styles.badgeText, { color: themeColors.secondary }]}>
                    {t.pickupLabel}: {formatDate(b.startDate)} → {formatDate(b.endDate)}
                  </Text>
                </View>
              </View>
              <Text style={[styles.customerName, { color: themeColors.text, fontSize: fs(15) }]}>
                {b.customerName} • {b.customerPhone}
              </Text>
              <Text style={[styles.itemText, { color: themeColors.textMuted, fontSize: fs(13) }]}>
                {(b.items || []).map((i) => `${i.equipmentName} × ${i.quantity}`).join(', ')}
              </Text>
            </View>
          ))}
        </>
      )}

      <View style={[styles.rowBetween, { marginTop: 8, marginBottom: 10, alignItems: 'center' }]}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: 8 }}>
          <View style={[styles.secIcon, { backgroundColor: themeColors.primaryLight, flexShrink: 0 }]}>
            <Ionicons name="receipt-outline" size={16} color={themeColors.primary} />
          </View>
          <Text style={[styles.sectionTitle, { color: themeColors.primary, marginBottom: 0, flexShrink: 1, fontSize: fs(15) }]}>
            {t.recentBookings}
          </Text>
        </View>
        {onViewAllBookings && (
          <TouchableOpacity onPress={onViewAllBookings} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 }}>
            <Text style={{ color: themeColors.primary, fontWeight: '700', fontSize: 13 }}>
              {t.viewAll || 'View All'}
            </Text>
            <Ionicons name="arrow-forward" size={14} color={themeColors.primary} />
          </TouchableOpacity>
        )}
      </View>
      {recentBookings.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: themeColors.card, borderColor: themeColors.border },
          ]}
        >
          <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{t.noBookingsYet}</Text>
        </View>
      ) : (
        recentBookings.slice(0, 3).map((b) => {
          const stStyle = getBookingStatusStyle(b.status, themeColors);
          return (
            <View
              key={b._id}
              style={[
                styles.bookingCard,
                shadow,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.border,
                  borderLeftWidth: 4,
                  borderLeftColor: themeColors.primary,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.bkNum, { color: themeColors.text, fontSize: fs(14) }]}>{b.bookingNumber}</Text>
                <View style={[styles.badge, { backgroundColor: stStyle.bg }]}>
                  <Text style={[styles.badgeText, { color: stStyle.text }]}>{b.status.toUpperCase()}</Text>
                </View>
              </View>
              <Text style={[styles.customerName, { color: themeColors.text }]}>{b.customerName}</Text>
              <Text style={[styles.itemText, { color: themeColors.textMuted }]}>{b.items?.[0]?.equipmentName || '-'}</Text>
              <View style={[styles.rowBetween, { marginTop: 8 }]}>
                <Text style={[styles.dateText, { color: themeColors.textMuted }]}>
                  {formatDate(b.startDate)} → {formatDate(b.endDate)}
                </Text>
                <Text style={[styles.amountText, { color: themeColors.text }]}>
                  {formatINR(b.pricing?.totalAmountPaise)} • Bal {formatINR(b.pricing?.balancePaise)}
                </Text>
              </View>
            </View>
          );
        })
      )}

      <Modal
        visible={notifOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setNotifOpen(false)}
      >
        <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
          <View
            style={[
              styles.notifHeader,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.notifTitle, { color: themeColors.text }]}>
              Notifications ({unreadCount})
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              {unreadCount > 0 && (
                <TouchableOpacity onPress={markAllRead}>
                  <Text style={{ color: themeColors.primary, fontWeight: '700', fontSize: 13 }}>
                    Mark all read
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => setNotifOpen(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
            {notifications.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: themeColors.card, borderColor: themeColors.border },
                ]}
              >
                <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>
                  No notifications yet.
                </Text>
              </View>
            ) : (
              notifications.map((n) => (
                <TouchableOpacity
                  key={n._id}
                  onPress={() => markOneRead(n)}
                  style={[
                    styles.bookingCard,
                    shadow,
                    {
                      backgroundColor: n.isRead ? themeColors.card : themeColors.primaryLight,
                      borderColor: n.isRead ? themeColors.border : themeColors.primary,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={[styles.bkNum, { color: themeColors.text, flex: 1 }]}>
                      {n.title}
                    </Text>
                    {!n.isRead && (
                      <View style={[styles.badge, { backgroundColor: themeColors.primary }]}>
                        <Text style={[styles.badgeText, { color: '#fff' }]}>NEW</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.itemText, { color: themeColors.text, marginTop: 4 }]}>
                    {n.body}
                  </Text>
                  <Text style={[styles.dateText, { color: themeColors.textMuted, marginTop: 6 }]}>
                    {formatDateTime(n.createdAt)}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 32 },
  hero: {
    backgroundColor: '#0F172A',
    borderRadius: 20,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  bizName: { color: '#fff', fontSize: 20, fontWeight: '800' },
  bizSub: { color: '#94A3B8', fontSize: 13, marginTop: 2 },
  langBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  langText: { color: '#fff', fontWeight: '700', fontSize: 13, marginLeft: 5 },
  bellBtn: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    padding: 8,
    borderRadius: 20,
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: '#EF4444',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  bellBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  notifHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
  },
  notifTitle: { fontSize: 18, fontWeight: '800' },
  ctaBtn: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  ctaText: { color: '#fff', fontSize: 16, fontWeight: '800', marginLeft: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 12 },
  kpiCard: {
    width: '48.5%',
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  kpiIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  kpiValue: { fontSize: 20, fontWeight: '800', marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 10 },
  secIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookingCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 15,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bkNum: { fontSize: 15, fontWeight: '800', color: colors.text },
  badge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  customerName: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: 6 },
  itemText: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  dateText: { fontSize: 12, color: colors.textMuted },
  amountText: { fontSize: 13, fontWeight: '700', color: colors.text },
  pulseRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  pulseTile: {
    width: '23.5%',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    borderWidth: 1,
  },
  pulseDot: {
    minWidth: 34,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  pulseVal: { fontSize: 14, fontWeight: '800' },
  pulseLabel: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  equipRowCard: {
    borderRadius: 14,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
  },
  equipName: { fontSize: 14, fontWeight: '800' },
  equipMeta: { fontSize: 11, marginTop: 2 },
  equipRatio: { fontSize: 15, fontWeight: '800' },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 10,
    marginBottom: 10,
  },
  progressFill: { height: '100%', borderRadius: 999 },
  equipPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  miniPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  miniPillText: { fontSize: 11, fontWeight: '700' },
  emptyCard: {
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    marginBottom: 12,
  },
});

