/**
 * Chiavi dell'autore e identificativo (specifica, §13.1).
 *
 *   keyId     = SHA-256("human-origin/v0/key" || 0x00 || JCS(publicKeys))
 *   issuer.id = "urn:human-origin:key:" || keyId
 */

import { ed25519 } from "@noble/curves/ed25519.js";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { DomainTag, domainDigest } from "./digest.js";
import { canonicalize } from "./jcs.js";
import { utf8 } from "./normalize.js";
import { fromMultibase, toMultibase } from "./encoding.js";

/** Identificatori degli algoritmi di firma, come compaiono in publicKeys. */
export const SignatureAlgorithm = {
  ed25519: "ed25519",
  slhDsa: "slh-dsa-sha2-128s",
} as const;

export const ED25519_SEED_LENGTH = 32;
export const SLH_DSA_SEED_LENGTH = 48;
const PUBLIC_KEY_LENGTH = 32;

export const ISSUER_PREFIX = "urn:human-origin:key:";

/** Chiavi pubbliche, codificate in multibase base64url. */
export interface PublicKeys {
  ed25519: string;
  "slh-dsa-sha2-128s": string;
}

/**
 * Le due coppie di chiavi dell'autore. Le chiavi segrete NON DEVONO mai
 * lasciare il dispositivo dell'autore.
 */
export interface AuthorKeys {
  publicKeys: PublicKeys;
  issuerId: string;
  secret: {
    ed25519: Uint8Array;
    slhDsa: Uint8Array;
  };
}

/** Semi per una generazione deterministica delle chiavi (solo per i test). */
export interface KeySeeds {
  ed25519: Uint8Array;
  slhDsa: Uint8Array;
}

/**
 * Genera le chiavi dell'autore. Senza semi usa un generatore crittograficamente
 * sicuro; i semi espliciti servono solo per i vettori di test.
 */
export function generateAuthorKeys(seeds?: KeySeeds): AuthorKeys {
  const edSeed = seeds?.ed25519 ?? randomBytes(ED25519_SEED_LENGTH);
  const slhSeed = seeds?.slhDsa ?? randomBytes(SLH_DSA_SEED_LENGTH);
  if (edSeed.length !== ED25519_SEED_LENGTH) {
    throw new TypeError(`generateAuthorKeys: il seme Ed25519 deve essere di ${ED25519_SEED_LENGTH} byte`);
  }
  if (slhSeed.length !== SLH_DSA_SEED_LENGTH) {
    throw new TypeError(`generateAuthorKeys: il seme SLH-DSA deve essere di ${SLH_DSA_SEED_LENGTH} byte`);
  }
  const ed = ed25519.keygen(edSeed);
  const slh = slh_dsa_sha2_128s.keygen(slhSeed);
  const publicKeys: PublicKeys = {
    ed25519: toMultibase(ed.publicKey),
    "slh-dsa-sha2-128s": toMultibase(slh.publicKey),
  };
  return {
    publicKeys,
    issuerId: issuerIdFromPublicKeys(publicKeys),
    secret: { ed25519: ed.secretKey, slhDsa: slh.secretKey },
  };
}

/** Calcola l'identificativo delle chiavi (keyId), in esadecimale minuscolo. */
export function keyIdFromPublicKeys(publicKeys: PublicKeys): string {
  return domainDigest(DomainTag.key, utf8(canonicalize(publicKeys))).sha256;
}

/** Calcola issuer.id a partire dalle chiavi pubbliche. */
export function issuerIdFromPublicKeys(publicKeys: PublicKeys): string {
  return ISSUER_PREFIX + keyIdFromPublicKeys(publicKeys);
}

/**
 * Decodifica e controlla le chiavi pubbliche di un certificato. Lancia un
 * errore se mancano, se hanno campi in più o se la lunghezza non è corretta.
 */
export function decodePublicKeys(value: unknown): { ed25519: Uint8Array; slhDsa: Uint8Array } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("publicKeys deve essere un oggetto");
  }
  const record = value as Record<string, unknown>;
  const expected = Object.values(SignatureAlgorithm) as string[];
  const keys = Object.keys(record);
  if (keys.length !== expected.length || !expected.every((k) => keys.includes(k))) {
    throw new TypeError(`publicKeys deve contenere esattamente: ${expected.join(", ")}`);
  }
  const decode = (alg: string) => {
    const raw = record[alg];
    if (typeof raw !== "string") throw new TypeError(`publicKeys.${alg} deve essere una stringa`);
    const bytes = fromMultibase(raw);
    if (bytes.length !== PUBLIC_KEY_LENGTH) {
      throw new TypeError(`publicKeys.${alg} deve essere di ${PUBLIC_KEY_LENGTH} byte`);
    }
    return bytes;
  };
  return { ed25519: decode(SignatureAlgorithm.ed25519), slhDsa: decode(SignatureAlgorithm.slhDsa) };
}
