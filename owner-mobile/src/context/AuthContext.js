import { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, setSessionExpiredHandler } from '../api/client';
import { darkColors, lightColors } from '../theme';

const AuthContext = createContext(null);

export const strings = {
  en: {
    home: 'Home',
    bookings: 'Bookings',
    equipment: 'Equipment',
    more: 'More',
    newBooking: 'New Booking',
    monthlyRev: 'Monthly Revenue',
    pendingBal: 'Pending Balance',
    netProfit: 'Net Profit',
    staffPaid: 'Staff Paid',
    maintCost: 'Maintenance Cost',
    activeRentals: 'Active Rentals',
    availAssets: 'Available Assets',
    recentBookings: 'Recent Bookings',
    dispatch: 'Dispatch',
    returnItem: 'Return',
    pay: 'Pay',
    whatsapp: 'WhatsApp',
    todayRev: 'Today',
    todayBookings: 'Today',
    dueToday: 'Due Today',
    overdue: 'Overdue',
    quotations: 'Quotes',
    equipmentStock: 'Equipment Stock',
    availShort: 'Avail',
    rentedShort: 'Rented',
    maintShort: 'Maint',
    showAll: 'Show all',
    showLess: 'Show less',
    noEquipmentYet: 'No active equipment added yet',
    noBookingsYet: 'No bookings yet',
    dueAlerts: 'Due & Overdue Alerts',
    upcomingPickups: 'Upcoming Pickups (7 Days)',
    pickupLabel: 'Pickup',
    returnDueLabel: 'Return Due',
    viewAll: 'View All',
    noDataFound: 'No data found',
    loadingDashboard: 'Loading dashboard...',
    loadingBookings: 'Loading bookings...',
    loadingEquipment: 'Loading equipment...',
    loading: 'Loading...',
    searchBookings: 'Search booking #, customer, phone...',
    allFilter: 'All',
    upcomingFilter: 'Upcoming',
    confirmedFilter: 'Confirmed',
    activeFilter: 'Active',
    completedFilter: 'Completed',
    bookingDetails: 'Booking Details',
    billBreakdown: 'Bill & Security Deposit Breakdown',
    paymentHistory: 'Payment History',
    returnBatches: 'Return Batches',
    readings: 'Dispatch & Return Readings',
    addCharge: '+ Add Charge',
    pdfInvoice: 'PDF Invoice',
    extend: 'Extend',
    partialPay: 'Partial',
    addEquipment: '+ Add Equipment',
    bulkCsv: 'Bulk CSV',
    editEquipment: 'Edit Equipment',
    updateEquipment: 'Update Equipment',
    saveEquipment: 'Save Equipment',
    saveAndAddAnother: 'Save & Add Another',
    deleteLabel: 'Delete',
    customers: 'Customers',
    customersSub: 'Add & track dues',
    calendar: 'Calendar',
    calendarSub: 'Schedule & timeline',
    maintenance: 'Maintenance',
    maintenanceSub: 'Repairs & service',
    reports: 'Reports',
    reportsSub: 'Revenue & utilization',
    subscription: 'Subscription',
    subscriptionSub: 'Upgrade, cancel & refund',
    teamStaff: 'Team & Staff',
    teamStaffSub: 'Operators & staff',
    branches: 'Branches',
    branchesSub: 'Yards & locations',
    support: 'Support',
    supportSub: 'Help & tickets',
    mySettings: 'My Settings',
    mySettingsSub: 'Language, theme & font',
    appGuide: 'App Guide',
    appGuideSub: 'How to use RentFlow',
    languageLabel: 'App Language',
    themeLabel: 'Theme',
    fontSizeLabel: 'App Font Size',
    signOut: 'Sign Out',
    back: 'Back',
    addCustomer: '+ Add Customer',
    logMaintenance: '+ Log Breakdown / Service',
    addBranch: '+ Add Branch / Yard',
    raiseTicket: '+ Raise Support Ticket',
    noCustomers: 'No customers found',
    noMaintenance: 'No maintenance records found',
    noStaff: 'No staff members added yet',
    noBranches: 'No branches added yet',
    noTickets: 'No support tickets found',
  },
  ta: {
    home: 'முகப்பு',
    bookings: 'முன்பதிவு',
    equipment: 'இயந்திரம்',
    more: 'மேலும்',
    newBooking: 'புதிய முன்பதிவு',
    monthlyRev: 'மாத வருவாய்',
    pendingBal: 'பாக்கி தொகை',
    netProfit: 'நிகர லாபம்',
    staffPaid: 'பணியாளர் சம்பளம்',
    maintCost: 'பராமரிப்பு செலவு',
    activeRentals: 'நடப்பு வாடகை',
    availAssets: 'தயார் நிலை',
    recentBookings: 'சமீபத்திய முன்பதிவுகள்',
    dispatch: 'அனுப்பு',
    returnItem: 'திரும்பப் பெறு',
    pay: 'பணம் பெறு',
    whatsapp: 'வாட்ஸ்அப்',
    todayRev: 'இன்று',
    todayBookings: 'இன்று பதிவு',
    dueToday: 'இன்று திரும்பும்',
    overdue: 'தாமதம்',
    quotations: 'மதிப்பீடு',
    equipmentStock: 'இயந்திர இருப்பு',
    availShort: 'தயார்',
    rentedShort: 'வாடகை',
    maintShort: 'பழுது',
    showAll: 'அனைத்தும்',
    showLess: 'சுருக்கு',
    noEquipmentYet: 'இயந்திரங்கள் இன்னும் சேர்க்கப்படவில்லை',
    noBookingsYet: 'முன்பதிவுகள் இன்னும் இல்லை',
    dueAlerts: 'திரும்பப் பெற வேண்டியவை',
    upcomingPickups: 'வரவிருக்கும் முன்பதிவுகள் (7 நாட்கள்)',
    pickupLabel: 'எடுப்பு',
    returnDueLabel: 'திரும்பும் நாள்',
    viewAll: 'அனைத்தும்',
    noDataFound: 'தகவல் இல்லை',
    loadingDashboard: 'முகப்பு ஏற்றப்படுகிறது...',
    loadingBookings: 'முன்பதிவுகள் ஏற்றப்படுகிறது...',
    loadingEquipment: 'இயந்திரங்கள் ஏற்றப்படுகிறது...',
    loading: 'ஏற்றப்படுகிறது...',
    searchBookings: 'முன்பதிவு எண், பெயர், போன் தேடு...',
    allFilter: 'அனைத்தும்',
    upcomingFilter: 'வரவிருக்கும்',
    confirmedFilter: 'உறுதியானது',
    activeFilter: 'நடப்பு',
    completedFilter: 'முடிந்தது',
    bookingDetails: 'முன்பதிவு விவரம்',
    billBreakdown: 'பில் மற்றும் முன்பணம் விவரம்',
    paymentHistory: 'பணம் செலுத்திய விவரம்',
    returnBatches: 'பகுதி திரும்பல் விவரம்',
    readings: 'அனுப்பு மற்றும் திரும்பல் மீட்டர்',
    addCharge: '+ கூடுதல் கட்டணம்',
    pdfInvoice: 'PDF பில்',
    extend: 'நீட்டிப்பு',
    partialPay: 'பகுதி பணம்',
    addEquipment: '+ இயந்திரம் சேர்',
    bulkCsv: 'மொத்த CSV',
    editEquipment: 'இயந்திரம் திருத்து',
    updateEquipment: 'புதுப்பி',
    saveEquipment: 'சேமி',
    saveAndAddAnother: 'சேமி & மேலும் சேர்',
    deleteLabel: 'நீக்கு',
    customers: 'வாடிக்கையாளர்கள்',
    customersSub: 'வாடிக்கையாளர் & பாக்கி',
    calendar: 'நாட்காட்டி',
    calendarSub: 'முன்பதிவு அட்டவணை',
    maintenance: 'பராமரிப்பு',
    maintenanceSub: 'பழுது & சர்வீஸ்',
    reports: 'அறிக்கைகள்',
    reportsSub: 'வருவாய் & பயன்பாடு',
    subscription: 'சந்தா',
    subscriptionSub: 'திட்டம் மாற்றம் & புதுப்பிப்பு',
    teamStaff: 'குழு & பணியாளர்கள்',
    teamStaffSub: 'ஆபரேட்டர் & ஊழியர்கள்',
    branches: 'கிளைகள்',
    branchesSub: 'கிடங்கு & இடங்கள்',
    support: 'உதவி',
    supportSub: 'உதவி & புகார்கள்',
    mySettings: 'என் அமைப்புகள்',
    mySettingsSub: 'மொழி, தீம் & எழுத்து அளவு',
    appGuide: 'பயன்பாட்டு வழிகாட்டி',
    appGuideSub: 'எப்படி பயன்படுத்துவது',
    languageLabel: 'மொழி (Language)',
    themeLabel: 'தீம் (Theme)',
    fontSizeLabel: 'எழுத்து அளவு',
    signOut: 'வெளியேறு',
    back: 'பின்',
    addCustomer: '+ வாடிக்கையாளர் சேர்',
    logMaintenance: '+ பழுது / சர்வீஸ் பதிவு',
    addBranch: '+ கிளை சேர்',
    raiseTicket: '+ உதவி டிக்கெட்',
    noCustomers: 'வாடிக்கையாளர்கள் இல்லை',
    noMaintenance: 'பராமரிப்பு பதிவுகள் இல்லை',
    noStaff: 'பணியாளர்கள் இன்னும் சேர்க்கப்படவில்லை',
    noBranches: 'கிளைகள் இன்னும் சேர்க்கப்படவில்லை',
    noTickets: 'உதவி டிக்கெட்டுகள் இல்லை',
  },
  ml: {
    home: 'ഹോം',
    bookings: 'ബുക്കിംഗുകൾ',
    equipment: 'ഉപകരണങ്ങൾ',
    more: 'കൂടുതൽ',
    newBooking: 'പുതിയ ബുക്കിംഗ്',
    monthlyRev: 'മാസ വരുമാനം',
    pendingBal: 'ബാക്കി തുക',
    netProfit: 'ആകെ ലാഭം',
    staffPaid: 'സ്റ്റാഫ് ശമ്പളം',
    maintCost: 'അറ്റകുറ്റപ്പണി ചെലവ്',
    activeRentals: 'നിലവിലെ വാടക',
    availAssets: 'ലഭ്യമായവ',
    recentBookings: 'സമീപകാല ബുക്കിംഗുകൾ',
    dispatch: 'അയയ്ക്കുക',
    returnItem: 'തിരികെ വാങ്ങുക',
    pay: 'പണം വാങ്ങുക',
    whatsapp: 'വാട്ട്സ്ആപ്പ്',
    todayRev: 'ഇന്ന്',
    todayBookings: 'ഇന്നത്തെ ബുക്കിംഗ്',
    dueToday: 'ഇന്ന് തിരികെ',
    overdue: 'വൈകിയവ',
    quotations: 'ക്വട്ടേഷൻ',
    equipmentStock: 'ഉപകരണ സ്റ്റോക്ക്',
    availShort: 'ലഭ്യം',
    rentedShort: 'വാടക',
    maintShort: 'റിപ്പയർ',
    showAll: 'എല്ലാം കാണുക',
    showLess: 'ചുരുക്കുക',
    noEquipmentYet: 'ഉപകരണങ്ങൾ ഇതുവരെ ചേർത്തിട്ടില്ല',
    noBookingsYet: 'ബുക്കിംഗുകൾ ഇതുവരെ ഇല്ല',
    dueAlerts: 'തിരികെ ലഭിക്കാനുള്ളവ',
    upcomingPickups: 'വരാനിരിക്കുന്ന ബുക്കിംഗുകൾ (7 ദിവസം)',
    pickupLabel: 'പിക്കപ്പ്',
    returnDueLabel: 'തിരികെ നൽകേണ്ടത്',
    viewAll: 'എല്ലാം കാണുക',
    noDataFound: 'വിവരങ്ങളൊന്നുമില്ല',
    loadingDashboard: 'ഡാഷ്‌ബോർഡ് ലോഡ് ചെയ്യുന്നു...',
    loadingBookings: 'ബുക്കിംഗുകൾ ലോഡ് ചെയ്യുന്നു...',
    loadingEquipment: 'ഉപകരണങ്ങൾ ലോഡ് ചെയ്യുന്നു...',
    loading: 'ലോഡ് ചെയ്യുന്നു...',
    searchBookings: 'ബുക്കിംഗ് നമ്പർ, പേര്, ഫോൺ തിരയുക...',
    allFilter: 'എല്ലാം',
    upcomingFilter: 'വരാനിരിക്കുന്നവ',
    confirmedFilter: 'സ്ഥിരീകരിച്ചവ',
    activeFilter: 'സജീവം',
    completedFilter: 'പൂർത്തിയായത്',
    bookingDetails: 'ബുക്കിംഗ് വിവരങ്ങൾ',
    billBreakdown: 'ബിൽ & ഡെപ്പോസിറ്റ് വിവരങ്ങൾ',
    paymentHistory: 'പേയ്‌മെന്റ് ചരിത്രം',
    returnBatches: 'ഭാഗിക റിട്ടേൺ ബാച്ചുകൾ',
    readings: 'ഡിസ്പാച്ച് & റിട്ടേൺ റീഡിംഗ്',
    addCharge: '+ അധിക ചാർജ്',
    pdfInvoice: 'PDF ബിൽ',
    extend: 'നീട്ടുക',
    partialPay: 'ഭാഗിക തുക',
    addEquipment: '+ ഉപകരണം ചേർക്കുക',
    bulkCsv: 'ബൾക്ക് CSV',
    editEquipment: 'ഉപകരണം തിരുത്തുക',
    updateEquipment: 'അപ്‌ഡേറ്റ് ചെയ്യുക',
    saveEquipment: 'സേവ് ചെയ്യുക',
    saveAndAddAnother: 'സേവ് & മറ്റൊന്ന് ചേർക്കുക',
    deleteLabel: 'നീക്കം ചെയ്യുക',
    customers: 'ഉപഭോക്താക്കൾ',
    customersSub: 'ഉപഭോക്താക്കളും ബാക്കിയും',
    calendar: 'കലണ്ടർ',
    calendarSub: 'ഷെഡ്യൂൾ & ടൈംലൈൻ',
    maintenance: 'അറ്റകുറ്റപ്പണി',
    maintenanceSub: 'റിപ്പയർ & സർവീസ്',
    reports: 'റിപ്പോർട്ടുകൾ',
    reportsSub: 'വരുമാനവും ഉപയോഗവും',
    subscription: 'സബ്‌സ്‌ക്രിപ്ഷൻ',
    subscriptionSub: 'പ്ലാൻ മാറ്റം & പുതുക്കൽ',
    teamStaff: 'ടീം & സ്റ്റാഫ്',
    teamStaffSub: 'ഓപ്പറേറ്റർമാരും സ്റ്റാഫും',
    branches: 'ശാഖകൾ',
    branchesSub: 'യാർഡുകളും സ്ഥലങ്ങളും',
    support: 'സഹായം',
    supportSub: 'സഹായവും ടിക്കറ്റുകളും',
    mySettings: 'എന്റെ സെറ്റിംഗ്സ്',
    mySettingsSub: 'ഭാഷ, തീം & ഫോണ്ട് വലുപ്പം',
    appGuide: 'ആപ്പ് ഗൈഡ്',
    appGuideSub: 'ഉപയോഗിക്കേണ്ട വിധം',
    languageLabel: 'ഭാഷ (Language)',
    themeLabel: 'തീം (Theme)',
    fontSizeLabel: 'ഫോണ്ട് വലുപ്പം',
    signOut: 'ലോഗ് ഔട്ട്',
    back: 'തിരികെ',
    addCustomer: '+ ഉപഭോക്താവിനെ ചേർക്കുക',
    logMaintenance: '+ സർവീസ് ചേർക്കുക',
    addBranch: '+ ശാഖ ചേർക്കുക',
    raiseTicket: '+ സപ്പോർട്ട് ടിക്കറ്റ്',
    noCustomers: 'ഉപഭോക്താക്കളെ കണ്ടെത്തിയില്ല',
    noMaintenance: 'അറ്റകുറ്റപ്പണി രേഖകളില്ല',
    noStaff: 'സ്റ്റാഫുകളെ ഇതുവരെ ചേർത്തിട്ടില്ല',
    noBranches: 'ശാഖകൾ ഇതുവരെ ചേർത്തിട്ടില്ല',
    noTickets: 'സപ്പോർട്ട് ടിക്കറ്റുകളില്ല',
  },
};

