# Note di progetto

Questo file è la memoria del progetto. Contiene una voce per ogni decisione o lezione, sempre con il perché. Va letto all'inizio di ogni sessione di lavoro. Le voci esistenti si aggiornano: non si duplicano.

Ultimo aggiornamento: 23 dicembre 2026. La guida per il proprietario è `DEPLOY.md`; tutto il resto, sicurezza compresa, è qui.

## Comandi e struttura

Serve Node.js 22 o più recente.

| Comando | Cosa fa |
|---|---|
| `npm ci --ignore-scripts` | Installa le dipendenze bloccate |
| `npm run aggiorna` | Scarica e controlla il calendario ufficiale, aggiorna `data/`. Funziona solo dall'Italia |
| `sh scripts/installa-aggiornamento-italia.sh` | Installa sul computer in Italia l'aggiornamento automatico ogni 30 minuti |
| `npm run build` | Genera il sito in `public/` |
| `npm test` | Esegue tutte le prove |
| `npm run servi` | Serve `public/` su http://127.0.0.1:8080 con le intestazioni di `_headers` |
| `npm run screenshot` | Schermate a 360 px e desktop con Chromium, controllando console e CSP |
| `npm run verifica-online -- fermitutti.com` | Controlli dopo la pubblicazione: HTTPS, intestazioni, DNS, calendari |
| `npm run stato` | Sul computer in Italia: come sta l'aggiornamento automatico, in parole semplici e con cosa fare |
| `npm run controlla-fonti` | Link alle fonti delle fasce garantite che non funzionano più e fasce prese da avvisi vecchi |
| `PRIMA=<commit> npm run indexnow -- --prova` | Quali pagine verrebbero segnalate a Bing (IndexNow) per i cambi da quel commit, senza mandare nulla |

| Cartella o file | Contenuto |
|---|---|
| `config/sito.mjs` | Nome e dominio. Nome ed email del titolare arrivano dalle variabili `TITOLARE_NOME` e `TITOLARE_EMAIL` di Cloudflare Pages |
| `config/affiliati.mjs` | Codici di affiliazione, spenti di default |
| `data/` | Archivio degli scioperi, stato dei controlli, storico dal 2014, fasce garantite, assistente, luoghi, settori |
| `scripts/aggiorna.mjs` | Aggiornamento dei dati, senza dipendenze esterne, e sorveglianza da GitHub |
| `scripts/aggiorna-storico.mjs` | Aggiorna lo storico (`data/storico.csv`, `data/revoche.csv`), una volta al giorno |
| `scripts/aggiorna-italia.sh` | Lo script che il timer del computer in Italia avvia ogni 30 minuti |
| `scripts/build.mjs`, `scripts/lib/` | Generazione del sito: pagine, calendari, immagini, file serviti senza commenti |
| `scripts/indexnow.mjs`, `scripts/lib/indexnow.mjs` | Avviso a Bing e agli altri motori IndexNow delle pagine cambiate, avviato da GitHub a ogni invio |
| `src/` | CSS, intestazioni (`_headers`), caratteri e JavaScript del browser (`src/js/`, condiviso con la build) |
| `functions/api/stato.js` | L'unica funzione di Cloudflare: passa al browser l'ora dell'ultimo controllo, presa dall'etichetta `stato` su GitHub |
| `test/` | Prove automatiche (`node --test`) |
| `.github/workflows/` | Sorveglianza dell'aggiornamento, verifica del codice, controllo online, avviso IndexNow |

I dati degli scioperi sono del Ministero delle Infrastrutture e dei Trasporti (licenza CC BY 3.0 IT), rielaborati. Il sito non è ufficiale.

## Fonte dei dati

### La pagina nuova del Ministero come fonte principale (23 dicembre 2026)
- **Cosa è successo:** il 15 dicembre 2026 alle 10:37 il vecchio feed RSS (`/mit2/public/scioperi/rss`, un codice per ogni sciopero) ha cominciato a rispondere 404; per qualche giorno il server non ha risposto a nessuno, poi il Ministero ha messo online un sito nuovo. Dal 15 al 23 dicembre il sito è andato avanti con la riserva.
- **Decisione:** si legge la pagina `https://scioperi.mit.gov.it/scioperi` con `stato=all` (`scripts/lib/mit.mjs`). **Il feed nuovo (`/feed`) è una trappola:** contiene solo i 20 scioperi più vecchi, senza codici.
- **Struttura reale** (verificata il 23 dicembre 2026):
  - una riga `<tr>` per sciopero, con tutto negli attributi `data-*`: date, settore, rilevanza, regione, provincia, modalità, sindacati, categoria, note, data di ricezione e **stato**;
  - lo stato c'è finalmente: gli scioperi revocati sono scritti come tali (con il feed sparivano e basta);
  - senza date elenca gli scioperi non ancora finiti; con `dataInizio` e `dataFine` solo quelli **interamente compresi** tra le due date (uno sciopero a cavallo non compare: i link dalle pagine del sito usano i giorni esatti dello sciopero);
  - nessun codice: gli scioperi già noti si riconoscono dai dati (`assegnaCodici`), quelli nuovi prendono `m` e il minuto di ricezione (`m2612170435`);
  - qualche riga è sbagliata alla fonte (uno sciopero del 2017 che «finisce» nel 2107): si salta con un avviso, non ferma le altre;
  - la pagina storica funziona anche per gli anni passati (provati 2022, 2024 e 2025).
- **Valori visti:**
  - settori: Aereo, Ferroviario, Trasporto pubblico locale, Trasporto merci, Generale, Plurisettoriale, Taxi, Appalti ferroviari, Marittimo, Elicotteri, Ncc, Circolazione e sicurezza stradale;
  - rilevanze: Nazionale, Interregionale, Regionale, Territoriale, Provinciale, Locale, Aziendale, Da definire;
  - per gli scioperi nazionali, regione «Italia» e provincia «Tutte».

