import { createHash } from "node:crypto";
import { decryptIntegrationSecret, encryptIntegrationSecret } from "./integration-secret-crypto.js";

const LEGACY_HASH_PREFIX = "sha256:";

export function resolveSigningSecretEncryptionKey(explicitKey?: string): string | null {
  const candidate = (explicitKey ?? process.env["INTEGRATION_SECRET_ENCRYPTION_KEY"] ?? "").trim();
  return candidate.length > 0 ? candidate : null;
}

export function sealSigningSecret(
  plaintext: string,
  explicitKey?: string
): { ciphertext: string | null; legacyValue: string } {
  const key = resolveSigningSecretEncryptionKey(explicitKey);
  if (key === null) {
    return {
      ciphertext: null,
      legacyValue: plaintext
    };
  }

  const hash = createHash("sha256").update(plaintext, "utf8").digest("hex");
  return {
    ciphertext: encryptIntegrationSecret(plaintext, key),
    legacyValue: `${LEGACY_HASH_PREFIX}${hash}`
  };
}

export function unsealSigningSecret(
  row: {
    signing_secret_ciphertext?: string | null;
    signing_secret?: string | null;
  },
  explicitKey?: string
): string | null {
  if (
    typeof row.signing_secret_ciphertext === "string" &&
    row.signing_secret_ciphertext.length > 0
  ) {
    const key = resolveSigningSecretEncryptionKey(explicitKey);
    if (key === null) {
      throw new Error("integration_secret_encryption_key_missing");
    }
    return decryptIntegrationSecret(row.signing_secret_ciphertext, key);
  }

  if (typeof row.signing_secret === "string" && row.signing_secret.length > 0) {
    if (row.signing_secret.startsWith(LEGACY_HASH_PREFIX)) {
      return null;
    }
    return row.signing_secret;
  }

  return null;
}
