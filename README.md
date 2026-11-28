# Codex Humanus — Protocollo Human-Origin

**Uno standard aperto per documentare e verificare, oggi e tra cinquant'anni, la genesi umana delle opere scritte.**

> **Stato:** progetto in fase iniziale. Esistono la visione, l'analisi critica, il threat model, una prima bozza della specifica e le prime parti della libreria di riferimento (normalizzazione, hash, impegni, catena di processo, certificato con firme ibride, ancoraggi OpenTimestamps e verificatore) e uno strumento a riga di comando che permette di provare il flusso completo. **Niente è ancora pronto per l'uso reale.**

---

## Perché

Stiamo entrando in un'epoca in cui un testo generato da un'intelligenza artificiale può essere indistinguibile, per stile e qualità, da uno scritto da una persona. I software che cercano di riconoscere l'IA a posteriori sono destinati a perdere questa corsa.

Il rischio non è solo commerciale: è storico. Senza una documentazione raccolta *adesso*, nel 2050 storici e lettori non avranno modo di distinguere un saggio scritto da una filosofa nel 2026 da una simulazione prodotta da un modello futuro. La nostra epoca rischia di diventare un buco nero della provenienza.

Oggi possiamo ancora osservare il processo creativo umano **mentre avviene**. Human-Origin serve a sigillarlo in una capsula del tempo verificabile.

## L'idea in una frase

**Non si certifica il risultato, si documenta il processo.** Un testo generato nasce "già finito"; un testo umano nasce per stratificazione: bozze, ripensamenti, spostamenti, riscritture, distribuiti nel tempo. Human-Origin registra questa stratificazione sul dispositivo dell'autore, senza far uscire il testo, e la ancora nel tempo con prove crittografiche che chiunque potrà verificare anche senza di noi.

## Cosa promettiamo (e cosa no)

Nessun software può dimostrare che un essere umano ha *pensato* un testo. Human-Origin **non è una "prova di umanità"** e non emette mai verdetti del tipo "non umano".

Human-Origin fornisce un'**evidenza di processo verificabile**: una storia di elaborazione ancorata nel tempo, firmata da una persona che se ne assume la responsabilità, che rende la falsificazione **costosa, lenta e rischiosa**.

Ogni certificato dichiara un **livello di garanzia**:

| Livello | Nome | Cosa documenta |
|---|---|---|
| **L0** | Autodichiarazione | Dichiarazione firmata dall'autore, con marca temporale |
| **L1** | Processo registrato | Log locale del processo, legato agli stati del documento |
| **L2** | Processo ancorato | Catena di hash ancorata nel tempo durante tutta la scrittura |
| **L3** | Processo testimoniato | L2 più la controfirma di terzi (editor, editore, istituzione) |

L'uso di strumenti di supporto (correttori, ricerca, traduzione di una citazione, IA consultata come enciclopedia) è legittimo: l'autore lo **dichiara** nel certificato. Scrivere a mano e poi ricopiare, dettare o usare tecnologie assistive sono modalità di scrittura legittime e supportate.

## Principi

- **Privacy prima di tutto:** il testo e i dati grezzi di battitura non lasciano mai il dispositivo dell'autore.
- **Local-first:** funziona offline; la rete serve solo per la marcatura temporale.
- **Durabilità:** formati aperti (JSON, PDF/A-3), algoritmi standard, prove incorporate nel certificato. Verificabile tra decenni senza i nostri server.
- **Agilità crittografica:** doppio hash (SHA-256 e SHA3-256) e firme ibride con una componente post-quantistica.
- **Nessun lock-in:** marcatura temporale doppia, con OpenTimestamps (Bitcoin) e una marca temporale qualificata eIDAS.
- **Open source:** il protocollo appartiene a tutti.

## Struttura del repository

| Percorso | Contenuto |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | Visione completa, architettura e strategia: la guida dello sviluppo |
| [`docs/analisi-critica.md`](docs/analisi-critica.md) | Revisione critica del progetto: attacchi, alternative, longevità, aspetti legali |
| [`docs/threat-model.md`](docs/threat-model.md) | Modello delle minacce: chi può attaccare il sistema, come, e con quali difese |
| [`spec/human-origin-spec.md`](spec/human-origin-spec.md) | Bozza della specifica del protocollo (versione 0.1) |
| [`spec/test-vectors/`](spec/test-vectors/) | Vettori di test per verificare qualsiasi implementazione |
| [`packages/core/`](packages/core/) | Libreria di riferimento in TypeScript |
| [`packages/cli/`](packages/cli/) | Strumento a riga di comando `codex-humanus` |
| [`examples/`](examples/) | Esempi reali |

## Provarlo

Serve Node.js 22 o successivo. Dalla cartella del repository:

```bash
npm install
```

```bash
npm run build
```

Poi, su un tuo file di testo:

```bash
node packages/cli/dist/src/main.js watch saggio.md
```

Le istruzioni complete sono nel [README dello strumento](packages/cli/README.md). È una bozza: non usarla ancora per opere che vuoi certificare davvero.

## Tabella di marcia

1. **Fase 1 — Fondamenta aperte** *(in corso)*: specifica e threat model (bozze pronte), libreria di riferimento in TypeScript (iniziata), poi riga di comando, editor web dimostrativo e verificatore minimale.
2. **Fase 2 — Caso Zero:** piattaforma online semplice e certificazione della prima opera reale, il "Libro #001".
3. **Fase 3 — Istituzioni:** validazione con i dipartimenti di Digital Humanities, editori e traduttori, biblioteche nazionali e progetti europei.

## Licenze

- **Codice:** [Apache License 2.0](LICENSE).
- **Specifica e documentazione** (cartelle `spec/` e `docs/`): [Creative Commons Attribuzione 4.0 Internazionale (CC BY 4.0)](spec/LICENSE).

## Contribuire

Il progetto è all'inizio e i commenti sulla specifica e sul threat model sono il contributo più prezioso in questo momento. Sono particolarmente benvenute persone con esperienza in crittografia applicata, Digital Humanities, archivistica e conservazione digitale, diritto (GDPR e diritto d'autore), editoria e traduzione. Per ora il modo più semplice è aprire una issue.

---

## In English

**Codex Humanus** is an open, local-first protocol for documenting the human genesis of written works and keeping that record verifiable for decades. It does not claim to "prove humanity"; it produces **verifiable process evidence**: a time-anchored history of the writing process, signed by an author who takes responsibility for it, that makes forgery costly, slow and risky. The text and raw keystroke data never leave the author's device. The project is at an early stage: vision, critical review, threat model and a draft specification exist (in Italian), plus the first parts of the TypeScript reference library. Nothing is ready for real-world use yet. Code is licensed under Apache 2.0; the specification and documentation under CC BY 4.0.
