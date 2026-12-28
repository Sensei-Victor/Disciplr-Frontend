export const MAX_USDC_FRACTION_DIGITS = 7;

export interface UsdcSeparators {
  group: string;
  decimal: string;
}

const separatorsByLocale = new Map<string, UsdcSeparators>();

export function getSeparators(locale = "en"): UsdcSeparators {
  const cached = separatorsByLocale.get(locale);
  if (cached) return cached;

  const parts = new Intl.NumberFormat(locale).formatToParts(1234.5);
  const decimal = parts.find((part) => part.type === "decimal")?.value ?? ".";
  const group =
    parts.find((part) => part.type === "group")?.value ??
    new Intl.NumberFormat(locale)
      .formatToParts(1234567.5)
      .find((part) => part.type === "group")?.value ??
    ",";
  const separators: UsdcSeparators = { group, decimal };
  separatorsByLocale.set(locale, separators);
  return separators;
}

interface NormalizedUsdcInput {
  cleaned: string;
  fractionDigits: number;
}

function normalizeUsdcInput(text: string, locale: string): NormalizedUsdcInput {
  if (!text) return { cleaned: "", fractionDigits: 0 };

  const { group, decimal } = getSeparators(locale);
  let filtered = "";
  for (const char of text) {
    if ((char >= "0" && char <= "9") || char === group || char === decimal) {
      filtered += char;
    }
  }

  // Ambiguous input with a single separator followed by exactly three digits
  // (e.g. "1.234" or "1,234") is resolved by the locale's decimal rule:
  // only the locale's decimal separator introduces a fraction, while the
  // locale's group separator is stripped. So "1.234" means 1.234 in en but
  // 1234 in es, and "1,234" means 1234 in en but 1.234 in es.
  const trailingDecimal = filtered.endsWith(decimal);
  let cleaned = filtered.split(group).join("");
  const decimalParts = cleaned.split(decimal);
  cleaned =
    decimalParts.shift()! +
    (decimalParts.length ? "." + decimalParts.join("") : "");
  if (trailingDecimal && !cleaned.endsWith(".")) {
    cleaned += ".";
  }

  const dotIndex = cleaned.indexOf(".");
  const fractionDigits = dotIndex === -1 ? 0 : cleaned.length - dotIndex - 1;
  if (fractionDigits > MAX_USDC_FRACTION_DIGITS) {
    cleaned = cleaned.slice(0, dotIndex + MAX_USDC_FRACTION_DIGITS + 1);
  }

  if (cleaned.startsWith(".")) {
    cleaned = "0" + cleaned;
  }

  if (cleaned.startsWith("0") && cleaned.length > 1 && cleaned[1] !== ".") {
    cleaned = cleaned.replace(/^0+/, "");
    if (cleaned === "" || cleaned.startsWith(".")) {
      cleaned = "0" + cleaned;
    }
  }

  return { cleaned, fractionDigits };
}

/**
 * Parses a locale-formatted display string into a canonical, locale-independent
 * USDC amount string with a dot decimal separator and at most 7 fraction digits.
 */
export function parseUsdcInput(text: string, locale = "en"): string {
  return normalizeUsdcInput(text, locale).cleaned;
}

/** True when the display input contains more than 7 fraction digits. */
export function hasExcessUsdcPrecision(text: string, locale = "en"): boolean {
  return (
    normalizeUsdcInput(text, locale).fractionDigits > MAX_USDC_FRACTION_DIGITS
  );
}

/**
 * Formats a canonical raw USDC amount string for display using the locale's
 * group and decimal separators, preserving a trailing decimal separator while
 * the user is typing.
 */
export function formatUsdcInput(raw: string, locale = "en"): string {
  if (!raw) return "";

  const { group, decimal } = getSeparators(locale);
  const dotIndex = raw.indexOf(".");
  const integerPart = dotIndex === -1 ? raw : raw.slice(0, dotIndex);
  let decimalPart = dotIndex === -1 ? "" : raw.slice(dotIndex + 1);

  if (decimalPart.length > MAX_USDC_FRACTION_DIGITS) {
    decimalPart = decimalPart.slice(0, MAX_USDC_FRACTION_DIGITS);
  }

  const formattedInteger = integerPart.replace(
    /\B(?=(\d{3})+(?!\d))/g,
    group,
  );

  if (raw.endsWith(".")) {
    return formattedInteger + decimal;
  }

  if (decimalPart) {
    return formattedInteger + decimal + decimalPart;
  }

  return formattedInteger;
}
