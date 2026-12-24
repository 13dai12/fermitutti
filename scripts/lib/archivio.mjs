// L'archivio è il file data/scioperi.json: tutti gli scioperi visti, con stato, numero di sequenza (per i calendari)
// e storia delle modifiche.
// Il Ministero e la Commissione di garanzia scrivono quali scioperi sono revocati. A volte però uno sciopero sparisce e basta
// (il vecchio feed del Ministero faceva sempre così): allora lo stato si deduce, con prudenza, e lo si spiega all'utente.
import { differenzaGiorni } from './date.mjs';
import { abbina, profiloSciopero } from './cgsse.mjs';
import { normalizza } from './normalizza.mjs';

export const VERSIONE_ARCHIVIO = 1;
export const GIORNI_CONSERVAZIONE = 60;
// Campi ufficiali: se cambiano, è una modifica vera (va nella storia).
const CAMPI_UFFICIALI = ['inizio', 'fine', 'settore', 'rilevanza', 'regione', 'provincia', 'comune', 'modalita', 'sindacati', 'categoria', 'note'];
// Campi calcolati da noi: se cambiano (es. codice migliorato) si aggiornano i calendari, senza voce nella storia.
const CAMPI_DERIVATI = ['orario', 'giorno_da', 'giorno_a', 'coinvolti', 'esclusi', 'esclude_trasporti', 'settore_slug', 'zona_tipo', 'zona_nome', 'proclamazione', 'ricezione', 'fonte', 'cgsse_riga'];
/** Chi ha pubblicato lo sciopero, per i testi della storia. */
const DA_CHI = (s) => (s.fonte === 'cgsse' ? 'dalla Commissione di garanzia' : 'dal Ministero');
// Codici: un numero (vecchio feed del Ministero), «c» e un numero (Commissione), «m» e il minuto di ricezione, con «-2» se
// quel minuto era già preso (pagina nuova del Ministero, scripts/lib/mit.mjs). Si ordinano per numero.
const numero = (id) => +String(id).replace(/^[cm]/, '').replace(/-\d+$/, '');
/** Chi ha scritto che lo sciopero è revocato: 'mit', 'cgsse' (nell'archivio è true) o null se la revoca è dedotta. */
export const revocatoDa = (s) => (s.revoca_esplicita === 'mit' ? 'mit' : (s.revoca_esplicita ? 'cgsse' : null));

export function archivioVuoto() {
  return { versione: VERSIONE_ARCHIVIO, aggiornato_il: null, fonte: { url: null, aggiornato_al: null }, scioperi: [] };
}

