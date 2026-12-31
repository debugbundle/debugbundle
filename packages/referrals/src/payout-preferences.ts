import { z } from "zod";
import { PAYOUT_COUNTRIES } from "./payout-countries.js";
export { PAYOUT_COUNTRIES } from "./payout-countries.js";
export const PAYOUT_CURRENCIES = ["usd", "eur", "gbp", "cad", "aud"] as const;
export const PAYOUT_METHODS = ["iban", "wise", "revolut", "paypal", "us_ach"] as const;
export const PAYOUT_MINIMUM_USD_MINOR = 5000;

/** ISO 13616 official IBAN lengths by two-letter country code. */
export const IBAN_COUNTRY_LENGTHS: Readonly<Record<string, number>> = {
  AD: 24,
  AE: 23,
  AL: 28,
  AT: 20,
  AZ: 28,
  BA: 20,
  BE: 16,
  BG: 22,
  BH: 22,
  BR: 29,
  CH: 21,
  CR: 22,
  CY: 28,
  CZ: 24,
  DE: 22,
  DJ: 27,
  DK: 18,
  DO: 28,
  EE: 20,
  ES: 24,
  FI: 18,
  FK: 18,
  FO: 18,
  FR: 27,
  GB: 22,
  GE: 22,
  GI: 23,
  GL: 18,
  GR: 27,
  GT: 28,
  HN: 28,
  HR: 21,
  HU: 28,
  IE: 22,
  IL: 23,
  IS: 26,
  IT: 27,
  JO: 30,
  KW: 30,
  KZ: 20,
  LC: 32,
  LI: 21,
  LT: 20,
  LU: 20,
  LV: 21,
  MC: 27,
  MD: 24,
  ME: 22,
  MK: 19,
  MN: 20,
  MR: 27,
  MT: 31,
  MU: 30,
  NL: 18,
  NO: 15,
  OM: 23,
  PK: 24,
  PL: 28,
  PT: 25,
  QA: 29,
  RO: 24,
  RS: 22,
  SA: 24,
  SC: 31,
  SE: 24,
  SI: 19,
  SK: 24,
  SM: 27,
  ST: 25,
  SV: 28,
  TL: 23,
  TN: 24,
  TR: 26,
  VA: 22,
  VG: 24,
  XK: 20
};

export function isIbanCountry(country: string): boolean {
  return Object.hasOwn(IBAN_COUNTRY_LENGTHS, country.toUpperCase());
}

export function validPayoutIban(value: string): boolean {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(value)) return false;
  const expectedLength = IBAN_COUNTRY_LENGTHS[value.slice(0, 2)];
  if (expectedLength !== undefined && value.length !== expectedLength) return false;
  let remainder = 0;
  for (const char of value.slice(4) + value.slice(0, 4)) {
    const digits = /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/** Validates a 9-digit US ABA routing transit number using the standard checksum. */
export function validUsRoutingNumber(value: string): boolean {
  if (!/^[0-9]{9}$/.test(value)) return false;
  const digits = Array.from(value, Number);
  const sum =
    3 * (digits[0]! + digits[3]! + digits[6]!) +
    7 * (digits[1]! + digits[4]! + digits[7]!) +
    (digits[2]! + digits[5]! + digits[8]!);
  return sum > 0 && sum % 10 === 0;
}

/** ISO 9362 SWIFT/BIC code (8 or 11 characters). */
export function validBicSwift(value: string): boolean {
  return /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(value);
}

/** Deterministically masks any supported destination into 5..12 characters.
 * Existing IBAN, @wisetag and @revtag masking stays byte-identical. */
export function maskPayoutDestination(value: string): string {
  const atIndex = value.indexOf("@");
  if (atIndex > 0) {
    const local = value.slice(0, atIndex);
    const domain = value.slice(atIndex + 1);
    const localPrefix = local.slice(0, Math.min(2, Math.max(1, local.length - 1)));
    const domainPrefix = domain.slice(0, 4);
    return `${localPrefix}••••@${domainPrefix}`.slice(0, 12);
  }
  return `••••${value.slice(-Math.min(4, Math.max(1, value.length - 4)))}`;
}

const EmailDestinationSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email())
  .pipe(z.string().max(120));

