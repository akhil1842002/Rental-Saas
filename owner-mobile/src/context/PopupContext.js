import { createContext, useContext, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from './AuthContext';
import { shadow } from '../theme';

const PopupContext = createContext(null);

export function PopupProvider({ children }) {
  const { themeColors } = useAuth();
  const [popup, setPopup] = useState(null);

  const showAlert = ({ title, message, type = 'info' }) => {
    setPopup({ mode: 'alert', title, message, type });
  };

  const showConfirm = ({
    title,
    message,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    danger = false,
    onConfirm,
  }) => {
    setPopup({ mode: 'confirm', title, message, confirmText, cancelText, danger, onConfirm });
  };

  const close = () => setPopup(null);

  const iconConfig = {
    success: { name: 'checkmark-circle', color: themeColors.success, bg: themeColors.successLight },
    error: { name: 'alert-circle', color: themeColors.danger, bg: themeColors.dangerLight },
    warning: { name: 'warning', color: themeColors.warning, bg: themeColors.warningLight },
    info: { name: 'information-circle', color: themeColors.primary, bg: themeColors.primaryLight },
  };

  const cfg =
    popup?.mode === 'confirm'
      ? iconConfig[popup.danger ? 'error' : 'warning']
      : iconConfig[popup?.type || 'info'];

  return (
    <PopupContext.Provider value={{ showAlert, showConfirm }}>
      {children}
      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.overlay}>
          <View
            style={[
              styles.card,
              shadow,
              { backgroundColor: themeColors.card, borderColor: themeColors.border },
            ]}
          >
            <View style={[styles.iconCircle, { backgroundColor: cfg.bg }]}>
              <Ionicons name={cfg.name} size={30} color={cfg.color} />
            </View>
            <Text style={[styles.title, { color: themeColors.text }]}>{popup?.title}</Text>
            {!!popup?.message && (
              <Text style={[styles.message, { color: themeColors.textMuted }]}>
                {popup.message}
              </Text>
            )}

            {popup?.mode === 'confirm' ? (
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={[
                    styles.btn,
                    styles.cancelBtn,
                    { borderColor: themeColors.border, backgroundColor: themeColors.bg },
                  ]}
                  onPress={close}
                >
                  <Text style={[styles.cancelText, { color: themeColors.text }]}>
                    {popup.cancelText}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.btn,
                    {
                      backgroundColor: popup.danger ? themeColors.danger : themeColors.primary,
                    },
                  ]}
                  onPress={() => {
                    const fn = popup.onConfirm;
                    close();
                    fn?.();
                  }}
                >
                  <Text style={styles.confirmText}>{popup.confirmText}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.singleBtn, { backgroundColor: themeColors.primary }]}
                onPress={close}
              >
                <Text style={styles.confirmText}>OK</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </PopupContext.Provider>
  );
}

export const usePopup = () => useContext(PopupContext);

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 22,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  message: { fontSize: 14, textAlign: 'center', lineHeight: 20, marginBottom: 20 },
  btnRow: { flexDirection: 'row', gap: 10, width: '100%' },
  btn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  cancelBtn: { borderWidth: 1 },
  cancelText: { fontSize: 14, fontWeight: '700' },
  confirmText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  singleBtn: { width: '100%', paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
});

