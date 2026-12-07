// Slovak & Czech B2B billing validator and subscription helpers
// Supports IČO checksum validation, DIČ (mod 11), and IČ DPH (SK prefix).

/**
 * Validates a Slovak or Czech 8-digit IČO using weighted modulo 11 checksum.
 * Weights: [8, 7, 6, 5, 4, 3, 2]
 */
export function isValidICO(ico: string): boolean {
  if (!ico) return false;
  const clean = ico.trim().replace(/\s+/g, "");
  if (!/^\d{8}$/.test(clean)) return false;

  const digits = clean.split("").map(Number);
  const weights = [8, 7, 6, 5, 4, 3, 2];

  let sum = 0;
  for (let i = 0; i < 7; i++) {
    sum += digits[i]! * weights[i]!;
  }

  const remainder = sum % 11;
  let checkDigit: number;
  if (remainder === 0) {
    checkDigit = 1;
  } else if (remainder === 1) {
    checkDigit = 0;
  } else {
    checkDigit = 11 - remainder;
  }

  return checkDigit === digits[7];
}

/**
 * Validates Slovak DIČ:
 * - Exactly 10 digits
 * - Starts with 10 (SZČO / physical person), 20 (legal entity / s.r.o.), or 21 (other organizations)
 * - Whole 10-digit number must be cleanly divisible by 11
 */
export function isValidDIC(dic: string): boolean {
  if (!dic) return false;
  const clean = dic.trim().replace(/\s+/g, "");
  if (!/^\d{10}$/.test(clean)) return false;

  const prefix = clean.slice(0, 2);
  if (!["10", "20", "21"].includes(prefix)) {
    return false;
  }

  try {
    return BigInt(clean) % 11n === 0n;
  } catch {
    return false;
  }
}

/**
 * Validates Slovak IČ DPH:
 * - Starts with 'SK' (case insensitive)
 * - Followed by valid 10-digit DIČ
 */
export function isValidICDPH(icDph: string): boolean {
  if (!icDph) return false;
  const clean = icDph.trim().toUpperCase().replace(/\s+/g, "");
  if (!clean.startsWith("SK")) return false;
  const numericPart = clean.slice(2);
  return isValidDIC(numericPart);
}

export function normalizeICO(ico: string): string {
  return ico.trim().replace(/\s+/g, "");
}

export function normalizeDIC(dic: string): string {
  return dic.trim().replace(/\s+/g, "");
}

export function normalizeICDPH(icDph: string): string {
  const clean = icDph.trim().toUpperCase().replace(/\s+/g, "");
  // Only an unprefixed numeric SK DIČ may receive SK. Preserve foreign prefixes.
  if (/^\d+$/.test(clean)) {
    return `SK${clean}`;
  }
  return clean;
}

export type PlanId = "free" | "pro" | "agency";

export type PlanConfig = {
  id: PlanId;
  name: string;
  priceMonthly: number;
  priceIdEnvVar?: string;
  maxProjects: number;
  maxAuditUrls: number;
  unlimitedDecay: boolean;
  canExportWordPress: boolean;
};

export const AUDIT_PASS_PRICE = 99;
export const AUDIT_PASS_CHECKOUT_URL = "https://buy.stripe.com/00w5kE2y3eul8dWaaW6Vq02";

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    maxProjects: 1,
    maxAuditUrls: 3,
    unlimitedDecay: false,
    canExportWordPress: false,
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 39,
    priceIdEnvVar: "STRIPE_PRICE_PRO_MONTHLY",
    maxProjects: 5,
    maxAuditUrls: Infinity,
    unlimitedDecay: true,
    canExportWordPress: true,
  },
  agency: {
    id: "agency",
    name: "Agency",
    priceMonthly: 89,
    priceIdEnvVar: "STRIPE_PRICE_AGENCY_MONTHLY",
    maxProjects: Infinity,
    maxAuditUrls: Infinity,
    unlimitedDecay: true,
    canExportWordPress: true,
  },
};

