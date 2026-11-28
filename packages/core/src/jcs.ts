/**
 * JSON Canonicalization Scheme (JCS), RFC 8785.
 *
 * RFC 8785 definisce la serializzazione di numeri e stringhe come quella di
 * JSON.stringify in ECMAScript, e l'ordinamento delle chiavi per unità di
 * codice UTF-16: è ciò che fa il confronto predefinito tra stringhe in
 * JavaScript. Questa implementazione rifiuta tutto ciò che non è JSON puro
 * (undefined, NaN, Infinity, BigInt, Date, oggetti non semplici), invece di
 * ometterlo o convertirlo in silenzio come farebbe JSON.stringify.
 */

import { assertWellFormed } from "./normalize.js";

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

/** Restituisce la forma canonica JCS di un valore JSON. */
export function canonicalize(value: unknown): string {
  return serialize(value, "$");
}

function serialize(value: unknown, path: string): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) {
        throw new TypeError(`canonicalize: numero non finito in ${path}`);
      }
      return JSON.stringify(value);
    case "string":
      assertWellFormed(value, `canonicalize (${path})`);
      return JSON.stringify(value);
    case "object":
      break;
    default:
      throw new TypeError(`canonicalize: tipo non ammesso (${typeof value}) in ${path}`);
  }

  if (Array.isArray(value)) {
    const items: string[] = [];
    for (let i = 0; i < value.length; i++) {
      if (!(i in value)) {
        throw new TypeError(`canonicalize: elemento mancante in ${path}[${i}]`);
      }
      items.push(serialize(value[i], `${path}[${i}]`));
    }
    return `[${items.join(",")}]`;
  }

  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError(`canonicalize: è ammesso solo un oggetto semplice in ${path}`);
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const members = keys.map((key) => {
    assertWellFormed(key, `canonicalize (chiave in ${path})`);
    return `${JSON.stringify(key)}:${serialize(record[key], `${path}.${key}`)}`;
  });
  return `{${members.join(",")}}`;
}
