import { useCallback, useEffect, useRef, useState } from 'react';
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
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL, api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import { colors, shadow } from '../theme';
import { formatDate, formatDateTime, formatINR, isValidIndianPhone, sanitizeIndianPhone } from '../utils/format';
import { DatePickerField, toYMD } from '../components/DatePickerField';
import { QuickBookingModal } from '../components/QuickBookingModal';

export function MoreScreen({ route }) {
  const navigation = useNavigation();
  const { user, business, setBusiness, can, lang, t, themeMode, themeColors, fontPreset, fs, setFontPreset, setLanguage, toggleTheme, logout } = useAuth();
  const { showAlert, showConfirm } = usePopup();
  const [section, setSection] = useState('menu'); // menu | customers | maintenance | calendar | reports | support
  const [sectionLoading, setSectionLoading] = useState(false);
  const [maintSaving, setMaintSaving] = useState(false);
  const [maintReturnTarget, setMaintReturnTarget] = useState(null);
  const [maintReturnQty, setMaintReturnQty] = useState('1');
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
  const [expenses, setExpenses] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [docSummary, setDocSummary] = useState({ expired: 0, expiringSoon: 0, valid: 0, total: 0 });
  const [docStatusFilter, setDocStatusFilter] = useState('all');
  const [openAddDoc, setOpenAddDoc] = useState(false);
  const [docSaving, setDocSaving] = useState(false);
  const [docForm, setDocForm] = useState({
    _editId: null,
    targetType: 'general',
    assetName: '',
    equipmentId: '',
    staffId: '',
    docType: 'Insurance',
    docNumber: '',
    expiryDate: toYMD(new Date(Date.now() + 30 * 86400000)),
    reminderDays: '30',
    notes: '',
  });
  const [detailExpense, setDetailExpense] = useState(null);
  const [openAddExpense, setOpenAddExpense] = useState(false);
  const [expSaving, setExpSaving] = useState(false);
  const [expForm, setExpForm] = useState({
    _editId: null,
    category: 'fuel',
    title: '',
    amountRupees: '',
    expenseDate: toYMD(new Date()),
    notes: '',
  });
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
  const [showStaffPw, setShowStaffPw] = useState(false);
  const [branches, setBranches] = useState([]);

  const [openAddCust, setOpenAddCust] = useState(false);
  const [openCalAddBooking, setOpenCalAddBooking] = useState(false);
  const [openBizEdit, setOpenBizEdit] = useState(false);
  const [bizSaving, setBizSaving] = useState(false);
  const [bizForm, setBizForm] = useState({
    name: '',
    phone: '',
    address: '',
    town: '',
    district: '',
    pinCode: '',
    gstin: '',
  });
  const [custForm, setCustForm] = useState({ name: '', phone: '', town: '' });

  const [openAddMaint, setOpenAddMaint] = useState(false);
  const [maintForm, setMaintForm] = useState({
    equipmentId: '',
    assetId: '',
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
  const [ticketForm, setTicketForm] = useState({ subject: '', description: '' });

  const [openAddStaff, setOpenAddStaff] = useState(false);
  const [staffForm, setStaffForm] = useState({ name: '', phone: '', email: '', password: '', canLogin: true, excludeFromBookingStaff: false, roleIds: [], branchIds: [] });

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

  const loadSection = async (sec, silent = false, targetPage = 1, append = false, searchOverride = null) => {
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
          const eqs = eRes.data.equipment || [];
          setEquipmentList(eqs);
          if (eqs[0]) {
            const firstAvail = (eqs[0].assets || []).find((a) => a.status === 'available');
            setMaintForm((p) => ({ ...p, equipmentId: eqs[0]._id, assetId: firstAvail?._id || '' }));
          }
        }
      } else if (sec === 'expenses') {
        const res = await api.get('/expenses', { params: pageParams });
        const list = res.data.expenses || [];
        setExpenses((prev) => (append ? [...prev, ...list] : list));
        if (res.data?.pagination) setSecPagination(res.data.pagination);
      } else if (sec === 'documents') {
        const [dRes, eqRes, empRes] = await Promise.all([
          api.get('/documents', { params: { ...pageParams, status: docStatusFilter } }),
          append ? Promise.resolve(null) : api.get('/equipment').catch(() => ({ data: { equipment: [] } })),
          append ? Promise.resolve(null) : api.get('/employees').catch(() => ({ data: { employees: [] } })),
        ]);
        const list = dRes.data.documents || [];
        setDocuments((prev) => (append ? [...prev, ...list] : list));
        if (dRes.data?.summary) setDocSummary(dRes.data.summary);
        if (dRes.data?.pagination) setSecPagination(dRes.data.pagination);
        if (eqRes) setEquipmentList(eqRes.data.equipment || []);
        if (empRes) setEmployees(empRes.data.employees || []);
      } else if (sec === 'calendar') {
        const res = await api.get('/bookings/calendar');
        setCalendar(res.data.events || []);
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
      if (!silent && !append) setSectionLoading(false);
      if (append) setLoadingMoreSec(false);
    }
  };

  useEffect(() => {
    if (!['customers', 'maintenance', 'expenses', 'documents', 'support'].includes(section)) return undefined;
    const timer = setTimeout(() => {
      loadSection(section, true, 1, false, sectionSearch);
    }, 350);
    return () => clearTimeout(timer);
  }, [sectionSearch, section, docStatusFilter]);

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
    if (route?.params?.openSection === 'documents') {
      if (route?.params?.docFilter) setDocStatusFilter(route.params.docFilter);
      loadSection('documents');
    }
  }, [route?.params?.openSection, route?.params?.docFilter]);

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
      if (['subscription', 'customers'].includes(section)) {
        const timer = setInterval(() => {
          if (section === 'subscription' || secPageRef.current <= 1) {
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

  const createCustomer = async () => {
    const cleanPhone = sanitizeIndianPhone(custForm.phone);
    if (!custForm.name.trim() || custForm.name.trim().length < 2) {
      showAlert({ title: 'Name Required', message: 'Enter customer name (at least 2 characters).', type: 'error' });
      return;
    }
    if (!isValidIndianPhone(cleanPhone)) {
      showAlert({ title: 'Invalid Mobile Number', message: 'Enter a valid 10-digit Indian mobile number (starts with 6-9).', type: 'error' });
      return;
    }
    try {
      if (custForm._editId) {
        await api.patch(`/customers/${custForm._editId}`, {
          name: custForm.name.trim(),
          phone: cleanPhone,
          town: custForm.town.trim(),
        });
      } else {
        await api.post('/customers', {
          name: custForm.name.trim(),
          phone: cleanPhone,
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
    if (maintSaving) return;
    if (!maintForm.equipmentId) {
      showAlert({ title: 'Equipment Required', message: 'Please select an equipment item first.', type: 'error' });
      return;
    }
    if (!maintForm.title || maintForm.title.trim().length < 2) {
      showAlert({ title: 'Title Required', message: 'Please enter an issue / service title (at least 2 characters).', type: 'error' });
      return;
    }
    if (maintForm.expectedReturnDate && maintForm.scheduledDate && maintForm.expectedReturnDate < maintForm.scheduledDate) {
      showAlert({ title: 'Invalid Date', message: 'Expected return date cannot be before start date.', type: 'error' });
      return;
    }
    const selectedEq = equipmentList.find((e) => e._id === maintForm.equipmentId);
    const isSerialized = selectedEq?.trackingType === 'serialized';
    const availAssets = isSerialized ? (selectedEq?.assets || []).filter((a) => a.status === 'available') : [];
    const qty = isSerialized ? 1 : Math.max(1, Number(maintForm.quantity || 1));
    const avail = selectedEq?.assetSummary?.available ?? selectedEq?.totalQuantity ?? 0;
    if (isSerialized && !maintForm._editId) {
      if (availAssets.length === 0) {
        showAlert({ title: 'No Available Units', message: 'No available unit to send for maintenance.', type: 'warning' });
        return;
      }
      if (!maintForm.assetId) {
        showAlert({ title: 'Select Unit', message: 'Please select which unit/asset is going for maintenance.', type: 'warning' });
        return;
      }
    } else if (!isSerialized && qty > avail) {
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
    setMaintSaving(true);
    try {
      if (maintForm._editId) {
        await api.patch(`/maintenance/${maintForm._editId}`, {
          title: maintForm.title.trim(),
          quantity: qty,
          scheduledDate: maintForm.scheduledDate || undefined,
          expectedReturnDate: maintForm.expectedReturnDate || null,
          customFields: customObj,
          costPaise: Math.round(Number(maintForm.costRupees || 0) * 100),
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
          costPaise: Math.round(Number(maintForm.costRupees || 0) * 100),
        });
      }
      setOpenAddMaint(false);
      setMaintForm({
        ...maintForm,
        _editId: null,
        assetId: '',
        title: '',
        costRupees: '',
        quantity: '1',
        scheduledDate: toYMD(new Date()),
        expectedReturnDate: '',
        customFields: [],
      });
      loadSection('maintenance');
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

  const completeMaintenance = (recOrId) => {
    const rec =
      typeof recOrId === 'string'
        ? maintenance.find((x) => x._id === recOrId) || { _id: recOrId, quantity: 1, returnedQuantity: 0 }
        : recOrId;
    const rem = Math.max(1, Number(rec.quantity || 1) - Number(rec.returnedQuantity || 0));
    if (rem > 1) {
      setMaintReturnQty(String(rem));
      setMaintReturnTarget(rec);
      return;
    }
    showConfirm({
      title: 'Complete Maintenance?',
      message: 'Mark this repair/service as completed and make the asset available again?',
      confirmText: 'Mark Completed',
      onConfirm: async () => {
        await api.patch(`/maintenance/${rec._id}`, { status: 'completed', returnQuantity: rem });
        if (detailMaint?._id === rec._id) setDetailMaint(null);
        loadSection('maintenance');
      },
    });
  };

  const submitMaintReturn = async () => {
    if (!maintReturnTarget || maintSaving) return;
    const rem = Math.max(1, Number(maintReturnTarget.quantity || 1) - Number(maintReturnTarget.returnedQuantity || 0));
    const qty = Math.floor(Number(maintReturnQty || 0));
    if (!qty || qty < 1 || qty > rem) {
      showAlert({ title: 'Invalid Quantity', message: `Enter a quantity between 1 and ${rem}.`, type: 'error' });
      return;
    }
    setMaintSaving(true);
    try {
      await api.patch(`/maintenance/${maintReturnTarget._id}`, {
        returnQuantity: qty,
        ...(qty >= rem ? { status: 'completed' } : {}),
      });
      setMaintReturnTarget(null);
      setDetailMaint(null);
      loadSection('maintenance');
    } catch (err) {
      showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not update maintenance', type: 'error' });
    } finally {
      setMaintSaving(false);
    }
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
            {['customers', 'maintenance', 'expenses', 'documents', 'team', 'branches', 'support'].includes(section) && (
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
                  {can('customers.create') && (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                      onPress={() => {
                        setCustForm({ _editId: null, name: '', phone: '', town: '' });
                        setOpenAddCust(true);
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
                      {(can('customers.edit') || can('customers.delete')) && (
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                          {can('customers.edit') && (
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
                      onPress={() => setOpenAddMaint(true)}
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

            {section === 'documents' && (() => {
              const getBadge = (d) => {
                if (d.status === 'expired') {
                  return { label: `Expired (${Math.abs(d.daysLeft || 0)}d ago)`, color: themeColors.danger, bg: 'rgba(239,68,68,0.12)' };
                }
                if (d.status === 'expiring_soon') {
                  return {
                    label: d.daysLeft === 0 ? 'Expires Today' : `Expires in ${d.daysLeft}d`,
                    color: '#D97706',
                    bg: 'rgba(245,158,11,0.14)',
                  };
                }
                return { label: `Valid (${d.daysLeft}d left)`, color: themeColors.success, bg: 'rgba(22,163,74,0.12)' };
              };
              const openNewDocModal = () => {
                setDocForm({
                  _editId: null,
                  targetType: 'general',
                  assetName: '',
                  equipmentId: '',
                  staffId: '',
                  docType: 'Insurance',
                  docNumber: '',
                  expiryDate: toYMD(new Date(Date.now() + 365 * 86400000)),
                  reminderDays: '30',
                  notes: '',
                });
                setOpenAddDoc(true);
              };
              return (
                <>
                  <View style={[cardStyle, { padding: 14 }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <View>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: themeColors.text }}>Documents & Expiry</Text>
                        <Text style={{ fontSize: 12, color: themeColors.textMuted, marginTop: 2 }}>
                          RC, Insurance, FC, Permit & Driver Licence
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: '#0891B2', marginBottom: 0, paddingHorizontal: 14, paddingVertical: 9 }]}
                        onPress={openNewDocModal}
                      >
                        <Text style={styles.primaryBtnText}>+ Add Doc</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {[
                        { key: 'expired', label: 'Expired', count: docSummary.expired || 0, color: themeColors.danger },
                        { key: 'expiring_soon', label: 'Expiring', count: docSummary.expiringSoon || 0, color: '#D97706' },
                        { key: 'valid', label: 'Valid', count: docSummary.valid || 0, color: themeColors.success },
                      ].map((s) => (
                        <TouchableOpacity
                          key={s.key}
                          onPress={() => setDocStatusFilter((prev) => (prev === s.key ? 'all' : s.key))}
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            borderRadius: 12,
                            alignItems: 'center',
                            backgroundColor: docStatusFilter === s.key ? s.color : themeColors.bg,
                            borderWidth: 1,
                            borderColor: docStatusFilter === s.key ? s.color : themeColors.border,
                          }}
                        >
                          <Text style={{ fontSize: 16, fontWeight: '900', color: docStatusFilter === s.key ? '#fff' : s.color }}>
                            {s.count}
                          </Text>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: docStatusFilter === s.key ? '#fff' : themeColors.textMuted }}>
                            {s.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {[
                        { key: 'all', label: `All (${docSummary.total || 0})` },
                        { key: 'expiring_soon', label: 'Expiring Soon' },
                        { key: 'expired', label: 'Expired' },
                        { key: 'valid', label: 'Valid' },
                      ].map((f) => {
                        const active = docStatusFilter === f.key;
                        return (
                          <TouchableOpacity
                            key={f.key}
                            onPress={() => setDocStatusFilter(f.key)}
                            style={{
                              paddingHorizontal: 12,
                              paddingVertical: 7,
                              borderRadius: 16,
                              backgroundColor: active ? '#0891B2' : themeColors.card,
                              borderWidth: 1,
                              borderColor: active ? '#0891B2' : themeColors.border,
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#fff' : themeColors.text }}>
                              {f.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </ScrollView>

                  {documents.length === 0 ? (
                    <View style={[cardStyle, { alignItems: 'center', paddingVertical: 32 }]}>
                      <Ionicons name="document-text-outline" size={34} color={themeColors.textMuted} />
                      <Text style={{ color: themeColors.textMuted, fontSize: fs(14), fontWeight: '700', marginTop: 8 }}>
                        No documents added yet.
                      </Text>
                    </View>
                  ) : (
                    documents.map((d) => {
                      const badge = getBadge(d);
                      const targetLabel =
                        d.assetName ||
                        d.equipmentId?.name ||
                        d.staffId?.userId?.name ||
                        business?.name ||
                        'General';
                      return (
                        <View key={d._id} style={cardStyle}>
                          <View style={styles.rowBetween}>
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              <Text style={[styles.itemTitle, { color: themeColors.text }]}>
                                {d.docType}{d.docNumber ? ` • ${d.docNumber}` : ''}
                              </Text>
                              <Text style={[styles.itemSub, { color: themeColors.textMuted, marginTop: 2 }]}>
                                {targetLabel}
                              </Text>
                            </View>
                            <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: badge.bg }}>
                              <Text style={{ fontSize: 11, fontWeight: '800', color: badge.color }}>{badge.label}</Text>
                            </View>
                          </View>
                          <Text style={{ fontSize: 12, color: themeColors.textMuted, marginTop: 6, fontWeight: '600' }}>
                            Expiry: {formatDate(d.expiryDate)}{d.notes ? `  •  ${d.notes}` : ''}
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                            <TouchableOpacity
                              style={[styles.smallBtn, { backgroundColor: '#0891B2' }]}
                              onPress={() => {
                                setDocForm({
                                  _editId: d._id,
                                  targetType: d.targetType || 'general',
                                  assetName: d.assetName || targetLabel,
                                  equipmentId: d.equipmentId?._id || '',
                                  staffId: d.staffId?._id || '',
                                  docType: d.docType || 'Insurance',
                                  docNumber: d.docNumber || '',
                                  expiryDate: toYMD(new Date(Date.now() + 365 * 86400000)),
                                  reminderDays: String(d.reminderDays || 30),
                                  notes: d.notes || '',
                                });
                                setOpenAddDoc(true);
                              }}
                            >
                              <Text style={styles.smallBtnText}>Renew</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.smallBtn, { backgroundColor: themeColors.primary }]}
                              onPress={() => {
                                setDocForm({
                                  _editId: d._id,
                                  targetType: d.targetType || 'general',
                                  assetName: d.assetName || targetLabel,
                                  equipmentId: d.equipmentId?._id || '',
                                  staffId: d.staffId?._id || '',
                                  docType: d.docType || 'Insurance',
                                  docNumber: d.docNumber || '',
                                  expiryDate: toYMD(new Date(d.expiryDate)),
                                  reminderDays: String(d.reminderDays || 30),
                                  notes: d.notes || '',
                                });
                                setOpenAddDoc(true);
                              }}
                            >
                              <Text style={styles.smallBtnText}>Edit</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.smallBtn, { backgroundColor: themeColors.danger }]}
                              onPress={() => {
                                showConfirm({
                                  title: 'Delete Document?',
                                  message: `Remove ${d.docType} (${targetLabel})?`,
                                  confirmText: 'Delete',
                                  danger: true,
                                  onConfirm: async () => {
                                    try {
                                      await api.delete(`/documents/${d._id}`);
                                      loadSection('documents');
                                    } catch (err) {
                                      showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not delete', type: 'error' });
                                    }
                                  },
                                });
                              }}
                            >
                              <Text style={styles.smallBtnText}>Delete</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })
                  )}
                  {renderLoadMoreBtn(documents.length)}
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
                spares: 'Spare Parts',
                transport: 'Transport',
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
                          setExpForm({
                            _editId: null,
                            category: 'fuel',
                            title: '',
                            amountRupees: '',
                            expenseDate: toYMD(new Date()),
                            notes: '',
                          });
                          setOpenAddExpense(true);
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
                                    await api.delete(`/expenses/${ex._id}`);
                                    loadSection('expenses');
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
                        const dayBookings = eventsForDay(ymd);
                        const count = dayBookings.length;
                        const isSel = ymd === selectedCalDate;
                        const isToday = ymd === todayKey;
                        const hasEvents = count > 0;
                        const isPast = ymd < todayKey;
                        const hasReturnDue = dayBookings.some(
                          (ev) =>
                            toDayKey(ev.endDate) === ymd &&
                            !['returned', 'completed', 'cancelled'].includes(ev.status)
                        );
                        const activeAccent = isPast ? '#DC2626' : hasReturnDue ? '#D97706' : '#16A34A';
                        const softTint = isPast ? '#FECACA' : hasReturnDue ? '#FDE68A' : '#BBF7D0';
                        const softText = isPast ? '#991B1B' : hasReturnDue ? '#92400E' : '#166534';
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

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' }} />
                        <Text style={{ fontSize: 11, fontWeight: '600', color: themeColors.textMuted }}>Active</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#D97706' }} />
                        <Text style={{ fontSize: 11, fontWeight: '600', color: themeColors.textMuted }}>Return Due</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' }} />
                        <Text style={{ fontSize: 11, fontWeight: '600', color: themeColors.textMuted }}>Past / Overdue</Text>
                      </View>
                    </View>

                    <View style={[styles.rowBetween, { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: themeColors.border }]}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, flex: 1 }}>
                        {selectedCalDate ? `Bookings on ${formatDate(selectedCalDate)} (${dayEvents.length})` : `All Scheduled (${dayEvents.length})`}
                      </Text>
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
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary }}>Today</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  {dayEvents.length === 0 ? (
                    <View style={[cardStyle, { alignItems: 'center', paddingVertical: 24 }]}>
                      <Text style={{ color: themeColors.textMuted, fontWeight: '600' }}>No bookings for this date</Text>
                    </View>
                  ) : (
                    dayEvents.map((ev) => {
                      const isReturnDueDay =
                        selectedCalDate &&
                        toDayKey(ev.endDate) === selectedCalDate &&
                        !['returned', 'completed', 'cancelled'].includes(ev.status);
                      return (
                        <View
                          key={ev._id}
                          style={[
                            cardStyle,
                            isReturnDueDay && { borderLeftWidth: 4, borderLeftColor: '#D97706' },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <Text style={[styles.itemTitle, { color: themeColors.text, flex: 1 }]}>
                              {ev.bookingNumber} — {ev.customerName}
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              {isReturnDueDay && (
                                <Text
                                  style={[
                                    styles.badge,
                                    {
                                      color: '#92400E',
                                      backgroundColor: '#FEF3C7',
                                      paddingHorizontal: 6,
                                      paddingVertical: 2,
                                      borderRadius: 6,
                                    },
                                  ]}
                                >
                                  RETURN DUE
                                </Text>
                              )}
                              <Text style={[styles.badge, { color: themeColors.primary }]}>{ev.status}</Text>
                            </View>
                          </View>
                          <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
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
                        { label: 'Other Expenses', value: formatINR(report.summary?.expensesCostPaise), color: '#EA580C' },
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
                          setStaffForm({ _editId: null, name: '', phone: '', email: '', password: '', canLogin: true, excludeFromBookingStaff: false, roleIds: [], branchIds: [] });
                          setOpenAddStaff(true);
                        }}
                      >
                        <Text style={styles.primaryBtnText}>+ Add Staff</Text>
                      </TouchableOpacity>
                    )}
                    {can('roles.manage') && (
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
                                  : (m.roleIds || []).map((r) => r.name).filter(Boolean).join(', ') || 'NO ROLE'}
                          </Text>
                        </View>
                        <Text style={[styles.itemSub, { color: themeColors.textMuted }]}>
                          {m.userId?.phone} • Status:{' '}
                          <Text style={{ color: isInactive ? themeColors.danger : '#16A34A', fontWeight: '700' }}>
                            {isInactive ? 'Inactive' : 'Active'}
                          </Text>
                          {(m.branchIds || []).length > 0 ? ` • ${m.branchIds.map((b) => b.name).filter(Boolean).join(', ')}` : ''}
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
                                    await api.patch(`/employees/${m._id}`, { status: nextStatus });
                                    loadSection('team');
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
                                      await api.patch(`/employees/${m._id}`, { canLogin: !hasLogin });
                                      loadSection('team');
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
                                setStaffForm({
                                  _editId: m._id,
                                  name: m.userId?.name || '',
                                  phone: m.userId?.phone || '',
                                  email: m.userId?.email || '',
                                  password: '',
                                  canLogin: m.canLogin !== false,
                                  excludeFromBookingStaff: !!m.excludeFromBookingStaff,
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
                    );
                  });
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
                    {can('roles.manage') && (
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
                    )}
                  </View>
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
                        setBranchForm({ _editId: null, name: '', town: '', phone: '', staffIds: [] });
                        setOpenAddBranch(true);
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
                      onPress={() => setOpenTicket(true)}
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
                      setBizForm({
                        name: business?.name || '',
                        phone: business?.phone || '',
                        address: business?.address || '',
                        town: business?.town || '',
                        district: business?.district || '',
                        pinCode: business?.pinCode || '',
                        gstin: business?.gstin || '',
                      });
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
                spares: 'Spare Parts',
                transport: 'Transport',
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
                          setExpForm({
                            _editId: detailExpense._id,
                            category: detailExpense.category || 'fuel',
                            title: detailExpense.title || '',
                            amountRupees: (detailExpense.amountPaise || 0) > 0 ? String(Math.round(detailExpense.amountPaise / 100)) : '',
                            expenseDate: ymd,
                            notes: detailExpense.notes || '',
                          });
                          setDetailExpense(null);
                          setOpenAddExpense(true);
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
                              await api.delete(`/expenses/${expId}`);
                              setDetailExpense(null);
                              loadSection('expenses');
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

        <Modal visible={openAddExpense} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenAddExpense(false)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>
                {expForm._editId ? 'Edit Expense' : 'Add Expense'}
              </Text>
              <TouchableOpacity onPress={() => setOpenAddExpense(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
              <Text style={[styles.label, { color: themeColors.textMuted }]}>Category<ReqStar /></Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {[
                  { key: 'fuel', label: 'Fuel / Petrol' },
                  { key: 'spares', label: 'Spare Parts' },
                  { key: 'transport', label: 'Transport' },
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
                        { backgroundColor: themeColors.card, borderColor: themeColors.border, marginRight: 0 },
                        active && { backgroundColor: '#EA580C', borderColor: '#EA580C' },
                      ]}
                    >
                      <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                        {c.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={[styles.label, { color: themeColors.textMuted }]}>Title / Description<ReqStar /></Text>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="e.g. Petrol for Delivery Van"
                value={expForm.title}
                onChangeText={(v) => setExpForm((p) => ({ ...p, title: v }))}
              />
              <Text style={[styles.label, { color: themeColors.textMuted }]}>Amount (₹)<ReqStar /></Text>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="e.g. 500"
                keyboardType="numeric"
                value={expForm.amountRupees}
                onChangeText={(v) => setExpForm((p) => ({ ...p, amountRupees: v }))}
              />
              <DatePickerField
                label="Expense Date *"
                value={expForm.expenseDate}
                onChange={(v) => setExpForm((p) => ({ ...p, expenseDate: v }))}
                themeColors={themeColors}
              />
              <Text style={[styles.label, { color: themeColors.textMuted, marginTop: 10 }]}>Notes (optional)</Text>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Any extra details"
                value={expForm.notes}
                onChangeText={(v) => setExpForm((p) => ({ ...p, notes: v }))}
              />
              <TouchableOpacity
                disabled={expSaving}
                style={[styles.primaryBtn, { backgroundColor: '#EA580C', marginTop: 10, opacity: expSaving ? 0.6 : 1 }]}
                onPress={async () => {
                  const title = expForm.title.trim();
                  const amt = Number(expForm.amountRupees || 0);
                  if (title.length < 2) {
                    showAlert({ title: 'Title Required', message: 'Enter an expense title (at least 2 characters).', type: 'error' });
                    return;
                  }
                  if (!amt || amt <= 0) {
                    showAlert({ title: 'Amount Required', message: 'Enter a valid expense amount greater than 0.', type: 'error' });
                    return;
                  }
                  setExpSaving(true);
                  try {
                    const payload = {
                      category: expForm.category,
                      title,
                      amountPaise: Math.round(amt * 100),
                      expenseDate: expForm.expenseDate ? new Date(`${expForm.expenseDate}T12:00:00`).toISOString() : new Date().toISOString(),
                      notes: expForm.notes.trim(),
                    };
                    if (expForm._editId) {
                      await api.patch(`/expenses/${expForm._editId}`, payload);
                    } else {
                      await api.post('/expenses', payload);
                    }
                    setOpenAddExpense(false);
                    loadSection('expenses');
                  } catch (err) {
                    showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not save expense', type: 'error' });
                  } finally {
                    setExpSaving(false);
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>
                  {expSaving ? 'Saving...' : expForm._editId ? 'Update Expense' : 'Save Expense'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </Modal>

        <Modal visible={openAddDoc} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenAddDoc(false)}>
          <View style={[styles.modalWrap, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>
                {docForm._editId ? 'Update / Renew Document' : 'Add Document & Expiry'}
              </Text>
              <TouchableOpacity onPress={() => setOpenAddDoc(false)}>
                <Ionicons name="close" size={26} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
              <Text style={[styles.label, { color: themeColors.textMuted }]}>Asset / Vehicle / Person Name<ReqStar /></Text>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="e.g. TN 74 AB 1234, JCB-01, Driver Kumar, Shop"
                value={docForm.assetName}
                onChangeText={(v) => setDocForm((p) => ({ ...p, assetName: v }))}
              />

              {(equipmentList.length > 0 || employees.length > 0) && (
                <>
                  <Text style={[styles.label, { color: themeColors.textMuted, fontSize: 11 }]}>
                    Quick Fill from Equipment / Staff (Optional)
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {equipmentList.map((eq) => {
                        const active = docForm.equipmentId === eq._id && docForm.assetName === eq.name;
                        return (
                          <TouchableOpacity
                            key={`eq-${eq._id}`}
                            onPress={() =>
                              setDocForm((p) => ({
                                ...p,
                                targetType: 'equipment',
                                equipmentId: eq._id,
                                staffId: '',
                                assetName: eq.name,
                              }))
                            }
                            style={[
                              styles.pill,
                              { backgroundColor: themeColors.card, borderColor: themeColors.border, marginRight: 0 },
                              active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                            ]}
                          >
                            <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                              {eq.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                      {employees.map((emp) => {
                        const empName = emp.userId?.name || emp.name || 'Staff';
                        const active = docForm.staffId === emp._id && docForm.assetName === empName;
                        return (
                          <TouchableOpacity
                            key={`st-${emp._id}`}
                            onPress={() =>
                              setDocForm((p) => ({
                                ...p,
                                targetType: 'staff',
                                staffId: emp._id,
                                equipmentId: '',
                                assetName: empName,
                              }))
                            }
                            style={[
                              styles.pill,
                              { backgroundColor: themeColors.card, borderColor: themeColors.border, marginRight: 0 },
                              active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                            ]}
                          >
                            <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                              {empName}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </ScrollView>
                </>
              )}

              <Text style={[styles.label, { color: themeColors.textMuted }]}>Document Type<ReqStar /></Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {['RC', 'Insurance', 'FC (Fitness)', 'Permit', 'PUC', 'Driving Licence', 'Calibration'].map((dt) => {
                    const active = docForm.docType === dt;
                    return (
                      <TouchableOpacity
                        key={dt}
                        onPress={() => setDocForm((p) => ({ ...p, docType: dt }))}
                        style={[
                          styles.pill,
                          { backgroundColor: themeColors.card, borderColor: themeColors.border, marginRight: 0 },
                          active && { backgroundColor: '#0891B2', borderColor: '#0891B2' },
                        ]}
                      >
                        <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                          {dt}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="e.g. Insurance, RC, Licence..."
                value={docForm.docType}
                onChangeText={(v) => setDocForm((p) => ({ ...p, docType: v }))}
              />

              <Text style={[styles.label, { color: themeColors.textMuted }]}>Document / Policy Number (Optional)</Text>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="e.g. TN74AB1234 / POL-9988"
                value={docForm.docNumber}
                onChangeText={(v) => setDocForm((p) => ({ ...p, docNumber: v }))}
              />

              <DatePickerField
                label="Expiry Date *"
                value={docForm.expiryDate}
                onChange={(v) => setDocForm((p) => ({ ...p, expiryDate: v }))}
                themeColors={themeColors}
              />

              <Text style={[styles.label, { color: themeColors.textMuted }]}>Notes (Optional)</Text>
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="e.g. New India Assurance / Agent phone"
                value={docForm.notes}
                onChangeText={(v) => setDocForm((p) => ({ ...p, notes: v }))}
              />

              <TouchableOpacity
                disabled={docSaving}
                style={[styles.primaryBtn, { backgroundColor: '#0891B2', opacity: docSaving ? 0.6 : 1 }]}
                onPress={async () => {
                  if (!docForm.assetName.trim()) {
                    showAlert({ title: 'Required', message: 'Enter asset / person name', type: 'warning' });
                    return;
                  }
                  if (!docForm.docType.trim()) {
                    showAlert({ title: 'Required', message: 'Enter document type', type: 'warning' });
                    return;
                  }
                  setDocSaving(true);
                  try {
                    const payload = {
                      targetType: docForm.targetType || 'general',
                      assetName: docForm.assetName.trim(),
                      equipmentId: docForm.equipmentId || null,
                      staffId: docForm.staffId || null,
                      docType: docForm.docType.trim(),
                      docNumber: docForm.docNumber.trim(),
                      expiryDate: docForm.expiryDate ? new Date(`${docForm.expiryDate}T12:00:00`).toISOString() : new Date().toISOString(),
                      reminderDays: Number(docForm.reminderDays || 30),
                      notes: docForm.notes.trim(),
                    };
                    if (docForm._editId) {
                      await api.patch(`/documents/${docForm._editId}`, payload);
                    } else {
                      await api.post('/documents', payload);
                    }
                    setOpenAddDoc(false);
                    loadSection('documents');
                  } catch (err) {
                    showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not save document', type: 'error' });
                  } finally {
                    setDocSaving(false);
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>
                  {docSaving ? 'Saving...' : docForm._editId ? 'Update Document' : 'Save Document'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </Modal>

        <Modal visible={openBizEdit} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenBizEdit(false)}>
          <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
            <View style={[styles.modalHeader, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>Company Details</Text>
              <TouchableOpacity onPress={() => setOpenBizEdit(false)}>
                <Ionicons name="close" size={24} color={themeColors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <Text style={{ color: themeColors.textMuted, fontSize: 12, marginBottom: 12 }}>
                Required fields are marked with *. Address and GSTIN are optional.
              </Text>
              <Text style={[styles.label, { color: themeColors.textMuted }]}>Company Name<ReqStar /></Text>
              <TextInput
                style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                placeholder="e.g. Sri Murugan Rentals"
                placeholderTextColor={themeColors.textMuted}
                value={bizForm.name}
                onChangeText={(v) => setBizForm((p) => ({ ...p, name: v }))}
              />
              <Text style={[styles.label, { color: themeColors.textMuted }]}>Company Phone Number<ReqStar /></Text>
              <TextInput
                style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                placeholder="e.g. 9876543210"
                placeholderTextColor={themeColors.textMuted}
                keyboardType="phone-pad"
                maxLength={10}
                value={bizForm.phone}
                onChangeText={(v) => setBizForm((p) => ({ ...p, phone: sanitizeIndianPhone(v) }))}
              />
              <Text style={[styles.label, { color: themeColors.textMuted }]}>Address</Text>
              <TextInput
                style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                placeholder="Street / Area"
                placeholderTextColor={themeColors.textMuted}
                value={bizForm.address}
                onChangeText={(v) => setBizForm((p) => ({ ...p, address: v }))}
              />
              <Text style={[styles.label, { color: themeColors.textMuted }]}>Town / City</Text>
              <TextInput
                style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                placeholder="e.g. Madurai"
                placeholderTextColor={themeColors.textMuted}
                value={bizForm.town}
                onChangeText={(v) => setBizForm((p) => ({ ...p, town: v }))}
              />
              <Text style={[styles.label, { color: themeColors.textMuted }]}>District</Text>
              <TextInput
                style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                placeholder="District"
                placeholderTextColor={themeColors.textMuted}
                value={bizForm.district}
                onChangeText={(v) => setBizForm((p) => ({ ...p, district: v }))}
              />
              <Text style={[styles.label, { color: themeColors.textMuted }]}>PIN Code</Text>
              <TextInput
                style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
                placeholder="e.g. 625001"
                placeholderTextColor={themeColors.textMuted}
                keyboardType="number-pad"
                value={bizForm.pinCode}
                onChangeText={(v) => setBizForm((p) => ({ ...p, pinCode: v }))}
              />
              <Text style={[styles.label, { color: themeColors.textMuted }]}>GSTIN (Optional)</Text>
              <TextInput
                style={[styles.input, { backgroundColor: themeColors.card, borderColor: themeColors.border, color: themeColors.text }]}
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
                onPress={async () => {
                  const trimmedName = bizForm.name.trim();
                  const trimmedPhone = bizForm.phone.trim();
                  if (!trimmedName || trimmedName.length < 2) {
                    showAlert({ title: 'Company Name Required', message: 'Please enter a company name (at least 2 characters).', type: 'error' });
                    return;
                  }
                  if (!isValidIndianPhone(trimmedPhone)) {
                    showAlert({ title: 'Invalid Phone Number', message: 'Please enter a valid 10-digit Indian mobile number (starts with 6-9).', type: 'error' });
                    return;
                  }
                  setBizSaving(true);
                  try {
                    const payload = {
                      name: trimmedName,
                      phone: trimmedPhone,
                      address: bizForm.address.trim(),
                      town: bizForm.town.trim(),
                      district: bizForm.district.trim(),
                      pinCode: bizForm.pinCode.trim(),
                      gstin: bizForm.gstin.trim().toUpperCase(),
                    };
                    const res = await api.patch('/business/settings', payload);
                    if (res.data?.business) setBusiness(res.data.business);
                    setOpenBizEdit(false);
                  } catch (err) {
                    showAlert({
                      title: 'Update Failed',
                      message: err.response?.data?.error || 'Could not update company details',
                      type: 'error',
                    });
                  } finally {
                    setBizSaving(false);
                  }
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>
                  {bizSaving ? 'Saving...' : 'Save Company Details'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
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
                placeholder="10-digit Mobile Number *"
                keyboardType="phone-pad"
                maxLength={10}
                value={custForm.phone}
                onChangeText={(v) => setCustForm({ ...custForm, phone: sanitizeIndianPhone(v) })}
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

                {rzpOrder.mode === 'live' ? (
                  <>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: '#16A34A', marginBottom: 8 }]}
                      onPress={() => {
                        const checkoutUrl =
                          `${API_URL}/razorpay/checkout` +
                          `?keyId=${encodeURIComponent(rzpOrder.keyId || '')}` +
                          `&orderId=${encodeURIComponent(rzpOrder.orderId || '')}` +
                          `&amount=${encodeURIComponent(String(rzpOrder.amountPaise || 0))}` +
                          `&name=${encodeURIComponent(business?.name || 'RentFlow')}` +
                          `&planName=${encodeURIComponent(`${rzpOrder.planName} (${rzpOrder.billingCycle})`)}` +
                          `&phone=${encodeURIComponent(business?.phone || user?.phone || '')}`;
                        Linking.openURL(checkoutUrl);
                      }}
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
                  {(can('customers.edit') || can('customers.delete')) && (
                    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                      {can('customers.edit') && (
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
                    <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted }}>
                        BOOKING HISTORY ({custBkPagination?.total ?? cBookings.length})
                      </Text>
                      {custBkLoading && <ActivityIndicator size="small" color={themeColors.primary} />}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                      <TextInput
                        style={[inputStyle, { flex: 1, marginBottom: 0, paddingVertical: 8, fontSize: 13 }]}
                        placeholderTextColor={themeColors.textMuted}
                        placeholder="Search booking # or item..."
                        value={custBkSearch}
                        onChangeText={setCustBkSearch}
                        onSubmitEditing={() => fetchCustomerBookings(cust._id, { page: 1, append: false, search: custBkSearch, status: custBkStatus })}
                      />
                      <TouchableOpacity
                        onPress={() => fetchCustomerBookings(cust._id, { page: 1, append: false, search: custBkSearch, status: custBkStatus })}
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
                          <Text style={[styles.fieldLabel, { color: themeColors.text }]}>Amount (₹)<ReqStar /></Text>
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

                {detailMaint.status !== 'completed' && (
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

        <Modal visible={!!maintReturnTarget} transparent animationType="fade" onRequestClose={() => setMaintReturnTarget(null)}>
          <TouchableOpacity
            style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
            activeOpacity={1}
            onPress={() => setMaintReturnTarget(null)}
          >
            <TouchableOpacity activeOpacity={1} style={[cardStyle, { padding: 18 }]}>
              <Text style={[styles.itemTitle, { color: themeColors.text, fontSize: fs(16), marginBottom: 6 }]}>
                Return from Maintenance
              </Text>
              <Text style={{ color: themeColors.textMuted, fontSize: fs(13), marginBottom: 12 }}>
                {maintReturnTarget?.equipmentId?.name} • Remaining:{' '}
                {Math.max(1, Number(maintReturnTarget?.quantity || 1) - Number(maintReturnTarget?.returnedQuantity || 0))} / {maintReturnTarget?.quantity || 1}
              </Text>
              <TextInput
                style={inputStyle}
                keyboardType="number-pad"
                placeholder="Quantity Returned *"
                placeholderTextColor={themeColors.textMuted}
                value={maintReturnQty}
                onChangeText={setMaintReturnQty}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  style={[styles.smallBtn, { flex: 1, backgroundColor: themeColors.border, paddingVertical: 12, alignItems: 'center' }]}
                  onPress={() => setMaintReturnTarget(null)}
                >
                  <Text style={{ color: themeColors.text, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={maintSaving}
                  style={[styles.smallBtn, { flex: 1, backgroundColor: themeColors.success, paddingVertical: 12, alignItems: 'center', opacity: maintSaving ? 0.6 : 1 }]}
                  onPress={submitMaintReturn}
                >
                  {maintSaving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.smallBtnText}>Confirm Return</Text>}
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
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
                      Select Equipment<ReqStar />
                    </Text>
                    <TouchableOpacity
                      onPress={() => setMaintForm({ ...maintForm, _pickerOpen: true })}
                      style={[
                        inputStyle,
                        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
                    {selectedEq?.trackingType === 'serialized' && !maintForm._editId ? (
                      <View style={{ marginBottom: 4 }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
                          Select Unit / Asset<ReqStar />
                        </Text>
                        {(() => {
                          const availAssets = (selectedEq.assets || []).filter((a) => a.status === 'available');
                          const selectedAsset = availAssets.find((a) => a._id === maintForm.assetId);
                          if (availAssets.length === 0) {
                            return (
                              <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.danger, marginBottom: 10 }}>
                                No available units for maintenance.
                              </Text>
                            );
                          }
                          return (
                            <TouchableOpacity
                              onPress={() => setMaintForm({ ...maintForm, _assetPickerOpen: true })}
                              style={[
                                inputStyle,
                                { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
                              ]}
                            >
                              <Text style={{ color: selectedAsset ? themeColors.text : themeColors.textMuted, fontWeight: '600' }}>
                                {selectedAsset
                                  ? `${selectedAsset.assetCode}${selectedAsset.serialNumber ? ` (${selectedAsset.serialNumber})` : ''}`
                                  : 'Choose unit / asset *...'}
                              </Text>
                              <Ionicons name="chevron-down" size={18} color={themeColors.textMuted} />
                            </TouchableOpacity>
                          );
                        })()}
                      </View>
                    ) : (
                      <TextInput
                        style={inputStyle}
                        placeholderTextColor={themeColors.textMuted}
                        placeholder="Quantity in Maintenance (e.g. 1)"
                        keyboardType="numeric"
                        value={String(maintForm.quantity ?? '1')}
                        onChangeText={(v) => setMaintForm({ ...maintForm, quantity: v })}
                      />
                    )}
                  </>
                );
              })()}
              <TextInput
                style={inputStyle}
                placeholderTextColor={themeColors.textMuted}
                placeholder="Issue / Service Title *"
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
                  minDate={toYMD(new Date())}
                  onChange={(v) => {
                    const nextExp = maintForm.expectedReturnDate && v > maintForm.expectedReturnDate ? v : maintForm.expectedReturnDate;
                    setMaintForm({ ...maintForm, scheduledDate: v, expectedReturnDate: nextExp });
                  }}
                  themeColors={themeColors}
                  style={{ flex: 1 }}
                />
                <DatePickerField
                  label="Expected Return Date"
                  value={maintForm.expectedReturnDate}
                  minDate={maintForm.scheduledDate || toYMD(new Date())}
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
              <View style={{ gap: 8, marginBottom: 14 }}>
                <TextInput
                  style={[inputStyle, { marginBottom: 0 }]}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="Field Name (e.g. Mechanic, Warranty, Bill No)"
                  value={maintForm._cfKey || ''}
                  onChangeText={(v) => setMaintForm({ ...maintForm, _cfKey: v })}
                />
                <TextInput
                  style={[inputStyle, { marginBottom: 0 }]}
                  placeholderTextColor={themeColors.textMuted}
                  placeholder="Value (e.g. Ravi, 6 Months)"
                  value={maintForm._cfVal || ''}
                  onChangeText={(v) => setMaintForm({ ...maintForm, _cfVal: v })}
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
                    if (!maintForm._cfKey?.trim()) return;
                    setMaintForm({
                      ...maintForm,
                      customFields: [...(maintForm.customFields || []), { key: maintForm._cfKey.trim(), value: maintForm._cfVal || '' }],
                      _cfKey: '',
                      _cfVal: '',
                    });
                  }}
                >
                  <Ionicons name="add-circle-outline" size={17} color={themeColors.primary} />
                  <Text style={{ color: themeColors.primary, fontWeight: '800', fontSize: 13 }}>Add Custom Field</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                disabled={maintSaving}
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary, opacity: maintSaving ? 0.6 : 1 }]}
                onPress={createMaintenance}
              >
                {maintSaving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryBtnText}>Save Record</Text>}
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
                        onPress={() => {
                          const firstAvail = (eq.assets || []).find((a) => a.status === 'available');
                          setMaintForm({ ...maintForm, equipmentId: eq._id, assetId: firstAvail?._id || '', _pickerOpen: false });
                        }}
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

            <Modal visible={!!maintForm._assetPickerOpen} transparent animationType="fade" onRequestClose={() => setMaintForm({ ...maintForm, _assetPickerOpen: false })}>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}
                activeOpacity={1}
                onPress={() => setMaintForm({ ...maintForm, _assetPickerOpen: false })}
              >
                <View style={{ backgroundColor: themeColors.card, borderRadius: 14, maxHeight: 360, padding: 14 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: themeColors.text, marginBottom: 10 }}>
                    Select Unit / Asset
                  </Text>
                  <ScrollView>
                    {(() => {
                      const eq = equipmentList.find((e) => e._id === maintForm.equipmentId);
                      const availAssets = (eq?.assets || []).filter((a) => a.status === 'available');
                      return availAssets.map((a) => {
                        const active = maintForm.assetId === a._id;
                        return (
                          <TouchableOpacity
                            key={a._id}
                            onPress={() => setMaintForm({ ...maintForm, assetId: a._id, _assetPickerOpen: false })}
                            style={{
                              paddingVertical: 12,
                              borderBottomWidth: 1,
                              borderBottomColor: themeColors.border,
                              flexDirection: 'row',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <Text style={{ color: active ? '#D97706' : themeColors.text, fontWeight: active ? '800' : '600' }}>
                              {a.assetCode}{a.serialNumber ? ` (${a.serialNumber})` : ''}
                            </Text>
                            {active && <Ionicons name="checkmark-circle" size={18} color="#D97706" />}
                          </TouchableOpacity>
                        );
                      });
                    })()}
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
                placeholder="Subject *"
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
                placeholder="10-digit Mobile Number *"
                keyboardType="phone-pad"
                maxLength={10}
                value={staffForm.phone}
                onChangeText={(v) => setStaffForm({ ...staffForm, phone: sanitizeIndianPhone(v) })}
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
                  <View style={[inputStyle, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 }]}>
                    <TextInput
                      style={{ flex: 1, paddingVertical: 11, fontSize: 15, color: themeColors.text }}
                      placeholderTextColor={themeColors.textMuted}
                      placeholder="App Password (min 6 chars)"
                      secureTextEntry={!showStaffPw}
                      value={staffForm.password}
                      onChangeText={(v) => setStaffForm({ ...staffForm, password: v })}
                    />
                    <TouchableOpacity onPress={() => setShowStaffPw((v) => !v)} style={{ padding: 6 }}>
                      <Ionicons name={showStaffPw ? 'eye-off-outline' : 'eye-outline'} size={20} color={themeColors.textMuted} />
                    </TouchableOpacity>
                  </View>
                  <View style={{ marginBottom: 14 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.textMuted, marginBottom: 6 }}>
                      Assign Role & Permissions<ReqStar />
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
                        'customers.view': 'View Customers', 'customers.create': 'Add Customers', 'customers.edit': 'Edit Customers', 'customers.delete': 'Delete Customers',
                        'bookings.view': 'View Bookings', 'bookings.create': 'Create Bookings',
                        'bookings.edit': 'Edit Bookings', 'bookings.confirm': 'Confirm Quotes',
                        'bookings.cancel': 'Cancel Bookings', 'dispatch.manage': 'Dispatch', 'returns.manage': 'Returns',
                        'maintenance.view': 'View Maintenance', 'maintenance.manage': 'Manage Maintenance',
                        'expenses.view': 'View Expenses', 'expenses.manage': 'Manage Expenses',
                        'invoices.view': 'View Invoices', 'invoices.create': 'Create Invoices',
                        'payments.view': 'View Payments', 'payments.record': 'Record Payments',
                        'employees.view': 'View Staff', 'employees.manage': 'Manage Staff',
                        'roles.view': 'View Roles', 'roles.manage': 'Manage Roles',
                        'branches.view': 'View Branches', 'branches.manage': 'Manage Branches',
                        'support.view': 'View Support', 'support.manage': 'Manage Support',
                        'subscription.view': 'View Subscription', 'subscription.manage': 'Manage Subscription',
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
              {staffForm.canLogin !== false && (
                <TouchableOpacity
                  onPress={() => setStaffForm((p) => ({ ...p, excludeFromBookingStaff: !p.excludeFromBookingStaff }))}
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
                style={[styles.primaryBtn, { backgroundColor: themeColors.primary }]}
                onPress={async () => {
                  try {
                    const cleanStaffPhone = sanitizeIndianPhone(staffForm.phone);
                    if (!staffForm.name.trim() || staffForm.name.trim().length < 2) {
                      showAlert({ title: 'Name Required', message: 'Enter staff name (at least 2 characters).', type: 'error' });
                      return;
                    }
                    if (!isValidIndianPhone(cleanStaffPhone)) {
                      showAlert({ title: 'Invalid Mobile Number', message: 'Enter a valid 10-digit Indian mobile number (starts with 6-9).', type: 'error' });
                      return;
                    }
                    const allowLogin = staffForm.canLogin !== false;
                    if (staffForm._editId) {
                      await api.patch(`/employees/${staffForm._editId}`, {
                        name: staffForm.name.trim(),
                        phone: cleanStaffPhone,
                        canLogin: allowLogin,
                        excludeFromBookingStaff: allowLogin ? !!staffForm.excludeFromBookingStaff : false,
                        branchIds: staffForm.branchIds || [],
                        ...(allowLogin ? { email: staffForm.email.trim(), roleIds: staffForm.roleIds || [] } : { roleIds: [] }),
                        ...(allowLogin && staffForm.password ? { password: staffForm.password } : {}),
                      });
                    } else {
                      await api.post('/employees', {
                        name: staffForm.name.trim(),
                        phone: cleanStaffPhone,
                        canLogin: allowLogin,
                        excludeFromBookingStaff: allowLogin ? !!staffForm.excludeFromBookingStaff : false,
                        branchIds: staffForm.branchIds || [],
                        ...(allowLogin ? { email: staffForm.email.trim(), password: staffForm.password || 'Staff@123', roleIds: staffForm.roleIds || [] } : {}),
                      });
                    }
                    setOpenAddStaff(false);
                    setStaffForm({ _editId: null, name: '', phone: '', email: '', password: '', canLogin: true, excludeFromBookingStaff: false, roleIds: [], branchIds: [] });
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
              {(() => {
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
                const allKeys = PERM_GROUPS.flatMap((g) => g.items.map((i) => i.key));
                const selectedCount = (roleForm.permissionKeys || []).length;
                const ROLE_PRESETS = [
                  {
                    label: 'Field / Driver',
                    keys: ['dashboard.view', 'bookings.view', 'dispatch.manage', 'returns.manage', 'customers.view', 'expenses.view'],
                  },
                  {
                    label: 'Front Desk / Billing',
                    keys: [
                      'dashboard.view', 'bookings.view', 'bookings.create', 'bookings.edit', 'bookings.confirm',
                      'customers.view', 'customers.create', 'customers.edit',
                      'invoices.view', 'invoices.create', 'payments.view', 'payments.record',
                    ],
                  },
                  {
                    label: 'Yard Manager',
                    keys: [
                      'dashboard.view', 'equipment.view', 'equipment.create', 'equipment.edit', 'assets.view', 'assets.manage',
                      'bookings.view', 'bookings.create', 'bookings.edit', 'bookings.confirm', 'dispatch.manage', 'returns.manage',
                      'maintenance.view', 'maintenance.manage', 'expenses.view', 'expenses.manage',
                      'customers.view', 'customers.create', 'employees.view',
                    ],
                  },
                  { label: 'Full Access', keys: allKeys },
                ];
                return (
                  <>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: themeColors.textMuted, marginBottom: 6 }}>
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
                        Select Permissions ({selectedCount}/{allKeys.length})
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          setRoleForm((prev) => ({
                            ...prev,
                            permissionKeys: (prev.permissionKeys || []).length === allKeys.length ? [] : allKeys,
                          }))
                        }
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: themeColors.primary }}>
                          {selectedCount === allKeys.length ? 'Clear All' : 'Select All'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    {PERM_GROUPS.map((sec) => {
                      const secKeys = sec.items.map((i) => i.key);
                      const secSelected = secKeys.filter((k) => (roleForm.permissionKeys || []).includes(k)).length;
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
                              <Text style={{ fontSize: 11, fontWeight: '800', color: allSecSelected ? themeColors.danger : themeColors.primary }}>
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
                                    active && { backgroundColor: themeColors.primary, borderColor: themeColors.primary },
                                  ]}
                                >
                                  <Ionicons
                                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                                    size={14}
                                    color={active ? '#fff' : themeColors.textMuted}
                                  />
                                  <Text style={[styles.pillText, { color: themeColors.text }, active && styles.pillTextActive]}>
                                    {p.label}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })}
                  </>
                );
              })()}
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
                maxLength={10}
                value={branchForm.phone}
                onChangeText={(v) => setBranchForm({ ...branchForm, phone: sanitizeIndianPhone(v) })}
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
                  const cleanBranchPhone = branchForm.phone.trim() ? sanitizeIndianPhone(branchForm.phone) : '';
                  if (cleanBranchPhone && !isValidIndianPhone(cleanBranchPhone)) {
                    showAlert({ title: 'Invalid Phone', message: 'Branch phone must be a valid 10-digit Indian mobile number (starts with 6-9).', type: 'error' });
                    return;
                  }
                  try {
                    if (branchForm._editId) {
                      await api.patch(`/branches/${branchForm._editId}`, {
                        name: branchForm.name.trim(),
                        town: branchForm.town.trim(),
                        phone: cleanBranchPhone,
                        staffIds: branchForm.staffIds || [],
                      });
                    } else {
                      await api.post('/branches', {
                        name: branchForm.name.trim(),
                        town: branchForm.town.trim(),
                        phone: cleanBranchPhone,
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

  const defaultMenuCards = [
    can('customers.view') && { key: 'customers', title: t.customers, sub: t.customersSub, icon: 'people', color: '#4F46E5' },
    can('bookings.view') && { key: 'calendar', title: t.calendar, sub: t.calendarSub, icon: 'calendar', color: '#0D9488' },
    can('maintenance.view') && { key: 'maintenance', title: t.maintenance, sub: t.maintenanceSub, icon: 'build', color: '#D97706' },
    can(['expenses.view', 'maintenance.view']) && { key: 'expenses', title: 'Expenses', sub: 'Petrol, spares & shop bills', icon: 'wallet', color: '#EA580C' },
    { key: 'documents', title: 'Documents & Expiry', sub: 'RC, Insurance, FC & Licence reminders', icon: 'document-text', color: '#0891B2' },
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
                },
              ]}
              onLongPress={() => {
                setReorderMode(true);
                setSelectedSwapKey(m.key);
              }}
              onPress={() => (reorderMode ? handleSwapTap(m.key) : loadSection(m.key))}
            >
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <View style={[styles.iconBox, { backgroundColor: `${m.color}18`, marginBottom: 0 }]}>
                  <Ionicons name={m.icon} size={22} color={m.color} />
                </View>
                {reorderMode && (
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
                )}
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
