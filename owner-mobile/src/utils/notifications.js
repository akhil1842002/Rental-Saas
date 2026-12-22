import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { api } from '../api/client';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function registerForPushNotificationsAsync() {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Booking & Return Reminders',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#4F46E5',
      });
    }

    if (!Device.isDevice) {
      return null;
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = tokenRes?.data;
    if (token) {
      await api.post('/auth/push-token', { token }).catch(() => {});
    }
    return token || null;
  } catch {
    return null;
  }
}

export async function scheduleBookingReminders(booking) {
  try {
    if (!booking || booking.isQuotation) return;
    const now = Date.now();
    const itemLabel = booking.items?.[0]?.equipmentName || 'Equipment';

    const start = new Date(booking.startDate);
    start.setHours(9, 0, 0, 0);
    if (start.getTime() > now) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Upcoming Pickup Today',
          body: `${booking.bookingNumber} • ${booking.customerName} (${itemLabel})`,
          data: { bookingId: booking._id, type: 'pickup_reminder' },
        },
        trigger: { type: 'date', date: start },
      });
    }

    const end = new Date(booking.endDate);
    end.setHours(9, 0, 0, 0);
    if (end.getTime() > now) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Return Due Today',
          body: `${booking.bookingNumber} • ${booking.customerName} (${itemLabel}) is due back today`,
          data: { bookingId: booking._id, type: 'return_due' },
        },
        trigger: { type: 'date', date: end },
      });
    }
  } catch {
    // Ignore local scheduling errors on unsupported runtimes
  }
}