function slugUnico(base, occupati) {
  if (!occupati.has(base)) return base;
  let n = 2;
  while (occupati.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

function ordina(scioperi) {
  return scioperi.sort((a, b) => a.inizio.localeCompare(b.inizio) || a.settore.localeCompare(b.settore) || (numero(a.id) - numero(b.id)) || String(a.id).localeCompare(String(b.id)));
}

const uguali = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const impronta = (s) => [s.settore, s.regione, s.provincia ?? '', s.categoria, s.sindacati].map((x) => String(x ?? '').toUpperCase().replace(/\s+/g, ' ').trim()).join('|');
/** Lo stesso sciopero scritto due volte dal Ministero: tutti i dati ufficiali uguali, anche le date di proclamazione e ricezione. */
const CAMPI_GEMELLI = [...CAMPI_UFFICIALI, 'proclamazione', 'ricezione'];
const gemelli = (a, b) => a.fonte !== 'cgsse' && b.fonte !== 'cgsse' && CAMPI_GEMELLI.every((k) => (a[k] ?? '') === (b[k] ?? ''));

function aggiungiStoria(s, voce) {
  s.storia.push(voce);
  if (s.storia.length > 20) s.storia = s.storia.slice(-20);
}

/**
 * Unisce i nuovi record (già normalizzati) con l'archivio precedente.
 * Opzioni per la fonte di riserva (vedi unisciRiserva):
 * - nonVisti: codici passati di nuovo così come erano, senza che la fonte li abbia mostrati (non si aggiorna visto_ultimo);
 * - motivoAssenza(s): per uno sciopero assente, { testo, da } da scrivere nella storia al posto del testo standard; «da»
 *   ('mit' o 'cgsse') vuol dire che la revoca è scritta da quella fonte, non dedotta.
 * - motivoRitorno(s): per uno sciopero ricomparso, il testo da scrivere nella storia al posto di quello standard.
 * @returns {{ archivio, diff: { aggiunti, modificati, rimossi, ripristinati, conclusi, rinviati }, urgente: boolean, cambiato: boolean }}
 */
export function unisci(precedente, nuovi, { adesso, oggi, fonte = {}, nonVisti = new Set(), motivoAssenza = () => null, motivoRitorno = () => null }) {
  const prima = precedente?.scioperi ? structuredClone(precedente.scioperi) : [];
  const perId = new Map(prima.map((s) => [s.id, s]));
  const occupati = new Set(prima.map((s) => s.slug));
  const diff = { aggiunti: [], modificati: [], rimossi: [], ripristinati: [], conclusi: [], rinviati: [] };
  const idNuovi = new Set();
  let derivatiCambiati = 0;

  for (const n of nuovi) {
    idNuovi.add(n.id);
    const { slug_base, ...dati } = n;
    const vecchio = perId.get(n.id);
    if (!vecchio) {
      const slug = slugUnico(slug_base, occupati);
      occupati.add(slug);
      perId.set(n.id, {
        ...dati, slug, stato: 'confermato', sequence: 0,
        visto_prima: adesso, visto_ultimo: adesso, modificato_il: adesso, rimosso_il: null, storia: [],
      });
      diff.aggiunti.push(n.id);
      continue;
    }
    if (!nonVisti.has(n.id)) vecchio.visto_ultimo = adesso;
    const cambi = CAMPI_UFFICIALI.filter((k) => (vecchio[k] ?? '') !== (n[k] ?? ''));
    const derivati = CAMPI_DERIVATI.filter((k) => !uguali(vecchio[k], n[k]));
    const eraRimosso = vecchio.rimosso_il != null;
    if (cambi.length === 0 && !eraRimosso) {
      if (derivati.length) {
        for (const k of derivati) vecchio[k] = n[k];
        vecchio.sequence += 1;
        vecchio.modificato_il = adesso;
        derivatiCambiati++;
      }
      continue;
    }
    const vecchioInizio = vecchio.inizio;
    Object.assign(vecchio, dati);
    // Gli orari che avevamo preso dalla Commissione valevano per il testo di prima: ora fa fede quello nuovo del Ministero.
    if (vecchio.cgsse?.modalita && ['inizio', 'fine', 'modalita'].some((k) => cambi.includes(k))) vecchio.cgsse = { ...vecchio.cgsse, modalita: '' };
    vecchio.sequence += 1;
    vecchio.modificato_il = adesso;
    if (eraRimosso) {
      vecchio.rimosso_il = null;
      vecchio.stato = 'confermato';
      delete vecchio.revoca_esplicita;
      aggiungiStoria(vecchio, { quando: adesso, tipo: 'ripristinato', testo: motivoRitorno(vecchio) || 'È ricomparso nel calendario ufficiale.' });
      if (vecchio.differito_a) {
        // Era dato per rinviato, ma è tornato: quello nuovo non lo sostituisce, sono due scioperi.
        const nuovo = prima.find((x) => x.slug === vecchio.differito_a && x.differito_da === vecchio.slug);
        delete vecchio.differito_a;
        if (nuovo) {
          delete nuovo.differito_da;
          delete nuovo.inizio_precedente;
          nuovo.sequence += 1;
          nuovo.modificato_il = adesso;
        }
      }
      diff.ripristinati.push(n.id);
    }
    if (vecchioInizio !== n.inizio) {
      vecchio.stato = 'differito';
      vecchio.inizio_precedente = vecchioInizio;
      aggiungiStoria(vecchio, { quando: adesso, tipo: 'differito', testo: `Data cambiata: dal ${vecchioInizio} al ${n.inizio}.` });
      diff.rinviati.push(n.id);
    } else if (cambi.length) {
      aggiungiStoria(vecchio, { quando: adesso, tipo: 'modificato', testo: `Aggiornati ${DA_CHI(vecchio)}: ${cambi.join(', ')}.` });
    }
    if (!eraRimosso || cambi.length) diff.modificati.push(n.id);
  }

  // Scioperi presenti prima e assenti ora.
  const appenaRevocati = [];
  for (const s of perId.values()) {
    if (idNuovi.has(s.id) || s.rimosso_il != null) continue;
    const motivo = motivoAssenza(s);
    if (motivo?.da && s.giorno_a >= oggi) {
      // Revoca scritta dalla fonte: vale anche durante lo sciopero.
      s.stato = 'revocato';
      s.revoca_esplicita = motivo.da === 'mit' ? 'mit' : true;
      s.rimosso_il = adesso;
      s.sequence += 1;
      s.modificato_il = adesso;
      aggiungiStoria(s, { quando: adesso, tipo: 'revocato', testo: motivo.testo });
      diff.rimossi.push(s.id);
      if (s.giorno_da > oggi) appenaRevocati.push(s);
    } else if (s.giorno_a < oggi) {
      // È passato: uscita naturale dall'elenco.
      s.rimosso_il = adesso;
      diff.conclusi.push(s.id);
    } else if (s.giorno_da > oggi) {
      // Sparito prima di cominciare: di norma è una revoca (o un rinvio).
      s.stato = 'revocato';
      s.rimosso_il = adesso;
      s.sequence += 1;
      s.modificato_il = adesso;
      aggiungiStoria(s, { quando: adesso, tipo: 'revocato', testo: motivo?.testo || 'Non è più presente nel calendario ufficiale del Ministero.' });
      diff.rimossi.push(s.id);
      appenaRevocati.push(s);
    } else {
      // Sparito durante i giorni dello sciopero: revoca dell'ultimo minuto o pulizia dell'elenco; non si può sapere.
      s.stato = 'rimosso';
      s.rimosso_il = adesso;
      s.sequence += 1;
      s.modificato_il = adesso;
      aggiungiStoria(s, { quando: adesso, tipo: 'rimosso', testo: s.fonte === 'cgsse' ? 'Tolto dal calendario della Commissione di garanzia durante i giorni dello sciopero.' : 'Tolto dal calendario ufficiale durante i giorni dello sciopero.' });
      diff.rimossi.push(s.id);
    }
  }

  // Rinvio con nuovo codice: uno sciopero sparisce e nello stesso aggiornamento ne compare uno identico (stesso settore,
  // zona, categoria e sindacati) con un'altra data. Si collega solo se l'abbinamento è unico.
  const aggiunti = diff.aggiunti.map((id) => perId.get(id));
  for (const vecchio of appenaRevocati) {
    // Di uno sciopero scritto due volte rimandano al nuovo tutte e due le copie.
    const libero = (n) => !n.differito_da || appenaRevocati.some((x) => x.slug === n.differito_da && gemelli(x, vecchio));
    const candidati = aggiunti.filter((n) => impronta(n) === impronta(vecchio) && n.inizio !== vecchio.inizio && libero(n));
    if (candidati.length !== 1) continue;
    const nuovo = candidati[0];
    vecchio.stato = 'differito';
    vecchio.differito_a = nuovo.slug;
    const chi = { mit: 'Il Ministero lo segna come revocato', cgsse: 'La Commissione di garanzia lo segna come revocato' }[revocatoDa(vecchio)]
      || (vecchio.fonte === 'cgsse' ? 'La Commissione di garanzia lo ha tolto' : 'Il Ministero lo ha tolto');
    vecchio.storia[vecchio.storia.length - 1] = { quando: adesso, tipo: 'differito', testo: `${chi} e ha pubblicato uno sciopero uguale per il ${nuovo.inizio}.` };
    nuovo.differito_da ??= vecchio.slug;
    nuovo.inizio_precedente = vecchio.inizio;
    diff.rinviati.push(vecchio.id);
  }

  // Pulizia: via gli scioperi conclusi da troppo tempo.
  const scioperi = ordina([...perId.values()].filter((s) => differenzaGiorni(s.giorno_a ?? s.fine, oggi) <= GIORNI_CONSERVAZIONE));

  const numeroModifiche = diff.aggiunti.length + diff.modificati.length + diff.rimossi.length + diff.ripristinati.length + diff.conclusi.length;
  const cambiato = numeroModifiche + derivatiCambiati > 0 || scioperi.length !== prima.length;
  const urgente = diff.rimossi.length > 0 || diff.ripristinati.length > 0 || diff.modificati.length > 0 || diff.rinviati.length > 0;
  const archivio = {
    versione: VERSIONE_ARCHIVIO,
    aggiornato_il: cambiato ? adesso : (precedente?.aggiornato_il ?? adesso),
    fonte: { url: fonte.url ?? precedente?.fonte?.url ?? null, aggiornato_al: fonte.aggiornato_al ?? precedente?.fonte?.aggiornato_al ?? null },
    scioperi,
  };
  return { archivio, diff, urgente, cambiato };
}

/**
 * Numero di scioperi dell'archivio che il calendario del Ministero dovrebbe ancora contenere (non passati e non già spariti).
 * Quelli che ha solo la Commissione di garanzia non contano.
 */
export function attesiNelFeed(archivio, oggi) {
  if (!archivio?.scioperi) return 0;
  return archivio.scioperi.filter((s) => s.rimosso_il == null && s.fonte !== 'cgsse' && !s.cgsse?.solo && (s.giorno_a ?? s.fine) >= oggi).length;
}

/** Stato da mostrare oggi: uno sciopero finito risulta "concluso" anche se il Ministero non l'ha ancora tolto. */
export function statoMostrato(s, oggi) {
  if (s.stato === 'confermato' && (s.giorno_a ?? s.fine) < oggi) return 'concluso';
  return s.stato;
}

/**
 * Uno sciopero dell'archivio nella forma dei record nuovi, per ripassarlo a unisci() senza averlo riletto dalla fonte. I dati
 * che calcoliamo noi (orari, giorni, settori) si ricavano di nuovo dal testo ufficiale: se la lettura migliora, vale anche per lui.
 */
export function comeNuovo(s) {
  const { slug, stato, sequence, visto_prima, visto_ultimo, modificato_il, rimosso_il, storia, inizio_precedente, differito_a, differito_da, revoca_esplicita, assente_dal, ...dati } = s;
  const letto = normalizza({ ...dati, provincia: dati.provincia ?? 'Tutte', coinvolti_fonte: dati.settore_slug === 'piu-settori' ? dati.coinvolti : undefined });
  return { ...dati, ...letto, slug_base: slug };
}

const TOLTO_DALLA_COMMISSIONE = 'Non è più presente nel calendario della Commissione di garanzia.';
/** Ore dopo le quali uno sciopero sparito dal calendario senza spiegazioni si considera tolto. */
export const ORE_ASSENZA = 24;

/** Vero se lo sciopero manca da più di `ore` ore: una sola lettura incompleta non deve cambiare lo stato. */
const assenteDaTroppo = (s, adesso, ore) => Boolean(s.assente_dal) && Date.parse(adesso) - Date.parse(s.assente_dal) > ore * 3600000;

/**
 * Salva l'ora della prima assenza nel campo assente_dal e la toglie a chi è ricomparso o non è più in calendario.
 * L'archivio si salva solo quando cambia, quindi per contare le ore visto_ultimo non basta.
 */
function segnaAssenze(esito, assenti, presenti, adesso) {
  let segnati = 0;
  for (const s of esito.archivio.scioperi) {
    if (assenti.has(s.id) && s.rimosso_il == null && !s.assente_dal) { s.assente_dal = adesso; segnati++; }
    else if (s.assente_dal && (presenti.has(s.id) || s.rimosso_il != null)) { delete s.assente_dal; segnati++; }
  }
  if (segnati) {
    esito.cambiato = true;
    esito.archivio.aggiornato_il = adesso;
  }
  return esito;
}

/**
 * Lo sciopero che decide lo stato di s: di norma s stesso. A volte però il Ministero scrive due volte lo stesso sciopero, uguale
 * in tutto, e poi toglie una delle due righe o ne segna revocata una sola. Finché l'altra è in programma lo sciopero c'è ancora:
 * la copia fa quello che fa lei. Successo il 24 novembre 2026: tolta la copia di uno sciopero del 17 dicembre, il sito la dava
 * per revocata. Nel dubbio sono due scioperi diversi: basta un dato ufficiale che cambia (gemelli).
 * @param {...{has}} letti - i codici letti oggi, da chi decide per primo: in programma, con la riga sbagliata (tenuti), revocati
 */
export function guidaDi(s, scioperi, ...letti) {
  if (letti[0].has(s.id)) return s;
  // Se oggi non si legge nessuna riga decide una copia ancora in calendario, meglio se la Commissione sa dire com'è finita.
  const copie = scioperi.filter((x) => gemelli(x, s))
    .sort((a, b) => (a.rimosso_il != null) - (b.rimosso_il != null) || Boolean(b.cgsse) - Boolean(a.cgsse));
  return letti.map((codici) => copie.find((x) => codici.has(x.id))).find(Boolean) ?? copie[0] ?? s;
}

/**
 * Aggiornamento dal calendario del Ministero.
 * - attivi sono gli scioperi in calendario, già normalizzati e con il loro codice (assegnaCodici).
 * - revocati: quelli che il Ministero, o la Commissione per i suoi, scrive come revocati.
 * - Uno sciopero che non c'è più ma non è scritto come revocato resta com'è per ORE_ASSENZA ore; se però nello stesso momento
 *   ne arriva uno uguale con un'altra data è un rinvio, e vale subito.
 * - Restano com'erano anche quelli di cui oggi non si legge la riga (tenuti) e quelli finiti ieri che per qualche settore
 *   continuano oggi: il Ministero li toglie dopo l'ultimo giorno ufficiale, ma non sono revocati.
 * - Di uno sciopero scritto due volte (guidaDi) la copia segue la riga rimasta: stessi dati, stesso stato, stessa attesa.
 * - commissione: che cosa ha risposto la Commissione, sempre per codice (chiediAllaCommissione).
 *   confermati (Map di { nodo, modalita }): il Ministero non li elenca, ma per lei sono in programma. Restano, o tornano, in
 *   calendario, con il suo numero nel campo cgsse e cgsse.solo. Un rinvio scritto dal Ministero vale di più.
 *   schede (Map di scioperi normalizzati): quelli che ha solo lei, riletti oggi. cancellati (Set): la loro scheda non c'è più.
 *   orari (Map di testi): gli orari che scrive lei per quelli che hanno tutti e due.
 *   senzaRisposta (Set): hanno il suo numero ma oggi non ha risposto, quindi non si conta l'assenza.
 * @param {Map<string, { testo: string, da: 'mit'|'cgsse' }>} revocati - per codice
 */
export function unisciMinistero(precedente, attivi, revocati, { adesso, oggi, fonte = {}, tenuti = new Set(), commissione = {}, oreAssenza = ORE_ASSENZA }) {
  const { confermati = new Map(), schede = new Map(), orari = new Map(), cancellati = new Set(), senzaRisposta = new Set() } = commissione;
  const { precedente: base, nuovi, nonVisti, assorbiti } = assorbiRiserva(structuredClone(precedente), attivi, oggi, { adesso, revocati, schede });
  const presenti = new Set(attivi.map((r) => r.id));
  const noti = new Set((base?.scioperi || []).map((s) => s.id));
  const arrivati = attivi.filter((r) => !noti.has(r.id));
  const stessiAltroGiorno = (s) => arrivati.filter((n) => impronta(n) === impronta(s) && n.inizio !== s.inizio).length;
  const assenti = new Set(), tolti = new Set(), guide = new Map();
  let numeri = 0;
  for (const s of base?.scioperi || []) {
    const guida = guidaDi(s, base.scioperi, presenti, tenuti, revocati);
    if (guida !== s && (s.giorno_a ?? s.fine) >= oggi) { guide.set(s, guida); continue; }
    if (cancellati.has(s.id) && s.rimosso_il == null) (assenteDaTroppo(s, adesso, oreAssenza) ? tolti : assenti).add(s.id);
    const conferma = confermati.get(s.id);
    if (conferma && (s.rimosso_il != null || stessiAltroGiorno(s) !== 1)) {
      if (!s.cgsse?.solo || s.cgsse.nodo !== conferma.nodo || s.cgsse.modalita !== conferma.modalita) { s.cgsse = { ...conferma, solo: true }; numeri++; }
      nuovi.push(comeNuovo(s));
      nonVisti.add(s.id);
      continue;
    }
    // Lo ha di nuovo anche il Ministero, oppure non lo ha più nemmeno la Commissione.
    if (s.cgsse?.solo && !senzaRisposta.has(s.id)) { delete s.cgsse.solo; numeri++; }
    if (s.cgsse && presenti.has(s.id) && orari.has(s.id) && orari.get(s.id) !== s.cgsse.modalita) { s.cgsse.modalita = orari.get(s.id); numeri++; }
    // Tolto perché la sua scheda non c'era più, ma ora c'è di nuovo.
    if (s.fonte === 'cgsse' && s.rimosso_il != null && schede.has(s.id)) nuovi.push(schede.get(s.id));
    if (s.fonte === 'cgsse' || s.rimosso_il != null || presenti.has(s.id) || revocati.has(s.id) || (s.giorno_a ?? s.fine) < oggi) continue;
    if (!tenuti.has(s.id) && s.fine >= oggi) {
      const attesa = senzaRisposta.has(s.id);
      if (stessiAltroGiorno(s) > 0 || (!attesa && assenteDaTroppo(s, adesso, oreAssenza))) continue;
      if (!attesa) assenti.add(s.id);
    }
    nuovi.push(comeNuovo(s));
    nonVisti.add(s.id);
  }
  // Le copie: gli stessi dati, lo stesso stato e la stessa attesa della riga rimasta. Una che risultava revocata torna in
  // calendario solo se quella è davvero in programma, non se è appena sparita anche lei.
  const seguono = new Set();
  for (const [s, guida] of guide) {
    // Vale lo stesso per quello che ne scrive la Commissione; un numero suo, diverso, però resta.
    const cgsse = !s.cgsse || s.cgsse.nodo === guida.cgsse?.nodo ? guida.cgsse : { ...s.cgsse, solo: guida.cgsse?.solo };
    if (!uguali(cgsse, s.cgsse)) { s.cgsse = { ...cgsse }; numeri++; }
    const rimasta = nuovi.find((n) => n.id === guida.id);
    if (!rimasta || (s.rimosso_il != null && assenti.has(guida.id))) continue;
    nuovi.push(comeNuovo({ ...s, ...Object.fromEntries(CAMPI_GEMELLI.map((k) => [k, rimasta[k]])) }));
    nonVisti.add(s.id);
    (assenti.has(guida.id) ? assenti : seguono).add(s.id);
  }
  const perCodice = new Map([...guide].map(([s, guida]) => [s.id, guida]));
  const decide = (s) => perCodice.get(s.id)?.id ?? s.id;
  const esito = unisci(base, nuovi.filter((n) => !tolti.has(n.id)), {
    adesso, oggi, fonte, nonVisti, motivoAssenza: (s) => revocati.get(decide(s)) ?? (tolti.has(s.id) ? { testo: TOLTO_DALLA_COMMISSIONE } : null),
    motivoRitorno: (s) => (confermati.has(decide(s)) ? 'Per la Commissione di garanzia è ancora in programma: non è revocato.'
      : (seguono.has(s.id) && perCodice.get(s.id).rimosso_il == null ? 'Il Ministero lo ha scritto due volte, e una delle due righe è in programma: non è revocato.'
        : (schede.has(s.id) ? 'È di nuovo nel calendario della Commissione di garanzia.' : null))),
  });
  if (assorbiti.size || numeri) {
    esito.cambiato = true;
    esito.archivio.aggiornato_il = adesso;
    esito.diff.modificati.push(...assorbiti);
  }
  return segnaAssenze(esito, assenti, new Set([...presenti, ...confermati.keys(), ...schede.keys(), ...seguono]), adesso);
}

/**
 * Aggiornamento dalla fonte di riserva (Commissione di garanzia), quando il Ministero non risponde.
 * - Gli scioperi presi dal Ministero restano come sono: la loro assenza dal calendario della Commissione non vuol dire niente
 *   (i due calendari non coincidono riga per riga). Cambiano solo se la Commissione li segna come revocati (revocati).
 * - recordCgsse sono gli scioperi della Commissione non abbinati a uno del Ministero, già normalizzati.
 * - Uno sciopero della Commissione che non compare più si considera tolto solo dopo ORE_ASSENZA ore.
 * @param {Map<string,string>} revocati - codice -> testo da scrivere nella storia
 */
export function unisciRiserva(precedente, recordCgsse, revocati, { adesso, oggi, fonte = {}, oreAssenza = ORE_ASSENZA }) {
  const presenti = new Set(recordCgsse.map((r) => r.id));
  const nuovi = [...recordCgsse];
  const nonVisti = new Set();
  const assenti = new Set();
  for (const s of precedente?.scioperi || []) {
    if (presenti.has(s.id) || s.rimosso_il != null || revocati.has(s.id)) continue;
    if ((s.giorno_a ?? s.fine) < oggi) continue;
    if (s.fonte === 'cgsse') {
      if (assenteDaTroppo(s, adesso, oreAssenza)) continue;
      assenti.add(s.id);
    }
    nuovi.push(comeNuovo(s));
    nonVisti.add(s.id);
  }
  const esito = unisci(precedente, nuovi, {
    adesso, oggi, fonte, nonVisti,
    motivoAssenza: (s) => (revocati.has(s.id)
      ? { testo: revocati.get(s.id), da: 'cgsse' }
      : (s.fonte === 'cgsse' ? { testo: TOLTO_DALLA_COMMISSIONE } : null)),
  });
  return segnaAssenze(esito, assenti, presenti, adesso);
}

/**
 * Quando il Ministero torna a rispondere: gli scioperi presi nel frattempo dalla Commissione che il Ministero ora pubblica
 * prendono il codice del Ministero (stesso indirizzo della pagina, niente doppioni); gli altri si ripassano così come sono,
 * finché non sono conclusi, perché la loro assenza dal calendario del Ministero non vuol dire che siano stati revocati (schede:
 * quelli riletti oggi dalla Commissione, al posto di quello che avevamo).
 * Di quelli assorbiti si conservano, nel campo cgsse, il numero e gli orari scritti dalla Commissione: spesso sono più
 * precisi («da inizio servizio alle 5.30, dalle 9.30 alle 17.00…» dove il Ministero scrive «24 ORE»).
 * @returns {{ precedente, nuovi, nonVisti, assorbiti }} da passare a unisci()
 */
export function assorbiRiserva(precedente, nuoviMit, oggi, { adesso = null, revocati = new Map(), schede = new Map() } = {}) {
  const scioperi = precedente?.scioperi || [];
  const riserva = scioperi.filter((s) => s.fonte === 'cgsse' && s.rimosso_il == null && !revocati.has(s.id) && (s.giorno_a ?? s.fine) >= oggi);
  if (riserva.length === 0) return { precedente, nuovi: [...nuoviMit], nonVisti: new Set(), assorbiti: new Set() };
  const noti = new Set(scioperi.map((s) => s.id));
  const candidati = nuoviMit.filter((n) => !noti.has(n.id));
  const adessoCe = (s) => schede.get(s.id) ?? s;
  const coppie = abbina(riserva.map((s) => profiloSciopero(adessoCe(s))), candidati.map(profiloSciopero));
  const copia = structuredClone(precedente);
  const perId = new Map(copia.scioperi.map((s) => [s.id, s]));
  const assorbiti = new Set();
  for (const [i, j] of coppie) {
    const s = perId.get(riserva[i].id);
    const n = candidati[j];
    const { slug_base, ...dati } = n;
    s.ics_uid = `mit-${s.id}`;
    s.cgsse = { nodo: s.id.slice(1), modalita: adessoCe(s).modalita };
    for (const k of ['fonte', 'cgsse_riga', 'comune', 'revoca_esplicita', 'assente_dal']) delete s[k];
    Object.assign(s, dati);
    s.sequence += 1;
    if (adesso) {
      s.modificato_il = adesso;
      aggiungiStoria(s, { quando: adesso, tipo: 'modificato', testo: 'Ora è anche nel calendario del Ministero, da cui prendiamo i dati ufficiali.' });
    }
    assorbiti.add(n.id);
  }
  const nuovi = [...nuoviMit];
  const nonVisti = new Set();
  riserva.forEach((s, i) => {
    if (coppie.has(i)) return;
    const riletto = schede.get(s.id);
    nuovi.push(riletto ?? comeNuovo(perId.get(s.id)));
    if (!riletto) nonVisti.add(s.id);
  });
  return { precedente: copia, nuovi, nonVisti, assorbiti };
}
