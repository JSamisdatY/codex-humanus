# Analisi critica del blueprint Human-Origin

*Revisione da CTO del `CLAUDE.md` iniziale — novembre 2026.*
*Le decisioni che ne derivano sono state integrate nel `CLAUDE.md`.*

**Sintesi:** nessun software può dimostrare che un essere umano ha *pensato* un testo. Può solo rendere la falsificazione costosa, lenta e rischiosa per chi la tenta. Se il progetto dice esattamente questo (fornisce un'evidenza, non una prova), è credibile e utile. Se invece promette una "prova di umanità", il primo ricercatore serio lo smonterà, e con lui la fiducia delle istituzioni di cui il progetto ha bisogno.

---

## 1. Punti deboli e attacchi possibili

### Gli attacchi, dal più semplice al più grave

| Attacco | Come funziona | Gravità |
|---|---|---|
| **Log falso** | Il client è open source e gira sul computer dell'autore. Chiunque può modificarlo, o scrivere a mano un log inventato e calcolarne l'hash. | Critica |
| **Battitura simulata** | Script (AutoHotkey, xdotool) o chiavette USB che si fingono tastiere riproducono ritmi umani. Esistono già modelli che generano tempi di battitura realistici. | Alta |
| **Trascrizione** | L'IA genera il testo e l'umano lo ribatte a mano. È l'attacco che **non si può battere**, perché la battitura è davvero umana. | Alta, e senza soluzione completa |
| **Bozze finte** | Una variante più furba: si chiedono all'IA anche le bozze intermedie "imperfette", poi si ribattono una dopo l'altra simulando le revisioni. | Alta |
| **Incolla e ritocca** | Si incolla testo dell'IA e lo si modifica leggermente. | Media, ed è facile da rilevare |
| **Riuso di un log** | Si prende un log umano autentico e lo si associa a un altro testo. | Media, ed è evitabile con il design giusto |
| **Ottimizzare il punteggio** | Se l'algoritmo dell'Indice è pubblico (e lo sarà), diventa un bersaglio da ottimizzare: una misura che diventa un obiettivo smette di essere una buona misura. | Strutturale |

### Le difese realistiche

**1. Ancorare il lavoro mentre avviene, non solo alla fine. È la difesa più importante.**
Il blueprint iniziale notarizzava "quando l'opera è conclusa". È un errore. Il client deve costruire una catena di hash dello stato del documento e ancorarla periodicamente (ogni ora o ogni giorno) a un servizio di marcatura temporale. Così nessuno può fabbricare in un pomeriggio una storia di sei mesi: per mentire su sei mesi di lavoro, bisogna cominciare a mentire sei mesi prima. La "prova di umanità", impossibile, diventa una **prova di durata**, che invece è verificabile.

**2. Legare il log al contenuto.**
Ogni evento del log deve fare riferimento all'hash dello stato del documento in quel momento. Così un log non si può staccare da un testo e attaccare a un altro.

**3. Misurare la stratificazione, non il ritmo dei tasti.**
Il ritmo di battitura è facile da simulare, la struttura cognitiva della revisione molto meno. Alcuni segnali di una trascrizione:
- il testo cresce in modo lineare, senza ritorni a paragrafi lontani né spostamenti di blocchi;
- le pause cadono tra le parole invece che ai confini di senso, cioè prima delle frasi e dei paragrafi;
- gli errori sono refusi e non riformulazioni;
- le versioni intermedie sono molto vicine al testo finale.

Questo non ferma chi ribatte bozze finte, ma alza molto il costo dell'inganno.

**4. Livelli di garanzia invece di un punteggio unico.**
- **L0:** autodichiarazione firmata.
- **L1:** processo registrato localmente.
- **L2:** processo ancorato nel tempo in modo continuo.
- **L3:** controfirma di terzi (un editor, l'editore, un'istituzione, un tutor di scrittura).

L3 è l'unico livello davvero robusto, perché sposta la fiducia su persone e istituzioni, come accade già per l'autenticità di manoscritti e firme.

**5. La deterrenza vera è legale e reputazionale, non tecnica.**
Il certificato dovrebbe essere una dichiarazione firmata dall'autore, idealmente con un'identità forte (SPID, CIE o il wallet europeo EUDI, che gli Stati membri devono rendere disponibile entro la fine del 2026). Mentire diventerebbe una falsa dichiarazione, con costi reali. È lo stesso meccanismo che regge l'integrità scientifica.

**6. Rivelare in seguito, a richiesta.**
L'autore pubblica oggi solo gli impegni crittografici (gli hash). Le bozze vere possono essere mostrate più avanti a un perito, a uno storico o in tribunale, e chi le esamina verifica che corrispondano agli hash registrati anni prima.

### Correzione al blueprint

La frase *"chiunque può verificare che quel file corrisponde a quella storia creativa"* è corretta. Ma non dimostra che quella storia sia stata *umana*. Va formulata in termini di evidenza.

### Rischio etico grave: i falsi positivi

Un indice di umanità penalizzerebbe persone che scrivono in modo legittimo:
- chi scrive a mano su carta e poi ricopia (molti scrittori lo fanno);
- chi detta a voce;
- chi usa tecnologie assistive per disabilità;
- chi compone a mente.

Per un sistema che certifica "l'umano", sarebbe una contraddizione grave. Per questo:
- non mostrare **mai** un giudizio del tipo "non umano";
- mostrare la radiografia del processo e lasciare il giudizio alle persone;
- prevedere esplicitamente modalità "trascrizione da manoscritto" e "dettatura", magari con la scansione delle pagine manoscritte ancorata nel tempo.

Anche il nome "Indice di Umanità" è rischioso: suona come un giudizio sulla persona. Sostituito con "Profilo di Processo".

---

## 2. Alternative architetturali

| Opzione | Pro | Contro |
|---|---|---|
| **Editor web proprio** | Controllo totale sugli eventi; il più veloce da costruire | Gli scrittori non cambiano strumento volentieri |
| **Git/Markdown** | Git è già una catena di hash; ogni commit è uno snapshot | I tempi dei commit sono falsificabili; adatto solo a un pubblico tecnico |
| **Plugin Obsidian** | Comunità affine (file locali, open source); editor CodeMirror 6 con accesso fine alle modifiche | Nicchia, anche se di qualità |
| **Word (Office.js)** | Il mercato reale | Le API non danno accesso ai singoli tasti: bisogna leggere il documento a intervalli |
| **Google Docs** | Ha già una cronologia delle revisioni ricchissima | Piattaforma chiusa; possibile solo tramite estensione per Chrome |
| **C2PA** | Standard industriale per la provenienza dei contenuti (Adobe, Microsoft, BBC…) | Pensato soprattutto per immagini, video e audio; si basa su certificati X.509 che scadono; non è nato per descrivere un processo |

### Raccomandazione

- **Prototipo, in poche settimane:** una libreria *core* in TypeScript, una CLI e un editor web minimale offline-first basato su **CodeMirror 6**. È lo stesso motore di editing di Obsidian, quindi il plugin per Obsidian diventa quasi gratis come secondo passo. Una sola base di codice gira nel browser, in Obsidian, in Node e in Office.js.
- **Lungo periodo:** il prodotto vero è il **protocollo**, non l'editor. Quindi una specifica pubblica, più SDK e integrazioni (Obsidian, Word, Google Docs, LibreOffice).
- **C2PA:** essere **compatibili**, non dipendenti. Il certificato si può esportare come asserzione C2PA personalizzata da inserire in EPUB e PDF, usando il vocabolario IPTC dei tipi di origine digitale (per esempio "humanEdits"). Il formato centrale resta nostro e più semplice.
- **Altri standard:** **W3C Verifiable Credentials 2.0** (Recommendation dal 2025) come involucro del certificato. È lo stesso standard usato da EBSI e dal wallet europeo, quindi apre direttamente la porta della Fase 3.

### La concorrenza esiste già

- **Grammarly Authorship** traccia cosa è battuto a mano, cosa è incollato e cosa viene dall'IA, in Google Docs e Word.
- **Turnitin Clarity** e **GPTZero** offrono la ricostruzione del processo di scrittura, rivolta alle scuole.
- **Authors Guild "Human Authored"** è una certificazione per i libri, basata su autodichiarazione.

Sono tutti sistemi chiusi, centralizzati e pensati per il controllo o per il mercato. L'elemento distintivo deve essere esplicito: **aperto, local-first, archivistico, europeo, verificabile anche senza di noi.** Prima di scrivere codice va verificato a fondo lo stato attuale di questi prodotti.

---

## 3. Longevità al 2050

Il principio generale: **un verificatore del 2050 deve poter controllare il certificato con il solo file in mano, la specifica scritta e una libreria crittografica standard. Nessun server nostro, nessun nodo blockchain attivo, nessun URL che debba ancora funzionare.**

| Aspetto | Scelta consigliata | Perché |
|---|---|---|
| **Testo** | UTF-8 normalizzato (NFC, a capo LF) | Senza normalizzazione lo stesso testo produce hash diversi |
| **Certificato** | JSON (RFC 8259), con canonicalizzazione **JCS (RFC 8785)** per la firma | Il JSON-LD ha una trappola: il `@context` punta a un URL remoto, e se il dominio scompare l'elaborazione si rompe. Va incluso nel file o fissato tramite hash, e il certificato deve restare leggibile anche come JSON semplice |
| **Copia leggibile da umani** | **PDF/A-3** (ISO 19005) con il JSON incorporato | È il formato che biblioteche e archivi usano già per la conservazione |
| **Hash** | SHA-256 **più** SHA3-256, con identificatori che dichiarano l'algoritmo usato | Due famiglie di algoritmi indipendenti: se una si indebolisce, l'altra regge |
| **Firme** | Ed25519 oggi, **in coppia con** una firma post-quantistica (ML-DSA, FIPS 204, oppure meglio **SLH-DSA**, FIPS 205) | Nel 2050 un computer quantistico potrebbe falsificare le firme Ed25519. SLH-DSA si basa solo su funzioni di hash: è la scelta più prudente per un archivio |
| **Marcatura temporale** | **OpenTimestamps** (ancoraggio su Bitcoin) **più** una marca temporale **qualificata eIDAS** (RFC 3161) | Vedi sotto |
| **Rinnovo delle prove** | **RFC 4998 (Evidence Record Syntax)** | È lo standard nato apposta per la conservazione a lungo termine: le marche temporali vengono rinnovate prima che gli algoritmi si indeboliscano |
| **Specifica** | Documento in testo semplice stile RFC, con vettori di test e un verificatore di riferimento di circa 200 righe senza dipendenze | Nel 2050 qualcuno deve poter riscrivere il verificatore in un pomeriggio |
| **Archiviazione del protocollo** | Software Heritage, Zenodo (con DOI), Internet Archive e deposito legale | Il codice e la specifica sopravvivono anche se il progetto si ferma |

### Critica alla scelta della blockchain

Polygon, Algorand ed EBSI sono scommesse rischiose su un orizzonte di 25 anni:
- Polygon ha già cambiato architettura e token (da MATIC a POL);
- le reti piccole possono semplicemente sparire;
- EBSI è una rete riservata alle istituzioni pubbliche.

Bitcoin ha le maggiori probabilità di esistere ancora nel 2050. Con OpenTimestamps un'unica transazione aggrega milioni di hash, quindi il costo per opera è praticamente zero e anche l'impatto ambientale per opera è trascurabile.

Ancora più importante: il certificato deve **contenere l'intera prova** (il percorso Merkle e l'intestazione del blocco). Per verificarla basta l'intestazione del blocco, un dato di 80 byte replicato ovunque.

