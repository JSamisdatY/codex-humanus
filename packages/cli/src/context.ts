/** Dipendenze esterne dei comandi, sostituibili nei test. */

export type Fetch = (
  url: string,
  init?: { method?: string; body?: Uint8Array; headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

export interface Context {
  /** Percorso del file delle chiavi dell'autore. */
  keysPath: string;
  fetch: Fetch;
  /** Ora corrente. */
  now: () => Date;
  /** Stampa una riga per l'utente. */
  out: (line: string) => void;
  /** Calendari OpenTimestamps; se assente si usano quelli predefiniti. */
  calendars?: readonly string[];
  /** Fonti delle intestazioni dei blocchi; se assente si usano quelle predefinite. */
  headerSources?: readonly string[];
}

/** Errore destinato all'utente: viene stampato senza traccia dello stack. */
export class UserError extends Error {
  override name = "UserError";
}
