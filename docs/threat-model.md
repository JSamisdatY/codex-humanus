# Threat model — Protocollo Human-Origin

*Versione 0.1 — bozza, 28 novembre 2026.*
*Deriva da `docs/analisi-critica.md` e va aggiornato a ogni modifica della specifica.*

## 1. Scopo

Questo documento descrive **chi** potrebbe voler ingannare o danneggiare il sistema, **come**, quali **difese** prevede il protocollo e quale **rischio residuo** resta. Serve a due cose: guidare le scelte della specifica e dire onestamente a utenti e istituzioni cosa il certificato garantisce e cosa no.

## 2. Cosa il sistema afferma

Un certificato Human-Origin afferma soltanto che:

1. un testo con un determinato hash esisteva in una certa data;
2. esisteva una catena di stati intermedi del documento, ciascuno impegnato crittograficamente e ancorato nel tempo, che conduce a quel testo;
3. una persona, identificata da una chiave e facoltativamente da un'identità forte, ha firmato una dichiarazione sul processo e sugli strumenti usati;
4. per il livello L3, uno o più terzi hanno controfirmato.

Il certificato **non** afferma che il testo sia stato pensato da un essere umano. Ogni minaccia va letta alla luce di questo perimetro.

## 3. Beni da proteggere

| Bene | Perché conta |
|---|---|
| **Integrità della catena di processo** | È ciò che dà valore al certificato |
| **Affidabilità delle date** | Senza date certe non c'è prova di durata |
| **Contenuto dell'opera** | Inedito e di proprietà dell'autore: non deve mai uscire dal dispositivo |
| **Dati comportamentali dell'autore** | Tempi di battitura e pause sono dati biometrici comportamentali |
| **Reputazione degli autori** | Un verificatore mal progettato può danneggiarla |
| **Verificabilità a lungo termine** | Il certificato deve restare verificabile tra 25–50 anni |
| **Fiducia nello standard** | Un solo caso clamoroso di falso certificato può comprometterla |

## 4. Attori

| Attore | Obiettivo | Capacità presunte |
|---|---|---|
| **Autore disonesto** | Ottenere un certificato per un testo generato dall'IA | Controllo totale del proprio dispositivo, accesso a IA avanzate, tempo e pazienza variabili |
| **Fabbrica di certificati** | Vendere certificati falsi in serie | Automazione, script, hardware dedicato |
| **Plagiario** | Attribuirsi l'opera di un altro | Accesso al testo pubblicato, non alle bozze |
| **Curioso o sorvegliante** | Ricavare contenuti o identità dai dati pubblici | Accesso a certificati, catene e ancoraggi pubblici |
| **Datore di lavoro o scuola** | Usare lo strumento per controllare persone | Potere di imporre lo strumento |
| **Attaccante del futuro** | Falsificare certificati retrodatati nel 2050 | Computer quantistici, algoritmi indeboliti |
| **Operatore del servizio** (noi) | Anche un operatore onesto può sbagliare, sparire o essere compromesso | Controllo della piattaforma e del verificatore online |

## 5. Ipotesi di fiducia

- Le funzioni di hash SHA-256 e SHA3-256 restano resistenti alle collisioni almeno fino al prossimo rinnovo delle prove.
- La blockchain di Bitcoin, o almeno le intestazioni dei suoi blocchi, resta consultabile.
- I prestatori qualificati eIDAS di marche temporali operano correttamente.
- **Il dispositivo dell'autore non è affidabile.** Tutto ciò che il client registra può essere falsificato da chi controlla il dispositivo. Le difese non possono basarsi sull'integrità del client.

## 6. Minacce

Legenda del rischio residuo: **Alto** = la difesa riduce il problema ma non lo elimina; **Medio** = la difesa rende l'attacco costoso; **Basso** = la difesa è crittograficamente solida.

### 6.1 Falsificazione del processo

| ID | Minaccia | Difese | Rischio residuo |
|---|---|---|---|
| **T1** | **Log inventato**: l'attaccante modifica il client open source o scrive un log a mano | Ancoraggio periodico durante la scrittura: la storia non si può fabbricare a posteriori più in fretta del tempo che dichiara | Medio |
| **T2** | **Battitura simulata** con script o finte tastiere USB | Il Profilo di Processo misura la stratificazione (ristrutturazioni, ritorni, pause ai confini di senso) più che il ritmo dei tasti; ancoraggio continuo | Medio |
| **T3** | **Trascrizione**: testo dell'IA ribattuto a mano | Segnali di linearità nel Profilo di Processo; dichiarazione firmata con responsabilità personale; livello L3 | **Alto**: non esiste una difesa tecnica completa |
| **T4** | **Bozze finte**: bozze intermedie generate dall'IA e ribattute in sequenza | Ancoraggio continuo (l'inganno deve durare quanto la storia dichiarata); L3; rivelazione delle bozze a un perito | **Alto** |
| **T5** | **Incolla e ritocca** | Gli incollaggi sono registrati con dimensione e fonte dichiarata e compaiono nel Profilo di Processo | Basso |
| **T6** | **Riuso di un log**: storia autentica attaccata a un altro testo | Ogni anello della catena impegna lo stato del documento; l'ultimo anello deve corrispondere all'hash del testo | Basso |
| **T7** | **Ottimizzare il profilo**: imparare quali metriche "sembrano umane" | Nessun punteggio unico né soglia; il profilo è una descrizione e non un esame da superare; l'autorità resta al livello di garanzia e alla responsabilità personale | Medio |
| **T8** | **Fabbrica di certificati** | Gli stessi controlli di T1–T4 su scala; identità forte facoltativa (SPID, CIE, wallet EUDI); revoca e reputazione dei testimoni L3 | Medio |