La marca temporale **qualificata eIDAS** è invece la gamba legale: nell'Unione Europea gode per legge di una presunzione di accuratezza (art. 41 del regolamento eIDAS).

### Un rischio nascosto: gli snapshot cifrati

Se le bozze sono cifrate e l'autore muore o perde la chiave, nel 2050 non servono a nulla. Si può trasformare il problema in un'opportunità per la Fase 3: un **deposito sigillato** delle bozze cifrate presso una biblioteca nazionale, da aprire dopo un certo numero di anni. È la "capsula del tempo" in senso letterale.

---

## 4. Cosa mancava nel blueprint

### Aspetti legali

- **GDPR: è il problema più serio.**
  - I tempi di battitura sono un dato biometrico comportamentale: identificano la persona e in alcuni casi permettono persino di ricostruire cosa è stato scritto. Per questo i dati grezzi non devono mai uscire dal dispositivo; si pubblicano solo statistiche aggregate.
  - La blockchain è immutabile, quindi entra in conflitto con il diritto alla cancellazione (art. 17). Anche l'hash di un dato personale può essere considerato un dato personale. Sulla catena vanno solo radici Merkle di lotti di hash, con valori casuali aggiunti (*salt*) così da non poterli ricondurre a una persona. Nome dell'autore e certificato restano fuori dalla catena e devono poter essere cancellati.
  - Per la piattaforma online della Fase 2 servirà quasi certamente una valutazione d'impatto (DPIA).
