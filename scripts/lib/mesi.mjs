// Gli scioperi mese per mese («Scioperi di dicembre 2026»): quali mesi hanno una pagina, quali scioperi ci vanno, il
// riassunto del mese scritto dai dati. Senza rete né file: le pagine sono in scripts/lib/pagine.mjs (paginaMese).
// Perché: «scioperi dicembre» è una delle ricerche più comuni sugli scioperi, e ogni mese ha scioperi diversi: è una
// pagina con un contenuto suo, non una copia delle altre. Prove in test/mesi.test.mjs.
import { NOMI_MESI, aggiungiGiorni, giornoSettimana, NOMI_GIORNI, dataBreve } from './date.mjs';
import { attivo, ordinaScioperi, perPasseggeri } from '../../src/js/filtri.mjs';
export { slugMese } from '../../src/js/date.mjs';
import { franchigiaDel } from '../../src/js/viaggio.mjs';

/** '2026-12' -> 'dicembre 2026'. */
export function nomeMese(mese) {
  return `${NOMI_MESI[Number(mese.slice(5, 7)) - 1]} ${mese.slice(0, 4)}`;
}

/** Il mese dopo: '2026-12' -> '2027-01'. */
export function meseDopo(mese) {
  const a = Number(mese.slice(0, 4)), m = Number(mese.slice(5, 7));
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

/** Il mese prima: '2027-01' -> '2026-12'. */
export function mesePrima(mese) {
  const a = Number(mese.slice(0, 4)), m = Number(mese.slice(5, 7));
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
}

const primoGiorno = (mese) => `${mese}-01`;
const ultimoGiorno = (mese) => aggiungiGiorni(primoGiorno(meseDopo(mese)), -1);

/** Gli scioperi che toccano il mese (anche revocati e rinviati: la pagina lo dice), in ordine. */
export function scioperiDelMese(compatti, mese) {
  const dal = primoGiorno(mese), al = ultimoGiorno(mese);
  return ordinaScioperi(compatti.filter((s) => s.da <= al && s.a >= dal));
}

/**
 * I mesi con una pagina: quello in corso e i successivi fino all'ultimo con uno sciopero in calendario (almeno il mese
 * dopo, perché è quello che si cerca negli ultimi giorni del mese). Il mese prima resta raggiungibile, fuori dagli indici.
 * @returns {{ indicizzati: string[], passato: string }} mesi 'AAAA-MM'
 */
export function mesiDelSito(compatti, oggi) {
  const corrente = oggi.slice(0, 7);
  let ultimo = meseDopo(corrente);
  for (const s of compatti) if (attivo(s) && s.a.slice(0, 7) > ultimo) ultimo = s.a.slice(0, 7);
  const indicizzati = [];
  for (let m = corrente; m <= ultimo && indicizzati.length < 13; m = meseDopo(m)) indicizzati.push(m);
  return { indicizzati, passato: mesePrima(corrente) };
}

/** Cosa mostra la pagina di un mese, per sapere quando segnalarla ai motori (vedi scripts/lib/indexnow.mjs). */
export function firmaMese(compatti, mese) {
  return JSON.stringify(scioperiDelMese(compatti, mese).map((s) => `${s.id}:${s.stato}:${s.inizio}`));
}

/** Il giorno sotto cui va uno sciopero nella pagina del mese: il suo inizio, o il primo del mese se è cominciato prima. */
export function giornoNelMese(s, mese) {
  return s.inizio < primoGiorno(mese) ? primoGiorno(mese) : s.inizio;
}

/** Uno sciopero locale: di una città, di una regione o di un aeroporto solo (che il Ministero può segnare di tutta Italia). */
const locale = (s) => s.zona !== 'nazionale' || Boolean(s.aeroporto);

/** Nomi senza ripetizioni e in ordine alfabetico: «Bari, Genova e Palermo». */
function inOrdine(nomi) {
  const unici = [...new Set(nomi)].sort((a, b) => a.localeCompare(b, 'it'));
  return unici.length > 1 ? `${unici.slice(0, -1).join(', ')} e ${unici[unici.length - 1]}` : unici[0];
}

/** I giorni degli scioperi nazionali per chi viaggia: «venerdì 4 (sciopero generale), lunedì 14 (aerei) e …», o ''. */
function giorniNazionali(passeggeri, mese) {
  const perGiorno = new Map();
  for (const s of passeggeri.filter((x) => !locale(x))) {
    const g = giornoNelMese(s, mese);
    if (!perGiorno.has(g)) perGiorno.set(g, new Set());
    perGiorno.get(g).add(minuscola(s.titolo).replace(/ in tutta Italia$/, ''));
  }
  const giorni = [...perGiorno.keys()].sort().map((g) => `${giornoCorto(g)} (${[...perGiorno.get(g)].join(', ')})`);
  return giorni.length > 1 ? `${giorni.slice(0, -1).join(', ')} e ${giorni[giorni.length - 1]}` : (giorni[0] || '');
}

/** La descrizione per i motori: prima i giorni degli scioperi nazionali, poi quanti sono quelli locali. */
export function descrizioneMese(lista, mese) {
  const nome = nomeMese(mese);
  const passeggeri = lista.filter(attivo).filter(perPasseggeri);
  const giorni = giorniNazionali(passeggeri, mese);
  const locali = passeggeri.filter(locale).length;
  const pezzi = [];
  if (giorni) pezzi.push(`in tutta Italia ${giorni}`);
  if (locali) pezzi.push(locali === 1 ? 'uno sciopero locale' : `${locali} scioperi locali`);
  if (!pezzi.length) return `Scioperi di ${nome}: per ora nessuno sciopero dei trasporti in calendario. La pagina si aggiorna da sola dai dati ufficiali del Ministero.`;
  return `Scioperi di ${nome}: ${pezzi.join('; ')}. Treni, aerei, bus e metro giorno per giorno, dai dati ufficiali del Ministero.`;
}

/** «venerdì 4» */
function giornoCorto(g) {
  return `${NOMI_GIORNI[giornoSettimana(g)]} ${Number(g.slice(8))}`;
}

const minuscola = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);