### 6.2 Falsificazione delle date

| ID | Minaccia | Difese | Rischio residuo |
|---|---|---|---|
| **T9** | **Retrodatazione** con una data dichiarata falsa | Contano solo le date provate dagli ancoraggi; le date dichiarate dal client sono indicative | Basso |
| **T10** | **Scomparsa di una catena di ancoraggio** | Doppio ancoraggio (OpenTimestamps ed eIDAS); prova completa incorporata nel certificato | Basso |
| **T11** | **Indebolimento futuro degli algoritmi**, compreso l'arrivo dei computer quantistici | Doppio hash, firme ibride con SLH-DSA, rinnovo delle prove secondo RFC 4998 prima che gli algoritmi cedano | Medio: dipende dal rinnovo effettivo |

### 6.3 Attribuzione

| ID | Minaccia | Difese | Rischio residuo |
|---|---|---|---|
| **T12** | **Plagio**: certificare a proprio nome un testo altrui già pubblicato | La catena di processo di un plagiario parte "già piena"; l'autore vero ha ancoraggi anteriori; si confrontano le date | Basso, se l'autore vero ha certificato |
| **T13** | **Codice di copertina copiato** su un altro libro | La verifica passa sempre dal testo, non dal solo codice | Basso |
| **T14** | **Perdita o furto della chiave dell'autore** | Revoca; legame facoltativo con identità forte; procedura di successione delle chiavi (da definire) | Medio |

### 6.4 Privacy e abusi

| ID | Minaccia | Difese | Rischio residuo |
|---|---|---|---|
| **T15** | **Conferma del contenuto per tentativi**: indovinare una bozza e confrontarne l'hash | Impegni con salt casuale di 32 byte; gli hash in chiaro riguardano solo il testo finale | Basso |
| **T16** | **Identificazione biometrica** dai tempi di battitura | I dati grezzi non escono mai dal dispositivo; nel certificato solo statistiche aggregate e arrotondate | Basso |
| **T17** | **Collegamento tra opere** dello stesso autore tramite la catena pubblica | Sulla catena solo radici Merkle di lotti di più autori; nessun identificativo personale sulla catena | Basso |
| **T18** | **Uso come strumento di sorveglianza** di studenti o dipendenti | Lo strumento è dell'autore; i dati restano a lui; avvertenze chiare nella documentazione | **Alto**: è un rischio sociale, non tecnico |
| **T19** | **Danno reputazionale** da verdetti o punteggi | Il verificatore non mostra mai verdetti né punteggi; formula "evidenza, non garanzia" | Basso |

### 6.5 Infrastruttura

| ID | Minaccia | Difese | Rischio residuo |
|---|---|---|---|
| **T20** | **Verificatore online compromesso** che mostra risultati falsi | Verificatore di riferimento minimale e indipendente; la verifica non richiede i nostri server | Basso |
| **T21** | **Scomparsa del progetto** | Specifica e codice archiviati su Software Heritage, Zenodo e Internet Archive; verifica autonoma | Basso |
| **T22** | **Dipendenze compromesse** nella catena di distribuzione del software | Dipendenze minime, build riproducibili, release firmate | Medio |

## 7. Rischi accettati

Il progetto accetta esplicitamente che:

- **una persona determinata e paziente possa ottenere un certificato L1 o L2 per un testo trascritto** (T3, T4). La risposta non è tecnica ma legale e sociale: dichiarazione firmata, identità forte, testimoni L3;
- il sistema possa essere **imposto da terzi** in contesti di potere (T18). Il progetto lo scoraggia ma non può impedirlo.

Questi limiti vanno comunicati apertamente a utenti, editori e istituzioni.

## 8. Fuori ambito (per ora)

- Opere non testuali (immagini, musica, video).
- Dispositivi con attestazione hardware (TPM, Secure Enclave): possibile estensione futura, con costi di privacy da valutare.
- Opere scritte prima dell'adozione dello strumento ("certificazione retroattiva"): da definire come livello separato e più basso.

## 9. Questioni aperte

- Quali metriche del Profilo di Processo sono davvero difficili da simulare? Serve una validazione sperimentale, idealmente con un dipartimento di Digital Humanities.
- Come gestire la successione delle chiavi su 25 anni, compresa la morte dell'autore?
- Che peso dare alle date dichiarate dal client tra un ancoraggio e l'altro?
- Quale procedura per revocare un certificato, e chi può avviarla?
