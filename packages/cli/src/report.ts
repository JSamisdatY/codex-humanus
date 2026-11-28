/** Presentazione in italiano del rapporto di verifica (specifica, §14). */

import type { StepName, StepStatus, VerificationReport } from "@codex-humanus/core";

const STEP_LABELS: Record<StepName, string> = {
  format: "Formato del certificato",
  signatures: "Firme dell'autore (Ed25519 e SLH-DSA)",
  text: "Corrispondenza con il testo",
  chain: "Catena di processo",
  finalState: "Legame tra catena e testo",
  anchors: "Ancoraggi temporali",
  anchorDistribution: "Distribuzione nel tempo",
  witnesses: "Controfirme dei testimoni",
};

const STATUS_LABELS: Record<StepStatus, string> = {
  ok: "superato",
  failed: "NON superato",
  "not-checked": "non eseguito",
  "not-supported": "non ancora supportato",
};

const STATUS_MARKS: Record<StepStatus, string> = {
  ok: "[ok]",
  failed: "[!!]",
  "not-checked": "[--]",
  "not-supported": "[..]",
};

/** Restituisce le righe del rapporto, pronte da stampare. */
export function formatReport(report: VerificationReport): string[] {
  const lines: string[] = [];
  const d = report.declared;
  lines.push("Rapporto di verifica Human-Origin");
  lines.push("");
  lines.push(`Autore (dichiarato): ${d.issuerName ?? "nome non indicato"}`);
  lines.push(`Identificativo delle chiavi: ${d.issuerId ?? "non leggibile"}`);
  lines.push("Identità: non verificata. Il certificato dimostra il possesso delle chiavi, non chi le possiede.");
  lines.push(`Emesso il: ${d.validFrom ?? "data non leggibile"}`);
  lines.push("");
  lines.push("Controlli:");
  for (const [name, step] of Object.entries(report.steps) as [StepName, VerificationReport["steps"][StepName]][]) {
    lines.push(`  ${STATUS_MARKS[step.status]} ${STEP_LABELS[name]}: ${STATUS_LABELS[step.status]}`);
    lines.push(`       ${step.note}`);
    for (const issue of step.issues) {
      const kind = issue.severity === "error" ? "errore" : "avviso";
      lines.push(`       - ${kind}: ${issue.message}${issue.path ? ` (${issue.path})` : ""}`);
    }
  }
  lines.push("");
  lines.push(`Livello dichiarato: ${report.claimedLevel ?? "non leggibile"}`);
  lines.push(`Livello verificato: ${report.verifiedLevel ?? "nessuno"}`);
  if (report.unmetForClaimedLevel.length > 0) {
    lines.push("Requisiti non soddisfatti per il livello dichiarato:");
    for (const u of report.unmetForClaimedLevel) lines.push(`  - ${u}`);
  }

  const proven = report.anchors.filter((a) => a.status === "ok");
  if (proven.length > 0) {
    lines.push("");
    lines.push("Date provate dagli ancoraggi (tolleranza di circa 2 ore):");
    for (const a of proven) {
      lines.push(`  - versione ${a.seq}: esisteva entro il ${new Date(a.attestedTime! * 1000).toISOString()} (blocco Bitcoin ${a.blockHeight})`);
    }
  }

  lines.push("");
  lines.push("Dichiarato dall'autore:");
  if (isRecord(d.profile)) {
    lines.push("  Profilo di Processo:");
    for (const [k, v] of Object.entries(d.profile)) lines.push(`    ${k}: ${String(v)}`);
  }
  if (Array.isArray(d.modes)) lines.push(`  Modalità di scrittura: ${d.modes.join(", ")}`);
  if (Array.isArray(d.tools)) {
    if (d.tools.length === 0) lines.push("  Strumenti di supporto: nessuno dichiarato");
    for (const t of d.tools) {
      if (isRecord(t)) lines.push(`  Strumento: ${t.name} (${t.category}, ${t.extent}): ${t.purpose}`);
    }
  }
  if (typeof d.declaration === "string") lines.push(`  Dichiarazione: "${d.declaration}"`);

  lines.push("");
  lines.push("Questo rapporto descrive che cosa è stato verificato e che cosa no.");
  lines.push("Non è un giudizio sull'autore né sull'opera.");
  return lines;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
