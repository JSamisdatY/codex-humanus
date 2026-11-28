/**
 * Catena di processo (specifica, §7).
 *
 * Ogni anello impegna lo stato del documento alla sua chiusura, riassume gli
 * eventi dall'anello precedente e contiene l'hash dell'anello precedente.
 *
 *   hash_anello = H("human-origin/v0/link" || 0x00 || JCS(anello))
 */

import { canonicalize } from "./jcs.js";
import {
  DomainTag,
  domainDigest,
  digestEquals,
  isMultiDigest,
  type MultiDigest,
} from "./digest.js";
import { commitState, generateSalt, verifyCommitment } from "./commitment.js";
import { utf8 } from "./normalize.js";
import { isRfc3339Utc } from "./time.js";

/** Contatori aggregati di un anello (§7.1). */
export interface LinkStats {
  inserted: number;
  deleted: number;
  moved: number;
  pasted: number;
  activeSeconds: number;
}

/** Un anello della catena di processo (§7.1). */
export interface Link {
  seq: number;
  prev: MultiDigest | null;
  declaredTime: string;
  state: MultiDigest;
  events: MultiDigest;
  stats: LinkStats;
}

export const LINK_FIELDS = ["seq", "prev", "declaredTime", "state", "events", "stats"] as const;
export const STATS_FIELDS = ["inserted", "deleted", "moved", "pasted", "activeSeconds"] as const;

/** Hash di un anello: digest multiplo della sua forma canonica JCS (§7.2). */
export function hashLink(link: Link): MultiDigest {
  return domainDigest(DomainTag.link, utf8(canonicalize(link)));
}

/** Hash del registro locale degli eventi di un anello (§7.4). */
export function eventsDigest(eventLog: Uint8Array): MultiDigest {
  return domainDigest(DomainTag.events, eventLog);
}

/** Un problema trovato verificando una catena. */
export interface ChainIssue {
  /** "error" rende la catena non valida; "warning" va solo segnalato. */
  severity: "error" | "warning";
  /** Indice dell'anello nell'elenco fornito, o null se riguarda la catena intera. */
  index: number | null;
  code: string;
  message: string;
}

/** Esito della verifica di una catena. */
export interface ChainReport {
  valid: boolean;
  /** Hash dell'ultimo anello, se la catena è valida. */
  head: MultiDigest | null;
  length: number;
  issues: ChainIssue[];
}

/**
 * Controlla la forma di un singolo anello. Restituisce l'elenco dei problemi;
 * un elenco vuoto significa che l'anello è ben formato.
 */
export function checkLinkShape(value: unknown, index: number | null = null): ChainIssue[] {
  const issues: ChainIssue[] = [];
  const fail = (code: string, message: string) =>
    issues.push({ severity: "error", index, code, message });

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail("link-not-object", "l'anello non è un oggetto JSON");
    return issues;
  }
  const link = value as Record<string, unknown>;

  const extra = Object.keys(link).filter((k) => !(LINK_FIELDS as readonly string[]).includes(k));
  if (extra.length > 0) fail("link-unknown-fields", `campi non previsti: ${extra.join(", ")}`);

  if (!isNonNegativeInteger(link.seq)) fail("seq-invalid", "seq deve essere un intero non negativo");

  if (link.seq === 0) {
    if (link.prev !== null) fail("prev-not-null", "il primo anello deve avere prev = null");
  } else if (!isMultiDigest(link.prev)) {
    fail("prev-invalid", "prev deve essere un digest multiplo");
  }

  if (!isRfc3339Utc(link.declaredTime)) {
    fail("time-invalid", "declaredTime deve essere una data RFC 3339 in UTC (suffisso Z)");
  }
  if (!isMultiDigest(link.state)) fail("state-invalid", "state deve essere un digest multiplo");
  if (!isMultiDigest(link.events)) fail("events-invalid", "events deve essere un digest multiplo");

  const stats = link.stats;
  if (typeof stats !== "object" || stats === null || Array.isArray(stats)) {
    fail("stats-invalid", "stats deve essere un oggetto");
  } else {
    const record = stats as Record<string, unknown>;
    const keys = Object.keys(record);
    const missing = STATS_FIELDS.filter((k) => !keys.includes(k));
    const unknown = keys.filter((k) => !(STATS_FIELDS as readonly string[]).includes(k));
    if (missing.length > 0) fail("stats-missing", `contatori mancanti: ${missing.join(", ")}`);
    if (unknown.length > 0) fail("stats-unknown", `contatori non previsti: ${unknown.join(", ")}`);
    for (const k of STATS_FIELDS) {
      if (k in record && !isNonNegativeInteger(record[k])) {
        fail("stats-value-invalid", `stats.${k} deve essere un intero non negativo`);
      }
    }
  }
  return issues;
}

/**
 * Verifica una catena completa (specifica, §14, passo 4): forma di ogni
 * anello, numerazione consecutiva da 0, collegamento di ogni anello al
 * precedente tramite prev. Le date dichiarate che tornano indietro sono
 * segnalate come avviso, perché non hanno valore probatorio (§7.1).
 */
