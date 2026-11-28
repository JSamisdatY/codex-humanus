/**
 * Codifica dei valori binari: multibase base64url senza padding (specifica,
 * §12.3), cioè il carattere "u" seguito da base64url (RFC 4648, §5).
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const LOOKUP = new Map([...ALPHABET].map((c, i) => [c, i]));

/** Codifica dei byte in multibase base64url ("u" + base64url senza padding). */
export function toMultibase(bytes: Uint8Array): string {
  let out = "u";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out += ALPHABET[(n >> 18) & 63]! + ALPHABET[(n >> 12) & 63]! + ALPHABET[(n >> 6) & 63]! + ALPHABET[n & 63]!;
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i]! << 16;
    out += ALPHABET[(n >> 18) & 63]! + ALPHABET[(n >> 12) & 63]!;
  } else if (rest === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out += ALPHABET[(n >> 18) & 63]! + ALPHABET[(n >> 12) & 63]! + ALPHABET[(n >> 6) & 63]!;
  }
  return out;
}

/**
 * Decodifica un valore multibase base64url. Rifiuta prefissi diversi da "u",
 * caratteri estranei, padding e codifiche non canoniche (bit finali non nulli),
 * così che a ogni sequenza di byte corrisponda una sola stringa.
 */
export function fromMultibase(value: string): Uint8Array {
  if (typeof value !== "string" || !value.startsWith("u")) {
    throw new TypeError("fromMultibase: è atteso il prefisso multibase \"u\" (base64url)");
  }
  const body = value.slice(1);
  if (body.length % 4 === 1) {
    throw new TypeError("fromMultibase: lunghezza base64url non valida");
  }
  const sextets: number[] = [];
  for (const c of body) {
    const v = LOOKUP.get(c);
    if (v === undefined) throw new TypeError(`fromMultibase: carattere non ammesso ${JSON.stringify(c)}`);
    sextets.push(v);
  }
  const out = new Uint8Array(Math.floor((body.length * 6) / 8));
  let buffer = 0;
  let bits = 0;
  let o = 0;
  for (const v of sextets) {
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buffer >> bits) & 0xff;
    }
  }
  if ((buffer & ((1 << bits) - 1)) !== 0) {
    throw new TypeError("fromMultibase: codifica non canonica (bit finali non nulli)");
  }
  return out;
}