### Fonte di riserva: il calendario della Commissione di garanzia (18 dicembre 2026)
- **Quando serve:** se il Ministero non risponde o manda dati anomali. È successo dal 15 al 23 dicembre 2026.
- **Decisione:** in quel caso `scripts/aggiorna.mjs` legge il calendario della **Commissione di garanzia sciopero** (`scripts/lib/cgsse.mjs`). È l'autorità a cui per legge arrivano le proclamazioni; il suo calendario scrive in chiaro le revoche (`data-stato="revocato"`, anche per singolo sindacato). La specifica la nomina già tra le fonti («non affiliato al Ministero né alla Commissione di garanzia») e chiede di «trovare un'altra strada» davanti agli ostacoli.
- **Come si legge** (verificato il 18 dicembre 2026):
  - l'elenco `https://cgsse.it/calendario-scioperi` accetta `data_inizio`, `data_fine` (AAAA-MM-GG), `settore[]` (gruppo «Trasporti» della home: 108, 110, 114, 372, 118, 112, 122, 124, 126, 128), `revocato=1` (solo revocati) e `generale=1` (solo scioperi generali, che non stanno nel gruppo Trasporti); 15 righe per pagina, dalla data più lontana;
  - **le pagine successive non sono affidabili:** con molte righe della stessa data alcune si ripetono e altre spariscono. Per questo si legge settore per settore e una finestra con più di una pagina si divide a metà, fino al singolo giorno;
  - **il filtro per date restituisce solo gli scioperi interamente compresi** nella finestra: dividendo in due si perdevano quelli a cavallo del taglio (un nazionale di più giorni). Ora per ogni taglio si legge anche una finestra a cavallo (`A_CAVALLO`);
  - i settori sono codici: `SETTORI_TRASPORTI` e, per gli scioperi generali, `SETTORI_GENERALI` in `scripts/lib/cgsse.mjs`. L'elenco completo dei codici è in `/api/scioperi/settore?page=1..4`;
  - ogni riga ha il link al dettaglio, che dà rilevanza, data di proclamazione, note e stato. I dettagli si leggono solo per gli scioperi nuovi o con la riga cambiata (`cgsse_riga` nell'archivio): un giro normale fa circa 25 richieste, in circa 25 secondi;
  - si parte da 7 giorni fa (uno sciopero di più giorni già cominciato deve risultare ancora in calendario) e si arriva a 180 giorni avanti;
  - `www.cgsse.it` ha un certificato che non copre il nome con `www`: si usa sempre `cgsse.it`.
- **Luoghi:** l'«ambito geografico» è un nome di regione, provincia o comune, anche più d'uno, oppure vuoto per gli scioperi nazionali. Province e comuni vengono dall'elenco ISTAT dei comuni (`data/comuni.json`, 7.896 comuni, scaricato il 18/12/2026; i 7 nomi presenti in più province sono stati tolti). Più province della stessa regione danno la regione, più regioni danno «Italia» (come fa il Ministero con «Interregionale»). **Un nome che non si riconosce fa scartare lo sciopero** (con un avviso in `stato.json`): meglio non pubblicarlo che metterlo nel posto sbagliato o farlo diventare nazionale. Il comune va nel campo `comune` (non si inventa testo «ufficiale» nella categoria); `comuneDi` e `aziendaDi` lo usano per gli scioperi della Commissione.
- **Regole di prudenza nell'archivio** (`unisciRiserva` e `assorbiRiserva` in `scripts/lib/archivio.mjs`):
  - gli scioperi già presi dal Ministero **restano come sono**: la loro assenza dal calendario della Commissione non vuol dire niente. Diventano «revocati» solo se la Commissione scrive la revoca (`revoca_esplicita`, testo nella storia);
  - una riga della Commissione si abbina a uno sciopero del Ministero (stesso giorno di inizio, un settore in comune, almeno un nome in comune tra azienda e sindacati; le parole del luogo contano anche contro la categoria, perché il Ministero scrive «ENAV APT NAPOLI»). L'abbinamento è uno a uno, dal punteggio più alto. Prova del 18/12/2026 sui dati veri: 28 coppie giuste su 28; restano fuori solo GSA (autostrade, non nel gruppo Trasporti della Commissione), un doppione ANM e un secondo FSE Bari del Ministero;
  - gli scioperi non abbinati diventano nuovi, con codice `c<numero>` e `fonte: 'cgsse'`. Il primo giro vero ne ha trovati 6: CFT Firenze 28/12, vigilanza privata in Lombardia 31/12 (aeroporti esclusi), AMT Genova 8/1, Securpol Palermo 15/1, ARST Sardegna 16/1, Sicuritalia Venezia 1/2;
  - uno sciopero della Commissione che non compare più si considera tolto solo dopo 24 ore (`ORE_ASSENZA_RISERVA`): una lettura incompleta non cambia lo stato;
  - quando il Ministero torna, gli scioperi della Commissione che il Ministero ora pubblica prendono il suo codice e tengono la pagina (stesso slug) e l'UID dei calendari (`ics_uid`); gli altri restano finché non sono conclusi.
- **Protezioni:** come per il Ministero, un errore qualsiasi (pagina senza la tabella attesa, testo con markup o link, campi troppo lunghi, più di 150 richieste, meno della metà degli scioperi della Commissione già noti) blocca tutto e non si tocca niente. Gli indirizzi dei link alle schede sono costruiti solo dal numero. Con il Ministero già noto come guasto si fa un solo tentativo verso di lui (altrimenti 4, con 3 minuti di attese).
- **Pagine:** ogni sciopero dice da quale calendario viene («Il testo ufficiale della Commissione di garanzia», link alla scheda). Lo stato «revocato» scritto dalla Commissione ha la sua spiegazione (`spiegazioneStato` in `src/js/schede.mjs`). La pagina *Stato* dice quando si usa la riserva (`fonte_attiva: 'cgsse'`, `fonte_principale_guasta_dal`). Con la riserva che funziona `fonte_guasta_dal` resta vuoto: niente avviso di fonte guasta ai visitatori.
- **Licenza:** il sito della Commissione non indica una licenza. Per il CAD (D.Lgs. 82/2005, art. 52 comma 2, con l'art. 2 comma 2 che include le autorità amministrative indipendenti di garanzia) i dati pubblicati senza licenza espressa sono dati aperti. La pagina *Fonti* lo dice; si cita sempre la fonte.
- **La Commissione serve anche quando il Ministero funziona** (23 dicembre 2026): se uno sciopero sparisce dal Ministero, prima di dirlo revocato si chiede alla Commissione (`chiediAllaCommissione`). **Perché:** il 23 dicembre tre scioperi nazionali del 2 e 3 febbraio risultavano «revocati» sul sito ed erano confermati: erano spariti nel cambio di sistema. Se la Commissione li ha ancora, restano confermati con una nota; se non risponde, si aspetta (mai bloccante, al massimo 12 domande a giro).
- **Quando due righe sono lo stesso sciopero** (24 dicembre 2026, dopo due riletture con code-review): le due fonti scrivono la **stessa data di proclamazione** (19 scioperi su 19). `punteggio` scarta le coppie con regioni o date di proclamazione diverse; `stessoSciopero` chiede anche la stessa azienda e la stessa città, e serve per passare una revoca da una fonte all'altra. **Perché:** ENAV sciopera spesso in più aeroporti nello stesso giorno, e la revoca di uno poteva finire su un altro.
- **Le schede della Commissione** (`chiediAllaCommissione`): una che non si legge non ferma le altre. Un numero cancellato risponde 200 con una scheda vuota: conta come assenza, con le 24 ore di prudenza, ma solo se nello stesso giro le schede piene sono almeno quante quelle vuote (altrimenti è cambiata la pagina). Al primo giro del giorno si ricontrollano revoche e rinvii soltanto dedotti e gli orari di chi sta in tutti e due i calendari.
- **Troppe revoche insieme:** molte possono capitare e valgono subito; se resta in programma meno di uno sciopero su cinque non ci si crede e si passa alla Commissione (`scripts/lib/valida.mjs`).
- **Da tenere d'occhio:** l'esclusione dei trasporti negli scioperi generali della Commissione si legge dalle note (solo le esclusioni, mai le inclusioni: «per le ferrovie dalle 21 del 3/12» non vuol dire che sciopera solo il treno). Quando la Commissione scrive orari diversi dal Ministero per lo stesso sciopero, la pagina mostra tutti e due, con il nome di chi li scrive.

### Revoche e rinvii: scritti dalla fonte, dedotti solo se manca
- **Decisione** (`scripts/lib/archivio.mjs`): la pagina nuova del Ministero e la Commissione scrivono «revocato», e lo stato si prende da lì (`revoca_esplicita`: `mit` oppure `true` per la Commissione). Si deduce solo quando uno sciopero sparisce e basta:
  - sparito prima dei suoi giorni, e la Commissione non l'ha più: **revocato**;
  - sparito durante i suoi giorni: **tolto dal calendario**; sparito dopo: **concluso**;
  - data cambiata, o sparito mentre ne compare uno identico con un'altra data: **rinviato**, con il collegamento al nuovo.
- Ogni stato è spiegato all'utente, con chi lo scrive, e con l'invito a verificare con l'azienda.
- **Perché:** le revoche sono l'informazione che più spesso non arriva a chi deve partire. Una revoca falsa però è peggio di una mancata: chi si fida resta a piedi.
- **Lo stesso sciopero scritto due volte (24 dicembre 2026):** a volte il Ministero mette due righe uguali in tutto, anche nella data di proclamazione e in quella di ricezione (ANM Napoli del 15 gennaio 2027, codici 8660 e 8661). Se poi ne toglie una, o ne segna «Revocato» una sola, lo sciopero c'è ancora: il sito invece lo dava per revocato. È successo il 24 novembre con la copia dello sciopero GAM e PS del 17 dicembre (8650), mentre l'altra riga (8651) è rimasta fino all'11 dicembre. E con una riga revocata e una no, che non hanno un codice, le due pagine si sarebbero scambiate lo stato a ogni giro: una build ogni 30 minuti.
  - **Regola** (`guidaDi` in `scripts/lib/archivio.mjs`): finché una delle righe uguali è in programma, lo sciopero c'è. La copia prende i dati, lo stato e l'attesa della riga rimasta, ed è revocata solo quando non ne resta nessuna in programma. Se una delle due righe oggi non si legge, restano com'erano tutte e due.
  - **Con la Commissione:** si chiede una volta sola, e la risposta vale per tutte e due. Quando il Ministero è guasto la copia prende solo righe degli stessi sindacati: se no uno sciopero nuovo di un altro sindacato, nella stessa azienda e nello stesso giorno, sembrerebbe già noto e non comparirebbe (`punteggio` in `scripts/lib/cgsse.mjs`).
  - **Nel dubbio sono due scioperi:** le copie sono uguali in tutti i campi ufficiali e nelle due date. Dal 2014 è successo 10 volte; in 2 il Ministero ha revocato una riga sola, e lo sciopero si è fatto (AMACO Cosenza, 13/12/2023; Arriva Udine, 24/10/2025). Se cambia la data di proclamazione sono due atti: 48 volte su 63 uno è stato ritirato e l'altro no.
  - Le righe quasi uguali (cambia solo la nota o la rilevanza) tengono ognuna il suo codice, anche se nella pagina cambiano posto (`somiglianza` in `scripts/lib/mit.mjs`). Le prove sono in `test/gemelle.test.mjs`.
  - **Da fare:** circa 6 ritiri su 100 (quasi 13 nel 2025) lasciano in programma un altro sciopero dello stesso personale, nello stesso giorno e posto, con un altro atto o un altro sindacato. La pagina di quello revocato e `/novita/` dovrebbero dirlo, con il link.
  - **Da fare, per la fonte di riserva:** le righe della Commissione si abbinano per nome dell'azienda, anche con sindacati diversi. Se lei non elenca più uno sciopero già noto (o lo dà per revocato) e ne ha uno nuovo di un altro sindacato, stessa azienda e stesso giorno, quello nuovo prende il suo posto e non si vede. Prima di cambiare la regola va controllato su dati veri come le due fonti scrivono i sindacati.

### Settori coinvolti ed esclusi letti dal testo ufficiale
- **Lezione:** alcuni scioperi «Generale» compaiono nel calendario dei trasporti ma dicono «CON ESCLUSIONE SETTORE TRASPORTI». Altri escludono solo i treni («ESCLUSO TRASPORTO FERROVIARIO»). Altri ancora, per i treni, iniziano la sera prima della data ufficiale («FERROVIARIO DALLE 21.00 DEL 19/11» per uno sciopero del 20/11).
- **Lezione dell'11 novembre 2026:** il Ministero ha cambiato lo sciopero CGIL del 20/11. Ora le modalità dicono «INTERA GIORNATA DI LAVORO* - APPALTI FERROVIARI, TPL, …» e la nota dice «*ESCLUSI SETTORI TRASPORTO AEREO, FERROVIARIO, TRASPORTO MERCI SU ROTAIA, E VARIE SOCC. TPL». **L'asterisco collega la nota alle modalità**, quindi treni e aerei sono esclusi. Inoltre «appalti ferroviari» (pulizie, ristorazione) non vuol dire «treni», e «merci su rotaia» non esclude le merci su strada.
- **Decisione** (`analizzaCoinvolgimento` e `giorniToccati` in `scripts/lib/normalizza.mjs`):
  - si leggono categoria e modalità;
  - dalle note si legge **solo** l'esclusione richiamata da un asterisco presente anche nelle modalità o nella categoria; le altre note parlano delle adesioni di altri sindacati e si ignorano;
  - uno sciopero che esclude tutti i trasporti viene mostrato con l'etichetta «Non riguarda i trasporti» e non viene contato;
  - le date anticipate contano solo se distano al massimo 2 giorni da quelle ufficiali.
- **Perché:** la domanda del sito è «lo sciopero tocca me?». Contare uno sciopero che esclude i trasporti sarebbe un falso allarme; ignorare la sera prima farebbe perdere un treno.
- **Da tenere d'occhio:** il Ministero scrive questi testi a mano. Se compaiono forme nuove, va aggiunta una prova in `test/normalizza.test.mjs` con il testo reale.

### Orari: solo quando sono certi
- **Decisione:** si riconoscono solo alcuni schemi inequivocabili: «4 ORE: DALLE 09.59 ALLE 13.59», «24 ORE», «INTERA GIORNATA» e «DALLE 21.00 DEL 20/11 ALLE 20.00 DEL 21/11» con le date del testo uguali a quelle ufficiali. Per tutto il resto si mostra il testo ufficiale reso leggibile.
- **Perché:** non inventare orari.

### Testo reso leggibile
- **Decisione:** il Ministero scrive tutto in maiuscolo. `leggibile()` in `scripts/lib/presenta.mjs` mette in minuscolo le parole comuni, tiene le sigle (ATM, ENAV, CGIL…) e trasforma le vocali con apostrofo in vocali accentate («MODALITA'» diventa «modalità»). La pagina di ogni sciopero mostra anche il testo originale.
- **Perché:** il maiuscolo è difficile da leggere, soprattutto per le persone anziane.

### Licenza dei dati
- Le note legali del sito del Ministero (lette tramite Wayback Machine, perché `www.mit.gov.it` ha una catena di certificati incompleta che fa fallire curl) dicono che i contenuti sono in **CC BY 3.0 IT** «salvo ove diversamente indicato».
- **Decisione:** citare sempre la fonte con link, non usare loghi né stemmi, dichiarare che i dati sono rielaborati.
- **Niente collegamenti sottintesi (18 novembre 2026):** la licenza (art. 4.b) chiede di citare l'autore ma vieta di «affermare o fare intendere un qualsiasi collegamento» con lui, o che ci «sponsorizzi o avalli». La frase in fondo alle pagine diceva «non è collegato al Ministero» subito prima di «i dati vengono dal Ministero»: all'utente è sembrata una contraddizione. Ora dice «sito indipendente, non del Ministero» e «riprende i dati pubblici». Le note legali spiegano che usare i dati pubblicati per tutti non vuol dire essere gestiti, approvati o controllati da chi li pubblica.

### Scuola e pubblico impiego: non inclusi
- **Valutazione:** il «Cruscotto degli scioperi nel pubblico impiego» della Funzione Pubblica (`crusc-gepas.perlapa.gov.it`) è un'applicazione Angular. Le sue API (`gepas-api.perlapa.gov.it/api/Public/Scioperi/...`) non sono documentate, rispondono 400 a richieste semplici e sono limitate via CORS all'applicazione stessa. Non ci sono un feed né condizioni d'uso.
- **Decisione:** non aggiungerla. Il sito rimanda al cruscotto per scuola e sanità.
- **Perché:** la specifica chiede di aggiungere la fonte solo se è affidabile e leggibile in automatico. Un'API interna può cambiare senza preavviso.

### Commissione di garanzia
- Il calendario di `cgsse.it` sarebbe un buon controllo incrociato, ma il server non invia il certificato intermedio e il certificato non copre `www.cgsse.it`, quindi lo scaricamento automatico fallisce.
- Non usato come fonte. Usato solo per verificare a mano le regole sulle fasce.

## Fasce di garanzia

### Solo da fonti ufficiali, con citazione e data
- **Orari dello sciopero scritti dall'azienda (`sciopero_orari`, 2 dicembre 2026):** alcuni avvisi non dicono le fasce garantite ma le ore dello sciopero («le linee potrebbero non essere garantite dalle 8:45 alle 15 e dopo le 18», ATM). Si registrano così, solo per gli avvisi e con la citazione, e valgono solo nel giorno dell'avviso. Il controllo del viaggio li usa per dire quando c'è sciopero; non diventano mai fasce garantite.
- **Decisione:** `data/fasce_garanzia.json` contiene per ogni azienda la citazione testuale (`fasce_testo`) e il link alla fonte. Ha gli orari in forma strutturata **solo** se la fonte li indica esplicitamente come garantiti. `origine` vale `regola` (documento stabile) oppure `avviso` (avviso di un singolo sciopero, con la data). Dove non c'è una fonte ufficiale, nessun orario: solo il link agli avvisi.
- **Come è stato fatto:** tre sub-agenti hanno raccolto le pagine (treni e aerei; città del nord; centro-sud). Poi ho ricontrollato ogni citazione: 27 sui file da loro salvati, 13 riscaricando io le pagine. Errori trovati e corretti:
  - l'attribuzione Ravenna/Rimini di Start Romagna era giusta, ma andava verificata perché la pagina ha tre bacini;
  - per ATM e NET Monza l'avviso dice quando il servizio **non** è garantito: ho tenuto solo la citazione, senza ricavare orari «per differenza»;
  - Firenze usa l'avviso di Autolinee Toscane per Livorno, Lucca e Massa-Carrara, che dichiara «modalità di attuazione uniche su tutto il territorio regionale».
- **Senza fasce verificabili:** Bologna (TPER: pagine 403 o 404), Brescia (403 anche con curl), Parma (TEP: avvisi rimossi), Novara (SUN), Napoli ANM (sito tutto in JavaScript), Cagliari (CTM, avvisi caricati in JavaScript), Foggia (ATAF), Italo (pubblica solo elenchi di treni per singolo sciopero). Esclusi Reggio Calabria (ATAM: HTTPS con certificato non valido) e Cosenza (AMACO non raggiungibile, in liquidazione).
- **Da rifare una volta l'anno:** le aziende cambiano pagine; il campo `verificato_il` aiuta. Le voci con origine `avviso` sono quelle che invecchiano prima. `npm run controlla-fonti` elenca i link rotti, gli avvisi con più di 6 mesi e le voci verificate più di un anno fa.
- **Gli avvisi spariscono in pochi giorni (20 novembre 2026):** tre link alle fonti davano 404 (NET Monza, ATB Bergamo, AMTAB Bari): le aziende tolgono l'avviso di un singolo sciopero poco dopo lo sciopero, a volte entro una settimana. Nessuno dei tre era nella Wayback Machine. Inoltre l'avviso ATB di ottobre (fasce 6-8:30 e 12:30-16, linee gestite da Arriva) era superato da quello per il 20 novembre (6:15-9:15 e 12:30-15:30, rete ATB e tranvia TEB): voce aggiornata con la citazione testuale.
  - **Decisione** (`linkFonte` in `scripts/lib/fasce.mjs`): per le voci con origine `avviso` il sito nomina l'avviso nel testo (titolo e data dello sciopero) e linka la pagina stabile con tutti gli avvisi dell'azienda (`pagina_scioperi_url`), anche nella pagina Fonti e nell'assistente. Il link preciso resta nel file dei dati per chi ricontrolla le citazioni. `validaFasce` rifiuta un avviso senza `avviso_del` o con `pagina_scioperi_url` uguale al link dell'avviso, e una prova controlla che nessuna pagina generata linki un avviso.
  - **Perché:** un link rotto accanto a una citazione fa sembrare inventato il dato; la pagina degli avvisi serve comunque di più a chi deve partire, perché lì trova l'avviso del prossimo sciopero.
  - **Da aggiornare** (avvisi con più di 6 mesi al 20 novembre 2026): Verona ATV, Padova e Salerno Busitalia, Catania AMTS, Taranto Kyma, Sassari ATP.

## Architettura

### Il Ministero si legge solo dall'Italia
- **Lezione dell'11 novembre 2026:** al primo avvio su GitHub l'aggiornamento è fallito con «fetch failed». Prova di connessione alla porta 443 di `scioperi.mit.gov.it` con check-host.net: risponde solo da Milano; da Germania, Francia, Paesi Bassi, Polonia, Regno Unito, Stati Uniti e Asia la connessione scade. Il server filtra per indirizzo italiano. `www.mit.gov.it` e `dati.mit.gov.it` rispondono da tutto il mondo, ma non hanno i dati: le pagine «calendario-scioperi» rimandano a `scioperi.mit.gov.it`. `www.cgsse.it` non risponde dagli Stati Uniti.
- **Decisione:** i dati li legge un computer in Italia (`scripts/aggiorna-italia.sh`, avviato ogni 30 minuti da un timer di systemd dell'utente, installato da `scripts/installa-aggiornamento-italia.sh`). GitHub fa solo da sorveglianza (`node scripts/aggiorna.mjs --sorveglia`, ogni due ore): se il computer vede la fonte guasta, o se da più di 9 ore (`ORE_SORVEGLIANZA`) non arriva una verifica riuscita, segna l'avviso sul sito e apre una segnalazione; quando i dati tornano, la chiude.
- **Perché:** è gratis e non aggiunge server. Non si aggira il blocco con VPN o proxy: si legge da dove il Ministero permette di leggere. Le alternative sempre accese, cioè un Raspberry Pi a casa o una macchina gratuita in Italia, usano lo stesso script.
- **Sicurezza del computer:** il timer esegue una copia fissa del codice (`~/.local/share/fermitutti/codice`), presa dall'ultimo commit locale al momento dell'installazione, con le sole dipendenze bloccate della build. Il codice che arriva da GitHub non viene eseguito. Nella copia del repository (`~/.local/share/fermitutti/repo`) cambiano e si inviano solo `data/scioperi.json` e `data/stato.json`, dopo una build di prova completa. Se `git fetch` fallisce lo script si ferma senza toccare niente, così un guasto della rete di casa non diventa una «fonte guasta».
- **Rete assente (20 novembre 2026):** dalle 17:08 alle 20:37 tutti i giri sono falliti con «Could not resolve hostname github.com»: alle 16:59 si era staccato il cavo di rete e l'adattatore USB collegato dopo prendeva un indirizzo locale senza uscita su internet (NetworkManager in stato `CONNECTED_SITE`). Lo script ha fatto la cosa giusta, ma git diceva «Assicurati di disporre dei privilegi d'accesso corretti e che il repository esista», che fa pensare a un guasto del sito. Ora `git fetch` si riprova due volte (dopo 60 e 120 secondi, utile anche al risveglio dalla sospensione, quando `Persistent=true` fa partire subito il timer e la rete non c'è ancora). Se il nome del server non si risolve nemmeno (`getent hosts`), lo script dice «Nessuna connessione a internet» ed esce con il codice 75; per gli altri errori mostra il messaggio di git ed esce con 1. Anche un invio fallito a metà ha il suo messaggio. `npm run stato` (`scripts/stato.mjs`) legge l'esito dell'ultimo giro dal registro, attraverso l'`InvocationID` del servizio, e lo spiega.
- **Se un giorno il Ministero apre l'accesso dall'estero** basta tornare al vecchio workflow: in `.github/workflows/aggiorna.yml` togliere `--sorveglia` e riportare l'orario a ogni 30 minuti.

### GitHub Actions più Cloudflare Pages, collegati via Git
- **Decisione:** repository pubblico su GitHub. I dati li salva con un commit il computer in Italia; Cloudflare Pages ricostruisce a ogni commit.
- **Perché:**
  - nessun segreto di Cloudflare finisce su GitHub, a differenza del caricamento diretto con un token;
  - `_headers` permette le intestazioni di sicurezza, che GitHub Pages non permette;
  - nei repository pubblici i minuti di Actions sono gratuiti, e la protezione del ramo principale, CodeQL e il blocco dei segreti sono gratis solo lì;
  - ogni commit è anche «attività», quindi GitHub non disattiva il workflow dopo 60 giorni.
- **Sorgente pubblico, ma con meno dettagli in giro (12 novembre 2026):** il proprietario ha valutato il repository privato e ha deciso di lasciarlo pubblico, che con l'account gratuito tiene tutte le protezioni di GitHub. Il sito non linka più il repository. Al browser JavaScript e CSS arrivano senza commenti (`scripts/lib/compatta.mjs`, prudente: toglie solo righe intere e nel dubbio non tocca il file). Il lavoro che apre e chiude le segnalazioni parte a ogni controllo della sorveglianza. Fino al 20 novembre 2026 partiva solo nelle 6 ore dopo un ripristino e alle 00 UTC, per risparmiare esecuzioni; ma dal 12 al 20 novembre GitHub ha eseguito solo 25 dei circa 100 controlli programmati ogni due ore, con buchi fino a 12 ore, e uno solo cadeva tra le 00 e l'01 UTC: una segnalazione già risolta poteva restare aperta per giorni.

### Dominio `fermitutti.com` su Cloudflare
- **Decisione:** `fermitutti.com`, registrato su Cloudflare l'11 novembre 2026. Cloudflare non vende i `.it`. Dominio, DNS e sito stanno nello stesso account.
- **Perché:** non serve cambiare i nameserver; il DNSSEC si attiva con un clic, perché Cloudflare invia da solo il record DS al registro; prezzo di costo; whois oscurato.
- **Nel codice:** il dominio compare solo in `config/sito.mjs` (`dominio` e `urlBase`). Le prove lo leggono da lì con `test/dominio.mjs`, quindi un cambio di dominio non tocca le prove.
- **Nome:** «Fermi Tutti», scelto l'11 novembre 2026 tra cinque candidati (gli altri erano domanisciopero, radarscioperi, cisciopero e meteodisagi). È breve, facile da dettare e funziona da marchio. Non contiene «sciopero», ma i titoli delle pagine sì.
- **Marchi:** ricerca su TMview dell'11 novembre 2026: un solo marchio «fermi tutti», turco, del 2005, classi 25 e 35, terminato. Nessun conflitto. Sul web l'espressione compare solo come titolo di un podcast di RaiPlay Sound e di alcuni libri.
- **`fermitutti.it`** era ancora libero l'11 novembre 2026. Non serve al sito. Se un giorno si vuole proteggere il nome: comprarlo da un registrar che vende i `.it` e gestisce il DNSSEC (per esempio OVHcloud), metterlo su Cloudflare e reindirizzarlo con un 301 verso `https://fermitutti.com`.
- **Posta:** `scripts/verifica-online.mjs` accetta due configurazioni: nessuna email (SPF `-all` e MX nullo) oppure solo l'inoltro di Cloudflare (Email Routing). Se l'email del titolare è sul dominio del sito, la pagina della privacy dice da sola che le email passano dall'inoltro di Cloudflare.
- **Dati del titolare fuori dal repository:** nome ed email arrivano dalle variabili `TITOLARE_NOME` e `TITOLARE_EMAIL` di Cloudflare Pages (`titolareDaAmbiente` in `scripts/build.mjs`). In `config/sito.mjs` restano i segnaposto. Perché: il repository è pubblico e la sua storia conserva per sempre ciò che vi passa, e il nome del titolare va esposto il meno possibile. Per la stessa ragione il nome compare solo nella pagina Privacy, che ha `noindex` ed è fuori dalla sitemap ma non da robots.txt, così Google può leggere il noindex. Le Note legali rimandano alla pagina Privacy. Una prova lo verifica su tutti i file generati. Valori non validi, per esempio con un a capo, fermano la build perché l'email finisce anche in `security.txt`.
- **Pages, non Workers:** l'11 novembre 2026 il pannello di Cloudflare ha creato per primo un Worker con risorse statiche. Prova sul sito pubblicato su `workers.dev`: intestazioni di `_headers` corrette, anche quelle staccate del widget, calendari, `security.txt` e pagina Privacy a posto. Però la pagina «non trovata» arrivava vuota senza `not_found_handling`, a ogni pubblicazione `npx wrangler deploy` scaricava l'ultima versione di wrangler senza lockfile, e l'indirizzo `workers.dev` conteneva il nome dell'account. Decisione: restare su Pages, che pubblica senza wrangler. La build si ferma per i segnaposto anche con `WORKERS_CI=1`.

### Quando pubblicare (limite di 500 build al mese)
- **Decisione** (`decidiPubblicazione` in `scripts/aggiorna.mjs`): si controlla ogni 30 minuti (minuti 7 e 37, per evitare l'inizio dell'ora, quando GitHub è sovraccarico). Si pubblica solo:
  - se i dati cambiano;
  - alla prima segnalazione di fonte guasta, o quando la fonte torna;
  - al primo controllo dopo la mezzanotte italiana, perché l'HTML statico di «oggi» e «domani» va rifatto;
  - comunque ogni 6 ore, come «battito» che mostra che il controllo è vivo.
- **Stima:** da 120 a 250 build al mese.
- **Avviso «dati non aggiornati»:** compare dopo 8 ore senza pubblicazioni, cioè 6 più un margine per i ritardi di GitHub.
- **Perché:** con una pubblicazione ogni 30 minuti si arriverebbe a 1.440 build al mese, ben oltre il limite. Con il battito il sito può invece dire onestamente da quanto i dati non si aggiornano.

### Ora dell'ultimo controllo ogni 30 minuti, senza build (12 novembre 2026)
- **Problema:** la pagina diceva «Ultimo controllo della fonte ufficiale: 04:57» alle 9:30, mentre il computer aveva controllato il Ministero ogni 30 minuti. Era l'ora dell'ultima pubblicazione, non dell'ultimo controllo. Il proprietario vuole vedere l'ora vera, ogni mezz'ora, senza consumare build e senza toccare il pannello di Cloudflare.
- **Decisione:**
  - dopo ogni controllo `scripts/aggiorna-italia.sh` invia `data/stato.json` sull'etichetta (tag) `stato`, come commit senza genitori con quel solo file, con push forzato. Il messaggio inizia con `[CF-Pages-Skip]`;
  - `functions/api/stato.js`, l'unica funzione di Cloudflare Pages, legge quel file da `raw.githubusercontent.com` (copia di 60 secondi nella cache di Cloudflare) e restituisce solo tre date validate: `ultima_verifica_riuscita`, `ultima_modifica_dati`, `fonte_guasta_dal`;
  - `public/_routes.json`, scritto dalla build, fa partire la funzione solo su `/api/stato`. Tutto il resto resta file statico e non conta nel limite delle funzioni;
  - il browser (`controlloRecente` in `src/js/stato.mjs`) sostituisce l'ora negli elementi `time[data-controllo]` solo se il controllo è più recente di quello pubblicato, la fonte funziona e `ultima_modifica_dati` è uguale a quella del sito. Così non mostra mai «controllato alle 9:07» accanto a dati più vecchi, per esempio nei minuti in cui Cloudflare ricostruisce. Lo stesso controllo, se recente, evita l'avviso «dati non aggiornati».
- **Perché un'etichetta e non un ramo:** Cloudflare Pages costruisce i commit sui rami, compresi i rami di anteprima, attivi di default. La documentazione non dice se le build saltate con `[CF-Pages-Skip]` contano nel limite delle 500. Le etichette non vengono costruite; la sigla resta come seconda protezione. Con un commit senza genitori e il push forzato la storia del repository non cresce. I workflow di GitHub non partono, perché quel commit non contiene `.github/`.
- **Perché una funzione e non una lettura diretta da GitHub nel browser:** così l'indirizzo IP dei visitatori non arriva a GitHub, e la politica di sicurezza resta `connect-src 'self'`.
- **Limiti:** 100.000 richieste al giorno nel piano gratuito di Workers, che non può addebitare costi. Se la funzione o GitHub non rispondono, la pagina mostra l'ora dell'ultima pubblicazione come prima. Se la fonte si guasta, lo script riparte dallo stato pubblicato su `main`: i controlli riusciti mai pubblicati vanno persi e l'etichetta può tornare indietro di qualche mezz'ora. È innocuo, perché con la fonte guasta il browser ignora l'ora nuova.
- **In locale** `scripts/servi.mjs` risponde a `/api/stato` con le date di `public/dati/stato.json`, senza collegarsi a GitHub.

### Le date si calcolano anche nel browser
- **Decisione:** l'HTML statico è costruito con la data di Roma al momento della build e contiene tutto, quindi è leggibile anche senza JavaScript e da Google. JavaScript ricalcola «oggi», «domani» e «prossimi giorni» con l'orologio del telefono (fuso Europe/Rome), ma solo se la data è cambiata o se l'utente ha scelto una città.
- **Perché:** è corretto anche se una build salta, e non provoca spostamenti della pagina, che peggiorerebbero l'esperienza e il punteggio di Lighthouse.

### Logica condivisa tra build e browser
- **Decisione:** `src/js/{date,filtri,schede,elenchi,risposta,assistente}.mjs` non usano né il DOM né il file system. La build li importa per l'HTML statico; il browser li usa per ridisegnare. La build li copia in `public/js/` come `.js`, aggiungendo la versione agli import.
- **Perché:** stesse regole e stessi testi in tutti e due i casi; un solo posto da correggere.

### Lavoro con permesso di scrittura senza dipendenze
- **Decisione:** `scripts/aggiorna.mjs` e i suoi moduli usano solo Node.js. Il lavoro di GitHub che può fare push non esegue `npm ci`. La prova della build (con le dipendenze) gira in un lavoro di sola lettura, **dopo** il salvataggio; se fallisce, apre una segnalazione.
- **Perché:** una dipendenza compromessa non deve mai girare con un token che può scrivere nel repository. Non ho usato gli artifact per passare i dati tra i lavori: un pezzo in meno da far funzionare e da mantenere.

### Dipendenze
- `@resvg/resvg-wasm`: disegna le immagini di anteprima (Open Graph) da SVG, senza binari nativi e senza script di installazione. È l'unica dipendenza della build: Cloudflare e la prova di build installano con `--omit=dev`, cioè un solo pacchetto.
- `ical.js`: valida i calendari nei test.
- `puppeteer-core`: schermate e controllo della console con il Chromium di sistema, senza scaricare browser.
- Lighthouse è stato usato da una cartella temporanea, non è una dipendenza del progetto.
- Font Atkinson Hyperlegible (licenza OFL), incluso, solo per le immagini di anteprima. Il sito usa i font di sistema: niente download e nessuna dipendenza da CDN.

### Calendari (iCalendar)
- **Decisione:**
  - un calendario per ogni città (54) e regione (20), senza gli scioperi del solo trasporto merci;
  - uno per settore (12) e uno nazionale;
  - un file per ogni singolo sciopero, per il pulsante «Aggiungi al calendario».
  - Gli UID sono `mit-<codice>@<dominio>`; `SEQUENCE` cresce a ogni modifica, anche dei campi calcolati.
  - Revocati e rinviati restano nel feed con `STATUS:CANCELLED`, così i calendari ricevono la revoca.
- **Perché:** pochi file (nessuna combinazione città per settore) e la revoca che arriva anche a chi si è già iscritto.
- **Tempi reali di aggiornamento:** **non ho potuto misurarli io**, perché non posso creare account Google o Apple. Le fonti pubbliche (guide di vari servizi e prove riportate da sviluppatori) indicano per Google Calendar da circa 8 a 24 ore, senza possibilità di forzarlo; per iPhone dipende da «Scarica nuovi dati». Il sito lo dice in modo semplice e consiglia di controllare il giorno prima.
- **Link per Google:** `https://www.google.com/calendar/render?cid=webcal://…`, il formato verificato dalla guida di Simon Willison.

### Assistente senza intelligenza artificiale
- **Decisione:** regole scritte a mano in `src/js/assistente.mjs`; parole chiave, aziende e risposte in `data/assistente.json`, modificabile senza toccare il codice. Riconosce:
  - date: oggi, domani, giorni della settimana, «14 novembre», «14/11», fine settimana, settimane, mesi, intervalli;
  - città e regioni con varianti ed errori di battitura (distanza di Damerau-Levenshtein, stessa prima lettera, elenco di parole comuni da non scambiare per città: «come» non è Como, «ancora» non è Ancona, «parto» non è Prato, «trento» non è «treno»);
  - settori e aziende.
- Risponde solo con i dati; se non sa, lo dice e propone domande. Il testo dell'utente non viene mai riportato nella risposta. 209 domande di prova con la risposta attesa, in `test/assistente.test.mjs`.
- **Perché:** costo zero, risposte prevedibili, nessun dato che esce dal telefono.

### Pagine e SEO
- **Decisione:** una pagina per ogni sciopero (`/sciopero/AAAA-MM-GG-settore-zona-azienda/`), per ogni città (54) e regione (20), per ogni settore. Gli scioperi conclusi restano 60 giorni con `noindex`, così i link condivisi non si rompono, e poi vengono tolti. Dati strutturati schema.org `Event`, con `EventCancelled` e `EventRescheduled`. Un rinvio porta sempre `previousStartDate`, come chiede Google. Nel rinvio con nuovo codice l'evento rinviato è la pagina nuova, mentre la vecchia resta senza `Event`, per non avere un doppione (avviso di Search Console del 29/11/2026). Sitemap senza scioperi passati.
- **Perché:** ogni pagina ha dati veri: scioperi della zona, fasce ufficiali, calendario. Niente testo riempitivo.

### Risposta diretta, titoli e domande frequenti (1 dicembre 2026)
- **Richiesta:** il proprietario ha girato i consigli di Meta AI per salire su Google con «sciopero [città] domani» e per farsi trovare da Bing.
- **Decisione** (`src/js/risposta.mjs`, condiviso tra build e browser):
  - in alto nella home e nelle pagine di città, regioni e settori c'è il riquadro «C'è sciopero domani a …?». Risponde in una frase «Sì», «No» o «In parte», sempre con la data esatta: gli scioperi di domani e di oggi, revoche e rinvii di domani, il prossimo sciopero con il link. Il browser lo rifà quando la pagina è di un giorno prima, o quando nella home si sceglie una città;
  - con uno sciopero oggi o domani il titolo è «Sciopero a Verona domani (4 dicembre): orari e fasce garantite». Senza scioperi è una domanda: «Sciopero a Verona oggi e domani? ATV, treni e aerei»;
  - mai «nessuno sciopero» nel titolo, perché un titolo resta nei risultati di Google per giorni e un «no» vecchio farebbe perdere un treno. La data esatta rende innocuo un titolo vecchio. La descrizione comincia con la risposta;
  - H1 «Scioperi a Verona oggi e domani» («ad Ancona», «ad Aosta»). Per i settori le frasi stanno in `data/settori.json` (`di`, `titolo`);
  - in fondo alle pagine ci sono le «Domande frequenti»: i prossimi scioperi, per giorno ufficiale, e le fasce garantite in poche frasi. Le fasce vengono dalle stesse voci delle citazioni: orari solo se la fonte li scrive, altrimenti la citazione o il rimando agli avvisi;
  - dati strutturati `FAQPage` e `BreadcrumbList` con gli stessi testi visibili nella pagina, e una prova lo controlla;
  - il nome dell'azienda dei bus va nei titoli (`azienda_bus` in `data/luoghi.json`, 38 città). `validaAziendeCitta` ferma la build se il nome non è quello di un'azienda della stessa città già presente in `data/fasce_garanzia.json` con una fonte ufficiale.
- **Giorni «in parte»:** il Ministero dà un solo giorno di inizio per tutto lo sciopero (`giorno_da`), senza dire quale settore anticipa. Per esempio lo sciopero generale del 4/12/2026 comincia il 3 alle 21 per i treni e alle 22 per le autostrade, mentre gli aerei scioperano solo il 4. Un giorno toccato solo da un anticipo o da una coda non è mai «Sì» e non va nel titolo: la risposta dice «In parte» e rimanda agli orari.
- **Consigli di Meta AI scartati, e perché:**
  - indirizzi `/scioperi/[città]/` e `/sciopero-[città]--treni-bus/`. Le pagine sono `/citta/[città]/` e sono già indicizzate: cambiarle avrebbe fatto perdere per settimane quello che Google ha già imparato, per un guadagno minimo. In più, indirizzi senza data si sarebbero scontrati tra scioperi della stessa città;
  - «Restano garantiti bus … fascia 6-9 e 12-15 e treni Trenitalia» quando non c'è sciopero. Senza sciopero non c'è nessuna fascia da garantire, perché circola tutto, e per molte città le fasce non sono note o vengono da avvisi vecchi. Una prova controlla che la risposta non parli mai di servizi garantiti;
  - «Nessuno sciopero a [Città] domani» nel titolo: vedi sopra;
  - la data di domani sempre nel titolo: cambierebbe ogni notte anche senza notizie;
  - `FAQPage`: Google non mostra più i risultati FAQ dal 7 maggio 2026, come dice il registro delle modifiche di Search Central (maggio e giugno 2026). I dati strutturati restano perché non costano nulla e possono servire a Bing e agli altri motori. Il valore vero però è il testo visibile, con le domande scritte come le scrive la gente.
- **Correzioni collegate:**
  - i conteggi «N scioperi domani» e l'assistente contavano uno sciopero rinviato con lo stesso codice anche nel giorno da cui era stato spostato. Ora c'è `attivoTra` in `src/js/filtri.mjs`;
  - nelle pagine dei settori merci e servizi ferroviari, gli scioperi di quel settore sono schede principali invece di stare tra gli «altri scioperi»: sono proprio quelli che cerca chi apre la pagina. Non vale per chi di quel settore porta solo il nome (`soloDiNome` in `filtri.mjs`): la vigilanza privata «ESCLUSO I LAVORATORI OPERANTI PRESSO GLI SCALI AEROPORTUALI» e chi in aeroporto carica solo merci. Il 30 dicembre 2026 la pagina degli aerei avrebbe avuto il titolo «Sciopero degli aerei domani» per uno sciopero che non ferma nessun volo. Restano nell'elenco del loro giorno, ma non nella risposta, nella guida e nel calendario del telefono di quel settore.

### Bing e IndexNow (1 dicembre 2026)
- **Situazione:** il 1/12/2026 Bing non aveva nessuna pagina del sito: la ricerca `site:fermitutti.com` dava solo risultati estranei. Eppure robots.txt permette tutto a tutti, tranne `/widget/`. Su Google invece il sito ha già impressioni e clic (dati di Search Console riferiti dal proprietario il 21/11).
- **Decisione:** IndexNow, il protocollo con cui Bing, Yandex, Seznam, Naver e Yep ricevono gli indirizzi cambiati (Google non lo usa). Il workflow «Avvisa i motori di ricerca» (`.github/workflows/indexnow.yml`) parte a ogni invio su main e avvia `scripts/indexnow.mjs`:
  - con un cambio di codice, o di fasce, luoghi e settori, costruisce le due versioni del sito con lo stesso giorno e segnala solo le pagine in cui cambia quello che leggono i motori, più quelle entrate o uscite dalla sitemap (regola del 2/12/2026, vedi «Meno avvisi a Bing» qui sotto). Se il confronto non riesce le segnala tutte;
  - con soli dati segnala solo le pagine il cui contenuto è cambiato davvero (`firmaZona` in `scripts/lib/indexnow.mjs`: stessi scioperi negli stessi posti, senza contare le date relative), più le pagine degli scioperi nuovi, cambiati, appena finiti o tolti. Una notte tranquilla segnala 4 o 5 pagine; un controllo senza novità, nessuna;
  - prima di segnalare aspetta, al massimo 12 minuti, che Cloudflare abbia pubblicato quel commit. Per saperlo la build scrive in `/dati/stato.json` l'impronta `impronta_commit` (SHA-256 del commit, 16 cifre). Non scrive il commit stesso, che porterebbe al repository: il sito non lo nomina, per scelta del proprietario;
  - la chiave sta in `config/sito.mjs` (`indexNow`) e la build la pubblica in `/<chiave>.txt`. Non è un segreto: serve ai motori per verificare che gli avvisi vengano dal sito;
  - avviato a mano da GitHub (Actions › Avvisa i motori di ricerca › Run workflow), segnala tutte le pagine della sitemap;
  - errori di rete e risposte 429 o 5xx sono solo avvisi. Le risposte 400, 403 e 422 fanno fallire il lavoro, perché vanno corrette.
  - dal 1/12/2026 il codice dell'avviso (`scripts/indexnow.mjs`, `scripts/lib/indexnow.mjs`) e le dipendenze npm (`package-lock.json`) non contano come cambio delle pagine (`tipoDiCambio` dà «niente»): non entrano nell'HTML, quindi mandare a Bing tutte le pagine sarebbe solo rumore.
- **Perché non Crawler Hints di Cloudflare:** decide da solo in base alla cache, non è chiaro se funzioni con Pages e non si vede che cosa manda. Il workflow invece si legge nei registri di GitHub ed è coperto da prove (`test/indexnow.test.mjs`).
- **Sicurezza:** sola lettura, nessun segreto, nessuna dipendenza npm, valori passati con variabili d'ambiente. Le regole di `test/workflow.test.mjs` valgono anche per questo workflow.
- **Resta al proprietario:** Bing Webmaster Tools, cioè import da Search Console, sitemap e richiesta di indicizzazione. Vedi `DEPLOY.md`, passo 16.
- **Meno avvisi a Bing (2 dicembre 2026, pomeriggio):**
  - **Domanda del proprietario:** Bing Webmaster Tools segnava «URL submitted 973». Il proprietario chiedeva se fosse normale e se convenisse indicizzare solo le pagine fondamentali.
  - **Che cos'è il numero:** la guida di Bing (pagina IndexNow, `ArticleId=0z209wby`) dice che «URLs Submitted» è il totale degli indirizzi mandati in un periodo, quindi conta anche le ripetizioni. Le pagine nella sitemap erano 135: città 55, scioperi 38, regioni 20, settori 13, più 9 pagine fisse.
  - **Che cosa era successo:** ricostruendo le 24 esecuzioni del workflow dal 1/12 alle 13:11 del 2/12, l'elenco intero era partito 13 volte, una per ogni invio di codice. In più c'erano 4 invii di dati, con 77, 76, 81 e 5 pagine. Le FAQ di indexnow.org dicono di evitare di mandare la stessa pagina più volte al giorno senza cambi veri del contenuto, e che IndexNow non serve a mandare tutto il sito, salvo dopo un rifacimento.
  - **Decisione:** un cambio di codice non manda più tutte le pagine. Si costruiscono in due copie di lavoro (`git worktree`) le versioni prima e dopo, con lo stesso giorno e senza immagini (così non serve nessuna dipendenza npm), e si confronta `testoIndicizzabile`. Sono lingua, titolo, descrizione, robots, canonical, JSON-LD, testo visibile e link. Restano fuori classi, CSS e JS in `/r/<versione>/` e l'ora `<time data-controllo>`.
  - **Prova sulla storia** (`PRIMA=… DOPO=… node scripts/indexnow.mjs --prova`):
    - campo del giorno largo e versione dei file nel percorso: 0 pagine invece di 135;
    - fasce dei bus: 34;
    - titoli entro 65 caratteri: 101;
    - aspetto «Linea»: 89;
    - pagina dei rimborsi: 135, perché il nuovo link è nel piè di pagina di tutte.
  - **Pagine fondamentali:** non si tolgono pagine. Le 135 sono già quelle che la gente cerca: città, settori, singoli scioperi. Togliere pagine non rende Bing più veloce e farebbe perdere Google, che le mostra già. Dopo lo sciopero del 4/12 conviene guardare in Bing Webmaster Tools, alla voce «Content Quality» di IndexNow Insights, quali pagine Bing scarta. Solo allora si decide se togliere dall'indice le città più piccole.
- **Descrizioni entro 160 caratteri (1 dicembre 2026, sera):** il «Controllo URL» di Bing segnava «known to Bing but has some issues which are preventing indexation». Nella scheda SEO c'era «Meta Description too long or too short». Era vero per 128 pagine indicizzabili su 138, che arrivavano fino a 300 caratteri. Bing vuole tra 25 e 160 caratteri, e Google sopra i 160 taglia comunque.
  - `descrizioneBreve` in `scripts/lib/html.mjs` accorcia tutte le descrizioni in `pagina()`, sia `description` sia `og:description`. Si ferma alla fine di una frase se resta almeno il 60% dello spazio. Altrimenti si ferma alla fine di un inciso, se resta almeno l'85%. Altrimenti si ferma a una parola intera e mette «…». La risposta resta sempre all'inizio.
  - Nelle pagine degli scioperi che escludono i trasporti l'esclusione viene subito dopo la data: con il taglio andava persa.
  - Una prova controlla tutte le pagine.
- **Titoli unici e copie (1 dicembre 2026, sera):** tra le regole di Bing ci sono «titolo non unico» e una sola pagina per ogni contenuto. Prima della correzione 16 pagine di scioperi avevano lo stesso titolo, in 6 gruppi: per esempio i sei scioperi ENAV del 15/1/2027 e i due scioperi generali del 4/12.
  - **Copie identiche**: stesso sciopero per chi viaggia, con sindacati diversi o registrato due volte dal Ministero (ANM 15/1, codici 8660 e 8661). È la stessa `firma` che nelle schede dà «Proclamato N volte da sindacati diversi», dove però gli stessi sindacati contano una volta: per la riga scritta due volte la frase non c'è. `rappresentanti()` in `src/js/elenchi.mjs` sceglie il rappresentante come le schede, cioè il codice più basso. Le copie hanno il canonical verso il rappresentante e restano fuori dalla sitemap. Le pagine noindex invece tengono il proprio canonical, per non dare a Bing due segnali in contrasto.
  - **Stesso titolo, scioperi diversi**: `etichetteDistintive()` in `scripts/lib/presenta.mjs` aggiunge una voce tra parentesi solo nel `<title>`, nella descrizione e in `og:title`. L'H1 non cambia. La pagina principale del gruppo resta senza voce: prima quella che riguarda i trasporti, poi quella che non è una copia, poi la prima per indirizzo. Le altre prendono la prima voce che le distingue:
    1. «esclusi i trasporti»;
    2. chi sciopera in breve (`chiBreve`), ma non per gli scioperi generali;
    3. il sindacato (`sindacatoBreve`);
    4. altrimenti «codice N».

    Esempio: «Sciopero generale in tutta Italia, venerdì 4 dicembre 2026 (esclusi i trasporti)». La pagina principale del 4/12 (CUB) non cambia.
  - Le prove sono in `test/doppioni.test.mjs`. In `test/build.test.mjs` un'altra prova controlla che le pagine indicizzabili abbiano titoli e descrizioni unici.
- **Titoli entro 65 caratteri (1 dicembre 2026, notte):** il «Controllo URL» di Bing segnalava «Title too long» sulla pagina dello sciopero del 4/12, che aveva un titolo di 72 caratteri. Le fonti non concordano sulla soglia: SortSite dice 65 (regola tolta a marzo 2023), altri dicono 70. `MAX_TITOLO` = 65 in `scripts/lib/html.mjs` rispetta entrambe, e Google comunque ne mostra circa 60.
  - `titoloBreve()` sceglie il primo titolo che ci sta, in quest'ordine: con «| Fermi Tutti», senza, poi le versioni brevi della pagina (`titoliBrevi`). Come ultima risorsa taglia a una parola intera con «…», ma una prova lo vieta.
  - Pagine degli scioperi (`titoliPagina`): prima si toglie il giorno della settimana («16-17 dicembre 2026»), poi «in tutta Italia», poi l'anno, poi si usa «Sciopero di più settori». L'etichetta e la data restano sempre. Le etichette sono al massimo di 25 caratteri.
  - Pagine di zona (`titoliZona`): con uno sciopero si toglie «: orari e fasce garantite» e poi si scrive solo «il 15 e 16 dicembre», mai senza data. Senza sciopero si tolgono le voci finali di `senza`, che ora è un elenco: «ATAC, treni e aerei» diventa «ATAC e treni», poi «ATAC».
  - Con i dati del 1/12, su 158 titoli 37 sono rimasti uguali e 82 hanno perso solo «| Fermi Tutti». Lo sciopero del 4/12 (CUB) ha perso solo quello. Ho controllato con le build del 1, 3, 4 e 15 dicembre e del 14 gennaio: nessun titolo supera 65 caratteri, nessuno è ripetuto, nessuno è tagliato.
  - **Seconda causa probabile, non ancora affrontata:** le pagine di città e regioni si somigliano molto. Lazio e Molise sono uguali al 92%, Roma e Milano al 66%, contando le sequenze di 5 parole del `<main>`. Ogni pagina ripete l'elenco «Più avanti» degli scioperi nazionali, circa 700 parole, e le fasce dei treni, circa 200. Proposta: elenco nazionale in forma breve con i link, solo 1-2 scioperi per esteso, parte locale più in alto, città e aziende della regione nelle pagine regionali. Da fare solo dopo il 4/12/2026 e con il sì del proprietario, perché su Google queste pagine funzionano già.

### Struttura per le linee guida di Bing (1 dicembre 2026, notte)
- **Richiesta:** il proprietario ha chiesto di leggere le condizioni di Bing per l'indicizzazione e di adattare il sito senza rompere niente per Google, nella settimana dello sciopero generale del 4/12.
- **Fonti lette:**
  - le Bing Webmaster Guidelines ufficiali. La pagina si carica con JavaScript: il testo si legge da `https://www.bing.com/webmasters/api/help/htmlcontent?ArticleId=30fba23a`, e `.../help/categorytree` dà gli altri ArticleId;
  - «Why is my site not in the index?» (`2141dfab`);
  - URL Inspection (`55a30305`), IndexNow (`0z209wby`), Sitemaps (`3b5cf6ed`);
  - i blog di Bing su `lastmod`, febbraio 2023 e luglio 2025.
- **Punti delle linee guida che riguardano il sito:**
  - «Duplicate Content Across Multiple URLs», cioè contenuto uguale o molto simile su molti indirizzi. Va risolto alla fonte, il canonical non basta;
  - «Automatically Generated Content at Scale … may be excluded from indexing»;
  - «Excessive low-value URLs … can directly limit indexing»;
  - ogni pagina importante raggiungibile con normali `<a href>`;
  - sitemap con solo indirizzi canonici e `lastmod` veritiero. Le date che cambiano sempre vengono ignorate;
  - ETag;
  - niente richieste HTTP superflue per disegnare la pagina;
  - Bing non garantisce l'indicizzazione dei siti nuovi: «we still need to crawl and assess it».
- **Cosa è cambiato:**
  - **Righe brevi** (`GIORNI_DETTAGLIO` = 7 in `src/js/elenchi.mjs`): nelle pagine di città e regione gli scioperi *nazionali* oltre i 7 giorni sono una riga con titolo, orario, chi sciopera in breve e link alla loro pagina. Quelli locali e regionali restano schede intere. Le righe brevi sono generate da `voceBreveModello`, che il server e il browser condividono. Le pagine dei settori hanno schede intere per 60 giorni, come prima, e righe brevi fino a 400 giorni (`GIORNI_SETTORE`): così le 3 pagine di scioperi di febbraio, prima senza nessun link interno, ora ne hanno uno. IndexNow (`pagineDiZona`, `firmaZona`) usa gli stessi valori. Quando uno sciopero nazionale entra nei 7 giorni cambiano davvero tutte le 74 pagine di città e regione, che vengono quindi segnalate.
  - **Treni**: nelle città e nelle regioni Trenitalia e Italo sono in forma breve, con orari, fonte e link a `/settore/treni/`, che conserva il testo ufficiale intero. Le regole regionali, come Trenord e Trenitalia Tper, restano intere. La forma breve vale solo per le voci con `origine: regola` e orari letti: le voci prese da un avviso restano intere, perché senza la spiegazione i loro orari sembrerebbero una regola.
  - **Regioni**: nuova sezione «Bus, tram e metro nelle città» (`tplPerRegione`), con le fasce di ogni città della regione e il link alla sua pagina.
  - **`lastmod` pagina per pagina** (`scripts/lib/lastmod.mjs`). Per ogni pagina conta l'ultimo `modificato_il` degli scioperi che la riguardano e i giorni in cui uno di loro entra negli elenchi, diventa scheda intera, diventa «domani» o «oggi», oppure finisce. Il formato è W3C con data e ora, `+00:00`. Prima tutte le pagine di zona avevano la data dell'ultimo cambio dei dati. Con i dati del 1/12 ci sono 23 date diverse.
  - **`noindex`** per `/stato/`, pagina tecnica collegata da ogni pagina, e per le pagine dei rinvii con data già passata, come gli scioperi conclusi.
  - **Browser**: una pagina di zona costruita oggi non scarica più `/dati/scioperi.json` solo per controllare la data. Se è di un giorno prima lo scarica e la ridisegna come prima.
- **ETag**: Cloudflare Pages non manda l'ETag sull'HTML, mentre i file CSS e la sitemap hanno un ETag debole. Cloudflare non modifica l'HTML: la pagina online è uguale alla build. Con `_headers` non si può rimediare, perché il limite è di 100 regole e le pagine sono più di 150, e l'ETag dovrebbe cambiare con il contenuto. Restano `lastmod` e IndexNow.
- **Prove fatte prima di pubblicare:**
  - 356 prove automatiche, nuove in `test/indicizzazione.test.mjs` e `test/lastmod.test.mjs`;
  - confronto con la versione online sulle 134 pagine della sitemap: identici titolo, H1, canonical, robots, JSON-LD, riquadro della risposta, sezioni Oggi e Domani e FAQ. Le schede del 3 e del 4 dicembre sono identiche byte per byte;
  - Chromium: gli elenchi ridisegnati dal browser sono identici a quelli della build su città, regioni e settori, senza errori JavaScript;
  - schermate a 390 px, in chiaro e in scuro, senza scorrimento orizzontale.
- **Somiglianza tra pagine** (sequenze di 5 parole del `<main>`), prima → dopo:

  | Pagine | Prima | Dopo |
  |---|---|---|
  | Roma e Milano | 66% | 58% |
  | Bologna e Torino | 70% | 60% |
  | Lombardia e Veneto | 85% | 52% |
  | Lazio e Molise | 92% | 71% |

  - **Le 16 città senza dati sui bus (1 dicembre 2026, notte).** Ogni citazione è stata ricontrollata parola per parola sulla pagina ufficiale scaricata, o sul testo del PDF estratto con pdftotext.
    - **Con fasce e fonte ufficiale:**
      - Pisa, Prato e Lucca: Autolinee Toscane, avviso del 4/12, «su tutto il territorio regionale»;
      - Como: ASF Autolinee, carta della mobilità urbana 2026, quindi una `regola`;
      - Vicenza: SVT, avviso del 4/12, uguale alla carta dei servizi d'inverno;
      - Treviso: MOM, avviso del 4/12, servizio urbano;
      - Ferrara e anche **Bologna**, che prima era «non trovato»: TPER, avviso del 4/12. Qui `fasce` resta vuoto, perché l'avviso indica le ore di sciopero e le corse garantite fino alle 8.15 e alle 19.15, non le fasce con gli orari: la regola dei dati vuole orari solo se scritti come garantiti.
    - **Solo azienda e link ufficiale agli avvisi** (`non_trovato`): L'Aquila (AMA), Catanzaro (AMC), Aosta (SVAP), Varese (Autolinee Varesine), Siracusa (SAIS Autolinee, che ha preso il servizio urbano da AST).
    - **Nessuna fonte affidabile:** Cosenza (il sito AMACO non risponde), Reggio Calabria (il sito ATAM ha un certificato non valido), Potenza e Campobasso (gestore non verificato).
    - Le carte di SVAP e SAIS non hanno orari per gli scioperi.
    - **Somiglianza:** Como e Varese passano dall'87% al 74%, Vicenza e Treviso dall'86% al 69%. Pisa, Prato e Lucca restano all'87% tra loro, perché in tutta la Toscana c'è la stessa azienda con le stesse regole.
    - **Avvisi vecchi aggiornati con quelli del 4/12:** Verona, Padova, Salerno e Sassari; Taranto con quello del 20/11/2026. Gli orari sono confermati, solo Verona passa da 8.59 a 9.00. Catania (AMTS) non ha pubblicato avvisi con le fasce: resta quello del 20/6/2025.
    - **Dopo il 4/12, da fare:** aggiungere `azienda_bus` in `data/luoghi.json` per Pisa, Prato, Lucca (Autolinee Toscane), Ferrara (TPER), Vicenza (SVT), Treviso (MOM) e Como (ASF). Cambia il titolo della pagina, quindi non va fatto nella settimana dello sciopero.
- **Controlli completi del 1/12/2026, notte:**
  - 212 pagine HTML: nessun ID doppio, nessun riferimento ARIA o ancora rotti, nessun tag lasciato aperto, nessuna immagine senza alt, nessun link http o senza testo. Corretto il salto h1 → h3 in `/calendario/`: il riquadro dell'iscrizione ora ha un h2 con lo stesso aspetto;
  - 63 link esterni su 66 rispondono ai programmi. Gli altri 3 sono Brescia Mobilità e Trenord, che rifiutano i programmi, e il certificato di trenitaliatper.it, che Node non accetta;
  - prestazioni con telefono simulato (rete lenta e CPU rallentata 4 volte): FCP e LCP tra 0,26 e 0,74 s, CLS 0, 14-15 richieste.

### Aspetto (rifatto il 12 novembre 2026)
- **Colori di stato con un significato:** rosso = sciopero confermato, ambra = rinviato, verde = revocato, grigio = concluso o tolto. Prima «Confermato» era verde, cioè sembrava una buona notizia. Gli stessi colori valgono per le schede, la pagina dello sciopero, le immagini di anteprima e il widget.
- **Carattere:** Atkinson Hyperlegible, pensato per chi vede poco, servito dal sito stesso in WOFF2 ridotto ai caratteri latini (`src/caratteri/`, circa 15 KB per peso, con la licenza OFL accanto). Le cifre sono escluse dal file, quindi i numeri usano il carattere di sistema: lo zero barrato di Atkinson nei numeri grandi sembrava il simbolo dell'insieme vuoto. `font-display: optional` con precaricamento del peso normale: nessuno spostamento della pagina.
- **Schede più pulite:** niente sigle dei sindacati nelle schede, che restano nella pagina dello sciopero. Gli scioperi identici per chi viaggia (stesso giorno, luogo, orari, personale e stato) diventano una scheda sola con l'elenco apribile delle proclamazioni (`raggruppa` in `src/js/elenchi.mjs`). I conteggi del riepilogo restano per singolo sciopero, come nel calendario ufficiale. Le modalità molto lunghe si accorciano nella scheda (`accorcia` in `src/js/schede.mjs`). Tutta la scheda è cliccabile.
- **Pagina dello sciopero:** i fatti principali in una griglia unica, il testo ufficiale del Ministero e le citazioni delle fasce in elementi apribili, il calendario in un riquadro breve che rimanda a `/calendario/` per le istruzioni. Sul telefono la pagina è scesa da circa 5.600 a 3.100 pixel di altezza.
- **Menu:** «Oggi», «Città», «Settori», «Calendario», «Chiedi». Sul telefono «Settori» si nasconde per stare in una riga, ed è nel piè di pagina e nella home.
- **Efficienza:** la pagina contiene la data di costruzione (`data-oggi`); il browser scarica i dati e ridisegna gli elenchi solo se il giorno o la zona sono cambiati.
- **Verifica:** Lighthouse mobile 100 in tutte le categorie su home, pagina di sciopero e pagina di Milano, spostamento della pagina 0, contenuto principale in circa un secondo.

### Aspetto «Linea» (2 dicembre 2026, seconda versione del giorno)
- **Richiesta:** il proprietario ha chiesto di non usare «i classici layout» che sembrano fatti tutti allo stesso modo e di rendere la home «meno incasinata e più ordinata». Il rinnovo del mattino (testata a schede, «Posso partire?» in evidenza, colori del logo) era ancora una colonna stretta di riquadri bianchi con bordo e ombra, etichette a pillola e tre numeri grandi: l'aspetto di molti siti generati. Sul telefono la home era lunga 6.857 pixel e gli scioperi cominciavano a circa 4.000, dopo «Ora per ora».
- **Idea:** la segnaletica dei trasporti italiani. La fascia rossa con le scritte bianche della metropolitana di Milano (linea 1, Bob Noorda) e gli schemi delle linee, con le fermate in fila. Il logo è già un cartello di «fermata»: diventa il segno dei giorni di sciopero.
- **Decisioni** (tutto in `src/stile.css`; l'HTML cambia solo dove serve):
  - **La fascia:** la risposta a «C'è sciopero domani?» sta su una fascia piena da un bordo all'altro dello schermo, rossa se sì o in parte e verde se no, con il testo bianco in grassetto. È l'unico elemento forte della pagina. La larghezza piena si ottiene con `box-shadow` e `clip-path`, che non allargano mai la pagina; `border-image` era più corto da scrivere, ma non si poteva provare su Safari.
  - **La linea dei prossimi giorni** (`htmlLinea`, `nodoLinea`, modello `linea` di `costruisciElenchi` in `src/js/elenchi.mjs`): oggi e i 7 giorni dopo come fermate. Il cartello del logo segna un giorno di sciopero, il cartello vuoto un giorno toccato solo in parte (anticipo o coda per alcuni settori, con le stesse regole della risposta: `giornoPieno` e `giornoParziale` in `src/js/filtri.mjs`), il punto rosso un giorno con soli scioperi locali (solo senza una zona) e il cerchio un giorno senza scioperi. Oggi ha l'anello di «voi siete qui». Ogni fermata con uno sciopero porta alla parte della pagina dove lo si legge (`#oggi`, `#domani`, `#g-AAAA-MM-GG`). Sostituisce il riepilogo con tre numeri grandi, che era un trattamento da modello e diceva «0 scioperi nei prossimi 7 giorni» anche con lo sciopero generale del venerdì, perché lo contava sotto «Domani».
  - **L'elenco sulla linea verticale:** Oggi, Domani e i giorni dopo sono fermate di una linea grigia, con lo stesso segno (classe `g-<stato>`). Gli scioperi sono avvisi con la fascia dello stato in alto, cioè le vecchie pillole diventate la fascia colorata dell'avviso. Niente ombre.
  - **Ordine della home:** titolo, un solo luogo, la fascia, poi le schede. Dalla sera del 2/12 l'ordine è cambiato, vedi «Schede e sito semplice»: niente più colonne sul computer e niente Chiedi e calendario in fondo alla home.
  - **Un solo luogo:** in home la scelta in alto e il campo «Dove» di «Posso partire?» si seguono (`allinea` in `src/js/app.mjs`). Prima erano due scelte separate, e «Posso partire?» restava su «Tutta Italia» dopo aver scelto una città in alto.
  - **Strumenti in pannelli grigi** («Posso partire?», Chiedi, calendario): sono gli unici riquadri. Il modulo si adatta alla larghezza del suo pannello con le container query. Nel pannello stretto «Tutti i mezzi» è fatto di riquadri, due per riga, con la fascia dello stato in alto. Il campo del giorno si legge sempre per intero: quattro campi in fila solo da 52rem in su.
  - **«Ora per ora» compatto:** un asse delle ore per giorno; sul computer il nome del mezzo sta a sinistra della linea, come in un orario; i tratti in parole stanno in fila come una frase.
  - **Link** neri, all'inizio con la riga rossa del cartello: dalla sera del 2/12 la riga è sottile e del colore del testo, vedi «Schede e sito semplice». Pagina bianca, testo nero vero (`#000`), grigi freddi per righe e pannelli; piè di pagina grigio aperto da una riga rossa. Il piè di pagina non è più rosso: con la fascia verde dei giorni senza sciopero, verde, bianco e rosso avrebbero ricordato il tricolore, cioè un sito istituzionale, che la licenza dei dati vieta di far intendere.
  - **Città e regioni** in colonne, come l'indice delle fermate. Dalla sera del 2/12 l'indice è in ordine alfabetico e ha una casella di ricerca, vedi «Schede e sito semplice».
  - **Il widget** usa gli stessi colori: niente blu.
- **Colori del logo (deciso dall'utente il 2/12/2026, dopo una prima versione blu e gialla):** il logo resta il cartello rosso `#b3261e` con la barra bianca (icona, apple-touch-icon, immagini di anteprima). Niente blu né giallo di marchio: l'utente li ha trovati scollegati dal logo. I colori del sito vengono solo dal logo (rosso, bianco, nero, grigi); verde, ambra e azzurro sono solo colori di stato. I token sono in cima a `src/stile.css` (`--rosso`, `--fascia-si`, `--fascia-no`, `--pagina`, `--pannello`, `--binario`).
- **Invariati:** i colori di stato e il loro significato (rosso = sciopero, a rischio; verde = garantito o revocato; ambra = rinviato o orari non indicati; azzurro = sciopero non alla tua ora; grigio = servizio normale o concluso), niente maiuscolo nelle etichette, il carattere Atkinson Hyperlegible (nessun carattere nuovo). Tutte le coppie di testo superano il contrasto AA in chiaro e in scuro. I cerchi dei giorni senza sciopero usano il grigio più scuro (3,25:1), perché portano un'informazione.
- **Verificato:**
  - **Motori di ricerca:** su 213 pagine, con le build del 2, 3, 4 e 15 dicembre e del 14 gennaio, sono identici titoli, descrizioni, canonical, robots, h1, JSON-LD, og, risposta, domande frequenti, link interni e sitemap. Cambia solo l'ordine di alcuni h2 e h3.
  - **Browser:** linea, elenchi e risposta ridisegnati dal browser sono identici alla build su 8 pagine. 38 controlli d'uso in Chromium (luogo unico, fermate che portano al giorno, «Posso partire?», tema, calendario, widget, rimborsi, assistente, funzione `/api/stato` ferma) e nessun controllo sotto i 24×24 pixel. Su 22 pagine nessun errore, nessuna violazione della CSP e nessuno scorrimento orizzontale.
  - **Prestazioni:** con un telefono lento simulato e la compressione di Cloudflare, prima e dopo hanno FCP e LCP di 0,58-0,61 s, CLS 0 e 18 richieste; la pagina pesa 2-3 KB in più.
- **Correzione nata qui:** un giorno dei «Prossimi giorni» che ha una sezione solo per uno sciopero che non ferma i passeggeri (per esempio le merci) diceva «Nessuno sciopero per chi viaggia», anche se lo sciopero mostrato più su era ancora in corso. Il caso reale era il 4 dicembre 2026 in home: lo sciopero generale era sotto «Domani», perché per i treni comincia la sera del 3. Ora quel giorno dice «Anche in questo giorno:» con la riga breve e il link (`continuano` in `costruisciElenchi`). Le prove sono in `test/linea.test.mjs`.
- **`lastmod`:** conta anche il giorno in cui uno sciopero entra nella linea dei 7 giorni (`GIORNI_LINEA`), che cambia le pagine dei settori.

### Schede e sito semplice (2 dicembre 2026, sera)
- **Richiesta del proprietario:**
  - rendere il sito più semplice, «facile da capire per tutti», con «diverse schede se necessario»;
  - i nomi «sottolineati sbagliati»;
  - i nomi delle città «strani» nella scheda Città.
- **Che cosa non andava:**
  - **Sottolineature:** ogni link aveva una riga rossa spessa sotto: nomi degli scioperi, delle città, delle regioni, delle aziende. Una riga rossa sotto una parola è il segno del correttore per le parole sbagliate.
  - **Home lunga:** stavano una sotto l'altra risposta, linea, elenco, «Posso partire?», «Ora per ora», Chiedi, calendario e città. Sul telefono erano 6.567 pixel, e 10.457 la pagina di Milano.
  - **Indice delle città:** i nomi erano raggruppati per regione e in ordine di grandezza (Pescara prima de L'Aquila; Bologna, Parma, Modena…). Erano scritti in grassetto con una riga grigia sotto, senza niente che dicesse «si tocca». I nomi delle regioni avevano la riga rossa.
- **Decisioni:**
  - **Schede sotto la risposta** (`htmlViste` in `scripts/lib/pagine.mjs`, `avviaViste` in `src/js/app.mjs`): in home, città, regioni e settori ci sono tre schede, «Scioperi» (linea e elenco), «Ora per ora» (barre e fasce garantite) e «Posso partire?». Si vede una scheda alla volta, anche sul computer: niente più colonne. Le domande frequenti, il calendario e le città vicine restano sotto, sempre visibili.
    - Senza le barre la scheda si chiama «Fasce garantite». Le schede vuote non ci sono, e con una sola scheda non c'è la barra (per esempio nel settore merci).
    - **Senza JavaScript** la barra non c'è e le parti stanno una sotto l'altra, ognuna con il suo titolo.
    - **Con JavaScript** la barra diventa un `tablist` con frecce, Inizio e Fine. La prima scheda è visibile dalla prima pittura (classe `js` messa da `tema.js` e classe `attiva` nell'HTML), quindi la pagina non si sposta: CLS 0.
    - **Indirizzi:** un indirizzo con `#ancora` apre la scheda che la contiene, e un indirizzo condiviso di «Posso partire?» (`?v=`) apre quella scheda.
    - I titoli «Ora per ora» e «Posso partire?» dentro le schede sono nascosti alla vista ma restano per i lettori di schermo e per i motori, perché sono già sulla barra.
  - **Home più corta:** Chiedi e calendario sono già voci del menu in alto, quindi in home restano solo le città principali, come pulsanti. Sul telefono la home passa da 6.567 a 3.311 pixel e Milano da 10.457 a 7.080.
  - **Link:** nel testo la riga è sottile e del colore del testo, mai rossa. Le cose da toccare sono pulsanti o righe intere senza riga, con una freccetta a destra disegnata in CSS. Sono gli scioperi in breve e nelle schede, le città, le regioni, i settori e i collegamenti in fondo alle sezioni. Una prova (`test/semplice.test.mjs`) controlla che nessuna `text-decoration` del foglio di stile usi il rosso.
  - **Indice delle città:** prima tutte le città in ordine alfabetico, poi le regioni, come pulsanti due per riga. In alto c'è una casella che filtra mentre si scrive (`avviaCerca`).
    - La ricerca non tiene conto di accenti, apostrofi e spazi: «laquila» trova L'Aquila e «aosta» trova Aosta e Valle d'Aosta.
    - Con un solo risultato, Invio apre la pagina.
    - Se non trova niente lo dice, e consiglia la regione per le città piccole.
- **Verificato:**
  - 401 prove;
  - motori di ricerca, con le build del 2 e del 4 dicembre: su 215 pagine sono identici titoli, descrizioni, canonical, robots, og, h1, JSON-LD, risposta, domande frequenti e sitemap. Cambia l'ordine di alcuni h2 e h3. La home perde un link a `/calendario/`, che resta nel menu di ogni pagina. L'indice delle città ha i titoli «Città» e «Regioni» al posto dei nomi delle 20 regioni, con gli stessi 74 link;
  - nel browser: schede, frecce, ancore, indirizzo condiviso e ricerca funzionano su 5 pagine. Nessun errore, nessuna violazione della CSP, CLS 0. Le foto sono state fatte a 360 e 390 pixel, sul computer e con il tema scuro.

### Posso partire? e Ora per ora (2 dicembre 2026)
- **Cosa fanno:** «Posso partire?» (modulo in home, città, regioni, settori e scioperi in programma) dice per giorno, ora, mezzo e luogo se lo sciopero tocca il viaggio: nessuno sciopero, non alla tua ora, fascia garantita, a rischio. Con «Tutti i mezzi» fa il riepilogo di treni regionali, Frecce/Intercity/Italo, bus, aerei, navi e taxi. «Ora per ora» è la giornata di sciopero disegnata come barra (SVG con attributi, niente `style`) e scritta in parole, nelle pagine degli scioperi e, per i prossimi 7 giorni, nelle pagine di città, regioni, settori e home.
- **Tutta Italia e gli scioperi locali** (24 dicembre 2026): il modulo prendeva solo gli scioperi nazionali, e per l'8 gennaio scriveva «Nessuno sciopero di bus, tram e metro in Italia» con Firenze e Genova ferme. Ora gli scioperi locali e regionali stanno in `giornata().altrove` (stessa forma di `scioperi`): non colorano la barra, ma l'esito dice «Sciopero solo a Napoli» o «Sciopero solo in alcune zone», con le ore, i link e l'invito a scegliere il posto. **Regola:** «nessuno sciopero in Italia» si scrive solo se nel calendario non ce n'è davvero nessuno, nemmeno locale. Le stesse zone si dicono sotto le barre di «Ora per ora» e in «Adesso» («in corso in Liguria»). Con un luogo scelto `altrove` tiene solo gli scioperi degli aerei delle altre zone, perché un volo tocca due aeroporti: per gli altri mezzi conta solo il posto scelto.
- **Uno sciopero generale di una zona** si chiama con il suo nome («C'è uno sciopero generale a Taranto»), non «sciopero dei treni a Taranto», se il testo ufficiale non nomina i treni. Per aerei e navi conta solo se li nomina: il 30 maggio 2025 il testo della provincia di Trento avrebbe fatto scrivere «sciopero degli aerei a Trento», dove non c'è un aeroporto.
- **Quando il sito lascia fuori uno sciopero** perché non tocca chi viaggia (merci, servizi in appalto, «esclusi i trasporti», «esclusi gli aeroporti»), non scrive che nel calendario ufficiale non c'è niente: «non c'è sciopero **per chi viaggia** nel calendario ufficiale» (`lasciati` in `risposta.mjs`, `senzaViaggiatori` in `viaggio.mjs`). Negli altri giorni la frase resta quella di sempre.
- **Orari per mezzo:** `scripts/lib/finestre.mjs` legge le modalità del Ministero anche negli scioperi generali con orari diversi per settore («AEREO: DALLE 00.00 ALLE 23.59; FERROVIARIO DALLE 21.00 DEL 3/12 …; TPL: MODALITA' TERRITORIALI»). Ogni mezzo ha una finestra `orario`, `giornata` o `incerto` (con il motivo): se il testo non è chiaro il sito dice che l'orario non è indicato. Le finestre sono nel campo `finestre` degli oggetti compatti.
- **Regole (src/js/viaggio.mjs, condiviso con il browser):** le fasce di un avviso valgono solo per lo sciopero di quell'avviso; per bus e metro valgono solo le fasce dell'azienda nominata nello sciopero (uno sciopero locale di un'altra azienda non ne usa nessuna); con più aziende è garantito solo l'orario comune a tutte; Italo non ferma i regionali e Trenord non ferma le Frecce; i treni partiti prima dell'inizio arrivano se arrivano entro un'ora (punto 4.2.2.a delle regole del settore ferroviario).
- **Nessuno sciopero:** si dice se ne possono ancora arrivare. Preavviso di 10 giorni (legge 146/1990, art. 2, c. 5, con le eccezioni del c. 7) e franchigie ufficiali in `data/franchigie.json`, solo per i settori con il testo letto e citato: aerei (ENAC) e treni (Commissione di garanzia). Per bus e metro il testo non è stato trovato: vale solo il preavviso. `validaFranchigie` ferma la build se il file è sbagliato. La frase è «E **non dovrebbero** essercene», non «non ce ne saranno»: dal 2014 qualche sciopero in franchigia c'è stato lo stesso (treni in Emilia-Romagna il 7 gennaio 2026, aerei a Pisa e Firenze il 30 ottobre 2026). Se quel giorno ce n'è uno anche solo altrove, la regola non si cita.
- **Campo «Ora»: un elenco, non l'orologio.** All'inizio era `<input type="time">`: sul telefono apriva l'orologio di Android o la rotella di iPhone, scomodo («l'orologio è un po' buggato», 2/12/2026). Ora è un `<select>`: per oggi «Adesso» in cima e poi solo i quarti d'ora che devono ancora venire; per gli altri giorni tutta la giornata a quarti d'ora. Cambiando giorno l'orario scelto a mano resta; «Adesso» diventa il quarto d'ora successivo e torna «Adesso» tornando a oggi. Un orario qualsiasi arrivato da un link condiviso entra nell'elenco al suo posto. Funzioni pure `vociOra` e `oraDaScegliere` in `src/js/ui-viaggio.mjs`, provate in `test/campo-ora.test.mjs`. Principio dell'utente: il sito deve restare facile come un'app, con controlli che si usano con un tocco.
- **«null» sotto l'esito (corretto il 2/12/2026):** `replaceChildren` del DOM scrive `null` come testo, a differenza di `el()` che lo salta. Per alcune ore ogni esito di un singolo mezzo mostrava «null» sopra i pulsanti. Ora si usa sempre `sostituisci()` di `src/js/dom.mjs`, che salta null e false; un test vieta `.replaceChildren(` fuori da dom.mjs.
- **Privacy:** il controllo gira nel browser con i dati già pubblici (`/dati/scioperi.json`, `/dati/base.json`); restano in localStorage solo `luogo` e `mezzo`. Il link «Copia» e WhatsApp portano giorno, ora, mezzo e luogo nell'indirizzo (`?v=…&m=…&l=…#viaggio`), controllati prima di usarli.
- **Correzione nata qui:** «ESCLUSO SERVIZIO TRASPORTO PASSEGGERI» ora esclude tutti i mezzi di chi viaggia (`analizzaCoinvolgimento`), e uno sciopero che li esclude tutti non conta per chi viaggia (`perPasseggeri`).
- **Versione inglese:** l'utente ha detto di lasciarla stare (2/12/2026). Il motore ha già i testi inglesi (provati), ma non ci sono pagine inglesi né hreflang.

### Orari precisi, azienda per azienda (4 dicembre 2026)
- **Richiesta del proprietario** (sera dello sciopero generale): «anche oggi per lo sciopero dei mezzi non erano forniti orari precisi», il sito è «ancora un po' caotico», «carta bianca».
- **Che cosa non andava, visto sulle pagine del 4/12:**
  - per bus e metro le barre dicevano «sciopero, orari non indicati» fuori dalle fasce anche dove le fasce dell'azienda erano note (Roma, Torino, Palermo…). Il Ministero scriveva «INTERA GIORNATA - … TPL: MODALITA' TERRITORIALI»;
  - a Napoli la barra «Bus, tram e metro» usava le fasce dell'avviso EAV (Circumvesuviana) anche per ANM, che non ne ha di lette: chi prende la metro o i bus ANM leggeva «5:30–8:30 fascia garantita» senza fonte;
  - lo sciopero dei bus CSP di Civitavecchia era «Bus, tram e metro a Roma», e nella pagina di Roma «Posso partire?» dava «a rischio» per ATAC;
  - nelle schede degli scioperi generali c'era il testo del Ministero accorciato («Intera giornata - aereo: dalle 00.00 alle 23.59; ferroviario…»);
  - nella pagina di Roma il 15 gennaio c'erano sette righe uguali «Aerei in tutta Italia»;
  - in home «Il prossimo è… bus, tram e metro a Crotone» quando lo stesso giorno c'era uno sciopero nazionale degli aerei.
- **Decisioni:**
  - **Giornata intera con modalità territoriali** (`interaGiornata` in `scripts/lib/finestre.mjs`): con l'intestazione «INTERA GIORNATA» (o «24 ORE … MODALITA' TERRITORIALI») la finestra del TPL ha `intera: true`. Se l'azienda ha fasce valide per quello sciopero, `giornata()` la tratta come certa: sciopero fuori dalle fasce, garantito dentro. Senza fasce resta «orari non indicati». Con una durata più breve («4 ORE CON MODALITA' TERRITORIALI») resta incerta: quali ore lo decide l'azienda. È la stessa lettura degli avvisi (ATM il 4/12: sciopero dalle 8:45 alle 15 e dopo le 18, cioè fuori dalle fasce).
  - **Bus e metro azienda per azienda** (`giornateBus` in `src/js/viaggio.mjs`): uno sciopero vale per le aziende della città che nomina; uno che non nomina un'azienda (generale, di tutto il settore) vale per tutte, ognuna con le sue fasce; lo sciopero di un'altra azienda ha una giornata a parte. Aziende con la stessa giornata stanno insieme («ATAC e Cotral»). «Ora per ora» ha una barra per gruppo, col nome; chi non ha fasce lette ha il link ai suoi avvisi. «Posso partire?» dà l'esito dell'azienda principale (`azienda_bus` in `data/luoghi.json`, campo `principale` in `/dati/base.json`) e una frase e una barra per le altre.
  - **Comune e azienda dal testo ufficiale** (`comuneDi`, `aziendaDi` in `scripts/lib/presenta.mjs`, campi `comune` e `azienda` degli oggetti compatti): «PERSONALE SOC. CSP DI CIVITAVECCHIA (RM)» dà azienda «CSP» e comune «Civitavecchia». Solo nella forma «DI <COMUNE> (<SIGLA>)» e solo per gli scioperi locali. Il titolo diventa «Bus, tram e metro a Civitavecchia (Roma)». Nella pagina della città questi scioperi si vedono ma non fanno dire «sì»: la risposta aggiunge «In provincia: …» e la fermata della linea è `provincia` («solo in altri comuni della provincia», stesso segno di `locale`). Nella pagina della regione contano come prima.
  - **Orari mezzo per mezzo** (`src/js/orari.mjs`): negli scioperi generali e di più settori la scheda e il fatto «Orari» della pagina dicono «Treni dalle 21:00 di giovedì 3 alle 21:00 di venerdì 4 · Bus e metro tutto il giorno, con le fasce garantite di ogni azienda · Aerei tutto il giorno · Traghetti orari non comunicati». Il testo originale resta nella pagina dello sciopero.
  - **«Inizio servizio» e «fine servizio»** (`oreTratto`): le fasce che cominciano a inizio servizio non si scrivono più «0:00–8:30».
  - **Righe uguali in un gruppo** (`gruppiBrevi` in `src/js/schede.mjs`): da 3 righe con lo stesso titolo nello stesso giorno, una riga che si apre («Aerei in tutta Italia · 7 scioperi · tutto il giorno, dalle 13:00 alle 17:00»); dentro, ogni riga dice chi sciopera. Ogni pagina di sciopero resta collegata.
  - **Il prossimo sciopero**: a parità di giorno prima i nazionali, poi i regionali, poi i locali.
- **Titoli:** cambiano solo i 7 scioperi con un comune. Le versioni corte (`titoliPagina`) tolgono la città («a Casale Monferrato») e, come ultima scelta, «Sciopero bus»: nessun titolo oltre 65 caratteri né tagliato.
- **Verificato:** 410 prove (nuove in `test/precisione.test.mjs`, `test/viaggio.test.mjs`, `test/finestre.test.mjs`, `test/risposta.test.mjs`); elenchi, linea e risposta ridisegnati dal browser identici alla build su home, Roma, Napoli, Cosenza, Lazio e due settori; confronto con la versione pubblicata su 216 pagine: cambiano titolo, descrizione, h1 e og:title solo nei 7 scioperi con un comune, sitemap identica, JSON-LD tutti validi; Chromium senza errori né violazioni della CSP.

### «Adesso», pagine pronte al clic e pagina dello sciopero a schede (4 dicembre 2026, sera)
- **Richiesta:** pagine più «dinamiche», sito più fluido e maneggevole (stessa richiesta della sezione precedente).
- **«Adesso»** (`htmlAdesso` in `scripts/lib/pagine.mjs`, `avviaAdesso` in `src/js/ui-viaggio.mjs`): nei giorni di sciopero, sotto la fascia della risposta, un riquadro per ogni mezzo toccato oggi, con come va in questo momento: «Treni regionali · A rischio · Sciopero fino alle 18:00 · garantito dalle 18:00». È l'esito di «Posso partire?» per l'ora attuale, con le stesse regole e gli stessi dati (bus e metro: l'azienda principale). Si rifà ogni minuto e quando si torna sulla pagina; «Non alla tua ora» qui diventa «Servizio normale». Nella pagina c'è la giornata in breve («Sciopero oggi · Fino alle 21:00, con fasce garantite»), leggibile senza JavaScript e dai motori. Senza sciopero oggi il riquadro è nascosto (la home lo usa quando si sceglie una città). Nella pagina di uno sciopero riguarda solo quello sciopero (`data-sciopero`, `data-luogo`). Home, città, regioni, settori dei treni, aerei, traghetti, taxi, generale e più settori; non nel settore bus e metro, che cambia da città a città.
- **Pagine pronte al clic** (`regole-anticipo.json`, intestazione `Speculation-Rules` in `src/_headers`): il browser scarica la pagina di un link quando ci si appoggia sopra o si comincia a toccarlo (`eagerness: moderate`). Solo prefetch, niente prerender: nessuno script gira prima del clic. Esclusi calendari, dati, funzione, widget, risorse. Il file ha `Content-Type: application/speculationrules+json` (senza, Chrome lo ignora). Le regole sono in un file e non nella pagina perché la CSP vieta gli script in linea. Provato in Chromium: regole accettate, `/citta/roma/` scaricata al passaggio del mouse.
- **Passaggio tra le pagine** (`@view-transition` in `src/stile.css`): dissolvenza di 0,16 s con la testata ferma, solo nei browser che lo sanno fare; spento con `prefers-reduced-motion`. Cambiando scheda il contenuto compare con un movimento breve.
- **Pagina dello sciopero:** «Ora per ora», «Posso partire?» e «Fasce garantite» in tre schede (`htmlSchede`), dopo i fatti e «Adesso». Sul telefono la pagina del 4/12 passa da 6.899 a 5.303 pixel.
- **Home:** la frase in alto dice cosa fa il sito («Lo sciopero tocca il tuo viaggio? Leggiamo il calendario ufficiale dei trasporti ogni 30 minuti…»); l'ora dell'ultimo controllo sta su una riga a parte, anche nelle pagine di zona. Le città sono pulsanti due per riga anche sul telefono (minimo 8,5rem: con il carattere a 17px 9,5rem ne lasciava uno solo).
- **Verificato:** 413 prove (nuove in `test/fluido.test.mjs`); per i motori nessun cambiamento su 216 pagine (titoli, descrizioni, canonical, robots, h1, og, JSON-LD, sitemap); elenchi, linea e risposta ridisegnati dal browser identici alla build; Chromium su 13 pagine senza errori né violazioni della CSP; foto a 360 px, sul computer e in tema scuro.

### Scioperi mese per mese (4 dicembre 2026, notte)
- **Perché:** «scioperi dicembre 2026» è una delle ricerche più comuni sugli scioperi, e ogni mese ha scioperi suoi: sono pagine con un contenuto proprio, scritto dai dati, non copie di altre pagine (vedi il rifiuto di AdSense nella sezione Affiliazioni). Anche lo scopo chiesto dal proprietario: testi «dinamici», ma senza riscrivere a caso le stesse frasi, che per Google è spam («substituting synonyms or using automated techniques»): ogni frase dice un fatto di quella pagina.
- **Pagine** (`scripts/lib/mesi.mjs`, `paginaMese` e `paginaMesi` in `scripts/lib/pagine.mjs`): `/scioperi/` con un pulsante per mese e il numero di scioperi; `/scioperi/dicembre-2026/` e seguenti. In sitemap il mese in corso e i successivi fino all'ultimo sciopero attivo (almeno il mese dopo, al massimo 13); il mese scorso resta raggiungibile con `noindex`.
- **Contenuto:** «Il mese in breve» scritto dai dati (quanti scioperi, quelli che di norma non fermano chi viaggia, i giorni degli scioperi nazionali, i luoghi degli scioperi locali, le revoche, le franchigie ufficiali che cadono nel mese con le loro fonti, il preavviso di 10 giorni se il mese non è finito); poi giorno per giorno le righe brevi, con gli scioperi identici uniti (`raggruppa`) e le righe uguali in un gruppo (`gruppiBrevi`); link al mese prima e dopo. La descrizione per i motori comincia dai giorni nazionali (`descrizioneMese`).
- **Collegamenti:** piè di pagina («Scioperi per mese»), home (sotto le città), calendario, e in fondo a ogni pagina di sciopero «Tutti gli scioperi di dicembre 2026».
- **Bing:** con un cambio di soli dati si segnalano i mesi in cui cambiano gli scioperi o il loro stato (`firmaMese`, `pagineMesiCambiate` in `scripts/lib/indexnow.mjs`) e quelli che entrano o escono dalla sitemap il primo del mese, più l'elenco dei mesi. `lastmod`: l'ultima modifica degli scioperi del mese.
- **Correzioni nate qui:** la sigla della provincia resta maiuscola («(AL)», non «(al)»), «SOCC.AUTOLINEE» diventa «Autolinee».
- **Verificato:** 418 prove (nuove in `test/mesi.test.mjs`); per i motori cambiano solo le 5 pagine nuove e 5 descrizioni con le sigle; Chromium senza errori; titoli entro 65 caratteri, descrizioni entro 160.

### Guide (4 dicembre 2026, notte)
- **Perché:** il sito aveva pochissimo testo scritto apposta (rifiuto di AdSense, sezione Affiliazioni), e chi cerca «sciopero treni fasce garantite» o «scioperi Natale» vuole regole spiegate, non solo elenchi.
- **Pagine** (`scripts/lib/guide.mjs`): `/guide/` e quattro guide, `scioperi-feste`, `sciopero-treni`, `sciopero-aerei`, `sciopero-bus-metro`. Collegate dal piè di pagina («Guide»), dalla home e dalle pagine dei settori treni, aerei, bus e metro.
- **Regola:** solo fatti già verificati nel progetto, con il link alla fonte. Sono le fasce di `data/fasce_garanzia.json` con le citazioni, le franchigie di `data/franchigie.json`, le fonti dei rimborsi di `scripts/lib/rimborsi.mjs`, il punto 4.2.2.a delle regole ferroviarie e il preavviso della legge 146/1990. Rileggendo ho tolto o corretto alcune frasi:
  - che i servizi negli aeroporti possano scioperare durante la franchigia: probabilmente rientrano nelle regole del settore aereo, quindi non è certo;
  - Techno Sky tra i «controllori di volo»: ora è «assistenza al volo»;
  - due deduzioni non scritte nelle fonti: «di solito la compagnia avvisa» e «tocca i voli che passano da lì».
  Testi controllati il 4/12/2026 (`TESTI_CONTROLLATI_IL`): vanno ricontrollati quando cambiano le fonti, come le fasce.
- **Parti che vengono dai dati e si aggiornano da sole:** i prossimi periodi senza scioperi dei 12 mesi successivi (`prossimeFranchigie`, Pasqua calcolata, estate diversa per treni e aerei); che cosa c'è in calendario nel prossimo periodo (per esempio le merci il 18 dicembre); i prossimi scioperi di ogni settore nei 60 giorni (`htmlProssimiDelSettore`); la tabella delle fasce di bus e metro città per città, con «non trovate» e il link agli avvisi dove manca la fonte, e mai fasce per ATM e TPER, i cui avvisi danno le ore di sciopero.
- **Telefono:** le tabelle delle guide diventano blocchi sotto i 40rem (`.tabella-pila`); serve un selettore più forte di `.tabella-scorre .tabella`, che altrimenti impone la larghezza minima di 36rem e taglia il testo.
- **Verificato:** 420 prove (nuove in `test/guide.test.mjs`); per i motori cambiano solo le 5 pagine nuove; Chromium senza errori; foto a 360 px e sul computer.

### Elenchi più corti, scioperi uguali insieme, scheda lasciata aperta (23 dicembre 2026)
- **Home, sezione «Più avanti»** (`id: 'avanti'` in `costruisciElenchi`): dopo i 7 giorni, i primi 4 giorni di sciopero in righe brevi. **Perché:** nelle feste la home era quasi vuota, proprio quando chi viaggia guarda a gennaio.
- **Città e regioni, oltre i 7 giorni** (`giornoLontano`, `righeNazionali`): gli scioperi nazionali di un giorno sono **una riga sola** («Traghetti, bus e metro in tutta Italia · 3 scioperi, fino a …») con il link a quel giorno nella pagina del mese; quelli che non toccano chi viaggia non si elencano più lì. Gli scioperi della zona restano schede intere. **Perché:** quell'elenco era un terzo delle parole di ogni pagina, identico in più di cento pagine.
- **Il link a un giorno di un mese** si costruisce solo con `urlDelGiorno`: nella pagina del mese uno sciopero sta sotto il suo inizio ufficiale, che può essere il giorno dopo quello in cui cominciano i treni. Una prova controlla che ogni ancora esista.
- **Scioperi uguali nello stesso giorno** (i sette dei controllori di volo del 15 gennaio): una riga con il numero, anche nel widget, nell'assistente e in «Posso partire?» (`insieme`).
- **Scioperi generali e di più settori:** le righe brevi dicono i mezzi e i loro orari, non «Personale imprese che svolgono…». Il giorno sta davanti all'orario quando non è lo stesso per tutti i mezzi (`orariMezzi`).
- **Scheda lasciata aperta:** quando torna davanti dopo mezz'ora, o in un altro giorno, `tieniInPari` (`src/js/app.mjs`) rilegge i dati e manda l'evento `dati-nuovi`; chi mostra dati che dipendono da oggi lo ascolta e si rifà. **Perché non ricaricare la pagina:** senza rete resterebbe vuota, e Google non vuole che le pagine con annunci si ricarichino da sole.
- **Lezione:** una pagina di città salvata dal telefono e riaperta il giorno dopo restava ferma a ieri, perché il codice guardava la data dei dati (nuovi) invece di quella della pagina (vecchia). Conta solo `data-oggi`.
- **Fasce garantite sulle schede:** quelle lette nell'avviso di uno sciopero non si scrivono più per un altro (`valePer`). Lo stesso criterio c'era già in «Posso partire?»: la scheda prometteva di più.

### Scioperi di un aeroporto solo (24 dicembre 2026)

- **Il problema:** il Ministero segna «Italia» anche lo sciopero di un aeroporto solo («PERSONALE SOC. ENAV APT NAPOLI»). Il sito scriveva «Aerei in tutta Italia» e, a Palermo, «c'è sciopero a Palermo». Dal 2014 è così per 36 scioperi aerei nazionali su 100. Per il 15 gennaio 2027 c'erano sette pagine quasi uguali, tutte intitolate «Sciopero aerei in tutta Italia».
- **La regola** (`scripts/lib/aeroporti.mjs`): se il testo ufficiale nomina un aeroporto, o due della stessa regione, il titolo dice «Aerei all'aeroporto di Napoli». I nomi vengono da un elenco chiuso; quello di una città vale solo dopo una parola che parla di aeroporti (APT, aeroporto, scalo, C.A., GH), il nome proprio sempre (Linate, Fontanarossa, Falcone-Borsellino: il Ministero ha scritto «Falcone-Borsellino di Palrmo»). Mai dedotti dalla sede di un'azienda.
- **Resta «in tutta Italia»** con tre o più aeroporti, con aeroporti di regioni diverse, con i centri di controllo d'area (ACC, CTA, CRT: guidano gli aerei di un pezzo d'Italia) e quando il testo è più largo dell'aeroporto («… e altri», «compresi gli addetti agli aeroporti di …»). Nel dubbio vale quello che scrive il Ministero.
- **La zona non cambia:** lo sciopero di un aeroporto solo resta com'è nei dati e si vede in tutte le pagine, sia che il Ministero lo segni «Italia» sia che lo segni «Locale» o «Sicilia» (`toccaZona`): così la risposta in alto, la linea dei giorni e l'elenco di una pagina parlano degli stessi scioperi. Se è segnato «Italia», la sua pagina dice «Zona ufficiale: Italia per il Ministero, ma il testo nomina solo l'aeroporto di Napoli». A Napoli e in Campania conta come gli altri (scheda intera, giorno rosso). Altrove non fa dire «c'è sciopero a Palermo»: la risposta aggiunge «Se voli: domani c'è sciopero all'aeroporto di Napoli» (anche per oggi, e anche se per il Ministero è uno sciopero locale: per chi vola è lo stesso; fino a quattro aeroporti si dicono tutti per nome). «Posso partire?» scrive «Sciopero solo all'aeroporto di Napoli», mai «Nessuno sciopero» e basta, e nomina Napoli in ogni esito, anche quando c'è già uno sciopero di qui. In home è uno sciopero locale. La prova è `inAltroAeroporto` in `src/js/filtri.mjs`.
- **Accanto a uno sciopero aereo di tutta Italia** l'aeroporto (o la regione, per uno sciopero aereo regionale) non si nomina solo se è già compreso (`daNominare`): l'altro è di tutto il settore o di ENAV intera (`fermaTuttiGliAerei`, non una compagnia, i servizi a terra o un centro di controllo) e dura almeno le stesse ore. Quattro ore in tutta Italia non dicono che a Napoli dura tutto il giorno. Nella pagina della sua città si nomina sempre.
- **Dove le righe sono poche e il titolo dice «a Catanzaro»** (widget, calendari per il telefono di città e regioni) gli aeroporti di altre città non ci sono: sono nel calendario degli aerei.
- **Solo merci** (`soloMerci`): «ADDETTO ALLO SCARICO E CARICO MERCI SOC. GDA HANDLING AEROPORTO DI BRESCIA MONTICHIARI» non ferma chi vola. Si mostra come il settore merci: etichetta «di norma non ferma i passeggeri», nessun «c'è sciopero». Vale per le parole di un elenco chiuso; con bagagli, scalo o altre società accanto resta uno sciopero degli aerei. **Da fare allo stesso modo per i treni:** il Ministero scrive «Ferroviario» anche per Mercitalia, che porta solo merci (ultimo caso il 6 luglio 2026), e il sito dice «sciopero dei treni». **Da fare in «Chiedi»:** per uno sciopero in un altro comune della provincia (`inAltroComune`) la pagina di Roma dice «In provincia: … a Civitavecchia», «Chiedi» dice ancora «a Roma risulta 1 sciopero» (nessun caso nel calendario del 24 dicembre 2026).
- **La città dell'aeroporto** è quella che serve, non la provincia o il comune dove sta: Malpensa (per il Ministero in provincia di Varese) si vede anche a Milano, Ronchi dei Legionari a Trieste, Orio al Serio a Bergamo. Se la provincia ufficiale non c'entra con l'aeroporto nominato (è successo una volta, nel 2024), la pagina dello sciopero segue l'aeroporto del titolo.
- **Controllo:** la regola è stata provata su tutti i testi aerei dal 2014 (404 testi diversi riconosciuti, nessuno che nomini anche un altro luogo). Per rifarlo dopo aver toccato l'elenco: cercare nei testi riconosciuti i nomi di altre province.

### Storico e novità: quello che i calendari ufficiali non dicono (23 dicembre 2026)
- **Perché:** AdSense chiede un «valore aggiunto unico» (vedi Affiliazioni). Misurato sul sito: ripeteva quasi solo il calendario del Ministero. Le due cose che nessun calendario ufficiale dice sono **quanti scioperi annunciati poi si fanno** e **che cosa è cambiato da ieri**. Sono anche le due domande di chi deve partire: «si farà davvero?» e «è stato revocato?».
- **I due file** (in `data/`, fonti ufficiali, mai ritoccati a mano):
  - `storico.csv`: il calendario del Ministero dal 2014 con l'esito di ogni sciopero, 8.531 righe al 23/12/2026. L'esito è «fatto» (Effettuato), «ritirato» (Revocato, che per il Ministero comprende sospesi e rinviati) o «in attesa». Le copie esatte di una riga valgono una volta; una data di fine impossibile vale il primo giorno;
  - `revoche.csv`: il calendario della Commissione di garanzia dal 2025, 1.190 righe, con il **giorno della revoca**, che il Ministero non scrive. Serve al conto alla rovescia. Fuori la sicurezza stradale (settore 186).
- **`data/aziende_storico.json`:** come si riconosce un'azienda nel testo ufficiale, con la sua regione. Un'azienda che non si riconosce non compare: meglio un numero in meno che uno sbagliato.
- **I numeri principali:** 34 scioperi su 100 vengono ritirati. Se a 5 giorni dalla data uno sciopero è ancora confermato, se ne sono fatti 91 su 100, e 80 ritiri su 100 a quel punto sono già arrivati. Per questo il sito dice di ricontrollare 5 giorni prima. Anche la legge guarda a quel giorno (146/1990, articolo 2, comma 6).
- **Chi annuncia tardi non è come gli altri** (`ANTICIPI_CORTI`, dai dati del Ministero dal 2014): con meno dei 10 giorni di legge, gli scioperi annunciati nei 3 giorni prima si fanno 90 volte su 100 (199 casi), quelli annunciati da 4 a 9 giorni prima 36 (121 casi). Il conto alla rovescia parla di chi annuncia per tempo, quindi in «Si farà davvero?» questi scioperi hanno i loro numeri al posto della linea.
- **Regole dei testi:** sempre al passato e mai una previsione («si farà al 91%» non si scrive); «N su 100» invece delle percentuali; nessuna percentuale sotto i 20 casi (`MINIMO_QUOTA`); un settore con meno di 40 casi usa la curva di tutti (`MINIMO_CURVA`); la fonte accanto a ogni numero; nessuna classifica dei sindacati; «fatto» non dice quante persone hanno scioperato, e la pagina lo scrive. Le revoche registrate a sciopero passato (5 su 1.190) contano come arrivate all'ultimo.
- **Dove si vedono** (`scripts/lib/storico-sezioni.mjs`): riquadro «Si farà davvero?» nella pagina di uno sciopero confermato; «Gli scioperi a … dal 2014» in città, regioni e settori; aeroporto per aeroporto in `/settore/aerei/` e nelle città che ne hanno uno; riquadro in home; pagina `/storico/` con i cento cartelli del logo, le schede Quanti, Quando, Dove, Aziende, il metodo e i due file da scaricare.
- **`/novita/`** (`novita.mjs`, `pagine-novita.mjs`): che cosa è cambiato negli ultimi 30 giorni, dall'archivio. Di ogni giorno conta com'è finita (revocato alle 14 e tornato alle 15 non è una novità), una revoca superata porta la nota «Poi è tornato in programma», il giorno in cui è nato l'archivio non conta e uno sciopero che ne sostituisce uno rinviato non è «nuovo». Date intere, mai «ieri»: la pagina resta online per ore. In home le ultime 4. Feed Atom in `/novita.xml`. Una revoca dedotta da noi (sparito dal calendario del Ministero) e poi smentita dalla Commissione non è un ritorno: si scrive «Non è revocato … da noi risultava revocato per errore» e la revoca mai avvenuta non si racconta (`revocheSmentite`).
- **Aggiornamento una volta al giorno** (`scripts/aggiorna-storico.mjs`, chiamato da `aggiorna-italia.sh` quando c'è già qualcosa da pubblicare): rilegge 90 giorni dal Ministero e 45 dalla Commissione, circa 25 richieste e 12 secondi. **Non deve mai fermare gli scioperi in calendario:** ogni fonte ha il suo tempo (60 secondi il Ministero, 100 la Commissione) e il suo file si scrive appena letto e controllato, quindi se una è lenta o guasta l'altra resta; una lettura con meno dell'80% delle righe di prima si scarta, dopo 3 minuti si smette, non si comincia nemmeno se il giro dura già da 6 minuti (il timer lo ferma dopo 15), e se con lo storico nuovo la build di prova fallisce si rimette quello di prima. Senza i due file, o con un file rotto, il sito si costruisce lo stesso senza quelle parti. Controllato contro le fonti vere: rilette da zero, danno file identici a quelli raccolti la prima volta.
- **Se si ferma in silenzio:** il sito va avanti con i numeri di prima, quindi due controlli lo dicono. `npm run stato` confronta l'ultimo sciopero nello storico con quelli finiti da più di due settimane; `npm run verifica-online` guarda che `/storico/`, `/novita/` e `/novita.xml` rispondano.
- **Testo ripetuto tagliato:** gli scioperi nazionali di bus e la pagina del settore copiavano per intero i testi di 52 aziende, 4.700 parole uguali in ognuna. Ora c'è una riga per città con gli orari e il link alla pagina che ha il testo (`htmlRigheCitta`). Gli orari letti nell'avviso di un altro sciopero stanno dopo «l'ultima volta», non in grassetto.
- **Misura** (sequenze di 5 parole del `<main>`, «proprie» se in al massimo 2 pagine), prima e dopo: tutto il sito 13,6% e 29,6%; mediane città 7,7% e 22,2%, regioni 5,9% e 26,2%, settori 23,1% e 40,5%, scioperi 15% e 19,5%.
- **Avvisi ai motori:** i due CSV contano come «dati» (`tipoDiCambio`). Ogni giorno spostano di poco i numeri di tutte le città: non è un motivo per segnalarle. `/novita/` e la home si segnalano quando c'è una novità nuova.
- **Lezioni:**
  - il filtro per date dei due calendari dà solo gli scioperi compresi per intero tra i due giorni;
  - la Commissione vuole le date `AAAA-MM-GG`: con le altre risponde senza errori, ma con l'elenco sbagliato;
  - un giorno con più di 15 scioperi nello stesso settore (due volte nel 2025, gli aerei) non sta in una pagina: si chiedono a parte quelli in programma (`attivo=1`) e quelli revocati (`revocato=1`);
  - le fasce garantite dipendono dal giorno in cui si ferma quel mezzo (`giornoDelMezzo` in `finestre.mjs`), non dal primo dello sciopero: dalle 21 di sabato alle 21 di domenica valgono quelle dei festivi. Dal 2014 è successo 49 volte con i treni;
  - nel calendario della Commissione uno sciopero di treni e merci su rotaia conta per tutti e due, e i generali stanno a parte, perché si ritirano molto meno.

### Rimborsi: «Cosa ti spetta» (2 dicembre 2026)
- **Pagina `/rimborsi/`** (nella sitemap, link nel piè di pagina, nelle pagine degli scioperi di treni e aerei e nell'esito «a rischio» del controllo del viaggio): regole per Frecce e Intercity, regionali Trenitalia, Italo, aerei, bus e metro, ognuna con il link alla fonte ufficiale letta il 2/12/2026. Il modulo «Prepara la richiesta» (`src/js/ui-rimborsi.mjs`) dice cosa chiedere e prepara il testo da copiare; tutto nel browser.
- **Fonti verificate:** regolamento (UE) 2021/782, articoli 18, 19 (indennizzo 25% e 50%; paragrafo 10: gli scioperi del personale dell'impresa ferroviaria non rientrano nelle eccezioni; paragrafo 9: niente indennizzo se il ritardo era noto prima dell'acquisto) e 20; Trenitalia «I rimborsi» (rimborso integrale in caso di sciopero dalla dichiarazione fino alla partenza); condizioni del Regionale, punti 8.1 (domanda entro le 23:59 del giorno prima) e 8.7.1; regolamento (CE) 261/2004, articoli 5, 7, 8 e 9; Corte di giustizia, C-28/20 del 23/3/2021 (lo sciopero del personale del vettore non è una circostanza eccezionale).
- **Limiti voluti:** per Italo nessuna regola propria sulla rinuncia per sciopero (non trovata nei termini pubblicati): il testo chiede all'azienda. Per i voli solo la cancellazione (il ritardo di 3 ore non è nel modulo). Bus, tram e metro: nessuna regola europea, valgono le condizioni dell'azienda. Le regole regionali di Trenitalia non valgono per le altre aziende (Trenord e simili).

### Widget
- **Decisione:** `/widget/<città>/` è HTML senza JavaScript, con una politica di sicurezza propria nel `<meta>` e intestazioni che ne permettono l'incorporamento. Le istruzioni sono in `/incorpora/`.
- **Perché:** il percorso dedicato con regole proprie è l'unica eccezione a `frame-ancestors 'none'`. Nessuno script vuol dire nessun rischio per i siti che lo ospitano.

### Affiliazioni
- **Decisione:** tutto in `config/affiliati.mjs`, spento finché i codici sono vuoti. I link sono costruiti dal codice verso domini fissi e validati: una configurazione sbagliata ferma la build.
- **Testo «potrebbero spettarti da 250 a 600 euro»:** solo se nella categoria ufficiale compare il nome di una compagnia aerea e non ENAV, Techno Sky, handling, pulizie, sicurezza o controllori.
- **Perché:** il regolamento UE 261/2004 dà la compensazione quando sciopera il personale della compagnia, di solito non quando scioperano i controllori di volo; non si promettono soldi. Per FlixBus il programma ufficiale passa da Awin (inserzionista «Flixbus IT», id 110876).
- **AdSense (26 novembre 2026):** il titolare ha scelto AdSense e niente pubblicità a pagamento per farsi trovare. `pubblicita.idEditore` aggiunge il meta tag di verifica alle pagine create da `pagina()` (non al widget) e crea `/ads.txt`. Finché `pubblicita.attiva` è false non c'è nessuno script di Google, e una prova lo controlla. Dopo l'approvazione servono il banner della CMP di Google, la privacy aggiornata e la politica di sicurezza adatta: Google indica una CSP con nonce.
- **AdSense rifiutato: «Contenuti di scarso valore» (letto il 4 dicembre 2026).** La revisione era stata chiesta il 26/11, 14 giorni dopo la messa online. Il testo del rifiuto chiede un «valore aggiunto unico», una «presenza costante sul web» e un «interesse da parte degli utenti», e poi informazioni o strumenti «autentici», una «manutenzione strutturale costante» e un interesse «reale».
  - **Lato tecnico a posto** (4/12): le 138 pagine della sitemap rispondono 200 senza reindirizzamenti, ads.txt e meta tag sono giusti, robots.txt permette tutto, una richiesta con lo user agent `Mediapartners-Google` riceve 200.
  - **Testo ripetuto** (sequenze di 5 parole del `<main>`, «proprie» se compaiono al massimo in 2 pagine): su 174.252 parole solo circa l'8% è proprio della pagina. Mediane: città 6%, regioni 5%, scioperi 13%, settori 21%, home 11%. I sette scioperi ENAV del 15/1/2027 hanno il 3-4%. Le pagine scritte a mano (come funziona, rimborsi, note legali) sono sopra il 90%, ma sono poche. Per una revisione che guarda un campione di pagine, il sito sembra la copia del calendario del Ministero ripetuta 116 volte.
  - **Le norme che c'entrano** (pagine ufficiali lette il 4/12): «Sites that copy and republish content from other sites without adding any original content or value», «creating multiple pages or sites with content taken from other sources», annunci vietati su schermate «with embedded or copied content from others without additional commentary, curation, or otherwise adding value». Nuova revisione dalla pagina Siti, «usually takes a few days»; nessuna attesa obbligatoria.
  - **Racconti di altri siti nel 2026:** lo stesso testo arriva anche a siti con strumenti veri. Un gioco con articoli aggiunti apposta è stato rifiutato sei volte. Aggiungere testo non garantisce niente: contano anche età e traffico.
  - **Calendario:** dal 19/12/2026 al 9/1/2027 non c'è nessuno sciopero in programma, per la franchigia di treni e aerei, quindi il traffico calerà. Ripartono il 10/1, con l'ENAV il 15/1.
  - **Proposta al titolare** (4/12, in attesa del sì): niente nuova revisione subito, ma verso fine gennaio 2027, con il sito vicino ai tre mesi e il traffico degli scioperi di dicembre e gennaio. Nel frattempo: guide originali con fonti (feste e franchigie, treni, aerei, bus e metro, sciopero generale), pagine dei mesi («Scioperi di dicembre 2026»…), meno testo ripetuto in città e regioni e una frase in home che dica che cosa il sito aggiunge al calendario del Ministero.
  - **23 dicembre 2026:** il titolare ha chiesto di trovare una soluzione legata al sito. Risposta: lo storico e le novità (vedi «Storico e novità»), cioè dati che nessun altro pubblica, ricavati da noi e aggiornati da soli. Resta il consiglio di chiedere la revisione solo tra fine gennaio e inizio febbraio 2027. Nessuno può garantire l'approvazione.

### Licenza del codice
- **Decisione:** nessun file di licenza, e `"license": "UNLICENSED"` in `package.json`.
- **Perché:** scegliere se e come far riutilizzare il codice è una decisione del proprietario. Senza licenza, il codice pubblico si può leggere ma non riutilizzare. Il font incluso ha la sua licenza OFL in `assets/fonts/OFL.txt`, copiata accanto ai file serviti.

## Lezioni dalla revisione di sicurezza (11 novembre 2026)

### Un dato valido per la validazione può comunque rompere la build
- **Lezione:** un settore chiamato `constructor` trovava le proprietà ereditate degli oggetti JavaScript; un anno «0100» produceva una data ISO a 3 cifre; un carattere U+FFFF faceva fallire il disegno dell'immagine. Erano dati accettati dall'aggiornamento e salvati nel repository, che poi bloccavano ogni build per tutta la durata della conservazione (fino a mesi).
- **Decisione:**
  - cercare chiavi che vengono dalla fonte solo con `Object.hasOwn`;
  - limitare gli anni al periodo 2000-2100;
  - togliere i caratteri non ammessi in XML;
  - soprattutto, **provare la costruzione in memoria prima di salvare** (`scripts/lib/prova-costruzione.mjs`) con gli stessi moduli della build: se un dato non diventa una pagina, un calendario e un'anteprima, non entra nel repository.
- **Perché:** la cosa peggiore per un sito che deve andare avanti da solo è un blocco che serve uno sviluppatore per sbloccarlo.

### Limiti di crescita
- **Decisione:**
  - al massimo 500 scioperi nella pagina;
  - rifiutato un aumento oltre 150 e oltre il triplo degli scioperi validi;
  - al massimo 100 nuovi per aggiornamento e 1.500 in archivio.
  - L'interruttore manuale `accetta_variazione` del workflow (prima `accetta_calo`) vale sia per i cali sia per gli aumenti.
- **Perché:** un feed manipolato poteva aggiungere migliaia di scioperi finti, superare il limite di 20.000 file di Cloudflare e restare in archivio per mesi.

### Analisi in tempo lineare
- **Lezione:** espressioni regolari con gruppi pigri sull'intero feed (per gli `<item>`, le tabelle e il titolo) diventano lentissime su input costruiti apposta: un titolo da 7 KB richiedeva minuti.
- **Decisione:** blocchi estratti con `indexOf` (`scripts/lib/mit.mjs`, `scripts/lib/cgsse.mjs`), tag tolti con un'espressione lineare, regex del titolo solo su titoli fino a 400 caratteri, limiti di 2 MB per la pagina e di 12.000 caratteri per riga. Le prove misurano i tempi.

### Niente testo della fonte nelle segnalazioni
- **Decisione:** i messaggi di validazione dicono campo e posizione, non il valore. `senzaIndirizzi()` toglie link ed email. Nella issue il messaggio va in un blocco di codice.
- **Perché:** una segnalazione arriva al proprietario come email dal suo stesso repository: un link ingannevole lì sarebbe molto credibile.

## Lezioni tecniche

- **Mai la versione nel parametro `?v=` per CSS e JavaScript (2 dicembre 2026).** Durante il cambio di versione su Cloudflare Pages una richiesta del file nuovo è arrivata alla versione vecchia, che ignora il parametro: ha risposto con il `date.js` vecchio e Cloudflare l'ha tenuto in cache per un anno sotto l'indirizzo nuovo, ma solo per le richieste con l'intestazione `Origin` (i moduli JavaScript), quindi `curl` vedeva il file giusto e il browser no. «Posso partire?» restava fermo su «Sto controllando…». Ora le pagine usano `/r/<versione>/` (la versione vecchia risponde «non trovato», che non resta in cache) e `FORMATO_RISORSE` in `scripts/build.mjs` va cambiato se cambia il modo in cui la build riscrive questi file. Per controllare dal vivo: `curl` con e senza `-H 'Origin: https://fermitutti.com'`, o un browser vero.
- **Caratteri speciali nei comandi.** Scrivendo file da riga di comando, alcune sequenze di escape per i separatori di riga Unicode sono diventate caratteri veri e hanno rotto due espressioni regolari. Anche una barra rovesciata si è persa: l'escape del punto e virgola nei calendari è diventato un semplice `;`, e il test era sbagliato allo stesso modo. Ora i caratteri delicati si costruiscono con `String.fromCharCode` (per esempio `BARRA` in `scripts/lib/ics.mjs`), e una prova controlla il risultato finale nei file generati.
- **Barre rovesciate doppie.** Verificato di nuovo l'11 novembre 2026: nei comandi una doppia barra rovesciata arriva nel file come barra singola, mentre una barra singola resta. Nelle prove, i testi letterali dentro le espressioni regolari si costruiscono con `letterale()` di `test/dominio.mjs`.
- **Siti con certificati incompleti.** `www.mit.gov.it`, `cgsse.it` e `trenitaliatper.it` non inviano il certificato intermedio. Non si disattiva mai la verifica TLS: si usano la Wayback Machine o l'intermedio scaricato dall'indirizzo AIA del certificato.
- **Statistiche di Cloudflare e politica di sicurezza.** Lo script di Cloudflare Web Analytics viene da un altro dominio. Se si accendono le statistiche, la build aggiunge solo quei due indirizzi alla CSP e toglie Trusted Types (`intestazioniPerConfigurazione` in `scripts/build.mjs`).
- **Cloudflare e `_headers`.** La documentazione non dice cosa succede se la stessa regola toglie e reimposta un'intestazione. Per questo il widget non lo fa, e una prova lo controlla.
- **Strumenti non eseguibili qui.** `actionlint` non è stato eseguito: scaricare ed eseguire un programma esterno non era permesso in questa sessione. Al suo posto c'è `test/workflow.test.mjs`.

## Stato alla consegna (11 novembre 2026)

- 293 prove superate, comprese quelle nate dalla revisione di sicurezza indipendente.
- Build: 349 file, 127 pagine nella sitemap.
- Lighthouse mobile: 100 in tutte le categorie su home, pagina di sciopero e pagina di città.
- Dati reali scaricati l'11/11/2026: 30 scioperi.
- Prova con fonte guasta sui dati reali: i dati sono rimasti identici, stessa impronta prima e dopo.
- Sito pubblicato su `fermitutti.com` con Cloudflare Pages l'11 novembre 2026. Nome ed email del titolare nelle variabili di Cloudflare. Aggiornamento dei dati dal computer in Italia, sorveglianza da GitHub.

## Sicurezza

Nessun sito è invulnerabile. Questo è costruito in modo da eliminare per costruzione intere classi di attacchi e da chiudere le altre. Qui trovi cosa è stato fatto, come è stato verificato e quali rischi restano.


### 1. Superficie minima

- **Solo file statici, con un'eccezione.** Nessun server, nessun database. Non ci sono pagine di accesso da forzare né dati da rubare sul server. L'unico codice che gira quando qualcuno visita il sito è `functions/api/stato.js`, solo su `/api/stato`, approvato dal proprietario il 12 novembre 2026 per mostrare l'ora dell'ultimo controllo ogni 30 minuti. Non legge niente della richiesta, non ha segreti, non scrive nulla e restituisce soltanto tre date validate, prese da un file pubblico del repository. Le regole di `_headers` non valgono per le funzioni: le intestazioni di sicurezza le imposta la funzione stessa.
- **Nessun modulo che invia dati, nessun account, nessun dato personale raccolto.** La città scelta e il tema restano nel browser (`localStorage`). Le domande all'assistente non escono dal dispositivo.
- **Nessun cookie e nessun tracciamento.** Le statistiche di Cloudflare sono spente; si possono accendere solo in modo esplicito, vedi `DEPLOY.md`.
- **Nessuno script, font o foglio di stile da siti esterni.** Il font usato per le immagini di anteprima è incluso nel repository (licenza OFL) e serve solo durante la build.
- **Una sola dipendenza nel sito**, `@resvg/resvg-wasm`, che disegna le immagini di anteprima durante la build e non arriva mai ai visitatori. Le altre due, `ical.js` e `puppeteer-core`, servono solo per le prove.

### 2. I dati della fonte non sono fidati

Il calendario del Ministero viene trattato come un dato che potrebbe essere manipolato.

- **Lettura** (`scripts/lib/mit.mjs`, `scripts/lib/pulizia.mjs`, `scripts/aggiorna.mjs`).
  - La pagina viene rifiutata se non ha la tabella attesa, se supera 2 MB o se ha più di cinque pagine da 100 righe; la pagina vera pesa circa 80 KB.
  - Il download segue i reindirizzamenti solo verso lo stesso sito ed è interrotto oltre il limite anche senza `Content-Length`.
  - Vengono tolti i tag, i caratteri di controllo, quelli invisibili o che cambiano la direzione del testo e quelli vietati in XML (come U+FFFF).
  - L'analisi ha tempo lineare: i blocchi si cercano con `indexOf` e non con espressioni regolari che possono diventare lentissime. Un titolo più lungo di 400 caratteri viene rifiutato prima di analizzarlo.
- **Validazione rigorosa** (`scripts/lib/valida.mjs`).
  - Rifiuta l'aggiornamento se mancano campi obbligatori o se un codice non ha il formato del Ministero.
  - Rifiuta date impossibili o incoerenti, campi troppo lunghi e codici duplicati.
  - Rifiuta la pagina se **un qualsiasi campo contiene markup o link `javascript:`**: il Ministero non li usa mai.
  - Rifiuta la pagina se troppi settori sono sconosciuti, segno che il formato è cambiato.
  - Rifiuta la pagina se il numero di scioperi crolla a meno della metà, se cresce in modo anomalo (oltre 150 e oltre il triplo di quelli validi), se supera 500 elementi o se in un solo aggiornamento arrivano più di 100 scioperi nuovi. L'archivio non può superare 1.500 scioperi. Chi gestisce il sito può accettare a mano un calo o un aumento reale.
  - I settori si confrontano con `Object.hasOwn`: un settore chiamato `constructor` o `toString` diventa «altro settore» e non rompe nulla.
  - Gli anni fuori dall'intervallo 2000-2100 non sono date valide; le date di proclamazione e ricezione strane vengono ignorate, con un avviso.
  - I messaggi d'errore non riportano i valori della fonte, e indirizzi web ed email vengono tolti: un testo ostile non può arrivare come link cliccabile nelle segnalazioni inviate al proprietario.
- **Prova di costruzione prima del salvataggio** (`scripts/lib/prova-costruzione.mjs`). Prima di salvare i dati nuovi, lo script di aggiornamento genera in memoria, per ogni sciopero, la pagina, il calendario e l'immagine di anteprima. Se qualcosa non riesce, non salva nulla. Così un singolo dato strano non può fermare la build per mesi.
- **Se qualcosa non torna non si pubblica nulla.** Restano gli ultimi dati validi, il sito mostra un avviso onesto e su GitHub si apre una segnalazione che ti arriva per email.
- **Escape per ogni contesto.**
  - HTML e attributi: `e()` in `scripts/lib/html.mjs`.
  - Link: `urlSicuro()` accetta solo percorsi interni, `https:`, `webcal:` e `mailto:`. I link non vengono **mai** presi dai dati del Ministero.
  - JSON nei dati strutturati: `jsonPerScript()` impedisce di chiudere il tag `</script>`.
  - Testo dei calendari: escape RFC 5545 di barre rovesciate, punti e virgola, virgole e ritorni a capo, righe ripiegate a 75 byte. Una prova controlla che nei calendari generati non resti nessun `;` o `,` senza escape.
- **Nel browser** il codice non usa mai `innerHTML`, `eval` o simili: solo `createElement` e `textContent`. Lo garantisce anche il browser stesso, grazie a **Trusted Types** nella politica di sicurezza: un'eventuale scrittura di HTML da testo verrebbe bloccata.
- **Difesa in profondità alla build.** Anche se dati malevoli arrivassero nell'archivio, sia l'aggiornamento sia la build rifiutano campi con `<` o `>`, indirizzi di pagina, settori, date e orari non validi e stati sconosciuti (`scripts/lib/valida-archivio.mjs`). Un'immagine di anteprima che non si riesce a disegnare viene sostituita da quella generica.

### 3. Intestazioni HTTP (`src/_headers`)

- **Content-Security-Policy**: `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'none'`, `upgrade-insecure-requests`, `require-trusted-types-for 'script'`, `trusted-types 'none'`. Nessun `'unsafe-inline'` e nessun `'unsafe-eval'`; nel sito non ci sono script né stili in linea.
- **Strict-Transport-Security**: 2 anni con `includeSubDomains`. Il `preload` è lasciato fuori di proposito: va aggiunto solo dopo aver visto che tutto funziona in HTTPS (passo 17 di `DEPLOY.md`).
- **Altre intestazioni:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (contro il clickjacking), `Referrer-Policy: strict-origin-when-cross-origin`, una `Permissions-Policy` che spegne fotocamera, microfono, posizione, pagamenti e simili, e `Cross-Origin-Opener-Policy: same-origin`.
- **Unica eccezione: il widget** (`/widget/*`), che deve potersi incorporare in altri siti.
  - Per quel percorso si tolgono solo `Content-Security-Policy` e `X-Frame-Options`.
  - La pagina del widget porta la sua politica in un tag `<meta>`: `default-src 'none'`, nessuno script.
  - `frame-ancestors` non si può mettere in un `<meta>`, quindi l'incorporamento resta permesso.
  - Nessuna regola toglie e reimposta la stessa intestazione, un caso che la documentazione di Cloudflare non chiarisce.
  - Anche la pagina 404 ha una politica di sicurezza nel `<meta>`: sotto `/widget/` Cloudflare potrebbe servirla con le intestazioni del widget.
- **Nessun redirect aperto.** Il sito non ha pagine che reindirizzano verso indirizzi presi dalla richiesta. Il parametro `?d=` dell'assistente riempie solo il campo della domanda. L'unico reindirizzamento (`www` verso il dominio principale) è fisso e configurato in Cloudflare.

### 4. Catena di fornitura

- Versioni esatte e lockfile (`package-lock.json`). Si installa con `npm ci --ignore-scripts`, così nessuna dipendenza esegue codice durante l'installazione. La build di Cloudflare installa solo la dipendenza che le serve (`--omit=dev`): un solo pacchetto, senza dipendenze a cascata. Il file `.npmrc` imposta `ignore-scripts=true` anche per chi usa `npm install`.
- `npm audit`: 0 vulnerabilità alla consegna. Il workflow «Verifica» blocca se ce ne sono di gravità alta o critica.
  - Il 1/12/2026 sera «Verifica» si è fermato per `ws` 8.22.2, gravità alta (GHSA-37g9-w4hg-h9qr, memoria esaurita con i pong automatici). È una dipendenza di `puppeteer-core`, che serve solo alle prove in locale e non entra nel sito. L'ho aggiornato a 8.23.1 con `npm audit fix`: è uscito il 27/11, pubblicato dal manutentore storico, e l'integrità coincide con quella del registro npm.
- **Dependabot** propone ogni settimana gli aggiornamenti di npm e delle azioni GitHub (`.github/dependabot.yml`). Propone una nuova versione solo 7 giorni dopo la sua uscita (`cooldown`): una versione compromessa di solito viene scoperta e ritirata prima. Gli aggiornamenti di sicurezza arrivano subito.

### 5. GitHub Actions

- Tutte le azioni sono **bloccate al commit SHA completo** (`actions/checkout` v7.0.1, `actions/setup-node` v7.1.0); Dependabot le aggiorna.
- `permissions: {}` come impostazione predefinita, e ogni lavoro chiede solo i permessi che usa.
- **Il lavoro che può scrivere nel repository esegue solo `scripts/aggiorna.mjs`**, che usa Node.js e **nessuna** dipendenza esterna.
  - Le dipendenze npm girano solo nel lavoro di prova, che può solo leggere.
  - Le segnalazioni le apre un terzo lavoro che ha solo il permesso sulle issue.
- `persist-credentials: false` in ogni checkout. Il token si usa una sola volta, per il push, passato in un'intestazione: non resta nella configurazione di git. Anche la sua versione codificata viene mascherata nei registri (`::add-mask::`).
- Nessun `pull_request_target` e nessun `workflow_run`. Timeout su ogni lavoro. `concurrency` per evitare esecuzioni sovrapposte.
- **Nessuna espressione `${{ }}` dentro gli script**: tutti i valori passano da variabili d'ambiente, contro l'iniezione di comandi. Il testo dei messaggi d'errore viene ripulito (niente indirizzi, solo caratteri sicuri, al massimo 900) e nella segnalazione finisce dentro un blocco di codice, dove non diventa un link.
- In `DEPLOY.md` (passo 6) c'è anche come richiedere l'approvazione per i workflow proposti da sconosciuti e l'avvertenza di non unire mai le loro proposte.
- Queste regole sono controllate automaticamente da `test/workflow.test.mjs`.
- In `DEPLOY.md` (passo 6) ci sono le istruzioni per la protezione del ramo principale, il secret scanning, la push protection, Dependabot e CodeQL.

### 6. Dominio e DNS

Istruzioni in `DEPLOY.md`, passi 2 e 7-13 (il 16 per Google Search Console). Il dominio `fermitutti.com` è registrato su Cloudflare, nello stesso account del sito: verifica dell'email del titolare, blocco contro i trasferimenti, rinnovo automatico, DNSSEC con il record DS inviato da Cloudflare al registro, record CAA (solo le autorità di Cloudflare), nessun record orfano, DMARC `p=reject`, un solo reindirizzamento da `www` e da `pages.dev` al dominio principale, solo HTTPS e TLS minimo 1.2.

Per la posta ci sono due configurazioni corrette. Nella prima il dominio non usa email: SPF `v=spf1 -all` e MX nullo. Nella seconda riceve soltanto, con l'inoltro gratuito di Cloudflare (Email Routing) dall'indirizzo di contatto alla casella del titolare: i record MX, SPF e DKIM li crea Cloudflare. In tutti e due i casi nessuno può mandare email credibili a nome del dominio.

Il controllo automatico è `npm run verifica-online -- fermitutti.com`, oppure il workflow «Controllo online» su GitHub. Riconosce da solo quale delle due configurazioni di posta è in uso. Controlla anche che Cloudflare non inserisca script nelle pagine (offuscamento delle email, Rocket Loader), che la politica di sicurezza bloccherebbe.

### 7. Account

La verifica in due passaggi su email, GitHub e Cloudflare, che è anche il registrar del dominio, è il **primo passo** di `DEPLOY.md`, con i codici di recupero su carta. Cloudflare riceve accesso solo al repository del sito.

### 8. security.txt

`/.well-known/security.txt` (RFC 9116) viene rigenerato a ogni build con una scadenza a 180 giorni. Siccome il sito si ricostruisce ogni giorno, la scadenza non passa mai. Il contatto arriva dalla variabile `TITOLARE_EMAIL` di Cloudflare Pages oppure da `config/sito.mjs`. Un valore con un a capo o che non è un indirizzo email ferma la build, così nessuno può aggiungere righe al file attraverso quella variabile.

### 9. Aggiornamento dal computer in Italia

Il server del Ministero accetta solo connessioni dall'Italia, quindi i dati li legge un computer in Italia con un timer di systemd dell'utente (`scripts/aggiorna-italia.sh`). Le regole:

- **Codice fisso.** Il timer esegue una copia del codice presa dall'ultimo commit locale al momento dell'installazione, con le sole dipendenze bloccate della build. Il codice che arriva da GitHub non viene mai eseguito sul computer. Chi riuscisse a modificare il repository non potrebbe quindi far girare niente lì.
- **Solo i dati.** Nella copia del repository usata dal timer cambiano e si inviano soltanto `data/scioperi.json`, `data/stato.json` e, una volta al giorno, lo storico (`data/storico.csv` e `data/revoche.csv`), con la firma «Fermi Tutti», più l'etichetta `stato` con l'ora dell'ultimo controllo. L'etichetta si invia solo dopo che i dati, se andavano pubblicati, sono arrivati su GitHub. Prima di inviare si costruisce il sito per prova. I dati che arrivano da GitHub passano dagli stessi controlli dell'archivio.
- **Rete di casa.** Se GitHub non risponde lo script si ferma senza toccare niente, così un guasto della rete di casa non viene scambiato per un guasto della fonte.
- **Chiave SSH.** Il timer usa la chiave SSH già presente sul computer. Chi entrasse nel computer potrebbe usarla per modificare il repository: il computer va tenuto aggiornato e protetto come ogni dispositivo personale.
- **Sorveglianza.** GitHub controlla lo stato pubblicato: il controllo è programmato ogni due ore, ma GitHub ne esegue di solito 2 o 3 al giorno. Se da più di 9 ore non arriva una verifica riuscita, il sito mostra l'avviso ai visitatori e il proprietario riceve una segnalazione, quindi con qualche ora di ritardo in più rispetto al previsto. Indipendentemente da GitHub, il browser dei visitatori mostra l'avviso «dati non aggiornati» dopo 8 ore senza pubblicazioni. Il sito quindi non può restare fermo in silenzio.

### Come è stato verificato

| Verifica | Risultato |
|---|---|
| `npm test`: 293 prove su parser, validazione, archivio, aggiornamento, calendari, sicurezza, build, workflow, assistente e casi trovati dalla revisione | 293 superate |
| Dati malevoli nel feed: tag `<script>`, `<img onerror>`, link `javascript:`, markup nel titolo, `DOCTYPE`/`ENTITY`, CRLF, caratteri di direzione e invisibili, campi da 20.000 caratteri, reindirizzamento verso un altro sito, centinaia di scioperi finti | Rifiutati, oppure ripuliti nel caso di CRLF e unicode strano; i dati restano intatti |
| Dati che superano la validazione ma rompevano la build: settore `constructor` o `toString`, anno 0100 o 0999, caratteri U+FFFF e U+FDD0 | Ripuliti; aggiornamento e build completa con le immagini riescono |
| Input costruiti per rallentare l'analisi: titolo da 20 KB, 150.000 `<item>` non chiusi, 300.000 `<` | Analizzati in pochi millisecondi |
| Fonte guasta (12 scenari, anche sui dati reali): errore 500, nessuna risposta, pagina HTML, feed vuoto, campi mancanti, date impossibili, calo improvviso | Nessuna pubblicazione di dati sbagliati; la prima segnalazione viene pubblicata, le successive no |
| Calendari validati con la libreria `ical.js` e controlli puntuali (CRLF, righe di al massimo 75 byte, UTF-8 integro, una sola `VEVENT` anche con testo che prova a iniettarne un'altra) | Tutti validi |
| Chromium senza finestra, a 360 px e a 1280 px, tema chiaro e scuro, con le intestazioni reali applicate da un server locale | Nessun errore in console, nessuna violazione della CSP o di Trusted Types, nessuno scorrimento orizzontale |
| Lighthouse 13.6, modalità mobile, su home, pagina di sciopero e pagina di città | 100 in prestazioni, accessibilità, buone pratiche e SEO |
| `npm audit` | 0 vulnerabilità |
| Revisione di sicurezza indipendente (un secondo agente con contesto pulito) | Vedi la sezione qui sotto |

### Revisione indipendente: esito

Un secondo agente, con contesto pulito, ha rivisto tutto il repository rispetto a questa lista e ha provato concretamente ogni sospetto. **Nessun problema di gravità alta**: nessun XSS, nessuna iniezione nei workflow, nessuna fuga del token, nessuna falla nella catena di fornitura. Tutti i problemi trovati sono stati corretti e coperti da prove (`test/revisione.test.mjs`).

| Gravità | Problema trovato | Correzione |
|---|---|---|
| Media | Dati che superavano la validazione ma facevano fallire la build per mesi: settore `constructor`, anno 0100, carattere U+FFFF | `Object.hasOwn`, anni 2000-2100, caratteri non XML tolti, archivio validato e prova di costruzione **prima** del salvataggio, immagini con ripiego |
| Media | Nessun limite alla crescita dell'archivio: un feed manipolato poteva superare i 20.000 file di Cloudflare | Massimo 500 elementi, crescita anomala rifiutata, massimo 100 nuovi per aggiornamento e 1.500 in archivio |
| Bassa | Espressioni regolari lente su input ostili (fino a minuti) | Analisi con `indexOf`, titolo lungo rifiutato prima, limiti di 1 e 2 MB |
| Bassa | Nei calendari il punto e virgola non veniva escapato | Corretto, con una prova su tutti i calendari generati |
| Bassa | Testo della fonte poteva arrivare come link cliccabile nelle segnalazioni | Niente valori nei messaggi, indirizzi tolti, blocco di codice |
| Bassa | Il filtro dei link nel browser accettava `//dominio` | Corretto e condiviso in `src/js/filtri.mjs`, con prove |
| Bassa | Server di prova locale: richiesta malformata lo chiudeva, percorsi con `\` su Windows, nessun controllo dell'host | Corretti tutti, con prove |
| Bassa | Pagina 404 sotto `/widget/` senza politica di sicurezza | Politica nel `<meta>` della 404 e controllo in `verifica-online` |
| Bassa | Token codificato non mascherato nei registri | `::add-mask::` |
| Bassa | Si poteva pubblicare con i segnaposto in `security.txt`; un vecchio `security.txt` inutilizzato | Su Cloudflare la build si ferma se restano segnaposto; file tolto |

Dubbi sulla guida, tutti accolti in `DEPLOY.md`: spegnere le funzioni di Cloudflare che modificano le pagine, approvazione dei workflow proposti da sconosciuti, `gh auth logout` dopo il push, reindirizzamento di `pages.dev`, controllo su hstspreload.org prima del preload, `cooldown` di Dependabot. Il dubbio sulla protezione del trasferimento dei `.it` non vale più: il dominio è un `.com` registrato su Cloudflare, bloccato contro i trasferimenti.

### Rischi che restano

- **Account.** Il rischio più grande: chi entra nel tuo account GitHub, Cloudflare o nella tua email può cambiare il sito o prendersi il dominio. La verifica in due passaggi e i codici di recupero su carta lo riducono molto.
- **Fonte manipolata in modo «plausibile».** Se qualcuno alterasse il sito del Ministero con dati credibili (date e testi normali), il sito li pubblicherebbe, perché non c'è modo di distinguerli da quelli veri. Il danno resta comunque limitato a testo mostrato come testo: nessuno script e nessun link possono passare.
- **Fonte manipolata per fermare il sito.** Chi controllasse il feed potrebbe mandare dati che il sito rifiuta. Il sito resterebbe allora fermo agli ultimi dati validi, con un avviso visibile e una segnalazione per te. Non può però far pubblicare dati che rompono il sito, né riempire l'archivio.
- **Il Ministero non dichiara le revoche.** Uno sciopero che sparisce prima di iniziare viene mostrato come «revocato», ma potrebbe anche essere stato tolto per errore. La spiegazione è sempre visibile e invita a verificare con l'azienda.
- **Workflow su GitHub.** «Verifica», «Controllo online» e l'aggiornamento sono girati su GitHub l'11 novembre 2026: la verifica è verde, l'aggiornamento ha scoperto che il Ministero blocca le connessioni dall'estero. `actionlint`, lo strumento di verifica dei workflow, non è stato eseguito: scaricarlo ed eseguirlo non era permesso in questa sessione. Al suo posto c'è `test/workflow.test.mjs`.
- **Il computer in Italia può restare spento.** Finché è spento i dati non si aggiornano. Dopo 9 ore senza una verifica riuscita il sito lo dice ai visitatori e il proprietario riceve una segnalazione. Per un aggiornamento sempre attivo serve un dispositivo sempre acceso in Italia, per esempio un Raspberry Pi, con lo stesso script.
- **Il comportamento di Cloudflare con `_headers`** è stato riprodotto in locale seguendo la documentazione. Dopo il lancio, il workflow «Controllo online» verifica le intestazioni reali, anche quelle del widget.
- **Funzioni di Cloudflare che modificano le pagine** (offuscamento delle email, Rocket Loader, Bot Fight Mode): se restano accese, inseriscono script che la politica di sicurezza blocca. Non è un rischio per la sicurezza, ma alcune parti potrebbero non funzionare. `DEPLOY.md` dice di spegnerle e il controllo online lo verifica.
- **Dipendenze di terzi.** Una dipendenza compromessa potrebbe alterare la build. Il rischio è ridotto da versioni bloccate, `--ignore-scripts`, un solo pacchetto nella build, nessuna dipendenza nel lavoro con permesso di scrittura, 7 giorni di attesa per le nuove versioni e revisione delle proposte di Dependabot. Ma non è nullo.
- **Calendari iscritti.** Google Calendar può mostrare una revoca con molte ore di ritardo. Il sito lo dice chiaramente e invita a controllare il giorno prima.
- **HSTS preload** non è attivo finché non lo attivi tu (passo 17).
