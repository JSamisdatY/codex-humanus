# CLAUDE.md — Protocollo "Human-Origin" (Codex Humanus)

> Questo file è la guida di riferimento per tutto lo sviluppo del progetto.
> Ogni decisione tecnica deve essere coerente con la visione qui descritta.
> L'analisi critica completa (attacchi, alternative, longevità, aspetti legali) è in `docs/analisi-critica.md`.

**Struttura del repository:**
- `README.md` — presentazione pubblica del progetto;
- `docs/analisi-critica.md` — revisione critica da cui derivano le decisioni;
- `docs/threat-model.md` — minacce (T1–T22), difese e rischi accettati;
- `spec/human-origin-spec.md` — specifica del protocollo (bozza 0.1): **fa fede su formati e algoritmi**; il codice deve seguirla, e ogni modifica di formato si fa prima nella specifica;
- `spec/test-vectors/` — vettori di test generati dalla libreria di riferimento;
- `packages/core/` — libreria di riferimento in TypeScript (normalizzazione, hash, impegni, JCS, catena di processo, chiavi, firme ibride, certificato, ancoraggi OpenTimestamps, registro degli eventi, Profilo di Processo e verifica; mancano RFC 3161 e testimoni);
- `packages/cli/` — strumento a riga di comando `codex-humanus` (snapshot, watch, stamp, upgrade, status, certify, verify);
- `examples/` — esempi reali; le cartelle `.humanus` (bozze e segreti) non si pubblicano mai;
- `LICENSE` (Apache 2.0, codice) e `spec/LICENSE` (CC BY 4.0, specifica e documentazione).

**Comandi di sviluppo** (dalla radice del repository): `npm install`, `npm test`; in `packages/core`, `npm run vectors` rigenera i vettori di test. I test non usano la rete; per gli script che contattano i calendari OpenTimestamps o le API dei blocchi Bitcoin, in Node serve `NODE_USE_ENV_PROXY=1`.

**Convenzioni:** identificatori del codice in inglese, commenti, messaggi e documentazione in italiano. Ogni funzione del protocollo indica la sezione della specifica che implementa. Se un test sui vettori fallisce, non si rigenerano i vettori finché la modifica non è stata motivata nella specifica.

## Obiettivo

Certificare la genesi umana delle opere intellettuali e creative nel presente (post-2022) per preservare un archivio storico verificabile per le generazioni future.

**Ambito iniziale:** opere testuali (saggi, articoli, narrativa, traduzioni). Altri media in futuro.

### Cosa promettiamo (e cosa no)

Nessun software può dimostrare che un essere umano ha *pensato* un testo. Human-Origin **non fornisce una "prova di umanità"**: fornisce un'**evidenza di processo verificabile**, cioè una storia di elaborazione ancorata nel tempo, firmata da una persona che se ne assume la responsabilità, che rende la falsificazione **costosa, lenta e rischiosa**. Ogni testo, interfaccia e comunicazione del progetto deve rispettare questa formulazione.

---

## 1. Il Problema Filosofico e Storico: la "Nebbia Retroattiva"

Stiamo entrando in una fase storica in cui la capacità generativa delle IA raggiungerà — e forse supererà — la qualità formale e stilistica dell'espressione umana.

Il problema non è solo commerciale (proteggere il lavoro degli artisti oggi), ma **filologico e antropologico**:

- **Perdita della provenienza:** senza una certificazione attiva adesso, l'epoca attuale diventerà un "buco nero" storico. Nel 2050, storici e lettori non avranno strumenti affidabili per distinguere un saggio scritto da un filosofo del 2026 da una simulazione generata da un modello futuro.
- **L'illusione dei detector:** i software che analizzano il testo a posteriori per capire se è stato scritto da un'IA sono destinati a fallire, man mano che i modelli imitano alla perfezione lo stile umano.
- **La finestra temporale:** oggi siamo ancora in grado di osservare e certificare il processo creativo umano *mentre avviene*. È l'ultimo momento utile per sigillare in una "capsula del tempo" le opere contemporanee.

---

