import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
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
import { formatDate, formatDateTime, formatINR } from '../utils/format';
import { DatePickerField, toYMD } from '../components/DatePickerField';

export function MoreScreen() {
  const navigation = useNavigation();
  const { user, business, lang, t, themeMode, themeColors, fontPreset, fs, setFontPreset, setLanguage, toggleTheme, logout } = useAuth();
  const { showAlert, showConfirm } = usePopup();
  const [section, setSection] = useState('menu'); // menu | customers | maintenance | calendar | reports | support
  const [sectionLoading, setSectionLoading] = useState(false);
  const [sectionSearch, setSectionSearch] = useState('');

  useEffect(() => {
    const unsub = navigation.addListener('tabPress', () => {
      setSection('menu');
      setDetailCust(null);
      setDetailMaint(null);
      setDetailPay(null);
      setDetailStaff(null);
      setDetailBranch(null);
    });
    return unsub;
  }, [navigation]);
  const [customers, setCustomers] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [calendar, setCalendar] = useState([]);
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth() + 1);
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [selectedCalDate, setSelectedCalDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [report, setReport] = useState(null);
  const [reportPeriod, setReportPeriod] = useState('month');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [reportTab, setReportTab] = useState('overview');
  const [tickets, setTickets] = useState([]);
  const [subData, setSubData] = useState(null);
  const [subTab, setSubTab] = useState('plans'); // 'plans' | 'history'
  const [employees, setEmployees] = useState([]);
  const [roles, setRoles] = useState([]);
  const [teamTab, setTeamTab] = useState('staff');
  const [openAddRole, setOpenAddRole] = useState(false);
  const [roleForm, setRoleForm] = useState({
    name: '',
    permissionKeys: ['dashboard.view', 'bookings.view', 'bookings.create', 'dispatch.manage', 'returns.manage', 'customers.view'],
  });
  const [editStaffTarget, setEditStaffTarget] = useState(null);
  const [editStaffRoleIds, setEditStaffRoleIds] = useState([]);
  const [staffRolePickerOpen, setStaffRolePickerOpen] = useState(false);
  const [branches, setBranches] = useState([]);

  const [openAddCust, setOpenAddCust] = useState(false);
  const [custForm, setCustForm] = useState({ name: '', phone: '', town: '' });

  const [openAddMaint, setOpenAddMaint] = useState(false);
  const [maintForm, setMaintForm] = useState({
    equipmentId: '',
    title: '',
    costRupees: '',
    quantity: '1',
    scheduledDate: toYMD(new Date()),
    expectedReturnDate: '',
    customFields: [],
  });
  const [detailMaint, setDetailMaint] = useState(null);
  const [detailPay, setDetailPay] = useState(null);
  const [detailStaff, setDetailStaff] = useState(null);
  const [staffSalaries, setStaffSalaries] = useState([]);
  const [staffBookingPayouts, setStaffBookingPayouts] = useState([]);
  const [staffDetailTab, setStaffDetailTab] = useState('details');
  const [openAddSalary, setOpenAddSalary] = useState(false);
  const [salaryForm, setSalaryForm] = useState({
    amount: '',
    paidDate: '',
    payoutType: 'salary',
    note: '',
  });
  const [detailBranch, setDetailBranch] = useState(null);
  const [moveEqTarget, setMoveEqTarget] = useState(null);
  const [detailCust, setDetailCust] = useState(null);
  const [planPreview, setPlanPreview] = useState(null);
  const [rzpOrder, setRzpOrder] = useState(null);
  const [subBillingCycle, setSubBillingCycle] = useState('monthly');

  const [openTicket, setOpenTicket] = useState(false);
  const [detailTicket, setDetailTicket] = useState(null);
  const [ticketForm, setTicketForm] = useState({ subject: '', description: '' });

  const [openAddStaff, setOpenAddStaff] = useState(false);
  const [staffForm, setStaffForm] = useState({ name: '', phone: '', email: '', password: '', canLogin: true, roleIds: [], branchIds: [] });

  const [openAddBranch, setOpenAddBranch] = useState(false);
  const [branchForm, setBranchForm] = useState({ name: '', town: '', phone: '' });

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (openAddCust) {
          setOpenAddCust(false);
          return true;
        }
        if (openAddMaint) {
          setOpenAddMaint(false);
          return true;
        }
        if (openTicket) {
          setOpenTicket(false);
          return true;
        }
        if (openAddStaff) {
          setOpenAddStaff(false);
          return true;
        }
        if (openAddBranch) {
          setOpenAddBranch(false);
          return true;
        }
        if (section !== 'menu') {
          setSection('menu');
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [section, openAddCust, openAddMaint, openTicket, openAddStaff, openAddBranch])
  );

  const openStaffDetail = async (emp) => {
    setDetailStaff(emp);
    setStaffDetailTab('details');
    setStaffSalaries([]);
    setStaffBookingPayouts([]);
    setOpenAddSalary(false);
    try {
      const res = await api.get(`/employees/${emp._id}/salaries`);
      setStaffSalaries(res.data.salaries || []);
      setStaffBookingPayouts(res.data.bookingPayouts || []);
    } catch {
      setStaffSalaries([]);
      setStaffBookingPayouts([]);
    }
  };

  const loadReport = async (period = reportPeriod, fromDate = reportFrom, toDate = reportTo) => {
    const now = new Date();
    const clientDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const params = { period, clientDate };
    if (fromDate) params.fromDate = fromDate;
    if (toDate) params.toDate = toDate;
    const res = await api.get('/reports/summary', { params });
    setReport(res.data);
  };

  const loadSection = async (sec) => {
    setSection(sec);
    setSectionSearch('');
    setSectionLoading(true);
    try {
      if (sec === 'customers') {
        const res = await api.get('/customers');
        setCustomers(res.data.customers || []);
      } else if (sec === 'maintenance') {
        const [mRes, eRes] = await Promise.all([api.get('/maintenance'), api.get('/equipment')]);
        setMaintenance(mRes.data.records || []);
        const eqs = eRes.data.equipment || [];
        setEquipmentList(eqs);
        if (eqs[0]) setMaintForm((p) => ({ ...p, equipmentId: eqs[0]._id }));
      } else if (sec === 'calendar') {
        const res = await api.get('/bookings/calendar');
        setCalendar(res.data.events || []);
      } else if (sec === 'reports') {
        await loadReport(reportPeriod, reportFrom, reportTo);
      } else if (sec === 'support') {
        const res = await api.get('/support');
        setTickets(res.data.tickets || []);
      } else if (sec === 'subscription') {
        const res = await api.get('/subscriptions/current');
        setSubData(res.data);
      } else if (sec === 'team') {
        const [eRes, rRes, bRes] = await Promise.all([
          api.get('/employees'),
          api.get('/roles').catch(() => ({ data: { roles: [] } })),
          api.get('/branches').catch(() => ({ data: { branches: [] } })),
        ]);
        setEmployees(eRes.data.employees || []);
        setRoles(rRes.data.roles || []);
        setBranches(bRes.data.branches || []);
      } else if (sec === 'branches') {
        const [bRes, eRes, eqRes] = await Promise.all([
          api.get('/branches'),
          api.get('/employees').catch(() => ({ data: { employees: [] } })),
          api.get('/equipment').catch(() => ({ data: { equipment: [] } })),
        ]);
        setBranches(bRes.data.branches || []);
        setEmployees(eRes.data.employees || []);
        setEquipmentList(eqRes.data.equipment || []);
      }
    } finally {
      setSectionLoading(false);
    }
  };

  const handleChangePlan = (plan, actionLabel = 'Upgrade') => {
    setPlanPreview({ plan, actionLabel });
  };

  const confirmChangePlan = async () => {
    if (!planPreview?.plan) return;
    const { plan } = planPreview;
    const billingCycle = plan.monthlyPricePaise === 0 ? 'trial' : subBillingCycle;
    try {
      const orderRes = await api.post('/subscriptions/create-order', {
        planId: plan._id,
        billingCycle,
      });
      const ord = orderRes.data;
      if ((ord.amountPaise || 0) <= 0) {
        await api.post('/subscriptions/change-plan', {
          planId: plan._id,
          billingCycle,
        });
        setPlanPreview(null);
        showAlert({
          title: 'Plan Updated',
          message: `You are now on ${plan.name} plan.`,
          type: 'success',
        });
        loadSection('subscription');
        return;
      }
      setPlanPreview(null);
      setRzpOrder({
        ...ord,
        plan,
        billingCycle,
        method: 'upi',
      });
    } catch (err) {
      showAlert({
        title: 'Cannot Change Plan',
        message: err.response?.data?.error || 'Could not start payment',
        type: 'error',
      });
    }
  };

  const completeDemoRazorpay = async () => {
    if (!rzpOrder) return;
    const paymentId = `pay_demo_${Date.now()}`;
    try {
      await api.post('/subscriptions/change-plan', {
        planId: rzpOrder.plan._id,
        billingCycle: rzpOrder.billingCycle,
        razorpayOrderId: rzpOrder.orderId,
        razorpayPaymentId: paymentId,
        paymentMethod: rzpOrder.method || 'upi',
      });
      const pName = rzpOrder.plan.name;
      setRzpOrder(null);
      showAlert({
        title: 'Payment Successful',
        message: `${pName} activated! Payment ID: ${paymentId}`,
        type: 'success',
      });
      loadSection('subscription');
    } catch (err) {
      showAlert({
        title: 'Payment Verification Failed',
        message: err.response?.data?.error || 'Could not activate plan',
        type: 'error',
      });
    }
  };

  const handleCancelSub = (requestRefund = false) => {
    showConfirm({
      title: requestRefund ? 'Cancel & Request Refund' : 'Cancel Subscription',
      message: requestRefund
        ? 'Cancel your subscription and submit a refund request for your current cycle?'
        : 'Are you sure you want to cancel your subscription?',
      confirmText: 'Yes, Cancel',
      danger: true,
      onConfirm: async () => {
        await api.post('/subscriptions/cancel', { requestRefund });
        showAlert({
          title: 'Subscription Cancelled',
          message: requestRefund
            ? 'Subscription cancelled and refund request sent to Super Admin.'
            : 'Subscription cancelled.',
          type: 'info',
        });
        loadSection('subscription');
      },
    });
  };

  useEffect(() => {
    if (section !== 'menu') loadSection(section);
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        setSection('menu');
      };
    }, [])
  );

  useFocusEffect(
    useCallback(() => {
      if (['subscription', 'customers', 'reports'].includes(section)) {
        loadSection(section);
        const timer = setInterval(() => loadSection(section), 15000);
        return () => clearInterval(timer);
      }
      return undefined;
    }, [section])
  );

  const openCustomerDetail = async (c) => {
    try {
      const res = await api.get(`/customers/${c._id}`);
      setDetailCust(res.data);
    } catch {
      setDetailCust({ customer: c, bookings: [] });
    }
  };

  const createCustomer = async () => {
    try {
      if (custForm._editId) {
        await api.patch(`/customers/${custForm._editId}`, {
          name: custForm.name.trim(),
          phone: custForm.phone.trim(),
          town: custForm.town.trim(),
        });
      } else {
        await api.post('/customers', {
          name: custForm.name.trim(),
          phone: custForm.phone.trim(),
          town: custForm.town.trim(),
        });
      }
      setOpenAddCust(false);
      setCustForm({ _editId: null, name: '', phone: '', town: '' });
      loadSection('customers');
    } catch (err) {
      showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not save customer', type: 'error' });
    }
  };

  const createMaintenance = async () => {
    const selectedEq = equipmentList.find((e) => e._id === maintForm.equipmentId);
    const qty = Math.max(1, Number(maintForm.quantity || 1));
    const avail = selectedEq?.assetSummary?.available ?? selectedEq?.totalQuantity ?? 0;
    if (selectedEq?.trackingType === 'quantity' && qty > avail) {
      showAlert({ title: 'Invalid Quantity', message: `Only ${avail} available for maintenance.`, type: 'error' });
      return;
    }
    const customObj = {};
    (maintForm.customFields || []).forEach((cf) => {
      if (cf.key?.trim()) customObj[cf.key.trim()] = cf.value ?? '';
    });
    if (maintForm._cfKey?.trim()) {
      customObj[maintForm._cfKey.trim()] = maintForm._cfVal ?? '';
    }
    if (maintForm._editId) {
      await api.patch(`/maintenance/${maintForm._editId}`, {
        title: maintForm.title,
        quantity: qty,
        scheduledDate: maintForm.scheduledDate || undefined,
        expectedReturnDate: maintForm.expectedReturnDate || null,
        customFields: customObj,
        costPaise: Math.round(Number(maintForm.costRupees || 0) * 100),
      });
    } else {
      await api.post('/maintenance', {
        equipmentId: maintForm.equipmentId,
        recordType: 'breakdown',
        title: maintForm.title,
        quantity: qty,
        scheduledDate: maintForm.scheduledDate || undefined,
        expectedReturnDate: maintForm.expectedReturnDate || null,
        customFields: customObj,
        costPaise: Math.round(Number(maintForm.costRupees || 0) * 100),
      });
    }
    setOpenAddMaint(false);
    setMaintForm({
      ...maintForm,
      _editId: null,
      title: '',
      costRupees: '',
      quantity: '1',
      scheduledDate: toYMD(new Date()),
      expectedReturnDate: '',
      customFields: [],
    });
    loadSection('maintenance');
  };

  const completeMaintenance = (id) => {
    showConfirm({
      title: 'Complete Maintenance?',
      message: 'Mark this repair/service as completed and make the asset available again?',
      confirmText: 'Mark Completed',
      onConfirm: async () => {
        await api.patch(`/maintenance/${id}`, { status: 'completed' });
        showAlert({ title: 'Completed', message: 'Asset is now available for booking.', type: 'success' });
        loadSection('maintenance');
      },
    });
  };

  const createTicket = async () => {
    await api.post('/support', ticketForm);
    setOpenTicket(false);
    setTicketForm({ subject: '', description: '' });
    showAlert({
      title: 'Ticket Submitted',
      message: 'Support ticket sent to platform team',
      type: 'success',
    });
    loadSection('support');
  };

  if (section !== 'menu') {
    const cardStyle = [
      styles.listCard,
      shadow,
      { backgroundColor: themeColors.card, borderColor: themeColors.border },
    ];
    const inputStyle = [
      styles.input,
      { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text },
    ];

    return (
      <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
        <View
          style={[
            styles.subHeader,
            { backgroundColor: themeColors.card, borderColor: themeColors.border },
          ]}
        >
          <TouchableOpacity style={styles.backBtn} onPress={() => setSection('menu')}>
            <Ionicons name="arrow-back" size={20} color={themeColors.text} />
            <Text style={[styles.backText, { color: themeColors.text }]}>{t.back}</Text>
          </TouchableOpacity>
          <Text style={[styles.subTitle, { color: themeColors.text }]}>{section.toUpperCase()}</Text>
          <View style={{ width: 60 }} />
        </View>

        {sectionLoading ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <ActivityIndicator size="large" color={themeColors.primary} />
            <Text style={{ color: themeColors.textMuted, fontSize: 14, fontWeight: '600', marginTop: 10 }}>
              {t.loading}
            </Text>
          </View>
        ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
          {['customers', 'maintenance', 'team', 'branches', 'support'].includes(section) && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: themeColors.card,
                borderColor: themeColors.border,
                borderWidth: 1,
                borderRadius: 12,
                paddingHorizontal: 12,
                height: 42,
                marginBottom: 12,
              }}
            >
              <Ionicons name="search" size={18} color={themeColors.textMuted} style={{ marginRight: 8 }} />
              <TextInput
                style={{ flex: 1, color: themeColors.text, fontSize: fs(14) }}
                placeholder={`Search ${section}...`}
                placeholderTextColor={themeColors.textMuted}
                value={sectionSearch}
                onChangeText={setSectionSearch}
              />
              {!!sectionSearch && (
                <TouchableOpacity onPress={() => setSectionSearch('')}>
                  <Ionicons name="close-circle" size={18} color={themeColors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
          )}
          {section === 'customers' && (() => {
            const q = sectionSearch.trim().toLowerCase();
            const filtered = q
              ? customers.filter(
                  (c) =>
                    (c.name || '').toLowerCase().includes(q) ||
                    (c.phone || '').toLowerCase().includes(q) ||
                    (c.town || '').toLowerCase().includes(q)
                )
              : customers;
            return (
            <>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => {
                  setCustForm({ _editId: null, name: '', phone: '', town: '' });
                  setOpenAddCust(true);
                }}
              >
                <Text style={styles.primaryBtnText}>{t.addCustomer}</Text>
              </TouchableOpacity>
              {filtered.length === 0 ? (
                <View style={[cardStyle, { alignItems: 'center', paddingVertical: 32 }]}>
                  <Ionicons name="people-outline" size={34} color={themeColors.textMuted} />
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(14), fontWeight: '700', marginTop: 8 }}>
                    {t.noCustomers}
                  </Text>
                </View>
              ) : filtered.map((c) => (
                <TouchableOpacity key={c._id} activeOpacity={0.85} onPress={() => openCustomerDetail(c)} style={cardStyle}>
                  <Text style={[styles.itemTitle, { color: themeColors.text }]}>{c.name}</Text>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                      {c.phone} • {c.town || '-'}
                    </Text>
                    <Text
                      style={{
                        fontWeight: '700',
                        color: c.outstandingPaise > 0 ? themeColors.danger : themeColors.success,
                      }}
                    >
                      Due: {formatINR(c.outstandingPaise)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: themeColors.primary }]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        setCustForm({
                          _editId: c._id,
                          name: c.name || '',
                          phone: c.phone || '',
                          town: c.town || '',
                        });
                        setOpenAddCust(true);
                      }}
                    >
                      <Text style={styles.smallBtnText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: themeColors.danger }]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        showConfirm({
                          title: 'Delete Customer?',
                          message: `Delete "${c.name}"?`,
                          confirmText: 'Delete',
                          danger: true,
                          onConfirm: async () => {
                            try {
                              await api.delete(`/customers/${c._id}`);
                              loadSection('customers');
                            } catch (err) {
                              showAlert({ title: 'Cannot Delete', message: err.response?.data?.error || 'Could not delete customer', type: 'error' });
                            }
                          },
                        });
                      }}
                    >
                      <Text style={styles.smallBtnText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              ))}
            </>
            );
          })()}

          {section === 'maintenance' && (() => {
            const q = sectionSearch.trim().toLowerCase();
            const filtered = q
              ? maintenance.filter(
                  (m) =>
                    (m.title || '').toLowerCase().includes(q) ||
                    (m.equipmentId?.name || '').toLowerCase().includes(q) ||
                    (m.assetId?.assetCode || '').toLowerCase().includes(q) ||
                    (m.status || '').toLowerCase().includes(q)
                )
              : maintenance;
            return (
            <>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => setOpenAddMaint(true)}
              >
                <Text style={styles.primaryBtnText}>{t.logMaintenance}</Text>
              </TouchableOpacity>
              {filtered.length === 0 ? (
                <View style={[cardStyle, { alignItems: 'center', paddingVertical: 32 }]}>
                  <Ionicons name="build-outline" size={34} color={themeColors.textMuted} />
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(14), fontWeight: '700', marginTop: 8 }}>
                    {t.noMaintenance}
                  </Text>
                </View>
              ) : filtered.map((m) => (
                <TouchableOpacity key={m._id} activeOpacity={0.85} onPress={() => setDetailMaint(m)} style={cardStyle}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1, paddingRight: 8 }]} numberOfLines={1}>
                      {m.title}
                    </Text>
                    <Text style={[styles.badge, { color: themeColors.primary }]}>{m.status.toUpperCase()}</Text>
                  </View>
                  <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                    {m.equipmentId?.name}{m.assetId?.assetCode ? ` (${m.assetId.assetCode})` : ''} • Qty: {m.quantity || 1} • {formatINR(m.costPaise)}
                  </Text>
                  <Text style={{ fontSize: 12, color: themeColors.textMuted, marginTop: 2 }}>
                    Sent: {formatDate(m.scheduledDate || m.createdAt)}
                    {m.expectedReturnDate ? ` • Exp Return: ${formatDate(m.expectedReturnDate)}` : ''}
                  </Text>
                  {m.status !== 'completed' && (
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: themeColors.success, marginTop: 10 }]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        completeMaintenance(m._id);
                      }}
                    >
                      <Text style={styles.smallBtnText}>Mark Completed</Text>
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              ))}
            </>
            );
          })()}

          {section === 'calendar' && (() => {
            const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
            const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
            const firstWeekday = new Date(calYear, calMonth - 1, 1).getDay();
            const daysInMonth = new Date(calYear, calMonth, 0).getDate();
            const cells = [
              ...Array.from({ length: firstWeekday }, () => null),
              ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
            ];
            const toDayKey = (dt) => {
              const x = new Date(dt);
              return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
            };
            const todayKey = toDayKey(new Date());
            const eventsForDay = (ymd) =>
              calendar.filter((ev) => {
                const s = toDayKey(ev.startDate);
                const e = toDayKey(ev.endDate);
                return ymd >= s && ymd <= e;
              });
            const dayEvents = selectedCalDate ? eventsForDay(selectedCalDate) : calendar;

            return (
              <>
                <View style={cardStyle}>
                  <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                    <TouchableOpacity
                      onPress={() => {
                        if (calMonth === 1) {
                          setCalMonth(12);
                          setCalYear((y) => y - 1);
                        } else {
                          setCalMonth((m) => m - 1);
                        }
                      }}
                      style={{ padding: 6 }}
                    >
                      <Ionicons name="chevron-back" size={20} color={themeColors.text} />
                    </TouchableOpacity>
                    <Text style={[styles.itemTitle, { color: themeColors.text }]}>
                      {MONTHS[calMonth - 1]} {calYear}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        if (calMonth === 12) {
                          setCalMonth(1);
                          setCalYear((y) => y + 1);
                        } else {
                          setCalMonth((m) => m + 1);
                        }
                      }}
                      style={{ padding: 6 }}
                    >
                      <Ionicons name="chevron-forward" size={20} color={themeColors.text} />
                    </TouchableOpacity>
                  </View>

                  <View style={{ flexDirection: 'row', marginBottom: 6 }}>
                    {WEEKDAYS.map((w) => (
                      <Text key={w} style={{ width: '14.28%', textAlign: 'center', fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>
                        {w}
                      </Text>
                    ))}
                  </View>

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {cells.map((d, idx) => {
                      if (!d) return <View key={`ce-${idx}`} style={{ width: '14.28%', aspectRatio: 1 }} />;
                      const ymd = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                      const count = eventsForDay(ymd).length;
                      const isSel = ymd === selectedCalDate;
                      const isToday = ymd === todayKey;
                      const hasEvents = count > 0;
                      const isPast = ymd < todayKey;
                      const activeAccent = isPast ? '#DC2626' : '#16A34A';
                      const softTint = isPast ? '#FECACA' : '#BBF7D0';
                      const softText = isPast ? '#991B1B' : '#166534';
                      return (
                        <TouchableOpacity
                          key={ymd}
                          onPress={() => setSelectedCalDate(isSel ? '' : ymd)}
                          activeOpacity={0.7}
                          style={{
                            width: '14.28%',
                            aspectRatio: 1,
                            justifyContent: 'center',
                            alignItems: 'center',
                            padding: 2,
                          }}
                        >
                          <View
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 19,
                              justifyContent: 'center',
                              alignItems: 'center',
                              backgroundColor: isSel
                                ? activeAccent
                                : hasEvents
                                ? softTint
                                : isToday
                                ? '#DCFCE7'
                                : 'transparent',
                              borderWidth: isSel ? 2 : !isSel && (isToday || hasEvents) ? 1.5 : 0,
                              borderColor: isSel ? themeColors.text : activeAccent,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 13,
                                lineHeight: 16,
                                fontWeight: isSel || isToday || hasEvents ? '800' : '600',
                                color: isSel
                                  ? '#FFFFFF'
                                  : hasEvents
                                  ? softText
                                  : isToday
                                  ? '#166534'
                                  : isPast
                                  ? themeColors.textMuted
                                  : themeColors.text,
                              }}
                            >
                              {d}
                            </Text>
                            {hasEvents && (
                              <View style={{ flexDirection: 'row', gap: 2, marginTop: 2 }}>
                                {Array.from({ length: Math.min(count, 3) }).map((_, dotIdx) => (
                                  <View
                                    key={dotIdx}
                                    style={{
                                      width: 5,
                                      height: 5,
                                      borderRadius: 2.5,
                                      backgroundColor: isSel ? '#FDE047' : activeAccent,
                                    }}
                                  />
                                ))}
                              </View>
                            )}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={[styles.rowBetween, { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }]}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted }}>
                      {selectedCalDate ? `Bookings on ${formatDate(selectedCalDate)} (${dayEvents.length})` : `All Scheduled (${dayEvents.length})`}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        const now = new Date();
                        setCalMonth(now.getMonth() + 1);
                        setCalYear(now.getFullYear());
                        setSelectedCalDate(todayKey);
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary }}>Today</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {dayEvents.length === 0 ? (
                  <View style={[cardStyle, { alignItems: 'center', paddingVertical: 24 }]}>
                    <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>No bookings for this date</Text>
                  </View>
                ) : (
                  dayEvents.map((ev) => (
                    <View key={ev._id} style={cardStyle}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.itemTitle, { color: themeColors.text }]}>
                          {ev.bookingNumber} — {ev.customerName}
                        </Text>
                        <Text style={[styles.badge, { color: themeColors.primary }]}>{ev.status}</Text>
                      </View>
                      <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                        {formatDate(ev.startDate)} → {formatDate(ev.endDate)}
                      </Text>
                    </View>
                  ))
                )}
              </>
            );
          })()}

          {section === 'reports' && report && (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {[
                  { key: 'today', label: 'Today' },
                  { key: 'week', label: 'Week' },
                  { key: 'month', label: 'Month' },
                  { key: 'year', label: 'This Year' },
                  { key: 'all', label: 'All Time' },
                ].map((opt) => {
                  const active = reportPeriod === opt.key && !reportFrom && !reportTo;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      onPress={() => {
                        setReportPeriod(opt.key);
                        setReportFrom('');
                        setReportTo('');
                        loadReport(opt.key, '', '');
                      }}
                      style={[
                        styles.pill,
                        { backgroundColor: themeColors.card, borderColor: themeColors.border },
                        active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                      ]}
                    >
                      <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                </ScrollView>

              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12, alignItems: 'center' }}>
                <DatePickerField
                  value={reportFrom}
                  onChange={(v) => {
                    const nextTo = reportTo && v > reportTo ? v : reportTo;
                    setReportFrom(v);
                    if (nextTo !== reportTo) setReportTo(nextTo);
                    loadReport(reportPeriod, v, nextTo);
                  }}
                  themeColors={themeColors}
                  style={{ flex: 1 }}
                />
                <DatePickerField
                  value={reportTo}
                  onChange={(v) => {
                    if (reportFrom && v < reportFrom) {
                      showAlert({ title: 'Invalid Date Range', message: 'To date cannot be before From date', type: 'error' });
                      return;
                    }
                    setReportTo(v);
                    loadReport(reportPeriod, reportFrom, v);
                  }}
                  themeColors={themeColors}
                  style={{ flex: 1 }}
                />
                {(reportFrom || reportTo) && (
                  <TouchableOpacity
                    onPress={() => {
                      setReportFrom('');
                      setReportTo('');
                      loadReport(reportPeriod, '', '');
                    }}
                    style={[styles.pill, { marginRight: 0, paddingVertical: 11, backgroundColor: themeColors.card, borderColor: themeColors.border }]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.danger }}>Clear</Text>
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                {[
                  { key: 'overview', label: 'Overview' },
                  { key: 'customers', label: `Customers (${(report.customerBreakdown || []).length})` },
                  { key: 'staff', label: `Staff (${(report.staffPayouts || []).length})` },
                  { key: 'equipment', label: `Equipment (${(report.equipmentUtilization || []).length})` },
                ].map((tb) => {
                  const active = reportTab === tb.key;
                  return (
                    <TouchableOpacity
                      key={tb.key}
                      onPress={() => setReportTab(tb.key)}
                      style={[
                        styles.pill,
                        { backgroundColor: themeColors.card, borderColor: themeColors.border },
                        active && { backgroundColor: themeColors.secondary, borderColor: themeColors.secondary },
                      ]}
                    >
                      <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                        {tb.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                </ScrollView>

              {reportTab === 'overview' && (
                <>
                  <View style={cardStyle}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                      BUSINESS FINANCIAL SUMMARY
                    </Text>
                    {[
                      { label: 'Total Billed', value: formatINR(report.summary?.totalRevenuePaise), color: themeColors.text },
                      { label: 'Collected', value: formatINR(report.summary?.collectedPaise), color: themeColors.success },
                      { label: 'Pending Due', value: formatINR(report.summary?.pendingPaise), color: themeColors.warning },
                      { label: 'Damage Charges', value: formatINR(report.summary?.damageChargesPaise), color: themeColors.danger },
                      { label: 'Late Fees', value: formatINR(report.summary?.lateChargesPaise), color: themeColors.danger },
                      { label: 'Booking Staff Charges', value: formatINR(report.summary?.staffChargesPaise), color: themeColors.primary },
                      { label: 'Staff Salaries / Payouts', value: formatINR(report.summary?.staffSalariesPaise), color: themeColors.primary },
                      { label: 'Maintenance Cost', value: formatINR(report.summary?.maintenanceCostPaise), color: themeColors.danger },
                      {
                        label: 'Net Profit (Collected - Maint - Staff)',
                        value: formatINR(report.summary?.netProfitPaise),
                        color: (report.summary?.netProfitPaise || 0) >= 0 ? themeColors.success : themeColors.danger,
                      },
                    ].map((r, idx, arr) => (
                      <View
                        key={r.label}
                        style={[
                          styles.rowBetween,
                          {
                            paddingVertical: 7,
                            borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                            borderBottomColor: themeColors.border,
                          },
                        ]}
                      >
                        <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                        <Text style={{ color: r.color, fontSize: 13, fontWeight: '800' }}>{r.value}</Text>
                      </View>
                    ))}
                  </View>

                  <View style={cardStyle}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                      BOOKINGS STATUS SUMMARY
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {[
                        { label: 'Total', val: report.summary?.totalBookings ?? 0, color: themeColors.text },
                        { label: 'Completed', val: report.summary?.completedBookings ?? 0, color: themeColors.success },
                        { label: 'Active', val: report.summary?.activeBookings ?? 0, color: themeColors.primary },
                        { label: 'Cancelled', val: report.summary?.cancelledBookings ?? 0, color: themeColors.danger },
                        { label: 'Quotations', val: report.summary?.quotationsCount ?? 0, color: themeColors.warning },
                        { label: 'Overdue', val: report.summary?.overdueCount ?? 0, color: themeColors.danger },
                      ].map((s) => (
                        <View
                          key={s.label}
                          style={{
                            width: '31%',
                            padding: 10,
                            borderRadius: 10,
                            backgroundColor: themeColors.bg,
                            borderWidth: 1,
                            borderColor: themeColors.border,
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>{s.label}</Text>
                          <Text style={{ fontSize: 16, fontWeight: '800', color: s.color, marginTop: 2 }}>{s.val}</Text>
                        </View>
                      ))}
                    </View>
                  </View>

                  <Text style={[styles.section, { color: themeColors.text }]}>
                    {reportPeriod === 'year' || reportPeriod === 'all' ? 'Monthly Breakdown' : 'Daily Breakdown'}
                  </Text>
                  {(report.periodBreakdown || []).length === 0 ? (
                    <View style={[cardStyle, { alignItems: 'center', paddingVertical: 20 }]}>
                      <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>No activity in selected dates</Text>
                    </View>
                  ) : (
                    (report.periodBreakdown || []).map((row) => (
                      <View key={row.key} style={cardStyle}>
                        <View style={styles.rowBetween}>
                          <Text style={[styles.itemTitle, { color: themeColors.text }]}>{row.label}</Text>
                          <Text style={[styles.itemTitle, { color: row.netPaise >= 0 ? themeColors.success : themeColors.danger }]}>
                            Net: {formatINR(row.netPaise)}
                          </Text>
                        </View>
                        <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                          {row.bookings} booking(s) • Collected: {formatINR(row.collectedPaise)} • Maint: {formatINR(row.maintenancePaise)} • Staff: {formatINR(row.staffPaise || 0)} • Salary: {formatINR(row.salaryPaise || 0)}
                        </Text>
                      </View>
                    ))
                  )}
                </>
              )}

              {reportTab === 'customers' && (
                (report.customerBreakdown || []).length === 0 ? (
                  <View style={[cardStyle, { alignItems: 'center', paddingVertical: 20 }]}>
                    <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>No customer bookings in selected dates</Text>
                  </View>
                ) : (
                  (report.customerBreakdown || []).map((c, idx) => (
                    <View key={`${c.phone}_${idx}`} style={cardStyle}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1 }]}>{c.name}</Text>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.success }}>
                          Paid: {formatINR(c.paidPaise)}
                        </Text>
                      </View>
                      <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                        {c.phone || '-'} • {c.bookingsCount} booking(s) • Billed: {formatINR(c.billedPaise)} • Due: {formatINR(c.duePaise)}
                      </Text>
                    </View>
                  ))
                )
              )}

              {reportTab === 'staff' && (
                (report.staffPayouts || []).length === 0 ? (
                  <View style={[cardStyle, { alignItems: 'center', paddingVertical: 20 }]}>
                    <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>No staff charges recorded in selected dates</Text>
                  </View>
                ) : (
                  (report.staffPayouts || []).map((stf, idx) => (
                    <View key={`${stf.staffName}_${idx}`} style={cardStyle}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.itemTitle, { color: themeColors.text }]}>{stf.staffName}</Text>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: themeColors.primary }}>
                          {formatINR(stf.totalPaise)}
                        </Text>
                      </View>
                      <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                        Booking: {formatINR(stf.bookingPaise ?? stf.totalPaise)} ({stf.bookingsCount || 0}) • Salary: {formatINR(stf.salaryPaise || 0)} ({stf.salaryCount || 0})
                      </Text>
                      {(stf.customerBilledPaise || 0) > (stf.bookingPaise || 0) && (
                        <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.success, marginTop: 3 }}>
                          Customer Billed: {formatINR(stf.customerBilledPaise)} • Margin Kept: {formatINR(stf.customerBilledPaise - stf.bookingPaise)}
                        </Text>
                      )}
                    </View>
                  ))
                )
              )}

              {reportTab === 'equipment' && (
                (report.equipmentUtilization || []).length === 0 ? (
                  <View style={[cardStyle, { alignItems: 'center', paddingVertical: 20 }]}>
                    <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>No equipment revenue in selected dates</Text>
                  </View>
                ) : (
                  (report.equipmentUtilization || []).map((eq) => (
                    <View key={eq.name} style={cardStyle}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.itemTitle, { color: themeColors.text }]}>{eq.name}</Text>
                        <Text style={[styles.itemTitle, { color: themeColors.success }]}>
                          Net: {formatINR(eq.netProfitPaise ?? eq.revenuePaise)}
                        </Text>
                      </View>
                      <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                        {eq.bookings} booking(s) • Rev: {formatINR(eq.revenuePaise)} • Maint: {formatINR(eq.maintenanceCostPaise || 0)}
                      </Text>
                    </View>
                  ))
                )
              )}
            </>
          )}

          {section === 'team' && (
            <>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary }]}
                  onPress={() => {
                    setStaffForm({ _editId: null, name: '', phone: '', email: '', password: '', canLogin: true, roleIds: [] });
                    setOpenAddStaff(true);
                  }}
                >
                  <Text style={styles.primaryBtnText}>+ Add Staff</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.secondary }]}
                  onPress={() => {
                    setRoleForm({
                      _editId: null,
                      name: '',
                      permissionKeys: ['dashboard.view', 'bookings.view', 'bookings.create', 'dispatch.manage', 'returns.manage', 'customers.view'],
                    });
                    setOpenAddRole(true);
                  }}
                >
                  <Text style={styles.primaryBtnText}>+ Create Role</Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                {[
                  { key: 'staff', label: `Staff (${employees.length})` },
                  { key: 'roles', label: `Roles (${roles.length})` },
                ].map((tb) => {
                  const active = teamTab === tb.key;
                  return (
                    <TouchableOpacity
                      key={tb.key}
                      onPress={() => setTeamTab(tb.key)}
                      style={[
                        styles.pill,
                        { flex: 1, alignItems: 'center', marginRight: 0, backgroundColor: themeColors.card, borderColor: themeColors.border },
                        active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                      ]}
                    >
                      <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                        {tb.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {teamTab === 'staff' && (() => {
                const q = sectionSearch.trim().toLowerCase();
                const filteredEmp = q
                  ? employees.filter(
                      (m) =>
                        (m.userId?.name || '').toLowerCase().includes(q) ||
                        (m.userId?.phone || '').toLowerCase().includes(q) ||
                        (m.status || '').toLowerCase().includes(q)
                    )
                  : employees;
                return filteredEmp.length === 0 ? (
                <View style={[cardStyle, { alignItems: 'center', paddingVertical: 32 }]}>
                  <Ionicons name="person-outline" size={34} color={themeColors.textMuted} />
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(14), fontWeight: '700', marginTop: 8 }}>
                    {t.noStaff}
                  </Text>
                </View>
              ) : filteredEmp.map((m) => (
                <TouchableOpacity key={m._id} activeOpacity={0.85} onPress={() => openStaffDetail(m)} style={cardStyle}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1, paddingRight: 8 }]}>
                      {m.userId?.name || 'Staff'}
                    </Text>
                    <Text style={[styles.badge, { color: m.isOwner ? themeColors.success : m.canLogin === false ? themeColors.warning : themeColors.primary }]}>
                      {m.isOwner
                        ? 'OWNER (PROTECTED)'
                        : m.canLogin === false
                        ? 'FIELD STAFF (NO LOGIN)'
                        : (m.roleIds || []).map((r) => r.name).filter(Boolean).join(', ') || 'NO ROLE'}
                    </Text>
                  </View>
                  <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                    {m.userId?.phone} • Status: {m.status}
                    {(m.branchIds || []).length > 0 ? ` • ${m.branchIds.map((b) => b.name).filter(Boolean).join(', ')}` : ''}
                  </Text>
                  {!m.isOwner && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                      <TouchableOpacity
                        style={[styles.smallBtn, { backgroundColor: themeColors.primary }]}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          setStaffForm({
                            _editId: m._id,
                            name: m.userId?.name || '',
                            phone: m.userId?.phone || '',
                            email: m.userId?.email || '',
                            password: '',
                            canLogin: m.canLogin !== false,
                            roleIds: (m.roleIds || []).map((r) => r._id || r),
                            branchIds: (m.branchIds || []).map((b) => b._id || b),
                          });
                          setOpenAddStaff(true);
                        }}
                      >
                        <Text style={styles.smallBtnText}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.smallBtn, { backgroundColor: themeColors.danger }]}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          showConfirm({
                            title: 'Delete Staff?',
                            message: `Remove ${m.userId?.name || 'this staff member'} from your business?`,
                            confirmText: 'Delete',
                            danger: true,
                            onConfirm: async () => {
                              await api.delete(`/employees/${m._id}`);
                              loadSection('team');
                            },
                          });
                        }}
                      >
                        <Text style={styles.smallBtnText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </TouchableOpacity>
              ));
              })()}

              {teamTab === 'roles' && (roles.length === 0 ? (
                <View style={[cardStyle, { alignItems: 'center', paddingVertical: 24 }]}>
                  <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>No roles created yet.</Text>
                </View>
              ) : roles.map((r) => (
                <View key={r._id} style={cardStyle}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1 }]}>{r.name}</Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted }}>
                      {(r.permissionKeys || []).length} permissions
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: themeColors.primary }]}
                      onPress={() => {
                        setRoleForm({
                          _editId: r._id,
                          name: r.name,
                          permissionKeys: r.permissionKeys || [],
                        });
                        setOpenAddRole(true);
                      }}
                    >
                      <Text style={styles.smallBtnText}>Edit Role</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: themeColors.danger }]}
                      onPress={() => {
                        showConfirm({
                          title: 'Delete Role?',
                          message: `Delete "${r.name}"? Staff with this role will lose these permissions.`,
                          confirmText: 'Delete',
                          danger: true,
                          onConfirm: async () => {
                            await api.delete(`/roles/${r._id}`);
                            loadSection('team');
                          },
                        });
                      }}
                    >
                      <Text style={styles.smallBtnText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )))}
            </>
          )}

          {section === 'branches' && (() => {
            const q = sectionSearch.trim().toLowerCase();
            const filteredBr = q
              ? branches.filter(
                  (br) =>
                    (br.name || '').toLowerCase().includes(q) ||
                    (br.town || '').toLowerCase().includes(q) ||
                    (br.phone || '').toLowerCase().includes(q)
                )
              : branches;
            return (
            <>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => {
                  setBranchForm({ _editId: null, name: '', town: '', phone: '', staffIds: [] });
                  setOpenAddBranch(true);
                }}
              >
                <Text style={styles.primaryBtnText}>{t.addBranch}</Text>
              </TouchableOpacity>
              {filteredBr.length === 0 ? (
                <View style={[cardStyle, { alignItems: 'center', paddingVertical: 32 }]}>
                  <Ionicons name="business-outline" size={34} color={themeColors.textMuted} />
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(14), fontWeight: '700', marginTop: 8 }}>
                    {t.noBranches}
                  </Text>
                </View>
              ) : filteredBr.map((br) => (
                <TouchableOpacity key={br._id} activeOpacity={0.85} onPress={() => setDetailBranch(br)} style={cardStyle}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1 }]}>{br.name}</Text>
                    {br.isMain && (
                      <Text style={[styles.badge, { color: themeColors.success }]}>MAIN</Text>
                    )}
                  </View>
                  <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                    {br.town || '-'} {br.phone ? `• ${br.phone}` : ''}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: themeColors.primary }]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        const assignedIds = employees
                          .filter((m) => !m.isOwner && (m.branchIds || []).some((b) => String(b._id || b) === String(br._id)))
                          .map((m) => m._id);
                        setBranchForm({
                          _editId: br._id,
                          name: br.name || '',
                          town: br.town || '',
                          phone: br.phone || '',
                          staffIds: assignedIds,
                        });
                        setOpenAddBranch(true);
                      }}
                    >
                      <Text style={styles.smallBtnText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: themeColors.danger }]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        showConfirm({
                          title: 'Delete Branch?',
                          message: `Delete branch "${br.name}"?`,
                          confirmText: 'Delete',
                          danger: true,
                          onConfirm: async () => {
                            await api.delete(`/branches/${br._id}`);
                            loadSection('branches');
                          },
                        });
                      }}
                    >
                      <Text style={styles.smallBtnText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              ))}
            </>
            );
          })()}

          {section === 'support' && (() => {
            const q = sectionSearch.trim().toLowerCase();
            const filteredTk = q
              ? tickets.filter(
                  (tk) =>
                    (tk.ticketNumber || '').toLowerCase().includes(q) ||
                    (tk.subject || '').toLowerCase().includes(q) ||
                    (tk.description || '').toLowerCase().includes(q) ||
                    (tk.status || '').toLowerCase().includes(q)
                )
              : tickets;
            return (
            <>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => setOpenTicket(true)}
              >
                <Text style={styles.primaryBtnText}>{t.raiseTicket}</Text>
              </TouchableOpacity>
              {filteredTk.length === 0 ? (
                <View style={[cardStyle, { alignItems: 'center', paddingVertical: 32 }]}>
                  <Ionicons name="help-buoy-outline" size={34} color={themeColors.textMuted} />
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(14), fontWeight: '700', marginTop: 8 }}>
                    {t.noTickets}
                  </Text>
                </View>
              ) : filteredTk.map((tk) => (
                <TouchableOpacity key={tk._id} activeOpacity={0.85} onPress={() => setDetailTicket(tk)} style={cardStyle}>
                  <View style={[styles.rowBetween, { alignItems: 'flex-start', gap: 8 }]}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1, fontSize: fs(15) }]}>
                      {tk.ticketNumber} — {tk.subject}
                    </Text>
                    <Text style={[styles.badge, { color: themeColors.primary, flexShrink: 0 }]}>
                      {String(tk.status || 'open').replace('_', ' ').toUpperCase()}
                    </Text>
                  </View>
                  {!!tk.description && (
                    <Text style={[styles.itemSub, { color: themeColors.textMuted, fontSize: fs(13) }]} numberOfLines={2}>
                      {tk.description}
                    </Text>
                  )}
                  <View style={[styles.rowBetween, { marginTop: 6 }]}>
                    <Text style={{ fontSize: fs(11), color: themeColors.textMuted }}>
                      {formatDateTime(tk.createdAt)}
                    </Text>
                    {!!tk.adminNotes && (
                      <Text style={{ fontSize: fs(11), fontWeight: '700', color: themeColors.success }}>
                        Super Admin Replied →
                      </Text>
                    )}
                  </View>
                </TouchableOpacity>
              ))}
            </>
            );
          })()}

          {section === 'subscription' && subData && (
            <>
              <View
                style={[
                  styles.subTabRow,
                  { backgroundColor: themeColors.card, borderColor: themeColors.border },
                ]}
              >
                {[
                  { key: 'plans', label: 'Plans & Status' },
                  { key: 'history', label: `History (${subData.payments?.length || 0})` },
                ].map((tabItem) => {
                  const active = subTab === tabItem.key;
                  return (
                    <TouchableOpacity
                      key={tabItem.key}
                      onPress={() => setSubTab(tabItem.key)}
                      style={[
                        styles.subTabBtn,
                        active && { backgroundColor: themeColors.primary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.subTabText,
                          { color: active ? '#fff' : themeColors.textMuted },
                        ]}
                      >
                        {tabItem.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {subTab === 'plans' ? (
                <>
                  {(() => {
                    const sub = subData.subscription;
                    const usage = subData.usage || { equipmentCount: 0, branchCount: 0, staffCount: 0 };
                    const ent = sub?.entitlements?.maxEquipment !== undefined ? sub.entitlements : sub?.planId?.limits || {};
                    const daysLeft = sub?.renewalDate
                      ? Math.max(0, Math.ceil((new Date(sub.renewalDate).getTime() - Date.now()) / 86400000))
                      : 0;
                    const st = (sub?.status || 'trialing').toUpperCase();
                    const stColor =
                      st === 'ACTIVE' ? themeColors.success : st === 'TRIALING' ? themeColors.primary : themeColors.danger;
                    return (
                      <View style={cardStyle}>
                        <View style={styles.rowBetween}>
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: themeColors.textMuted }}>CURRENT PLAN</Text>
                            <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: 18, marginTop: 2 }]}>
                              {sub?.planId?.name || 'Starter'}{' '}
                              {sub?.billingCycle === 'trial' ? '(Free Trial)' : ''}
                            </Text>
                          </View>
                          <View style={{ backgroundColor: `${stColor}20`, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: stColor }}>{st}</Text>
                          </View>
                        </View>

                        <View style={[styles.rowBetween, { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }]}>
                          <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                            {sub?.billingCycle === 'trial' ? 'Free Trial' : `${formatINR(sub?.amountPaise)} / month`}
                          </Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: daysLeft <= 3 ? themeColors.danger : themeColors.text }}>
                            {st === 'EXPIRED' || st === 'CANCELLED' ? 'Expired / Inactive' : `${daysLeft} day(s) left`}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 11, color: themeColors.textMuted, marginTop: 2 }}>
                          Valid: {formatDate(sub?.startDate)} → {formatDate(sub?.renewalDate)}
                        </Text>

                        <View style={{ marginTop: 12, gap: 6 }}>
                          {[
                            { label: 'Equipment', used: usage.equipmentCount, max: ent.maxEquipment ?? 25 },
                            { label: 'Branches', used: usage.branchCount, max: ent.maxBranches ?? 1 },
                            { label: 'Staff', used: usage.staffCount, max: ent.maxStaff ?? 3 },
                          ].map((u) => {
                            const pct = u.max > 0 ? Math.min(100, Math.round((u.used / u.max) * 100)) : 0;
                            const over = u.used >= u.max;
                            return (
                              <View key={u.label}>
                                <View style={styles.rowBetween}>
                                  <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.text }}>{u.label}</Text>
                                  <Text style={{ fontSize: 12, fontWeight: '700', color: over ? themeColors.danger : themeColors.textMuted }}>
                                    {u.used} / {u.max}
                                  </Text>
                                </View>
                                <View style={{ height: 6, borderRadius: 4, backgroundColor: themeColors.border, marginTop: 3, overflow: 'hidden' }}>
                                  <View style={{ width: `${pct}%`, height: '100%', backgroundColor: over ? themeColors.danger : themeColors.primary }} />
                                </View>
                              </View>
                            );
                          })}
                        </View>

                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                          {(st === 'EXPIRED' || st === 'CANCELLED' || daysLeft <= 3) && sub?.planId && (
                            <TouchableOpacity
                              style={[styles.smallBtn, { backgroundColor: themeColors.success }]}
                              onPress={() => handleChangePlan(sub.planId, 'Renew')}
                            >
                              <Text style={styles.smallBtnText}>Renew Plan</Text>
                            </TouchableOpacity>
                          )}
                          {sub?.status !== 'cancelled' && (
                            <>
                              <TouchableOpacity
                                style={[styles.smallBtn, { backgroundColor: themeColors.danger }]}
                                onPress={() => handleCancelSub(false)}
                              >
                                <Text style={styles.smallBtnText}>Cancel Plan</Text>
                              </TouchableOpacity>
                              {sub?.billingCycle !== 'trial' && (sub?.amountPaise || 0) > 0 && (
                                <TouchableOpacity
                                  style={[styles.smallBtn, { backgroundColor: themeColors.warning }]}
                                  onPress={() => handleCancelSub(true)}
                                >
                                  <Text style={styles.smallBtnText}>Cancel & Refund</Text>
                                </TouchableOpacity>
                              )}
                            </>
                          )}
                        </View>
                      </View>
                    );
                  })()}

                  <View style={[styles.rowBetween, { marginTop: 12, marginBottom: 8 }]}>
                    <Text style={[styles.section, { color: themeColors.text, marginTop: 0, marginBottom: 0 }]}>
                      {['cancelled', 'expired'].includes(subData.subscription?.status)
                        ? 'Choose a Plan'
                        : 'Upgrade / Downgrade Plan'}
                    </Text>
                    <View style={{ flexDirection: 'row', backgroundColor: themeColors.card, borderRadius: 10, borderWidth: 1, borderColor: themeColors.border, padding: 2 }}>
                      {[
                        { key: 'monthly', label: 'Monthly' },
                        { key: 'annual', label: 'Annual' },
                      ].map((cy) => (
                        <TouchableOpacity
                          key={cy.key}
                          onPress={() => setSubBillingCycle(cy.key)}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 8,
                            backgroundColor: subBillingCycle === cy.key ? themeColors.primary : 'transparent',
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: subBillingCycle === cy.key ? '#fff' : themeColors.textMuted }}>
                            {cy.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                  {(subData.plans || [])
                    .filter((p) => (p.monthlyPricePaise || 0) > 0)
                    .map((p) => {
                    const curPlan = subData.subscription?.planId;
                    const isInactive = ['cancelled', 'expired'].includes(subData.subscription?.status);
                    const isCurrent =
                      curPlan?._id === p._id &&
                      ['active', 'trialing'].includes(subData.subscription?.status) &&
                      (p.monthlyPricePaise === 0 || subData.subscription?.billingCycle === subBillingCycle);
                    const isSubscribeOnly =
                      isInactive || !curPlan || subData.subscription?.billingCycle === 'trial';
                    const isSamePlan = curPlan?._id === p._id;
                    const isSamePlanUpgrade =
                      isSamePlan &&
                      subData.subscription?.status === 'active' &&
                      subData.subscription?.billingCycle === 'monthly' &&
                      subBillingCycle === 'annual';
                    const isSamePlanSwitchMonthly =
                      isSamePlan &&
                      subData.subscription?.status === 'active' &&
                      subData.subscription?.billingCycle === 'annual' &&
                      subBillingCycle === 'monthly';
                    const isUpgrade =
                      isSubscribeOnly || isSamePlanUpgrade || p.monthlyPricePaise > (curPlan?.monthlyPricePaise || 0);
                    const isPreviouslyActive = isInactive && curPlan?._id === p._id;
                    const actionLabel = isPreviouslyActive
                      ? 'Renew'
                      : isSubscribeOnly
                      ? 'Subscribe'
                      : isSamePlanSwitchMonthly
                      ? 'Switch Monthly'
                      : isUpgrade
                      ? 'Upgrade'
                      : 'Downgrade';
                    return (
                      <View
                        key={p._id}
                        style={[
                          cardStyle,
                          isCurrent && { borderColor: themeColors.success, borderWidth: 2 },
                        ]}
                      >
                        <View style={styles.rowBetween}>
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={[styles.itemTitle, { color: themeColors.text }]}>
                              {p.name}
                            </Text>
                            <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.primary, marginTop: 2 }}>
                              {p.monthlyPricePaise === 0
                                ? `Free / ${p.trialDays || 14} days`
                                : subBillingCycle === 'annual'
                                ? `${formatINR(p.annualPricePaise)} / year`
                                : `${formatINR(p.monthlyPricePaise)} / month`}
                              {p.monthlyPricePaise > 0 && (
                                <Text style={{ fontSize: 11, fontWeight: '600', color: themeColors.textMuted }}>
                                  {subBillingCycle === 'annual'
                                    ? ` • Monthly: ${formatINR(p.monthlyPricePaise)}`
                                    : ` • Annual: ${formatINR(p.annualPricePaise)}`}
                                </Text>
                              )}
                            </Text>
                          </View>
                          {isCurrent ? (
                            <Text style={[styles.badge, { color: themeColors.success }]}>ACTIVE</Text>
                          ) : (
                            <TouchableOpacity
                              style={[
                                styles.smallBtn,
                                { backgroundColor: isUpgrade ? themeColors.primary : themeColors.secondary },
                              ]}
                              onPress={() => handleChangePlan(p, actionLabel)}
                            >
                              <Text style={styles.smallBtnText}>{actionLabel}</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          {[
                            ...(p.monthlyPricePaise === 0 ? [`${p.trialDays || 14}d trial`] : []),
                            `${p.limits?.maxEquipment ?? 25} equip`,
                            `${p.limits?.maxStaff ?? 3} staff`,
                            `${p.limits?.maxBranches ?? 1} branches`,
                          ].map((lbl) => (
                            <View key={lbl} style={{ backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}>
                              <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.text }}>{lbl}</Text>
                            </View>
                          ))}
                        </View>
                        {(p.features || []).length > 0 && (
                          <View style={{ marginTop: 8 }}>
                            {p.features.map((f) => (
                              <Text key={f} style={[styles.itemSub, { color: themeColors.text, marginTop: 2 }]}>
                                ✓ {f}
                              </Text>
                            ))}
                          </View>
                        )}
                      </View>
                    );
                  })}
                </>
              ) : (
                <>
                  {(subData.payments || []).length === 0 ? (
                    <View style={cardStyle}>
                      <Text style={[styles.itemSub, { color: themeColors.textMuted, textAlign: 'center' }]}>
                        No payments or refunds yet.
                      </Text>
                    </View>
                  ) : (
                    subData.payments.map((pay) => {
                      const isRefund = pay.transactionType === 'refund';
                      const st = (pay.status || (isRefund ? 'pending' : 'succeeded')).toLowerCase();
                      const stColor =
                        st === 'refunded' || st === 'succeeded'
                          ? themeColors.success
                          : st === 'rejected'
                          ? themeColors.danger
                          : st === 'processing'
                          ? themeColors.primary
                          : themeColors.warning;
                      const amtLabel = isRefund
                        ? `${st === 'refunded' ? 'Refunded' : st === 'rejected' ? 'Rejected' : 'Refund'}: ${formatINR(pay.amountPaise)}`
                        : `Paid: ${formatINR(pay.amountPaise)}`;
                      return (
                        <TouchableOpacity
                          key={pay._id}
                          activeOpacity={0.85}
                          onPress={() => setDetailPay(pay)}
                          style={cardStyle}
                        >
                          <View style={styles.rowBetween}>
                            <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1, paddingRight: 8 }]}>
                              {isRefund ? 'Refund' : 'Payment'} • {pay.planName || 'Plan'}
                            </Text>
                            <View style={{ backgroundColor: `${stColor}20`, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                              <Text style={{ fontSize: 10, fontWeight: '800', color: stColor }}>
                                {st.toUpperCase()}
                              </Text>
                            </View>
                          </View>
                          <View style={[styles.rowBetween, { marginTop: 6 }]}>
                            <Text style={{ fontSize: 13, fontWeight: '800', color: stColor }}>
                              {amtLabel}
                            </Text>
                            <Text style={{ fontSize: 11, color: themeColors.textMuted }}>
                              {formatDateTime(pay.createdAt)}
                            </Text>
                          </View>
                          {!!(pay.adminReason || pay.notes) && (
                            <Text style={[styles.itemSub, { color: themeColors.textMuted, marginTop: 6 }]} numberOfLines={2}>
                              {pay.adminReason ? `Reason: ${pay.adminReason}` : pay.notes}
                            </Text>
                          )}
                        </TouchableOpacity>
                      );
                    })
                  )}
                </>
              )}
            </>
          )}
          {section === 'settings' && (
            <>
              <View
                style={[
                  shadow,
                  {
                    backgroundColor: themeColors.card,
                    borderColor: themeColors.border,
                    borderWidth: 1,
                    borderRadius: 14,
                    padding: 14,
                    marginBottom: 12,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <Ionicons name="language" size={20} color={themeColors.primary} />
                  <Text style={[styles.menuText, { color: themeColors.text, marginLeft: 0, fontSize: fs(14) }]}>
                    {t.languageLabel}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[
                    { key: 'en', label: 'English' },
                    { key: 'ta', label: 'தமிழ்' },
                    { key: 'ml', label: 'മലയാളം' },
                  ].map((opt) => {
                    const active = lang === opt.key;
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        onPress={() => setLanguage(opt.key)}
                        style={{
                          flex: 1,
                          paddingVertical: 9,
                          borderRadius: 10,
                          alignItems: 'center',
                          borderWidth: 1,
                          backgroundColor: active ? themeColors.primary : themeColors.bg,
                          borderColor: active ? themeColors.primary : themeColors.border,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: '700',
                            color: active ? '#FFFFFF' : themeColors.text,
                          }}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.menuRow,
                  shadow,
                  { backgroundColor: themeColors.card, borderColor: themeColors.border, marginBottom: 12 },
                ]}
                onPress={toggleTheme}
              >
                <Ionicons name={themeMode === 'dark' ? 'sunny' : 'moon'} size={20} color={themeColors.primary} />
                <Text style={[styles.menuText, { color: themeColors.text, fontSize: fs(14) }]}>
                  {t.themeLabel}: {themeMode === 'dark' ? 'Dark Mode' : 'Light Mode'}
                </Text>
              </TouchableOpacity>

              <View
                style={[
                  shadow,
                  {
                    backgroundColor: themeColors.card,
                    borderColor: themeColors.border,
                    borderWidth: 1,
                    borderRadius: 14,
                    padding: 14,
                    marginBottom: 14,
                  },
                ]}
              >
                <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="text-outline" size={20} color={themeColors.primary} />
                    <Text style={[styles.menuText, { color: themeColors.text, marginLeft: 0, fontSize: fs(14) }]}>
                      {t.fontSizeLabel}
                    </Text>
                  </View>
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(12), fontWeight: '600' }}>
                    Aa
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[
                    { key: 'small', label: 'A- Small' },
                    { key: 'normal', label: 'A Normal' },
                    { key: 'large', label: 'A+ Large' },
                    { key: 'xl', label: 'A++ XL' },
                  ].map((opt) => {
                    const active = fontPreset === opt.key;
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        onPress={() => setFontPreset(opt.key)}
                        style={{
                          flex: 1,
                          paddingVertical: 8,
                          borderRadius: 10,
                          alignItems: 'center',
                          borderWidth: 1,
                          backgroundColor: active ? themeColors.primary : themeColors.bg,
                          borderColor: active ? themeColors.primary : themeColors.border,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '700',
                            color: active ? '#FFFFFF' : themeColors.text,
                          }}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </>
          )}
        </ScrollView>
        )}

        {/* Add Customer Modal */}
        <Modal visible={openAddCust} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenAddCust(false)}>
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
              <TouchableOpacity onPress={() => setOpenAddCust(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <View style={{ padding: 18 }}>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Customer Name"
                value={custForm.name}
                onChangeText={(v) => setCustForm({ ...custForm, name: v })}
              />
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Mobile Number"
                keyboardType="phone-pad"
                value={custForm.phone}
                onChangeText={(v) => setCustForm({ ...custForm, phone: v })}
              />
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Town / Area"
                value={custForm.town}
                onChangeText={(v) => setCustForm({ ...custForm, town: v })}
              />
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={createCustomer}
              >
                <Text style={styles.primaryBtnText}>{custForm._editId ? 'Update Customer' : 'Save Customer'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Razorpay Demo Checkout Modal */}
        <Modal visible={!!rzpOrder} transparent animationType="fade" onRequestClose={() => setRzpOrder(null)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20 }}>
            {rzpOrder && (
              <View style={{ backgroundColor: themeColors.card, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: themeColors.border }}>
                <View style={{ backgroundColor: '#1D4ED8', marginHorizontal: -18, marginTop: -18, padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16, marginBottom: 14 }}>
                  <View style={styles.rowBetween}>
                    <View>
                      <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800' }}>Razorpay Checkout</Text>
                      <Text style={{ color: '#DBEAFE', fontSize: 11, fontWeight: '600' }}>
                        {rzpOrder.mode === 'live' ? 'Live Mode' : 'Test / Demo Mode'} • {rzpOrder.orderId}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setRzpOrder(null)}>
                      <Ionicons name="close" size={22} color="#fff" />
                    </TouchableOpacity>
                  </View>
                  <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 10 }}>
                    {formatINR(rzpOrder.amountPaise)}
                  </Text>
                  <Text style={{ color: '#DBEAFE', fontSize: 12 }}>
                    {rzpOrder.planName} ({rzpOrder.billingCycle}) • {business?.name || 'Rental Business'}
                  </Text>
                </View>

                <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                  SELECT PAYMENT METHOD
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                  {[
                    { key: 'upi', label: 'UPI' },
                    { key: 'card', label: 'Card' },
                    { key: 'netbanking', label: 'NetBanking' },
                  ].map((m) => {
                    const active = rzpOrder.method === m.key;
                    return (
                      <TouchableOpacity
                        key={m.key}
                        onPress={() => setRzpOrder((p) => ({ ...p, method: m.key }))}
                        style={[
                          styles.pill,
                          { flex: 1, alignItems: 'center', marginRight: 0, backgroundColor: themeColors.bg, borderColor: themeColors.border },
                          active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                        ]}
                      >
                        <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                          {m.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#16A34A', marginBottom: 8 }]}
                  onPress={completeDemoRazorpay}
                >
                  <Text style={styles.primaryBtnText}>
                    Pay {formatINR(rzpOrder.amountPaise)} (Simulate Success)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: themeColors.dangerLight, marginBottom: 0 }]}
                  onPress={() => {
                    setRzpOrder(null);
                    showAlert({
                      title: 'Payment Failed',
                      message: 'Demo payment was declined. Plan was not changed.',
                      type: 'error',
                    });
                  }}
                >
                  <Text style={[styles.primaryBtnText, { color: themeColors.danger }]}>
                    Simulate Payment Failed
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </Modal>

        {/* Plan Change Preview Modal */}
        <Modal visible={!!planPreview} transparent animationType="fade" onRequestClose={() => setPlanPreview(null)}>
          <TouchableOpacity
            style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 }}
            activeOpacity={1}
            onPress={() => setPlanPreview(null)}
          >
            {planPreview?.plan && (() => {
              const p = planPreview.plan;
              const usage = subData?.usage || { equipmentCount: 0, branchCount: 0, staffCount: 0 };
              const isTrial = p.monthlyPricePaise === 0;
              const startDt = new Date();
              const endDt = new Date(startDt);
              endDt.setDate(endDt.getDate() + (isTrial ? (p.trialDays || 14) : subBillingCycle === 'annual' ? 365 : 30));
              const blockers = [];
              if (p.limits?.maxEquipment && usage.equipmentCount > p.limits.maxEquipment) {
                blockers.push(`Delete ${usage.equipmentCount - p.limits.maxEquipment} Equipment (${usage.equipmentCount}/${p.limits.maxEquipment})`);
              }
              if (p.limits?.maxBranches && usage.branchCount > p.limits.maxBranches) {
                blockers.push(`Delete ${usage.branchCount - p.limits.maxBranches} Branch(es) (${usage.branchCount}/${p.limits.maxBranches})`);
              }
              if (p.limits?.maxStaff && usage.staffCount > p.limits.maxStaff) {
                blockers.push(`Delete ${usage.staffCount - p.limits.maxStaff} Staff (${usage.staffCount}/${p.limits.maxStaff})`);
              }
              return (
                <View style={{ backgroundColor: themeColors.card, borderRadius: 16, padding: 18 }}>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: themeColors.text, marginBottom: 4 }}>
                    {planPreview.actionLabel} to {p.name}
                  </Text>
                  <Text style={{ fontSize: 12, color: themeColors.textMuted, marginBottom: 12 }}>
                    Takes effect immediately upon confirmation.
                  </Text>
                  {[
                    {
                      label: 'Price',
                      value: isTrial
                        ? `Free (${p.trialDays || 14} days)`
                        : subBillingCycle === 'annual'
                        ? `${formatINR(p.annualPricePaise)} / year`
                        : `${formatINR(p.monthlyPricePaise)} / month`,
                    },
                    { label: 'Start Date', value: formatDate(startDt) },
                    { label: 'Expiry Date', value: formatDate(endDt) },
                    { label: 'Equipment Limit', value: `${usage.equipmentCount} used / ${p.limits?.maxEquipment ?? 25} max` },
                    { label: 'Branch Limit', value: `${usage.branchCount} used / ${p.limits?.maxBranches ?? 1} max` },
                    { label: 'Staff Limit', value: `${usage.staffCount} used / ${p.limits?.maxStaff ?? 3} max` },
                  ].map((r, idx, arr) => (
                    <View
                      key={r.label}
                      style={[
                        styles.rowBetween,
                        { paddingVertical: 7, borderBottomWidth: idx < arr.length - 1 ? 1 : 0, borderBottomColor: themeColors.border },
                      ]}
                    >
                      <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                      <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>{r.value}</Text>
                    </View>
                  ))}

                  {blockers.length > 0 && (
                    <View style={{ backgroundColor: `${themeColors.danger}18`, borderRadius: 10, padding: 10, marginTop: 12 }}>
                      <Text style={{ color: themeColors.danger, fontWeight: '800', fontSize: 12, marginBottom: 4 }}>
                        Cannot {planPreview.actionLabel} Yet — Action Required:
                      </Text>
                      {blockers.map((b) => (
                        <Text key={b} style={{ color: themeColors.danger, fontSize: 12 }}>• {b}</Text>
                      ))}
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.border, marginBottom: 0 }]}
                      onPress={() => setPlanPreview(null)}
                    >
                      <Text style={[styles.primaryBtnText, { color: themeColors.text }]}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={blockers.length > 0}
                      style={[
                        styles.primaryBtn,
                        { flex: 1, backgroundColor: blockers.length > 0 ? themeColors.textMuted : themeColors.primary, marginBottom: 0 },
                      ]}
                      onPress={confirmChangePlan}
                    >
                      <Text style={styles.primaryBtnText}>Confirm</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })()}
          </TouchableOpacity>
        </Modal>

        {/* Customer Detail Modal */}
        <Modal visible={!!detailCust} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailCust(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Customer Details</Text>
              <TouchableOpacity onPress={() => setDetailCust(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailCust?.customer && (() => {
              const cust = detailCust.customer;
              const cBookings = detailCust.bookings || [];
              const phone = cust.phone || '';
              const digits = String(phone).replace(/\D/g, '');
              const waPhone = digits.length === 10 ? `91${digits}` : digits;
              return (
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                      onPress={() => {
                        setCustForm({
                          _editId: cust._id,
                          name: cust.name || '',
                          phone: cust.phone || '',
                          town: cust.town || '',
                        });
                        setDetailCust(null);
                        setOpenAddCust(true);
                      }}
                    >
                      <Text style={styles.primaryBtnText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.danger, marginBottom: 0 }]}
                      onPress={() => {
                        showConfirm({
                          title: 'Delete Customer?',
                          message: `Delete "${cust.name}"?`,
                          confirmText: 'Delete',
                          danger: true,
                          onConfirm: async () => {
                            try {
                              await api.delete(`/customers/${cust._id}`);
                              setDetailCust(null);
                              loadSection('customers');
                            } catch (err) {
                              showAlert({ title: 'Cannot Delete', message: err.response?.data?.error || 'Could not delete customer', type: 'error' });
                            }
                          },
                        });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>Delete</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={cardStyle}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: 18, marginBottom: 10 }]}>
                      {cust.name}
                    </Text>
                    {[
                      { label: 'Mobile Number', value: phone || '-' },
                      { label: 'Town / Area', value: cust.town || '-' },
                      { label: 'Outstanding Due', value: formatINR(cust.outstandingPaise) },
                      { label: 'Total Bookings', value: String(cBookings.length) },
                    ].map((r, idx, arr) => (
                      <View
                        key={r.label}
                        style={[
                          styles.rowBetween,
                          {
                            paddingVertical: 8,
                            borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                            borderBottomColor: themeColors.border,
                          },
                        ]}
                      >
                        <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                        <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>{r.value}</Text>
                      </View>
                    ))}
                  </View>

                  {!!phone && (
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                        onPress={() => Linking.openURL(`tel:${phone}`)}
                      >
                        <Text style={styles.primaryBtnText}>Call</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: '#16A34A', marginBottom: 0 }]}
                        onPress={() => Linking.openURL(`https://wa.me/${waPhone}`)}
                      >
                        <Text style={styles.primaryBtnText}>WhatsApp</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.secondary, marginBottom: 0 }]}
                        onPress={() => Share.share({ message: phone })}
                      >
                        <Text style={styles.primaryBtnText}>Copy / Share</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <View style={cardStyle}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                      RECENT BOOKINGS ({cBookings.length})
                    </Text>
                    {cBookings.length === 0 ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>No bookings yet.</Text>
                    ) : (
                      cBookings.map((bk) => {
                        const st = (bk.status || '').toLowerCase();
                        const stColor =
                          st === 'completed'
                            ? themeColors.success
                            : st === 'cancelled'
                            ? themeColors.danger
                            : st === 'quotation'
                            ? themeColors.warning
                            : st === 'confirmed'
                            ? themeColors.secondary
                            : themeColors.primary;
                        return (
                          <View
                            key={bk._id}
                            style={[
                              styles.rowBetween,
                              {
                                paddingVertical: 8,
                                paddingHorizontal: 10,
                                marginBottom: 6,
                                borderRadius: 10,
                                backgroundColor: `${stColor}12`,
                                borderLeftWidth: 4,
                                borderLeftColor: stColor,
                              },
                            ]}
                          >
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={{ color: themeColors.text, fontWeight: '800', fontSize: 13 }}>
                                  {bk.bookingNumber}
                                </Text>
                                <View style={{ backgroundColor: `${stColor}25`, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                                  <Text style={{ color: stColor, fontSize: 10, fontWeight: '800' }}>
                                    {st.toUpperCase()}
                                  </Text>
                                </View>
                              </View>
                              <Text style={{ color: themeColors.textMuted, fontSize: 11, marginTop: 2 }}>
                                {formatDate(bk.startDate)} → {formatDate(bk.endDate)}
                              </Text>
                            </View>
                            <Text style={{ color: stColor, fontWeight: '800', fontSize: 13 }}>
                              {formatINR(bk.pricing?.totalAmountPaise)}
                            </Text>
                          </View>
                        );
                      })
                    )}
                  </View>
                  </ScrollView>
              );
            })()}
          </View>
        </Modal>

        {/* Staff Detail Modal */}
        <Modal visible={!!detailStaff} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailStaff(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Staff Details</Text>
              <TouchableOpacity onPress={() => setDetailStaff(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailStaff && (() => {
              const phone = detailStaff.userId?.phone || '';
              const digits = String(phone).replace(/\D/g, '');
              const waPhone = digits.length === 10 ? `91${digits}` : digits;
              const roleNames = (detailStaff.roleIds || []).map((r) => r.name).filter(Boolean).join(', ');
              const permKeys = Array.from(
                new Set((detailStaff.roleIds || []).flatMap((r) => r.permissionKeys || []))
              );
              return (
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                    {[
                      { key: 'details', label: 'Details' },
                      { key: 'bookings', label: `Booking Payouts (${staffBookingPayouts.length})` },
                      { key: 'salaries', label: `Salaries (${staffSalaries.length})` },
                    ].map((tb) => {
                      const active = staffDetailTab === tb.key;
                      return (
                        <TouchableOpacity
                          key={tb.key}
                          onPress={() => setStaffDetailTab(tb.key)}
                          style={[
                            styles.pill,
                            { backgroundColor: themeColors.card, borderColor: themeColors.border },
                            active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                          ]}
                        >
                          <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                            {tb.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    </ScrollView>

                  {staffDetailTab === 'details' && (
                    <>
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                      onPress={() => {
                        const assignedIds = employees
                          .filter((m) => !m.isOwner && (m.branchIds || []).some((b) => String(b._id || b) === String(detailBranch._id)))
                          .map((m) => m._id);
                        setBranchForm({
                          _editId: detailBranch._id,
                          name: detailBranch.name || '',
                          town: detailBranch.town || '',
                          phone: detailBranch.phone || '',
                          staffIds: assignedIds,
                        });
                        setDetailBranch(null);
                        setOpenAddBranch(true);
                      }}
                    >
                      <Text style={styles.primaryBtnText}>Edit Branch</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.danger, marginBottom: 0 }]}
                      onPress={() => {
                        const brId = detailBranch._id;
                        const brName = detailBranch.name;
                        showConfirm({
                          title: 'Delete Branch?',
                          message: `Delete branch "${brName}"?`,
                          confirmText: 'Delete',
                          danger: true,
                          onConfirm: async () => {
                            await api.delete(`/branches/${brId}`);
                            setDetailBranch(null);
                            loadSection('branches');
                          },
                        });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>Delete</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={cardStyle}>
                    <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                      <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: 18, flex: 1 }]}>
                        {detailStaff.userId?.name || 'Staff'}
                      </Text>
                      <Text style={[styles.badge, { color: detailStaff.isOwner ? themeColors.success : themeColors.primary }]}>
                        {detailStaff.isOwner ? 'OWNER' : detailStaff.canLogin === false ? 'FIELD STAFF' : 'APP LOGIN'}
                      </Text>
                    </View>
                    {[
                      { label: 'Mobile Number', value: phone || '-' },
                      ...(detailStaff.userId?.email ? [{ label: 'Email', value: detailStaff.userId.email }] : []),
                      { label: 'Status', value: (detailStaff.status || 'active').toUpperCase() },
                      {
                        label: 'Login Access',
                        value: detailStaff.isOwner || detailStaff.canLogin !== false ? 'Enabled' : 'Disabled (Record Only)',
                      },
                      ...(!detailStaff.isOwner && detailStaff.canLogin !== false
                        ? [{ label: 'Assigned Role', value: roleNames || 'None' }]
                        : []),
                      ...(!detailStaff.isOwner
                        ? [{
                            label: 'Assigned Branch',
                            value: (detailStaff.branchIds || []).map((b) => b.name).filter(Boolean).join(', ') || 'All / Unassigned',
                          }]
                        : []),
                    ].map((r, idx, arr) => (
                      <View
                        key={r.label}
                        style={[
                          styles.rowBetween,
                          {
                            paddingVertical: 8,
                            borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                            borderBottomColor: themeColors.border,
                          },
                        ]}
                      >
                        <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                        <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>{r.value}</Text>
                      </View>
                    ))}
                  </View>

                  {!!phone && (
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                        onPress={() => Linking.openURL(`tel:${phone}`)}
                      >
                        <Text style={styles.primaryBtnText}>Call</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: '#16A34A', marginBottom: 0 }]}
                        onPress={() => Linking.openURL(`https://wa.me/${waPhone}`)}
                      >
                        <Text style={styles.primaryBtnText}>WhatsApp</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.secondary, marginBottom: 0 }]}
                        onPress={() => Share.share({ message: phone })}
                      >
                        <Text style={styles.primaryBtnText}>Copy / Share</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {!detailStaff.isOwner && detailStaff.canLogin !== false && permKeys.length > 0 && (
                    <View style={cardStyle}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                        PERMISSIONS ({permKeys.length})
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {permKeys.map((k) => (
                          <View
                            key={k}
                            style={{ backgroundColor: themeColors.primaryLight, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.primary }}>{k}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                    </>
                  )}

                  {staffDetailTab === 'bookings' && (
                  <View style={cardStyle}>
                    <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted }}>
                        BOOKING PAYOUTS ({staffBookingPayouts.length})
                      </Text>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.primary }}>
                        {formatINR(staffBookingPayouts.reduce((acc, b) => acc + (b.payoutPaise || 0), 0))}
                      </Text>
                    </View>
                    {staffBookingPayouts.length === 0 ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: 12 }}>No booking payouts assigned yet.</Text>
                    ) : (
                      staffBookingPayouts.map((bp, idx) => (
                        <View
                          key={`${bp.bookingId}_${bp._id || idx}`}
                          style={[
                            styles.rowBetween,
                            {
                              paddingVertical: 8,
                              borderBottomWidth: idx < staffBookingPayouts.length - 1 ? 1 : 0,
                              borderBottomColor: themeColors.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>
                              #{bp.bookingNumber} • {bp.customerName || 'Customer'}
                            </Text>
                            <Text style={{ color: themeColors.textMuted, fontSize: 12, marginTop: 2 }}>
                              {bp.label} • {formatDate(bp.date)}
                            </Text>
                            {bp.customerChargePaise !== bp.payoutPaise && (
                              <Text style={{ color: themeColors.success, fontSize: 11, fontWeight: '700', marginTop: 2 }}>
                                Billed: {formatINR(bp.customerChargePaise)} • Margin: {formatINR(bp.customerChargePaise - bp.payoutPaise)}
                              </Text>
                            )}
                          </View>
                          <Text style={{ color: themeColors.primary, fontSize: 13, fontWeight: '800' }}>
                            {formatINR(bp.payoutPaise)}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>
                  )}

                  {staffDetailTab === 'salaries' && (
                  <View style={cardStyle}>
                    <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                      <View>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted }}>
                          SALARIES & PAYOUTS ({staffSalaries.length})
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.primary, marginTop: 2 }}>
                          Total Paid: {formatINR(staffSalaries.reduce((acc, s) => acc + (s.amountPaise || 0), 0))}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={{ backgroundColor: themeColors.primary, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 }}
                        onPress={() => {
                          const d = new Date();
                          const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                          setSalaryForm({ amount: '', paidDate: todayStr, payoutType: 'salary', note: '' });
                          setOpenAddSalary((v) => !v);
                        }}
                      >
                        <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>
                          {openAddSalary ? 'Cancel' : '+ Add Salary'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {openAddSalary && (
                      <View style={{ padding: 12, borderRadius: 10, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border, marginBottom: 12 }}>
                        <Text style={[styles.fieldLabel, { color: themeColors.text }]}>Amount (₹) *</Text>
                        <TextInput
                          style={inputStyle}
                          keyboardType="numeric"
                          placeholder="e.g. 5000"
                          placeholderTextColor={themeColors.textMuted}
                          value={salaryForm.amount}
                          onChangeText={(v) => setSalaryForm((p) => ({ ...p, amount: v }))}
                        />
                        <Text style={[styles.fieldLabel, { color: themeColors.text }]}>Paid Date</Text>
                        <DatePickerField
                          value={salaryForm.paidDate}
                          onChange={(v) => setSalaryForm((p) => ({ ...p, paidDate: v }))}
                          themeColors={themeColors}
                        />
                        <Text style={[styles.fieldLabel, { color: themeColors.text, marginTop: 8 }]}>Type</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                          {[
                            { key: 'salary', label: 'Salary' },
                            { key: 'advance', label: 'Advance' },
                            { key: 'off_season', label: 'Off-season Work' },
                            { key: 'bonus', label: 'Bonus' },
                            { key: 'other', label: 'Other' },
                          ].map((t) => {
                            const active = salaryForm.payoutType === t.key;
                            return (
                              <TouchableOpacity
                                key={t.key}
                                onPress={() => setSalaryForm((p) => ({ ...p, payoutType: t.key }))}
                                style={[
                                  styles.pill,
                                  { backgroundColor: themeColors.card, borderColor: themeColors.border },
                                  active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                                ]}
                              >
                                <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                                  {t.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                          </ScrollView>
                        <Text style={[styles.fieldLabel, { color: themeColors.text }]}>Note (optional)</Text>
                        <TextInput
                          style={inputStyle}
                          placeholder="e.g. Dec salary or Godown cleaning"
                          placeholderTextColor={themeColors.textMuted}
                          value={salaryForm.note}
                          onChangeText={(v) => setSalaryForm((p) => ({ ...p, note: v }))}
                        />
                        <TouchableOpacity
                          style={[styles.primaryBtn, { backgroundColor: themeColors.primary, marginBottom: 0 }]}
                          onPress={async () => {
                            const rupees = Number(salaryForm.amount);
                            if (!rupees || rupees <= 0) {
                              showAlert('Invalid Amount', 'Please enter a valid salary/payout amount.');
                              return;
                            }
                            try {
                              await api.post(`/employees/${detailStaff._id}/salaries`, {
                                amountPaise: Math.round(rupees * 100),
                                paidDate: salaryForm.paidDate || undefined,
                                payoutType: salaryForm.payoutType,
                                note: salaryForm.note || '',
                              });
                              setOpenAddSalary(false);
                              const res = await api.get(`/employees/${detailStaff._id}/salaries`);
                              setStaffSalaries(res.data.salaries || []);
                            } catch (err) {
                              showAlert('Error', err?.response?.data?.message || 'Failed to save salary.');
                            }
                          }}
                        >
                          <Text style={styles.primaryBtnText}>Save Salary / Payout</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {staffSalaries.length === 0 ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: 12 }}>No salary or payout records yet.</Text>
                    ) : (
                      staffSalaries.map((sal, idx) => (
                        <View
                          key={sal._id}
                          style={[
                            styles.rowBetween,
                            {
                              paddingVertical: 8,
                              borderBottomWidth: idx < staffSalaries.length - 1 ? 1 : 0,
                              borderBottomColor: themeColors.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>
                              {(sal.payoutType || 'salary').replace('_', ' ').toUpperCase()} • {formatDate(sal.paidDate)}
                            </Text>
                            {!!sal.note && (
                              <Text style={{ color: themeColors.textMuted, fontSize: 12, marginTop: 2 }}>{sal.note}</Text>
                            )}
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <Text style={{ color: themeColors.primary, fontSize: 13, fontWeight: '800' }}>
                              {formatINR(sal.amountPaise)}
                            </Text>
                            <TouchableOpacity
                              onPress={() =>
                                showConfirm({
                                  title: 'Delete Salary Record?',
                                  message: `Delete ${formatINR(sal.amountPaise)} payout?`,
                                  confirmText: 'Delete',
                                  danger: true,
                                  onConfirm: async () => {
                                    await api.delete(`/employees/salaries/${sal._id}`);
                                    const res = await api.get(`/employees/${detailStaff._id}/salaries`);
                                    setStaffSalaries(res.data.salaries || []);
                                  },
                                })
                              }
                            >
                              <Ionicons name="trash-outline" size={18} color={themeColors.danger} />
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))
                    )}
                  </View>
                  )}
                  </ScrollView>
              );
            })()}
          </View>
        </Modal>

        {/* Payment / Refund Detail Modal */}
        <Modal visible={!!detailPay} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailPay(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>
                {detailPay?.transactionType === 'refund' ? 'Refund Details' : 'Payment Details'}
              </Text>
              <TouchableOpacity onPress={() => setDetailPay(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailPay && (
              <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                <View style={cardStyle}>
                  {[
                    { label: 'Plan', value: detailPay.planName || 'Plan' },
                    { label: 'Type', value: detailPay.transactionType === 'refund' ? 'Refund' : 'Payment' },
                    { label: 'Amount', value: formatINR(detailPay.amountPaise) },
                    { label: 'Status', value: (detailPay.status || 'pending').toUpperCase() },
                    { label: 'Date', value: formatDateTime(detailPay.createdAt) },
                    ...(detailPay.adminReason || detailPay.notes
                      ? [{ label: 'Reason / Note', value: detailPay.adminReason || detailPay.notes }]
                      : []),
                  ].map((r, idx, arr) => (
                    <View
                      key={r.label}
                      style={[
                        styles.rowBetween,
                        {
                          paddingVertical: 8,
                          borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                          borderBottomColor: themeColors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                      <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700', flex: 1, textAlign: 'right', paddingLeft: 12 }}>
                        {r.value}
                      </Text>
                    </View>
                  ))}
                </View>

                {Array.isArray(detailPay.refundHistory) && detailPay.refundHistory.length > 0 && (
                  <View style={cardStyle}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, marginBottom: 10 }]}>
                      Status & Reason Timeline
                    </Text>
                    {[...detailPay.refundHistory].reverse().map((h, i) => (
                      <View
                        key={i}
                        style={{
                          paddingVertical: 8,
                          borderTopWidth: i > 0 ? 1 : 0,
                          borderTopColor: themeColors.border,
                        }}
                      >
                        <View style={styles.rowBetween}>
                          <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.primary }}>
                            {(h.status || '').toUpperCase()}
                          </Text>
                          <Text style={{ fontSize: 11, color: themeColors.textMuted }}>
                            {formatDateTime(h.updatedAt)}
                          </Text>
                        </View>
                        {!!h.reason && (
                          <Text style={{ fontSize: 13, color: themeColors.text, marginTop: 3 }}>
                            {h.reason}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>
                )}
                </ScrollView>
            )}
          </View>
        </Modal>

        {/* Maintenance Detail Modal */}
        <Modal visible={!!detailMaint} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailMaint(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Maintenance Details</Text>
              <TouchableOpacity onPress={() => setDetailMaint(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailMaint && (
              <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                <View style={cardStyle}>
                  <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: 17, flex: 1 }]}>{detailMaint.title}</Text>
                    <Text style={[styles.badge, { color: themeColors.primary }]}>{detailMaint.status?.toUpperCase()}</Text>
                  </View>
                  {[
                    { label: 'Equipment', value: `${detailMaint.equipmentId?.name || '-'}${detailMaint.assetId?.assetCode ? ` (${detailMaint.assetId.assetCode})` : ''}` },
                    { label: 'Quantity', value: String(detailMaint.quantity || 1) },
                    { label: 'Cost', value: formatINR(detailMaint.costPaise) },
                    { label: 'Sent Date', value: formatDate(detailMaint.scheduledDate || detailMaint.createdAt) },
                    ...(detailMaint.expectedReturnDate
                      ? [{ label: 'Expected Return', value: formatDate(detailMaint.expectedReturnDate) }]
                      : []),
                  ].map((r) => (
                    <View key={r.label} style={[styles.rowBetween, { paddingVertical: 6, borderTopWidth: 1, borderTopColor: themeColors.border }]}>
                      <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                      <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>{r.value}</Text>
                    </View>
                  ))}
                  {detailMaint.customFields && Object.keys(detailMaint.customFields).length > 0 && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary, marginBottom: 4 }}>Custom Fields</Text>
                      {Object.entries(detailMaint.customFields).map(([k, v]) => (
                        <View key={k} style={[styles.rowBetween, { paddingVertical: 4 }]}>
                          <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{k}</Text>
                          <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '600' }}>{String(v)}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>

                {detailMaint.status !== 'completed' && (
                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: themeColors.success, marginTop: 10, marginBottom: 4 }]}
                    onPress={() => {
                      const id = detailMaint._id;
                      setDetailMaint(null);
                      completeMaintenance(id);
                    }}
                  >
                    <Text style={styles.primaryBtnText}>Mark Completed</Text>
                  </TouchableOpacity>
                )}

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary }]}
                    onPress={() => {
                      const cfArr = Object.entries(detailMaint.customFields || {}).map(([key, value]) => ({ key, value: String(value) }));
                      setMaintForm({
                        _editId: detailMaint._id,
                        equipmentId: detailMaint.equipmentId?._id || detailMaint.equipmentId || '',
                        title: detailMaint.title || '',
                        costRupees: detailMaint.costPaise ? String(Math.round(detailMaint.costPaise / 100)) : '',
                        quantity: String(detailMaint.quantity || 1),
                        scheduledDate: detailMaint.scheduledDate ? toYMD(new Date(detailMaint.scheduledDate)) : toYMD(new Date()),
                        expectedReturnDate: detailMaint.expectedReturnDate ? toYMD(new Date(detailMaint.expectedReturnDate)) : '',
                        customFields: cfArr,
                      });
                      setDetailMaint(null);
                      setOpenAddMaint(true);
                    }}
                  >
                    <Text style={styles.primaryBtnText}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.danger }]}
                    onPress={() => {
                      const id = detailMaint._id;
                      showConfirm({
                        title: 'Delete Maintenance?',
                        message: 'Delete this maintenance record and restore stock?',
                        confirmText: 'Delete',
                        danger: true,
                        onConfirm: async () => {
                          await api.delete(`/maintenance/${id}`);
                          setDetailMaint(null);
                          loadSection('maintenance');
                        },
                      });
                    }}
                  >
                    <Text style={styles.primaryBtnText}>Delete</Text>
                  </TouchableOpacity>
                </View>
                </ScrollView>
            )}
          </View>
        </Modal>

        {/* Add Maintenance Modal */}
        <Modal visible={openAddMaint} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenAddMaint(false)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View
              style={[
                styles.modalHeader,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Log Maintenance</Text>
              <TouchableOpacity onPress={() => setOpenAddMaint(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
              {(() => {
                const selectedEq = equipmentList.find((e) => e._id === maintForm.equipmentId);
                const availCount = selectedEq?.assetSummary?.available ?? selectedEq?.totalQuantity ?? 0;
                return (
                  <>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
                      Select Equipment *
                    </Text>
                    <TouchableOpacity
                      onPress={() => setMaintForm({ ...maintForm, _pickerOpen: true })}
                      style={[
                        inputStyle,
                        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
                      ]}
                    >
                      <Text style={{ color: selectedEq ? themeColors.text : themeColors.textMuted, fontWeight: '600' }}>
                        {selectedEq ? selectedEq.name : 'Choose equipment...'}
                      </Text>
                      <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
                    </TouchableOpacity>
                    {selectedEq && (
                      <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary, marginBottom: 10 }}>
                        Existing Available Count: {availCount}
                      </Text>
                    )}
                    <TextInput
                      style={inputStyle}
                      placeholderTextColor={themeColors.textMuted}
                      placeholder="Quantity in Maintenance (e.g. 1)"
                      keyboardType="numeric"
                      value={String(maintForm.quantity ?? '1')}
                      onChangeText={(v) => setMaintForm({ ...maintForm, quantity: v })}
                    />
                  </>
                );
              })()}
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Issue / Service Title"
                value={maintForm.title}
                onChangeText={(v) => setMaintForm({ ...maintForm, title: v })}
              />
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Cost (₹)"
                keyboardType="numeric"
                value={maintForm.costRupees}
                onChangeText={(v) => setMaintForm({ ...maintForm, costRupees: v })}
              />

              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                <DatePickerField
                  label="Sent / Start Date"
                  value={maintForm.scheduledDate}
                  onChange={(v) => setMaintForm({ ...maintForm, scheduledDate: v })}
                  themeColors={themeColors}
                  style={{ flex: 1 }}
                />
                <DatePickerField
                  label="Expected Return Date"
                  value={maintForm.expectedReturnDate}
                  onChange={(v) => setMaintForm({ ...maintForm, expectedReturnDate: v })}
                  themeColors={themeColors}
                  style={{ flex: 1 }}
                />
              </View>

              <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6, marginTop: 4 }}>
                Custom Fields (Optional)
              </Text>
              {(maintForm.customFields || []).map((cf, idx) => (
                <View key={idx} style={[styles.rowBetween, { marginBottom: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: themeColors.card, borderWidth: 1, borderColor: themeColors.border }]}>
                  <Text style={{ color: themeColors.text, fontSize: 13, flex: 1, paddingRight: 8 }}>
                    <Text style={{ fontWeight: '700' }}>{cf.key}:</Text> {cf.value}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <TouchableOpacity
                      onPress={() =>
                        setMaintForm({
                          ...maintForm,
                          _cfKey: cf.key || '',
                          _cfVal: String(cf.value ?? ''),
                          customFields: (maintForm.customFields || []).filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Ionicons name="create-outline" size={16} color={themeColors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        setMaintForm({
                          ...maintForm,
                          customFields: (maintForm.customFields || []).filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Ionicons name="trash-outline" size={16} color={themeColors.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                <TextInput
                  style={[inputStyle, { flex: 1, marginBottom: 0 }]}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="Field (e.g. Mechanic)"
                  value={maintForm._cfKey || ''}
                  onChangeText={(v) => setMaintForm({ ...maintForm, _cfKey: v })}
                />
                <TextInput
                  style={[inputStyle, { flex: 1, marginBottom: 0 }]}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="Value"
                  value={maintForm._cfVal || ''}
                  onChangeText={(v) => setMaintForm({ ...maintForm, _cfVal: v })}
                />
                <TouchableOpacity
                  style={{ backgroundColor: themeColors.primary, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 10 }}
                  onPress={() => {
                    if (!maintForm._cfKey?.trim()) return;
                    setMaintForm({
                      ...maintForm,
                      customFields: [...(maintForm.customFields || []), { key: maintForm._cfKey.trim(), value: maintForm._cfVal || '' }],
                      _cfKey: '',
                      _cfVal: '',
                    });
                  }}
                >
                  <Text style={{ color: '#fff', fontWeight: '700' }}>+ Add</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={createMaintenance}
              >
                <Text style={styles.primaryBtnText}>Save Record</Text>
              </TouchableOpacity>
              </ScrollView>

            <Modal visible={!!maintForm._pickerOpen} transparent animationType="fade" onRequestClose={() => setMaintForm({ ...maintForm, _pickerOpen: false })}>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
                activeOpacity={1}
                onPress={() => setMaintForm({ ...maintForm, _pickerOpen: false })}
              >
                <View style={{ backgroundColor: themeColors.card, borderRadius: 14, maxHeight: 360, padding: 14 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: themeColors.text, marginBottom: 10 }}>
                    Select Equipment
                  </Text>
                  <ScrollView>
                    {equipmentList.map((eq) => (
                      <TouchableOpacity
                        key={eq._id}
                        onPress={() => setMaintForm({ ...maintForm, equipmentId: eq._id, _pickerOpen: false })}
                        style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: themeColors.border, flexDirection: 'row', justifyContent: 'space-between' }}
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
            </Modal>
          </View>
        </Modal>

        {/* Support Ticket Detail Modal */}
        <Modal visible={!!detailTicket} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailTicket(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View
              style={[
                styles.modalHeader,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: themeColors.text, fontSize: fs(17) }]}>
                {detailTicket?.ticketNumber || 'Support Ticket'}
              </Text>
              <TouchableOpacity onPress={() => setDetailTicket(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailTicket && (
              <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
                <View style={cardStyle}>
                  <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                    <Text style={[styles.badge, { color: themeColors.primary }]}>
                      {String(detailTicket.status || 'open').replace('_', ' ').toUpperCase()}
                    </Text>
                    <Text style={{ fontSize: fs(12), color: themeColors.textMuted, fontWeight: '600' }}>
                      {String(detailTicket.category || 'technical').toUpperCase()} • {String(detailTicket.priority || 'medium').toUpperCase()}
                    </Text>
                  </View>
                  <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: fs(16), marginBottom: 6 }]}>
                    {detailTicket.subject}
                  </Text>
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(13), lineHeight: 20 }}>
                    {detailTicket.description || 'No description provided.'}
                  </Text>
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(11), marginTop: 10 }}>
                    Raised: {formatDateTime(detailTicket.createdAt)}
                  </Text>
                </View>

                <View
                  style={[
                    cardStyle,
                    {
                      borderLeftWidth: 4,
                      borderLeftColor: detailTicket.adminNotes ? themeColors.success : themeColors.border,
                    },
                  ]}
                >
                  <View style={[styles.rowBetween, { marginBottom: 6 }]}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: fs(14), marginBottom: 0 }]}>
                      Super Admin Response
                    </Text>
                    {!!detailTicket.adminNotes && (
                      <Text style={{ fontSize: fs(11), color: themeColors.textMuted }}>
                        {formatDateTime(detailTicket.updatedAt)}
                      </Text>
                    )}
                  </View>
                  {detailTicket.adminNotes ? (
                    <Text style={{ color: themeColors.text, fontSize: fs(14), lineHeight: 21 }}>
                      {detailTicket.adminNotes}
                    </Text>
                  ) : (
                    <Text style={{ color: themeColors.textMuted, fontSize: fs(13), fontStyle: 'italic' }}>
                      Waiting for Super Admin response...
                    </Text>
                  )}
                </View>
              </ScrollView>
            )}
          </View>
        </Modal>

        {/* Raise Ticket Modal */}
        <Modal visible={openTicket} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenTicket(false)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View
              style={[
                styles.modalHeader,
                { backgroundColor: themeColors.card, borderColor: themeColors.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Raise Support Ticket</Text>
              <TouchableOpacity onPress={() => setOpenTicket(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <View style={{ padding: 18 }}>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Subject"
                value={ticketForm.subject}
                onChangeText={(v) => setTicketForm({ ...ticketForm, subject: v })}
              />
              <TextInput
                style={[inputStyle, { height: 90, textAlignVertical: 'top' }]}
                multiline
                placeholderTextColor={themeColors.textMuted}
                placeholder="Describe your issue or request..."
                value={ticketForm.description}
                onChangeText={(v) => setTicketForm({ ...ticketForm, description: v })}
              />
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={createTicket}
              >
                <Text style={styles.primaryBtnText}>Submit Ticket</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <Modal visible={openAddStaff} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenAddStaff(false)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>
                {staffForm._editId ? 'Edit Staff Member' : 'Add Staff Member'}
              </Text>
              <TouchableOpacity onPress={() => setOpenAddStaff(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <View style={{ padding: 18 }}>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                {[
                  { val: true, label: 'App Login Staff' },
                  { val: false, label: 'Field Staff (No Login)' },
                ].map((opt) => {
                  const active = (staffForm.canLogin !== false) === opt.val;
                  return (
                    <TouchableOpacity
                      key={String(opt.val)}
                      onPress={() => setStaffForm({ ...staffForm, canLogin: opt.val })}
                      style={[
                        styles.pill,
                        { flex: 1, alignItems: 'center', marginRight: 0, backgroundColor: themeColors.card, borderColor: themeColors.border },
                        active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                      ]}
                    >
                      <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Staff Name *"
                value={staffForm.name}
                onChangeText={(v) => setStaffForm({ ...staffForm, name: v })}
              />
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Mobile Number *"
                keyboardType="phone-pad"
                value={staffForm.phone}
                onChangeText={(v) => setStaffForm({ ...staffForm, phone: v })}
              />
              {staffForm.canLogin !== false && (
                <>
                  <TextInput
                    style={inputStyle}
                    placeholderTextColor={themeColors.textMuted}
                    placeholder="Email (optional)"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={staffForm.email}
                    onChangeText={(v) => setStaffForm({ ...staffForm, email: v })}
                  />
                  <TextInput
                    style={inputStyle}
                    placeholderTextColor={themeColors.textMuted}
                    placeholder="App Password (min 6 chars)"
                    secureTextEntry
                    value={staffForm.password}
                    onChangeText={(v) => setStaffForm({ ...staffForm, password: v })}
                  />
                  <View style={{ marginBottom: 14 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
                      Assign Role & Permissions *
                    </Text>
                    <TouchableOpacity
                      onPress={() => setStaffRolePickerOpen(true)}
                      style={[
                        inputStyle,
                        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
                      ]}
                    >
                      <Text style={{ color: (staffForm.roleIds || []).length > 0 ? themeColors.text : themeColors.textMuted, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                        {(staffForm.roleIds || []).length > 0
                          ? roles
                              .filter((r) => (staffForm.roleIds || []).includes(r._id))
                              .map((r) => r.name)
                              .join(', ')
                          : 'Select Role (e.g. Yard Supervisor)'}
                      </Text>
                      <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
                    </TouchableOpacity>
                {(staffForm.roleIds || []).length > 0 && (() => {
                  const PERM_LABELS = {
                    'dashboard.view': 'Dashboard', 'reports.view': 'Reports',
                    'equipment.view': 'View Equipment', 'equipment.create': 'Add Equipment',
                    'equipment.edit': 'Edit Equipment', 'equipment.archive': 'Delete Equipment',
                    'assets.view': 'View Assets', 'assets.manage': 'Manage Assets',
                    'customers.view': 'View Customers', 'customers.create': 'Add Customers', 'customers.edit': 'Edit Customers',
                    'bookings.view': 'View Bookings', 'bookings.create': 'Create Bookings',
                    'bookings.edit': 'Edit Bookings', 'bookings.confirm': 'Confirm Quotes',
                    'bookings.cancel': 'Cancel Bookings', 'dispatch.manage': 'Dispatch', 'returns.manage': 'Returns',
                    'maintenance.view': 'View Maintenance', 'maintenance.manage': 'Manage Maintenance',
                    'invoices.view': 'View Invoices', 'invoices.create': 'Create Invoices',
                    'payments.view': 'View Payments', 'payments.record': 'Record Payments',
                    'employees.view': 'View Staff', 'employees.manage': 'Manage Staff',
                    'roles.view': 'View Roles', 'roles.manage': 'Manage Roles',
                    'settings.view': 'View Settings', 'settings.manage': 'Manage Settings',
                  };
                  const permList = Array.from(
                    new Set(
                      roles
                        .filter((r) => (staffForm.roleIds || []).includes(r._id))
                        .flatMap((r) => r.permissionKeys || [])
                    )
                  );
                  return (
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
                      <Text style={{ fontSize: 11, fontWeight: '800', color: themeColors.textMuted, marginBottom: 6 }}>
                        INCLUDED PERMISSIONS ({permList.length})
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {permList.length === 0 ? (
                          <Text style={{ fontSize: 12, color: themeColors.textMuted }}>No permissions assigned to this role.</Text>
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
                  );
                })()}
              </View>
                </>
              )}

              <Modal visible={staffRolePickerOpen} transparent animationType="fade" onRequestClose={() => setStaffRolePickerOpen(false)}>
                <TouchableOpacity
                  style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
                  activeOpacity={1}
                  onPress={() => setStaffRolePickerOpen(false)}
                >
                  <View style={{ backgroundColor: themeColors.card, borderRadius: 14, maxHeight: 380, padding: 16 }}>
                    <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: themeColors.text }}>Select Staff Role</Text>
                      <TouchableOpacity
                        onPress={() => {
                          setStaffRolePickerOpen(false);
                          setOpenAddRole(true);
                        }}
                      >
                        <Text style={{ color: themeColors.primary, fontWeight: '700', fontSize: 13 }}>+ New Role</Text>
                      </TouchableOpacity>
                    </View>
                    <ScrollView>
                      {roles.length === 0 ? (
                        <Text style={{ color: themeColors.textMuted, paddingVertical: 14 }}>
                          No roles created yet. Tap "+ New Role" above to create one.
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
                                <Text style={{ color: themeColors.text, fontWeight: '700', fontSize: 14 }}>{r.name}</Text>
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
                      style={[styles.primaryBtn, { backgroundColor: themeColors.primary, marginTop: 12, marginBottom: 0 }]}
                      onPress={() => setStaffRolePickerOpen(false)}
                    >
                      <Text style={styles.primaryBtnText}>Done</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              </Modal>
              {branches.length > 0 && (
                <View style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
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
                            { backgroundColor: themeColors.card, borderColor: themeColors.border, marginRight: 0 },
                            active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                          ]}
                        >
                          <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                            {br.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={async () => {
                  try {
                    const allowLogin = staffForm.canLogin !== false;
                    if (staffForm._editId) {
                      await api.patch(`/employees/${staffForm._editId}`, {
                        name: staffForm.name.trim(),
                        phone: staffForm.phone.trim(),
                        canLogin: allowLogin,
                        branchIds: staffForm.branchIds || [],
                        ...(allowLogin ? { email: staffForm.email.trim(), roleIds: staffForm.roleIds || [] } : { roleIds: [] }),
                        ...(allowLogin && staffForm.password ? { password: staffForm.password } : {}),
                      });
                    } else {
                      await api.post('/employees', {
                        name: staffForm.name.trim(),
                        phone: staffForm.phone.trim(),
                        canLogin: allowLogin,
                        branchIds: staffForm.branchIds || [],
                        ...(allowLogin ? { email: staffForm.email.trim(), password: staffForm.password || 'Staff@123', roleIds: staffForm.roleIds || [] } : {}),
                      });
                    }
                    setOpenAddStaff(false);
                    setStaffForm({ _editId: null, name: '', phone: '', email: '', password: '', canLogin: true, roleIds: [], branchIds: [] });
                    loadSection('team');
                  } catch (err) {
                    showAlert({ title: 'Could Not Save Staff', message: err.response?.data?.error || 'Failed to save staff', type: 'error' });
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>{staffForm._editId ? 'Update Staff' : 'Save Staff'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Create Role Modal */}
        <Modal visible={openAddRole} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenAddRole(false)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>
                {roleForm._editId ? 'Edit Staff Role' : 'Create Staff Role'}
              </Text>
              <TouchableOpacity onPress={() => setOpenAddRole(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Role Name (e.g. Yard Supervisor, Driver)"
                value={roleForm.name}
                onChangeText={(v) => setRoleForm({ ...roleForm, name: v })}
              />
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted }}>
                  Select Permissions ({(roleForm.permissionKeys || []).length}/30)
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    const allKeys = [
                      'dashboard.view', 'reports.view',
                      'equipment.view', 'equipment.create', 'equipment.edit', 'equipment.archive', 'assets.view', 'assets.manage',
                      'customers.view', 'customers.create', 'customers.edit',
                      'bookings.view', 'bookings.create', 'bookings.edit', 'bookings.confirm', 'bookings.cancel', 'dispatch.manage', 'returns.manage',
                      'maintenance.view', 'maintenance.manage',
                      'invoices.view', 'invoices.create', 'payments.view', 'payments.record',
                      'employees.view', 'employees.manage', 'roles.view', 'roles.manage', 'settings.view', 'settings.manage',
                    ];
                    setRoleForm((prev) => ({
                      ...prev,
                      permissionKeys: (prev.permissionKeys || []).length === allKeys.length ? [] : allKeys,
                    }));
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary }}>
                    {(roleForm.permissionKeys || []).length === 30 ? 'Clear All' : 'Select All'}
                  </Text>
                </TouchableOpacity>
              </View>
              {[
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
                  group: 'Maintenance',
                  items: [
                    { key: 'maintenance.view', label: 'View Maintenance' },
                    { key: 'maintenance.manage', label: 'Manage Maintenance' },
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
                  group: 'Team & Settings',
                  items: [
                    { key: 'employees.view', label: 'View Staff' },
                    { key: 'employees.manage', label: 'Manage Staff' },
                    { key: 'roles.view', label: 'View Roles' },
                    { key: 'roles.manage', label: 'Manage Roles' },
                    { key: 'settings.view', label: 'View Settings' },
                    { key: 'settings.manage', label: 'Manage Settings' },
                  ],
                },
              ].map((sec) => (
                <View key={sec.group} style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.text, marginBottom: 6 }}>
                    {sec.group}
                  </Text>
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
                            { backgroundColor: themeColors.card, borderColor: themeColors.border, marginRight: 0 },
                            active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                          ]}
                        >
                          <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                            {p.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={async () => {
                  if (!roleForm.name.trim()) return;
                  try {
                    if (roleForm._editId) {
                      await api.patch(`/roles/${roleForm._editId}`, {
                        name: roleForm.name.trim(),
                        permissionKeys: roleForm.permissionKeys,
                      });
                    } else {
                      await api.post('/roles', {
                        name: roleForm.name.trim(),
                        permissionKeys: roleForm.permissionKeys,
                      });
                    }
                    setOpenAddRole(false);
                    setRoleForm({ ...roleForm, _editId: null, name: '' });
                    loadSection('team');
                  } catch (err) {
                    showAlert({ title: 'Error', message: err.response?.data?.error || 'Could not save role', type: 'error' });
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>{roleForm._editId ? 'Update Role' : 'Save Role'}</Text>
              </TouchableOpacity>
              </ScrollView>
          </View>
        </Modal>

        {/* Assign Role Modal */}
        <Modal visible={!!editStaffTarget} transparent animationType="fade" onRequestClose={() => setEditStaffTarget(null)}>
          <TouchableOpacity
            style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
            activeOpacity={1}
            onPress={() => setEditStaffTarget(null)}
          >
            <View style={{ backgroundColor: themeColors.card, borderRadius: 16, padding: 18 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: themeColors.text, marginBottom: 10 }}>
                Assign Role — {editStaffTarget?.userId?.name}
              </Text>
              {roles.length === 0 ? (
                <Text style={{ color: themeColors.textMuted, marginBottom: 12 }}>
                  No roles yet. Tap "+ Create Role" first.
                </Text>
              ) : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                  {roles.map((r) => {
                    const active = editStaffRoleIds.includes(r._id);
                    return (
                      <TouchableOpacity
                        key={r._id}
                        onPress={() =>
                          setEditStaffRoleIds((prev) =>
                            active ? prev.filter((id) => id !== r._id) : [...prev, r._id]
                          )
                        }
                        style={[
                          styles.pill,
                          { backgroundColor: themeColors.bg, borderColor: themeColors.border, marginRight: 0 },
                          active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                        ]}
                      >
                        <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                          {r.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={async () => {
                  try {
                    await api.patch(`/employees/${editStaffTarget._id}`, { roleIds: editStaffRoleIds });
                    setEditStaffTarget(null);
                    loadSection('team');
                  } catch (err) {
                    showAlert({ title: 'Error', message: err.response?.data?.error || 'Could not update role', type: 'error' });
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>Save Role</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>

        {/* Branch Detail Modal */}
        <Modal visible={!!detailBranch} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailBranch(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Branch Details</Text>
              <TouchableOpacity onPress={() => setDetailBranch(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailBranch && (() => {
              const phone = detailBranch.phone || '';
              const assignedStaff = employees.filter((m) =>
                (m.branchIds || []).some((b) => String(b._id || b) === String(detailBranch._id))
              );
              const branchProducts = equipmentList.filter(
                (eq) => String(eq.branchId?._id || eq.branchId || '') === String(detailBranch._id)
              );
              return (
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                      onPress={() => {
                        const assignedIds = employees
                          .filter((m) => !m.isOwner && (m.branchIds || []).some((b) => String(b._id || b) === String(detailBranch._id)))
                          .map((m) => m._id);
                        setBranchForm({
                          _editId: detailBranch._id,
                          name: detailBranch.name || '',
                          town: detailBranch.town || '',
                          phone: detailBranch.phone || '',
                          staffIds: assignedIds,
                        });
                        setDetailBranch(null);
                        setOpenAddBranch(true);
                      }}
                    >
                      <Text style={styles.primaryBtnText}>Edit Branch</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.danger, marginBottom: 0 }]}
                      onPress={() => {
                        const brId = detailBranch._id;
                        const brName = detailBranch.name;
                        showConfirm({
                          title: 'Delete Branch?',
                          message: `Delete branch "${brName}"?`,
                          confirmText: 'Delete',
                          danger: true,
                          onConfirm: async () => {
                            await api.delete(`/branches/${brId}`);
                            setDetailBranch(null);
                            loadSection('branches');
                          },
                        });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>Delete</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={cardStyle}>
                    <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                      <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: 18, flex: 1 }]}>
                        {detailBranch.name}
                      </Text>
                      {detailBranch.isMain && (
                        <Text style={[styles.badge, { color: themeColors.success }]}>MAIN</Text>
                      )}
                    </View>
                    {[
                      { label: 'Town / City', value: detailBranch.town || '-' },
                      { label: 'Contact Phone', value: phone || '-' },
                      { label: 'Created', value: formatDate(detailBranch.createdAt) },
                    ].map((r, idx, arr) => (
                      <View
                        key={r.label}
                        style={[
                          styles.rowBetween,
                          {
                            paddingVertical: 8,
                            borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                            borderBottomColor: themeColors.border,
                          },
                        ]}
                      >
                        <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                        <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>{r.value}</Text>
                      </View>
                    ))}
                  </View>

                  <View style={cardStyle}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                      ASSIGNED STAFF ({assignedStaff.length})
                    </Text>
                    {assignedStaff.length === 0 ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>No staff assigned to this branch.</Text>
                    ) : (
                      assignedStaff.map((m) => (
                        <View key={m._id} style={[styles.rowBetween, { paddingVertical: 6, borderTopWidth: 1, borderTopColor: themeColors.border }]}>
                          <Text style={{ color: themeColors.text, fontWeight: '700', fontSize: 13 }}>
                            {m.userId?.name || 'Staff'}
                          </Text>
                          <Text style={{ color: themeColors.textMuted, fontSize: 12 }}>
                            {m.userId?.phone || ''}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>

                  <View style={cardStyle}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                      PRODUCTS IN THIS BRANCH ({branchProducts.length})
                    </Text>
                    {branchProducts.length === 0 ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>No equipment assigned to this branch.</Text>
                    ) : (
                      branchProducts.map((eq) => (
                        <View key={eq._id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: themeColors.border }}>
                          <View style={styles.rowBetween}>
                            <Text style={{ color: themeColors.text, fontWeight: '700', fontSize: 13, flex: 1, paddingRight: 8 }} numberOfLines={1}>
                              {eq.name}
                            </Text>
                            <Text style={{ color: themeColors.primary, fontWeight: '700', fontSize: 12 }}>
                              {eq.assetSummary?.available ?? eq.totalQuantity ?? 0} / {eq.assetSummary?.total ?? eq.totalQuantity ?? 0} Avail
                            </Text>
                          </View>
                          {branches.length > 1 && (
                            <TouchableOpacity
                              onPress={() => setMoveEqTarget(eq)}
                              style={{ alignSelf: 'flex-start', marginTop: 6, backgroundColor: themeColors.primaryLight, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}
                            >
                              <Text style={{ color: themeColors.primary, fontSize: 11, fontWeight: '700' }}>
                                Switch Branch
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      ))
                    )}
                  </View>
                  )}
                  </ScrollView>
              );
            })()}
          </View>
        </Modal>

        <Modal visible={!!moveEqTarget} transparent animationType="fade" onRequestClose={() => setMoveEqTarget(null)}>
          <TouchableOpacity
            style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
            activeOpacity={1}
            onPress={() => setMoveEqTarget(null)}
          >
            <View style={{ backgroundColor: themeColors.card, borderRadius: 14, maxHeight: 360, padding: 16 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: themeColors.text, marginBottom: 4 }}>
                Move "{moveEqTarget?.name}"
              </Text>
              <Text style={{ fontSize: 12, color: themeColors.textMuted, marginBottom: 10 }}>
                Select destination branch:
              </Text>
              <ScrollView>
                {branches
                  .filter((br) => String(br._id) !== String(detailBranch?._id))
                  .map((br) => (
                    <TouchableOpacity
                      key={br._id}
                      onPress={async () => {
                        try {
                          await api.patch(`/equipment/${moveEqTarget._id}`, { branchId: br._id });
                          setMoveEqTarget(null);
                          loadSection('branches');
                          showAlert({ title: 'Moved', message: `Moved to ${br.name}`, type: 'success' });
                        } catch (err) {
                          showAlert({ title: 'Error', message: err.response?.data?.error || 'Could not switch branch', type: 'error' });
                        }
                      }}
                      style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: themeColors.border, flexDirection: 'row', justifyContent: 'space-between' }}
                    >
                      <Text style={{ color: themeColors.text, fontWeight: '700' }}>{br.name}</Text>
                      <Text style={{ color: themeColors.textMuted, fontSize: 12 }}>{br.town || ''}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
            </View>
          </TouchableOpacity>
        </Modal>

        <Modal visible={openAddBranch} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenAddBranch(false)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>
                {branchForm._editId ? 'Edit Branch / Yard' : 'Add Branch / Yard'}
              </Text>
              <TouchableOpacity onPress={() => setOpenAddBranch(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <View style={{ padding: 18 }}>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Branch Name *"
                value={branchForm.name}
                onChangeText={(v) => setBranchForm({ ...branchForm, name: v })}
              />
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Town / City"
                value={branchForm.town}
                onChangeText={(v) => setBranchForm({ ...branchForm, town: v })}
              />
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Contact Phone"
                keyboardType="phone-pad"
                value={branchForm.phone}
                onChangeText={(v) => setBranchForm({ ...branchForm, phone: v })}
              />
              {employees.some((m) => !m.isOwner) && (
                <View style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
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
                              { backgroundColor: themeColors.card, borderColor: themeColors.border, marginRight: 0 },
                              active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                            ]}
                          >
                            <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                              {m.userId?.name || 'Staff'}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                  </View>
                </View>
              )}
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={async () => {
                  try {
                    if (branchForm._editId) {
                      await api.patch(`/branches/${branchForm._editId}`, {
                        name: branchForm.name.trim(),
                        town: branchForm.town.trim(),
                        phone: branchForm.phone.trim(),
                        staffIds: branchForm.staffIds || [],
                      });
                    } else {
                      await api.post('/branches', {
                        name: branchForm.name.trim(),
                        town: branchForm.town.trim(),
                        phone: branchForm.phone.trim(),
                        staffIds: branchForm.staffIds || [],
                      });
                    }
                    setOpenAddBranch(false);
                    setBranchForm({ _editId: null, name: '', town: '', phone: '', staffIds: [] });
                    loadSection('branches');
                  } catch (err) {
                    showAlert({ title: 'Could Not Save Branch', message: err.response?.data?.error || 'Failed to save branch', type: 'error' });
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>{branchForm._editId ? 'Update Branch' : 'Save Branch'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  const menuCards = [
    { key: 'customers', title: t.customers, sub: t.customersSub, icon: 'people', color: '#4F46E5' },
    { key: 'calendar', title: t.calendar, sub: t.calendarSub, icon: 'calendar', color: '#0D9488' },
    { key: 'maintenance', title: t.maintenance, sub: t.maintenanceSub, icon: 'build', color: '#D97706' },
    { key: 'reports', title: t.reports, sub: t.reportsSub, icon: 'bar-chart', color: '#2563EB' },
    { key: 'subscription', title: t.subscription, sub: t.subscriptionSub, icon: 'card', color: '#16A34A' },
    { key: 'team', title: t.teamStaff, sub: t.teamStaffSub, icon: 'person-add', color: '#0EA5E9' },
    { key: 'branches', title: t.branches, sub: t.branchesSub, icon: 'business', color: '#F59E0B' },
    { key: 'support', title: t.support, sub: t.supportSub, icon: 'help-buoy', color: '#7C3AED' },
    { key: 'settings', title: t.mySettings, sub: t.mySettingsSub, icon: 'settings', color: '#475569' },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: themeColors.bg }]}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
    >
      <View
        style={[
          styles.profileCard,
          shadow,
          { backgroundColor: themeColors.card, borderColor: themeColors.border },
        ]}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{user?.name?.[0] || 'O'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.userName, { color: themeColors.text, fontSize: fs(17) }]}>{user?.name}</Text>
          <Text style={[styles.bizText, { color: themeColors.textMuted, fontSize: fs(13) }]}>
            {business?.name} • {business?.town}
          </Text>
        </View>
      </View>

      <View style={styles.grid}>
        {menuCards.map((m) => (
          <TouchableOpacity
            key={m.key}
            style={[
              styles.gridCard,
              shadow,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
            onPress={() => loadSection(m.key)}
          >
            <View style={[styles.iconBox, { backgroundColor: `${m.color}18` }]}>
              <Ionicons name={m.icon} size={22} color={m.color} />
            </View>
            <Text style={[styles.gridTitle, { color: themeColors.text, fontSize: fs(15) }]}>{m.title}</Text>
            <Text style={[styles.gridSub, { color: themeColors.textMuted, fontSize: fs(12) }]}>{m.sub}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
        <Ionicons name="log-out-outline" size={20} color={colors.danger} />
        <Text style={styles.logoutText}>{t.signOut}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    padding: 16,
    borderRadius: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  userName: { fontSize: 16, fontWeight: '800', color: colors.text },
  bizText: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    padding: 16,
    borderRadius: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  menuText: { fontSize: 14, fontWeight: '700', color: colors.text, marginLeft: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gridCard: {
    width: '48.5%',
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  gridTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  gridSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', width: 60 },
  backText: { fontSize: 14, fontWeight: '700', marginLeft: 4, color: colors.text },
  subTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  subTabRow: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    marginBottom: 14,
  },
  subTabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  subTabText: { fontSize: 13, fontWeight: '700' },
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
  section: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 8, marginTop: 10 },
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
  itemSub: { fontSize: 12, color: colors.textMuted },
  badge: { fontSize: 11, fontWeight: '700', color: colors.primary },
  logoutBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 14,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: colors.dangerLight,
  },
  logoutText: { color: colors.danger, fontSize: 15, fontWeight: '700', marginLeft: 8 },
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
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.text },
  pillTextActive: { color: '#fff' },
});
