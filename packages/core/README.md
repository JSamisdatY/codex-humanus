# @codex-humanus/core

Libreria di riferimento del protocollo Human-Origin, in TypeScript.

> **Stato:** versione 0.1, bozza. Il formato può ancora cambiare: non usarla in produzione.

Implementa le parti della [specifica](../../spec/human-origin-spec.md) che non dipendono da servizi esterni:

| Modulo | Sezione | Cosa fa |
|---|---|---|
| `normalize.ts` | §4 | Normalizzazione del testo: BOM iniziale, fine riga, NFC, UTF-8 |
| `digest.ts` | §5 | Hash con separazione dei domini e digest multiplo SHA-256 + SHA3-256 |
| `text.ts` | §12.4 | Hash del testo finale |
| `commitment.ts` | §6 | Impegni con salt sugli stati intermedi |
| `jcs.ts` | §7.2 | Canonicalizzazione JSON secondo RFC 8785 |
| `chain.ts` | §7 | Costruzione e verifica della catena di processo |
| `encoding.ts` | §12.3 | Codifica multibase base64url dei valori binari |
| `keys.ts` | §13.1 | Chiavi dell'autore (Ed25519 e SLH-DSA-SHA2-128s) e identificativo |
| `proof.ts` | §13.2 | Prove di firma ibride |
| `certificate.ts` | §12 | Costruzione, controllo della forma ed emissione del certificato |
| `verify.ts` | §14 | Verifica del certificato, con rapporto passo per passo |
| `ots.ts` | §8.5 | Lettura e scrittura del formato delle prove OpenTimestamps |
| `bitcoin.ts` | §8.5 | Intestazioni dei blocchi Bitcoin |
| `anchors.ts` | §8, §14 | Verifica degli ancoraggi e regola di distribuzione nel tempo |
| `ots-client.ts` | §8.5 | Invio ai calendari OpenTimestamps e completamento delle prove (unico modulo che usa la rete) |

Non ancora implementati: marche temporali RFC 3161, calcolo del Profilo di Processo (§9), controfirme dei testimoni (§13.4). Un certificato può quindi raggiungere al massimo il livello L2.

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

// Verifica della catena:
const report = verifyChain(chain.links);
report.valid;   // true
report.issues;  // elenco di errori e avvisi, con codice e messaggio
```

Emissione e verifica di un certificato:

```ts
import { describeProcess, generateAuthorKeys, issueCertificate, textDigest, verifyCertificate } from "@codex-humanus/core";

const keys = generateAuthorKeys(); // le chiavi segrete restano sul dispositivo

const certificate = issueCertificate(
  {
    validFrom: new Date().toISOString(),
    work: { title: "Il mio saggio", language: "it", text: textDigest(testoFinale) },
    process: describeProcess(chain.links, saltFinale),
    profile: { activeHours: 12, sessions: 9 },
    modes: ["keyboard"],
    tools: [{ category: "spellcheck", name: "correttore", purpose: "refusi", extent: "suggestions" }],
    claimedLevel: "L2",
    declaration: "Dichiaro sotto la mia responsabilità che…",
  },
  keys,
);

const report = verifyCertificate(certificate, { text: testoFinale, chain: chain.links });
report.steps;          // esito di ogni passo: ok, failed, not-checked, not-supported
report.verifiedLevel;  // il livello effettivamente verificato, o null
```

Ancoraggio di un anello con OpenTimestamps:

```ts
import { anchorFromTimestamp, stampLink, upgradeTimestamp } from "@codex-humanus/core";

// Durante la scrittura: ai calendari arriva solo un hash, mai il testo.
const { file } = await stampLink(link);

// Qualche ora dopo, quando la conferma è arrivata su Bitcoin:
const { complete } = await upgradeTimestamp(file);
if (complete) anchors.push(anchorFromTimestamp(link, file));
```

Per verificare gli ancoraggi bisogna fornire le intestazioni dei blocchi Bitcoin, prese da una fonte di cui ci si fida (un nodo proprio, o almeno due servizi indipendenti che concordano):

```ts
verifyCertificate(certificate, { text, chain, bitcoinHeaders: { 358391: "<80 byte in esadecimale>" } });
```

In Node, per passare da un proxy HTTP, `fetch` richiede la variabile d'ambiente `NODE_USE_ENV_PROXY=1` (Node 22.21 o successivo).

Il rapporto descrive cosa è stato verificato e cosa no; non contiene mai giudizi sull'umanità dell'autore né punteggi.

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

Tre dipendenze di esecuzione, della stessa famiglia di librerie crittografiche in puro JavaScript, che funzionano allo stesso modo in Node, nei browser e in Obsidian:

- [`@noble/hashes`](https://github.com/paulmillr/noble-hashes): SHA-256 e SHA3-256;
- [`@noble/curves`](https://github.com/paulmillr/noble-curves): Ed25519;
- [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum): SLH-DSA.

I test confrontano SHA-256, SHA3-256 ed Ed25519 con un'implementazione indipendente (`node:crypto`). Per SLH-DSA il confronto indipendente manca ancora.

La firma SLH-DSA-SHA2-128s richiede circa 2 secondi: va bene per un certificato emesso una volta, non per firme frequenti.

## Licenza

Apache 2.0.
