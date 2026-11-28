# @codex-humanus/core

Libreria di riferimento del protocollo Human-Origin, in TypeScript.

> **Stato:** versione 0.1, bozza. Il formato può ancora cambiare: non usarla in produzione.

Implementa le parti della [specifica](../../spec/human-origin-spec.md) che non dipendono da servizi esterni:

| Modulo | Sezione | Cosa fa |
|---|---|---|
| `normalize.ts` | §4 | Normalizzazione del testo: BOM iniziale, fine riga, NFC, UTF-8 |
| `digest.ts` | §5 | Hash con separazione dei domini e digest multiplo SHA-256 + SHA3-256 |
| `text.ts` | §12.3 | Hash del testo finale |
| `commitment.ts` | §6 | Impegni con salt sugli stati intermedi |
| `jcs.ts` | §7.2 | Canonicalizzazione JSON secondo RFC 8785 |
| `chain.ts` | §7 | Costruzione e verifica della catena di processo |

Non ancora implementati: ancoraggi temporali, Profilo di Processo, certificato e firme.

## Esempio

```ts
import { ChainBuilder, verifyChain, verifyFinalState } from "@codex-humanus/core";

const chain = new ChainBuilder();

// Sul dispositivo dell'autore, a ogni salvataggio o pausa:
const { link, salt } = chain.append({
  state: testoCompletoDelDocumento,
  eventLog: registroEventiSerializzato,
  stats: { inserted: 312, deleted: 87, moved: 0, pasted: 0, activeSeconds: 640 },
});
// `salt` è un segreto locale: va conservato sul dispositivo, non pubblicato.

// Verifica:
const report = verifyChain(chain.links);
report.valid;   // true
report.issues;  // elenco di errori e avvisi, con codice e messaggio
```

## Sviluppo

```bash
npm install
```

```bash
npm test
```

```bash
npm run vectors
```

`npm run vectors` rigenera `spec/test-vectors/v0-core.json`. Se i vettori cambiano, la modifica va prima motivata nella specifica.

## Dipendenze

Una sola dipendenza di esecuzione: [`@noble/hashes`](https://github.com/paulmillr/noble-hashes), implementazione verificata e senza dipendenze di SHA-256 e SHA3-256 che funziona allo stesso modo in Node, nei browser e in Obsidian.

## Licenza

Apache 2.0.