## 2. L'Ipotesi Centrale: Certificare il Processo, non il Risultato

È inutile (e sbagliato) vietare all'autore di usare strumenti digitali come correttori ortografici, motori di ricerca o IA usate come enciclopedie per verificare una data o tradurre una citazione.

- **Il principio guida:** la paternità umana risiede nello sforzo cognitivo di costruzione, revisione, dubbio e riscrittura. Un testo generato dall'IA nasce "già finito" (un blocco unico o pochi prompt); un testo umano nasce **per stratificazione nel tempo**.
- **La soluzione:** creare uno standard crittografico aperto che registri la **telemetria del processo creativo** (senza violare la privacy del contenuto) e la ancori nel tempo in modo immutabile e verificabile.
- **Uso dell'IA come spettro, non come sì/no:** il certificato contiene una sezione in cui l'autore **dichiara gli strumenti di supporto usati** (correttori, traduttori, IA consultata e per cosa).

### Livelli di garanzia

Invece di un punteggio unico, ogni certificato dichiara un livello:

| Livello | Nome | Cosa garantisce |
|---|---|---|
| **L0** | Autodichiarazione | Dichiarazione firmata dall'autore, con marca temporale |
| **L1** | Processo registrato | Log locale del processo legato agli stati del documento |
| **L2** | Processo ancorato | Catena di hash ancorata nel tempo in modo continuo durante la scrittura (prova di durata) |
| **L3** | Processo testimoniato | L2 + controfirma di terzi (editor, editore, istituzione, tutor) |

---

## 3. Architettura Tecnica

Il sistema si divide in tre livelli modulari, pensati per essere **leggeri, privati e duraturi nel tempo**. **Il prodotto principale è il protocollo (la specifica), non l'editor.**

### Livello A — Client di Tracciamento (Local-First & Privacy-First)

- **Prototipo:** libreria *core* in **TypeScript** + CLI + editor web minimale offline-first basato su **CodeMirror 6**.
- **Secondo passo:** plugin **Obsidian** (stesso motore di editing, riuso quasi totale del codice).
- **Lungo periodo:** SDK e integrazioni con Word (Office.js), Google Docs (estensione Chrome), LibreOffice, Git/Markdown.

