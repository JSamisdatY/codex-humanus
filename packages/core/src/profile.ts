/**
 * Profilo di Processo (specifica, §9): una descrizione aggregata del
 * processo, non un punteggio. Le metriche non osservabili sono omesse.
 */

import { normalizeText } from "./normalize.js";
import type { Link } from "./chain.js";
import type { ProcessProfile } from "./certificate.js";

/** Intervallo tra anelli oltre il quale inizia una nuova sessione (§9.2). */
export const SESSION_GAP_MS = 30 * 60 * 1000;

export interface ProfileInput {
  links: readonly Link[];
  finalText: string;
  anchors: number;
  /** "events" se il client registra le singole modifiche, "snapshots" se osserva solo i salvataggi. */
  observation: "events" | "snapshots";
  /** Numero di eventi `move`, se il client registra gli eventi. */
  blockMoves?: number;
}

/** Calcola il Profilo di Processo secondo il §9.2. */
export function computeProfile(input: ProfileInput): ProcessProfile {
  const { links, observation } = input;
  if (links.length === 0) throw new RangeError("computeProfile: la catena è vuota");

  let inserted = 0;
  let deleted = 0;
  let pasted = 0;
  let activeSeconds = 0;
  let sessions = 1;
  links.forEach((link, i) => {
    inserted += link.stats.inserted;
    deleted += link.stats.deleted;
    pasted += link.stats.pasted;
    activeSeconds += link.stats.activeSeconds;
    const prev = links[i - 1];
    if (prev && Date.parse(link.declaredTime) - Date.parse(prev.declaredTime) > SESSION_GAP_MS) sessions++;
  });

  const finalLength = [...normalizeText(input.finalText)].length;
  const profile: ProcessProfile = {
    observation,
    links: links.length,
    anchors: input.anchors,
    sessions,
    charsInserted: inserted,
    charsDeleted: deleted,
  };
  if (finalLength > 0) profile.ratioWrittenToFinal = Math.round((inserted / finalLength) * 100) / 100;
  if (observation === "events") {
    profile.activeHours = Math.round(activeSeconds / 3600);
    if (inserted > 0) profile.pastedShare = Math.round((pasted / inserted) * 100);
    if (input.blockMoves !== undefined) profile.blockMoves = input.blockMoves;
  }
  return profile;
}