/**
 * Il riassunto del mese in poche frasi, tutto dai dati: quanti scioperi, i giorni degli scioperi nazionali per chi
 * viaggia, le città con scioperi locali, i revocati, i periodi senza scioperi (franchigie ufficiali) che cadono nel mese.
 * @param {Array} lista - scioperi del mese (scioperiDelMese)
 * @param {Array} franchigie - voci di data/franchigie.json
 * @returns {string[]} frasi
 */
export function riassuntoMese(lista, mese, oggi, franchigieMese = []) {
  const nome = nomeMese(mese);
  const attivi = lista.filter(attivo);
  const revocati = lista.filter((s) => s.stato === 'revocato' || s.stato === 'rimosso');
  const frasi = [];
  if (!attivi.length) {
    frasi.push(`Per ora a ${nome} non c'è nessuno sciopero dei trasporti nel calendario ufficiale.`);
  } else {
    const passeggeri = attivi.filter(perPasseggeri);
    const altri = attivi.length - passeggeri.length;
    frasi.push(`A ${nome} il calendario ufficiale ha ${attivi.length === 1 ? 'uno sciopero' : `${attivi.length} scioperi`} dei trasporti${altri ? ` (${altri === 1 ? 'uno riguarda' : `${altri} riguardano`} solo le merci, i servizi in appalto o altri settori che di norma non fermano chi viaggia)` : ''}.`);
    const giorni = giorniNazionali(passeggeri, mese);
    if (giorni) frasi.push(`In tutta Italia: ${giorni}.`);
    const locali = passeggeri.filter(locale);
    const luoghi = locali.filter((s) => !s.aeroporto).map((s) => s.titolo.replace(/^.*? (?:a|ad|in) /, ''));
    if (luoghi.length) frasi.push(`Scioperi locali o regionali: ${inOrdine(luoghi)}.`);
    const aeroporti = locali.filter((s) => s.aeroporto).flatMap((s) => s.aeroporto.nomi);
    if (aeroporti.length) frasi.push(`Scioperi di singoli aeroporti: ${inOrdine(aeroporti)}.`);
  }
  if (revocati.length) frasi.push(`${revocati.length === 1 ? 'Uno sciopero risulta revocato' : `${revocati.length} scioperi risultano revocati`}: li trovi qui sotto, segnati.`);
  // Franchigie ufficiali che cadono nel mese (treni e aerei): giorni in cui le regole del settore non permettono scioperi.
  for (const f of franchigieMese) {
    const settori = f.settori.map((x) => NOMI_FRANCHIGIA[x] || x);
    frasi.push(`Dal ${dataBreve(f.dal)} ${f.dal.slice(0, 4)} al ${dataBreve(f.al)} ${f.al.slice(0, 4)} le regole ufficiali non permettono scioperi ${settori.length > 1 ? `${settori.slice(0, -1).join(', ')} e ${settori[settori.length - 1]}` : settori[0]}: è un periodo di franchigia.`);
  }
  if (ultimoGiorno(mese) >= oggi) frasi.push('Uno sciopero dei trasporti va annunciato almeno 10 giorni prima: la pagina si aggiorna da sola quando ne arrivano di nuovi.');
  return frasi;
}

const NOMI_FRANCHIGIA = { treni: 'dei treni', aerei: 'degli aerei', 'bus-metro': 'di bus e metro', traghetti: 'dei traghetti' };

/**
 * I periodi di franchigia (data/franchigie.json, solo testi ufficiali letti e citati) che toccano il mese: i settori con
 * lo stesso periodo stanno insieme («dal 18 dicembre al 7 gennaio: treni e aerei»).
 * @returns {Array<{ settori: string[], dal: string, al: string, fonti: Array<{ titolo, url }> }>}
 */
export function franchigieDelMese(franchigie, mese) {
  const perPeriodo = new Map();
  for (let g = primoGiorno(mese); g <= ultimoGiorno(mese); g = aggiungiGiorni(g, 1)) {
    for (const settore of ['treni', 'aerei', 'bus-metro', 'traghetti']) {
      const f = franchigiaDel(franchigie, settore, g);
      if (!f) continue;
      const k = `${f.dal}|${f.al}`;
      if (!perPeriodo.has(k)) perPeriodo.set(k, { settori: [], dal: f.dal, al: f.al, fonti: [] });
      const p = perPeriodo.get(k);
      if (!p.settori.includes(settore)) p.settori.push(settore);
      if (!p.fonti.some((x) => x.url === f.voce.fonte_url)) p.fonti.push({ titolo: f.voce.fonte_titolo, url: f.voce.fonte_url });
    }
  }
  return [...perPeriodo.values()].sort((a, b) => a.dal.localeCompare(b.dal));
}

export { primoGiorno, ultimoGiorno };
