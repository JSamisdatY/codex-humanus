/**
 * Normalizzazione del testo (specifica, §4).
 *
 * Prima di qualsiasi hash o impegno, un testo viene:
 *  1. privato dell'eventuale BOM iniziale (U+FEFF);
 *  2. con tutte le fini riga (CR LF, CR) convertite in LF;
 *  3. portato in forma di normalizzazione Unicode NFC;
 *  4. codificato in UTF-8.
 *
 * Nessun'altra trasformazione è ammessa.
 */

const BOM = "﻿";

/** Restituisce il testo normalizzato secondo il §4 della specifica. */
export function normalizeText(text: string): string {
  if (typeof text !== "string") {
    throw new TypeError("normalizeText: il testo deve essere una stringa");
  }
  assertWellFormed(text, "normalizeText");
  const withoutBom = text.startsWith(BOM) ? text.slice(BOM.length) : text;
  const lf = withoutBom.replace(/\r\n?/g, "\n");
  return lf.normalize("NFC");
}

const encoder = new TextEncoder();

/** Normalizza il testo e lo codifica in UTF-8. */
export function normalizedTextBytes(text: string): Uint8Array {
  return encoder.encode(normalizeText(text));
}

/** Codifica una stringa in UTF-8 senza altre trasformazioni. */
export function utf8(text: string): Uint8Array {
  return encoder.encode(text);
}

/**
 * Rifiuta le stringhe con surrogati UTF-16 isolati: non rappresentano testo
 * Unicode valido e TextEncoder li sostituirebbe in silenzio con U+FFFD.
 */
export function assertWellFormed(text: string, where: string): void {
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text)) {
    throw new TypeError(`${where}: la stringa contiene surrogati UTF-16 isolati`);
  }
}
