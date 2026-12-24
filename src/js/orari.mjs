// Gli orari di uno sciopero mezzo per mezzo, in parole, a partire dalle finestre lette dal testo ufficiale
// (campo `finestre` degli oggetti compatti, vedi scripts/lib/finestre.mjs). Condiviso tra build e browser, senza DOM.
// Serve dove il testo del Ministero è più difficile da leggere: negli scioperi generali e di più settori ogni mezzo ha
// orari suoi («AEREO: DALLE 00.00 ALLE 23.59; FERROVIARIO DALLE 21.00 DEL 3/12 …; TPL: MODALITA' TERRITORIALI»).
// Regola di sempre: un orario si scrive solo se il testo lo dice; altrimenti si dice che non è indicato.
import { differenzaGiorni, giornoSettimana, NOMI_GIORNI, NOMI_GIORNI_EN } from './date.mjs';
import { giorniFinestra, finestreDelGiorno } from './filtri.mjs';

const NOMI = {
  it: { treni: 'treni', 'bus-metro': 'bus e metro', aerei: 'aerei', traghetti: 'traghetti', taxi: 'taxi', ncc: 'NCC' },
  en: { treni: 'trains', 'bus-metro': 'buses and metro', aerei: 'flights', traghetti: 'ferries', taxi: 'taxis', ncc: 'private hire' },
};
const ORDINE = ['treni', 'bus-metro', 'aerei', 'traghetti', 'taxi', 'ncc'];

/** 'HH:MM' -> '21:00' senza lo zero iniziale («9:00»). */
function ora(hhmm) {
  const [h, m] = String(hhmm).split(':');
  return `${Number(h)}:${m}`;
}

/** «giovedì 3» */
function giornoCorto(g, lingua) {
  const nomi = lingua === 'en' ? NOMI_GIORNI_EN : NOMI_GIORNI;
  return `${nomi[giornoSettimana(g)]} ${Number(g.slice(8))}`;
}

/** Una finestra in parole: «dalle 21:00 di giovedì 3 alle 21:00 di venerdì 4», «tutto il giorno», «orari non comunicati». */
export function testoFinestra(f, lingua = 'it') {
  const en = lingua === 'en';
  if (!f) return '';
  if (f.tipo === 'orario') {
    const gDal = f.dal.slice(0, 10), gAl = f.al.slice(0, 10);
    const oDal = ora(f.dal.slice(11)), oAl = ora(f.al.slice(11));
    const mezzanotte = f.al.slice(11) === '00:00' && differenzaGiorni(gDal, gAl) === 1;
    if (gDal === gAl || mezzanotte) {
      if (oDal === '0:00' && mezzanotte) return en ? 'all day' : 'tutto il giorno';
      return en ? `from ${oDal} to ${mezzanotte ? 'midnight' : oAl}` : `dalle ${oDal} alle ${mezzanotte ? 'mezzanotte' : oAl}`;
    }
    return en ? `from ${oDal} on ${giornoCorto(gDal, lingua)} to ${oAl} on ${giornoCorto(gAl, lingua)}`
      : `dalle ${oDal} di ${giornoCorto(gDal, lingua)} alle ${oAl} di ${giornoCorto(gAl, lingua)}`;
  }
  if (f.tipo === 'giornata') {
    if (f.dal === f.al) return en ? 'all day' : 'tutto il giorno';
    return en ? `all day from ${giornoCorto(f.dal, lingua)} to ${giornoCorto(f.al, lingua)}` : `tutto il giorno da ${giornoCorto(f.dal, lingua)} a ${giornoCorto(f.al, lingua)}`;
  }
  if (f.motivo === 'territoriali') {
    if (f.intera) return en ? 'all day, with the guaranteed hours of each company' : 'tutto il giorno, con le fasce garantite di ogni azienda';
    return en ? 'hours set by each company' : 'orari decisi da ogni azienda';
  }
  if (f.motivo === 'non comunicate') return en ? 'hours not announced' : 'orari non comunicati';
  return en ? 'hours not stated' : 'orari non indicati';
}

/**
 * Gli orari mezzo per mezzo: [{ mezzi: 'Treni', testo: 'dalle 21:00 di giovedì 3 alle 21:00 di venerdì 4' }, …].
 * I mezzi con lo stesso orario stanno insieme («Treni e aerei»). Se i mezzi non scioperano tutti negli stessi giorni, il
 * giorno sta davanti all'orario («mercoledì 20, tutto il giorno»). Vuoto se non tocca i mezzi di chi viaggia.
 */
export function orariMezzi(finestre, lingua = 'it') {
  const nomi = NOMI[lingua] || NOMI.it;
  const giorniDiversi = new Set(Object.values(finestre || {}).map((f) => giorniFinestra(f).join())).size > 1;
  const voci = [];
  for (const k of ORDINE) {
    const f = finestre && finestre[k];
    if (!f) continue;
    const [dal, al] = giorniFinestra(f);
    const testo = `${giorniDiversi && dal === al ? `${giornoCorto(dal, lingua)}, ` : ''}${testoFinestra(f, lingua)}`;
    const uguale = voci.find((v) => v.testo === testo);
    if (uguale) uguale.settori.push(k); else voci.push({ settori: [k], testo });
  }
  const e = lingua === 'en' ? ' and ' : ' e ';
  return voci.map((v) => {
    const n = v.settori.map((x) => nomi[x]);
    const mezzi = n.length > 1 ? `${n.slice(0, -1).join(', ')}${e}${n[n.length - 1]}` : n[0];
    return { mezzi: mezzi[0].toUpperCase() + mezzi.slice(1), testo: v.testo };
  });
}

/** Vero se conviene mostrare gli orari mezzo per mezzo al posto del testo ufficiale: scioperi generali e di più settori. */
export function orariPerMezzo(s) {
  return (s.settore === 'generale' || s.settore === 'piu-settori') && !s.esclude_trasporti && !s.orario
    && Boolean(s.finestre) && Object.keys(s.finestre).length > 0;
}

/** I mezzi fermi in un giorno per uno o più scioperi, in parole: «treni, aerei, bus e metro» («bus e metro» in fondo). */
export function mezziDelGiorno(scioperi, giorno) {
  const mezzi = new Set();
  const altri = new Set();
  for (const s of scioperi) {
    const toccati = finestreDelGiorno(s, giorno);
    for (const [k] of toccati) mezzi.add(k);
    if (!toccati.length) altri.add(s.aeroporto ? NOMI.it.aerei : s.titolo.replace(/ in tutta Italia$/, '').toLowerCase());
  }
  return [...['treni', 'aerei', 'traghetti', 'taxi', 'ncc', 'bus-metro'].filter((k) => mezzi.has(k)).map((k) => NOMI.it[k]), ...altri].join(', ');
}
