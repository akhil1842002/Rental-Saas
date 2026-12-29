import { DeviceEventEmitter, NativeModules, TurboModuleRegistry } from 'react-native';

function getRazorpayModule() {
  try {
    const turbo = TurboModuleRegistry?.get?.('RNRazorpayCheckout');
    if (turbo && typeof turbo.open === 'function') return turbo;
  } catch {
    // Ignore TurboModule lookup errors and try legacy NativeModules
  }
  const legacy = NativeModules?.RNRazorpayCheckout;
  if (legacy && typeof legacy.open === 'function') return legacy;
  return null;
}

export function isNativeRazorpayAvailable() {
  return Boolean(getRazorpayModule());
}

export function formatRazorpayError(err) {
  if (err?.response?.data?.error) {
    return { cancelled: false, message: String(err.response.data.error) };
  }
  const code = Number(err?.code);
  const isCancel =
    code === 0 ||
    code === 2 ||
    (err?.error?.source === 'customer' && String(err?.error?.description || '').toLowerCase() === 'undefined');
  if (isCancel) {
    return { cancelled: true, message: 'Payment was cancelled. No amount was deducted.' };
  }
  const candidates = [err?.error?.description, err?.description, err?.message];
  for (const raw of candidates) {
    const text = String(raw ?? '').trim();
    if (!text || text === 'undefined' || text === 'null' || text.startsWith('{')) continue;
    return { cancelled: false, message: text };
  }
  return { cancelled: false, message: 'Payment could not be completed. Please try again.' };
}

/**
 * Calls the native Razorpay Android/iOS checkout module directly using DeviceEventEmitter.
 * Works around an upstream bug in react-native-razorpay@3.0.0 under RN 0.76 New Architecture
 * where its JS wrapper throws looking up a non-existent `RazorpayEventEmitter` TurboModule.
 */
export function openNativeRazorpay(options) {
  const mod = getRazorpayModule();
  if (!mod) {
    return Promise.reject(new Error('Native Razorpay module is not available in this build.'));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      successSub.remove();
      errorSub.remove();
    };
    const successSub = DeviceEventEmitter.addListener('Razorpay::PAYMENT_SUCCESS', (data) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(data);
    });
    const errorSub = DeviceEventEmitter.addListener('Razorpay::PAYMENT_ERROR', (data) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(data);
    });
    try {
      mod.open(options);
    } catch (err) {
      if (!settled) {
        settled = true;
        cleanup();
        reject(err);
      }
    }
  });
}

