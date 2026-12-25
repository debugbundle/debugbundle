export const DEFAULT_SENSITIVE_KEYS = [
  "password",
  "secret",
  "token",
  "api_key",
  "apikey",
  "access_token",
  "refresh_token",
  "private_key",
  "reference_key",
  "authorization",
  "bearer",
  "cookie",
  "session_id",
  "passwd",
  "passphrase",
  "pwd",
  "credential",
  "credentials",
  "basic_auth",
  "jwt",
  "csrf",
  "xsrf",
  "signing_key",
  "encryption_key",
  "master_key",
  "ssh_key",
  "pem",
  "keystore",
  "keychain",
  "recovery_code",
  "backup_code",
  "ssn",
  "credit_card",
  "card_number",
  "cvv",
  "cvc",
  "pin",
  "expiry",
  "phone",
  "telephone",
  "otp",
  "verification_code",
  "iban",
  "routing_number",
  "account_number",
  "bank_account",
  "passport",
  "drivers_license",
  "connection_string",
  "database_url",
  "dsn",
  "redis_url",
  "mongo_uri"
] as const;

const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

const BENIGN_METADATA_SUFFIXES = new Set([
  "count",
  "length",
  "limit",
  "budget",
  "required",
  "verified",
  "enabled",
  "configured",
  "consent",
  "present",
  "at",
  "ms",
  "seconds",
  "ttl"
]);

const BENIGN_METADATA_PREFIXES = new Set(["has", "is"]);

const NON_PAYMENT_EXPIRY_PREFIXES = new Set([
  "cache",
  "ttl",
  "cert",
  "certificate",
  "trial",
  "subscription",
  "session",
  "lease",
  "lock",
  "dns"
]);

const SAFE_ENUM_VALUES_BY_SUFFIX: Record<string, ReadonlySet<string>> = {
  samesite: new Set(["lax", "strict", "none"]),
  type: new Set(["bearer", "basic", "jwt", "opaque", "oauth", "oauth2", "api_key", "session", "cookie"]),
  status: new Set([
    "allowed",
    "denied",
    "forbidden",
    "unauthorized",
    "authenticated",
    "anonymous",
    "unknown",
    "expired",
    "revoked",
    "valid",
    "invalid",
    "missing",
    "present",
    "active",
    "inactive"
  ])
};

function canonicalizeSensitiveKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

const DEFAULT_LOWER_SENSITIVE_KEYS = new Set<string>(DEFAULT_SENSITIVE_KEYS);
const DEFAULT_CANONICAL_SENSITIVE_KEYS = new Set<string>(
  DEFAULT_SENSITIVE_KEYS.map(canonicalizeSensitiveKey)
);

export function splitKeyIntoSegments(key: string): string[] {
  return key
    .trim()
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((segment) => segment.length > 0);
}

export function isSensitiveKey(key: string, sensitiveKeys: readonly string[]): boolean {
  const normalized = key.trim().toLowerCase();
  const isDefaultList = sensitiveKeys === DEFAULT_SENSITIVE_KEYS;
  if (isDefaultList ? DEFAULT_LOWER_SENSITIVE_KEYS.has(normalized) : sensitiveKeys.includes(normalized)) {
    return true;
  }

  const canonicalSensitiveKeys = isDefaultList
    ? DEFAULT_CANONICAL_SENSITIVE_KEYS
    : new Set(sensitiveKeys.map(canonicalizeSensitiveKey));
  const segments = splitKeyIntoSegments(key);
  for (let start = 0; start < segments.length; start += 1) {
    let combined = "";
    for (let end = start; end < segments.length; end += 1) {
      combined += segments[end];
      if (canonicalSensitiveKeys.has(combined)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Allows strictly non-secret metadata values (booleans, finite numbers, ISO-8601
 * timestamps, or tiny fixed enums) on compound metadata keys such as `token_count`,
 * `has_password`, `cache_expiry`, or `authorization_status` without weakening
 * protection for actual credentials or explicit caller-configured keys.
 */
export function isBenignSensitiveMetadataKey(key: string, value: unknown): boolean {
  const segments = splitKeyIntoSegments(key);
  if (segments.length < 2) {
    return false;
  }

  const first = segments[0]!;
  const last = segments[segments.length - 1]!;
  const isScalarMetadataValue =
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value)) ||
    (typeof value === "string" && ISO_TIMESTAMP_PATTERN.test(value));

  if (isScalarMetadataValue) {
    if (BENIGN_METADATA_SUFFIXES.has(last) || BENIGN_METADATA_PREFIXES.has(first)) {
      return true;
    }
    if (last === "expiry" && segments.slice(0, -1).some((seg) => NON_PAYMENT_EXPIRY_PREFIXES.has(seg))) {
      return true;
    }
  }

  if (typeof value === "string") {
    const allowedEnum = SAFE_ENUM_VALUES_BY_SUFFIX[last];
    if (allowedEnum !== undefined && allowedEnum.has(value.trim().toLowerCase())) {
      return true;
    }
  }

  return false;
}

/** ASCII case-insensitive whole-key match with punctuation significant (e.g. `tag` does not match `tag_name`). */
export function isExactSensitiveKey(key: string, exactKeys: readonly string[]): boolean {
  if (exactKeys.length === 0) {
    return false;
  }

  const normalized = key.trim().toLowerCase();
  return exactKeys.some((candidate) => candidate.trim().toLowerCase() === normalized);
}
