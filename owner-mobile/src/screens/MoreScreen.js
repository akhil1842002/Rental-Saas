import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ReqStar } from '../components/ReqStar';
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
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL, api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import { colors, shadow } from '../theme';
import {
  formatDate,
  formatDateTime,
  formatINR,
  isValidIndianPhone,
  sanitizeIndianPhone,
  shareBookingBySms,
  shareBookingOnWhatsApp,
} from '../utils/format';
import { computeBookingSettlement, printBookingPdf, shareBookingPdf } from '../utils/invoicePdf';
import { formatRazorpayError, isNativeRazorpayAvailable, openNativeRazorpay } from '../utils/razorpay';
import { DatePickerField, toYMD } from '../components/DatePickerField';
import { FastTextInput, flushAllFastInputs } from '../components/FastInput';
import {
  BranchFormModal,
  BusinessEditModal,
  ChangePasswordModal,
  CustomerFormModal,
  ExpenseFormModal,
  MaintenanceFormModal,
  MaintReturnModal,
  RoleFormModal,
  StaffFormModal,
  TicketFormModal,
} from '../components/MoreModals';
import { QuickBookingModal } from '../components/QuickBookingModal';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const MoreScreen = memo(function MoreScreen({ route, refreshKey, onMutated }) {
  const navigation = useNavigation();
  const { user, setUser, business, setBusiness, isOwner, can, subscriptionExpired, setSubscriptionExpired, setPlanFeatures, refreshPlanFeatures, lang, t, themeMode, themeColors, fontPreset, fs, setFontPreset, setLanguage, toggleTheme, logout } = useAuth();
  const { showAlert, showConfirm } = usePopup();
  const [section, setSection] = useState('menu'); // menu | customers | maintenance | calendar | reports | support
  const [sectionLoading, setSectionLoading] = useState(false);
  const [maintReturnTarget, setMaintReturnTarget] = useState(null);
  const [sectionSearch, setSectionSearch] = useState('');
  const [secPagination, setSecPagination] = useState({ page: 1, total: 0, hasMore: false });
  const secPageRef = useRef(1);
  secPageRef.current = secPagination?.page || 1;
  const [loadingMoreSec, setLoadingMoreSec] = useState(false);
  const [cardOrder, setCardOrder] = useState(null);
  const [reorderMode, setReorderMode] = useState(false);
  const [selectedSwapKey, setSelectedSwapKey] = useState(null);

  useEffect(() => {
    AsyncStorage.getItem('owner_more_card_order')
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setCardOrder(parsed);
        }
      })
      .catch(() => { });
  }, []);

  const saveCardOrder = (nextKeys) => {
    setCardOrder(nextKeys);
    AsyncStorage.setItem('owner_more_card_order', JSON.stringify(nextKeys)).catch(() => { });
  };

  useEffect(() => {
    if (section === 'menu') {
      refreshPlanFeatures?.();
    }
  }, [section]);

  useEffect(() => {
    const unsub = navigation.addListener('tabPress', () => {
      if (roleReopenTimerRef.current) {
        clearTimeout(roleReopenTimerRef.current);
        roleReopenTimerRef.current = null;
      }
      reopenStaffDraftRef.current = null;
      setSection('menu');
      setCustModalTarget(null);
      setMaintModalTarget(null);
      setExpModalTarget(null);
      setOpenBizEdit(false);
      setOpenChangePw(false);
      setStaffModalTarget(null);
      setRoleModalTarget(null);
      setBranchModalTarget(null);
      setOpenTicket(false);
      setOpenCalAddBooking(false);
      setMaintReturnTarget(null);
      setMoveEqTarget(null);
      setPlanPreview(null);
      setRzpOrder(null);
      setDetailCust(null);
      setDetailMaint(null);
      setDetailExpense(null);
      setDetailInvoice(null);
      setDetailStaff(null);
      setDetailBranch(null);
      setDetailRole(null);
      setDetailTicket(null);
      setDetailPay(null);
      setDetailCustBooking(null);
    });
    return unsub;
  }, [navigation]);
  const [customers, setCustomers] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [invStatusFilter, setInvStatusFilter] = useState('all');
  const [invSummary, setInvSummary] = useState({ totalBilledPaise: 0, totalPaidPaise: 0, totalBalancePaise: 0 });
  const [invBusyId, setInvBusyId] = useState(null);
  const [detailInvoice, setDetailInvoice] = useState(null);
  const [attTab, setAttTab] = useState('daily'); // 'daily' | 'monthly'
  const [attDate, setAttDate] = useState(() => toYMD(new Date()));
  const [attMonth, setAttMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [attRecords, setAttRecords] = useState({});
  const [attStaff, setAttStaff] = useState([]);
  const [attSummary, setAttSummary] = useState([]);
  const [attExpandedStaffId, setAttExpandedStaffId] = useState(null);
  const [attBusyId, setAttBusyId] = useState(null);
  const [detailExpense, setDetailExpense] = useState(null);
  const [expModalTarget, setExpModalTarget] = useState(null);
  const [equipmentList, setEquipmentList] = useState([]);
  const [calendar, setCalendar] = useState([]);
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth() + 1);
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [selectedCalDate, setSelectedCalDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [calStatusFilter, setCalStatusFilter] = useState('all');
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
  const [roleModalTarget, setRoleModalTarget] = useState(null);
  const [detailRole, setDetailRole] = useState(null);
  const [editStaffTarget, setEditStaffTarget] = useState(null);
  const [editStaffRoleIds, setEditStaffRoleIds] = useState([]);
  const [branches, setBranches] = useState([]);
  const [employeesLoadedForBranch, setEmployeesLoadedForBranch] = useState(false);
  const reopenStaffDraftRef = useRef(null);
  const roleReopenTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (roleReopenTimerRef.current) {
        clearTimeout(roleReopenTimerRef.current);
        roleReopenTimerRef.current = null;
      }
    };
  }, []);

  const [custModalTarget, setCustModalTarget] = useState(null);
  const [openCalAddBooking, setOpenCalAddBooking] = useState(false);
  const [openBizEdit, setOpenBizEdit] = useState(false);
  const [openChangePw, setOpenChangePw] = useState(false);
  const [maintModalTarget, setMaintModalTarget] = useState(null);
  const [detailMaint, setDetailMaint] = useState(null);
  const [detailPay, setDetailPay] = useState(null);
  const [detailStaff, setDetailStaff] = useState(null);
  const [staffSalaries, setStaffSalaries] = useState([]);
  const [staffBookingPayouts, setStaffBookingPayouts] = useState([]);
  const [staffAttSummary, setStaffAttSummary] = useState(null);
  const [staffAttMonth, setStaffAttMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [staffAttShowDates, setStaffAttShowDates] = useState(false);
  const [staffDetailTab, setStaffDetailTab] = useState('details');
  const [openAddSalary, setOpenAddSalary] = useState(false);
  const [salarySaving, setSalarySaving] = useState(false);
  const [salaryForm, setSalaryForm] = useState({
    amount: '',
    paidDate: '',
    payoutType: 'salary',
    note: '',
  });
  const [detailBranch, setDetailBranch] = useState(null);
  const [moveEqTarget, setMoveEqTarget] = useState(null);
  const [detailCust, setDetailCust] = useState(null);
  const [custBkSearch, setCustBkSearch] = useState('');
  const [custBkStatus, setCustBkStatus] = useState('all');
  const [custBkLoading, setCustBkLoading] = useState(false);
  const [custBkPagination, setCustBkPagination] = useState({ page: 1, total: 0, hasMore: false });
  const [detailCustBooking, setDetailCustBooking] = useState(null);
  const [planPreview, setPlanPreview] = useState(null);
  const [rzpOrder, setRzpOrder] = useState(null);
  const [subBillingCycle, setSubBillingCycle] = useState('monthly');

  const [openTicket, setOpenTicket] = useState(false);
  const [detailTicket, setDetailTicket] = useState(null);

  const [staffModalTarget, setStaffModalTarget] = useState(null);
  const [branchModalTarget, setBranchModalTarget] = useState(null);

  const hasMoreModalOpen = Boolean(
    custModalTarget ||
    maintModalTarget ||
    expModalTarget ||
    openBizEdit ||
    openChangePw ||
    openTicket ||
    staffModalTarget ||
    roleModalTarget ||
    branchModalTarget ||
    maintReturnTarget ||
    openCalAddBooking ||
    detailCust ||
    detailMaint ||
    detailExpense ||
    detailInvoice ||
    detailStaff ||
    detailBranch ||
    detailRole ||
    detailTicket ||
    detailPay ||
    detailCustBooking ||
    editStaffTarget ||
    moveEqTarget ||
    planPreview ||
    rzpOrder
  );
  const hasMoreModalOpenRef = useRef(false);
  hasMoreModalOpenRef.current = hasMoreModalOpen;

  const closeRoleModal = useCallback((reopenStaff = true, createdRoleId = null) => {
    setRoleModalTarget(null);
    const draft = reopenStaffDraftRef.current;
    reopenStaffDraftRef.current = null;
    if (reopenStaff && draft) {
      const nextDraft = createdRoleId
        ? {
            ...draft,
            roleIds: (draft.roleIds || []).includes(createdRoleId)
              ? draft.roleIds || []
              : [...(draft.roleIds || []), createdRoleId],
          }
        : draft;
      if (roleReopenTimerRef.current) clearTimeout(roleReopenTimerRef.current);
      roleReopenTimerRef.current = setTimeout(() => {
        roleReopenTimerRef.current = null;
        setStaffModalTarget(nextDraft);
      }, 250);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (custModalTarget) {
          setCustModalTarget(null);
          return true;
        }
        if (maintModalTarget) {
          setMaintModalTarget(null);
          return true;
        }
        if (expModalTarget) {
          setExpModalTarget(null);
          return true;
        }
        if (openBizEdit) {
          setOpenBizEdit(false);
          return true;
        }
        if (openChangePw) {
          setOpenChangePw(false);
          return true;
        }
        if (openTicket) {
          setOpenTicket(false);
          return true;
        }
        if (staffModalTarget) {
          setStaffModalTarget(null);
          return true;
        }
        if (roleModalTarget) {
          closeRoleModal(true, null);
          return true;
        }
        if (branchModalTarget) {
          setBranchModalTarget(null);
          return true;
        }
        if (maintReturnTarget) {
          setMaintReturnTarget(null);
          return true;
        }
        if (section !== 'menu') {
          setSection('menu');
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [
      section,
      custModalTarget,
      maintModalTarget,
      expModalTarget,
      openBizEdit,
      openChangePw,
      openTicket,
      staffModalTarget,
      roleModalTarget,
      branchModalTarget,
      maintReturnTarget,
      closeRoleModal,
    ])
  );

  const guardRolesFeature = (onAllowed) => {
    if (subscriptionExpired) {
      showConfirm({
        title: 'Subscription Expired',
        message: 'Your subscription has expired. Renew in Subscription to unlock all features.',
        cancelText: 'Not Now',
        confirmText: 'Go to Subscription',
        onConfirm: () => {
          setDetailRole(null);
          setStaffModalTarget(null);
          reopenStaffDraftRef.current = null;
          loadSection('subscription');
        },
      });
      return;
    }
    onAllowed();
  };

  const openStaffDetail = async (emp) => {
    const d = new Date();
    const curMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setDetailStaff(emp);
    setStaffDetailTab('details');
    setStaffSalaries([]);
    setStaffBookingPayouts([]);
    setStaffAttSummary(null);
    setStaffAttMonth(curMonth);
    setStaffAttShowDates(false);
    setOpenAddSalary(false);
    try {
      const res = await api.get(`/employees/${emp._id}/salaries`, { params: { month: curMonth } });
      setStaffSalaries(res.data.salaries || []);
      setStaffBookingPayouts(res.data.bookingPayouts || []);
      setStaffAttSummary(res.data.attendanceSummary || null);
    } catch {
      setStaffSalaries([]);
      setStaffBookingPayouts([]);
      setStaffAttSummary(null);
    }
  };

  const shiftStaffAttMonth = async (deltaMonths) => {
    if (!detailStaff) return;
    const [y, m] = staffAttMonth.split('-').map(Number);
    const dt = new Date(y, m - 1 + deltaMonths, 1);
    const nextMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    setStaffAttMonth(nextMonth);
    setStaffAttShowDates(false);
    try {
      const res = await api.get(`/employees/${detailStaff._id}/salaries`, { params: { month: nextMonth } });
      setStaffAttSummary(res.data.attendanceSummary || null);
    } catch {
      setStaffAttSummary(null);
    }
  };

  const loadReport = async (period = reportPeriod, fromDate = reportFrom, toDate = reportTo) => {
    try {
      const now = new Date();
      const clientDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const params = { period, clientDate };
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;
      const res = await api.get('/reports/summary', { params });
      setReport(res.data);
    } catch (err) {
      showAlert({ title: 'Report Failed', message: err.response?.data?.error || 'Could not load report', type: 'error' });
    }
  };

  const loadSection = async (sec, silent = false, targetPage = 1, append = false, searchOverride = null) => {
    if (subscriptionExpired && sec !== 'subscription') {
      if (!silent) {
        showConfirm({
          title: 'Subscription Expired',
          message: 'Your subscription has expired. Renew your plan in Subscription to unlock all features.',
          cancelText: 'Not Now',
          confirmText: 'Go to Subscription',
          onConfirm: () => loadSection('subscription'),
        });
      }
      return;
    }
    const q = (searchOverride !== null ? searchOverride : append ? sectionSearch : '').trim();
    if (!silent && !append) {
      setSection(sec);
      if (searchOverride === null) setSectionSearch('');
      setSecPagination({ page: 1, total: 0, hasMore: false });
      setSectionLoading(true);
    }
    if (append) setLoadingMoreSec(true);
    try {
      const pageParams = { page: targetPage, limit: 20, ...(q ? { search: q } : {}) };
      if (sec === 'customers') {
        const res = await api.get('/customers', { params: pageParams });
        const list = res.data.customers || [];
        setCustomers((prev) => (append ? [...prev, ...list] : list));
        if (res.data?.pagination) setSecPagination(res.data.pagination);
      } else if (sec === 'maintenance') {
        const [mRes, eRes] = await Promise.all([
          api.get('/maintenance', { params: pageParams }),
          append ? Promise.resolve(null) : api.get('/equipment'),
        ]);
        const list = mRes.data.records || [];
        setMaintenance((prev) => (append ? [...prev, ...list] : list));
        if (mRes.data?.pagination) setSecPagination(mRes.data.pagination);
        if (eRes) {
          setEquipmentList(eRes.data.equipment || []);
        }
      } else if (sec === 'expenses') {
        const res = await api.get('/expenses', { params: pageParams });
        const list = res.data.expenses || [];
        setExpenses((prev) => (append ? [...prev, ...list] : list));
        if (res.data?.pagination) setSecPagination(res.data.pagination);
      } else if (sec === 'invoices') {
        const res = await api.get('/invoices', {
          params: {
            ...pageParams,
            ...(invStatusFilter !== 'all' ? { status: invStatusFilter } : {}),
          },
        });
        const list = res.data.invoices || [];
        setInvoices((prev) => (append ? [...prev, ...list] : list));
        if (res.data?.summary) setInvSummary(res.data.summary);
        if (res.data?.pagination) setSecPagination(res.data.pagination);
      } else if (sec === 'calendar') {
        const res = await api.get('/bookings/calendar');
        setCalendar(res.data.events || []);
      } else if (sec === 'attendance') {
        const [dayRes, sumRes] = await Promise.all([
          api.get('/attendance', { params: { date: attDate } }).catch(() => ({ data: { records: [], staff: [] } })),
          api.get('/attendance/summary', { params: { month: attMonth } }).catch(() => ({ data: { summary: [] } })),
        ]);
        setAttStaff(dayRes.data.staff || []);
        const map = {};
        (dayRes.data.records || []).forEach((r) => {
          map[String(r.staffId)] = r.status;
        });
        setAttRecords(map);
        setAttSummary(sumRes.data.summary || []);
      } else if (sec === 'reports') {
        await loadReport(reportPeriod, reportFrom, reportTo);
      } else if (sec === 'support') {
        const res = await api.get('/support', { params: pageParams });
        const list = res.data.tickets || [];
        setTickets((prev) => (append ? [...prev, ...list] : list));
        if (res.data?.pagination) setSecPagination(res.data.pagination);
      } else if (sec === 'subscription') {
        const res = await api.get('/subscriptions/current');
        setSubData(res.data);
        setPlanFeatures(res.data?.features || null);
        const sub = res.data?.subscription;
        setSubscriptionExpired(
          Boolean(
            sub &&
              (['expired', 'cancelled', 'suspended'].includes(sub.status) ||
                (sub.renewalDate && new Date(sub.renewalDate) < new Date()))
          )
        );
      } else if (sec === 'team') {
        const [eRes, rRes, bRes] = await Promise.all([
          api.get('/employees', { params: { page: targetPage, limit: 20 } }),
          append ? Promise.resolve(null) : api.get('/roles').catch(() => ({ data: { roles: [] } })),
          append ? Promise.resolve(null) : api.get('/branches').catch(() => ({ data: { branches: [] } })),
        ]);
        const list = eRes.data.employees || [];
        setEmployees((prev) => (append ? [...prev, ...list] : list));
        if (eRes.data?.pagination) setSecPagination(eRes.data.pagination);
        if (rRes) setRoles(rRes.data.roles || []);
        if (bRes) setBranches(bRes.data.branches || []);
      } else if (sec === 'branches') {
        let canEmployees = true;
        const [bRes, eRes, eqRes] = await Promise.all([
          api.get('/branches'),
          api.get('/employees').catch(() => {
            canEmployees = false;
            return { data: { employees: [] } };
          }),
          api.get('/equipment').catch(() => ({ data: { equipment: [] } })),
        ]);
        setBranches(bRes.data.branches || []);
        setEmployeesLoadedForBranch(canEmployees);
        if (canEmployees) setEmployees(eRes.data.employees || []);
        else setEmployees([]);
        setEquipmentList(eqRes.data.equipment || []);
      }
    } catch (err) {
      if (!silent) {
        showAlert({ title: 'Load Failed', message: err.response?.data?.error || 'Could not load data', type: 'error' });
      }
    } finally {
      if (!silent && !append) setSectionLoading(false);
      if (append) setLoadingMoreSec(false);
    }
  };

  useEffect(() => {
    const targetSec = route?.params?.section;
    if (targetSec) {
      loadSection(targetSec);
    }
  }, [route?.params?.section, route?.params?.nonce]);

  useEffect(() => {
    if (!['customers', 'maintenance', 'expenses', 'invoices', 'support'].includes(section)) return undefined;
    const timer = setTimeout(() => {
      loadSection(section, true, 1, false, sectionSearch);
    }, 350);
    return () => clearTimeout(timer);
  }, [sectionSearch, section, invStatusFilter]);

  const renderLoadMoreBtn = (loadedCount) => {
    if (!secPagination?.hasMore) return null;
    return (
      <TouchableOpacity
        disabled={loadingMoreSec}
        onPress={() => loadSection(section, true, (secPagination.page || 1) + 1, true)}
        style={{
          marginTop: 6,
          marginBottom: 14,
          paddingVertical: 11,
          borderRadius: 12,
          backgroundColor: themeColors.primaryLight,
          alignItems: 'center',
        }}
      >
        <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13 }}>
          {loadingMoreSec ? 'Loading more...' : `Load More (${loadedCount} of ${secPagination.total})`}
        </Text>
      </TouchableOpacity>
    );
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

  const completeLiveRazorpay = async () => {
    if (!rzpOrder) return;
    if (!isNativeRazorpayAvailable()) {
      const checkoutUrl =
        `${API_URL}/razorpay/checkout` +
        `?keyId=${encodeURIComponent(rzpOrder.keyId || '')}` +
        `&orderId=${encodeURIComponent(rzpOrder.orderId || '')}` +
        `&amount=${encodeURIComponent(String(rzpOrder.amountPaise || 0))}` +
        `&name=${encodeURIComponent(business?.name || 'RentFlow')}` +
        `&planName=${encodeURIComponent(`${rzpOrder.planName} (${rzpOrder.billingCycle})`)}` +
        `&phone=${encodeURIComponent(business?.phone || user?.phone || '')}`;
      Linking.openURL(checkoutUrl).catch(() => {});
      return;
    }
    try {
      const resp = await openNativeRazorpay({
        description: `${rzpOrder.planName} (${rzpOrder.billingCycle})`,
        currency: rzpOrder.currency || 'INR',
        key: rzpOrder.keyId,
        amount: String(rzpOrder.amountPaise),
        name: 'RentFlow',
        order_id: rzpOrder.orderId,
        prefill: {
          email: business?.email || user?.email || '',
          contact: business?.phone || user?.phone || '',
          name: business?.name || user?.name || '',
        },
        theme: { color: '#4F46E5' },
      });
      await api.post('/subscriptions/change-plan', {
        planId: rzpOrder.plan._id,
        billingCycle: rzpOrder.billingCycle,
        razorpayOrderId: resp.razorpay_order_id || rzpOrder.orderId,
        razorpayPaymentId: resp.razorpay_payment_id,
        razorpaySignature: resp.razorpay_signature,
        paymentMethod: rzpOrder.method || 'upi',
      });
      const pName = rzpOrder.plan.name;
      setRzpOrder(null);
      showAlert({
        title: 'Payment Successful',
        message: `${pName} activated! Payment ID: ${resp.razorpay_payment_id}`,
        type: 'success',
      });
      loadSection('subscription');
    } catch (err) {
      const { cancelled, message } = formatRazorpayError(err);
      if (!cancelled && __DEV__) console.error('[Razorpay]', err);
      showAlert({
        title: cancelled ? 'Payment Cancelled' : 'Payment Not Completed',
        message,
        type: cancelled ? 'info' : 'warning',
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
        try {
          await api.post('/subscriptions/cancel', { requestRefund });
          showAlert({
            title: 'Subscription Cancelled',
            message: requestRefund
              ? 'Subscription cancelled and refund request sent to Super Admin.'
              : 'Subscription cancelled.',
            type: 'info',
          });
          loadSection('subscription');
        } catch (err) {
          showAlert({
            title: 'Cancel Failed',
            message: err.response?.data?.error || 'Could not cancel subscription',
            type: 'error',
          });
        }
      },
    });
  };

  useEffect(() => {
    if (section !== 'menu') loadSection(section);
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        if (roleReopenTimerRef.current) {
          clearTimeout(roleReopenTimerRef.current);
          roleReopenTimerRef.current = null;
        }
        reopenStaffDraftRef.current = null;
        setSection('menu');
        setCustModalTarget(null);
        setMaintModalTarget(null);
        setExpModalTarget(null);
        setOpenBizEdit(false);
        setOpenChangePw(false);
        setStaffModalTarget(null);
        setRoleModalTarget(null);
        setBranchModalTarget(null);
        setOpenTicket(false);
        setOpenCalAddBooking(false);
        setMaintReturnTarget(null);
        setMoveEqTarget(null);
        setPlanPreview(null);
        setRzpOrder(null);
        setDetailCust(null);
        setDetailMaint(null);
        setDetailExpense(null);
        setDetailInvoice(null);
        setDetailStaff(null);
        setDetailBranch(null);
        setDetailRole(null);
        setDetailTicket(null);
        setDetailPay(null);
        setDetailCustBooking(null);
      };
    }, [])
  );

  const LIVE_SECTIONS = [
    'subscription',
    'customers',
    'maintenance',
    'expenses',
    'invoices',
    'reports',
    'support',
    'team',
    'branches',
    'calendar',
  ];

  useEffect(() => {
    if (refreshKey && LIVE_SECTIONS.includes(section) && secPageRef.current <= 1 && !hasMoreModalOpenRef.current) {
      loadSection(section, true, 1, false, sectionSearch);
    }
  }, [refreshKey]);

  useFocusEffect(
    useCallback(() => {
      if (LIVE_SECTIONS.includes(section)) {
        if (secPageRef.current <= 1 && !hasMoreModalOpenRef.current) {
          loadSection(section, true, 1, false, sectionSearch);
        }
        const timer = setInterval(() => {
          if (hasMoreModalOpenRef.current) return;
          if (
            ['subscription', 'reports', 'calendar'].includes(section) ||
            secPageRef.current <= 1
          ) {
            loadSection(section, true, 1, false, sectionSearch);
          }
        }, 15000);
        return () => clearInterval(timer);
      }
      return undefined;
    }, [section, sectionSearch])
  );

  const openCustomerDetail = async (c) => {
    setCustBkSearch('');
    setCustBkStatus('all');
    setCustBkPagination({ page: 1, total: c.totalBookings || 0, hasMore: false });
    try {
      const res = await api.get(`/customers/${c._id}`, { params: { page: 1, limit: 20 } });
      setDetailCust(res.data);
      if (res.data?.pagination) setCustBkPagination(res.data.pagination);
    } catch {
      setDetailCust({ customer: c, bookings: [] });
    }
  };

  const fetchCustomerBookings = async (custId, { page = 1, append = false, search = custBkSearch, status = custBkStatus } = {}) => {
    if (!custId) return;
    setCustBkLoading(true);
    try {
      const res = await api.get(`/customers/${custId}`, {
        params: { page, limit: 20, search: search.trim(), status },
      });
      const nextBookings = res.data?.bookings || [];
      setDetailCust((prev) => ({
        customer: res.data?.customer || prev?.customer,
        bookings: append ? [...(prev?.bookings || []), ...nextBookings] : nextBookings,
      }));
      if (res.data?.pagination) setCustBkPagination(res.data.pagination);
    } catch { } finally {
      setCustBkLoading(false);
    }
  };

  const openCustBookingDetail = async (bk) => {
    try {
      const res = await api.get(`/bookings/${bk._id}`);
      setDetailCustBooking(res.data?.booking || bk);
    } catch {
      setDetailCustBooking(bk);
    }
  };

  const completeMaintenance = (recOrId) => {
    const rec =
      typeof recOrId === 'string'
        ? maintenance.find((x) => x._id === recOrId) || { _id: recOrId, quantity: 1, returnedQuantity: 0 }
        : recOrId;
    const rem = Math.max(1, Number(rec.quantity || 1) - Number(rec.returnedQuantity || 0));
    if (rem > 1) {
      setMaintReturnTarget(rec);
      return;
    }
    showConfirm({
      title: 'Complete Maintenance?',
      message: 'Mark this repair/service as completed and make the asset available again?',
      confirmText: 'Mark Completed',
      onConfirm: async () => {
        try {
          await api.patch(`/maintenance/${rec._id}`, { status: 'completed', returnQuantity: rem });
          if (detailMaint?._id === rec._id) setDetailMaint(null);
          loadSection('maintenance');
          onMutated?.();
        } catch (err) {
          showAlert({ title: 'Update Failed', message: err.response?.data?.error || 'Could not complete maintenance', type: 'error' });
        }
      },
    });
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
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            {['customers', 'maintenance', 'expenses', 'invoices', 'team', 'branches', 'support'].includes(section) && (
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
                <FastTextInput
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
                  {can('customers.create') && (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                      onPress={() => {
                        setCustModalTarget({ _editId: null, name: '', phone: '', isWhatsappNumber: true, town: '' });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>{t.addCustomer}</Text>
                    </TouchableOpacity>
                  )}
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
                          {c.phone || 'No phone'} • {c.town || '-'}
                          {c.phone && c.isWhatsappNumber === false ? ' • No WA' : ''}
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
                      {(can('customers.edit') || can('customers.delete')) && (
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                          {can('customers.edit') && (
                            <TouchableOpacity
                              style={[styles.smallBtn, { backgroundColor: themeColors.primary }]}
                              onPress={(e) => {
                                e.stopPropagation?.();
                                setCustModalTarget({
                                  _editId: c._id,
                                  name: c.name || '',
                                  phone: c.phone || '',
                                  isWhatsappNumber: c.isWhatsappNumber !== false,
                                  town: c.town || '',
                                });
                              }}
                            >
                              <Text style={styles.smallBtnText}>Edit</Text>
                            </TouchableOpacity>
                          )}
                          {can('customers.delete') && (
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
                          )}
                        </View>
                      )}
                    </TouchableOpacity>
                  ))}
                  {renderLoadMoreBtn(customers.length)}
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
                  {can('maintenance.manage') && (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                      onPress={() => {
                        setMaintModalTarget({
                          _editId: null,
                          equipmentId: '',
                          assetId: '',
                          title: '',
                          costRupees: '',
                          quantity: '1',
                          scheduledDate: toYMD(new Date()),
                          expectedReturnDate: '',
                          customFields: [],
                        });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>{t.logMaintenance}</Text>
                    </TouchableOpacity>
                  )}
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
                        {m.equipmentId?.name}{m.assetId?.assetCode ? ` (${m.assetId.assetCode})` : ''} • Qty: {m.quantity || 1}
                        {(m.returnedQuantity || 0) > 0 ? ` (Returned: ${m.returnedQuantity}/${m.quantity || 1})` : ''} • {formatINR(m.costPaise)}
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
                            completeMaintenance(m);
                          }}
                        >
                          <Text style={styles.smallBtnText}>
                            {(m.quantity || 1) > 1 ? 'Return / Complete' : 'Mark Completed'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </TouchableOpacity>
                  ))}
                  {renderLoadMoreBtn(maintenance.length)}
                </>
              );
            })()}

            {section === 'attendance' && (() => {
              const shiftAttDate = async (deltaDays) => {
                const [y, m, d] = attDate.split('-').map(Number);
                const dt = new Date(y, m - 1, d + deltaDays);
                const nextDate = toYMD(dt);
                const nextMonth = nextDate.slice(0, 7);
                setAttDate(nextDate);
                try {
                  const res = await api.get('/attendance', { params: { date: nextDate } });
                  if (Array.isArray(res.data.staff)) setAttStaff(res.data.staff);
                  const map = {};
                  (res.data.records || []).forEach((r) => {
                    map[String(r.staffId)] = r.status;
                  });
                  setAttRecords(map);
                  if (nextMonth !== attMonth) {
                    setAttMonth(nextMonth);
                    const sumRes = await api.get('/attendance/summary', { params: { month: nextMonth } }).catch(() => null);
                    if (sumRes?.data?.summary) setAttSummary(sumRes.data.summary);
                  }
                } catch {}
              };
              const shiftAttMonth = async (deltaMonths) => {
                const [y, m] = attMonth.split('-').map(Number);
                const dt = new Date(y, m - 1 + deltaMonths, 1);
                const nextMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
                setAttMonth(nextMonth);
                try {
                  const res = await api.get('/attendance/summary', { params: { month: nextMonth } });
                  setAttSummary(res.data.summary || []);
                } catch {}
              };
              const [my, mm] = attMonth.split('-').map(Number);
              const monthLabel = `${MONTHS_SHORT[(mm || 1) - 1]} ${my}`;
              const activeStaff = attStaff.filter((m) => !m.isOwner && m.status !== 'inactive' && !m.excludeFromBookingStaff);
              const markStatus = async (emp, clickedStatus) => {
                const empId = String(emp._id);
                const current = attRecords[empId];
                const nextStatus = current === clickedStatus ? 'off' : clickedStatus;
                setAttBusyId(empId);
                setAttRecords((prev) => {
                  const copy = { ...prev };
                  if (nextStatus === 'off') delete copy[empId];
                  else copy[empId] = nextStatus;
                  return copy;
                });
                try {
                  await api.post('/attendance', {
                    staffId: empId,
                    staffName: emp.userId?.name || emp.name || 'Staff',
                    date: attDate,
                    status: nextStatus,
                  });
                  const sumRes = await api.get('/attendance/summary', { params: { month: attMonth } }).catch(() => null);
                  if (sumRes?.data?.summary) setAttSummary(sumRes.data.summary);
                } catch (err) {
                  setAttRecords((prev) => {
                    const copy = { ...prev };
                    if (current) copy[empId] = current;
                    else delete copy[empId];
                    return copy;
                  });
                  showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not update attendance', type: 'error' });
                } finally {
                  setAttBusyId(null);
                }
              };
              const presentCount = Object.values(attRecords).filter((v) => v === 'present').length;
              const halfCount = Object.values(attRecords).filter((v) => v === 'half_day').length;
              const absentCount = Object.values(attRecords).filter((v) => v === 'absent').length;

              const attAccent = themeMode === 'dark' ? '#2DD4BF' : '#0F766E';
              return (
                <>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                    {[
                      { key: 'daily', label: 'Daily Mark' },
                      { key: 'monthly', label: 'Monthly Summary' },
                    ].map((tb) => {
                      const active = attTab === tb.key;
                      return (
                        <TouchableOpacity
                          key={tb.key}
                          onPress={() => {
                            setAttTab(tb.key);
                            if (tb.key === 'monthly') {
                              api.get('/attendance/summary', { params: { month: attMonth } })
                                .then((res) => setAttSummary(res.data.summary || []))
                                .catch(() => {});
                            }
                          }}
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            borderRadius: 12,
                            alignItems: 'center',
                            backgroundColor: active ? '#0F766E' : themeColors.card,
                            borderWidth: 1,
                            borderColor: active ? '#0F766E' : themeColors.border,
                          }}
                        >
                          <Text style={{ fontSize: 13, fontWeight: '800', color: active ? '#fff' : themeColors.text }}>
                            {tb.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {attTab === 'daily' ? (
                    <>
                      <View style={cardStyle}>
                        <View style={styles.rowBetween}>
                          <TouchableOpacity onPress={() => shiftAttDate(-1)} style={{ padding: 6 }}>
                            <Ionicons name="chevron-back" size={20} color={themeColors.text} />
                          </TouchableOpacity>
                          <View style={{ alignItems: 'center' }}>
                            <Text style={[styles.itemTitle, { color: themeColors.text }]}>
                              {formatDate(attDate)}
                            </Text>
                            <Text style={{ fontSize: 11, color: themeColors.textMuted, fontWeight: '600' }}>
                              Unmarked = No Work / Off
                            </Text>
                          </View>
                          <TouchableOpacity onPress={() => shiftAttDate(1)} style={{ padding: 6 }}>
                            <Ionicons name="chevron-forward" size={20} color={themeColors.text} />
                          </TouchableOpacity>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted }}>
                            Full: {presentCount}  •  Half: {halfCount}  •  Absent: {absentCount}
                          </Text>
                          {attDate !== toYMD(new Date()) && (
                            <TouchableOpacity
                              onPress={async () => {
                                const today = toYMD(new Date());
                                setAttDate(today);
                                try {
                                  const res = await api.get('/attendance', { params: { date: today } });
                                  if (Array.isArray(res.data.staff)) setAttStaff(res.data.staff);
                                  const map = {};
                                  (res.data.records || []).forEach((r) => {
                                    map[String(r.staffId)] = r.status;
                                  });
                                  setAttRecords(map);
                                } catch {}
                              }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: '800', color: attAccent }}>Today</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>

                      {activeStaff.length === 0 ? (
                        <View style={[cardStyle, { alignItems: 'center', paddingVertical: 28 }]}>
                          <Ionicons name="people-outline" size={32} color={themeColors.textMuted} />
                          <Text style={{ color: themeColors.textMuted, fontWeight: '700', marginTop: 8 }}>
                            No staff added yet. Add staff under Team & Staff.
                          </Text>
                        </View>
                      ) : (
                        activeStaff.map((emp) => {
                          const empId = String(emp._id);
                          const st = attRecords[empId];
                          const busy = attBusyId === empId;
                          return (
                            <View key={empId} style={cardStyle}>
                              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                                <View style={{ flex: 1, paddingRight: 8 }}>
                                  <Text style={[styles.itemTitle, { color: themeColors.text }]}>
                                    {emp.userId?.name || emp.name || 'Staff'}
                                    {emp.isSelf ? ' (You)' : ''}
                                  </Text>
                                  <Text style={{ fontSize: 11, color: themeColors.textMuted, marginTop: 1 }}>
                                    {st === 'present' ? 'Full Day' : st === 'half_day' ? 'Half Day' : st === 'absent' ? 'Absent' : 'No Work / Off'}
                                    {!isOwner && emp.isSelf ? '  •  Owner marks your attendance' : ''}
                                  </Text>
                                </View>
                                {busy && <ActivityIndicator size="small" color={attAccent} />}
                              </View>
                              <View style={{ flexDirection: 'row', gap: 8 }}>
                                {[
                                  { key: 'present', label: 'Full', bg: '#16A34A' },
                                  { key: 'half_day', label: 'Half', bg: '#D97706' },
                                  { key: 'absent', label: 'Absent', bg: '#DC2626' },
                                ].map((opt) => {
                                  const active = st === opt.key;
                                  const canMark = can('attendance.manage') && (isOwner || !emp.isSelf);
                                  return (
                                    <TouchableOpacity
                                      key={opt.key}
                                      disabled={busy || !canMark}
                                      onPress={() => markStatus(emp, opt.key)}
                                      style={{
                                        flex: 1,
                                        paddingVertical: 9,
                                        borderRadius: 10,
                                        alignItems: 'center',
                                        borderWidth: 1.5,
                                        opacity: !canMark && !active ? 0.5 : 1,
                                        backgroundColor: active ? opt.bg : themeColors.bg,
                                        borderColor: active ? opt.bg : themeColors.border,
                                      }}
                                    >
                                      <Text style={{ fontSize: 12, fontWeight: '800', color: active ? '#fff' : themeColors.text }}>
                                        {opt.label}
                                      </Text>
                                    </TouchableOpacity>
                                  );
                                })}
                              </View>
                            </View>
                          );
                        })
                      )}
                    </>
                  ) : (
                    <>
                      <View style={cardStyle}>
                        <View style={styles.rowBetween}>
                          <TouchableOpacity onPress={() => shiftAttMonth(-1)} style={{ padding: 6 }}>
                            <Ionicons name="chevron-back" size={20} color={themeColors.text} />
                          </TouchableOpacity>
                          <Text style={[styles.itemTitle, { color: themeColors.text }]}>{monthLabel}</Text>
                          <TouchableOpacity onPress={() => shiftAttMonth(1)} style={{ padding: 6 }}>
                            <Ionicons name="chevron-forward" size={20} color={themeColors.text} />
                          </TouchableOpacity>
                        </View>
                      </View>

                      {attSummary.length === 0 ? (
                        <View style={[cardStyle, { alignItems: 'center', paddingVertical: 28 }]}>
                          <Text style={{ color: themeColors.textMuted, fontWeight: '700' }}>
                            No staff records for {monthLabel}.
                          </Text>
                        </View>
                      ) : (
                        attSummary.map((s) => {
                          const expanded = attExpandedStaffId === s.staffId;
                          return (
                            <TouchableOpacity
                              key={s.staffId}
                              activeOpacity={0.85}
                              onPress={() => setAttExpandedStaffId(expanded ? null : s.staffId)}
                              style={cardStyle}
                            >
                              <View style={styles.rowBetween}>
                                <View style={{ flex: 1, paddingRight: 8 }}>
                                  <Text style={[styles.itemTitle, { color: themeColors.text }]}>{s.staffName}</Text>
                                  <Text style={{ fontSize: 12, color: themeColors.textMuted, marginTop: 2, fontWeight: '600' }}>
                                    Full: {s.presentDays}  •  Half: {s.halfDays}  •  Absent: {s.absentDays}
                                  </Text>
                                </View>
                                <View style={{ alignItems: 'flex-end' }}>
                                  <Text style={{ fontSize: 15, fontWeight: '900', color: attAccent }}>
                                    {s.totalWorked} Days
                                  </Text>
                                  <Text style={{ fontSize: 10, color: themeColors.textMuted, fontWeight: '700' }}>
                                    {expanded ? 'Hide dates' : 'View dates'}
                                  </Text>
                                </View>
                              </View>
                              {expanded && (
                                <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }}>
                                  {(s.dates || []).length === 0 ? (
                                    <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                                      No work days marked in {monthLabel}.
                                    </Text>
                                  ) : (
                                    (s.dates || []).map((d) => (
                                      <View key={d.date} style={[styles.rowBetween, { paddingVertical: 4 }]}>
                                        <Text style={{ fontSize: 12, color: themeColors.text, fontWeight: '600' }}>
                                          {formatDate(d.date)}
                                        </Text>
                                        <Text
                                          style={{
                                            fontSize: 11,
                                            fontWeight: '800',
                                            color: d.status === 'present' ? '#16A34A' : d.status === 'half_day' ? '#D97706' : '#DC2626',
                                          }}
                                        >
                                          {d.status === 'present' ? 'FULL DAY' : d.status === 'half_day' ? 'HALF DAY' : 'ABSENT'}
                                        </Text>
                                      </View>
                                    ))
                                  )}
                                </View>
                              )}
                            </TouchableOpacity>
                          );
                        })
                      )}
                    </>
                  )}
                </>
              );
            })()}

            {section === 'invoices' && (() => {
              const ownerNoWa = user?.isWhatsappNumber === false;
              const canSendEmail = Boolean(
                String(user?.email || '').trim() || String(business?.email || '').trim()
              );
              const invStatusStyle = (st) => {
                if (st === 'paid') return { bg: themeMode === 'dark' ? '#14532D' : '#DCFCE7', text: themeMode === 'dark' ? '#86EFAC' : '#15803D' };
                if (st === 'partial') return { bg: themeMode === 'dark' ? '#78350F' : '#FEF3C7', text: themeMode === 'dark' ? '#FDE68A' : '#B45309' };
                if (st === 'cancelled') return { bg: themeMode === 'dark' ? '#881337' : '#FFE4E6', text: themeMode === 'dark' ? '#FECDD3' : '#BE123C' };
                return { bg: themeMode === 'dark' ? '#7F1D1D' : '#FEE2E2', text: themeMode === 'dark' ? '#FECACA' : '#B91C1C' };
              };
              const buildShareBk = (inv) => {
                const bkObj = inv.bookingId && typeof inv.bookingId === 'object' ? inv.bookingId : {};
                return {
                  ...bkObj,
                  bookingNumber: bkObj.bookingNumber || inv.invoiceNumber,
                  customerName: inv.customerName || bkObj.customerName || '',
                  customerPhone: inv.customerPhone || bkObj.customerPhone || '',
                  customerId: inv.customerId,
                  startDate: bkObj.startDate || inv.issueDate || inv.createdAt,
                  endDate: bkObj.endDate || inv.dueDate || inv.issueDate || inv.createdAt,
                  items: bkObj.items || [],
                  pricing: bkObj.pricing || {
                    rentalSubtotalPaise: inv.subtotalPaise || 0,
                    deliveryChargePaise: 0,
                    discountPaise: inv.discountPaise || 0,
                    taxPaise: inv.taxPaise || 0,
                    totalAmountPaise: inv.totalPaise || 0,
                    paidAmountPaise: inv.paidPaise || 0,
                    balancePaise: inv.balancePaise || 0,
                  },
                };
              };
              return (
                <>
                  <View style={[cardStyle, { paddingVertical: 12 }]}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <View style={{ flex: 1, alignItems: 'center' }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: themeColors.textMuted }}>BILLED</Text>
                        <Text style={{ fontSize: 14, fontWeight: '900', color: themeColors.text, marginTop: 2 }}>
                          {formatINR(invSummary.totalBilledPaise)}
                        </Text>
                      </View>
                      <View style={{ flex: 1, alignItems: 'center' }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: themeColors.textMuted }}>PAID</Text>
                        <Text style={{ fontSize: 14, fontWeight: '900', color: '#16A34A', marginTop: 2 }}>
                          {formatINR(invSummary.totalPaidPaise)}
                        </Text>
                      </View>
                      <View style={{ flex: 1, alignItems: 'center' }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: themeColors.textMuted }}>DUE</Text>
                        <Text style={{ fontSize: 14, fontWeight: '900', color: '#DC2626', marginTop: 2 }}>
                          {formatINR(invSummary.totalBalancePaise)}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {[
                        { key: 'all', label: 'All' },
                        { key: 'paid', label: 'Paid' },
                        { key: 'partial', label: 'Partial' },
                        { key: 'unpaid', label: 'Unpaid' },
                      ].map((f) => {
                        const active = invStatusFilter === f.key;
                        return (
                          <TouchableOpacity
                            key={f.key}
                            onPress={() => setInvStatusFilter(f.key)}
                            style={[
                              styles.pill,
                              { marginRight: 0, backgroundColor: themeColors.card, borderColor: themeColors.border },
                              active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                            ]}
                          >
                            <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                              {f.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </ScrollView>

                  {invoices.length === 0 ? (
                    <View style={[cardStyle, { alignItems: 'center', paddingVertical: 32 }]}>
                      <Ionicons name="receipt-outline" size={34} color={themeColors.textMuted} />
                      <Text style={{ color: themeColors.textMuted, fontSize: fs(14), fontWeight: '700', marginTop: 8 }}>
                        No invoices found.
                      </Text>
                    </View>
                  ) : (
                    invoices.map((inv) => {
                      const st = invStatusStyle(inv.status);
                      const shareBk = buildShareBk(inv);
                      const custNoWa =
                        Boolean(String(inv.customerPhone || '').trim()) &&
                        inv.customerId?.isWhatsappNumber === false;
                      const canWa = !ownerNoWa && !custNoWa;
                      const showEmail = canSendEmail || Boolean(String(inv.customerId?.email || '').trim());
                      const busy = invBusyId === inv._id;
                      return (
                        <TouchableOpacity
                          key={inv._id}
                          activeOpacity={0.85}
                          onPress={() => setDetailInvoice(inv)}
                          style={cardStyle}
                        >
                          <View style={[styles.rowBetween, { marginBottom: 4 }]}>
                            <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1 }]}>
                              {inv.invoiceNumber}
                              {shareBk.bookingNumber && shareBk.bookingNumber !== inv.invoiceNumber
                                ? ` • ${shareBk.bookingNumber}`
                                : ''}
                            </Text>
                            <View style={{ backgroundColor: st.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                              <Text style={{ fontSize: 10, fontWeight: '800', color: st.text, textTransform: 'uppercase' }}>
                                {inv.status}
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.itemSub, { color: themeColors.text }]}>
                            {inv.customerName}
                            {inv.customerPhone ? ` • ${inv.customerPhone}` : ''}
                            {custNoWa ? ' • No WA' : ''}
                          </Text>
                          <View style={[styles.rowBetween, { marginTop: 6 }]}>
                            <Text style={{ fontSize: 11, color: themeColors.textMuted }}>
                              {formatDate(inv.issueDate || inv.createdAt)} • Tap for details
                            </Text>
                            <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.text }}>
                              Total {formatINR(inv.totalPaise)}
                              {inv.balancePaise > 0 ? `  •  Due ${formatINR(inv.balancePaise)}` : ''}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                            <TouchableOpacity
                              disabled={busy}
                              style={[styles.smallBtn, { backgroundColor: themeColors.primary, opacity: busy ? 0.6 : 1 }]}
                              onPress={async () => {
                                setInvBusyId(inv._id);
                                try {
                                  await shareBookingPdf(shareBk, business || business?.name, { invoice: inv });
                                } catch (err) {
                                  showAlert({ title: 'Share Failed', message: err?.message || 'Could not share invoice PDF', type: 'error' });
                                } finally {
                                  setInvBusyId(null);
                                }
                              }}
                            >
                              <Text style={styles.smallBtnText}>{busy ? '...' : 'Share PDF'}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              disabled={busy}
                              style={[styles.smallBtn, { backgroundColor: '#475569', opacity: busy ? 0.6 : 1 }]}
                              onPress={async () => {
                                setInvBusyId(inv._id);
                                try {
                                  await printBookingPdf(shareBk, business || business?.name, { invoice: inv });
                                } catch (err) {
                                  showAlert({ title: 'Print Failed', message: err?.message || 'Could not print invoice PDF', type: 'error' });
                                } finally {
                                  setInvBusyId(null);
                                }
                              }}
                            >
                              <Text style={styles.smallBtnText}>Print</Text>
                            </TouchableOpacity>
                            {canWa ? (
                              <TouchableOpacity
                                style={[styles.smallBtn, { backgroundColor: '#16A34A' }]}
                                onPress={() => shareBookingOnWhatsApp(shareBk, business?.name)}
                              >
                                <Text style={styles.smallBtnText}>WhatsApp</Text>
                              </TouchableOpacity>
                            ) : (
                              <TouchableOpacity
                                style={[styles.smallBtn, { backgroundColor: '#0284C7' }]}
                                onPress={() => shareBookingBySms(shareBk, business?.name)}
                              >
                                <Text style={styles.smallBtnText}>SMS</Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        </TouchableOpacity>
                      );
                    })
                  )}
                  {renderLoadMoreBtn(invoices.length)}
                </>
              );
            })()}

            {section === 'expenses' && (() => {
              const q = sectionSearch.trim().toLowerCase();
              const filteredExp = q
                ? expenses.filter((ex) =>
                  `${ex.title || ''} ${ex.category || ''} ${ex.notes || ''}`.toLowerCase().includes(q)
                )
                : expenses;
              const totalExpPaise = filteredExp.reduce((acc, ex) => acc + (ex.amountPaise || 0), 0);
              const CAT_LABELS = {
                fuel: 'Fuel / Petrol',
                staff: 'Staff Payout',
                transport: 'Transport',
                food: 'Food',
                spares: 'Spare Parts',
                shop: 'Shop / EB',
                other: 'Other',
              };
              return (
                <>
                  <View style={[cardStyle, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                    <View>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted }}>
                        Total Expenses ({filteredExp.length})
                      </Text>
                      <Text style={{ fontSize: 18, fontWeight: '800', color: '#EA580C', marginTop: 2 }}>
                        {formatINR(totalExpPaise)}
                      </Text>
                    </View>
                    {can(['expenses.manage', 'maintenance.manage']) && (
                      <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: '#EA580C', marginBottom: 0, paddingHorizontal: 14, paddingVertical: 10 }]}
                        onPress={() => {
                          setExpModalTarget({
                            _editId: null,
                            category: 'fuel',
                            title: '',
                            amountRupees: '',
                            expenseDate: toYMD(new Date()),
                            notes: '',
                          });
                        }}
                      >
                        <Text style={styles.primaryBtnText}>+ Add Expense</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {filteredExp.length === 0 ? (
                    <View style={[cardStyle, { alignItems: 'center', paddingVertical: 32 }]}>
                      <Ionicons name="wallet-outline" size={34} color={themeColors.textMuted} />
                      <Text style={{ color: themeColors.textMuted, fontSize: fs(14), fontWeight: '700', marginTop: 8 }}>
                        No expenses recorded yet.
                      </Text>
                    </View>
                  ) : (
                    filteredExp.map((ex) => (
                      <TouchableOpacity key={ex._id} activeOpacity={0.8} onPress={() => setDetailExpense(ex)} style={cardStyle}>
                        <View style={styles.rowBetween}>
                          <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1, paddingRight: 8 }]}>
                            {ex.title}
                          </Text>
                          <Text style={{ fontSize: 15, fontWeight: '800', color: '#EA580C' }}>
                            {formatINR(ex.amountPaise)}
                          </Text>
                        </View>
                        <View style={[styles.rowBetween, { marginTop: 4 }]}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flex: 1 }}>
                            <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                              {CAT_LABELS[ex.category] || ex.category} • {formatDate(ex.expenseDate)}
                            </Text>
                            {!!ex.bookingId?.bookingNumber && (
                              <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.primary, backgroundColor: themeColors.primaryLight, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 }}>
                                {ex.bookingId.bookingNumber}
                              </Text>
                            )}
                          </View>
                          {can(['expenses.manage', 'maintenance.manage']) && (
                            <TouchableOpacity
                              onPress={(e) => {
                                e.stopPropagation?.();
                                showConfirm({
                                  title: 'Delete Expense?',
                                  message: `Remove "${ex.title}" (${formatINR(ex.amountPaise)})?`,
                                  confirmText: 'Delete',
                                  danger: true,
                                  onConfirm: async () => {
                                    try {
                                      await api.delete(`/expenses/${ex._id}`);
                                      loadSection('expenses');
                                      onMutated?.();
                                    } catch (err) {
                                      showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete expense', type: 'error' });
                                    }
                                  },
                                });
                              }}
                            >
                              <Ionicons name="trash-outline" size={18} color={themeColors.danger} />
                            </TouchableOpacity>
                          )}
                        </View>
                        {!!ex.notes && (
                          <Text style={{ color: themeColors.textMuted, fontSize: 12, marginTop: 4 }}>{ex.notes}</Text>
                        )}
                      </TouchableOpacity>
                    ))
                  )}
                  {renderLoadMoreBtn(expenses.length)}
                </>
              );
            })()}

            {section === 'calendar' && (() => {
              const isDark = themeMode === 'dark';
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
              const isOpenStatus = (st) => ['active', 'dispatched', 'confirmed'].includes(st);
              const isOverdueBooking = (ev) => isOpenStatus(ev.status) && toDayKey(ev.endDate) < todayKey;
              const isReturnDueOn = (ev, ymd) =>
                isOpenStatus(ev.status) && toDayKey(ev.endDate) === ymd && ymd >= todayKey;
              const monthStartKey = `${calYear}-${String(calMonth).padStart(2, '0')}-01`;
              const monthEndKey = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
              const monthCalendar = calendar.filter((ev) => {
                const s = toDayKey(ev.startDate);
                const e = toDayKey(ev.endDate);
                return s <= monthEndKey && e >= monthStartKey;
              });
              const CAL_COLORS = {
                overdue: { dot: '#DC2626', tint: isDark ? '#450A0A' : '#FEE2E2', text: isDark ? '#FCA5A5' : '#991B1B', pillBg: isDark ? '#7F1D1D' : '#FEE2E2', pillText: isDark ? '#FECACA' : '#B91C1C' },
                returnDue: { dot: '#D97706', tint: isDark ? '#451A03' : '#FEF3C7', text: isDark ? '#FCD34D' : '#92400E', pillBg: isDark ? '#78350F' : '#FEF3C7', pillText: isDark ? '#FDE68A' : '#B45309' },
                active: { dot: '#16A34A', tint: isDark ? '#052E16' : '#DCFCE7', text: isDark ? '#86EFAC' : '#166534', pillBg: isDark ? '#14532D' : '#DCFCE7', pillText: isDark ? '#86EFAC' : '#15803D' },
                confirmed: { dot: '#2563EB', tint: isDark ? '#172554' : '#DBEAFE', text: isDark ? '#93C5FD' : '#1E40AF', pillBg: isDark ? '#1E3A8A' : '#DBEAFE', pillText: isDark ? '#93C5FD' : '#1D4ED8' },
                returned: { dot: '#0F766E', tint: isDark ? '#042F2E' : '#CCFBF1', text: isDark ? '#5EEAD4' : '#115E59', pillBg: isDark ? '#134E4A' : '#CCFBF1', pillText: isDark ? '#5EEAD4' : '#0F766E' },
                completed: { dot: '#64748B', tint: isDark ? '#1E293B' : '#E2E8F0', text: isDark ? '#CBD5E1' : '#334155', pillBg: isDark ? '#334155' : '#E2E8F0', pillText: isDark ? '#E2E8F0' : '#475569' },
                quotation: { dot: '#7C3AED', tint: isDark ? '#2E1065' : '#F3E8FF', text: isDark ? '#D8B4FE' : '#6B21A8', pillBg: isDark ? '#581C87' : '#F3E8FF', pillText: isDark ? '#D8B4FE' : '#7E22CE' },
                cancelled: { dot: '#E11D48', tint: isDark ? '#4C0519' : '#FFE4E6', text: isDark ? '#FDA4AF' : '#9F1239', pillBg: isDark ? '#881337' : '#FFE4E6', pillText: isDark ? '#FECDD3' : '#BE123C' },
              };
              const getStatusStyle = (st) => {
                if (st === 'active' || st === 'dispatched') return CAL_COLORS.active;
                if (st === 'confirmed') return CAL_COLORS.confirmed;
                if (st === 'overdue') return CAL_COLORS.overdue;
                if (st === 'return_due') return CAL_COLORS.returnDue;
                if (st === 'returned') return CAL_COLORS.returned;
                if (st === 'completed') return CAL_COLORS.completed;
                if (st === 'quotation') return CAL_COLORS.quotation;
                if (st === 'cancelled') return CAL_COLORS.cancelled;
                return CAL_COLORS.completed;
              };
              const matchFilterKey = (ev, filterKey, refDate = '') => {
                if (filterKey === 'all') return true;
                if (filterKey === 'active') return ['active', 'dispatched'].includes(ev.status);
                if (filterKey === 'overdue') return isOverdueBooking(ev);
                if (filterKey === 'return_due') {
                  return refDate
                    ? isReturnDueOn(ev, refDate)
                    : isOpenStatus(ev.status) &&
                        toDayKey(ev.endDate) >= todayKey &&
                        toDayKey(ev.endDate) >= monthStartKey &&
                        toDayKey(ev.endDate) <= monthEndKey;
                }
                return ev.status === filterKey;
              };
              const filteredCalendar = monthCalendar.filter((ev) => matchFilterKey(ev, calStatusFilter, selectedCalDate));
              const allEventsForDay = (ymd) =>
                monthCalendar.filter((ev) => {
                  const s = toDayKey(ev.startDate);
                  const e = toDayKey(ev.endDate);
                  return ymd >= s && ymd <= e;
                });
              const eventsForDay = (ymd) =>
                allEventsForDay(ymd).filter((ev) => matchFilterKey(ev, calStatusFilter, ymd));
              const scopeEventsForCounts = selectedCalDate
                ? allEventsForDay(selectedCalDate)
                : monthCalendar;
              const dayEvents = selectedCalDate ? eventsForDay(selectedCalDate) : filteredCalendar;
              const calFilters = [
                { key: 'all', label: 'All' },
                { key: 'active', label: 'Active' },
                { key: 'confirmed', label: 'Confirmed' },
                { key: 'return_due', label: 'Return Due' },
                { key: 'overdue', label: 'Overdue' },
                { key: 'returned', label: 'Returned' },
                { key: 'completed', label: 'Completed' },
                { key: 'quotation', label: 'Quotation' },
                { key: 'cancelled', label: 'Cancelled' },
              ];

              return (
                <>
                  <View style={cardStyle}>
                    <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                      <TouchableOpacity
                        onPress={() => {
                          setSelectedCalDate('');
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
                          setSelectedCalDate('');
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
                        const dayBookings = allEventsForDay(ymd);
                        const count = dayBookings.length;
                        const isSel = ymd === selectedCalDate;
                        const isToday = ymd === todayKey;
                        const hasEvents = count > 0;
                        const isPast = ymd < todayKey;
                        const hasOverdue = isPast && dayBookings.some((ev) => isOverdueBooking(ev));
                        const hasReturnDue = !isPast && dayBookings.some((ev) => isReturnDueOn(ev, ymd));
                        const hasActive = dayBookings.some((ev) => ['active', 'dispatched'].includes(ev.status));
                        const hasConfirmed = dayBookings.some((ev) => ev.status === 'confirmed');
                        const hasQuotation = dayBookings.some((ev) => ev.status === 'quotation');
                        const hasDone = dayBookings.some((ev) => ['returned', 'completed'].includes(ev.status));
                        const dayTone = hasOverdue
                          ? CAL_COLORS.overdue
                          : hasReturnDue
                            ? CAL_COLORS.returnDue
                            : hasActive
                              ? CAL_COLORS.active
                              : hasConfirmed
                                ? CAL_COLORS.confirmed
                                : hasQuotation
                                  ? CAL_COLORS.quotation
                                  : hasDone
                                    ? CAL_COLORS.completed
                                    : CAL_COLORS.cancelled;
                        const activeAccent = dayTone.dot;
                        const softTint = dayTone.tint;
                        const softText = dayTone.text;
                        return (
                          <TouchableOpacity
                            key={ymd}
                            onPress={() => {
                              if (isSel) {
                                setSelectedCalDate('');
                              } else {
                                setSelectedCalDate(ymd);
                                if (calStatusFilter !== 'all') {
                                  const matchCount = monthCalendar.filter((ev) => {
                                    const s = toDayKey(ev.startDate);
                                    const e = toDayKey(ev.endDate);
                                    return ymd >= s && ymd <= e && matchFilterKey(ev, calStatusFilter, ymd);
                                  }).length;
                                  if (matchCount === 0) setCalStatusFilter('all');
                                }
                              }
                            }}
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
                                      ? themeColors.primaryLight || (isDark ? '#1E293B' : '#EEF2FF')
                                      : 'transparent',
                                borderWidth: isSel ? 2 : !isSel && (isToday || hasEvents) ? 1.5 : 0,
                                borderColor: isSel ? themeColors.text : hasEvents ? activeAccent : themeColors.primary,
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
                                        ? themeColors.primary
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

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }}>
                      {[
                        { label: 'Active', color: CAL_COLORS.active.dot },
                        { label: 'Confirmed', color: CAL_COLORS.confirmed.dot },
                        { label: 'Return Due', color: CAL_COLORS.returnDue.dot },
                        { label: 'Overdue', color: CAL_COLORS.overdue.dot },
                        { label: 'Done', color: CAL_COLORS.completed.dot },
                        { label: 'Quotation', color: CAL_COLORS.quotation.dot },
                        { label: 'Cancelled', color: CAL_COLORS.cancelled.dot },
                      ].map((lg) => (
                        <View key={lg.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: lg.color }} />
                          <Text style={{ fontSize: 10.5, fontWeight: '700', color: themeColors.textMuted }}>{lg.label}</Text>
                        </View>
                      ))}
                    </View>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {calFilters
                          .map((f) => {
                            const countForChip = scopeEventsForCounts.filter((ev) =>
                              matchFilterKey(ev, f.key, selectedCalDate)
                            ).length;
                            return { ...f, countForChip };
                          })
                          .filter((f) => f.key === 'all' || f.key === calStatusFilter || f.countForChip > 0)
                          .map((f) => {
                          const active = calStatusFilter === f.key;
                          const dayAllForFilter = f.countForChip;
                          const chipColor =
                            f.key === 'all' ? themeColors.primary : getStatusStyle(f.key).dot;
                          return (
                            <TouchableOpacity
                              key={f.key}
                              onPress={() => setCalStatusFilter(f.key)}
                              style={{
                                paddingHorizontal: 11,
                                paddingVertical: 6,
                                borderRadius: 16,
                                borderWidth: 1,
                                backgroundColor: active ? chipColor : themeColors.bg,
                                borderColor: active ? chipColor : themeColors.border,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#fff' : themeColors.text }}>
                                {f.label} ({dayAllForFilter})
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>

                    <View style={[styles.rowBetween, { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border, flexWrap: 'wrap', gap: 6 }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 140 }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted }} numberOfLines={1}>
                          {selectedCalDate
                            ? `${formatDate(selectedCalDate)} (${dayEvents.length})`
                            : `${MONTHS[calMonth - 1]} ${calYear} (${dayEvents.length})`}
                        </Text>
                        {!!selectedCalDate && (
                          <TouchableOpacity
                            onPress={() => setSelectedCalDate('')}
                            style={{
                              paddingHorizontal: 7,
                              paddingVertical: 2,
                              borderRadius: 10,
                              backgroundColor: themeColors.bg,
                              borderWidth: 1,
                              borderColor: themeColors.border,
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: '700', color: themeColors.primary }}>
                              Full Month ×
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        {(!selectedCalDate || selectedCalDate >= todayKey) && (
                          <TouchableOpacity
                            onPress={() => setOpenCalAddBooking(true)}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                              backgroundColor: themeColors.primary,
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: 8,
                            }}
                          >
                            <Ionicons name="add" size={14} color="#fff" />
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#fff' }}>Add Booking</Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          onPress={() => {
                            const now = new Date();
                            setCalMonth(now.getMonth() + 1);
                            setCalYear(now.getFullYear());
                            setSelectedCalDate(todayKey);
                            setCalStatusFilter('all');
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary }}>Today</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  {dayEvents.length === 0 ? (
                    <View style={[cardStyle, { alignItems: 'center', paddingVertical: 24, gap: 8 }]}>
                      <Text style={{ color: themeColors.textMuted, fontWeight: '600', textAlign: 'center' }}>
                        {selectedCalDate
                          ? `No ${calStatusFilter === 'all' ? '' : `${calStatusFilter.replace('_', ' ')} `}bookings on ${formatDate(selectedCalDate)}`
                          : `No ${calStatusFilter === 'all' ? '' : `${calStatusFilter.replace('_', ' ')} `}bookings in ${MONTHS[calMonth - 1]} ${calYear}`}
                      </Text>
                      {!!selectedCalDate && (
                        <TouchableOpacity
                          onPress={() => setSelectedCalDate('')}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 8,
                            backgroundColor: themeColors.primaryLight || themeColors.bg,
                            borderWidth: 1,
                            borderColor: themeColors.primary,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary }}>
                            Show Full {MONTHS[calMonth - 1]}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : (
                    dayEvents.map((ev) => {
                      const evEndKey = toDayKey(ev.endDate);
                      const isOverdueEv = evEndKey < todayKey && isOpenStatus(ev.status);
                      const isReturnDueDay =
                        !isOverdueEv &&
                        isOpenStatus(ev.status) &&
                        ((selectedCalDate && evEndKey === selectedCalDate) ||
                          (!selectedCalDate && (evEndKey === todayKey || calStatusFilter === 'return_due')));
                      const stStyle = getStatusStyle(ev.status);
                      const stripeColor = isOverdueEv
                        ? CAL_COLORS.overdue.dot
                        : isReturnDueDay
                          ? CAL_COLORS.returnDue.dot
                          : stStyle.dot;
                      return (
                        <View
                          key={ev._id}
                          style={[
                            cardStyle,
                            { borderLeftWidth: 4, borderLeftColor: stripeColor },
                          ]}
                        >
                          <View style={[styles.rowBetween, { alignItems: 'flex-start', gap: 8 }]}>
                            <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1 }]}>
                              {ev.bookingNumber} — {ev.customerName}
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 5 }}>
                              {isOverdueEv && (
                                <View
                                  style={{
                                    backgroundColor: CAL_COLORS.overdue.pillBg,
                                    paddingHorizontal: 7,
                                    paddingVertical: 3,
                                    borderRadius: 6,
                                  }}
                                >
                                  <Text style={{ fontSize: 10, fontWeight: '800', color: CAL_COLORS.overdue.pillText }}>
                                    OVERDUE
                                  </Text>
                                </View>
                              )}
                              {isReturnDueDay && (
                                <View
                                  style={{
                                    backgroundColor: CAL_COLORS.returnDue.pillBg,
                                    paddingHorizontal: 7,
                                    paddingVertical: 3,
                                    borderRadius: 6,
                                  }}
                                >
                                  <Text style={{ fontSize: 10, fontWeight: '800', color: CAL_COLORS.returnDue.pillText }}>
                                    RETURN DUE
                                  </Text>
                                </View>
                              )}
                              <View
                                style={{
                                  backgroundColor: stStyle.pillBg,
                                  paddingHorizontal: 8,
                                  paddingVertical: 3,
                                  borderRadius: 6,
                                }}
                              >
                                <Text style={{ fontSize: 10, fontWeight: '800', color: stStyle.pillText, textTransform: 'uppercase' }}>
                                  {ev.status}
                                </Text>
                              </View>
                            </View>
                          </View>
                          <Text style={[styles.itemSub, { color: themeColors.textMuted, marginTop: 4 }]}>
                            {formatDate(ev.startDate)} → {formatDate(ev.endDate)}
                          </Text>
                        </View>
                      );
                    })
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
                        { label: 'Gross Total (Before Discount)', value: formatINR(report.summary?.grossTotalPaise), color: themeColors.textMuted },
                        { label: 'Discounts Given', value: `-${formatINR(report.summary?.discountPaise)}`, color: themeColors.warning },
                        { label: 'Total Billed', value: formatINR(report.summary?.totalRevenuePaise), color: themeColors.text },
                        { label: 'Collected', value: formatINR(report.summary?.collectedPaise), color: themeColors.success },
                        { label: 'Pending Due', value: formatINR(report.summary?.pendingPaise), color: themeColors.warning },
                        { label: 'Damage Charges', value: formatINR(report.summary?.damageChargesPaise), color: themeColors.danger },
                        { label: 'Late Fees', value: formatINR(report.summary?.lateChargesPaise), color: themeColors.danger },
                        { label: 'Booking Staff Charges', value: formatINR(report.summary?.staffChargesPaise), color: themeColors.primary },
                        { label: 'Staff Salaries / Payouts', value: formatINR(report.summary?.staffSalariesPaise), color: themeColors.primary },
                        { label: 'Maintenance Cost', value: formatINR(report.summary?.maintenanceCostPaise), color: themeColors.danger },
                        { label: 'Other Expenses', value: formatINR(Math.max(0, (report.summary?.expensesCostPaise || 0) - (report.summary?.staffChargesPaise || 0))), color: '#EA580C' },
                        {
                          label: 'Net Profit (Collected - Maint - Staff - Exp)',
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
                            {row.bookings} booking(s) • Collected: {formatINR(row.collectedPaise)} • Maint: {formatINR(row.maintenancePaise)} • Staff: {formatINR(row.staffPaise || 0)} • Expenses: {formatINR(row.expensesPaise || 0)} • Salary: {formatINR(row.salaryPaise || 0)}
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
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={[styles.itemTitle, { color: themeColors.text }]}>{eq.name}</Text>
                            <Text style={{ fontSize: 11, color: themeColors.textMuted, marginTop: 2 }}>
                              {eq.bookings} booking(s) ({eq.completedBookings ?? 0} done, {eq.activeBookings ?? 0} active) • {eq.totalQuantity ?? eq.bookings} qty • {eq.totalDuration ?? 0} {eq.rentalUnit || 'unit'}(s)
                            </Text>
                          </View>
                          <Text style={[styles.itemTitle, { color: (eq.netProfitPaise ?? eq.revenuePaise) >= 0 ? themeColors.success : themeColors.danger }]}>
                            Net: {formatINR(eq.netProfitPaise ?? eq.revenuePaise)}
                          </Text>
                        </View>
                        <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border, gap: 4 }}>
                          <View style={styles.rowBetween}>
                            <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                              Gross: <Text style={{ color: themeColors.text, fontWeight: '700' }}>{formatINR(eq.grossRevenuePaise ?? eq.revenuePaise)}</Text>
                            </Text>
                            <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                              Discount: <Text style={{ color: themeColors.warning, fontWeight: '700' }}>-{formatINR(eq.discountPaise || 0)}</Text>
                            </Text>
                          </View>
                          <View style={styles.rowBetween}>
                            <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                              Billed: <Text style={{ color: themeColors.text, fontWeight: '700' }}>{formatINR(eq.revenuePaise)}</Text>
                            </Text>
                            <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                              Collected: <Text style={{ color: themeColors.success, fontWeight: '700' }}>{formatINR(eq.collectedPaise ?? eq.revenuePaise)}</Text>
                            </Text>
                          </View>
                          <View style={styles.rowBetween}>
                            <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                              Pending: <Text style={{ color: (eq.pendingPaise || 0) > 0 ? themeColors.warning : themeColors.textMuted, fontWeight: '700' }}>{formatINR(eq.pendingPaise || 0)}</Text>
                            </Text>
                            <Text style={{ fontSize: 12, color: themeColors.textMuted }}>
                              Maint: <Text style={{ color: (eq.maintenanceCostPaise || 0) > 0 ? themeColors.danger : themeColors.textMuted, fontWeight: '700' }}>-{formatINR(eq.maintenanceCostPaise || 0)}</Text>
                            </Text>
                          </View>
                        </View>
                      </View>
                    ))
                  )
                )}
              </>
            )}

            {section === 'team' && (
              <>
                {(can('employees.manage') || can('roles.manage')) && (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {can('employees.manage') && (
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary }]}
                        onPress={() => {
                          setStaffModalTarget({
                            _editId: null,
                            name: '',
                            phone: '',
                            email: '',
                            password: '',
                            canLogin: true,
                            excludeFromBookingStaff: false,
                            roleIds: [],
                            branchIds: [],
                          });
                        }}
                      >
                        <Text style={styles.primaryBtnText}>+ Add Staff</Text>
                      </TouchableOpacity>
                    )}
                    {can('roles.manage') && (
                      <TouchableOpacity
                        style={[
                          styles.primaryBtn,
                          {
                            flex: 1,
                            backgroundColor: !subscriptionExpired ? themeColors.secondary : themeColors.card,
                            borderWidth: !subscriptionExpired ? 0 : 1,
                            borderColor: themeColors.border,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                          },
                        ]}
                        onPress={() =>
                          guardRolesFeature(() => {
                            setRoleModalTarget({
                              _editId: null,
                              name: '',
                              permissionKeys: ['dashboard.view', 'bookings.view', 'bookings.create', 'dispatch.manage', 'returns.manage', 'customers.view'],
                            });
                          })
                        }
                      >
                        {subscriptionExpired && (
                          <Ionicons name="lock-closed" size={14} color={themeColors.textMuted} />
                        )}
                        <Text
                          style={[
                            styles.primaryBtnText,
                            subscriptionExpired && { color: themeColors.textMuted },
                          ]}
                        >
                          + Create Role
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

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
                  ) : filteredEmp.map((m) => {
                    const isInactive = m.status === 'inactive' || m.status === 'suspended';
                    const isSelf = String(m.userId?._id || m.userId) === String(user?._id || user?.id);
                    const hasLogin = m.canLogin !== false;
                    const isLoginCapable = hasLogin || (m.roleIds || []).length > 0 || Boolean(m.userId?.email);
                    return (
                      <TouchableOpacity key={m._id} activeOpacity={0.85} onPress={() => openStaffDetail(m)} style={[cardStyle, isInactive && { opacity: 0.78 }]}>
                        <View style={styles.rowBetween}>
                          <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1, paddingRight: 8 }]}>
                            {m.userId?.name || 'Staff'}{isSelf ? ' (You)' : ''}
                          </Text>
                          <Text style={[styles.badge, { color: isInactive ? themeColors.danger : m.isOwner ? themeColors.success : m.canLogin === false ? themeColors.warning : themeColors.primary }]}>
                            {isInactive
                              ? 'INACTIVE'
                              : m.isOwner
                                ? 'OWNER (PROTECTED)'
                                : m.canLogin === false
                                  ? 'FIELD STAFF (NO LOGIN)'
                                  : (m.roleIds || []).filter(Boolean).map((r) => r?.name).filter(Boolean).join(', ') || 'NO ROLE'}
                          </Text>
                        </View>
                        <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                          {m.userId?.phone} • Status:{' '}
                          <Text style={{ color: isInactive ? themeColors.danger : '#16A34A', fontWeight: '700' }}>
                            {isInactive ? 'Inactive' : 'Active'}
                          </Text>
                          {(m.branchIds || []).filter(Boolean).length > 0 ? ` • ${m.branchIds.filter(Boolean).map((b) => b?.name).filter(Boolean).join(', ')}` : ''}
                        </Text>
                        {!m.isOwner && can('employees.manage') && (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                            <TouchableOpacity
                              disabled={isSelf}
                              style={[
                                styles.smallBtn,
                                {
                                  backgroundColor: isInactive ? '#16A34A' : '#D97706',
                                  opacity: isSelf ? 0.45 : 1,
                                },
                              ]}
                              onPress={(e) => {
                                e.stopPropagation?.();
                                if (isSelf) return;
                                const nextStatus = isInactive ? 'active' : 'inactive';
                                showConfirm({
                                  title: isInactive ? 'Mark Staff Active?' : 'Mark Staff Inactive?',
                                  message: isInactive
                                    ? `Mark ${m.userId?.name || 'this staff member'} as Active so they can be assigned to bookings again?`
                                    : `Mark ${m.userId?.name || 'this staff member'} as Inactive (e.g. on leave)? They will be disabled in booking charges.`,
                                  confirmText: isInactive ? 'Active' : 'Inactive',
                                  danger: !isInactive,
                                  onConfirm: async () => {
                                    try {
                                      await api.patch(`/employees/${m._id}`, { status: nextStatus });
                                      loadSection('team');
                                    } catch (err) {
                                      showAlert({ title: 'Update Failed', message: err.response?.data?.error || 'Could not update staff status', type: 'error' });
                                    }
                                  },
                                });
                              }}
                            >
                              <Text style={styles.smallBtnText}>
                                {isSelf ? 'You (Active)' : isInactive ? 'Active' : 'Inactive'}
                              </Text>
                            </TouchableOpacity>
                            {isLoginCapable && (
                              <TouchableOpacity
                                disabled={isSelf}
                                style={[
                                  styles.smallBtn,
                                  {
                                    backgroundColor: hasLogin ? '#64748B' : '#0284C7',
                                    opacity: isSelf ? 0.45 : 1,
                                  },
                                ]}
                                onPress={(e) => {
                                  e.stopPropagation?.();
                                  if (isSelf) return;
                                  showConfirm({
                                    title: hasLogin ? 'Stop App Login?' : 'Allow App Login?',
                                    message: hasLogin
                                      ? `Stop ${m.userId?.name || 'this user'} from logging into the app?`
                                      : `Allow ${m.userId?.name || 'this user'} to log into the app?`,
                                    confirmText: hasLogin ? 'Stop Login' : 'Allow Login',
                                    danger: hasLogin,
                                    onConfirm: async () => {
                                      try {
                                        await api.patch(`/employees/${m._id}`, { canLogin: !hasLogin });
                                        loadSection('team');
                                      } catch (err) {
                                        showAlert({ title: 'Update Failed', message: err.response?.data?.error || 'Could not update login access', type: 'error' });
                                      }
                                    },
                                  });
                                }}
                              >
                                <Text style={styles.smallBtnText}>
                                  {hasLogin ? 'Stop Login' : 'Allow Login'}
                                </Text>
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity
                              style={[styles.smallBtn, { backgroundColor: themeColors.primary }]}
                              onPress={(e) => {
                                e.stopPropagation?.();
                                setStaffModalTarget({
                                  _editId: m._id,
                                  name: m.userId?.name || '',
                                  phone: m.userId?.phone || '',
                                  email: m.userId?.email || '',
                                  password: '',
                                  canLogin: m.canLogin !== false,
                                  excludeFromBookingStaff: !!m.excludeFromBookingStaff,
                                  roleIds: (m.roleIds || []).filter(Boolean).map((r) => r?._id || r),
                                  branchIds: (m.branchIds || []).filter(Boolean).map((b) => b?._id || b),
                                });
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
                                    try {
                                      await api.delete(`/employees/${m._id}`);
                                      loadSection('team');
                                    } catch (err) {
                                      showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete staff', type: 'error' });
                                    }
                                  },
                                });
                              }}
                            >
                              <Text style={styles.smallBtnText}>Delete</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  });
                })()}

                {teamTab === 'roles' && (roles.length === 0 ? (
                  <View style={[cardStyle, { alignItems: 'center', paddingVertical: 24 }]}>
                    <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>No roles created yet.</Text>
                  </View>
                ) : roles.map((r) => (
                  <TouchableOpacity
                    key={r._id}
                    activeOpacity={0.8}
                    onPress={() => setDetailRole(r)}
                    style={cardStyle}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1 }]}>{r.name}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted }}>
                          {(r.permissionKeys || []).length} permissions
                        </Text>
                        <Ionicons name="chevron-forward" size={16} color={themeColors.textMuted} />
                      </View>
                    </View>
                    {can('roles.manage') && (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: !subscriptionExpired ? themeColors.primary : themeColors.textMuted, flexDirection: 'row', alignItems: 'center', gap: 4 }]}
                          onPress={(e) => {
                            e.stopPropagation?.();
                            guardRolesFeature(() => {
                              setRoleModalTarget({
                                _editId: r._id,
                                name: r.name,
                                permissionKeys: r.permissionKeys || [],
                              });
                            });
                          }}
                        >
                          {subscriptionExpired && <Ionicons name="lock-closed" size={11} color="#fff" />}
                          <Text style={styles.smallBtnText}>Edit Role</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: themeColors.danger }]}
                          onPress={(e) => {
                            e.stopPropagation?.();
                            showConfirm({
                              title: 'Delete Role?',
                              message: `Delete "${r.name}"? Staff with this role will lose these permissions.`,
                              confirmText: 'Delete',
                              danger: true,
                              onConfirm: async () => {
                                try {
                                  await api.delete(`/roles/${r._id}`);
                                  loadSection('team');
                                } catch (err) {
                                  showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete role', type: 'error' });
                                }
                              },
                            });
                          }}
                        >
                          <Text style={styles.smallBtnText}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </TouchableOpacity>
                )))}
                {teamTab === 'staff' && renderLoadMoreBtn(employees.length)}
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
                  {can(['branches.manage', 'settings.manage']) && (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                      onPress={() => {
                        setBranchModalTarget({ _editId: null, name: '', town: '', phone: '', staffIds: [] });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>{t.addBranch}</Text>
                    </TouchableOpacity>
                  )}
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
                      {can(['branches.manage', 'settings.manage']) && (
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                          <TouchableOpacity
                            style={[styles.smallBtn, { backgroundColor: themeColors.primary }]}
                            onPress={(e) => {
                              e.stopPropagation?.();
                              const assignedIds = employeesLoadedForBranch
                                ? employees
                                  .filter((m) => !m.isOwner && (m.branchIds || []).some((b) => b && String(b?._id || b) === String(br?._id)))
                                  .map((m) => m._id)
                                : [];
                              setBranchModalTarget({
                                _editId: br._id,
                                name: br.name || '',
                                town: br.town || '',
                                phone: br.phone || '',
                                staffIds: assignedIds,
                              });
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
                                  try {
                                    await api.delete(`/branches/${br._id}`);
                                    loadSection('branches');
                                  } catch (err) {
                                    showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete branch', type: 'error' });
                                  }
                                },
                              });
                            }}
                          >
                            <Text style={styles.smallBtnText}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      )}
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
                  {can(['support.manage', 'support.view', 'settings.view']) && (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                      onPress={() => {
                        setOpenTicket(true);
                      }}
                    >
                      <Text style={styles.primaryBtnText}>{t.raiseTicket}</Text>
                    </TouchableOpacity>
                  )}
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
                  {renderLoadMoreBtn(tickets.length)}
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
                      const usage = subData.usage || { equipmentCount: 0, assetCount: 0, branchCount: 0, staffCount: 0 };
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
                              {sub?.billingCycle === 'trial'
                                ? 'Free Trial'
                                : `${formatINR(sub?.amountPaise)} / ${sub?.billingCycle === 'annual' ? 'year' : 'month'}`}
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
                              { label: 'Serialized Units', used: usage.assetCount ?? 0, max: ent.maxAssets ?? sub?.planId?.limits?.maxAssets ?? 25 },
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
                            {(st === 'EXPIRED' || st === 'EXPIRING' || st === 'CANCELLED' || daysLeft <= 3) && sub?.planId && (
                              <TouchableOpacity
                                style={[styles.smallBtn, { backgroundColor: themeColors.success }]}
                                onPress={() => {
                                  if (sub.billingCycle === 'annual' || sub.billingCycle === 'monthly') {
                                    setSubBillingCycle(sub.billingCycle);
                                  }
                                  handleChangePlan(sub.planId, 'Renew');
                                }}
                              >
                                <Text style={styles.smallBtnText}>Renew Plan</Text>
                              </TouchableOpacity>
                            )}
                            {!['cancelled', 'expired'].includes(sub?.status) && (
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
                                `${p.limits?.maxAssets ?? 25} units`,
                                `${p.limits?.maxStaff ?? 3} staff`,
                                `${p.limits?.maxBranches ?? 1} ${Number(p.limits?.maxBranches ?? 1) === 1 ? 'branch' : 'branches'}`,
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
                            : st === 'rejected' || st === 'failed'
                              ? themeColors.danger
                              : st === 'processing'
                                ? themeColors.primary
                                : themeColors.warning;
                        const amtLabel = isRefund
                          ? `${st === 'refunded' ? 'Refunded' : st === 'rejected' ? 'Rejected' : 'Refund'}: ${formatINR(pay.amountPaise)}`
                          : st === 'failed'
                            ? `Failed: ${formatINR(pay.amountPaise)}`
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
            {section === 'guide' && (
              <>
                <View style={[cardStyle, { borderLeftWidth: 4, borderLeftColor: themeColors.primary }]}>
                  <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: fs(16) }]}>
                    {lang === 'ta'
                      ? 'RentFlow விரைவு வழிகாட்டி'
                      : lang === 'ml'
                        ? 'RentFlow ക്വിക്ക് ഗൈഡ്'
                        : 'RentFlow Quick Guide'}
                  </Text>
                  <Text style={{ color: themeColors.textMuted, fontSize: fs(13), marginTop: 2 }}>
                    {lang === 'ta'
                      ? 'உங்கள் வாடகை தொழிலை எளிதாக நடத்த 6 படிகள்:'
                      : lang === 'ml'
                        ? 'നിങ്ങളുടെ വാടക ബിസിനസ്സ് എളുപ്പത്തിൽ നടത്താൻ 6 വഴികൾ:'
                        : 'Follow these 6 simple steps to run your rental business:'}
                  </Text>
                </View>

                {(lang === 'ta'
                  ? [
                    { step: '1', icon: 'business', color: '#F59E0B', title: 'கிளைகள் & பணியாளர்கள் (விருப்பம்)', desc: 'பல கிளைகள் அல்லது பணியாளர்கள் இருந்தால், முதலில் More → Branches-இல் கிளைகளையும் Team & Staff-இல் ஊழியர்களையும் சேர்க்கவும்.' },
                    { step: '2', icon: 'construct', color: '#4F46E5', title: 'இயந்திரம் / பொருள் சேர்க்கவும்', desc: 'Equipment பகுதியில் Individual Unit (JCB, ஜெனரேட்டர்) அல்லது Bulk Quantity (நாற்காலி, சாரக்கட்டு) என வாடகை விலை மற்றும் கிளையுடன் சேர்க்கவும்.' },
                    { step: '3', icon: 'add-circle', color: '#0D9488', title: '20 நொடியில் முன்பதிவு', desc: 'Home அல்லது Bookings-இல் + New Booking அழுத்தி வாடிக்கையாளர், பொருள், தேதி, முன்பணம் கொடுத்து பதிவு செய்யவும்.' },
                    { step: '4', icon: 'swap-horizontal', color: '#D97706', title: 'அனுப்பு, கூடுதல் கட்டணம் & திரும்பப் பெறு', desc: 'பொருள் செல்லும்போது Dispatch, கூடுதல் பெட்ரோல்/பேட்டாவுக்கு + Add Charge, திரும்பும்போது Return (பகுதி எண்ணிக்கையும்) பதிவு செய்யலாம்.' },
                    { step: '5', icon: 'receipt', color: '#2563EB', title: 'PDF பில், பராமரிப்பு & லாபம்', desc: 'PDF Invoice முன்னோட்டம் பார்த்து WhatsApp-இல் பகிரலாம். Calendar (சிவப்பு = கடந்தவை, பச்சை = இன்று/எதிர்காலம்), Maintenance & Reports-இல் நிகர லாபம் பார்க்கலாம்.' },
                    { step: '6', icon: 'settings', color: '#7C3AED', title: 'மொழி, தீம் & எழுத்து அளவு', desc: 'My Settings-இல் தமிழ் / മലയാളം / English, Dark Mode மற்றும் எழுத்து அளவை (Small முதல் XL வரை) மாற்றலாம்.' },
                  ]
                  : lang === 'ml'
                    ? [
                      { step: '1', icon: 'business', color: '#F59E0B', title: 'ശാഖകളും സ്റ്റാഫും (ആവശ്യമെങ്കിൽ)', desc: 'ഒന്നിലധികം ശാഖകളോ സ്റ്റാഫോ ഉണ്ടെങ്കിൽ, ആദ്യം More → Branches-ൽ ശാഖകളും Team & Staff-ൽ ജീവനക്കാരെയും ചേർക്കുക.' },
                      { step: '2', icon: 'construct', color: '#4F46E5', title: 'ഉപകരണങ്ങൾ ചേർക്കുക', desc: 'Equipment ടാബിൽ Individual Unit (JCB, ജനറേറ്റർ) അല്ലെങ്കിൽ Bulk Quantity (കസേരകൾ, സ്കഫോൾഡിംഗ്) വാടക നിരക്കും ശാഖയും നൽകി ചേർക്കുക.' },
                      { step: '3', icon: 'add-circle', color: '#0D9488', title: '20 സെക്കൻഡിൽ ബുക്കിംഗ്', desc: 'Home അല്ലെങ്കിൽ Bookings-ൽ + New Booking അമർത്തി ഉപഭോക്താവ്, ഉപകരണം, തീയതി, അഡ്വാൻസ് എന്നിവ നൽകി സേവ് ചെയ്യുക.' },
                      { step: '4', icon: 'swap-horizontal', color: '#D97706', title: 'ഡിസ്പാച്ച്, അധിക ചാർജ് & റിട്ടേൺ', desc: 'സാധനങ്ങൾ അയക്കുമ്പോൾ Dispatch, പെട്രോൾ/ബത്തയ്ക്ക് + Add Charge, തിരികെ വരുമ്പോൾ Return (ഭാഗിക എണ്ണവും) രേഖപ്പെടുത്താം.' },
                      { step: '5', icon: 'receipt', color: '#2563EB', title: 'PDF ബിൽ, മെയിന്റനൻസ് & ലാഭം', desc: 'PDF ബിൽ പ്രിവ്യൂ കണ്ട് WhatsApp വഴി അയക്കാം. Calendar (ചുവപ്പ് = കഴിഞ്ഞവ, പച്ച = ഇന്ന്/ഭാവി), Maintenance, Reports-ൽ ആകെ ലാഭം കാണാം.' },
                      { step: '6', icon: 'settings', color: '#7C3AED', title: 'ഭാഷ, തീം & ഫോണ്ട് വലുപ്പം', desc: 'My Settings-ൽ മലയാളം / தமிழ் / English, Dark Mode, ഫോണ്ട് വലുപ്പം (Small മുതൽ XL വരെ) മാറ്റാം.' },
                    ]
                    : [
                      { step: '1', icon: 'business', color: '#F59E0B', title: 'Setup Branches & Staff (If Multiple)', desc: 'If you have multiple yards or staff, start in More → Branches & Team & Staff so you can assign equipment and roles right away.' },
                      { step: '2', icon: 'construct', color: '#4F46E5', title: 'Add Equipment & Stock', desc: 'Go to Equipment tab -> tap + Add. Choose Individual Unit (JCB, Generator) or Bulk Quantity (Chairs, Scaffolding) with rates and branch.' },
                      { step: '3', icon: 'add-circle', color: '#0D9488', title: 'Create Booking in 20 Seconds', desc: 'Tap New Booking on Home or Bookings -> pick Customer, Equipment & Dates -> set Deposit & Advance -> Confirm or save as Quote.' },
                      { step: '4', icon: 'swap-horizontal', color: '#D97706', title: 'Dispatch, Extra Charges & Partial Returns', desc: 'Tap Dispatch when items leave (log meter & fuel), add Petrol/Spares via + Add Charge, and tap Return (supports partial quantity returns!).' },
                      { step: '5', icon: 'receipt', color: '#2563EB', title: 'PDF Invoices, Calendar & Net Profit', desc: 'Preview PDF Invoices before sharing on WhatsApp. Check Calendar (Red = past, Green = today/upcoming), Maintenance, and Net Profit in Reports.' },
                      { step: '6', icon: 'settings', color: '#7C3AED', title: 'Language, Theme & Font Size', desc: 'Open My Settings to switch between English, தமிழ், and മലയാളം, toggle Dark Mode, or adjust App Font Size (Small to XL).' },
                    ]
                ).map((g) => (
                  <View key={g.step} style={cardStyle}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                      <View
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 15,
                          backgroundColor: `${g.color}18`,
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                      >
                        <Ionicons name={g.icon} size={16} color={g.color} />
                      </View>
                      <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: fs(15), marginBottom: 0, flex: 1 }]}>
                        {g.step}. {g.title}
                      </Text>
                    </View>
                    <Text style={{ color: themeColors.textMuted, fontSize: fs(13), lineHeight: fs(19) }}>
                      {g.desc}
                    </Text>
                  </View>
                ))}
              </>
            )}
            {section === 'settings' && (
              <>
                {can('settings.manage') && (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => {
                      setOpenBizEdit(true);
                    }}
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
                    <View style={styles.rowBetween}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        <Ionicons name="business-outline" size={20} color={themeColors.primary} />
                        <Text style={[styles.menuText, { color: themeColors.text, marginLeft: 0, fontSize: fs(14) }]}>
                          Company Details
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={{ color: themeColors.primary, fontWeight: '700', fontSize: fs(12) }}>
                          Edit
                        </Text>
                        <Ionicons name="create-outline" size={16} color={themeColors.primary} />
                      </View>
                    </View>
                    <Text style={{ color: themeColors.textMuted, fontSize: fs(12), marginTop: 6 }}>
                      {business?.name || 'Company Name'} • {business?.phone || 'Phone not set'}
                    </Text>
                    {(business?.town || business?.gstin) ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: fs(11), marginTop: 2 }}>
                        {[business?.town, business?.gstin ? `GSTIN: ${business.gstin}` : ''].filter(Boolean).join(' • ')}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    setOpenChangePw(true);
                  }}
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
                  <View style={styles.rowBetween}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Ionicons name="lock-closed-outline" size={20} color={themeColors.primary} />
                      <View>
                        <Text style={[styles.menuText, { color: themeColors.text, marginLeft: 0, fontSize: fs(14) }]}>
                          Change Password
                        </Text>
                        <Text style={{ color: themeColors.textMuted, fontSize: fs(11), marginTop: 1 }}>
                          Update your login password
                        </Text>
                      </View>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={themeColors.textMuted} />
                  </View>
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
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <Ionicons name="shield-checkmark-outline" size={20} color={themeColors.primary} />
                    <Text style={[styles.menuText, { color: themeColors.text, marginLeft: 0, fontSize: fs(14) }]}>
                      Legal & Account
                    </Text>
                  </View>
                  {[
                    { label: 'Privacy Policy', url: 'https://rentflow-site.onrender.com/privacy-policy.html' },
                    { label: 'Terms & Conditions', url: 'https://rentflow-site.onrender.com/terms.html' },
                    { label: 'Refund Policy', url: 'https://rentflow-site.onrender.com/refund-policy.html' },
                    { label: 'Request Account Deletion', url: 'https://rentflow-site.onrender.com/account-deletion.html', danger: true },
                  ].map((item, idx, arr) => (
                    <TouchableOpacity
                      key={item.label}
                      onPress={() => Linking.openURL(item.url).catch(() => {})}
                      style={[
                        styles.rowBetween,
                        {
                          paddingVertical: 11,
                          borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                          borderBottomColor: themeColors.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: fs(13), fontWeight: '700', color: item.danger ? themeColors.danger : themeColors.text }}>
                        {item.label}
                      </Text>
                      <Ionicons name="open-outline" size={16} color={item.danger ? themeColors.danger : themeColors.textMuted} />
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
          </ScrollView>
        )}

        {/* Expense Detail Modal */}
        <Modal visible={!!detailExpense} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailExpense(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Expense Details</Text>
              <TouchableOpacity onPress={() => setDetailExpense(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailExpense && (() => {
              const CAT_LABELS = {
                fuel: 'Fuel / Petrol',
                staff: 'Staff Payout',
                transport: 'Transport',
                food: 'Food',
                spares: 'Spare Parts',
                shop: 'Shop / EB',
                other: 'Other',
              };
              return (
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                  <View style={cardStyle}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#EA580C' }}>
                      {(CAT_LABELS[detailExpense.category] || detailExpense.category).toUpperCase()}
                    </Text>
                    <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: 18, marginTop: 4 }]}>
                      {detailExpense.title}
                    </Text>
                    <Text style={{ fontSize: 22, fontWeight: '800', color: '#EA580C', marginTop: 6, marginBottom: 12 }}>
                      {formatINR(detailExpense.amountPaise)}
                    </Text>
                    {[
                      { label: 'Expense Date', value: formatDate(detailExpense.expenseDate) },
                      ...(detailExpense.bookingId?.bookingNumber
                        ? [{
                          label: 'Linked Booking',
                          value: `${detailExpense.bookingId.bookingNumber}${detailExpense.bookingId.customerName ? ` — ${detailExpense.bookingId.customerName}` : ''}`,
                        }]
                        : []),
                      ...(detailExpense.notes ? [{ label: 'Notes', value: detailExpense.notes }] : []),
                    ].map((r, idx, arr) => (
                      <View
                        key={r.label}
                        style={[
                          styles.rowBetween,
                          {
                            paddingVertical: 8,
                            borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                            borderBottomColor: themeColors.border,
                            alignItems: 'flex-start',
                          },
                        ]}
                      >
                        <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                        <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700', textAlign: 'right', flex: 1, marginLeft: 12 }}>
                          {r.value}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {can(['expenses.manage', 'maintenance.manage']) && (
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                        onPress={() => {
                          const d = detailExpense.expenseDate ? new Date(detailExpense.expenseDate) : new Date();
                          const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                          setDetailExpense(null);
                          setExpModalTarget({
                            _editId: detailExpense._id,
                            category: detailExpense.category || 'fuel',
                            title: detailExpense.title || '',
                            amountRupees: (detailExpense.amountPaise || 0) > 0 ? String(Number((detailExpense.amountPaise / 100).toFixed(2))) : '',
                            expenseDate: ymd,
                            notes: detailExpense.notes || '',
                          });
                        }}
                      >
                        <Text style={styles.primaryBtnText}>Edit Expense</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.danger, marginBottom: 0 }]}
                        onPress={() => {
                          const expId = detailExpense._id;
                          const expTitle = detailExpense.title;
                          showConfirm({
                            title: 'Delete Expense?',
                            message: `Remove "${expTitle}"?`,
                            confirmText: 'Delete',
                            danger: true,
                            onConfirm: async () => {
                              try {
                                await api.delete(`/expenses/${expId}`);
                                setDetailExpense(null);
                                loadSection('expenses');
                                onMutated?.();
                              } catch (err) {
                                showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete expense', type: 'error' });
                              }
                            },
                          });
                        }}
                      >
                        <Text style={styles.primaryBtnText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </ScrollView>
              );
            })()}
          </View>
        </Modal>

        <ExpenseFormModal
          initialExpense={expModalTarget}
          onClose={() => setExpModalTarget(null)}
          onSaved={() => {
            loadSection('expenses');
            onMutated?.();
          }}
          showAlert={showAlert}
          themeColors={themeColors}
        />

        <BusinessEditModal
          visible={openBizEdit}
          business={business}
          user={user}
          isOwner={isOwner}
          setBusiness={setBusiness}
          setUser={setUser}
          onClose={() => setOpenBizEdit(false)}
          showAlert={showAlert}
          themeColors={themeColors}
        />

        <ChangePasswordModal
          visible={openChangePw}
          onClose={() => setOpenChangePw(false)}
          showAlert={showAlert}
          themeColors={themeColors}
        />

        {/* Invoice Details Modal */}
        <Modal visible={!!detailInvoice} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailInvoice(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Invoice Details</Text>
              <TouchableOpacity onPress={() => setDetailInvoice(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailInvoice && (() => {
              const inv = detailInvoice;
              const bkObj = inv.bookingId && typeof inv.bookingId === 'object' ? inv.bookingId : {};
              const shareBk = {
                ...bkObj,
                bookingNumber: bkObj.bookingNumber || inv.invoiceNumber,
                customerName: inv.customerName || bkObj.customerName || '',
                customerPhone: inv.customerPhone || bkObj.customerPhone || '',
                customerId: inv.customerId,
                startDate: bkObj.startDate || inv.issueDate || inv.createdAt,
                endDate: bkObj.endDate || inv.dueDate || inv.issueDate || inv.createdAt,
                items: bkObj.items || [],
                pricing: bkObj.pricing || {
                  rentalSubtotalPaise: inv.subtotalPaise || 0,
                  deliveryChargePaise: 0,
                  discountPaise: inv.discountPaise || 0,
                  taxPaise: inv.taxPaise || 0,
                  totalAmountPaise: inv.totalPaise || 0,
                  paidAmountPaise: inv.paidPaise || 0,
                  balancePaise: inv.balancePaise || 0,
                },
              };
              const isDark = themeMode === 'dark';
              const stColors =
                inv.status === 'paid'
                  ? { bg: isDark ? '#14532D' : '#DCFCE7', text: isDark ? '#86EFAC' : '#15803D' }
                  : inv.status === 'partial'
                    ? { bg: isDark ? '#78350F' : '#FEF3C7', text: isDark ? '#FDE68A' : '#B45309' }
                    : inv.status === 'cancelled'
                      ? { bg: isDark ? '#881337' : '#FFE4E6', text: isDark ? '#FECDD3' : '#BE123C' }
                      : { bg: isDark ? '#7F1D1D' : '#FEE2E2', text: isDark ? '#FECACA' : '#B91C1C' };
              const ownerNoWa = user?.isWhatsappNumber === false;
              const custNoWa =
                Boolean(String(inv.customerPhone || '').trim()) &&
                inv.customerId?.isWhatsappNumber === false;
              const canWa = !ownerNoWa && !custNoWa;
              const canSendEmail = Boolean(
                String(user?.email || '').trim() ||
                String(business?.email || '').trim() ||
                String(inv.customerId?.email || '').trim()
              );
              const busy = invBusyId === inv._id;
              return (
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                  <View style={cardStyle}>
                    <View style={[styles.rowBetween, { marginBottom: 6 }]}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: fs(18) }]}>
                          {inv.invoiceNumber}
                        </Text>
                        {!!bkObj.bookingNumber && (
                          <Text style={{ fontSize: fs(12), color: themeColors.textMuted, marginTop: 2 }}>
                            Booking: {bkObj.bookingNumber}
                          </Text>
                        )}
                      </View>
                      <View style={{ backgroundColor: stColors.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: stColors.text, textTransform: 'uppercase' }}>
                          {inv.status}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: fs(12), color: themeColors.textMuted }}>
                      Issued: {formatDate(inv.issueDate || inv.createdAt)}
                      {inv.dueDate ? `  •  Due: ${formatDate(inv.dueDate)}` : ''}
                    </Text>
                  </View>

                  <View style={cardStyle}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: themeColors.textMuted, marginBottom: 6 }}>
                      CUSTOMER
                    </Text>
                    <Text style={[styles.itemTitle, { color: themeColors.text }]}>
                      {inv.customerName || '-'}
                    </Text>
                    <Text style={{ fontSize: fs(13), color: themeColors.textMuted, marginTop: 2 }}>
                      {inv.customerPhone || 'No mobile number'}
                      {custNoWa ? '  •  No WhatsApp' : ''}
                    </Text>
                    {!!inv.customerId?.email && (
                      <Text style={{ fontSize: fs(12), color: themeColors.textMuted, marginTop: 2 }}>
                        {inv.customerId.email}
                      </Text>
                    )}
                    {(bkObj.startDate || bkObj.endDate) && (
                      <Text style={{ fontSize: fs(12), color: themeColors.primary, fontWeight: '700', marginTop: 6 }}>
                        Rental Period: {formatDate(bkObj.startDate)} → {formatDate(bkObj.endDate)}
                      </Text>
                    )}
                  </View>

                  {(bkObj.items || []).length > 0 && (
                    <View style={cardStyle}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                        ITEMS ({bkObj.items.length})
                      </Text>
                      {(bkObj.items || []).map((it, idx) => (
                        <View
                          key={`${it.equipmentId || idx}-${idx}`}
                          style={[
                            styles.rowBetween,
                            {
                              paddingVertical: 7,
                              borderBottomWidth: idx < bkObj.items.length - 1 ? 1 : 0,
                              borderBottomColor: themeColors.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={{ fontSize: fs(13), fontWeight: '700', color: themeColors.text }}>
                              {it.equipmentName}{it.assetCode ? ` (${it.assetCode})` : ''}
                            </Text>
                            <Text style={{ fontSize: fs(11), color: themeColors.textMuted, marginTop: 1 }}>
                              Qty {it.quantity} •{' '}
                              {it.rentalUnit === 'fixed'
                                ? 'Load / Fixed'
                                : `${it.duration} ${it.rentalUnit}${it.duration > 1 ? 's' : ''}`}{' '}
                              × {formatINR(it.unitRatePaise)}
                            </Text>
                          </View>
                          <Text style={{ fontSize: fs(13), fontWeight: '800', color: themeColors.text }}>
                            {formatINR(it.lineTotalPaise)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <View style={cardStyle}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: themeColors.textMuted, marginBottom: 8 }}>
                      BILL BREAKDOWN
                    </Text>
                    {(() => {
                      const invSettlement = computeBookingSettlement(shareBk);
                      const showDepBlock =
                        invSettlement.depositCollectedPaise > 0 ||
                        invSettlement.depositDeductedPaise > 0 ||
                        invSettlement.depositRefundedPaise > 0 ||
                        invSettlement.totalRefundedPaise > 0;
                      return [
                        { label: 'Rental Subtotal', value: formatINR(inv.subtotalPaise || 0) },
                        ...(inv.extraChargesPaise > 0 ? [{ label: 'Extra Charges (+)', value: formatINR(inv.extraChargesPaise) }] : []),
                        ...(inv.discountPaise > 0 ? [{ label: 'Discount (−)', value: `-${formatINR(inv.discountPaise)}` }] : []),
                        ...(inv.taxPaise > 0 ? [{ label: 'GST / Tax (+)', value: formatINR(inv.taxPaise) }] : []),
                        { label: 'Total Bill', value: formatINR(inv.totalPaise || 0), bold: true },
                        { label: 'Rental Paid (Cash/UPI)', value: formatINR(inv.paidPaise || 0), color: '#16A34A' },
                        { label: 'Balance Due', value: formatINR(inv.balancePaise || 0), bold: true, color: (inv.balancePaise || 0) > 0 ? '#DC2626' : '#16A34A' },
                        ...(showDepBlock
                          ? [
                              ...(invSettlement.depositCollectedPaise > 0
                                ? [{ label: 'Security Deposit Collected', value: formatINR(invSettlement.depositCollectedPaise), color: '#4338CA' }]
                                : []),
                              ...(invSettlement.depositDeductedPaise > 0
                                ? [{ label: 'Deposit Deducted (Retained)', value: formatINR(invSettlement.depositDeductedPaise), color: '#D97706' }]
                                : []),
                              ...(invSettlement.depositRefundedPaise > 0
                                ? [{ label: 'Deposit Refunded', value: formatINR(invSettlement.depositRefundedPaise), color: '#0D9488' }]
                                : []),
                              { label: 'Total Collected', value: formatINR(invSettlement.totalCollectedPaise), bold: true },
                              { label: 'Total Refunded', value: formatINR(invSettlement.totalRefundedPaise), color: '#B45309' },
                              { label: 'Net Amount Retained', value: formatINR(invSettlement.netRetainedPaise), bold: true, color: '#15803D' },
                            ]
                          : []),
                      ];
                    })().map((row, idx, arr) => (
                      <View
                        key={row.label}
                        style={[
                          styles.rowBetween,
                          {
                            paddingVertical: 7,
                            borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                            borderBottomColor: themeColors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: fs(13), color: row.bold ? themeColors.text : themeColors.textMuted, fontWeight: row.bold ? '800' : '600' }}>
                          {row.label}
                        </Text>
                        <Text style={{ fontSize: fs(13), color: row.color || themeColors.text, fontWeight: row.bold ? '900' : '700' }}>
                          {row.value}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                    <TouchableOpacity
                      disabled={busy}
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.card, borderWidth: 1.5, borderColor: themeColors.primary, marginBottom: 0, opacity: busy ? 0.6 : 1 }]}
                      onPress={async () => {
                        setInvBusyId(inv._id);
                        try {
                          await printBookingPdf(shareBk, business || business?.name, { invoice: inv });
                        } catch (err) {
                          showAlert({ title: 'Print Failed', message: err?.message || 'Could not print invoice PDF', type: 'error' });
                        } finally {
                          setInvBusyId(null);
                        }
                      }}
                    >
                      <Text style={[styles.primaryBtnText, { color: themeColors.primary }]}>Print / Save</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={busy}
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0, opacity: busy ? 0.6 : 1 }]}
                      onPress={async () => {
                        setInvBusyId(inv._id);
                        try {
                          await shareBookingPdf(shareBk, business || business?.name, { invoice: inv });
                        } catch (err) {
                          showAlert({ title: 'Share Failed', message: err?.message || 'Could not share invoice PDF', type: 'error' });
                        } finally {
                          setInvBusyId(null);
                        }
                      }}
                    >
                      <Text style={styles.primaryBtnText}>{busy ? 'Preparing...' : 'Share PDF'}</Text>
                    </TouchableOpacity>
                  </View>

                  {!canWa && (
                    <Text style={{ fontSize: 11, color: themeColors.textMuted, textAlign: 'center', marginTop: 10 }}>
                      {ownerNoWa
                        ? 'Your account has No WhatsApp — use SMS or Share PDF'
                        : 'Customer has no WhatsApp — use SMS or Share PDF'}
                    </Text>
                  )}

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                    {canWa ? (
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: '#16A34A', marginBottom: 0 }]}
                        onPress={() => shareBookingOnWhatsApp(shareBk, business?.name)}
                      >
                        <Text style={styles.primaryBtnText}>Send WhatsApp</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: '#0284C7', marginBottom: 0 }]}
                        onPress={() => shareBookingBySms(shareBk, business?.name)}
                      >
                        <Text style={styles.primaryBtnText}>Send SMS</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </ScrollView>
              );
            })()}
          </View>
        </Modal>

        {/* Add Customer Modal */}
        <QuickBookingModal
          visible={openCalAddBooking}
          initialStartDate={selectedCalDate && selectedCalDate >= toYMD(new Date()) ? selectedCalDate : toYMD(new Date())}
          onClose={() => setOpenCalAddBooking(false)}
          onCreated={() => {
            setOpenCalAddBooking(false);
            loadSection('calendar');
          }}
        />

        <CustomerFormModal
          initialCustomer={custModalTarget}
          onClose={() => setCustModalTarget(null)}
          onSaved={() => loadSection('customers')}
          showAlert={showAlert}
          themeColors={themeColors}
        />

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

                {rzpOrder.mode === 'live' ? (
                  <>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: '#16A34A', marginBottom: 8 }]}
                      onPress={completeLiveRazorpay}
                    >
                      <Text style={styles.primaryBtnText}>
                        Pay {formatINR(rzpOrder.amountPaise)} via Razorpay
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: themeColors.primary, marginBottom: 0 }]}
                      onPress={async () => {
                        setRzpOrder(null);
                        await loadSection('subscription');
                        showAlert({
                          title: 'Subscription Refreshed',
                          message: 'If payment succeeded, your active plan is now updated.',
                          type: 'info',
                        });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>I Completed Payment — Verify</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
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
                  </>
                )}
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
              const usage = subData?.usage || { equipmentCount: 0, assetCount: 0, branchCount: 0, staffCount: 0 };
              const isTrial = p.monthlyPricePaise === 0;
              const startDt = new Date();
              const endDt = new Date(startDt);
              endDt.setDate(endDt.getDate() + (isTrial ? (p.trialDays || 14) : subBillingCycle === 'annual' ? 365 : 30));
              const blockers = [];
              if (p.limits?.maxEquipment && usage.equipmentCount > p.limits.maxEquipment) {
                blockers.push(`Delete ${usage.equipmentCount - p.limits.maxEquipment} Equipment (${usage.equipmentCount}/${p.limits.maxEquipment})`);
              }
              if (p.limits?.maxAssets && (usage.assetCount ?? 0) > p.limits.maxAssets) {
                blockers.push(`Delete ${(usage.assetCount ?? 0) - p.limits.maxAssets} Serialized unit(s) (${usage.assetCount ?? 0}/${p.limits.maxAssets})`);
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
                    { label: 'Serialized Units', value: `${usage.assetCount ?? 0} used / ${p.limits?.maxAssets ?? 25} max` },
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
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
                  {(can('customers.edit') || can('customers.delete')) && (
                    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                      {can('customers.edit') && (
                        <TouchableOpacity
                          style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                          onPress={() => {
                            setDetailCust(null);
                            setCustModalTarget({
                              _editId: cust._id,
                              name: cust.name || '',
                              phone: cust.phone || '',
                              isWhatsappNumber: cust.isWhatsappNumber !== false,
                              town: cust.town || '',
                            });
                          }}
                        >
                          <Text style={styles.primaryBtnText}>Edit</Text>
                        </TouchableOpacity>
                      )}
                      {can('customers.delete') && (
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
                      )}
                    </View>
                  )}

                  <View style={cardStyle}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: 18, marginBottom: 10 }]}>
                      {cust.name}
                    </Text>
                    {[
                      { label: 'Mobile Number', value: phone || '-' },
                      { label: 'Town / Area', value: cust.town || '-' },
                      { label: 'Outstanding Due', value: formatINR(cust.outstandingPaise) },
                      { label: 'Total Bookings', value: String(custBkPagination?.total ?? cust.totalBookings ?? cBookings.length) },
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
                        onPress={() => Linking.openURL(`tel:${phone}`).catch(() => {})}
                      >
                        <Text style={styles.primaryBtnText}>Call</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: '#16A34A', marginBottom: 0 }]}
                        onPress={() => Linking.openURL(`https://wa.me/${waPhone}`).catch(() => {})}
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
                    <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted }}>
                        BOOKING HISTORY ({custBkPagination?.total ?? cBookings.length})
                      </Text>
                      {custBkLoading && <ActivityIndicator size="small" color={themeColors.primary} />}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                      <FastTextInput
                        style={[inputStyle, { flex: 1, marginBottom: 0, paddingVertical: 8, fontSize: 13 }]}
                        placeholderTextColor={themeColors.textMuted}
                        placeholder="Search booking # or item..."
                        value={custBkSearch}
                        onChangeText={setCustBkSearch}
                        onSubmitEditing={() => {
                          flushAllFastInputs();
                          fetchCustomerBookings(cust._id, { page: 1, append: false, search: custBkSearch, status: custBkStatus });
                        }}
                      />
                      <TouchableOpacity
                        onPress={() => {
                          flushAllFastInputs();
                          fetchCustomerBookings(cust._id, { page: 1, append: false, search: custBkSearch, status: custBkStatus });
                        }}
                        style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: themeColors.primary }}
                      >
                        <Ionicons name="search" size={16} color="#fff" />
                      </TouchableOpacity>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {[
                          { key: 'all', label: 'All' },
                          { key: 'active', label: 'Active' },
                          { key: 'unpaid', label: 'Unpaid' },
                          { key: 'completed', label: 'Completed' },
                          { key: 'cancelled', label: 'Cancelled' },
                        ].map((st) => {
                          const active = custBkStatus === st.key;
                          return (
                            <TouchableOpacity
                              key={st.key}
                              onPress={() => {
                                setCustBkStatus(st.key);
                                fetchCustomerBookings(cust._id, { page: 1, append: false, search: custBkSearch, status: st.key });
                              }}
                              style={{
                                paddingHorizontal: 10,
                                paddingVertical: 5,
                                borderRadius: 14,
                                borderWidth: 1,
                                backgroundColor: active ? themeColors.primary : themeColors.bg,
                                borderColor: active ? themeColors.primary : themeColors.border,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#fff' : themeColors.textMuted }}>
                                {st.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>
                    {cBookings.length === 0 ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>No matching bookings found.</Text>
                    ) : (
                      <>
                        {cBookings.map((bk) => {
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
                          const itemSummary = (bk.items || []).map((it) => `${it.equipmentName} × ${it.quantity}`).join(', ');
                          const bal = bk.pricing?.balancePaise || 0;
                          return (
                            <TouchableOpacity
                              key={bk._id}
                              activeOpacity={0.8}
                              onPress={() => openCustBookingDetail(bk)}
                              style={[
                                styles.rowBetween,
                                {
                                  paddingVertical: 9,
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
                                {!!itemSummary && (
                                  <Text style={{ color: themeColors.text, fontSize: 11, fontWeight: '600', marginTop: 2 }} numberOfLines={1}>
                                    {itemSummary}
                                  </Text>
                                )}
                                <Text style={{ color: themeColors.textMuted, fontSize: 11, marginTop: 2 }}>
                                  {formatDate(bk.startDate)} → {formatDate(bk.endDate)}
                                </Text>
                              </View>
                              <View style={{ alignItems: 'flex-end' }}>
                                <Text style={{ color: stColor, fontWeight: '800', fontSize: 13 }}>
                                  {formatINR(bk.pricing?.totalAmountPaise)}
                                </Text>
                                {bal > 0 && (
                                  <Text style={{ color: themeColors.danger, fontSize: 10, fontWeight: '700', marginTop: 1 }}>
                                    Due: {formatINR(bal)}
                                  </Text>
                                )}
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                        {custBkPagination?.hasMore && (
                          <TouchableOpacity
                            disabled={custBkLoading}
                            onPress={() =>
                              fetchCustomerBookings(cust._id, {
                                page: (custBkPagination?.page || 1) + 1,
                                append: true,
                                search: custBkSearch,
                                status: custBkStatus,
                              })
                            }
                            style={{
                              marginTop: 6,
                              paddingVertical: 10,
                              borderRadius: 10,
                              backgroundColor: themeColors.primaryLight,
                              alignItems: 'center',
                            }}
                          >
                            <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 12 }}>
                              {custBkLoading ? 'Loading...' : `Load More (${cBookings.length} of ${custBkPagination.total})`}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </>
                    )}
                  </View>
                </ScrollView>
              );
            })()}
          </View>
        </Modal>

        {/* Customer Booking Detail Modal */}
        <Modal visible={!!detailCustBooking} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailCustBooking(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>
                {detailCustBooking?.bookingNumber || 'Booking Details'}
              </Text>
              <TouchableOpacity onPress={() => setDetailCustBooking(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailCustBooking && (
              <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
                <View style={cardStyle}>
                  <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: 15, marginBottom: 6 }]}>
                    {detailCustBooking.customerName} • {detailCustBooking.customerPhone}
                  </Text>
                  <Text style={{ color: themeColors.textMuted, fontSize: 12, marginBottom: 8 }}>
                    {formatDateTime(detailCustBooking.startDate)} → {formatDateTime(detailCustBooking.endDate)}
                  </Text>
                  {(detailCustBooking.items || []).map((it, idx) => (
                    <View key={idx} style={[styles.rowBetween, { paddingVertical: 6, borderTopWidth: 1, borderTopColor: themeColors.border }]}>
                      <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '600', flex: 1 }}>
                        {it.equipmentName}{it.assetCode ? ` (${it.assetCode})` : ''} × {it.quantity} ({it.duration} {it.rentalUnit})
                      </Text>
                      <Text style={{ color: themeColors.text, fontSize: 13, fontWeight: '700' }}>
                        {formatINR(it.lineTotalPaise)}
                      </Text>
                    </View>
                  ))}
                </View>
                <View style={cardStyle}>
                  {[
                    { label: 'Rental Subtotal', val: formatINR(detailCustBooking.pricing?.rentalSubtotalPaise) },
                    ...(detailCustBooking.pricing?.discountPaise > 0 ? [{ label: 'Discount', val: `-${formatINR(detailCustBooking.pricing.discountPaise)}`, color: themeColors.warning }] : []),
                    ...(detailCustBooking.pricing?.extraChargesPaise > 0 ? [{ label: 'Extra / Damage / Late', val: formatINR(detailCustBooking.pricing.extraChargesPaise) }] : []),
                    { label: 'Total Bill', val: formatINR(detailCustBooking.pricing?.totalAmountPaise), bold: true },
                    { label: 'Total Paid', val: formatINR(detailCustBooking.pricing?.paidAmountPaise), color: themeColors.success },
                    { label: 'Balance Due', val: formatINR(detailCustBooking.pricing?.balancePaise), color: (detailCustBooking.pricing?.balancePaise || 0) > 0 ? themeColors.danger : themeColors.success, bold: true },
                  ].map((r, i) => (
                    <View key={i} style={[styles.rowBetween, { paddingVertical: 6, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: themeColors.border }]}>
                      <Text style={{ color: themeColors.textMuted, fontSize: 13 }}>{r.label}</Text>
                      <Text style={{ color: r.color || themeColors.text, fontSize: 13, fontWeight: r.bold ? '800' : '600' }}>{r.val}</Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
            )}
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
              const roleNames = (detailStaff.roleIds || []).filter(Boolean).map((r) => r?.name).filter(Boolean).join(', ');
              const permKeys = Array.from(
                new Set((detailStaff.roleIds || []).filter(Boolean).flatMap((r) => r?.permissionKeys || []))
              );
              return (
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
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
                      {can('employees.manage') && (
                        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                          <TouchableOpacity
                            style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                            onPress={() => {
                              const target = detailStaff;
                              if (!target) return;
                              setDetailStaff(null);
                              setStaffModalTarget({
                                _editId: target._id,
                                name: target.userId?.name || '',
                                phone: target.userId?.phone || '',
                                email: target.userId?.email || '',
                                password: '',
                                canLogin: target.canLogin !== false,
                                excludeFromBookingStaff: !!target.excludeFromBookingStaff,
                                roleIds: (target.roleIds || []).filter(Boolean).map((r) => r?._id || r),
                                branchIds: (target.branchIds || []).filter(Boolean).map((b) => b?._id || b),
                              });
                            }}
                          >
                            <Text style={styles.primaryBtnText}>Edit Staff</Text>
                          </TouchableOpacity>
                          {!detailStaff.isOwner && (
                            <TouchableOpacity
                              style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.danger, marginBottom: 0 }]}
                              onPress={() => {
                                const stId = detailStaff?._id;
                                const stName = detailStaff?.userId?.name || 'this staff member';
                                if (!stId) return;
                                showConfirm({
                                  title: 'Delete Staff?',
                                  message: `Remove ${stName} from your business?`,
                                  confirmText: 'Delete',
                                  danger: true,
                                  onConfirm: async () => {
                                    try {
                                      await api.delete(`/employees/${stId}`);
                                      setDetailStaff(null);
                                      loadSection('team');
                                    } catch (err) {
                                      showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete staff', type: 'error' });
                                    }
                                  },
                                });
                              }}
                            >
                              <Text style={styles.primaryBtnText}>Delete</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}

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
                              value: (detailStaff.branchIds || []).filter(Boolean).map((b) => b?.name).filter(Boolean).join(', ') || 'All / Unassigned',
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
                            onPress={() => Linking.openURL(`tel:${phone}`).catch(() => {})}
                          >
                            <Text style={styles.primaryBtnText}>Call</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.primaryBtn, { flex: 1, backgroundColor: '#16A34A', marginBottom: 0 }]}
                            onPress={() => Linking.openURL(`https://wa.me/${waPhone}`).catch(() => {})}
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
                              {(bp.customerChargePaise || 0) > 0 && bp.customerChargePaise !== bp.payoutPaise && (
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
                      {(() => {
                        const isDark = themeMode === 'dark';
                        const [sy, sm] = (staffAttMonth || '').split('-').map(Number);
                        const salMonthLabel = `${MONTHS_SHORT[(sm || 1) - 1]} ${sy || ''}`.trim();
                        const attDates = staffAttSummary?.dates || [];
                        const boxBg = isDark ? '#0B2B29' : '#F0FDFA';
                        const boxBorder = isDark ? '#115E59' : '#99F6E4';
                        const accent = isDark ? '#2DD4BF' : '#0F766E';
                        const btnBg = isDark ? '#134E4A' : '#CCFBF1';
                        const tileBg = isDark ? themeColors.card : '#FFFFFF';
                        const workedBorder = isDark ? '#115E59' : '#CCFBF1';
                        const workedLbl = isDark ? '#5EEAD4' : '#115E59';
                        const fullBorder = isDark ? '#166534' : '#BBF7D0';
                        const fullColor = isDark ? '#4ADE80' : '#15803D';
                        const fullLbl = isDark ? '#86EFAC' : '#166534';
                        const halfBorder = isDark ? '#92400E' : '#FDE68A';
                        const halfColor = isDark ? '#FBBF24' : '#B45309';
                        const halfLbl = isDark ? '#FCD34D' : '#92400E';
                        const absBorder = isDark ? '#991B1B' : '#FECACA';
                        const absColor = isDark ? '#F87171' : '#B91C1C';
                        const absLbl = isDark ? '#FCA5A5' : '#991B1B';
                        return (
                          <View
                            style={{
                              padding: 10,
                              borderRadius: 10,
                              backgroundColor: boxBg,
                              borderWidth: 1,
                              borderColor: boxBorder,
                              marginBottom: 12,
                            }}
                          >
                            <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Ionicons name="calendar-outline" size={14} color={accent} />
                                <Text style={{ fontSize: 12, fontWeight: '800', color: accent }}>
                                  Attendance • {salMonthLabel}
                                </Text>
                              </View>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <TouchableOpacity
                                  onPress={() => shiftStaffAttMonth(-1)}
                                  style={{ padding: 4, borderRadius: 6, backgroundColor: btnBg }}
                                >
                                  <Ionicons name="chevron-back" size={14} color={accent} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() => shiftStaffAttMonth(1)}
                                  style={{ padding: 4, borderRadius: 6, backgroundColor: btnBg }}
                                >
                                  <Ionicons name="chevron-forward" size={14} color={accent} />
                                </TouchableOpacity>
                              </View>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                              <View style={{ flex: 1, backgroundColor: tileBg, borderRadius: 8, paddingVertical: 6, alignItems: 'center', borderWidth: 1, borderColor: workedBorder }}>
                                <Text style={{ fontSize: 15, fontWeight: '900', color: accent }}>
                                  {staffAttSummary?.totalWorked ?? 0}
                                </Text>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: workedLbl }}>Worked</Text>
                              </View>
                              <View style={{ flex: 1, backgroundColor: tileBg, borderRadius: 8, paddingVertical: 6, alignItems: 'center', borderWidth: 1, borderColor: fullBorder }}>
                                <Text style={{ fontSize: 15, fontWeight: '900', color: fullColor }}>
                                  {staffAttSummary?.presentDays ?? 0}
                                </Text>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: fullLbl }}>Full</Text>
                              </View>
                              <View style={{ flex: 1, backgroundColor: tileBg, borderRadius: 8, paddingVertical: 6, alignItems: 'center', borderWidth: 1, borderColor: halfBorder }}>
                                <Text style={{ fontSize: 15, fontWeight: '900', color: halfColor }}>
                                  {staffAttSummary?.halfDays ?? 0}
                                </Text>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: halfLbl }}>Half</Text>
                              </View>
                              <View style={{ flex: 1, backgroundColor: tileBg, borderRadius: 8, paddingVertical: 6, alignItems: 'center', borderWidth: 1, borderColor: absBorder }}>
                                <Text style={{ fontSize: 15, fontWeight: '900', color: absColor }}>
                                  {staffAttSummary?.absentDays ?? 0}
                                </Text>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: absLbl }}>Absent</Text>
                              </View>
                            </View>
                            <View style={[styles.rowBetween, { marginTop: 6 }]}>
                              <Text style={{ fontSize: 10, color: accent }}>
                                Reference only • Enter salary manually
                              </Text>
                              {attDates.length > 0 && (
                                <TouchableOpacity onPress={() => setStaffAttShowDates((v) => !v)}>
                                  <Text style={{ fontSize: 11, fontWeight: '800', color: accent }}>
                                    {staffAttShowDates ? 'Hide Dates' : `Show Dates (${attDates.length})`}
                                  </Text>
                                </TouchableOpacity>
                              )}
                            </View>
                            {staffAttShowDates && attDates.length > 0 && (
                              <View style={{ marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                                {attDates.map((d) => {
                                  const badgeColor =
                                    d.status === 'present' ? fullColor : d.status === 'half_day' ? halfColor : absColor;
                                  const badgeBg =
                                    d.status === 'present'
                                      ? isDark ? '#14532D' : '#DCFCE7'
                                      : d.status === 'half_day'
                                      ? isDark ? '#78350F' : '#FEF3C7'
                                      : isDark ? '#7F1D1D' : '#FEE2E2';
                                  const shortLbl =
                                    d.status === 'present' ? 'F' : d.status === 'half_day' ? 'H' : 'A';
                                  const dayNum = String(d.date || '').slice(8, 10);
                                  return (
                                    <View
                                      key={d.date}
                                      style={{
                                        paddingHorizontal: 7,
                                        paddingVertical: 3,
                                        borderRadius: 6,
                                        backgroundColor: badgeBg,
                                      }}
                                    >
                                      <Text style={{ fontSize: 10, fontWeight: '800', color: badgeColor }}>
                                        {dayNum} {shortLbl}
                                      </Text>
                                    </View>
                                  );
                                })}
                              </View>
                            )}
                          </View>
                        );
                      })()}

                      <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                        <View>
                          <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted }}>
                            SALARIES & PAYOUTS ({staffSalaries.length})
                          </Text>
                          <Text style={{ fontSize: 13, fontWeight: '800', color: themeColors.primary, marginTop: 2 }}>
                            Total Paid: {formatINR(staffSalaries.reduce((acc, s) => acc + (s.amountPaise || 0), 0))}
                          </Text>
                        </View>
                        {can('employees.manage') && (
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
                        )}
                      </View>

                      {openAddSalary && (
                        <View style={{ padding: 12, borderRadius: 10, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border, marginBottom: 12 }}>
                          <Text style={[styles.fieldLabel, { color: themeColors.text }]}>Amount (₹)<ReqStar /></Text>
                          <FastTextInput
                            style={inputStyle}
                            keyboardType="decimal-pad"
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
                          <FastTextInput
                            style={inputStyle}
                            placeholder="e.g. Dec salary or Godown cleaning"
                            placeholderTextColor={themeColors.textMuted}
                            value={salaryForm.note}
                            onChangeText={(v) => setSalaryForm((p) => ({ ...p, note: v }))}
                          />
                          <TouchableOpacity
                            disabled={salarySaving}
                            style={[styles.primaryBtn, { backgroundColor: themeColors.primary, marginBottom: 0, opacity: salarySaving ? 0.6 : 1 }]}
                            onPress={async () => {
                              flushAllFastInputs();
                              if (salarySaving) return;
                              const rupees = Number(salaryForm.amount);
                              if (!rupees || rupees <= 0) {
                                showAlert({ title: 'Invalid Amount', message: 'Please enter a valid salary/payout amount.', type: 'error' });
                                return;
                              }
                              setSalarySaving(true);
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
                                showAlert({
                                  title: 'Error',
                                  message: err?.response?.data?.error || err?.response?.data?.message || 'Failed to save salary.',
                                  type: 'error',
                                });
                              } finally {
                                setSalarySaving(false);
                              }
                            }}
                          >
                            <Text style={styles.primaryBtnText}>{salarySaving ? 'Saving...' : 'Save Salary / Payout'}</Text>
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
                              {can('employees.manage') && (
                                <TouchableOpacity
                                  onPress={() =>
                                    showConfirm({
                                      title: 'Delete Salary Record?',
                                      message: `Delete ${formatINR(sal.amountPaise)} payout?`,
                                      confirmText: 'Delete',
                                      danger: true,
                                      onConfirm: async () => {
                                        try {
                                          await api.delete(`/employees/salaries/${sal._id}`);
                                          const res = await api.get(`/employees/${detailStaff._id}/salaries`);
                                          setStaffSalaries(res.data.salaries || []);
                                        } catch (err) {
                                          showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete salary record', type: 'error' });
                                        }
                                      },
                                    })
                                  }
                                >
                                  <Ionicons name="trash-outline" size={18} color={themeColors.danger} />
                                </TouchableOpacity>
                              )}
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
                    ...((detailMaint.quantity || 1) > 1 || (detailMaint.returnedQuantity || 0) > 0
                      ? [{ label: 'Returned', value: `${detailMaint.returnedQuantity || 0} / ${detailMaint.quantity || 1}` }]
                      : []),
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

                {can('maintenance.manage') && detailMaint.status !== 'completed' && (
                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: themeColors.success, marginTop: 10, marginBottom: 4 }]}
                    onPress={() => {
                      const rec = detailMaint;
                      setDetailMaint(null);
                      completeMaintenance(rec);
                    }}
                  >
                    <Text style={styles.primaryBtnText}>
                      {(detailMaint.quantity || 1) > 1 ? 'Return / Complete' : 'Mark Completed'}
                    </Text>
                  </TouchableOpacity>
                )}

                {can('maintenance.manage') && (
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary }]}
                      onPress={() => {
                        const cfArr = Object.entries(detailMaint.customFields || {}).map(([key, value]) => ({ key, value: String(value) }));
                        setDetailMaint(null);
                        setMaintModalTarget({
                          _editId: detailMaint._id,
                          equipmentId: detailMaint.equipmentId?._id || detailMaint.equipmentId || '',
                          assetId: detailMaint.assetId?._id || detailMaint.assetId || '',
                          title: detailMaint.title || '',
                          costRupees: detailMaint.costPaise ? String(Number((detailMaint.costPaise / 100).toFixed(2))) : '',
                          quantity: String(detailMaint.quantity || 1),
                          scheduledDate: detailMaint.scheduledDate ? toYMD(new Date(detailMaint.scheduledDate)) : toYMD(new Date()),
                          expectedReturnDate: detailMaint.expectedReturnDate ? toYMD(new Date(detailMaint.expectedReturnDate)) : '',
                          customFields: cfArr,
                        });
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
                            try {
                              await api.delete(`/maintenance/${id}`);
                              setDetailMaint(null);
                              loadSection('maintenance');
                              onMutated?.();
                            } catch (err) {
                              showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete maintenance record', type: 'error' });
                            }
                          },
                        });
                      }}
                    >
                      <Text style={styles.primaryBtnText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </Modal>

        <MaintReturnModal
          maintReturnTarget={maintReturnTarget}
          onClose={() => setMaintReturnTarget(null)}
          onSaved={() => {
            setDetailMaint(null);
            loadSection('maintenance');
            onMutated?.();
          }}
          showAlert={showAlert}
          themeColors={themeColors}
          fs={fs}
        />

        <MaintenanceFormModal
          initialMaint={maintModalTarget}
          equipmentList={equipmentList}
          onClose={() => setMaintModalTarget(null)}
          onSaved={() => {
            loadSection('maintenance');
            onMutated?.();
          }}
          showAlert={showAlert}
          themeColors={themeColors}
        />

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

        <TicketFormModal
          visible={openTicket}
          onClose={() => setOpenTicket(false)}
          onSaved={() => loadSection('support')}
          showAlert={showAlert}
          themeColors={themeColors}
        />

        <StaffFormModal
          initialStaff={staffModalTarget}
          roles={roles}
          branches={branches}
          hasRolesFeature={!subscriptionExpired}
          onGuardRolesFeature={guardRolesFeature}
          onRequestCreateRole={(staffDraft) => {
            reopenStaffDraftRef.current = staffDraft;
            setStaffModalTarget(null);
            if (roleReopenTimerRef.current) clearTimeout(roleReopenTimerRef.current);
            roleReopenTimerRef.current = setTimeout(() => {
              roleReopenTimerRef.current = null;
              setRoleModalTarget({
                _editId: null,
                name: '',
                permissionKeys: ['dashboard.view', 'bookings.view', 'bookings.create', 'dispatch.manage', 'returns.manage', 'customers.view'],
              });
            }, 250);
          }}
          onClose={() => setStaffModalTarget(null)}
          onSaved={() => loadSection('team')}
          showAlert={showAlert}
          themeColors={themeColors}
        />

        {/* Role Detail Modal */}
        <Modal visible={!!detailRole} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailRole(null)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]} numberOfLines={1}>
                {detailRole?.name || 'Role Details'}
              </Text>
              <TouchableOpacity onPress={() => setDetailRole(null)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            {detailRole && (() => {
              const perms = detailRole.permissionKeys || [];
              const assignedStaff = employees.filter((emp) =>
                (emp.roleIds || []).some((rr) => String(rr?._id || rr) === String(detailRole._id))
              );
              const formatPerm = (k) =>
                String(k || '')
                  .split('.')
                  .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
                  .join(' • ');
              return (
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                  <View style={[cardStyle, { marginBottom: 12 }]}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: fs(18) }]}>
                      {detailRole.name}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                      <View style={{ flex: 1, padding: 10, borderRadius: 10, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>PERMISSIONS</Text>
                        <Text style={{ fontSize: 18, fontWeight: '800', color: themeColors.primary, marginTop: 2 }}>
                          {perms.length}
                        </Text>
                      </View>
                      <View style={{ flex: 1, padding: 10, borderRadius: 10, backgroundColor: themeColors.bg, borderWidth: 1, borderColor: themeColors.border }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: themeColors.textMuted }}>ASSIGNED STAFF</Text>
                        <Text style={{ fontSize: 18, fontWeight: '800', color: themeColors.success, marginTop: 2 }}>
                          {assignedStaff.length}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={[cardStyle, { marginBottom: 12 }]}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, marginBottom: 8 }]}>
                      Permissions ({perms.length})
                    </Text>
                    {perms.length === 0 ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: fs(13) }}>
                        No permissions assigned to this role.
                      </Text>
                    ) : (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {perms.map((pk) => (
                          <View
                            key={pk}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 5,
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 12,
                              backgroundColor: themeColors.primaryLight,
                              borderWidth: 1,
                              borderColor: themeColors.primary,
                            }}
                          >
                            <Ionicons name="checkmark-circle" size={14} color={themeColors.primary} />
                            <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary }}>
                              {formatPerm(pk)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>

                  <View style={[cardStyle, { marginBottom: 12 }]}>
                    <Text style={[styles.itemTitle, { color: themeColors.text, marginBottom: 8 }]}>
                      Assigned Staff ({assignedStaff.length})
                    </Text>
                    {assignedStaff.length === 0 ? (
                      <Text style={{ color: themeColors.textMuted, fontSize: fs(13) }}>
                        No staff assigned to this role yet.
                      </Text>
                    ) : (
                      assignedStaff.map((emp) => (
                        <View
                          key={emp._id}
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            paddingVertical: 8,
                            borderTopWidth: 1,
                            borderTopColor: themeColors.border,
                          }}
                        >
                          <View>
                            <Text style={{ fontSize: fs(14), fontWeight: '700', color: themeColors.text }}>
                              {emp.userId?.name || emp.name || 'Staff'}
                            </Text>
                            {!!(emp.userId?.phone || emp.phone) && (
                              <Text style={{ fontSize: fs(12), color: themeColors.textMuted }}>
                                {emp.userId?.phone || emp.phone}
                              </Text>
                            )}
                          </View>
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '800',
                              color: emp.status === 'active' ? themeColors.success : themeColors.danger,
                              textTransform: 'uppercase',
                            }}
                          >
                            {emp.status || 'active'}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>

                  {can('roles.manage') && (
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: !subscriptionExpired ? themeColors.primary : themeColors.textMuted, marginBottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]}
                        onPress={() =>
                          guardRolesFeature(() => {
                            const target = detailRole;
                            setDetailRole(null);
                            setRoleModalTarget({
                              _editId: target._id,
                              name: target.name,
                              permissionKeys: target.permissionKeys || [],
                            });
                          })
                        }
                      >
                        {subscriptionExpired && <Ionicons name="lock-closed" size={14} color="#fff" />}
                        <Text style={styles.primaryBtnText}>Edit Role</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.danger, marginBottom: 0 }]}
                        onPress={() => {
                          const target = detailRole;
                          showConfirm({
                            title: 'Delete Role?',
                            message: `Delete "${target.name}"? Staff with this role will lose these permissions.`,
                            confirmText: 'Delete',
                            danger: true,
                            onConfirm: async () => {
                              try {
                                await api.delete(`/roles/${target._id}`);
                                setDetailRole(null);
                                loadSection('team');
                              } catch (err) {
                                showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete role', type: 'error' });
                              }
                            },
                          });
                        }}
                      >
                        <Text style={styles.primaryBtnText}>Delete Role</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </ScrollView>
              );
            })()}
          </View>
        </Modal>

        <RoleFormModal
          initialRole={roleModalTarget}
          onClose={() => closeRoleModal(true, null)}
          onSaved={(createdRoleId) => {
            const hadStaffDraft = Boolean(reopenStaffDraftRef.current);
            loadSection('team', hadStaffDraft);
            closeRoleModal(true, createdRoleId);
          }}
          showAlert={showAlert}
          themeColors={themeColors}
        />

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
                (m.branchIds || []).some((b) => b && String(b?._id || b) === String(detailBranch?._id))
              );
              const branchProducts = equipmentList.filter(
                (eq) => String(eq.branchId?._id || eq.branchId || '') === String(detailBranch._id)
              );
              return (
                <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                  {can(['branches.manage', 'settings.manage']) && (
                    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: themeColors.primary, marginBottom: 0 }]}
                        onPress={() => {
                          const assignedIds = employeesLoadedForBranch
                            ? employees
                              .filter((m) => !m.isOwner && (m.branchIds || []).some((b) => b && String(b?._id || b) === String(detailBranch?._id)))
                              .map((m) => m._id)
                            : [];
                          setDetailBranch(null);
                          setBranchModalTarget({
                            _editId: detailBranch._id,
                            name: detailBranch.name || '',
                            town: detailBranch.town || '',
                            phone: detailBranch.phone || '',
                            staffIds: assignedIds,
                          });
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
                              try {
                                await api.delete(`/branches/${brId}`);
                                setDetailBranch(null);
                                loadSection('branches');
                              } catch (err) {
                                showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Could not delete branch', type: 'error' });
                              }
                            },
                          });
                        }}
                      >
                        <Text style={styles.primaryBtnText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  )}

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
                          {branches.length > 1 && can('equipment.edit') && (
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

        <BranchFormModal
          initialBranch={branchModalTarget}
          employees={employees}
          employeesLoadedForBranch={employeesLoadedForBranch}
          onClose={() => setBranchModalTarget(null)}
          onSaved={() => loadSection('branches')}
          showAlert={showAlert}
          themeColors={themeColors}
        />
      </View>
    );
  }

  const defaultMenuCards = [
    can('customers.view') && { key: 'customers', title: t.customers, sub: t.customersSub, icon: 'people', color: '#4F46E5' },
    can('bookings.view') && { key: 'calendar', title: t.calendar, sub: t.calendarSub, icon: 'calendar', color: '#0D9488' },
    can('maintenance.view') && { key: 'maintenance', title: t.maintenance, sub: t.maintenanceSub, icon: 'build', color: '#D97706' },
    can('invoices.view') && { key: 'invoices', title: 'Invoices', sub: 'All bills, PDF, WhatsApp & SMS', icon: 'receipt', color: '#0284C7' },
    can(['expenses.view', 'maintenance.view']) && { key: 'expenses', title: 'Expenses', sub: 'Petrol, spares & shop bills', icon: 'wallet', color: '#EA580C' },
    can(['attendance.view', 'attendance.manage']) && { key: 'attendance', title: 'Attendance', sub: 'Track staff Full / Half / Absent days', icon: 'checkbox', color: '#0F766E' },
    can('reports.view') && { key: 'reports', title: t.reports, sub: t.reportsSub, icon: 'bar-chart', color: '#2563EB' },
    can(['subscription.view', 'settings.view']) && { key: 'subscription', title: t.subscription, sub: t.subscriptionSub, icon: 'card', color: '#16A34A' },
    can(['employees.view', 'roles.view']) && { key: 'team', title: t.teamStaff, sub: t.teamStaffSub, icon: 'person-add', color: '#0EA5E9' },
    can(['branches.view', 'settings.view']) && { key: 'branches', title: t.branches, sub: t.branchesSub, icon: 'business', color: '#F59E0B' },
    can(['support.view', 'settings.view']) && { key: 'support', title: t.support, sub: t.supportSub, icon: 'help-buoy', color: '#7C3AED' },
    { key: 'guide', title: t.appGuide, sub: t.appGuideSub, icon: 'information-circle', color: '#0284C7' },
    { key: 'settings', title: t.mySettings, sub: t.mySettingsSub, icon: 'settings', color: '#475569' },
  ].filter(Boolean);

  const menuCards = (() => {
    if (!cardOrder || cardOrder.length === 0) return defaultMenuCards;
    const byKey = new Map(defaultMenuCards.map((c) => [c.key, c]));
    const ordered = [];
    for (const k of cardOrder) {
      if (byKey.has(k)) {
        ordered.push(byKey.get(k));
        byKey.delete(k);
      }
    }
    for (const rest of byKey.values()) ordered.push(rest);
    return ordered;
  })();

  const moveCard = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= menuCards.length) return;
    const keys = menuCards.map((c) => c.key);
    const tmp = keys[index];
    keys[index] = keys[target];
    keys[target] = tmp;
    saveCardOrder(keys);
  };

  const handleSwapTap = (key) => {
    if (!selectedSwapKey) {
      setSelectedSwapKey(key);
      return;
    }
    if (selectedSwapKey === key) {
      setSelectedSwapKey(null);
      return;
    }
    const keys = menuCards.map((c) => c.key);
    const i1 = keys.indexOf(selectedSwapKey);
    const i2 = keys.indexOf(key);
    if (i1 !== -1 && i2 !== -1) {
      const tmp = keys[i1];
      keys[i1] = keys[i2];
      keys[i2] = tmp;
      saveCardOrder(keys);
    }
    setSelectedSwapKey(null);
  };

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
        <TouchableOpacity
          onPress={() => {
            setReorderMode((v) => !v);
            setSelectedSwapKey(null);
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 10,
            backgroundColor: reorderMode ? themeColors.primary : themeColors.primaryLight,
          }}
        >
          <Ionicons name="swap-vertical-outline" size={16} color={reorderMode ? '#fff' : themeColors.primary} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: reorderMode ? '#fff' : themeColors.primary }}>
            {reorderMode ? 'Done' : 'Reorder'}
          </Text>
        </TouchableOpacity>
      </View>

      {reorderMode && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: themeColors.primaryLight,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 8,
            marginBottom: 12,
          }}
        >
          <Text style={{ color: themeColors.primary, fontSize: 12, fontWeight: '700', flex: 1, paddingRight: 8 }}>
            Tap 2 cards to swap, or use ← → arrows
          </Text>
          <TouchableOpacity
            onPress={() => {
              setCardOrder(null);
              setSelectedSwapKey(null);
              AsyncStorage.removeItem('owner_more_card_order').catch(() => { });
            }}
          >
            <Text style={{ color: themeColors.danger, fontSize: 12, fontWeight: '800' }}>Reset</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.grid}>
        {menuCards.map((m, idx) => {
          const isSwapSelected = reorderMode && selectedSwapKey === m.key;
          const isLocked = Boolean(subscriptionExpired && m.key !== 'subscription');
          return (
            <TouchableOpacity
              key={m.key}
              style={[
                styles.gridCard,
                shadow,
                {
                  backgroundColor: themeColors.card,
                  borderColor: isSwapSelected ? themeColors.primary : themeColors.border,
                  borderWidth: isSwapSelected ? 2 : 1,
                  opacity: isLocked && !reorderMode ? 0.72 : 1,
                },
              ]}
              onLongPress={() => {
                setReorderMode(true);
                setSelectedSwapKey(m.key);
              }}
              onPress={() => {
                if (reorderMode) {
                  handleSwapTap(m.key);
                  return;
                }
                if (isLocked) {
                  showConfirm({
                    title: 'Subscription Expired',
                    message: 'Your subscription has expired. Renew your plan in Subscription to unlock all features.',
                    cancelText: 'Not Now',
                    confirmText: 'Go to Subscription',
                    onConfirm: () => loadSection('subscription'),
                  });
                  return;
                }
                loadSection(m.key);
              }}
            >
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <View style={[styles.iconBox, { backgroundColor: `${m.color}18`, marginBottom: 0 }]}>
                  <Ionicons name={m.icon} size={22} color={m.color} />
                </View>
                {reorderMode ? (
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    <TouchableOpacity
                      disabled={idx === 0}
                      onPress={() => moveCard(idx, -1)}
                      style={{
                        padding: 4,
                        borderRadius: 6,
                        backgroundColor: themeColors.bg,
                        opacity: idx === 0 ? 0.3 : 1,
                      }}
                    >
                      <Ionicons name="arrow-back" size={14} color={themeColors.text} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={idx === menuCards.length - 1}
                      onPress={() => moveCard(idx, 1)}
                      style={{
                        padding: 4,
                        borderRadius: 6,
                        backgroundColor: themeColors.bg,
                        opacity: idx === menuCards.length - 1 ? 0.3 : 1,
                      }}
                    >
                      <Ionicons name="arrow-forward" size={14} color={themeColors.text} />
                    </TouchableOpacity>
                  </View>
                ) : isLocked ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 3,
                      paddingHorizontal: 7,
                      paddingVertical: 3,
                      borderRadius: 999,
                      backgroundColor: themeColors.dangerLight,
                    }}
                  >
                    <Ionicons name="lock-closed" size={10} color={themeColors.danger} />
                    <Text style={{ fontSize: 10, fontWeight: '800', color: themeColors.danger }}>
                      Locked
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.gridTitle, { color: themeColors.text, fontSize: fs(15) }]}>{m.title}</Text>
              <Text style={[styles.gridSub, { color: themeColors.textMuted, fontSize: fs(12) }]}>{m.sub}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
        <Ionicons name="log-out-outline" size={20} color={colors.danger} />
        <Text style={styles.logoutText}>{t.signOut}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
});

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