export function verifyChain(links: readonly unknown[]): ChainReport {
  const issues: ChainIssue[] = [];

  if (links.length === 0) {
    issues.push({ severity: "error", index: null, code: "chain-empty", message: "la catena è vuota" });
    return { valid: false, head: null, length: 0, issues };
  }

  let previousHash: MultiDigest | null = null;
  let previousTime: number | null = null;
  let shapeOk = true;

  links.forEach((value, index) => {
    const shapeIssues = checkLinkShape(value, index);
    issues.push(...shapeIssues);
    if (shapeIssues.length > 0) {
      shapeOk = false;
      previousHash = null;
      previousTime = null;
      return;
    }
    const link = value as Link;

    if (link.seq !== index) {
      issues.push({
        severity: "error",
        index,
        code: "seq-mismatch",
        message: `seq atteso ${index}, trovato ${link.seq}`,
      });
    }
    if (index > 0 && previousHash !== null && link.prev !== null) {
      if (!digestEquals(link.prev, previousHash)) {
        issues.push({
          severity: "error",
          index,
          code: "prev-mismatch",
          message: "prev non corrisponde all'hash dell'anello precedente",
        });
      }
    }

    const time = Date.parse(link.declaredTime);
    if (previousTime !== null && time < previousTime) {
      issues.push({
        severity: "warning",
        index,
        code: "time-decreasing",
        message: "declaredTime è anteriore a quello dell'anello precedente",
      });
    }

    previousHash = hashLink(link);
    previousTime = time;
  });

  const valid = shapeOk && !issues.some((i) => i.severity === "error");
  return { valid, head: valid ? previousHash : null, length: links.length, issues };
}

/**
 * Verifica il legame tra l'ultimo anello e il testo finale (§7.5): l'impegno
 * ricalcolato con il testo e il salt finale deve coincidere con lo state
 * dell'ultimo anello.
 */
export function verifyFinalState(lastLink: Link, finalText: string, finalSalt: Uint8Array): boolean {
  return verifyCommitment(lastLink.state, finalText, finalSalt);
}

/** Dati che il client fornisce per chiudere un anello. */
export interface AppendInput {
  /** Stato completo del documento alla chiusura dell'anello. */
  state: string;
  /** Registro locale degli eventi dell'anello, in forma serializzata. */
  eventLog: Uint8Array;
  stats: LinkStats;
  /** Ora dichiarata; se omessa si usa l'ora corrente del dispositivo. */
  declaredTime?: string;
  /** Salt dell'impegno; se omesso ne viene generato uno nuovo. */
  salt?: Uint8Array;
}

/** Un anello chiuso, con i segreti locali che servono per rivelarlo in seguito. */
export interface AppendedLink {
  link: Link;
  hash: MultiDigest;
  /** Segreto locale: da conservare sul dispositivo, non va pubblicato. */
  salt: Uint8Array;
}

/**
 * Costruisce una catena di processo un anello alla volta, sul dispositivo
 * dell'autore. Gli stati e i salt restano in memoria del chiamante, che deve
 * conservarli localmente per un'eventuale rivelazione differita (§12.7).
 */
export class ChainBuilder {
  #links: Link[] = [];
  #head: MultiDigest | null = null;
  #lastTime: number | null = null;

  /**
   * Riprende una catena salvata, dopo averla verificata. Lancia un errore se
   * la catena non è valida.
   */
  static resume(links: readonly Link[]): ChainBuilder {
    const builder = new ChainBuilder();
    if (links.length === 0) return builder;
    const report = verifyChain(links);
    if (!report.valid) {
      throw new TypeError(`resume: catena non valida (${report.issues.map((i) => i.message).join("; ")})`);
    }
    builder.#links = links.map((l) => structuredClone(l));
    builder.#head = report.head;
    builder.#lastTime = Math.max(...links.map((l) => Date.parse(l.declaredTime)));
    return builder;
  }

  get length(): number {
    return this.#links.length;
  }

  get head(): MultiDigest | null {
    return this.#head;
  }

  get links(): readonly Link[] {
    return this.#links;
  }

  append(input: AppendInput): AppendedLink {
    const salt = input.salt ?? generateSalt();
    const declaredTime = input.declaredTime ?? new Date().toISOString();
    if (!isRfc3339Utc(declaredTime)) {
      throw new TypeError("append: declaredTime deve essere una data RFC 3339 in UTC (suffisso Z)");
    }
    const time = Date.parse(declaredTime);
    if (this.#lastTime !== null && time < this.#lastTime) {
      throw new RangeError("append: declaredTime non può essere anteriore a quello dell'anello precedente");
    }

    const link: Link = {
      seq: this.#links.length,
      prev: this.#head,
      declaredTime,
      state: commitState(input.state, salt),
      events: eventsDigest(input.eventLog),
      stats: { ...input.stats },
    };
    const issues = checkLinkShape(link);
    if (issues.length > 0) {
      throw new TypeError(`append: anello non valido (${issues.map((i) => i.message).join("; ")})`);
    }

    const hash = hashLink(link);
    this.#links.push(link);
    this.#head = hash;
    this.#lastTime = time;
    return { link, hash, salt };
  }
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
