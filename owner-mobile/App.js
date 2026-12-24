import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { api } from './src/api/client';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { PopupProvider } from './src/context/PopupContext';
import { colors, shadow } from './src/theme';
import { formatDateTime } from './src/utils/format';
import { LoginScreen } from './src/screens/LoginScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { BookingsScreen } from './src/screens/BookingsScreen';
import { EquipmentScreen } from './src/screens/EquipmentScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { QuickBookingModal } from './src/components/QuickBookingModal';
import { registerForPushNotificationsAsync } from './src/utils/notifications';

const Tab = createBottomTabNavigator();

function MainTabs() {
  const { user, business, can, loading, t, themeMode, themeColors, toggleTheme } = useAuth();
  const [openBooking, setOpenBooking] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [bookingFilterReq, setBookingFilterReq] = useState(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!user || !can('dashboard.view')) return;
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch {
      // ignore background poll errors
    }
  }, [user, business]);

  useEffect(() => {
    if (!user) return undefined;
    registerForPushNotificationsAsync();
    loadNotifications();
    const timer = setInterval(loadNotifications, 15000);
    return () => clearInterval(timer);
  }, [user, refreshKey, loadNotifications]);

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

  const [splashDone, setSplashDone] = useState(false);
  const logoScale = useRef(new Animated.Value(0.82)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        tension: 55,
        friction: 7,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 420,
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(() => {
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 260,
        useNativeDriver: true,
      }).start(() => setSplashDone(true));
    }, 1050);
    return () => clearTimeout(timer);
  }, [logoOpacity, logoScale, screenOpacity]);

  if (loading || !splashDone) {
    return (
      <Animated.View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: '#4F46E5',
          opacity: loading ? 1 : screenOpacity,
        }}
      >
        <StatusBar style="light" />
        <Animated.View
          style={{
            alignItems: 'center',
            opacity: logoOpacity,
            transform: [{ scale: logoScale }],
          }}
        >
          <Image
            source={require('./assets/icon.png')}
            style={{ width: 116, height: 116, borderRadius: 26, marginBottom: 16 }}
            resizeMode="contain"
          />
          <Text style={{ color: '#FFFFFF', fontSize: 28, fontWeight: '800', letterSpacing: 0.5 }}>
            RentFlow
          </Text>
          <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600', marginTop: 4 }}>
            Equipment Rental Manager
          </Text>
          <ActivityIndicator size="small" color="#FFFFFF" style={{ marginTop: 28 }} />
        </Animated.View>
      </Animated.View>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const initialTab = can('dashboard.view')
    ? 'Home'
    : can('bookings.view')
    ? 'Bookings'
    : can('equipment.view')
    ? 'Equipment'
    : 'More';

  return (
    <>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
      <Tab.Navigator
        key={`${user._id || user.id || ''}:${business?._id || ''}:${initialTab}`}
        initialRouteName={initialTab}
        screenOptions={({ route }) => ({
          headerStyle: { backgroundColor: themeColors.card },
          headerTitleStyle: { fontWeight: '800', color: themeColors.text },
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 12, gap: 8 }}>
              <TouchableOpacity
                onPress={toggleTheme}
                style={[
                  styles.topBellBtn,
                  { marginRight: 0, backgroundColor: themeMode === 'dark' ? '#1E293B' : themeColors.primaryLight },
                ]}
              >
                <Ionicons
                  name={themeMode === 'dark' ? 'sunny-outline' : 'moon-outline'}
                  size={20}
                  color={themeMode === 'dark' ? '#FBBF24' : themeColors.primary}
                />
              </TouchableOpacity>
              {can('dashboard.view') && (
                <TouchableOpacity
                  onPress={() => {
                    if (unreadCount > 0) {
                      setUnreadCount(0);
                      markAllRead();
                    } else {
                      loadNotifications();
                    }
                    setNotifOpen(true);
                  }}
                  style={[styles.topBellBtn, { marginRight: 0, backgroundColor: themeColors.primaryLight }]}
                >
                  <Ionicons name="notifications-outline" size={20} color={themeColors.primary} />
                  {unreadCount > 0 && (
                    <View style={styles.topBellBadge}>
                      <Text style={styles.topBellBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              )}
            </View>
          ),
          tabBarActiveTintColor: ({
            Home: '#4F46E5',
            Bookings: '#0D9488',
            Equipment: '#D97706',
            More: '#7C3AED',
          }[route.name] || themeColors.primary),
          tabBarInactiveTintColor: themeColors.textMuted,
          tabBarStyle: {
            backgroundColor: themeColors.card,
            borderTopColor: themeColors.border,
            height: 68,
            paddingBottom: 10,
            paddingTop: 6,
          },
          tabBarIconStyle: {
            marginBottom: 2,
          },
          tabBarIcon: ({ focused }) => {
            const tabConfig = {
              Home: { icon: focused ? 'home' : 'home-outline', color: '#4F46E5' },
              Bookings: { icon: focused ? 'calendar' : 'calendar-outline', color: '#0D9488' },
              Equipment: { icon: focused ? 'construct' : 'construct-outline', color: '#D97706' },
              More: { icon: focused ? 'grid' : 'grid-outline', color: '#7C3AED' },
            }[route.name] || { icon: 'ellipse', color: themeColors.primary };

            return <Ionicons name={tabConfig.icon} size={22} color={tabConfig.color} />;
          },
        })}
      >
        {can('dashboard.view') && (
          <Tab.Screen
            name="Home"
            options={{
              title: t.home,
              headerTitle: business?.name || t.home,
            }}
          >
            {({ navigation }) => (
              <HomeScreen
                onOpenNewBooking={() => setOpenBooking(true)}
                onViewAllBookings={() => {
                  setBookingFilterReq({ status: 'all', nonce: Date.now() });
                  navigation.navigate('Bookings');
                }}
                onViewUpcomingBookings={() => {
                  setBookingFilterReq({ status: 'upcoming', dateRange: 'all', nonce: Date.now() });
                  navigation.navigate('Bookings');
                }}
                onViewAllEquipment={() => navigation.navigate('Equipment')}
                refreshKey={refreshKey}
              />
            )}
          </Tab.Screen>
        )}
        {can('bookings.view') && (
          <Tab.Screen name="Bookings" options={{ title: t.bookings }}>
            {() => (
              <BookingsScreen
                onOpenNewBooking={() => setOpenBooking(true)}
                refreshKey={refreshKey}
                filterRequest={bookingFilterReq}
                onMutated={() => setRefreshKey((k) => k + 1)}
              />
            )}
          </Tab.Screen>
        )}
        {can('equipment.view') && (
          <Tab.Screen name="Equipment" options={{ title: t.equipment }}>
            {() => <EquipmentScreen refreshKey={refreshKey} />}
          </Tab.Screen>
        )}
        <Tab.Screen name="More" options={{ title: t.more }} component={MoreScreen} />
      </Tab.Navigator>

      <QuickBookingModal
        visible={openBooking}
        onClose={() => setOpenBooking(false)}
        onCreated={() => setRefreshKey((k) => k + 1)}
      />

      <Modal
        visible={notifOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setNotifOpen(false)}
      >
        <View style={{ flex: 1, backgroundColor: themeColors.bg }}>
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
                  styles.notifCard,
                  { backgroundColor: themeColors.card, borderColor: themeColors.border, alignItems: 'center' },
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
                    styles.notifCard,
                    shadow,
                    {
                      backgroundColor: n.isRead ? themeColors.card : themeColors.primaryLight,
                      borderColor: n.isRead ? themeColors.border : themeColors.primary,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: themeColors.text, fontSize: 15, fontWeight: '800', flex: 1 }}>
                      {n.title}
                    </Text>
                    {!n.isRead && (
                      <View style={[styles.newBadge, { backgroundColor: themeColors.primary }]}>
                        <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>NEW</Text>
                      </View>
                    )}
                  </View>
                  <Text style={{ color: themeColors.text, fontSize: 13, marginTop: 4 }}>{n.body}</Text>
                  <Text style={{ color: themeColors.textMuted, fontSize: 11, marginTop: 6 }}>
                    {formatDateTime(n.createdAt)}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  topBellBtn: {
    marginRight: 14,
    padding: 8,
    borderRadius: 20,
    position: 'relative',
  },
  topBellBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 10,
    backgroundColor: '#EF4444',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  topBellBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  notifHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
  },
  notifTitle: { fontSize: 18, fontWeight: '800' },
  notifCard: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
  },
  newBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    marginLeft: 8,
  },
});

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AuthProvider>
        <PopupProvider>
          <NavigationContainer>
            <MainTabs />
          </NavigationContainer>
        </PopupProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

