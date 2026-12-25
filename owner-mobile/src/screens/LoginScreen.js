import { useEffect, useState } from 'react';
import { ReqStar } from '../components/ReqStar';
import { Ionicons } from '@expo/vector-icons';
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, API_URL } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePopup } from '../context/PopupContext';
import { isValidIndianPhone, sanitizeIndianPhone } from '../utils/format';
import { colors, shadow } from '../theme';
import { formatINR } from '../utils/format';

export function LoginScreen() {
  const { login, loginWithOtp, register } = useAuth();
  const { showAlert } = usePopup();
  const [mode, setMode] = useState('login');
  const [loginMethod, setLoginMethod] = useState('password'); // 'password' | 'otp'
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [otpChannel, setOtpChannel] = useState('whatsapp');
  const [loginOtp, setLoginOtp] = useState('');
  const [loginOtpSent, setLoginOtpSent] = useState(false);
  const [loginOtpHint, setLoginOtpHint] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showForgotPw, setShowForgotPw] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);
  const [showRegConfirmPw, setShowRegConfirmPw] = useState(false);
  const [plans, setPlans] = useState([]);
  const [errors, setErrors] = useState({});
  const [reg, setReg] = useState({
    ownerName: '',
    businessName: '',
    phone: '',
    isWhatsappNumber: true,
    otp: '',
    town: 'Marthandam',
    planId: '',
    useFreeTrial: true,
    password: '',
    confirmPassword: '',
  });
  const [regOtpHint, setRegOtpHint] = useState('');
  const [regBillingCycle, setRegBillingCycle] = useState('monthly'); // 'monthly' | 'annual'
  const [regRzpOrder, setRegRzpOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotHint, setForgotHint] = useState('');

  const handleSendOtp = async () => {
    if (!forgotPhone.trim()) {
      showAlert({ title: 'Required', message: 'Enter your registered phone or email', type: 'error' });
      return;
    }
    try {
      const res = await api.post('/auth/forgot-password', { phoneOrEmail: forgotPhone.trim() });
      setForgotStep(2);
      setForgotHint(
        res.data.demoOtp
          ? `OTP: ${res.data.demoOtp} (valid 10 mins)`
          : 'OTP sent to your registered contact'
      );
    } catch (err) {
      showAlert({ title: 'Failed', message: err.response?.data?.error || 'Could not send OTP', type: 'error' });
    }
  };

  const handleResetPassword = async () => {
    if (!forgotOtp.trim() || forgotNewPass.length < 6) {
      showAlert({ title: 'Invalid Input', message: 'Enter the 6-digit OTP and a password (min 6 chars)', type: 'error' });
      return;
    }
    try {
      await api.post('/auth/reset-password', {
        phoneOrEmail: forgotPhone.trim(),
        otp: forgotOtp.trim(),
        newPassword: forgotNewPass,
      });
      setForgotOpen(false);
      setForgotStep(1);
      setForgotOtp('');
      setForgotNewPass('');
      setPhone(forgotPhone.trim());
      setPassword('');
      showAlert({ title: 'Password Reset', message: 'Your password has been updated. Please sign in.', type: 'success' });
    } catch (err) {
      showAlert({ title: 'Reset Failed', message: err.response?.data?.error || 'Could not reset password', type: 'error' });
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
    if (!reg.password || reg.password.length < 6) {
      errs.password = 'Password is compulsory (minimum 6 characters)';
    }
    if (!reg.confirmPassword) {
      errs.confirmPassword = 'Please confirm your password';
    } else if (reg.password !== reg.confirmPassword) {
      errs.confirmPassword = 'Passwords do not match — please re-enter';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleLogin = async () => {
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

  const handleSendLoginOtp = async () => {
    if (!isValidIndianPhone(phone)) {
      setErrors({ ...errors, loginPhone: 'Enter a valid 10-digit Indian mobile number (starts with 6-9)' });
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/auth/otp/send', {
        phone: phone.trim(),
        channel: otpChannel,
        purpose: 'login',
      });
      setLoginOtpSent(true);
      setLoginOtpHint(
        res.data.demoOtp
          ? `Demo ${res.data.channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} OTP: ${res.data.demoOtp}`
          : res.data.message
      );
    } catch (err) {
      showAlert({ title: 'OTP Failed', message: err.response?.data?.error || 'Could not send OTP', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyLoginOtp = async () => {
    if (!phone.trim() || !loginOtp.trim()) {
      showAlert({ title: 'Required', message: 'Enter mobile number and 6-digit OTP', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      await loginWithOtp(phone.trim(), loginOtp.trim());
    } catch (err) {
      showAlert({ title: 'OTP Login Failed', message: err.response?.data?.error || 'Invalid or expired OTP', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleSendRegOtp = async () => {
    if (!isValidIndianPhone(reg.phone)) {
      setErrors({ ...errors, phone: 'Enter a valid 10-digit Indian mobile number (starts with 6-9)' });
      return;
    }
    try {
      const channel = reg.isWhatsappNumber ? 'whatsapp' : 'sms';
      const res = await api.post('/auth/otp/send', {
        phone: reg.phone.trim(),
        channel,
        purpose: 'register',
      });
      setRegOtpHint(
        res.data.demoOtp
          ? `Demo ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} OTP: ${res.data.demoOtp}`
          : res.data.message
      );
    } catch (err) {
      showAlert({ title: 'OTP Failed', message: err.response?.data?.error || 'Could not send OTP', type: 'error' });
    }
  };

  const handleRegister = async () => {
    if (!validateRegister()) return;
    const isPaid = selectedPlan && selectedPlan.monthlyPricePaise > 0 && !reg.useFreeTrial;
    if (isPaid && (!reg.otp || reg.otp.trim().length < 4)) {
      setErrors((prev) => ({ ...prev, regOtp: 'Please tap Send OTP and enter the 6-digit OTP before paying' }));
      showAlert({ title: 'OTP Required', message: 'Verify your mobile number with OTP before paying.', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      if (isPaid) {
        const orderRes = await api.post('/auth/register/create-order', {
          planId: selectedPlan._id,
          billingCycle: regBillingCycle,
          phone: reg.phone.trim(),
          otp: reg.otp.trim(),
        });
        setRegRzpOrder({ ...orderRes.data, method: 'upi' });
        return;
      }
      const { confirmPassword, ...payload } = reg;
      await register({ ...payload, billingCycle: 'trial' });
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
    if (!regRzpOrder) return;
    const paymentId = `pay_demo_${Date.now()}`;
    setLoading(true);
    try {
      const { confirmPassword, ...payload } = reg;
      await register({
        ...payload,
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

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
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
                setMode('login');
              }}
            >
              <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>Sign In</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabBtn, mode === 'register' && styles.tabBtnActive]}
              onPress={() => {
                setErrors({});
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
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                {[
                  { key: 'password', label: 'Password' },
                  { key: 'otp', label: 'OTP Login' },
                ].map((m) => {
                  const active = loginMethod === m.key;
                  return (
                    <TouchableOpacity
                      key={m.key}
                      onPress={() => {
                        setLoginMethod(m.key);
                        setErrors({});
                      }}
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
                      <Text style={{ fontSize: 12, fontWeight: '700', color: active ? colors.primary : '#64748B' }}>
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>
                {loginMethod === 'otp' ? 'Registered Mobile Number *' : 'Mobile Number or Email *'}
              </Text>
              <TextInput
                style={[styles.input, errors.loginPhone && styles.inputError]}
                placeholder="e.g. 9876543210"
                keyboardType={loginMethod === 'otp' ? 'phone-pad' : 'default'}
                maxLength={loginMethod === 'otp' ? 10 : undefined}
                value={phone}
                onChangeText={(v) => {
                  setErrors({ ...errors, loginPhone: '' });
                  setPhone(loginMethod === 'otp' ? sanitizeIndianPhone(v) : v);
                }}
                autoCapitalize="none"
              />
              {errors.loginPhone && <Text style={styles.errorText}>{errors.loginPhone}</Text>}

              {loginMethod === 'password' ? (
                <>
                  <Text style={styles.label}>Password<ReqStar /></Text>
                  <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 }, errors.loginPassword && styles.inputError]}>
                    <TextInput
                      style={{ flex: 1, paddingVertical: 11, fontSize: 14, color: '#0F172A' }}
                      placeholder="Enter password"
                      placeholderTextColor="#94A3B8"
                      autoComplete="off"
                      importantForAutofill="no"
                      secureTextEntry={!showLoginPw}
                      value={password}
                      onChangeText={(v) => {
                        setErrors({ ...errors, loginPassword: '' });
                        setPassword(v);
                      }}
                    />
                    <TouchableOpacity onPress={() => setShowLoginPw((v) => !v)} style={{ padding: 6 }}>
                      <Ionicons name={showLoginPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                    </TouchableOpacity>
                  </View>
                  {errors.loginPassword && <Text style={styles.errorText}>{errors.loginPassword}</Text>}

                  <TouchableOpacity style={styles.btn} onPress={handleLogin} disabled={loading}>
                    <Text style={styles.btnText}>{loading ? 'Signing in...' : 'Sign In'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      setForgotPhone(phone);
                      setForgotStep(1);
                      setForgotHint('');
                      setForgotOpen(true);
                    }}
                    style={{ alignItems: 'center', marginTop: 12 }}
                  >
                    <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>
                      Forgot Password?
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={styles.label}>Send OTP Via</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                    {[
                      { key: 'whatsapp', label: 'WhatsApp OTP' },
                      { key: 'sms', label: 'Normal SMS' },
                    ].map((ch) => {
                      const active = otpChannel === ch.key;
                      return (
                        <TouchableOpacity
                          key={ch.key}
                          onPress={() => setOtpChannel(ch.key)}
                          style={{
                            flex: 1,
                            paddingVertical: 8,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: active ? '#16A34A' : '#E2E8F0',
                            backgroundColor: active ? '#F0FDF4' : '#F8FAFC',
                            alignItems: 'center',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#16A34A' : '#64748B' }}>
                            {ch.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {!!loginOtpHint && (
                    <Text style={{ color: '#16A34A', fontSize: 12, fontWeight: '700', marginBottom: 8 }}>
                      {loginOtpHint}
                    </Text>
                  )}

                  {loginOtpSent && (
                    <>
                      <Text style={styles.label}>6-Digit OTP<ReqStar /></Text>
                      <TextInput
                        style={styles.input}
                        placeholder="Enter 6-digit OTP"
                        keyboardType="numeric"
                        value={loginOtp}
                        onChangeText={setLoginOtp}
                      />
                    </>
                  )}

                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                      style={[styles.btn, { flex: 1, backgroundColor: loginOtpSent ? '#475569' : colors.primary }]}
                      onPress={handleSendLoginOtp}
                      disabled={loading}
                    >
                      <Text style={styles.btnText}>{loginOtpSent ? 'Resend OTP' : 'Send OTP'}</Text>
                    </TouchableOpacity>
                    {loginOtpSent && (
                      <TouchableOpacity
                        style={[styles.btn, { flex: 1 }]}
                        onPress={handleVerifyLoginOtp}
                        disabled={loading}
                      >
                        <Text style={styles.btnText}>{loading ? 'Verifying...' : 'Verify & Sign In'}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              )}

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
            </>
          ) : (
            <>
              <Text style={styles.label}>Owner Name<ReqStar /></Text>
              <TextInput
                style={[styles.input, errors.ownerName && styles.inputError]}
                placeholder="Your full name"
                value={reg.ownerName}
                onChangeText={(v) => {
                  setErrors({ ...errors, ownerName: '' });
                  setReg({ ...reg, ownerName: v });
                }}
              />
              {errors.ownerName && <Text style={styles.errorText}>{errors.ownerName}</Text>}

              <Text style={styles.label}>Business / Yard Name<ReqStar /></Text>
              <TextInput
                style={[styles.input, errors.businessName && styles.inputError]}
                placeholder="Shown on app & bills"
                value={reg.businessName}
                onChangeText={(v) => {
                  setErrors({ ...errors, businessName: '' });
                  setReg({ ...reg, businessName: v });
                }}
              />
              {errors.businessName && <Text style={styles.errorText}>{errors.businessName}</Text>}

              <Text style={styles.label}>Mobile Number<ReqStar /></Text>
              <TextInput
                style={[styles.input, errors.phone && styles.inputError]}
                placeholder="10-digit mobile number"
                keyboardType="phone-pad"
                maxLength={10}
                value={reg.phone}
                onChangeText={(v) => {
                  setErrors({ ...errors, phone: '' });
                  setReg({ ...reg, phone: sanitizeIndianPhone(v) });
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
                    {reg.isWhatsappNumber ? 'OTP will be sent via WhatsApp' : 'Unchecked: OTP will be sent via normal SMS'}
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }, errors.regOtp && styles.inputError]}
                  placeholder={selectedPlan?.monthlyPricePaise > 0 && !reg.useFreeTrial ? '6-digit OTP * (required to pay)' : '6-digit OTP (optional in demo)'}
                  keyboardType="numeric"
                  value={reg.otp}
                  onChangeText={(v) => {
                    setErrors({ ...errors, regOtp: '' });
                    setReg({ ...reg, otp: v });
                  }}
                />
                <TouchableOpacity
                  onPress={handleSendRegOtp}
                  style={{
                    backgroundColor: reg.isWhatsappNumber ? '#16A34A' : colors.primary,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    borderRadius: 10,
                  }}
                >
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Send OTP</Text>
                </TouchableOpacity>
              </View>
              {!!regOtpHint && (
                <Text style={{ color: '#16A34A', fontSize: 12, fontWeight: '700', marginBottom: 8 }}>
                  {regOtpHint}
                </Text>
              )}
              {!!errors.regOtp && <Text style={styles.errorText}>{errors.regOtp}</Text>}

              <Text style={styles.label}>Town / Area</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Marthandam"
                value={reg.town}
                onChangeText={(v) => setReg({ ...reg, town: v })}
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
                  {(selectedPlan?.limits?.maxStaff ?? 3)} staff • {(selectedPlan?.limits?.maxBranches ?? 1)} branches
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

              <Text style={styles.label}>Password<ReqStar /></Text>
              <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 }, errors.password && styles.inputError]}>
                <TextInput
                  style={{ flex: 1, paddingVertical: 11, fontSize: 14, color: '#0F172A' }}
                  placeholder="Minimum 6 characters"
                  placeholderTextColor="#94A3B8"
                  autoComplete="off"
                  importantForAutofill="no"
                  secureTextEntry={!showRegPw}
                  value={reg.password}
                  onChangeText={(v) => {
                    setErrors({ ...errors, password: '' });
                    setReg({ ...reg, password: v });
                  }}
                />
                <TouchableOpacity onPress={() => setShowRegPw((v) => !v)} style={{ padding: 6 }}>
                  <Ionicons name={showRegPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                </TouchableOpacity>
              </View>
              {errors.password && <Text style={styles.errorText}>{errors.password}</Text>}

              <Text style={styles.label}>Confirm Password<ReqStar /></Text>
              <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 }, errors.confirmPassword && styles.inputError]}>
                <TextInput
                  style={{ flex: 1, paddingVertical: 11, fontSize: 14, color: '#0F172A' }}
                  placeholder="Re-enter password"
                  placeholderTextColor="#94A3B8"
                  autoComplete="off"
                  importantForAutofill="no"
                  secureTextEntry={!showRegConfirmPw}
                  value={reg.confirmPassword}
                  onChangeText={(v) => {
                    setErrors({ ...errors, confirmPassword: '' });
                    setReg({ ...reg, confirmPassword: v });
                  }}
                />
                <TouchableOpacity onPress={() => setShowRegConfirmPw((v) => !v)} style={{ padding: 6 }}>
                  <Ionicons name={showRegConfirmPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                </TouchableOpacity>
              </View>
              {errors.confirmPassword && <Text style={styles.errorText}>{errors.confirmPassword}</Text>}

              <TouchableOpacity style={styles.btn} onPress={handleRegister} disabled={loading}>
                <Text style={styles.btnText}>
                  {loading
                    ? 'Please wait...'
                    : selectedPlan?.monthlyPricePaise === 0 || reg.useFreeTrial
                    ? 'Start Free Trial'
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
            </View>
          )}
        </View>
      </Modal>

      <Modal visible={forgotOpen} transparent animationType="fade" onRequestClose={() => setForgotOpen(false)}>
        <View style={styles.dropdownOverlay}>
          <View style={styles.dropdownModal}>
            <Text style={styles.dropdownModalTitle}>Reset Password</Text>
            {!!forgotHint && (
              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12, marginBottom: 10 }}>
                {forgotHint}
              </Text>
            )}
            <Text style={styles.label}>Phone or Email<ReqStar /></Text>
            <TextInput
              style={styles.input}
              placeholder="9876543210"
              autoCapitalize="none"
              editable={forgotStep === 1}
              value={forgotPhone}
              onChangeText={setForgotPhone}
            />
            {forgotStep === 2 && (
              <>
                <Text style={styles.label}>6-Digit OTP<ReqStar /></Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter OTP"
                  keyboardType="numeric"
                  value={forgotOtp}
                  onChangeText={setForgotOtp}
                />
                <Text style={styles.label}>New Password<ReqStar /></Text>
                <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 8 }]}>
                  <TextInput
                    style={{ flex: 1, paddingVertical: 11, fontSize: 14, color: '#0F172A' }}
                    placeholder="Min 6 characters"
                    placeholderTextColor="#94A3B8"
                    secureTextEntry={!showForgotPw}
                    value={forgotNewPass}
                    onChangeText={setForgotNewPass}
                  />
                  <TouchableOpacity onPress={() => setShowForgotPw((v) => !v)} style={{ padding: 6 }}>
                    <Ionicons name={showForgotPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                  </TouchableOpacity>
                </View>
              </>
            )}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <TouchableOpacity
                style={[styles.demoBtn, { flex: 1, marginTop: 0 }]}
                onPress={() => setForgotOpen(false)}
              >
                <Text style={styles.demoText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { flex: 1, marginTop: 0, paddingVertical: 12 }]}
                onPress={forgotStep === 1 ? handleSendOtp : handleResetPassword}
              >
                <Text style={styles.btnText}>{forgotStep === 1 ? 'Send OTP' : 'Reset'}</Text>
              </TouchableOpacity>
            </View>
          </View>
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
