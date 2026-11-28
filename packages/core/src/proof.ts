/**
 * Prove di firma del certificato (specifica, §13.2).
 *
 *   M = JCS({ "document": certificato senza proof, "proof": prova senza proofValue })
 *
 *   Ed25519: firma di  "human-origin/v0/proof" || 0x00 || M
 *   SLH-DSA: firma "pura" FIPS 205 di M, con contesto "human-origin/v0/proof"
 */

import { ed25519 } from "@noble/curves/ed25519.js";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { DomainTag, domainInput } from "./digest.js";
import { canonicalize } from "./jcs.js";
import { utf8 } from "./normalize.js";
import { fromMultibase, toMultibase } from "./encoding.js";
import { SignatureAlgorithm, type AuthorKeys } from "./keys.js";

export const Cryptosuite = {
  ed25519: "human-origin-ed25519-jcs-v0",
  slhDsa: "human-origin-slh-dsa-sha2-128s-jcs-v0",
} as const;

export type Cryptosuite = (typeof Cryptosuite)[keyof typeof Cryptosuite];

/** Una prova Data Integrity del certificato. */
export interface Proof {
  type: "DataIntegrityProof";
  cryptosuite: Cryptosuite;
  created: string;
  verificationMethod: string;
  proofPurpose: "assertionMethod";
  proofValue: string;
}

export type ProofConfig = Omit<Proof, "proofValue">;

const CONTEXT = utf8(DomainTag.proof);

/** Il frammento di verificationMethod per ciascuna suite. */
export const VERIFICATION_FRAGMENT: Record<Cryptosuite, string> = {
  [Cryptosuite.ed25519]: `#${SignatureAlgorithm.ed25519}`,
  [Cryptosuite.slhDsa]: `#${SignatureAlgorithm.slhDsa}`,
};

/** Costruisce il messaggio M firmato da una prova. */
export function proofMessage(document: object, config: ProofConfig): Uint8Array {
  return utf8(canonicalize({ document, proof: config }));
}

/** Opzioni di firma. */
export interface SignOptions {
  /**
   * Usa la variante deterministica di SLH-DSA, senza casualità aggiuntiva.
   * Serve per i vettori di test; per l'uso reale è preferibile la variante
   * con casualità aggiuntiva (predefinita).
   */
  deterministic?: boolean;
}

/** Firma un documento (certificato senza proof) con entrambe le suite. */
export function signDocument(
  document: object,
  keys: AuthorKeys,
  created: string,
  options: SignOptions = {},
): Proof[] {
  return [Cryptosuite.ed25519, Cryptosuite.slhDsa].map((cryptosuite) => {
    const config: ProofConfig = {
      type: "DataIntegrityProof",
      cryptosuite,
      created,
      verificationMethod: keys.issuerId + VERIFICATION_FRAGMENT[cryptosuite],
      proofPurpose: "assertionMethod",
    };
    const message = proofMessage(document, config);
    const signature =
      cryptosuite === Cryptosuite.ed25519
        ? ed25519.sign(domainInput(DomainTag.proof, message), keys.secret.ed25519)
        : slh_dsa_sha2_128s.sign(message, keys.secret.slhDsa, {
            context: CONTEXT,
            ...(options.deterministic ? { extraEntropy: false as const } : {}),
          });
    return { ...config, proofValue: toMultibase(signature) };
  });
}

/** Verifica la firma di una singola prova con la chiave pubblica indicata. */
export function verifyProofSignature(document: object, proof: Proof, publicKey: Uint8Array): boolean {
  const { proofValue, ...config } = proof;
  let signature: Uint8Array;
  try {
    signature = fromMultibase(proofValue);
  } catch {
    return false;
  }
  const message = proofMessage(document, config);
  try {
    if (proof.cryptosuite === Cryptosuite.ed25519) {
      return ed25519.verify(signature, domainInput(DomainTag.proof, message), publicKey);
    }
    if (proof.cryptosuite === Cryptosuite.slhDsa) {
      return slh_dsa_sha2_128s.verify(signature, message, publicKey, { context: CONTEXT });
    }
  } catch {
    return false;
  }
  return false;
}