- **Rischio di sorveglianza.** Lo stesso strumento potrebbe essere imposto a studenti o dipendenti. In Italia il controllo a distanza dei lavoratori è regolato dall'art. 4 dello Statuto dei Lavoratori. Serve una scelta di principio esplicita: lo strumento è dell'autore, si usa solo su base volontaria, e i dati appartengono a chi scrive.
- **Diritto d'autore: è un'opportunità enorme.**
  - La legge italiana sull'IA (L. 132/2025) ha precisato che sono protette solo le opere frutto del lavoro intellettuale umano, anche se realizzate con l'aiuto dell'IA.
  - Lo US Copyright Office ha preso una posizione analoga nel 2025.
  - Il certificato diventa quindi una **prova a sostegno della tutela d'autore**, ed è un argomento molto forte per gli editori.
- **AI Act, art. 50:** impone di marcare i contenuti sintetici e si applica dal 2026. Il progetto è il suo complemento naturale: marcare l'umano. È un ottimo argomento per i bandi europei.
- **Valore legale della blockchain in Italia.** L'art. 8-ter della L. 12/2019 riconosce valore alle marcature temporali su registri distribuiti. Le linee guida tecniche dell'AgID che dovevano attuarlo risultano non completate: va verificato. Anche per questo serve la gamba eIDAS.
- **Responsabilità e diffamazione.** Un verificatore che mostra un "punteggio basso" accanto al nome di un autore può danneggiarne la reputazione. Servono una formula chiara del tipo "evidenza, non garanzia" e condizioni d'uso scritte bene.
- **Licenze e brevetti.**
  - **Apache 2.0** per il codice (include una concessione esplicita sui brevetti) e **CC BY 4.0** per la specifica.
  - Grammarly e Turnitin potrebbero avere brevetti sul tracciamento della paternità: serve un controllo, almeno rapido, sulla libertà di operare.
  - Va verificato anche il marchio "Human-Origin", insieme al dominio.

