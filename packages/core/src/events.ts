/**
 * Registro locale degli eventi, formato di riferimento v0 (specifica, §7.4).
 *
 * Il registro resta sul dispositivo dell'autore; nell'anello compare solo
 * il suo hash. Non contiene il testo, solo posizioni, lunghezze e istanti.
 */

import { canonicalize } from "./jcs.js";
import { normalizeText, utf8 } from "./normalize.js";
import type { LinkStats } from "./chain.js";

export const EVENT_LOG_FORMAT = "human-origin/events/v0";

/** Soglia oltre la quale un intervallo tra eventi è una pausa (§7.4). */
export const PAUSE_THRESHOLD_MS = 300_000;

export type InsertOrigin = "typed" | "paste" | "dictation" | "other";

export type EditEvent =
  | { type: "insert"; t: number; pos: number; length: number; origin: InsertOrigin }
  | { type: "delete"; t: number; pos: number; length: number }
  | { type: "move"; t: number; from: number; to: number; length: number }
  | { type: "snapshot"; t: number; inserted: number; deleted: number };

export interface EventLog {
  format: typeof EVENT_LOG_FORMAT;
  source: string;
  events: EditEvent[];
}

/** Serializza un registro in modo deterministico: UTF-8 della forma JCS (§7.4). */
export function serializeEventLog(log: EventLog): Uint8Array {
  const problem = checkEventLog(log);
  if (problem) throw new TypeError(`serializeEventLog: ${problem}`);
  return utf8(canonicalize(log));
}

/** Controlla un registro; restituisce un messaggio d'errore o null. */
export function checkEventLog(log: EventLog): string | null {
  if (log.format !== EVENT_LOG_FORMAT) return `formato atteso ${EVENT_LOG_FORMAT}`;
  if (typeof log.source !== "string" || log.source === "") return "source deve essere una stringa non vuota";
  let previous = -Infinity;
  for (const [i, e] of log.events.entries()) {
    const nums: number[] =
      e.type === "insert" || e.type === "delete"
        ? [e.t, e.pos, e.length]
        : e.type === "move"
          ? [e.t, e.from, e.to, e.length]
          : e.type === "snapshot"
            ? [e.t, e.inserted, e.deleted]
            : [];
    if (nums.length === 0) return `evento ${i}: tipo non previsto`;
    if (!nums.every((n) => Number.isSafeInteger(n) && n >= 0)) return `evento ${i}: valori non interi o negativi`;
    if (e.type === "insert" && !["typed", "paste", "dictation", "other"].includes(e.origin)) {
      return `evento ${i}: origin non previsto`;
    }
    if (e.t < previous) return `evento ${i}: istante anteriore a quello dell'evento precedente`;
    previous = e.t;
  }
  return null;
}

/** Calcola i contatori di un anello a partire dal suo registro (§7.4). */
export function statsFromEvents(events: readonly EditEvent[]): LinkStats {
  const stats: LinkStats = { inserted: 0, deleted: 0, moved: 0, pasted: 0, activeSeconds: 0 };
  let activeMs = 0;
  let onlySnapshots = true;
  events.forEach((e, i) => {
    switch (e.type) {
      case "insert":
        stats.inserted += e.length;
        if (e.origin === "paste") stats.pasted += e.length;
        break;
      case "delete":
        stats.deleted += e.length;
        break;
      case "move":
        stats.moved += e.length;
        break;
      case "snapshot":
        stats.inserted += e.inserted;
        stats.deleted += e.deleted;
        break;
    }
    if (e.type !== "snapshot") onlySnapshots = false;
    const prev = events[i - 1];
    if (prev) {
      const gap = e.t - prev.t;
      if (gap <= PAUSE_THRESHOLD_MS) activeMs += gap;
    }
  });
  stats.activeSeconds = onlySnapshots ? 0 : Math.floor(activeMs / 1000);
  return stats;
}

/** Oltre questa distanza di modifica il confronto ripiega su una stima per eccesso. */
const MAX_EDIT_DISTANCE = 50_000;

/**
 * Caratteri inseriti e cancellati tra due stati, per l'evento `snapshot`.
 * Usa la distanza di modifica minima (algoritmo di Myers) sui caratteri
 * Unicode degli stati normalizzati. Se le differenze sono enormi, ripiega
 * sul blocco centrale diverso, che è una stima per eccesso.
 */
export function diffCounts(before: string, after: string): { inserted: number; deleted: number } {
  const a = [...normalizeText(before)];
  const b = [...normalizeText(after)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const x = a.slice(start, endA);
  const y = b.slice(start, endB);
  const d = editDistance(x, y, MAX_EDIT_DISTANCE) ?? x.length + y.length;
  const inserted = (d + (y.length - x.length)) / 2;
  const deleted = (d - (y.length - x.length)) / 2;
  return { inserted, deleted };
}

/** Distanza di modifica con soli inserimenti e cancellazioni (Myers, 1986). */
function editDistance(a: string[], b: string[], max: number): number | null {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return n + m;
  const limit = Math.min(max, n + m);
  const offset = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  for (let d = 0; d <= limit; d++) {
    for (let k = -d; k <= d; k += 2) {
      let xPos =
        k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1;
      let yPos = xPos - k;
      while (xPos < n && yPos < m && a[xPos] === b[yPos]) {
        xPos++;
        yPos++;
      }
      v[offset + k] = xPos;
      if (xPos >= n && yPos >= m) return d;
    }
  }
  return null;
}
