// Validazione rigorosa dei dati letti dal calendario del Ministero. Una riga sbagliata si salta (nella pagina vera ce n'è una
// del 2017 che «finisce» nel 2107); se le righe sbagliate sono troppe, o se un campo contiene del markup, non si pubblica nulla.
import { readFileSync } from 'node:fs';
import { daItaliana, differenzaGiorni } from './date.mjs';

const settori = JSON.parse(readFileSync(new URL('../../data/settori.json', import.meta.url), 'utf8'));

export const LIMITI = {
  titolo: 400, modalita: 700, categoria: 500, sindacati: 500, note: 700,
  settore: 80, rilevanza: 40, regione: 60, provincia: 60, inizio: 12, fine: 12, proclamazione: 12, ricezione: 20,
};
export const RILEVANZE = ['Nazionale', 'Interregionale', 'Regionale', 'Territoriale', 'Provinciale', 'Locale', 'Aziendale', 'Da definire'];
const OBBLIGATORI = ['inizio', 'fine', 'settore', 'rilevanza', 'regione', 'provincia'];
const DURATA_MASSIMA_GIORNI = 60;
const ORIZZONTE_GIORNI = 400;
export const MINIMO_PER_CONTROLLO_CALO = 6;
// Il calendario reale contiene 30-40 scioperi: oltre questi numeri il formato è cambiato o la fonte è manipolata.
export const MASSIMO_ELEMENTI = 500;
export const CRESCITA_MINIMA_SOSPETTA = 150;
/** Quante righe sbagliate si possono saltare prima di pensare che sia cambiato il formato: tre, o una su dieci. */
export const righeSaltabili = (totale) => Math.max(3, Math.floor(totale * 0.1));

function taglia(s, n = 60) {
  s = String(s ?? '');
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

const settoreNoto = (nome) => Object.hasOwn(settori, nome) && !String(nome).startsWith('_');

/** Data accessoria (proclamazione, ricezione): valida solo se entro 2 anni da oggi, altrimenti si scarta. */
function dataAccessoria(testo, oggi) {
  const d = testo ? daItaliana(String(testo).slice(0, 10)) : null;
  if (!d || !oggi) return d;
  return Math.abs(differenzaGiorni(oggi, d)) <= 730 ? d : null;
}

/** «08/12/2026 13:47» -> «13:47», null se l'ora non c'è o non è valida. */
function oraRicezione(testo) {
  const m = /^\d{1,2}\/\d{1,2}\/\d{4} (\d{2}):(\d{2})\b/.exec(String(testo ?? ''));
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1]}:${m[2]}` : null;
}

/** Il motivo per cui una riga non si può usare, senza i valori della fonte; null se va bene. */
function difettoRiga(c, inizio, fine, oggi) {
  for (const k of OBBLIGATORI) if (!c[k]) return `manca il campo ${k}`;
  for (const [k, lim] of Object.entries(LIMITI)) if (typeof c[k] === 'string' && c[k].length > lim) return `campo ${k} troppo lungo (${c[k].length} caratteri)`;
  if (!inizio) return 'data di inizio non valida';
  if (!fine) return 'data di fine non valida';
  if (fine < inizio) return `la fine (${fine}) precede l'inizio (${inizio})`;
  if (differenzaGiorni(inizio, fine) > DURATA_MASSIMA_GIORNI) return `durata anomala (${differenzaGiorni(inizio, fine)} giorni)`;
  if (oggi && differenzaGiorni(oggi, inizio) > ORIZZONTE_GIORNI) return `inizio troppo lontano nel futuro (${inizio})`;
  return null;
}

/**
 * Valida le righe del calendario del Ministero. I messaggi non riportano i valori della fonte (solo campo e posizione),
 * così un testo ostile non può finire nelle segnalazioni inviate al proprietario.
 * @param {Array} elementi - righe { campi, sospetti } di analizzaPaginaMit; id è facoltativo (lo dà assegnaCodici)
 * @param {object} opzioni - { oggi: 'YYYY-MM-DD', attesiMinimi: scioperi ancora validi nell'archivio,
 *   inProgramma: (riga) => false per quelle scritte come revocate: molte insieme possono capitare, quasi tutte no,
 *   accettaVariazione: true per saltare i controlli su calo e crescita improvvisi (dopo un controllo a mano) }
 * @returns {{ ok: boolean, errori: string[], avvisi: string[], record: object[], scartate: object[] }} scartate: i dati delle
 *   righe saltate, per riconoscere quelle di uno sciopero già noto (assegnaCodici)
 */