export function validateCompanyBilling(data: {
  companyName?: string;
  ico?: string;
  dic?: string;
  icDph?: string;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  if (data.ico && !isValidICO(data.ico)) {
    errors.ico = "Zadané IČO má neplatný formát alebo kontrolnú číslicu.";
  }

  if (data.dic && !isValidDIC(data.dic)) {
    errors.dic =
      "Neplatné DIČ (musí mať 10 číslic, začínať na 10, 20 alebo 21 a byť deliteľné 11).";
  }

  if (data.icDph && !isValidICDPH(normalizeICDPH(data.icDph))) {
    errors.icDph = "Neplatné IČ DPH (očakávaný formát: SK + 10-miestne DIČ).";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface ViesVerificationResult {
  /** Compatibility field: true only after an explicit positive VIES response. */
  valid: boolean;
  verificationStatus: "verified" | "invalid" | "unavailable";
  /** null means no local country-specific syntax validator is implemented. */
  syntaxValid: boolean | null;
  countryCode: string;
  vatNumber: string;
  name?: string;
  address?: string;
  source: "vies" | "syntax_fallback";
  message?: string;
}

/**
 * Verifies EU VAT number in real-time via the European Commission VIES REST API.
 * Syntax and registry verification are separate. A service outage never verifies a VAT ID.
 */
export async function verifyViesVat(
  rawCountryCode: string,
  rawVatNumber: string,
  fetchFn: typeof fetch = fetch,
): Promise<ViesVerificationResult> {
  const countryCode = rawCountryCode.trim().toUpperCase();
  let vatNumber = rawVatNumber
    .trim()
    .toUpperCase()
    .replace(/[\s.-]+/g, "");

  // If vatNumber already starts with the countryCode, strip it
  if (countryCode && vatNumber.startsWith(countryCode)) {
    vatNumber = vatNumber.slice(countryCode.length);
  }

  // Basic request bounds are not an EU VAT syntax validator.
  const requestShapeValid =
    /^[A-Z]{2}$/.test(countryCode) && vatNumber.length > 0 && vatNumber.length <= 32;
  const syntaxValid = !requestShapeValid
    ? false
    : countryCode === "SK"
      ? isValidDIC(vatNumber)
      : null;
  if (syntaxValid === false) {
    return {
      valid: false,
      verificationStatus: "invalid",
      syntaxValid: false,
      countryCode,
      vatNumber,
      source: "syntax_fallback",
      message: "Neplatný formát vstupu; IČ DPH nebolo overené v registri.",
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  try {
    const url = `https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${encodeURIComponent(
      countryCode,
    )}/vat/${encodeURIComponent(vatNumber)}`;

    const res = await fetchFn(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    if (res.ok) {
      const data: unknown = await res.json();
      if (
        data &&
        typeof data === "object" &&
        "isValid" in data &&
        typeof data.isValid === "boolean"
      ) {
        const info = data as { isValid: boolean; name?: unknown; address?: unknown };
        return {
          valid: info.isValid,
          verificationStatus: info.isValid ? "verified" : "invalid",
          syntaxValid,
          countryCode,
          vatNumber,
          name: typeof info.name === "string" ? info.name.trim() || undefined : undefined,
          address: typeof info.address === "string" ? info.address.trim() || undefined : undefined,
          source: "vies",
          message: info.isValid
            ? "IČ DPH je overené a platné v registri EÚ (VIES)."
            : "VIES označil IČ DPH za neplatné.",
        };
      }
    }
  } catch {
    // Transport/JSON failures do not establish validity or registry invalidity.
  } finally {
    clearTimeout(timeoutId);
  }

  return {
    valid: false,
    verificationStatus: "unavailable",
    syntaxValid,
    countryCode,
    vatNumber,
    source: "syntax_fallback",
    message: "Overenie VIES nie je dostupné. Platnosť IČ DPH nebola potvrdená.",
  };
}
