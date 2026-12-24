// Calendario degli scioperi del Ministero delle Infrastrutture e dei Trasporti (scioperi.mit.gov.it): la fonte principale.
//
// Fino al 15 dicembre 2026 c'era un feed RSS con un codice per ogni sciopero. Poi il Ministero ha rifatto il sito: il vecchio
// indirizzo risponde 404 e il feed nuovo (/feed) non si può usare, perché contiene solo i 20 scioperi più vecchi e senza codici.
// La fonte giusta è la pagina https://scioperi.mit.gov.it/scioperi. Com'è fatta (verificato il 23 dicembre 2026):
// - una riga <tr> per sciopero, con tutti i dati negli attributi data-* (anche note, stato, regione e provincia);
// - con stato=all ci sono anche gli scioperi revocati, che il vecchio feed faceva soltanto sparire;
// - senza date elenca gli scioperi non ancora finiti, compresi quelli di più giorni già cominciati;
// - non c'è nessun codice: gli scioperi già noti si riconoscono dai loro dati (assegnaCodici);
// - c'è qualche riga sbagliata (una del 2017 che «finisce» nel 2107): si salta, non deve fermare le altre.
// Tutto ciò che arriva è NON fidato: stesse pulizie della Commissione di garanzia, e un campo con del markup blocca tutto.
import { pulisciTesto, contieneMarkup } from './pulizia.mjs';
import { parole } from './cgsse.mjs';
import { aggiungiGiorni } from './date.mjs';
import { CALENDARIO_MIT } from '../../src/js/viaggio.mjs';

/** La risposta del Ministero non è il calendario atteso (manutenzione, formato cambiato, elenco incompleto). */
export class ErroreMit extends Error {
  constructor(codice, messaggio) {
    super(messaggio);
    this.name = 'ErroreMit';
    this.codice = codice;
  }
}

export const MIT_CALENDARIO = CALENDARIO_MIT;
const RIGHE_PER_PAGINA = 100;
/** Oltre cinque pagine (500 scioperi) la fonte non è credibile: di norma ce ne sono 30 o 40, in una pagina sola. */
const MASSIMO_PAGINE = 5;
/** La pagina vera pesa circa 80 KB con 33 righe. */
const DIMENSIONE_MASSIMA = 2_000_000;
/** Una riga vera è sotto i 2000 caratteri: il limite tiene bassi i tempi anche con attributi mai chiusi. */
const LUNGHEZZA_MASSIMA_RIGA = 12_000;

// Dagli attributi data-* della riga ai nomi dei campi usati da validaElementi.
const ATTRIBUTI = {
  'data-inizio': 'inizio', 'data-fine': 'fine', 'data-sindacato': 'sindacati', 'data-settore': 'settore', 'data-categoria': 'categoria',
  'data-modalita': 'modalita', 'data-rilevanza': 'rilevanza', 'data-proclamazione': 'proclamazione', 'data-ricezione': 'ricezione',
  'data-note': 'note', 'data-stato': 'stato', 'data-regione': 'regione', 'data-provincia': 'provincia',
};

/**
 * Indirizzo di una pagina del calendario. L'ordine per data di ricezione (al minuto) tiene ferme le righe tra una pagina e l'altra.
 * periodo: { dal, al } per gli scioperi passati (scripts/aggiorna-storico.mjs); il Ministero dà solo quelli che stanno per intero
 * tra i due giorni.
 */
export function urlCalendarioMit(base = MIT_CALENDARIO, pagina = 1, periodo = null) {
  const u = new URL(base);
  u.searchParams.set('stato', 'all');
  u.searchParams.set('per_page', String(RIGHE_PER_PAGINA));
  u.searchParams.set('sort', 'dataRicezione');
  u.searchParams.set('direction', 'asc');
  if (periodo) { u.searchParams.set('dataInizio', periodo.dal); u.searchParams.set('dataFine', periodo.al); }
  if (pagina > 1) u.searchParams.set('page', String(pagina));
  return u.href;
}

