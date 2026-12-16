import type { RegionConfig } from '../config/regions';

/**
 * QuickEats stores delivery numbers in E.164 (`+263771234567`) so the kitchen
 * sees one unambiguous format no matter how the customer typed it. Zimbabwe and
 * Zambia both use a 9-digit national number, with or without a leading 0.
 */
export function normalizePhone(raw: string, region: RegionConfig): string | null {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return null;

  const dialCode = region.dialCode.replace(/[^\d]/g, '');
  let national: string | null = null;

  if (digits.length === dialCode.length + 9 && digits.startsWith(dialCode)) {
    national = digits.slice(dialCode.length);
  } else if (digits.length === 10 && digits.startsWith('0')) {
    national = digits.slice(1);
  } else if (digits.length === 9) {
    national = digits;
  }

  if (!national || !/^\d{9}$/.test(national)) return null;
  return `+${dialCode}${national}`;
}

/** `+263771234567` → `+263 77 123 4567`, for display where there is room. */
export function formatPhoneDisplay(value: string | null): string | null {
  if (!value) return null;
  const match = /^\+(\d{3})(\d{2})(\d{3})(\d{4})$/.exec(value);
  if (!match) return value;
  return `+${match[1]} ${match[2]} ${match[3]} ${match[4]}`;
}

export function phonePlaceholder(region: RegionConfig) {
  return region.code === 'ZM' ? '097 123 4567' : '077 123 4567';
}
