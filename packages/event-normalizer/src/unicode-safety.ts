/**
 * Removes NUL code units (U+0000) and replaces unpaired UTF-16 surrogates
 * (U+D800..U+DFFF) with U+FFFD so strings and JSONB payloads never fail
 * PostgreSQL UTF-8 or JSON validation while preserving valid surrogate pairs.
 */
export function sanitizeUnicodeText(value: string): string {
  let out = "";
  let last = 0;

  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0) {
      out += value.slice(last, i);
      last = i + 1;
      continue;
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
        continue;
      }
      out += `${value.slice(last, i)}\uFFFD`;
      last = i + 1;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      out += `${value.slice(last, i)}\uFFFD`;
      last = i + 1;
    }
  }

  return last === 0 ? value : `${out}${value.slice(last)}`;
}

export function sanitizeNullableUnicodeText(value: string | null | undefined): string | null {
  return typeof value === "string" ? sanitizeUnicodeText(value) : null;
}

function sanitizeUnicodeValueInternal(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "string") {
    return sanitizeUnicodeText(value);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (seen.has(value)) {
    return value;
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const items = value as unknown[];
      let changed = false;
      const next = new Array<unknown>(items.length);
      for (let i = 0; i < items.length; i += 1) {
        const entry: unknown = items[i];
        const cleanEntry = sanitizeUnicodeValueInternal(entry, seen);
        if (cleanEntry !== entry) {
          changed = true;
        }
        next[i] = cleanEntry;
      }
      return changed ? next : value;
    }

    const proto = Object.getPrototypeOf(value) as object | null;
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }

    const keys = Object.keys(value);
    let changed = false;
    const result: Record<string, unknown> =
      proto === null ? (Object.create(null) as Record<string, unknown>) : {};
    for (const key of keys) {
      const cleanKey = sanitizeUnicodeText(key);
      const entry = (value as Record<string, unknown>)[key];
      const cleanEntry = sanitizeUnicodeValueInternal(entry, seen);
      if (cleanKey !== key || cleanEntry !== entry) {
        changed = true;
      }
      Object.defineProperty(result, cleanKey, {
        value: cleanEntry,
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
    return changed ? result : value;
  } finally {
    seen.delete(value);
  }
}

/**
 * Copy-on-write deep sanitizer for JSON-like objects/arrays/strings.
 * Returns the original reference unchanged when no NUL bytes or lone surrogates exist.
 */
export function sanitizeUnicodeValue<T>(value: T): T {
  return sanitizeUnicodeValueInternal(value, new WeakSet<object>()) as T;
}