export function validaElementi(elementi, opzioni = {}) {
  const { oggi = null, attesiMinimi = null, inProgramma = () => true, accettaVariazione = false } = opzioni;
  const errori = [], avvisi = [], record = [], scartate = [];
  const esito = () => ({ ok: errori.length === 0, errori, avvisi, record, scartate });
  if (!Array.isArray(elementi) || elementi.length === 0) {
    errori.push('il calendario non contiene nessuno sciopero');
    return esito();
  }
  if (elementi.length > MASSIMO_ELEMENTI) {
    errori.push(`il calendario contiene troppi scioperi (${elementi.length})`);
    return esito();
  }
  let sconosciuti = 0;
  elementi.forEach((el, i) => {
    const dove = `riga ${i + 1}`;
    const c = el.campi || {};
    const ostili = [...new Set([...(el.sospetti || []), ...Object.keys(c).filter((k) => typeof c[k] === 'string' && /[<>]/.test(c[k]))])];
    if (ostili.length) { errori.push(`${dove}: markup o link non attesi nei campi ${ostili.join(', ')}`); return; }
    const inizio = daItaliana(c.inizio), fine = daItaliana(c.fine);
    // Righe di anni fa rimaste nel calendario per una data sbagliata: sempre le stesse, quindi senza avvisi.
    if (oggi && inizio && differenzaGiorni(inizio, oggi) > ORIZZONTE_GIORNI) return;
    const proclamazione = dataAccessoria(c.proclamazione, oggi);
    const ricezione = dataAccessoria(c.ricezione, oggi);
    const dati = {
      id: el.id ?? null, inizio, fine,
      settore: c.settore, rilevanza: c.rilevanza, regione: c.regione, provincia: c.provincia,
      modalita: c.modalita || '', sindacati: c.sindacati || '', categoria: c.categoria || '', note: c.note || '',
      proclamazione, ricezione, ora_ricezione: ricezione ? oraRicezione(c.ricezione) : null, stato: c.stato || '',
    };
    const difetto = difettoRiga(c, inizio, fine, oggi);
    if (difetto) { avvisi.push(`${dove}: saltata, ${difetto}`); scartate.push({ ...dati, difetto }); return; }
    if (c.proclamazione && !proclamazione) avvisi.push(`${dove}: data di proclamazione non leggibile, ignorata`);
    if (c.ricezione && !ricezione) avvisi.push(`${dove}: data di ricezione non leggibile, ignorata`);
    if (!settoreNoto(c.settore)) { sconosciuti++; avvisi.push(`${dove}: settore sconosciuto "${taglia(c.settore, 40)}"`); }
    if (!RILEVANZE.includes(c.rilevanza)) avvisi.push(`${dove}: rilevanza sconosciuta "${taglia(c.rilevanza, 40)}"`);
    if (!c.modalita) avvisi.push(`${dove}: modalità assente`);
    record.push(dati);
  });
  if (errori.length) return esito();
  if (scartate.length > righeSaltabili(elementi.length)) errori.push(`troppe righe non valide (${scartate.length} su ${elementi.length}): il formato è cambiato? La prima: ${scartate[0].difetto}`);
  if (record.length === 0) errori.push('il calendario non contiene nessuno sciopero valido');
  if (sconosciuti > 0 && sconosciuti > record.length * 0.3) errori.push(`troppi settori sconosciuti (${sconosciuti} su ${record.length}): il formato è cambiato?`);
  const controllaCalo = !accettaVariazione && attesiMinimi != null && attesiMinimi >= MINIMO_PER_CONTROLLO_CALO;
  const validi = record.filter(inProgramma).length;
  if (controllaCalo && validi < Math.ceil(attesiMinimi * 0.2)) {
    errori.push(`quasi tutti gli scioperi risultano revocati: ${validi} in programma nel calendario contro ${attesiMinimi} ancora validi nell'archivio`);
  }
  if (controllaCalo && record.length < Math.ceil(attesiMinimi * 0.5)) {
    errori.push(`numero di scioperi crollato: ${record.length} nel calendario contro ${attesiMinimi} ancora validi nell'archivio`);
  }
  if (!accettaVariazione && record.length > Math.max(CRESCITA_MINIMA_SOSPETTA, 3 * (attesiMinimi || 0))) {
    errori.push(`numero di scioperi cresciuto in modo anomalo: ${record.length} nel calendario contro ${attesiMinimi || 0} ancora validi nell'archivio`);
  }
  return esito();
}