export const PayoutStoredDetailsSchema = z
  .object({
    method: z.enum(PAYOUT_METHODS),
    holder: z
      .string()
      .trim()
      .min(2)
      .max(140)
      .refine((value) => !/\p{C}/u.test(value)),
    country: z.string().regex(/^[A-Z]{2}$/),
    currency: z.enum(PAYOUT_CURRENCIES).default("usd"),
    destination: z.string().trim().min(3).max(120),
    bic: z.string().trim().min(8).max(11).optional(),
    routing_number: z.string().trim().min(9).max(15).optional()
  })
  .strict()
  .transform((value) => {
    const normalizedBic = value.bic ? value.bic.replace(/\s/g, "").toUpperCase() : undefined;
    const normalizedRouting = value.routing_number
      ? value.routing_number.replace(/[\s-]/g, "")
      : undefined;
    let destination = value.destination.trim();
    if (value.method === "iban") {
      destination = destination.replace(/\s/g, "").toUpperCase();
    } else if (value.method === "paypal") {
      destination = destination.toLowerCase();
    } else if (value.method === "us_ach") {
      destination = destination.replace(/[\s-]/g, "");
    } else if (
      value.method === "wise" &&
      destination.includes("@") &&
      !destination.startsWith("@")
    ) {
      destination = destination.toLowerCase();
    } else {
      destination = destination.replace(/^@/, "");
    }
    return {
      method: value.method,
      holder: value.holder,
      country: value.country,
      currency: value.currency,
      destination,
      ...(normalizedBic !== undefined ? { bic: normalizedBic } : {}),
      ...(normalizedRouting !== undefined ? { routing_number: normalizedRouting } : {})
    };
  })
  .superRefine((value, context) => {
    if (value.bic !== undefined && value.method !== "iban") {
      context.addIssue({
        code: "custom",
        path: ["bic"],
        message: "BIC/SWIFT is only used with IBAN bank transfers."
      });
    }
    if (value.bic !== undefined && !validBicSwift(value.bic)) {
      context.addIssue({
        code: "custom",
        path: ["bic"],
        message: "Enter a valid 8- or 11-character BIC/SWIFT code."
      });
    }
    if (value.routing_number !== undefined && value.method !== "us_ach") {
      context.addIssue({
        code: "custom",
        path: ["routing_number"],
        message: "Routing number is only used with US bank (ACH) transfers."
      });
    }
    if (value.method === "iban") {
      if (!validPayoutIban(value.destination)) {
        context.addIssue({
          code: "custom",
          path: ["destination"],
          message: "Enter a valid IBAN."
        });
      }
    } else if (value.method === "revolut") {
      if (!/^[A-Za-z0-9._-]{3,50}$/.test(value.destination)) {
        context.addIssue({
          code: "custom",
          path: ["destination"],
          message: "Enter a valid Revtag without a URL."
        });
      }
    } else if (value.method === "wise") {
      const isEmail = value.destination.includes("@");
      const valid = isEmail
        ? EmailDestinationSchema.safeParse(value.destination).success
        : /^[A-Za-z0-9._-]{3,50}$/.test(value.destination);
      if (!valid) {
        context.addIssue({
          code: "custom",
          path: ["destination"],
          message: "Enter a valid Wisetag or Wise email address without a URL."
        });
      }
    } else if (value.method === "paypal") {
      if (!EmailDestinationSchema.safeParse(value.destination).success) {
        context.addIssue({
          code: "custom",
          path: ["destination"],
          message: "Enter a valid PayPal email address."
        });
      }
    } else if (value.method === "us_ach") {
      if (value.country !== "US") {
        context.addIssue({
          code: "custom",
          path: ["country"],
          message: "US bank (ACH) transfers require United States as the recipient country."
        });
      }
      if (!value.routing_number || !validUsRoutingNumber(value.routing_number)) {
        context.addIssue({
          code: "custom",
          path: ["routing_number"],
          message: "Enter a valid 9-digit US ABA routing number."
        });
      }
      if (!/^[0-9]{4,17}$/.test(value.destination)) {
        context.addIssue({
          code: "custom",
          path: ["destination"],
          message: "Enter a valid US bank account number (4 to 17 digits)."
        });
      }
    }
  })
  .transform((value) => {
    const needsAtPrefix =
      value.method === "revolut" || (value.method === "wise" && !value.destination.includes("@"));
    return {
      ...value,
      destination: needsAtPrefix ? `@${value.destination}` : value.destination
    };
  });

const payoutCountrySet = new Set<string>(PAYOUT_COUNTRIES);
// Eligibility can evolve; historical encrypted instructions must remain readable.
export const PayoutDetailsSchema = PayoutStoredDetailsSchema.refine(
  (value) => payoutCountrySet.has(value.country),
  { path: ["country"], message: "Choose a supported country." }
);
export type PayoutDetails = z.output<typeof PayoutDetailsSchema>;
export const PayoutPreferenceSummarySchema = z
  .object({
    programme_id: z.uuid(),
    revision: z.uuid(),
    method: z.enum(PAYOUT_METHODS),
    country: z.string().regex(/^[A-Z]{2}$/),
    currency: z.enum(PAYOUT_CURRENCIES),
    masked_destination: z.string().min(1).max(12),
    updated_at: z.string().datetime()
  })
  .strict();
export type PayoutPreferenceSummary = z.infer<typeof PayoutPreferenceSummarySchema>;
export const SavePayoutPreferenceSchema = z
  .object({
    programme_id: z.uuid(),
    expected_revision: z.uuid().nullable(),
    details: PayoutDetailsSchema
  })
  .strict();
export const SavePayoutPreferenceActorSchema = SavePayoutPreferenceSchema.extend({
  expected_user_id: z.uuid()
});
export const CreatorPayoutProgrammeSchema = z
  .object({
    programme_id: z.uuid(),
    name: z.string().min(1).max(100),
    preference: PayoutPreferenceSummarySchema.nullable()
  })
  .strict();
export const PayoutProgrammeBalanceSchema = z
  .object({
    programme_id: z.uuid().nullable(),
    name: z.string().min(1).max(100),
    available_minor: z.number().int().safe(),
    preference: PayoutPreferenceSummarySchema.nullable()
  })
  .strict();
export const PrepareProgrammePayoutSchema = z
  .object({
    partner_id: z.uuid(),
    programme_id: z.uuid(),
    claim_id: z.uuid(),
    preference_revision: z.uuid()
  })
  .strict();
export class PayoutPreferenceError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