const FONT_SCALES = {
  small: 0.9,
  normal: 1,
  large: 1.15,
  xl: 1.28,
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);
  const [planFeatures, setPlanFeatures] = useState(null);
  const [subscriptionExpired, setSubscriptionExpired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lang, setLang] = useState('en');
  const [themeMode, setThemeMode] = useState('light');
  const [fontPreset, setFontPresetState] = useState('normal');

  const t = strings[lang] || strings.en;
  const themeColors = themeMode === 'dark' ? darkColors : lightColors;
  const fontScale = FONT_SCALES[fontPreset] || 1;
  const fs = (size) => Math.round(size * fontScale);
  const isOwner = Boolean(business?.isOwner || user?.userType === 'business_owner');
  const permissions = Array.isArray(business?.permissions) ? business.permissions : [];
  const can = (perm) => {
    if (!business) return false;
    if (isOwner) return true;
    if (Array.isArray(perm)) return perm.some((p) => permissions.includes(p));
    return permissions.includes(perm);
  };

  const hasFeature = (featureKey) => {
    if (subscriptionExpired) return false;
    if (!planFeatures) return true;
    return Boolean(planFeatures[featureKey]);
  };

  const refreshPlanFeatures = async () => {
    try {
      const subRes = await api.get('/subscriptions/current');
      const feats = subRes?.data?.features || null;
      const sub = subRes?.data?.subscription || null;
      const isExpired = Boolean(
        sub &&
          (['expired', 'cancelled', 'suspended'].includes(sub.status) ||
            (sub.renewalDate && new Date(sub.renewalDate) < new Date()))
      );
      setPlanFeatures(feats);
      setSubscriptionExpired(isExpired);
      return feats;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setBusiness(null);
      setPlanFeatures(null);
      setSubscriptionExpired(false);
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const savedLang = await AsyncStorage.getItem('owner_lang');
        if (savedLang) setLang(savedLang);
        const savedTheme = await AsyncStorage.getItem('owner_theme');
        if (savedTheme) setThemeMode(savedTheme);
        const savedFont = await AsyncStorage.getItem('owner_font_preset');
        if (savedFont && FONT_SCALES[savedFont]) setFontPresetState(savedFont);
        const token = await AsyncStorage.getItem('owner_token');
        if (!token) {
          setLoading(false);
          return;
        }
        const res = await api.get('/users/me');
        const list = res.data.businesses || [];
        if (list[0]) {
          await AsyncStorage.setItem('owner_business_id', list[0]._id);
          setBusiness(list[0]);
        }
        setUser(res.data.user);
        refreshPlanFeatures();
      } catch {
        await AsyncStorage.multiRemove(['owner_token', 'owner_refresh_token', 'owner_business_id']);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const persistSessionTokens = async (data) => {
    const pairs = [['owner_token', data.accessToken]];
    if (data.refreshToken) {
      pairs.push(['owner_refresh_token', data.refreshToken]);
    }
    await AsyncStorage.multiSet(pairs);
  };

  const login = async (phoneOrEmail, password) => {
    const res = await api.post('/auth/login', { phoneOrEmail, password });
    await persistSessionTokens(res.data);
    const list = res.data.businesses || [];
    if (list[0]) {
      await AsyncStorage.setItem('owner_business_id', list[0]._id);
      setBusiness(list[0]);
    }
    setUser(res.data.user);
    refreshPlanFeatures();
    return res.data;
  };

  const loginWithGoogle = async (idToken) => {
    const res = await api.post('/auth/google', { idToken });
    if (res.data?.needsBusiness) {
      return {
        needsBusiness: true,
        googleProfile: res.data.googleProfile || { name: '', email: '' },
      };
    }
    await persistSessionTokens(res.data);
    const list = res.data.businesses || [];
    if (list[0]) {
      await AsyncStorage.setItem('owner_business_id', list[0]._id);
      setBusiness(list[0]);
    }
    setUser(res.data.user);
    refreshPlanFeatures();
    return { needsBusiness: false, ...res.data };
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    await persistSessionTokens(res.data);
    if (res.data.business) {
      await AsyncStorage.setItem('owner_business_id', res.data.business._id);
      setBusiness(res.data.business);
    }
    setUser(res.data.user);
    refreshPlanFeatures();
    return res.data;
  };

  const logout = async () => {
    await AsyncStorage.multiRemove(['owner_token', 'owner_refresh_token', 'owner_business_id']);
    try {
      const { GoogleSignin } = require('@react-native-google-signin/google-signin');
      await GoogleSignin.signOut().catch(() => {});
    } catch {
      // Native Google Sign-In module unavailable
    }
    setUser(null);
    setBusiness(null);
    setPlanFeatures(null);
    setSubscriptionExpired(false);
  };

  const toggleLanguage = async () => {
    const order = ['en', 'ta', 'ml'];
    const next = order[(order.indexOf(lang) + 1) % order.length];
    setLang(next);
    await AsyncStorage.setItem('owner_lang', next);
    if (user) {
      try {
        await api.patch('/users/me/language', { language: next });
      } catch {
        // best-effort sync until backend supports all locales
      }
    }
  };

  const setLanguage = async (nextLang) => {
    const next = strings[nextLang] ? nextLang : 'en';
    setLang(next);
    await AsyncStorage.setItem('owner_lang', next);
    if (user) {
      try {
        await api.patch('/users/me/language', { language: next });
      } catch {
        // best-effort sync until backend supports all locales
      }
    }
  };

  const toggleTheme = async () => {
    const next = themeMode === 'light' ? 'dark' : 'light';
    setThemeMode(next);
    await AsyncStorage.setItem('owner_theme', next);
  };

  const setFontPreset = async (preset) => {
    const next = FONT_SCALES[preset] ? preset : 'normal';
    setFontPresetState(next);
    await AsyncStorage.setItem('owner_font_preset', next);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        business,
        setBusiness,
        planFeatures,
        setPlanFeatures,
        subscriptionExpired,
        setSubscriptionExpired,
        hasFeature,
        refreshPlanFeatures,
        isOwner,
        permissions,
        can,
        loading,
        lang,
        t,
        themeMode,
        themeColors,
        fontPreset,
        fontScale,
        fs,
        setFontPreset,
        login,
        loginWithGoogle,
        register,
        logout,
        toggleLanguage,
        setLanguage,
        toggleTheme,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

