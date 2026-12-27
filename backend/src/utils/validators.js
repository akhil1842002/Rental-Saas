import { z } from 'zod';

export const INDIAN_PHONE_RE = /^[6-9]\d{9}$/;

export function normalizeIndianPhone(val) {
  let digits = String(val ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits;
}

export const indianPhoneRequired = z
  .string()
  .transform((v) => normalizeIndianPhone(v))
  .refine((v) => INDIAN_PHONE_RE.test(v), {
    message: 'Enter a valid 10-digit Indian mobile number (starts with 6-9)',
  });

export const indianPhoneOptional = z
  .string()
  .optional()
  .default('')
  .transform((v) => {
    const raw = String(v ?? '').trim();
    return raw ? normalizeIndianPhone(raw) : '';
  })
  .refine((v) => !v || INDIAN_PHONE_RE.test(v), {
    message: 'Enter a valid 10-digit Indian mobile number (starts with 6-9)',
  });

