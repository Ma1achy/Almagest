import { failed, succeeded, type Result } from '../core/result';

export interface LawDecimal {
  readonly negative: boolean;
  readonly decimals: number;
  readonly digits: number;
}

export type LawValue =
  | ({ readonly kind: 'decimal' } & LawDecimal)
  | { readonly kind: 'float'; readonly value: number };

export interface LawValueFault {
  readonly kind: 'law-value';
  readonly message: string;
  readonly value: number;
}

export const MAX_LAW_DECIMALS = 15;

export function encodeLawDecimal(value: number): LawDecimal | null {
  if (!Number.isFinite(value)) return null;
  const normalized = Object.is(value, -0) ? 0 : value;
  const negative = normalized < 0;
  const text = String(Math.abs(normalized));
  let decimals: number;
  let digitsText: string;
  const plain = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (plain) {
    decimals = plain[2]?.length ?? 0;
    digitsText = plain[1]! + (plain[2] ?? '');
  } else {
    const sci = /^(\d+)(?:\.(\d+))?e([+-]?\d+)$/i.exec(text);
    if (!sci) return null;
    const exp = Number(sci[3]);
    const frac = sci[2] ?? '';
    const rawDigits = sci[1]! + frac;
    const shift = frac.length - exp;
    if (shift >= 0) {
      decimals = shift;
      digitsText = rawDigits;
    } else {
      if (-shift > 16) return null;
      decimals = 0;
      digitsText = rawDigits + '0'.repeat(-shift);
    }
  }
  if (decimals < 0 || decimals > MAX_LAW_DECIMALS) return null;
  const digits = Number(digitsText);
  if (!Number.isSafeInteger(digits) || digits < 0) return null;
  const encoded: LawDecimal = { negative: negative && digits > 0, decimals, digits };
  return decodeLawDecimal(encoded) === normalized ? encoded : null;
}

export function decodeLawDecimal({ negative, decimals, digits }: LawDecimal): number | null {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_LAW_DECIMALS) return null;
  if (!Number.isSafeInteger(digits) || digits < 0) return null;
  if (negative && digits === 0) return null;
  const text = String(digits).padStart(decimals + 1, '0');
  const raw = decimals ? `${text.slice(0, -decimals)}.${text.slice(-decimals)}` : text;
  const magnitude = Number(raw);
  if (!Number.isFinite(magnitude)) return null;
  return negative && digits > 0 ? -magnitude : magnitude;
}

export function encodeLawValue(value: number): Result<LawValue, LawValueFault> {
  if (!Number.isFinite(value)) {
    return failed({ kind: 'law-value', message: 'Law value is not a finite number', value });
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  const decimal = encodeLawDecimal(normalized);
  return succeeded(decimal ? { kind: 'decimal', ...decimal } : { kind: 'float', value: normalized });
}

export function decodeLawValue(encoded: LawValue): number | null {
  if (encoded.kind === 'decimal') return decodeLawDecimal(encoded);
  if (!Number.isFinite(encoded.value)) return null;
  return Object.is(encoded.value, -0) ? 0 : encoded.value;
}
