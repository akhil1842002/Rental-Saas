import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReqStar } from '../components/ReqStar';
import { FastTextInput, flushAllFastInputs } from '../components/FastInput';
import { Ionicons } from '@expo/vector-icons';
import {
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, API_URL } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import { isValidIndianPhone, sanitizeIndianPhone } from '../utils/format';
import { colors, shadow } from '../theme';
import { formatINR } from '../utils/format';
import { formatRazorpayError, isNativeRazorpayAvailable, openNativeRazorpay } from '../utils/razorpay';

const GOOGLE_WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();

let GoogleSignin = null;
let googleStatusCodes = null;
try {
  const gsi = require('@react-native-google-signin/google-signin');
  GoogleSignin = gsi.GoogleSignin;
  googleStatusCodes = gsi.statusCodes;
} catch {
  // Native module is only available in custom dev client / standalone Android build
}

export function LoginScreen() {
  const { login, loginWithGoogle, register } = useAuth();
  const { showAlert, showConfirm } = usePopup();
  const [mode, setMode] = useState('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);
  const [showRegConfirmPw, setShowRegConfirmPw] = useState(false);
  const [plans, setPlans] = useState([]);
  const [errors, setErrors] = useState({});
  const [reg, setReg] = useState({
    ownerName: '',
    businessName: '',
    phone: '',
    email: '',
    isWhatsappNumber: true,
    town: 'Marthandam',
    planId: '',
    useFreeTrial: true,
    password: '',
    confirmPassword: '',
  });
  const [googleIdToken, setGoogleIdToken] = useState('');
  const [googleProfile, setGoogleProfile] = useState(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [regBillingCycle, setRegBillingCycle] = useState('monthly'); // 'monthly' | 'annual'
  const [regRzpOrder, setRegRzpOrder] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (GoogleSignin && GOOGLE_WEB_CLIENT_ID) {
      try {
        GoogleSignin.configure({
          webClientId: GOOGLE_WEB_CLIENT_ID,
          scopes: ['profile', 'email'],
        });
      } catch {
        // Ignore configure error until user taps button
      }
    }
  }, []);

  const clearGoogleState = () => {
    setGoogleIdToken('');
    setGoogleProfile(null);
    if (GoogleSignin) {
      GoogleSignin.signOut().catch(() => {});
    }
  };

  const handleGoogleAuth = async () => {
    if (googleLoading || loading) return;
    if (!GoogleSignin) {
      showAlert({
        title: 'Rebuild Required',
        message: 'Google Sign-In requires a fresh Android build after installing the native package. Run npm run android:install or build a new APK.',
        type: 'warning',
      });
      return;
    }
    if (!GOOGLE_WEB_CLIENT_ID) {
      showAlert({
        title: 'Google Setup Pending',
        message: 'Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in owner-mobile/.env and rebuild to enable Google Sign-In.',
        type: 'warning',
      });
      return;
    }
    setGoogleLoading(true);
    try {
      GoogleSignin.configure({
        webClientId: GOOGLE_WEB_CLIENT_ID,
        scopes: ['profile', 'email'],
      });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      await GoogleSignin.signOut().catch(() => {});
      const signInRes = await GoogleSignin.signIn();
      if (signInRes?.type === 'cancelled') return;
      const idToken = signInRes?.data?.idToken || '';
      if (!idToken) {
        showAlert({
          title: 'Google Sign-In Failed',
          message: 'Could not get Google ID token. Check that your Web Client ID and Android SHA-1 are configured in Google Cloud Console.',
          type: 'error',
        });
        return;
      }
      const authRes = await loginWithGoogle(idToken);
      if (authRes?.needsBusiness) {
        const gp = authRes.googleProfile || {
          name: signInRes?.data?.user?.name || '',
          email: signInRes?.data?.user?.email || '',
        };
        const openRegisterWithGoogle = () => {
          setGoogleIdToken(idToken);
          setGoogleProfile(gp);
          setErrors({});
          setReg((prev) => ({
            ...prev,
            ownerName: prev.ownerName || gp.name || '',
            email: gp.email || '',
            password: '',
            confirmPassword: '',
          }));
          setMode('register');
        };
        if (mode === 'login') {
          if (GoogleSignin) {
            GoogleSignin.signOut().catch(() => {});
          }
          showConfirm({
            title: 'No Account Found',
            message: `No owner or staff account is linked to ${gp.email}.\n\nStaff member? Ask your owner to link this Gmail in Team & Staff, or sign in with your Mobile + Password.\n\nNew business owner? Tap "Register Business" to continue.`,
            confirmText: 'Register Business',
            cancelText: 'Back to Sign In',
            onConfirm: openRegisterWithGoogle,
          });
        } else {
          openRegisterWithGoogle();
          showAlert({
            title: 'One Quick Step',
            message: 'Google verified! Enter your Business Name and Mobile Number to finish creating your account.',
            type: 'info',
          });
        }
      }
    } catch (err) {
      const code = err?.code || '';
      if (code === googleStatusCodes?.SIGN_IN_CANCELLED || code === googleStatusCodes?.IN_PROGRESS) {
        return;
      }
      if (code === googleStatusCodes?.PLAY_SERVICES_NOT_AVAILABLE) {
        showAlert({
          title: 'Play Services Unavailable',
          message: 'Please update Google Play Services on this device and try again.',
          type: 'error',
        });
        return;
      }
      showAlert({
        title: 'Google Sign-In Failed',
        message: err?.response?.data?.error || err?.message || 'Could not sign in with Google',
        type: 'error',
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  useEffect(() => {
    api
      .get('/plans')
      .then((planRes) => {
        const pList = planRes.data.plans || [];
        setPlans(pList);
        const first = pList.find((x) => x.monthlyPricePaise === 0) || pList[0];
        setReg((prev) => {
          const validExisting = pList.find((x) => x._id === prev.planId);
          const chosen = validExisting || first;
          return {
            ...prev,
            planId: chosen?._id || '',
            useFreeTrial: chosen ? chosen.monthlyPricePaise === 0 : true,
          };
        });
      })
      .catch(() => {});
  }, [mode]);

  const validateLogin = () => {
    const errs = {};
    if (!phone.trim()) errs.loginPhone = 'Mobile number or email is compulsory';
    if (!password) errs.loginPassword = 'Password is compulsory';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateRegister = () => {
    const errs = {};
    if (!reg.ownerName.trim() || reg.ownerName.trim().length < 2) {
      errs.ownerName = 'Owner full name is compulsory (min 2 characters)';
    }
    if (!reg.businessName.trim() || reg.businessName.trim().length < 2) {
      errs.businessName = 'Business / yard name is compulsory';
    }
    if (!isValidIndianPhone(reg.phone)) {
      errs.phone = 'Enter a valid 10-digit Indian mobile number (starts with 6-9)';
    }
    if (reg.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reg.email.trim())) {
      errs.email = 'Enter a valid email address';
    }
    if (!googleIdToken) {
      if (!reg.password || reg.password.length < 6) {
        errs.password = 'Password is compulsory (minimum 6 characters)';
      }
      if (!reg.confirmPassword) {
        errs.confirmPassword = 'Please confirm your password';
      } else if (reg.password !== reg.confirmPassword) {
        errs.confirmPassword = 'Passwords do not match — please re-enter';
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleLogin = async () => {
    flushAllFastInputs();
    if (!validateLogin()) return;
    setLoading(true);
    try {
      await login(phone, password);
    } catch (err) {
      showAlert({
        title: 'Login Failed',
        message: err.response?.data?.error || 'Check your credentials and API server',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    flushAllFastInputs();
    if (!validateRegister()) return;
    const isPaid = selectedPlan && selectedPlan.monthlyPricePaise > 0 && !reg.useFreeTrial;
    setLoading(true);
    try {
      if (isPaid) {
        const orderRes = await api.post('/auth/register/create-order', {
          planId: selectedPlan._id,
          billingCycle: regBillingCycle,
          phone: reg.phone.trim(),
        });
        setRegRzpOrder({ ...orderRes.data, method: 'upi' });
        return;
      }
      const { confirmPassword, ...payload } = reg;
      await register({
        ...payload,
        email: reg.email.trim(),
        ...(googleIdToken ? { googleIdToken, password: '' } : {}),
        billingCycle: 'trial',
      });
    } catch (err) {
      showAlert({
        title: 'Registration Failed',
        message: err.response?.data?.error || 'Could not create business',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const completeRegRazorpay = async () => {
    if (!regRzpOrder || loading) return;
    if (regRzpOrder.mode === 'live') {
      if (!isNativeRazorpayAvailable()) {
        showAlert({
          title: 'Rebuild Required',
          message: 'Rebuild the Android app (npm run android:install) to enable in-app Razorpay checkout, or start with the Free Trial and upgrade later.',
          type: 'warning',
        });
        return;
      }
      setLoading(true);
      try {
        const resp = await openNativeRazorpay({
          description: `${regRzpOrder.planName} (${regRzpOrder.billingCycle})`,
          currency: regRzpOrder.currency || 'INR',
          key: regRzpOrder.keyId,
          amount: String(regRzpOrder.amountPaise),
          name: 'RentFlow',
          order_id: regRzpOrder.orderId,
          prefill: {
            email: reg.email.trim(),
            contact: reg.phone.trim(),
            name: reg.ownerName.trim(),
          },
          theme: { color: '#4F46E5' },
        });
        const { confirmPassword, ...payload } = reg;
        await register({
          ...payload,
          email: reg.email.trim(),
          ...(googleIdToken ? { googleIdToken, password: '' } : {}),
          useFreeTrial: false,
          billingCycle: regBillingCycle,
          razorpayOrderId: resp.razorpay_order_id || regRzpOrder.orderId,
          razorpayPaymentId: resp.razorpay_payment_id,
          razorpaySignature: resp.razorpay_signature,
          paymentMethod: regRzpOrder.method || 'upi',
        });
        setRegRzpOrder(null);
      } catch (err) {
        const { cancelled, message } = formatRazorpayError(err);
        if (!cancelled && __DEV__) console.error('[Razorpay]', err);
        showAlert({
          title: cancelled ? 'Payment Cancelled' : 'Payment / Registration Failed',
          message,
          type: cancelled ? 'info' : 'warning',
        });
      } finally {
        setLoading(false);
      }
      return;
    }
    const paymentId = `pay_demo_${Date.now()}`;
    setLoading(true);
    try {
      const { confirmPassword, ...payload } = reg;
      await register({
        ...payload,
        email: reg.email.trim(),
        ...(googleIdToken ? { googleIdToken, password: '' } : {}),
        useFreeTrial: false,
        billingCycle: regBillingCycle,
        razorpayOrderId: regRzpOrder.orderId,
        razorpayPaymentId: paymentId,
        paymentMethod: regRzpOrder.method || 'upi',
      });
      setRegRzpOrder(null);
    } catch (err) {
      showAlert({
        title: 'Payment / Registration Failed',
        message: err.response?.data?.error || 'Could not complete registration',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const selectedPlan = plans.find((p) => p._id === reg.planId);
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: Math.max(18, insets.top + 8), paddingBottom: Math.max(18, insets.bottom + 8) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.card, shadow]}>
          <View style={styles.logoBadge}>
            <Text style={styles.logoText}>R</Text>
          </View>
          <Text style={styles.title}>RentFlow Owner</Text>
          <Text style={styles.subtitle}>Equipment Rental Management App</Text>

          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[styles.tabBtn, mode === 'login' && styles.tabBtnActive]}
              onPress={() => {
                setErrors({});
                setShowLoginPw(false);
                setShowRegPw(false);
                setShowRegConfirmPw(false);
                clearGoogleState();
                setMode('login');
              }}
            >
              <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>Sign In</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabBtn, mode === 'register' && styles.tabBtnActive]}
              onPress={() => {
                setErrors({});
                setShowLoginPw(false);
                setShowRegPw(false);
                setShowRegConfirmPw(false);
                setMode('register');
              }}
            >
              <Text style={[styles.tabText, mode === 'register' && styles.tabTextActive]}>
                Register Business
              </Text>
            </TouchableOpacity>
          </View>

          {mode === 'login' ? (
            <>
              <Text style={styles.label}>Mobile Number or Email<ReqStar /></Text>
              <FastTextInput
                style={[styles.input, errors.loginPhone && styles.inputError]}
                placeholder="10-digit mobile or email"
                autoCapitalize="none"
                value={phone}
                onChangeText={(v) => {
                  setErrors((p) => ({ ...p, loginPhone: '' }));
                  setPhone(v);
                }}
              />
              {errors.loginPhone && <Text style={styles.errorText}>{errors.loginPhone}</Text>}

              <Text style={styles.label}>Password<ReqStar /></Text>
              <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 }, errors.loginPassword && styles.inputError]}>
                <FastTextInput
                  style={{ flex: 1, paddingVertical: 11, fontSize: 14, color: '#0F172A' }}
                  placeholder="Enter password"
                  placeholderTextColor="#94A3B8"
                  autoComplete="off"
                  importantForAutofill="no"
                  secureTextEntry={!showLoginPw}
                  value={password}
                  onChangeText={(v) => {
                    setErrors((p) => ({ ...p, loginPassword: '' }));
                    setPassword(v);
                  }}
                />
                <TouchableOpacity onPress={() => setShowLoginPw((v) => !v)} style={{ padding: 6 }}>
                  <Ionicons name={showLoginPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                </TouchableOpacity>
              </View>
              {errors.loginPassword && <Text style={styles.errorText}>{errors.loginPassword}</Text>}

              <TouchableOpacity style={styles.btn} onPress={handleLogin} disabled={loading || googleLoading}>
                <Text style={styles.btnText}>{loading ? 'Signing in...' : 'Sign In'}</Text>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 14, gap: 10 }}>
                <View style={{ flex: 1, height: 1, backgroundColor: '#E2E8F0' }} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#94A3B8' }}>OR</Text>
                <View style={{ flex: 1, height: 1, backgroundColor: '#E2E8F0' }} />
              </View>

              <TouchableOpacity
                onPress={handleGoogleAuth}
                disabled={googleLoading || loading}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  borderWidth: 1,
                  borderColor: '#CBD5E1',
                  backgroundColor: '#FFFFFF',
                  borderRadius: 12,
                  paddingVertical: 13,
                  opacity: googleLoading || loading ? 0.6 : 1,
                }}
              >
                <Image
                  source={require('../../assets/google-g.png')}
                  style={{ width: 20, height: 20 }}
                  resizeMode="contain"
                />
                <Text style={{ color: '#0F172A', fontWeight: '700', fontSize: 14 }}>
                  {googleLoading ? 'Connecting Google...' : 'Continue with Google'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  showAlert({
                    title: 'Reset Password',
                    message: 'If your account uses Gmail, tap "Continue with Google" above to sign in directly. Otherwise, contact RentFlow support to reset your password.',
                    type: 'info',
                  })
                }
                style={{ alignItems: 'center', marginTop: 12 }}
              >
                <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>
                  Forgot Password?
                </Text>
              </TouchableOpacity>

              <View
                style={{
                  marginTop: 12,
                  backgroundColor: '#F8FAFC',
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <Ionicons name="information-circle-outline" size={16} color="#64748B" style={{ marginTop: 1 }} />
                <Text style={{ flex: 1, fontSize: 11.5, color: '#475569', lineHeight: 16 }}>
                  Staff member? Sign in using the mobile number and password provided by your owner. If your owner has linked your Gmail, you can also use Google Login.
                </Text>
              </View>

              {__DEV__ && (
                <TouchableOpacity
                  style={styles.demoBtn}
                  onPress={() => {
                    setErrors({});
                    setPhone('9876543210');
                    setPassword('Owner@123');
                  }}
                >
                  <Text style={styles.demoText}>Use Demo Owner (9876543210 / Owner@123)</Text>
                </TouchableOpacity>
              )}
            </>
          ) : (
            <>
              {googleProfile ? (
                <View
                  style={{
                    backgroundColor: '#F0FDF4',
                    borderWidth: 1,
                    borderColor: '#86EFAC',
                    borderRadius: 12,
                    padding: 10,
                    marginBottom: 12,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name="checkmark-circle" size={22} color="#16A34A" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#166534' }}>
                        Verified with Google
                      </Text>
                      <Text style={{ fontSize: 11, color: '#15803D' }} numberOfLines={1}>
                        {googleProfile.email}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        clearGoogleState();
                        setReg((prev) => ({ ...prev, email: '' }));
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>Change</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={{ fontSize: 11, color: '#166534', marginTop: 6 }}>
                    Staff member? Go back to Sign In and use your Mobile + Password.
                  </Text>
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    onPress={handleGoogleAuth}
                    disabled={googleLoading || loading}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                      borderWidth: 1,
                      borderColor: '#CBD5E1',
                      backgroundColor: '#FFFFFF',
                      borderRadius: 12,
                      paddingVertical: 12,
                      marginBottom: 10,
                      opacity: googleLoading || loading ? 0.6 : 1,
                    }}
                  >
                    <Image
                      source={require('../../assets/google-g.png')}
                      style={{ width: 20, height: 20 }}
                      resizeMode="contain"
                    />
                    <Text style={{ color: '#0F172A', fontWeight: '700', fontSize: 14 }}>
                      {googleLoading ? 'Connecting Google...' : 'Sign up faster with Google'}
                    </Text>
                  </TouchableOpacity>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 10 }}>
                    <View style={{ flex: 1, height: 1, backgroundColor: '#E2E8F0' }} />
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#94A3B8' }}>OR ENTER DETAILS</Text>
                    <View style={{ flex: 1, height: 1, backgroundColor: '#E2E8F0' }} />
                  </View>
                </>
              )}

              <Text style={styles.label}>Owner Name<ReqStar /></Text>
              <FastTextInput
                style={[styles.input, errors.ownerName && styles.inputError]}
                placeholder="Your full name"
                value={reg.ownerName}
                onChangeText={(v) => {
                  setErrors((p) => ({ ...p, ownerName: '' }));
                  setReg((prev) => ({ ...prev, ownerName: v }));
                }}
              />
              {errors.ownerName && <Text style={styles.errorText}>{errors.ownerName}</Text>}

              <Text style={styles.label}>Business / Yard Name<ReqStar /></Text>
              <FastTextInput
                style={[styles.input, errors.businessName && styles.inputError]}
                placeholder="Shown on app & bills"
                value={reg.businessName}
                onChangeText={(v) => {
                  setErrors((p) => ({ ...p, businessName: '' }));
                  setReg((prev) => ({ ...prev, businessName: v }));
                }}
              />
              {errors.businessName && <Text style={styles.errorText}>{errors.businessName}</Text>}

              <Text style={styles.label}>Mobile Number<ReqStar /></Text>
              <FastTextInput
                style={[styles.input, errors.phone && styles.inputError]}
                placeholder="10-digit mobile number"
                keyboardType="phone-pad"
                maxLength={14}
                value={reg.phone}
                onChangeText={(v) => {
                  if (errors.phone) setErrors((prev) => ({ ...prev, phone: '' }));
                  setReg((prev) => ({ ...prev, phone: v }));
                }}
                onBlur={() => {
                  const cleaned = sanitizeIndianPhone(reg.phone);
                  if (cleaned !== reg.phone) setReg((prev) => ({ ...prev, phone: cleaned }));
                }}
              />
              {errors.phone && <Text style={styles.errorText}>{errors.phone}</Text>}

              <TouchableOpacity
                onPress={() => setReg({ ...reg, isWhatsappNumber: !reg.isWhatsappNumber })}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingVertical: 8,
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: reg.isWhatsappNumber ? '#F0FDF4' : '#F8FAFC',
                  borderWidth: 1,
                  borderColor: reg.isWhatsappNumber ? '#16A34A' : '#E2E8F0',
                  marginBottom: 10,
                }}
              >
                <Ionicons
                  name={reg.isWhatsappNumber ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={reg.isWhatsappNumber ? '#16A34A' : '#64748B'}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                    This is my WhatsApp number
                  </Text>
                  <Text style={{ fontSize: 11, color: '#64748B' }}>
                    {reg.isWhatsappNumber
                      ? 'Invoices can be shared via WhatsApp'
                      : 'Invoices will use SMS sharing instead'}
                  </Text>
                </View>
              </TouchableOpacity>

              {!googleProfile && (
                <>
                  <Text style={styles.label}>Email (Optional)</Text>
                  <FastTextInput
                    style={[styles.input, errors.email && styles.inputError]}
                    placeholder="e.g. owner@business.com (optional)"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={reg.email}
                    onChangeText={(v) => {
                      setErrors((prev) => ({ ...prev, email: '' }));
                      setReg((prev) => ({ ...prev, email: v }));
                    }}
                  />
                  {errors.email && <Text style={styles.errorText}>{errors.email}</Text>}
                </>
              )}

              <Text style={styles.label}>Town / Area</Text>
              <FastTextInput
                style={styles.input}
                placeholder="e.g. Marthandam"
                value={reg.town}
                onChangeText={(v) => setReg((prev) => ({ ...prev, town: v }))}
              />

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <Text style={[styles.label, { marginBottom: 0 }]}>Select Plan</Text>
                <View style={{ flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 8, padding: 2 }}>
                  {[
                    { key: 'monthly', label: 'Monthly' },
                    { key: 'annual', label: 'Annual' },
                  ].map((c) => {
                    const active = regBillingCycle === c.key;
                    return (
                      <TouchableOpacity
                        key={c.key}
                        onPress={() => setRegBillingCycle(c.key)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 6,
                          backgroundColor: active ? colors.primary : 'transparent',
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#fff' : '#475569' }}>
                          {c.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
                {plans.map((p) => {
                  const isSelected = reg.planId === p._id;
                  const isFree = p.monthlyPricePaise === 0;
                  const pricePaise = regBillingCycle === 'annual' ? p.annualPricePaise : p.monthlyPricePaise;
                  return (
                    <TouchableOpacity
                      key={p._id}
                      onPress={() =>
                        setReg({
                          ...reg,
                          planId: p._id,
                          useFreeTrial: isFree,
                        })
                      }
                      style={[
                        styles.planCard,
                        isSelected && styles.planCardActive,
                      ]}
                    >
                      <Text style={[styles.planName, isSelected && { color: colors.primary }]}>
                        {p.name}
                      </Text>
                      <Text style={styles.planPrice}>
                        {isFree
                          ? `Free / ${p.trialDays || 14}d`
                          : `${formatINR(pricePaise)}/${regBillingCycle === 'annual' ? 'yr' : 'mo'}`}
                      </Text>
                      <Text style={styles.planTrial}>
                        {isFree
                          ? `${p.trialDays || 14}d Free Trial`
                          : regBillingCycle === 'annual'
                            ? 'Billed Annually'
                            : 'Billed Monthly'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={styles.featuresBox}>
                <Text style={styles.featuresTitle}>
                  {selectedPlan?.monthlyPricePaise === 0
                    ? `Free Trial Includes (${selectedPlan?.trialDays || 14} Days):`
                    : `${selectedPlan?.name || 'Plan'} Features:`}
                </Text>
                <Text style={styles.featuresLimits}>
                  {selectedPlan?.monthlyPricePaise === 0 ? `${selectedPlan?.trialDays || 14}d trial • ` : ''}
                  {(selectedPlan?.limits?.maxEquipment ?? 25)} equip •{' '}
                  {(selectedPlan?.limits?.maxAssets ?? 25)} units •{' '}
                  {(selectedPlan?.limits?.maxStaff ?? 3)} staff • {(selectedPlan?.limits?.maxBranches ?? 1)}{' '}
                  {Number(selectedPlan?.limits?.maxBranches ?? 1) === 1 ? 'branch' : 'branches'}
                </Text>
                {(selectedPlan?.features?.length
                  ? selectedPlan.features
                  : ['Fast Phone Bookings', 'Conflict-free Calendar', 'WhatsApp Bills', 'Tamil & English']
                ).map((f) => (
                  <Text key={f} style={styles.featureItem}>
                    ✓ {f}
                  </Text>
                ))}
              </View>

              {!googleProfile && (
                <>
                  <Text style={styles.label}>Password<ReqStar /></Text>
                  <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 }, errors.password && styles.inputError]}>
                    <FastTextInput
                      style={{ flex: 1, paddingVertical: 11, fontSize: 14, color: '#0F172A' }}
                      placeholder="Minimum 6 characters"
                      placeholderTextColor="#94A3B8"
                      autoComplete="off"
                      importantForAutofill="no"
                      secureTextEntry={!showRegPw}
                      value={reg.password}
                      onChangeText={(v) => {
                        setErrors((prev) => ({ ...prev, password: '' }));
                        setReg((prev) => ({ ...prev, password: v }));
                      }}
                    />
                    <TouchableOpacity onPress={() => setShowRegPw((v) => !v)} style={{ padding: 6 }}>
                      <Ionicons name={showRegPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                    </TouchableOpacity>
                  </View>
                  {errors.password && <Text style={styles.errorText}>{errors.password}</Text>}

                  <Text style={styles.label}>Confirm Password<ReqStar /></Text>
                  <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 }, errors.confirmPassword && styles.inputError]}>
                    <FastTextInput
                      style={{ flex: 1, paddingVertical: 11, fontSize: 14, color: '#0F172A' }}
                      placeholder="Re-enter password"
                      placeholderTextColor="#94A3B8"
                      autoComplete="off"
                      importantForAutofill="no"
                      secureTextEntry={!showRegConfirmPw}
                      value={reg.confirmPassword}
                      onChangeText={(v) => {
                        setErrors((prev) => ({ ...prev, confirmPassword: '' }));
                        setReg((prev) => ({ ...prev, confirmPassword: v }));
                      }}
                    />
                    <TouchableOpacity onPress={() => setShowRegConfirmPw((v) => !v)} style={{ padding: 6 }}>
                      <Ionicons name={showRegConfirmPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                    </TouchableOpacity>
                  </View>
                  {errors.confirmPassword && <Text style={styles.errorText}>{errors.confirmPassword}</Text>}
                </>
              )}

              <TouchableOpacity style={styles.btn} onPress={handleRegister} disabled={loading || googleLoading}>
                <Text style={styles.btnText}>
                  {loading
                    ? 'Please wait...'
                    : selectedPlan?.monthlyPricePaise === 0 || reg.useFreeTrial
                    ? googleProfile ? 'Create Business & Start Trial' : 'Start Free Trial'
                    : `Pay ${formatINR(regBillingCycle === 'annual' ? selectedPlan?.annualPricePaise : selectedPlan?.monthlyPricePaise)} & Register`}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        <Text style={{ textAlign: 'center', fontSize: 12, color: colors.textMuted, marginTop: 14, paddingHorizontal: 12, lineHeight: 18 }}>
          By continuing, you agree to our{' '}
          <Text
            style={{ color: colors.primary, fontWeight: '700', textDecorationLine: 'underline' }}
            onPress={() => Linking.openURL(`${API_URL.replace(/\/api\/v1\/?$/, '')}/terms`).catch(() => {})}
          >
            Terms &amp; Conditions
          </Text>
          {' '}and{' '}
          <Text
            style={{ color: colors.primary, fontWeight: '700', textDecorationLine: 'underline' }}
            onPress={() => Linking.openURL(`${API_URL.replace(/\/api\/v1\/?$/, '')}/privacy-policy`).catch(() => {})}
          >
            Privacy Policy
          </Text>
          .
        </Text>
      </ScrollView>

      <Modal visible={!!regRzpOrder} transparent animationType="fade" onRequestClose={() => setRegRzpOrder(null)}>
        <View style={styles.dropdownOverlay}>
          {regRzpOrder && (
            <View style={styles.dropdownModal}>
              <View style={{ backgroundColor: '#1D4ED8', marginHorizontal: -18, marginTop: -18, padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16, marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800' }}>Razorpay Checkout</Text>
                    <Text style={{ color: '#DBEAFE', fontSize: 11, fontWeight: '600' }}>
                      {regRzpOrder.mode === 'live' ? 'Live Mode' : 'Test / Demo Mode'} • {regRzpOrder.orderId}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setRegRzpOrder(null)}>
                    <Ionicons name="close" size={22} color="#fff" />
                  </TouchableOpacity>
                </View>
                <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 10 }}>
                  {formatINR(regRzpOrder.amountPaise)}
                </Text>
                <Text style={{ color: '#DBEAFE', fontSize: 12 }}>
                  {regRzpOrder.planName} ({regRzpOrder.billingCycle}) • {reg.businessName || 'New Business'}
                </Text>
              </View>

              <Text style={styles.label}>SELECT PAYMENT METHOD</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                {[
                  { key: 'upi', label: 'UPI' },
                  { key: 'card', label: 'Card' },
                  { key: 'netbanking', label: 'NetBanking' },
                ].map((m) => {
                  const active = regRzpOrder.method === m.key;
                  return (
                    <TouchableOpacity
                      key={m.key}
                      onPress={() => setRegRzpOrder((p) => ({ ...p, method: m.key }))}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: active ? colors.primary : '#E2E8F0',
                        backgroundColor: active ? '#EEF2FF' : '#F8FAFC',
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: active ? colors.primary : '#475569' }}>
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {regRzpOrder.mode === 'live' ? (
                <>
                  <Text style={{ fontSize: 13, color: '#475569', marginBottom: 14, lineHeight: 19 }}>
                    Tap below to pay securely via UPI, Card, or NetBanking inside the app.
                  </Text>
                  <TouchableOpacity
                    style={[styles.btn, { backgroundColor: '#16A34A', marginTop: 0, marginBottom: 8 }]}
                    onPress={completeRegRazorpay}
                    disabled={loading}
                  >
                    <Text style={styles.btnText}>
                      {loading ? 'Processing...' : `Pay ${formatINR(regRzpOrder.amountPaise)} via Razorpay`}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.demoBtn, { marginTop: 0 }]}
                    onPress={() => setRegRzpOrder(null)}
                    disabled={loading}
                  >
                    <Text style={styles.demoText}>Close</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.btn, { backgroundColor: '#16A34A', marginTop: 0, marginBottom: 8 }]}
                    onPress={completeRegRazorpay}
                    disabled={loading}
                  >
                    <Text style={styles.btnText}>
                      {loading ? 'Registering...' : `Pay ${formatINR(regRzpOrder.amountPaise)} (Simulate Success)`}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.demoBtn, { marginTop: 0, backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' }]}
                    onPress={() => {
                      setRegRzpOrder(null);
                      showAlert({ title: 'Payment Failed', message: 'Demo payment was declined. Account was not created.', type: 'error' });
                    }}
                  >
                    <Text style={[styles.demoText, { color: '#DC2626' }]}>Simulate Payment Failed</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.primaryLight },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 18 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  logoBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  logoText: { color: '#fff', fontSize: 22, fontWeight: '800' },
  title: { fontSize: 24, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 14, color: colors.textMuted, marginBottom: 16 },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tabBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  tabBtnActive: { backgroundColor: colors.card },
  tabText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  tabTextActive: { color: colors.primary, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '700', color: colors.text, marginBottom: 5 },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger, backgroundColor: '#FEF2F2' },
  errorText: { color: colors.danger, fontSize: 12, fontWeight: '600', marginTop: -8, marginBottom: 10 },
  dropdownBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 12,
  },
  dropdownText: { fontSize: 15, fontWeight: '600', color: colors.text },
  dropdownOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  dropdownModal: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dropdownModalTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 12 },
  dropdownItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  dropdownItemActive: { backgroundColor: colors.primaryLight },
  dropdownItemText: { fontSize: 15, color: colors.text },
  catPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    marginRight: 8,
  },
  catPillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  catText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  catTextActive: { color: colors.primary, fontWeight: '700' },
  planCard: {
    width: 125,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    marginRight: 10,
  },
  planCardActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  planName: { fontSize: 14, fontWeight: '800', color: colors.text },
  planPrice: { fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 2 },
  planTrial: { fontSize: 11, fontWeight: '600', color: colors.secondary, marginTop: 4 },
  featuresBox: {
    backgroundColor: colors.secondaryLight,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  featuresTitle: { fontSize: 13, fontWeight: '800', color: colors.text, marginBottom: 2 },
  featuresLimits: { fontSize: 11, fontWeight: '600', color: colors.textMuted, marginBottom: 6 },
  featureItem: { fontSize: 12, color: colors.text, marginBottom: 2 },
  trialBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.secondaryLight,
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  trialTitle: { fontSize: 13, fontWeight: '800', color: colors.text },
  trialSub: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  btn: {
    backgroundColor: colors.primary,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  demoBtn: { marginTop: 14, paddingVertical: 10, alignItems: 'center' },
  demoText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
});