**Cosa registra** (solo in locale, mai su server esterni):
- intervalli di battitura e ritmo delle pause;
- cancellazioni e ristrutturazioni dei paragrafi;
- versioni intermedie (snapshot);
- tempo complessivo di elaborazione;
- incollaggi (con dimensione e, se l'autore lo dichiara, la fonte).

**Regole di design del log:**
- ogni evento è legato all'**hash dello stato del documento** in quel momento (catena di hash), così che un log non possa essere staccato da un testo e attaccato a un altro;
- la catena viene **ancorata nel tempo periodicamente durante la scrittura** (ogni ora o ogni giorno), non solo alla fine: per falsificare sei mesi di lavoro bisogna cominciare a falsificarli sei mesi prima.

**Profilo di Processo** (non "Indice di Umanità"): un'analisi locale del log che descrive la **stratificazione** del lavoro più che il ritmo dei tasti: ritorni a paragrafi lontani, spostamenti di blocchi, pause ai confini di senso, riformulazioni contro semplici refusi, distanza tra versioni intermedie e testo finale. **Non produce mai un verdetto "non umano"**: mostra la radiografia e lascia il giudizio alle persone.

**Modalità previste esplicitamente:** trascrizione da manoscritto (con scansioni delle pagine ancorate nel tempo), dettatura, tecnologie assistive. Non devono essere penalizzate.

### Livello B — Certificato di Genesi e Notarizzazione

**Formato del certificato:**
- involucro **W3C Verifiable Credentials 2.0**, serializzato in **JSON** (RFC 8259);
- firma calcolata sulla forma canonica **JCS (RFC 8785)**;
- il `@context` JSON-LD è **incluso nel file o fissato tramite hash**: il certificato deve restare leggibile e verificabile come JSON semplice, senza dipendere da URL remoti;
- copia leggibile da umani in **PDF/A-3** (ISO 19005) con il JSON incorporato;
- esportazione opzionale come **asserzione C2PA** (vocabolario IPTC dei tipi di origine digitale) per EPUB e PDF: compatibili con C2PA, non dipendenti da esso.

**Contenuto:**
- hash del testo finale **normalizzato** (UTF-8, NFC, a capo LF);
- radice della catena di hash della storia delle revisioni;
- profilo di processo aggregato (mai i tempi di battitura grezzi);
- dichiarazione degli strumenti usati;
- livello di garanzia (L0–L3);
- prove di marcatura temporale **complete e incorporate**.

**Crittografia:**
- hash: **SHA-256 + SHA3-256**, con identificatori che dichiarano l'algoritmo;
- firme ibride: **Ed25519 + firma post-quantistica** (preferenza per **SLH-DSA**, FIPS 205; in alternativa ML-DSA, FIPS 204);
- impegni sulle bozze con valori casuali (*salt*), per impedire di confermare un testo indovinandolo.

**Marcatura temporale (doppia):**
- **OpenTimestamps** (ancoraggio su Bitcoin): costo per opera praticamente nullo, la rete con le maggiori probabilità di esistere nel 2050. Il certificato contiene il percorso Merkle e il riferimento al blocco, così la verifica richiede solo l'intestazione del blocco;
- **marca temporale qualificata eIDAS** (RFC 3161): la gamba con valore legale nell'UE (art. 41 eIDAS);
- rinnovo delle prove nel tempo secondo **RFC 4998 (Evidence Record Syntax)**.

*Polygon, Algorand ed EBSI non sono più la scelta principale:* troppo rischiose su un orizzonte di 25 anni. EBSI resta un interlocutore per la Fase 3.

**Rivelazione differita:** oggi si pubblicano solo gli impegni crittografici; le bozze possono essere mostrate in seguito a un perito, a uno storico o in tribunale, che ne verifica la corrispondenza con gli hash registrati. Opzione di **deposito sigillato** delle bozze cifrate presso una biblioteca, da aprire dopo un periodo stabilito.

### Livello C — Verificatore Pubblico e "Bollino"

- **Web App di Verifica:** un portale minimalista dove un lettore, un editore o uno storico del 2050 carica il file del testo o il certificato e visualizza la "radiografia": data di inizio scrittura, ore totali di lavorazione, numero di revisioni, livello di garanzia, strumenti dichiarati, prove di marcatura temporale.
- **La verifica passa sempre dal testo:** un codice stampato in copertina da solo non basta (chiunque può stamparlo su un altro libro). Il codice serve a trovare il certificato; la verifica confronta il testo.
- **Catena di custodia editoriale:** il certificato dell'autore può essere seguito da certificati di revisione (editor, traduttore) fino all'edizione finale, con confronto tollerante tra versioni e collegamento all'ISBN.
- **Verificatore di riferimento minimale:** circa 200 righe, senza dipendenze oltre a una libreria crittografica standard.
- Il verificatore **non mostra mai** formule come "non umano" o "punteggio basso".

---

## 4. Strategia di Lancio

### Fase 1 — Open Source immediato (costruzione della fiducia)

- Codice con licenza **Apache 2.0** (include la concessione sui brevetti); specifica con licenza **CC BY 4.0**.
- Prima del codice: **specifica in stile RFC** con vettori di test, e un documento di **threat model**.
- Costruire il core engine (libreria + CLI + editor demo) e pubblicarlo su GitHub con un `README.md` che spieghi la visione filosofica e cosa il sistema promette e non promette.
- Archiviare specifica e codice su **Software Heritage**, **Zenodo** (con DOI) e **Internet Archive**.

### Fase 2 — Piattaforma online consultabile + "Caso Zero" (la prova concreta)

- Una versione semplice della piattaforma per scrivere un breve testo, generare il certificato e condividerlo.
- Primo pubblico con un interesse concreto *oggi*: **premi letterari e concorsi, editori (tutela d'autore), giornalisti, traduttori**.
- Certificare la prima opera reale (**"Libro #001"**), possibilmente a livello L3.

### Fase 3 — Contatto con le Istituzioni (scalabilità e legittimazione)

In ordine di accessibilità:
1. Dipartimenti universitari di **Digital Humanities** (es. Bologna, Venezia, Pisa) per validare scientificamente il Profilo di Processo.
2. **Associazioni di editori indipendenti e traduttori**.
3. **Biblioteche Nazionali / ICCU / Progetti Europei (EBSI, wallet EUDI)** per l'integrazione nel deposito legale digitale e il deposito sigillato delle bozze.

**Governance e sostenibilità:**
- nel medio periodo, affidare lo standard a un'**associazione o fondazione**, con regole chiare su come la specifica evolve;
- finanziamenti possibili: **NGI / NLnet** (open source europeo), Creative Europe, bandi per le Digital Humanities.

---

## 5. Contesto Competitivo

Esistono già: **Grammarly Authorship**, **Turnitin Clarity**, **GPTZero** (ricostruzione del processo di scrittura), **Authors Guild "Human Authored"** (autodichiarazione), **C2PA / Content Authenticity Initiative** (provenienza dei media).

**Il nostro elemento distintivo:** aperto, local-first, archivistico, europeo, verificabile anche senza di noi. *(Stato dei concorrenti da verificare prima del lancio.)*

---

## 6. Aspetti Legali

- **GDPR:**
  - i tempi di battitura sono dati biometrici comportamentali: **i dati grezzi non escono mai dal dispositivo**;
  - **nessun dato personale sulla catena**, nemmeno hash di dati personali: sulla catena vanno solo radici Merkle di lotti, con salt;
  - nome dell'autore e certificato restano fuori dalla catena e cancellabili (art. 17);
  - DPIA prevista per la piattaforma della Fase 2.
- **Contro la sorveglianza:** lo strumento è dell'autore, si usa solo su base volontaria, i dati appartengono a chi scrive. Attenzione all'art. 4 dello Statuto dei Lavoratori se usato in contesti lavorativi.
- **Diritto d'autore:** la L. 132/2025 protegge solo le opere frutto del lavoro intellettuale umano (anche con l'ausilio dell'IA); posizione analoga dello US Copyright Office. Il certificato è una **prova a sostegno della tutela d'autore**.
- **AI Act, art. 50:** obbligo di marcare i contenuti sintetici. Human-Origin ne è il complemento: marcare l'umano.
- **Valore legale della blockchain in Italia:** art. 8-ter L. 12/2019; le linee guida AgID attuative risultano non completate (da verificare). Per questo serve la marca temporale qualificata eIDAS.
- **Responsabilità:** formula "evidenza, non garanzia" e condizioni d'uso chiare, anche per evitare danni reputazionali agli autori.
- **Da verificare:** libertà di operare rispetto a brevetti esistenti sul tracciamento della paternità; marchio "Human-Origin" e dominio.

---

## Principi guida per lo sviluppo

- **Evidenza, non prova:** non promettere mai più di quello che la crittografia può dimostrare.
- **Privacy prima di tutto:** il contenuto dell'opera e i dati grezzi di battitura non lasciano mai il dispositivo dell'autore; all'esterno escono solo hash, impegni e metadati aggregati.
- **Local-first:** il client deve funzionare offline; la rete serve solo per la marcatura temporale.
- **Durabilità:** formati aperti e documentati, verificabili anche tra decenni senza dipendere dal nostro software, dai nostri server o da URL remoti. La specifica è il prodotto principale.
- **Agilità crittografica:** ogni hash e firma dichiara il proprio algoritmo; firme ibride con componente post-quantistica.
- **Leggerezza:** dipendenze minime, nessun lock-in su una singola blockchain.
- **Open Source:** codice Apache 2.0, specifica CC BY 4.0.
- **Certificare il processo, non giudicare il risultato:** l'uso legittimo di strumenti di supporto non invalida la certificazione; nessun verdetto "non umano".
- **Inclusività:** manoscritto, dettatura e tecnologie assistive sono modalità di scrittura legittime e supportate.
