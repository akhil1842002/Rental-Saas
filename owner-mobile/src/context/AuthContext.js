import { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api/client';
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
  },
  ta: {
    home: 'முகப்பு',
    bookings: 'முன்பதிவு',
    equipment: 'இயந்திரம்',
    more: 'மேலும்',
    newBooking: 'புதிய முன்பதிவு',
    monthlyRev: 'மாத வருவாய்',
    pendingBal: 'பாக்கி தொகை',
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
  },
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLang] = useState('en');
  const [themeMode, setThemeMode] = useState('light');

  const t = strings[lang] || strings.en;
  const themeColors = themeMode === 'dark' ? darkColors : lightColors;

  useEffect(() => {
    (async () => {
      try {
        const savedLang = await AsyncStorage.getItem('owner_lang');
        if (savedLang) setLang(savedLang);
        const savedTheme = await AsyncStorage.getItem('owner_theme');
        if (savedTheme) setThemeMode(savedTheme);
        const token = await AsyncStorage.getItem('owner_token');
        if (!token) {
          setLoading(false);
          return;
        }
        const res = await api.get('/users/me');
        setUser(res.data.user);
        const list = res.data.businesses || [];
        if (list[0]) {
          await AsyncStorage.setItem('owner_business_id', list[0]._id);
          setBusiness(list[0]);
        }
      } catch {
        await AsyncStorage.multiRemove(['owner_token', 'owner_business_id']);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = async (phoneOrEmail, password) => {
    const res = await api.post('/auth/login', { phoneOrEmail, password });
    await AsyncStorage.setItem('owner_token', res.data.accessToken);
    setUser(res.data.user);
    const list = res.data.businesses || [];
    if (list[0]) {
      await AsyncStorage.setItem('owner_business_id', list[0]._id);
      setBusiness(list[0]);
    }
    return res.data;
  };

  const loginWithOtp = async (phone, otp) => {
    const res = await api.post('/auth/otp/verify', { phone, otp });
    await AsyncStorage.setItem('owner_token', res.data.accessToken);
    setUser(res.data.user);
    const list = res.data.businesses || [];
    if (list[0]) {
      await AsyncStorage.setItem('owner_business_id', list[0]._id);
      setBusiness(list[0]);
    }
    return res.data;
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    await AsyncStorage.setItem('owner_token', res.data.accessToken);
    setUser(res.data.user);
    if (res.data.business) {
      await AsyncStorage.setItem('owner_business_id', res.data.business._id);
      setBusiness(res.data.business);
    }
    return res.data;
  };

  const logout = async () => {
    await AsyncStorage.multiRemove(['owner_token', 'owner_business_id']);
    setUser(null);
    setBusiness(null);
  };

  const toggleLanguage = async () => {
    const next = lang === 'en' ? 'ta' : 'en';
    setLang(next);
    await AsyncStorage.setItem('owner_lang', next);
  };

  const toggleTheme = async () => {
    const next = themeMode === 'light' ? 'dark' : 'light';
    setThemeMode(next);
    await AsyncStorage.setItem('owner_theme', next);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        business,
        loading,
        lang,
        t,
        themeMode,
        themeColors,
        login,
        loginWithOtp,
        register,
        logout,
        toggleLanguage,
        toggleTheme,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