### Aspetti tecnici

- **Il percorso di pubblicazione.** Editing, correzione di bozze e impaginazione cambiano il testo, quindi l'hash del file EPUB finale non corrisponderà mai a quello del manoscritto. Serve una catena di custodia (certificato dell'autore, poi revisioni dell'editor, poi edizione finale) e un confronto tollerante tra le versioni.
- **Il codice stampato in copertina non basta.** Chiunque può stamparlo su un altro libro: la verifica deve sempre passare dal testo, eventualmente collegato all'ISBN.
- **Casi non coperti:**
  - opere a più mani;
  - traduzioni, che sono un caso d'uso enorme;
  - opere non testuali (l'obiettivo dice "opere creative", ma il design copre solo il testo: l'ambito va limitato esplicitamente al testo, per ora);
  - opere già scritte, per cui serve una "certificazione retroattiva" di livello più basso, importando per esempio la cronologia Git o di Google Docs.
- **Uso dichiarato dell'IA.** Il blueprint diceva che l'uso di supporto è lecito, ma non come registrarlo. Il certificato deve contenere una sezione in cui l'autore dichiara gli strumenti usati, così che "umano" e "IA" diventino uno spettro e non un sì/no.
- **Gestione delle chiavi.** Cosa succede se l'autore perde la chiave nel corso di 25 anni? E serve scegliere tra autori con pseudonimo e autori con identità reale.

### Aspetti strategici

- **Il problema dell'uovo e della gallina.** Oggi i lettori non chiedono questa certificazione. Chi ha un interesse *adesso*:
  - premi letterari e concorsi, che hanno bisogno di regole sull'IA;
  - editori, per la tutela d'autore;
  - giornalismo;
  - traduttori.
- **Governance.** Uno standard pensato per durare fino al 2050 non può appartenere a una persona. Prima o poi serve un'associazione o una fondazione, con regole chiare su come la specifica evolve.
- **Finanziamenti.** Il programma europeo **NGI / NLnet** finanzia esattamente progetti open source di questo tipo. Possibili anche bandi Creative Europe e fondi per le Digital Humanities.

---

## Decisioni adottate

1. Da "prova di umanità" a **"evidenza di processo verificabile"**, con livelli di garanzia da L0 a L3.
2. Ancoraggio **continuo** durante la scrittura, non solo alla fine.
3. **OpenTimestamps e marca temporale qualificata eIDAS** al posto di Polygon o Algorand, con la prova completa contenuta nel certificato.
4. **Firme ibride con componente post-quantistica**, JSON canonicalizzato con JCS e copia PDF/A-3. La specifica è il prodotto principale.
5. Sezione **GDPR e accessibilità**: dati grezzi mai fuori dal dispositivo, nessun dato personale sulla catena, modalità per manoscritto e dettatura, nessun verdetto "non umano".

## Da verificare prima del lancio

- Stato attuale e funzionalità dei concorrenti (Grammarly Authorship, Turnitin Clarity, GPTZero, Authors Guild).
- Stato delle linee guida AgID sull'art. 8-ter L. 12/2019.
- Brevetti esistenti sul tracciamento della paternità.
- Disponibilità del marchio "Human-Origin" e del dominio.
- Stato del supporto al testo nelle versioni recenti di C2PA.
