import {
  DEFAULT_SENSITIVE_KEYS,
  isBenignSensitiveMetadataKey,
  isExactSensitiveKey,
  isSensitiveKey
} from "./keys.js";

const REDACTED = "[REDACTED]";
const HEADER = /\b(Authorization|Proxy-Authorization|Cookie|Set-Cookie)\s*:\s*[^\r\n]*/gi;
const PEM =
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/gi;
const PEM_COMPLETE = new RegExp(PEM.source, "i");
const PEM_START = /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/i;
const DEBUGBUNDLE_TOKEN =
  /\bdbundle_(?:proj|mem|sec|probe|agent|invite|org_invite|org_transfer|whsec|asec)_[A-Za-z0-9_-]+\b/g;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+\/-]{4,}={0,2}(?![A-Za-z0-9._~+\/=-])/gi;
const HIGH_CONFIDENCE_TOKENS: readonly RegExp[] = [
  // JWTs (header.payload.signature)
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  // AWS access key IDs
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  // Stripe secret/restricted/webhook keys
  /\b(?:(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}|whsec_[0-9A-Za-z]{16,})\b/g,
  // GitHub PATs & OAuth/App tokens
  /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/g,
  // OpenAI & Anthropic API keys
  /\bsk-(?:proj-|ant-)[A-Za-z0-9_-]{20,}\b/g,
  // Google / Gemini API keys
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  // Slack tokens
  /\bxox[bpears]-[0-9A-Za-z-]{10,}\b/g,
  // SendGrid API keys
  /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g,
  // Supabase service/personal tokens
  /\bsbp_[a-f0-9]{40}\b/g,
  // Resend API keys
  /\bre_[A-Za-z0-9_]{20,}\b/g,
  // npm & PyPI tokens
  /\b(?:npm_[A-Za-z0-9]{36}|pypi-[A-Za-z0-9_-]{20,})\b/g
];
// Validated US SSN format (excludes 000/666/9xx area, 00 group, 0000 serial, and UUID/slug neighbors).
const SSN = /(?<![A-Za-z0-9_-])(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![A-Za-z0-9_-])/g;
const URL_TEXT =
  /\b(?:https?|postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|s?ftp|wss?):\/\/[^\s<>"']+/gi;
// Do not treat numeric substrings inside UUIDs, hashes, or identifier slugs as cards.
const CARD = /(?<![A-Za-z0-9_-])(?:\d[ -]?){12,18}\d(?![A-Za-z0-9_-])/g;
const PERCENT_ENCODED_ASSIGNMENT =
  /(?<![A-Za-z0-9_.-])([A-Za-z0-9_.-]{1,128})%3([adAD])((?:%[0-9A-Fa-f]{2}|[^\s&,;])+)/g;
const GENERIC_ASSIGNMENT =
  /(?<![A-Za-z0-9_.-])([A-Za-z0-9_.-]{1,128})(["']?\s*[:=]\s*)("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|[^\s&,;]+)/g;

function isValidCard(value: string): boolean {
  const digits = value.replace(/[^0-9]/g, "");
  if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) {
    return false;
  }
  let sum = 0;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if ((digits.length - index) % 2 === 0) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

function parseSimpleScalarForMetadata(raw: string): unknown {
  const unquoted =
    (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))
      ? raw.slice(1, -1)
      : raw;
  if (unquoted === "true") return true;
  if (unquoted === "false") return false;
  if (/^-?\d+(?:\.\d+)?$/.test(unquoted)) {
    const num = Number(unquoted);
    if (Number.isFinite(num)) return num;
  }
  return unquoted;
}

function scrubWebhookUrlPath(url: URL): void {
  const host = url.hostname.toLowerCase();
  if (host === "hooks.slack.com" && /^\/services\/[^/]+/i.test(url.pathname)) {
    url.pathname = "/services/[REDACTED]";
    return;
  }
  if (
    (host === "discord.com" || host === "discordapp.com" || host.endsWith(".discord.com")) &&
    /^\/api(?:\/v\d+)?\/webhooks\/(\d+)\/[^/]+/i.test(url.pathname)
  ) {
    url.pathname = url.pathname.replace(
      /^(\/api(?:\/v\d+)?\/webhooks\/\d+\/)[^/]+/i,
      "$1[REDACTED]"
    );
  }
}

function scrubUrl(
  raw: string,
  additionalKeys: readonly string[],
  exactKeys: readonly string[]
): string {
  const broadKeys = additionalKeys.length === 0 ? DEFAULT_SENSITIVE_KEYS : [...DEFAULT_SENSITIVE_KEYS, ...additionalKeys];
  try {
    const url = new URL(raw);
    if (url.username || url.password) {
      url.username = "REDACTED";
      url.password = "";
    }
    scrubWebhookUrlPath(url);
    const nextQuery = new URLSearchParams();
    for (const [key, value] of url.searchParams) {
      if (key.length > 128 || scrubCredentialText(key, additionalKeys, false, exactKeys) !== key) continue;
      const explicitCustom =
        (additionalKeys.length > 0 && isSensitiveKey(key, additionalKeys)) ||
        isExactSensitiveKey(key, exactKeys);
      const sensitive =
        explicitCustom ||
        (isSensitiveKey(key, broadKeys) &&
          !isBenignSensitiveMetadataKey(key, parseSimpleScalarForMetadata(value))) ||
        scrubCredentialText(value, additionalKeys, false, exactKeys) !== value;
      nextQuery.append(key, sensitive ? REDACTED : value);
    }
    url.search = nextQuery.toString();
    url.hash = "";
    return url.toString();
  } catch {
    // A malformed URL with a recognizable credential must not be emitted verbatim.
    return REDACTED;
  }
}

/** Bounded caller input only. Returns stable replacement text, never the matching secret. */
export function scrubCredentialText(
  input: string,
  additionalKeys: readonly string[],
  scanUrls = true,
  exactKeys: readonly string[] = []
): string {
  if (PEM_START.test(input) && !PEM_COMPLETE.test(input)) return REDACTED;
  const broadKeys =
    additionalKeys.length === 0 ? DEFAULT_SENSITIVE_KEYS : [...DEFAULT_SENSITIVE_KEYS, ...additionalKeys];

  let output = input;

  // Targeted decoding of percent-encoded sensitive assignments without failing on benign `%` (e.g. `100% done`).
  output = output.replace(
    PERCENT_ENCODED_ASSIGNMENT,
    (matched, lhs: string, sepHex: string, rawVal: string) => {
      const explicitCustom =
        (additionalKeys.length > 0 && isSensitiveKey(lhs, additionalKeys)) ||
        isExactSensitiveKey(lhs, exactKeys);
      if (!explicitCustom && !isSensitiveKey(lhs, broadKeys)) {
        return matched;
      }
      const sep = sepHex.toLowerCase() === "a" ? ":" : "=";
      try {
        const decodedVal = decodeURIComponent(rawVal);
        if (!explicitCustom && isBenignSensitiveMetadataKey(lhs, parseSimpleScalarForMetadata(decodedVal))) {
          return matched;
        }
      } catch {
        // Malformed percent sequence on a sensitive key still fails closed.
      }
      return `${lhs}${sep}${REDACTED}`;
    }
  );

  // Scrub URLs and database/broker connection strings before generic `key:val` assignment matching
  // so `scheme://token:secret@host` never loses host/port context.
  if (scanUrls) {
    output = output.replace(URL_TEXT, (matched) => {
      const trailing = matched.match(/[).,;]+$/)?.[0] ?? "";
      return scrubUrl(matched.slice(0, matched.length - trailing.length), additionalKeys, exactKeys) + trailing;
    });
  }

  output = output.replace(PEM, REDACTED).replace(HEADER, "$1: [REDACTED]");
  output = output.replace(BEARER, "$1 [REDACTED]").replace(DEBUGBUNDLE_TOKEN, REDACTED);
  for (const pattern of HIGH_CONFIDENCE_TOKENS) {
    output = output.replace(pattern, REDACTED);
  }
  output = output.replace(SSN, REDACTED);

  output = output.replace(
    GENERIC_ASSIGNMENT,
    (matched, lhs: string, sep: string, rawVal: string) => {
      if (
        rawVal === REDACTED ||
        rawVal === `"${REDACTED}"` ||
        rawVal === `'${REDACTED}'` ||
        rawVal === "%5BREDACTED%5D"
      ) {
        return matched;
      }
      const explicitCustom =
        (additionalKeys.length > 0 && isSensitiveKey(lhs, additionalKeys)) ||
        isExactSensitiveKey(lhs, exactKeys);
      if (explicitCustom) {
        return `${lhs}${sep}${REDACTED}`;
      }
      if (
        isSensitiveKey(lhs, broadKeys) &&
        !isBenignSensitiveMetadataKey(lhs, parseSimpleScalarForMetadata(rawVal))
      ) {
        return `${lhs}${sep}${REDACTED}`;
      }
      return matched;
    }
  );

  output = output.replace(CARD, (candidate) => (isValidCard(candidate) ? REDACTED : candidate));
  return output;
}