/** Gli attributi del tag <tr> che comincia in `da`, oppure null se il tag non si chiude entro la lunghezza massima. */
function attributiDelTag(html, da) {
  const tag = html.slice(da, da + LUNGHEZZA_MASSIMA_RIGA);
  const re = /\s+([a-z][a-z0-9_-]{0,40})(?:="([^"]*)"|='([^']*)')?/iy;
  const attributi = new Map();
  let i = '<tr'.length;
  for (;;) {
    re.lastIndex = i;
    const m = re.exec(tag);
    if (!m) break;
    attributi.set(m[1].toLowerCase(), m[2] ?? m[3] ?? '');
    i = re.lastIndex;
  }
  return /^\s*>/.test(tag.slice(i, i + 200)) ? attributi : null;
}

/**
 * Legge una pagina del calendario: { aggiornatoAl, righe: [{ campi, sospetti }], totale, altrePagine }.
 * totale è il numero di scioperi scritto sotto la tabella (null se c'è una pagina sola); sospetti sono i campi con del markup.
 * Lancia ErroreMit se la pagina non è il calendario atteso.
 */
export function analizzaPaginaMit(html) {
  if (typeof html !== 'string') throw new ErroreMit('non-testo', 'la risposta non è testo');
  if (html.length > DIMENSIONE_MASSIMA) throw new ErroreMit('troppo-grande', `risposta troppo grande (${html.length} caratteri)`);
  const righe = [];
  for (let i = html.indexOf('<tr'); i >= 0; i = html.indexOf('<tr', i + 3)) {
    if (!/[\s>]/.test(html[i + 3] || '')) continue;
    const attributi = attributiDelTag(html, i);
    if (!attributi) {
      if (html.slice(i, i + LUNGHEZZA_MASSIMA_RIGA).includes('data-inizio')) throw new ErroreMit('formato', 'una riga della tabella del Ministero non si legge');
      continue;
    }
    if (!attributi.has('data-inizio')) continue;
    const campi = {}, sospetti = [];
    for (const [attributo, campo] of Object.entries(ATTRIBUTI)) {
      if (!attributi.has(attributo)) throw new ErroreMit('formato', `nella tabella del Ministero manca il dato "${campo}": il formato è cambiato?`);
      const grezzo = attributi.get(attributo);
      if (contieneMarkup(grezzo)) sospetti.push(campo);
      campi[campo] = pulisciTesto(grezzo);
    }
    righe.push({ campi, sospetti });
    if (righe.length > RIGHE_PER_PAGINA * MASSIMO_PAGINE) throw new ErroreMit('troppe-righe', 'troppe righe nella tabella del Ministero');
  }
  if (!righe.length && !/Nessuno sciopero trovato/i.test(html)) {
    throw new ErroreMit('formato', 'la pagina del Ministero non contiene la tabella degli scioperi attesa');
  }
  const data = /aggiornat[oa] alla data:\s{0,20}(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(html);
  const totale = /\b(?:of|di)\s{0,80}<span[^<>]{0,200}>\s{0,80}(\d{1,6})\s{0,80}<\/span>\s{0,80}(?:results|risultati)/i.exec(html);
  return { aggiornatoAl: data ? data[1] : null, righe, totale: totale ? Number(totale[1]) : null, altrePagine: /<a\s[^<>]{0,600}\brel="next"/i.test(html) };
}

/**
 * Legge tutto il calendario, una pagina dopo l'altra: { aggiornatoAl, righe, pagine }.
 * Se il numero di righe lette non è quello dichiarato (per esempio perché il Ministero ha aggiunto uno sciopero proprio in
 * quel momento) lancia un errore: chi chiama riprova, e un elenco incompleto non fa mai sembrare revocato uno sciopero.
 */
export async function leggiCalendarioMit({ base = MIT_CALENDARIO, scarica, periodo = null }) {
  const righe = [];
  let aggiornatoAl = null;
  for (let pagina = 1; ; pagina++) {
    if (pagina > MASSIMO_PAGINE) throw new ErroreMit('troppe-pagine', `il calendario del Ministero ha più di ${MASSIMO_PAGINE} pagine`);
    const p = analizzaPaginaMit(await scarica(urlCalendarioMit(base, pagina, periodo)));
    aggiornatoAl ??= p.aggiornatoAl;
    righe.push(...p.righe);
    if (p.altrePagine) continue;
    if (p.totale != null && p.totale !== righe.length) throw new ErroreMit('incompleto', `lette ${righe.length} righe del calendario del Ministero su ${p.totale}`);
    return { aggiornatoAl, righe, pagine: pagina };
  }
}

/**
 * Lo stato scritto dal Ministero: 'attivo', 'revocato' o null se non si riconosce. «Revocato» comprende, dice il Ministero,
 * anche sospensioni e rinvii. «Effettuato» e «In programma» non si distinguono: il Ministero lascia spesso «In programma»
 * anche gli scioperi già finiti, e se uno sciopero è concluso lo dicono le date.
 */
export function statoMit(testo) {
  const t = String(testo ?? '').toLowerCase();
  if (/^\s*(in programma|effettuat)/.test(t)) return 'attivo';
  if (/revoc|sospes|differi|annull|rinvia/.test(t)) return 'revocato';
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Codici. Il vecchio feed dava un numero a ogni sciopero (8619); la pagina nuova no. Gli scioperi già in archivio si
// riconoscono dai loro dati e tengono il loro codice, quindi anche la loro pagina, il loro evento nel calendario e la loro
// storia. A quelli nuovi si dà un codice fatto con il minuto in cui il Ministero li ha ricevuti: «m2612081347».

const RE_CODICE = /^m(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:-\d{1,2})?$/;
const testo = (x) => String(x ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
const luogo = (s) => `${testo(s.regione).replace(/^ITALIA$/, '')}|${testo(s.provincia).replace(/^TUTTE$/, '')}`;

/** Quanto si somigliano due testi, da 0 a 1: 1 se sono uguali, altrimenti la parte di parole che hanno in comune. */
function simile(a, b) {
  if (testo(a) === testo(b)) return 1;
  const pa = parole(a), pb = parole(b);
  if (!pa.size || !pb.size) return 0;
  let comuni = 0;
  for (const p of pa) if (pb.has(p)) comuni++;
  return Math.min(0.9, (2 * comuni) / (pa.size + pb.size));
}

/** Il minuto di ricezione scritto nel codice («m2612081347» -> «2026-12-08T13:47»), null per i vecchi codici numerici. */
function minutoDelCodice(id) {
  const m = RE_CODICE.exec(String(id));
  return m ? `20${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : null;
}
const minutoDellaRiga = (r) => (r.ricezione && r.ora_ricezione ? `${r.ricezione}T${r.ora_ricezione}` : null);

/**
 * Punteggio di somiglianza tra uno sciopero dell'archivio e una riga del Ministero, -1 se non possono essere lo stesso.
 * Con lo stesso giorno di inizio serve almeno un nome in comune (chi sciopera o sindacati) e la stessa data di ricezione o di
 * proclamazione, oppure testi identici: così due scioperi ENAV dello stesso giorno in due aeroporti restano due. Con un altro
 * giorno di inizio (una data cambiata) devono coincidere le date di ricezione e proclamazione, il settore e tutti i nomi.
 */
export function somiglianza(a, r) {
  const ricezione = Boolean(a.ricezione) && a.ricezione === r.ricezione;
  const proclamazione = Boolean(a.proclamazione) && a.proclamazione === r.proclamazione;
  const chi = simile(a.categoria, r.categoria), sindacati = simile(a.sindacati, r.sindacati);
  const settore = testo(a.settore) === testo(r.settore);
  const inizio = a.inizio === r.inizio;
  const nomiUguali = chi === 1 && sindacati === 1;
  if (inizio ? !((chi > 0 || sindacati > 0) && (ricezione || proclamazione || nomiUguali)) : !(ricezione && proclamazione && settore && nomiUguali)) return -1;
  const minuto = minutoDelCodice(a.id);
  return 4 * ricezione + 2 * proclamazione + 4 * inizio + (a.fine === r.fine) + 2 * settore + 2 * (luogo(a) === luogo(r))
    + 4 * chi + 3 * sindacati + 2 * (testo(a.modalita) === testo(r.modalita)) + 2 * (minuto != null && minuto === minutoDellaRiga(r))
    // A parità di tutto, prima gli scioperi ancora in calendario. Nota e rilevanza distinguono due righe quasi uguali: senza,
    // una revocata e una no si scambierebbero il codice, e quindi lo stato, a ogni lettura.
    + 0.5 * (a.rimosso_il == null) + 0.1 * (testo(a.note) === testo(r.note)) + 0.1 * (testo(a.rilevanza) === testo(r.rilevanza));
}

/** Abbinamento uno a uno dal punteggio più alto: Map(indice della riga -> sciopero). A parità conta l'ordine, mai il caso. */
function riconosci(candidati, righe) {
  const coppie = [];
  candidati.forEach((a, i) => righe.forEach((r, j) => {
    const p = somiglianza(a, r);
    if (p >= 0) coppie.push([p, i, j]);
  }));
  coppie.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]);
  const usati = new Set(), esito = new Map();
  for (const [, i, j] of coppie) {
    if (usati.has(i) || esito.has(j)) continue;
    usati.add(i);
    esito.set(j, candidati[i]);
  }
  return esito;
}

/** Codice per uno sciopero nuovo: il minuto di ricezione, con «-2», «-3»… se è già preso. */
function codiceNuovo(r, usati) {
  const giorno = (r.ricezione ?? r.proclamazione ?? r.inizio).replaceAll('-', '').slice(2);
  const base = `m${giorno}${(r.ora_ricezione ?? '00:00').replace(':', '')}`;
  let id = base;
  for (let n = 2; usati.has(id); n++) id = `${base}-${n}`;
  return id;
}

/**
 * Dà un codice a ogni riga letta: quello dell'archivio se lo sciopero è già noto, altrimenti uno nuovo.
 * @param {object[]} record - le righe valide (validaElementi)
 * @param {object[]} scartate - le righe saltate perché sbagliate: se assomigliano a uno sciopero noto, quello resta com'è
 * @param {object} archivio
 * @returns {{ record: object[], noti: Set<string>, tenuti: Set<string> }} noti: i codici che erano già nell'archivio;
 *   tenuti: gli scioperi dell'archivio da lasciare come sono, perché la loro riga oggi non si legge
 */
export function assegnaCodici(record, scartate, archivio, oggi) {
  const scioperi = archivio?.scioperi || [];
  // Anche quelli finiti da pochi giorni: intorno a mezzanotte il Ministero può elencare ancora uno sciopero di ieri.
  const candidati = scioperi.filter((s) => s.fonte !== 'cgsse' && (s.giorno_a ?? s.fine) >= aggiungiGiorni(oggi, -7));
  const ordinati = [...record].sort((a, b) => String(minutoDellaRiga(a) ?? '').localeCompare(String(minutoDellaRiga(b) ?? ''))
    || a.inizio.localeCompare(b.inizio) || testo(a.categoria).localeCompare(testo(b.categoria)) || testo(a.sindacati).localeCompare(testo(b.sindacati)));
  const riconosciuti = riconosci(candidati, ordinati);
  const usati = new Set(scioperi.map((s) => String(s.id)));
  const noti = new Set();
  const conCodice = ordinati.map((r, j) => {
    const s = riconosciuti.get(j);
    if (s) { noti.add(s.id); return { ...r, id: s.id }; }
    const id = codiceNuovo(r, usati);
    usati.add(id);
    return { ...r, id };
  });
  const tenuti = new Set([...riconosci(candidati.filter((s) => !noti.has(s.id) && s.rimosso_il == null), scartate).values()].map((s) => s.id));
  return { record: conCodice, noti, tenuti };
}
