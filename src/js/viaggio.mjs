// «Posso partire?»: il controllo del viaggio e la giornata ora per ora, condivisi tra la build (HTML statico) e il browser.
// Dati: gli oggetti compatti degli scioperi con le finestre orarie per mezzo (campo `finestre`, scripts/lib/finestre.mjs),
// le fasce garantite ufficiali (come perAssistente in scripts/lib/fasce.mjs) e le franchigie ufficiali (data/franchigie.json).
// Regole: solo fatti presi dai dati, con la fonte. Le fasce lette nell'avviso di un'azienda valgono solo per lo sciopero di
// quell'avviso. Se l'orario di uno sciopero non è indicato lo si dice. Nessuna previsione sulle adesioni.
// Nessun accesso al DOM: il browser disegna i risultati con textContent (src/js/app.mjs). Prove: test/viaggio.test.mjs.
import { aggiungiGiorni, differenzaGiorni, festivo, giornoSettimana, pasqua, dataMedia, dataBreve, NOMI_GIORNI, NOMI_GIORNI_EN } from './date.mjs';
import { toccaZona, toccaSettore, attivoTra, stessaRegione, soloDiNome, inAltroAeroporto, daNominare, aeroportiInParole } from './filtri.mjs';

/** Mezzi del controllo del viaggio, con il settore del Ministero che li riguarda. */
export const MEZZI = [
  { id: 'treno', settore: 'treni' },
  { id: 'treno-lunga', settore: 'treni' },
  { id: 'bus-metro', settore: 'bus-metro' },
  { id: 'aereo', settore: 'aerei' },
  { id: 'nave', settore: 'traghetti' },
  { id: 'taxi', settore: 'taxi' },
];
const PER_ID = new Map(MEZZI.map((m) => [m.id, m]));
export function mezzoDa(id) { return PER_ID.get(id) || null; }

/** Legge 146/1990, art. 2, comma 5: il preavviso «non può essere inferiore a dieci giorni». */
export const PREAVVISO_GIORNI = 10;
export const LINK_LEGGE_146 = 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:1990-06-12;146';
/** Il calendario degli scioperi del Ministero (dal 23 dicembre 2026; il vecchio indirizzo, sotto /mit2/, risponde 404). */
export const CALENDARIO_MIT = 'https://scioperi.mit.gov.it/scioperi';
/** Punto 4.2.2.a della disciplina del trasporto ferroviario (Commissione di garanzia): i treni partiti prima dell'inizio. */
export const LINK_REGOLE_TRENI = 'https://cgsse.it/sites/default/files/2025-06/testo%20coordinato%20disciplina%20sciopero%20Ferrovie%20dello%20Stato_3.pdf';
export const LINK_TRENI_GARANTITI = 'https://www.trenitalia.com/it/informazioni/treni-garantiti-incasodisciopero.html';
export const LINK_ITALO = 'https://www.italotreno.com/';

// ---------- testi ----------

const NOMI = {
  it: {
    treno: { nome: 'Treno regionale', di: 'dei treni regionali', rischio: 'il treno può non partire o fermarsi prima della destinazione' },
    'treno-lunga': { nome: 'Frecce, Intercity o Italo', di: 'dei treni a lunga percorrenza', rischio: 'viaggiano solo i treni dell\'elenco dei treni garantiti' },
    'bus-metro': { nome: 'Bus, tram o metro', di: 'di bus, tram e metro', rischio: 'le corse possono saltare' },
    aereo: { nome: 'Aereo', di: 'degli aerei', rischio: 'il volo può essere cancellato' },
    nave: { nome: 'Traghetto o nave', di: 'di traghetti e navi', rischio: 'la corsa può saltare: per le isole restano i collegamenti essenziali, chiedi alla compagnia' },
    taxi: { nome: 'Taxi', di: 'dei taxi', rischio: 'può essere difficile trovare un taxi' },
  },
  en: {
    treno: { nome: 'Regional train', di: 'regional train', rischio: 'your train may be cancelled or stop before its destination' },
    'treno-lunga': { nome: 'Frecce, Intercity or Italo', di: 'long-distance train', rischio: 'only the trains on the list of guaranteed trains run' },
    'bus-metro': { nome: 'Bus, tram or metro', di: 'bus, tram and metro', rischio: 'services may be cancelled' },
    aereo: { nome: 'Plane', di: 'air', rischio: 'your flight may be cancelled' },
    nave: { nome: 'Ferry', di: 'ferry', rischio: 'your crossing may be cancelled: essential links to the islands keep running, ask the ferry company' },
    taxi: { nome: 'Taxi', di: 'taxi', rischio: 'taxis may be hard to find' },
  },
};

export const ETICHETTE = {
  it: { nessuno: 'Nessuno sciopero', regolare: 'Non alla tua ora', garantito: 'Fascia garantita', rischio: 'A rischio' },
  en: { nessuno: 'No strike', regolare: 'Not at your time', garantito: 'Guaranteed hours', rischio: 'At risk' },
};

/** Stati della giornata ora per ora, come compaiono nella legenda e nel testo per chi non vede la barra. */
export const STATI_GIORNATA = {
  it: { normale: 'servizio normale', sciopero: 'sciopero', incerto: 'sciopero, orari non indicati', garantito: 'fascia garantita' },
  en: { normale: 'normal service', sciopero: 'strike', incerto: 'strike, hours not stated', garantito: 'guaranteed hours' },
};

/** Il nome di un mezzo nella lingua indicata («Treno regionale»). */
export function nomeMezzo(id, lingua = 'it') { return (NOMI[lingua] || NOMI.it)[id]?.nome || id; }

// ---------- orari ----------

/** '07:40' -> 460 minuti; «inizio servizio» = 0, «fine servizio» = 1440 (fine della giornata). */
export function minuti(hhmm) {
  if (hhmm === 'inizio servizio') return 0;
  if (hhmm === 'fine servizio') return 1440;
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? Math.min(1440, +m[1] * 60 + +m[2]) : NaN;
}

/** 460 -> '7:40'; 1440 -> '24:00'. */
export function oraTesto(min) {
  const m = Math.max(0, Math.min(1440, Math.round(min)));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** Minuti di un istante 'AAAA-MM-GGTHH:MM' rispetto alla mezzanotte del giorno indicato (anche negativi o oltre 1440). */
function minutiNelGiorno(istante, giorno) {
  return differenzaGiorni(giorno, istante.slice(0, 10)) * 1440 + minuti(istante.slice(11, 16));
}

/**
 * La parte del giorno coperta dallo sciopero per un settore: { da, a } in minuti, certo (orario o giorno intero indicati),
 * tipo della finestra e i suoi estremi. null se lo sciopero non tocca quel giorno per quel settore.
 */
export function copertura(s, settore, giorno) {
  const f = s.finestre && s.finestre[settore];
  if (!f) return null;
  if (f.tipo === 'orario') {
    const a = Math.max(0, minutiNelGiorno(f.dal, giorno));
    const b = Math.min(1440, minutiNelGiorno(f.al, giorno));
    return a < b ? { da: a, a: b, intervalli: [[a, b]], certo: true, tipo: 'orario', dal: f.dal, al: f.al } : null;
  }
  if (giorno < f.dal || giorno > f.al) return null;
  return { da: 0, a: 1440, intervalli: [[0, 1440]], certo: f.tipo === 'giornata', tipo: f.tipo, motivo: f.motivo || null, intera: Boolean(f.intera) };
}

// ---------- fasce garantite ----------

/** Giorni delle fasce: festivi (domeniche e feste nazionali), sabato, feriali. */
function tipoGiorno(giorno) {
  if (festivo(giorno)) return 'festivi';
  return giornoSettimana(giorno) === 6 ? 'sabato' : 'feriali';
}

/** Gli intervalli garantiti di una voce in quel giorno, in minuti. Il sabato vale come feriale se la voce non lo distingue. */
export function intervalliFasce(voce, giorno) {
  const fasce = (voce && voce.fasce) || [];
  const t = tipoGiorno(giorno);
  const haSabato = fasce.some((f) => f.giorni === 'sabato');
  return fasce
    .filter((f) => f.giorni === 'tutti' || f.giorni === t || (t === 'sabato' && !haSabato && f.giorni === 'feriali'))
    .map((f) => [minuti(f.dalle), minuti(f.alle)])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && a < b)
    .sort((x, y) => x[0] - y[0]);
}

/** Intersezione di due elenchi ordinati di intervalli [da, a). */
function intersezione(x, y) {
  const out = [];
  for (const [a1, b1] of x) for (const [a2, b2] of y) { const a = Math.max(a1, a2), b = Math.min(b1, b2); if (a < b) out.push([a, b]); }
  return out.sort((p, q) => p[0] - q[0]);
}

/** Prima parola del nome dell'azienda, per riconoscerla nella categoria ufficiale (come in scripts/lib/fasce.mjs). */
function sigla(azienda) {
  return String(azienda || '').replace(/\(.*\)/, '').trim().split(/\s+/)[0].toUpperCase();
}
function nomina(s, voce) {
  return ` ${String(s.chi || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ')} `.includes(` ${sigla(voce.azienda)} `);
}

/** Le voci delle fasce che riguardano il mezzo nel luogo (tutte, anche quelle senza orari: servono per i link). */
function vociDelMezzo(fasce, m, luogo) {
  if (m.id === 'treno') {
    return fasce.filter((v) => v.tipo === 'ferroviario' && v.id !== 'ferroviario-cgsse' && (v.fasce || []).length
      && (!v.regione || (luogo && luogo.regione && stessaRegione(v.regione, luogo.regione))));
  }
  if (m.id === 'aereo') return fasce.filter((v) => v.tipo === 'aereo');
  if (m.id === 'bus-metro') return luogo && luogo.tipo === 'citta' ? fasce.filter((v) => v.tipo === 'tpl' && v.citta === luogo.nome) : [];
  return [];
}

/**
 * Le voci che valgono per uno sciopero. Bus e metro: se la categoria ufficiale nomina un'azienda della città valgono solo le
 * sue (mai le fasce di un'azienda per lo sciopero di un'altra); uno sciopero locale che non ne nomina nessuna non ne usa.
 * Le fasce di un avviso valgono solo per lo sciopero di quell'avviso.
 */
function aziendeDelloSciopero(voci, s, m) {
  if (m.id !== 'bus-metro') return voci;
  const nominate = voci.filter((v) => nomina(s, v));
  if (nominate.length) return nominate;
  return s.zona === 'provincia' && s.settore === 'bus-metro' ? [] : voci;
}
const valePer = (v, s) => v.origine !== 'avviso' || (v.avviso_del && s.da <= v.avviso_del && v.avviso_del <= s.a);
function vociPerSciopero(voci, s, m) {
  return aziendeDelloSciopero(voci, s, m).filter((v) => (v.fasce || []).length && valePer(v, s));
}

/**
 * Gli orari dello sciopero scritti dall'azienda nell'avviso per quel giorno («le linee potrebbero non essere garantite
 * dalle 8:45 alle 15 e dopo le 18»): restringono la copertura dello sciopero a quegli orari. Più aziende: l'unione.
 * Non diventano fasce garantite: fuori da quegli orari si dice solo che a quell'ora non c'è sciopero per l'azienda.
 */
function copertureAzienda(voci, s, m, giorno, cop) {
  const conOrari = aziendeDelloSciopero(voci, s, m).filter((v) => (v.sciopero_orari || []).length && v.origine === 'avviso' && v.avviso_del === giorno && valePer(v, s));
  if (!conOrari.length) return cop;
  const tutti = conOrari.flatMap((v) => v.sciopero_orari.map((o) => [minuti(o.dalle), minuti(o.alle)]))
    .map(([a, b]) => [Math.max(a, cop.da), Math.min(b, cop.a)]).filter(([a, b]) => a < b).sort((x, y) => x[0] - y[0]);
  const uniti = [];
  for (const [a, b] of tutti) {
    const ultimo = uniti[uniti.length - 1];
    if (ultimo && a <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], b); else uniti.push([a, b]);
  }
  if (!uniti.length) return null;
  return { ...cop, da: uniti[0][0], a: uniti[uniti.length - 1][1], intervalli: uniti, certo: true, tipo: 'azienda', aziende: conOrari.map((v) => v.azienda) };
}

// ---------- scioperi del giorno ----------

/**
 * Lo sciopero riguarda questo mezzo? Uno sciopero del solo personale Italo non ferma i regionali; uno di Trenord non ferma le
 * Frecce; quello di chi negli aeroporti carica e scarica solo merci non ferma chi vola.
 */
function riguardaMezzo(s, m) {
  if (s.solo_merci) return false;
  if (m.settore !== 'treni') return true;
  const chi = ` ${String(s.chi || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ')} `;
  const italo = / (ITALO|NTV) /.test(chi);
  const fs = / (TRENITALIA|FS|FSI|RFI|GRUPPO FS|FERROVIE DELLO STATO) /.test(chi);
  if (m.id === 'treno' && italo && !fs) return false;
  if (m.id === 'treno-lunga' && / TRENORD /.test(chi) && !fs && !italo) return false;
  return true;
}

/** Il testo ufficiale parla proprio di questo mezzo? Uno sciopero generale che non dice quali settori ferma, no. */
const nominaMezzo = (s, m) => s.settore === m.settore || (s.coinvolti || []).includes(m.settore);

/** Gli scioperi attivi che toccano mezzo, luogo e giorno, con la parte del giorno che coprono. */
export function scioperiDelGiorno(scioperi, giorno, m, luogo) {
  const out = [];
  for (const s of scioperi) {
    if (!attivoTra(s, giorno) || !toccaZona(s, luogo) || !toccaSettore(s, [m.settore]) || !riguardaMezzo(s, m)) continue;
    const cop = copertura(s, m.settore, giorno);
    if (cop) out.push({ s, cop });
  }
  return out;
}

/** Quel giorno, nello stesso settore, c'è uno sciopero che non tocca chi viaggia: solo merci, o «esclusi gli aeroporti». */
function senzaViaggiatori(scioperi, giorno, m, luogo) {
  return scioperi.some((s) => s.settore === m.settore && soloDiNome(s) && attivoTra(s, giorno) && toccaZona(s, luogo));
}

/** Scioperi revocati o tolti che erano previsti quel giorno per mezzo e luogo (per tutta Italia, solo quelli nazionali). */
function revocatiDelGiorno(scioperi, giorno, m, luogo) {
  return scioperi.filter((s) => (s.stato === 'revocato' || s.stato === 'rimosso') && s.da <= giorno && giorno <= s.a
    && (luogo || s.zona === 'nazionale') && toccaZona(s, luogo) && toccaSettore(s, [m.settore]) && riguardaMezzo(s, m));
}

/**
 * La giornata ora per ora per un mezzo in un luogo: segmenti { da, a, stato } in minuti dalla mezzanotte, con stato
 * 'normale' (nessuno sciopero), 'sciopero', 'incerto' (sciopero con orari non indicati) o 'garantito' (sciopero, ma
 * fascia garantita). Restituisce anche gli scioperi e le voci delle fasce usate, per le fonti.
 * Uno sciopero che non è qui non colora la giornata: sta in `altrove`, e si dice a parole. Per tutta Italia (luogo null) sono
 * quelli locali, regionali e di un aeroporto solo, che non fermano il resto del Paese. Con un luogo scelto sono gli scioperi
 * degli aerei nelle altre zone, perché un volo tocca due aeroporti. Per aerei e navi conta solo uno sciopero che li nomina: uno
 * sciopero generale della provincia di Trento non ferma voli, perché lì non c'è un aeroporto.
 */
export function giornata({ scioperi, fasce = [], giorno, mezzo, luogo = null }) {
  const m = mezzoDa(mezzo);
  if (!m) throw new Error(`mezzo sconosciuto: ${mezzo}`);
  const voci = vociDelMezzo(fasce, m, luogo);
  const rilevanti = [], altrove = [];
  const diQui = (s) => (luogo ? toccaZona(s, luogo) : s.zona === 'nazionale') && !inAltroAeroporto(s, luogo);
  const siDiceAltrove = (s) => !['aereo', 'nave'].includes(m.id) || nominaMezzo(s, m);
  const delGiorno = scioperiDelGiorno(scioperi, giorno, m, m.id === 'aereo' ? null : luogo);
  const nominati = new Set(daNominare(delGiorno.map(({ s }) => s)));
  for (const r of delGiorno) {
    if (!diQui(r.s)) { if (nominati.has(r.s) && siDiceAltrove(r.s)) altrove.push(r); continue; }
    const cop = m.id === 'bus-metro' ? copertureAzienda(voci, r.s, m, giorno, r.cop) : r.cop;
    if (cop) rilevanti.push({ ...r, cop });
  }
  const garantiti = [];
  const usate = [];
  for (const r of rilevanti) {
    r.voci = vociPerSciopero(voci, r.s, m);
    // «Intera giornata, TPL: modalità territoriali»: lo sciopero dura tutto il giorno e le fasce le decide l'azienda.
    // Con le fasce dell'azienda l'orario è noto: sciopero fuori dalle fasce, garantito dentro.
    if (m.id === 'bus-metro' && !r.cop.certo && r.cop.intera && r.cop.motivo === 'territoriali' && r.voci.length) r.cop = { ...r.cop, certo: true };
    // Più aziende per lo stesso mezzo (bus di una città, regionali di una regione): è garantito solo l'orario garantito
    // da tutte, così non si promette mai una fascia che una delle aziende non ha.
    let comuni = null;
    for (const v of r.voci) {
      const iv = intervalliFasce(v, giorno);
      comuni = comuni === null ? iv : intersezione(comuni, iv);
      if (!usate.includes(v)) usate.push(v);
    }
    for (const [a, b] of comuni || []) {
      const voce = r.voci.find((v) => intervalliFasce(v, giorno).some(([x, y]) => x <= a && b <= y)) || r.voci[0];
      for (const [x, y] of r.cop.intervalli) garantiti.push({ da: Math.max(a, x), a: Math.min(b, y), voce, aziende: r.voci.map((v) => v.azienda) });
    }
  }
  const punti = new Set([0, 1440]);
  for (const { cop } of rilevanti) for (const [x, y] of cop.intervalli) { punti.add(x); punti.add(y); }
  for (const g of garantiti) if (g.da < g.a) { punti.add(g.da); punti.add(g.a); }
  const ordinati = [...punti].sort((x, y) => x - y);
  const segmenti = [];
  for (let i = 0; i < ordinati.length - 1; i++) {
    const a = ordinati[i], b = ordinati[i + 1];
    const mezzo2 = (a + b) / 2;
    const coperti = rilevanti.filter(({ cop }) => cop.intervalli.some(([x, y]) => x <= mezzo2 && mezzo2 < y));
    let stato = 'normale';
    if (coperti.length) {
      if (garantiti.some((g) => g.da <= mezzo2 && mezzo2 < g.a)) stato = 'garantito';
      else stato = coperti.some(({ cop }) => cop.certo) ? 'sciopero' : 'incerto';
    }
    const ultimo = segmenti[segmenti.length - 1];
    if (ultimo && ultimo.stato === stato) ultimo.a = b; else segmenti.push({ da: a, a: b, stato });
  }
  // Sotto la barra: di che aeroporto si parla, se lo sciopero è solo lì, e dove altro c'è sciopero quel giorno.
  const qui = rilevanti.length && rilevanti.every(({ s }) => s.aeroporto) ? aeroportiInParole(rilevanti.map(({ s }) => s)) : '';
  const anche = rilevanti.length && altrove.length ? `C'è sciopero anche ${luoghiInParole(altrove, 'it')}${conVirgola(oreUguali(altrove, giorno, 'it'))}.` : '';
  return {
    giorno, mezzo, segmenti, scioperi: rilevanti, altrove,
    dopo: [qui && (anche ? `${maiuscolaIniziale(qui)}.` : `Solo ${qui}.`), anche].filter(Boolean).join(' '),
    garantiti: garantiti.filter((g) => g.da < g.a).sort((x, y) => x.da - y.da),
    voci, usate,
    revocati: revocatiDelGiorno(scioperi, giorno, m, luogo),
    servizio: estremiServizio(usate, giorno),
  };
}

/**
 * Le fasce usate cominciano a «inizio servizio» o finiscono a «fine servizio»? Allora la barra va da 0 o fino a 24, ma
 * in parole si dice «inizio servizio–8:30»: di notte bus e metro non girano, e «0:00–8:30 garantito» non è preciso.
 */
function estremiServizio(voci, giorno) {
  const t = tipoGiorno(giorno);
  const delGiorno = (v) => (v.fasce || []).filter((f) => f.giorni === 'tutti' || f.giorni === t || (t === 'sabato' && f.giorni === 'feriali'));
  return {
    inizio: voci.some((v) => delGiorno(v).some((f) => f.dalle === 'inizio servizio')),
    fine: voci.some((v) => delGiorno(v).some((f) => f.alle === 'fine servizio')),
  };
}

/** Gli orari di un tratto in parole: «6:00–9:00», «inizio servizio–8:30», «17:30–fine servizio». */
export function oreTratto(x, g, lingua = 'it') {
  const en = lingua === 'en';
  const inizio = x.da === 0 && x.stato === 'garantito' && g.servizio && g.servizio.inizio ? (en ? 'start of service' : 'inizio servizio') : oraTesto(x.da);
  const fine = x.a === 1440 && x.stato === 'garantito' && g.servizio && g.servizio.fine ? (en ? 'end of service' : 'fine servizio') : oraTesto(x.a);
  return `${inizio}–${fine}`;
}

// ---------- bus, tram e metro azienda per azienda ----------

/** Il nome dell'azienda senza la spiegazione tra parentesi: «Cotral (bus e treni regionali del Lazio)» -> «Cotral». */
export function nomeCorto(azienda) {
  return String(azienda || '').replace(/\s*\(.*\)\s*$/, '').trim();
}

/** Le aziende di bus e metro note per la città (voci delle fasce, anche senza orari), la principale per prima. */
function aziendeCitta(fasce, luogo) {
  if (!luogo || luogo.tipo !== 'citta') return [];
  return fasce.filter((v) => v.tipo === 'tpl' && v.citta === luogo.nome)
    .sort((a, b) => Number(Boolean(b.principale)) - Number(Boolean(a.principale)));
}

const stessiSegmenti = (x, y) => x.length === y.length && x.every((s, i) => s.da === y[i].da && s.a === y[i].a && s.stato === y[i].stato);

/**
 * Bus, tram e metro di una città, azienda per azienda. Uno sciopero vale per le aziende della città che nomina. Uno sciopero
 * che non nomina un'azienda (generale, di tutto il settore) vale per tutte, ognuna con le sue fasce. Lo sciopero di un'altra
 * azienda (la categoria ufficiale ne scrive il nome, «SOC. AIR CAMPANIA», ma non è tra quelle note della città) ha una
 * giornata a parte, con il nome e, se è un altro comune della provincia, il comune («CSP a Civitavecchia»): così lo
 * sciopero di un'azienda non diventa mai lo sciopero di tutti i bus della città. Le aziende con la stessa giornata stanno
 * insieme. Senza aziende note per la città: una sola giornata, come per gli altri mezzi.
 * @returns {Array<{ aziende: string[], comune: string|null, nota: boolean, giornata }>} prima la principale (`nota`: è
 *   un'azienda nota della città), poi le altre aziende della città, poi quelle di altri comuni
 */
export function giornateBus({ scioperi, fasce = [], giorno, luogo }) {
  const voci = aziendeCitta(fasce, luogo);
  const m = mezzoDa('bus-metro');
  if (!voci.length) return [{ aziende: [], comune: null, nota: false, giornata: giornata({ scioperi, fasce, giorno, mezzo: 'bus-metro', luogo }) }];
  const note = voci.map((v) => ({ voci: [v], aziende: [v.azienda], comune: null, nota: true, scioperi: [] }));
  const altre = new Map();
  // Anche i revocati del giorno, così ogni azienda sa dire «risulta revocato».
  for (const s of scioperi) {
    if (!(s.da <= giorno && giorno <= s.a) || !toccaZona(s, luogo) || !toccaSettore(s, [m.settore])) continue;
    const nominate = note.filter((gr) => nomina(s, gr.voci[0]));
    if (nominate.length) { for (const gr of nominate) gr.scioperi.push(s); continue; }
    if (s.azienda || s.comune) {
      const k = `${s.azienda || ''}|${s.comune || ''}`;
      if (!altre.has(k)) altre.set(k, { voci: [], aziende: [s.azienda || ''], comune: s.comune || null, nota: false, scioperi: [] });
      altre.get(k).scioperi.push(s);
      continue;
    }
    for (const gr of note) gr.scioperi.push(s);
  }
  const ordinati = [...note, ...[...altre.values()].sort((a, b) => Number(Boolean(a.comune)) - Number(Boolean(b.comune)))];
  const calcolati = ordinati.map((gr) => ({ ...gr, giornata: giornata({ scioperi: gr.scioperi, fasce: gr.voci, giorno, mezzo: 'bus-metro', luogo }) }));
  // Aziende note con la stessa giornata e le stesse fonti: una sola barra («ATAC e Cotral»).
  const uniti = [];
  for (const gr of calcolati) {
    const gemello = gr.nota && uniti.find((u) => u.nota && stessiSegmenti(u.giornata.segmenti, gr.giornata.segmenti)
      && u.giornata.scioperi.length === gr.giornata.scioperi.length && u.giornata.scioperi.every((x, i) => x.s.id === gr.giornata.scioperi[i].s.id));
    if (gemello) {
      gemello.aziende.push(...gr.aziende);
      for (const v of gr.giornata.usate) if (!gemello.giornata.usate.includes(v)) gemello.giornata.usate.push(v);
      for (const v of gr.giornata.voci) if (!gemello.giornata.voci.includes(v)) gemello.giornata.voci.push(v);
      gemello.giornata.garantiti = gemello.giornata.garantiti.map((x) => ({ ...x, aziende: [...new Set([...(x.aziende || []), ...gr.aziende])] }));
    } else {
      uniti.push({ ...gr, aziende: [...gr.aziende], giornata: { ...gr.giornata, usate: [...gr.giornata.usate], voci: [...gr.giornata.voci] } });
    }
  }
  return uniti.map(({ aziende, comune, nota, giornata: g }) => ({ aziende, comune, nota, giornata: g }));
}

/** «ATAC e Cotral», «CSP a Civitavecchia», «Air Campania»: i nomi brevi del gruppo di aziende. */
export function nomeGruppo(gr, lingua = 'it') {
  const nomi = gr.aziende.map(nomeCorto).filter(Boolean);
  const e = lingua === 'en' ? ' and ' : ' e ';
  const elenco = nomi.length > 1 ? `${nomi.slice(0, -1).join(', ')}${e}${nomi[nomi.length - 1]}` : (nomi[0] || (lingua === 'en' ? 'another company' : 'un\'altra azienda'));
  return gr.comune ? `${elenco} ${lingua === 'en' ? 'in' : 'a'} ${gr.comune}` : elenco;
}

/** La giornata in una riga di testo: «0:00-6:00 sciopero; 6:00-9:00 fascia garantita; …» (per chi non vede la barra). */
export function giornataTesto(g, lingua = 'it') {
  const stati = STATI_GIORNATA[lingua] || STATI_GIORNATA.it;
  return g.segmenti.map((x) => `${oreTratto(x, g, lingua).replace('–', '-')} ${stati[x.stato]}`).join('; ');
}

// ---------- franchigie ----------

/** Controlla data/franchigie.json: fonti https, periodi ben scritti, citazione. Lancia un errore leggibile. */
export function validaFranchigie(dati) {
  const errori = [];
  const giornoMese = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  for (const f of (dati && dati.franchigie) || []) {
    if (!/^[a-z0-9-]+$/.test(f.id || '')) errori.push(`id non valido: ${f.id}`);
    if (!Array.isArray(f.settori) || !f.settori.length || f.settori.some((x) => !MEZZI.some((m) => m.settore === x))) errori.push(`${f.id}: settori non validi`);
    if (!Array.isArray(f.periodi) || !f.periodi.length) errori.push(`${f.id}: mancano i periodi`);
    for (const p of f.periodi || []) {
      const fisso = giornoMese.test(p.dal || '') && giornoMese.test(p.al || '');
      const pasquale = Number.isInteger(p.pasqua_dal) && Number.isInteger(p.pasqua_al) && p.pasqua_dal <= p.pasqua_al && Math.abs(p.pasqua_dal) < 30 && Math.abs(p.pasqua_al) < 30;
      if (!fisso && !pasquale) errori.push(`${f.id}: periodo non valido ${JSON.stringify(p)}`);
    }
    let u = null;
    try { u = new URL(f.fonte_url); } catch { /* sotto */ }
    if (!u || u.protocol !== 'https:' || u.username || u.password) errori.push(`${f.id}: fonte_url deve essere un indirizzo https`);
    if (!f.citazione || f.citazione.length > 600) errori.push(`${f.id}: manca la citazione (o è troppo lunga)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.verificato_il || '')) errori.push(`${f.id}: manca la data di verifica`);
  }
  if (errori.length) throw new Error(`data/franchigie.json non valido:\n- ${errori.join('\n- ')}`);
  return true;
}

/** Gli estremi veri del periodo che contiene il giorno, oppure null. */
function periodoCheContiene(p, giorno) {
  const anno = +giorno.slice(0, 4);
  if (p.dal) {
    for (const a of [anno - 1, anno]) {
      const dal = `${a}-${p.dal}`;
      const al = `${p.al < p.dal ? a + 1 : a}-${p.al}`;
      if (dal <= giorno && giorno <= al) return { dal, al };
    }
    return null;
  }
  const pq = pasqua(anno);
  const dal = aggiungiGiorni(pq, p.pasqua_dal), al = aggiungiGiorni(pq, p.pasqua_al);
  return dal <= giorno && giorno <= al ? { dal, al } : null;
}

/** La franchigia che copre il giorno per il settore: { voce, dal, al } oppure null. */
export function franchigiaDel(franchigie, settore, giorno) {
  for (const f of franchigie || []) {
    if (!f.settori.includes(settore)) continue;
    for (const p of f.periodi) {
      const periodo = periodoCheContiene(p, giorno);
      if (periodo) return { voce: f, ...periodo };
    }
  }
  return null;
}

// ---------- esito del controllo ----------

function giornoSett(giorno, lingua) { return (lingua === 'en' ? NOMI_GIORNI_EN : NOMI_GIORNI)[giornoSettimana(giorno)]; }

/** «dalle 21:00 di giovedì alle 21:00 di venerdì», «dalle 9:00 alle 17:00», «tutto il giorno». */
function finestraTesto(cop, giorno, lingua) {
  const en = lingua === 'en';
  if (cop.tipo === 'azienda') {
    const pezzi = cop.intervalli.map(([a, b]) => (en ? `from ${oraTesto(a)} to ${b >= 1440 ? 'the end of service' : oraTesto(b)}` : `dalle ${oraTesto(a)} ${b >= 1440 ? 'a fine servizio' : `alle ${oraTesto(b)}`}`));
    const elenco = pezzi.length > 1 ? `${pezzi.slice(0, -1).join(', ')}${en ? ' and ' : ' e '}${pezzi[pezzi.length - 1]}` : pezzi[0];
    return `${elenco}${en ? `, according to the notice from ${cop.aziende.join(', ')}` : `, secondo l'avviso di ${cop.aziende.join(', ')}`}`;
  }
  if (cop.tipo !== 'orario') return en ? 'all day' : 'tutto il giorno';
  const gDal = cop.dal.slice(0, 10), gAl = cop.al.slice(0, 10);
  const oDal = oraTesto(minuti(cop.dal.slice(11))), oAl = oraTesto(minuti(cop.al.slice(11)));
  const fineAMezzanotte = cop.al.slice(11) === '00:00' && differenzaGiorni(gDal, gAl) === 1;
  if (gDal === giorno && (gAl === giorno || fineAMezzanotte)) {
    if (oDal === '0:00' && fineAMezzanotte) return en ? 'all day' : 'tutto il giorno';
    return en ? `from ${oDal} to ${fineAMezzanotte ? 'midnight' : oAl}` : `dalle ${oDal} alle ${fineAMezzanotte ? 'mezzanotte' : oAl}`;
  }
  return en ? `from ${oDal} on ${giornoSett(gDal, lingua)} to ${oAl} on ${giornoSett(gAl, lingua)}`
    : `dalle ${oDal} di ${giornoSett(gDal, lingua)} alle ${oAl} di ${giornoSett(gAl, lingua)}`;
}

/** I posti nominati da un gruppo di scioperi, una volta sola: gli aeroporti con il loro nome, gli altri con la zona. */
const postiDi = (righe) => new Set(righe.flatMap(({ s }) => (s.aeroporto ? s.aeroporto.nomi : [s.dove || s.regione])));

/** Dove sono: «a Firenze e a Genova», «agli aeroporti di Napoli e Bari e in Sicilia», «a Bari, a Genova e in altre 3 zone». */
function luoghiInParole(righe, lingua) {
  const en = lingua === 'en';
  const aeroporti = righe.filter(({ s }) => s.aeroporto).map(({ s }) => s);
  const zone = righe.filter(({ s }) => !s.aeroporto).map(({ s }) => (en ? `in ${s.regione}` : s.dove || `in ${s.regione}`));
  const nominati = !aeroporti.length ? [] : [en ? `at the airport of ${[...new Set(aeroporti.flatMap((s) => s.aeroporto.nomi))].join(', ')}` : aeroportiInParole(aeroporti)];
  const luoghi = [...new Set([...nominati, ...zone])];
  const pezzi = luoghi.length > 3 ? [...luoghi.slice(0, 2), en ? `${luoghi.length - 2} other areas` : `in altre ${luoghi.length - 2} zone`] : luoghi;
  return pezzi.length > 1 ? `${pezzi.slice(0, -1).join(', ')} ${en ? 'and' : 'e'} ${pezzi[pezzi.length - 1]}` : pezzi[0];
}

/** Le ore di un gruppo di scioperi, se sono le stesse per tutti; se il testo ufficiale non le dice: «orari non indicati». */
function oreUguali(righe, giorno, lingua) {
  const ore = new Set(righe.map(({ cop }) => (cop.certo ? finestraTesto(cop, giorno, lingua) : (lingua === 'en' ? 'hours not stated' : 'orari non indicati'))));
  return ore.size === 1 ? [...ore][0] : '';
}
const conVirgola = (t) => (t ? `, ${t}` : '');

function motivoTesto(motivo, lingua) {
  const it = {
    territoriali: 'gli orari li decide ogni azienda («modalità territoriali»): controlla l\'avviso della tua',
    'non comunicate': 'il calendario ufficiale non indica gli orari («modalità non comunicate»)',
    varie: 'il calendario ufficiale non indica gli orari («varie modalità»): controlla l\'avviso della tua azienda',
  };
  const en = {
    territoriali: 'each company sets its own hours ("local arrangements"): check your operator\'s notice',
    'non comunicate': 'the official calendar does not state the hours',
    varie: 'the official calendar does not state the hours: check your operator\'s notice',
  };
  const t = lingua === 'en' ? en : it;
  return t[motivo] || (lingua === 'en' ? 'the official calendar does not state clear hours' : 'il calendario ufficiale non indica orari chiari');
}

/** «dal 18 dicembre al 7 gennaio» */
function periodoTesto(f, lingua) {
  return lingua === 'en' ? `from ${dataBreve(f.dal, 'en')} to ${dataBreve(f.al, 'en')}` : `dal ${dataBreve(f.dal)} al ${dataBreve(f.al)}`;
}

/** L'esito in poche parole, per il riepilogo di tutti i mezzi: «Garantito fino alle 9:00», «Sciopero fino alle 21:00». */
function breveDi(stato, g, t, lingua) {
  const en = lingua === 'en';
  if (stato === 'nessuno') return '';
  const seg = g.segmenti.find((x) => x.da <= t && t < x.a);
  if (stato === 'garantito') {
    const fascia = g.garantiti.find((x) => x.da <= t && t < x.a);
    const fine = fascia ? fascia.a : seg.a;
    return fine >= 1440 ? (en ? 'Guaranteed hours' : 'Fascia garantita') : (en ? `Guaranteed until ${oraTesto(fine)}` : `Garantito fino alle ${oraTesto(fine)}`);
  }
  if (stato === 'regolare') {
    const dopo = g.segmenti.find((x) => x.da > t && x.stato !== 'normale');
    if (dopo) return en ? `Strike from ${oraTesto(dopo.da)}` : `Sciopero dalle ${oraTesto(dopo.da)}`;
    const prima = [...g.segmenti].reverse().find((x) => x.a <= t && x.stato !== 'normale');
    return prima ? (en ? `Strike ended at ${oraTesto(prima.a)}` : `Sciopero finito alle ${oraTesto(prima.a)}`) : (en ? 'Not at your time' : 'Non alla tua ora');
  }
  const fine = g.segmenti.find((x) => x.da > t && x.stato === 'normale');
  const prossima = g.garantiti.find((x) => x.da > t);
  let parte1;
  if (seg && seg.stato === 'incerto') parte1 = en ? 'Strike, hours not stated' : 'Sciopero, orari non indicati';
  else parte1 = fine ? (en ? `Strike until ${oraTesto(fine.da)}` : `Sciopero fino alle ${oraTesto(fine.da)}`) : (en ? 'Strike for the rest of the day' : 'Sciopero per il resto del giorno');
  return prossima ? `${parte1} · ${en ? `guaranteed from ${oraTesto(prossima.da)}` : `garantito dalle ${oraTesto(prossima.da)}`}` : parte1;
}

/**
 * Esito del controllo del viaggio.
 * @param {object} p - { scioperi (compatti nella lingua della pagina), fasce, franchigie, giorno 'AAAA-MM-GG', ora 'HH:MM',
 *   mezzo (id di MEZZI), luogo (zona come in filtri.mjs, con nome per le città) o null, dove («a Roma», «in Rome»), oggi,
 *   lingua, urlSciopero (slug -> percorso della pagina dello sciopero) }
 * @returns {{ stato: 'nessuno'|'regolare'|'garantito'|'rischio' (regolare: lo sciopero c'è, ma non a quell'ora o solo in altre
 *   zone), etichetta, frasi: string[], fonti: {testo,url}[],
 *   scioperi: {titolo,inizio,url,ics,chi,altrove}[], giornata, minuto }}
 */
export function esitoViaggio(p) {
  const { mezzo, luogo = null, fasce = [], lingua = 'it' } = p;
  if (mezzo !== 'bus-metro' || !aziendeCitta(fasce, luogo).length) return esitoBase(p);
  // Bus e metro in una città con aziende note: l'esito è quello dell'azienda principale; le altre aziende toccate quel
  // giorno (o note per la città) si dicono in una frase ciascuna e hanno la loro barra.
  const en = lingua === 'en';
  const gruppi = giornateBus({ scioperi: p.scioperi, fasce, giorno: p.giorno, luogo });
  const esiti = gruppi.map((gr) => ({ gr, r: esitoBase({ ...p, giornataPronta: gr.giornata, perAzienda: nomeGruppo(gr, lingua) }) }));
  const { gr: primo, r } = esiti[0];
  let diverse = false;
  for (const { gr, r: x } of esiti.slice(1)) {
    if (x.stato === 'nessuno' && !gr.nota) continue;
    if (x.stato !== r.stato) diverse = true;
    const come = x.stato === 'nessuno' ? (en ? 'no strike' : 'nessuno sciopero') : minuscolaIniziale(x.breve || x.etichetta);
    r.frasi.push(`${nomeGruppo(gr, lingua)}: ${come}.`);
    for (const f of x.fonti) if (!r.fonti.some((y) => y.url === f.url)) r.fonti.push(f);
    for (const sc of x.scioperi) if (!r.scioperi.some((y) => y.url === sc.url)) r.scioperi.push(sc);
  }
  if (diverse && r.breve !== undefined) r.breve = `${r.breve ? `${r.breve} · ` : ''}${en ? 'other companies differ' : 'altre aziende diverse'}`;
  r.azienda = primo.aziende.length ? nomeGruppo(primo, lingua) : null;
  r.aziende = esiti.length > 1 ? esiti.map(({ gr, r: x }) => ({ nome: nomeGruppo(gr, lingua), nota: gr.nota, stato: x.stato, etichetta: x.etichetta, breve: x.breve, giornata: gr.giornata })) : null;
  return r;
}

const minuscolaIniziale = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
const maiuscolaIniziale = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

function esitoBase({ scioperi, fasce = [], franchigie = [], giorno, ora, mezzo, luogo = null, dove = '', oggi, lingua = 'it', urlSciopero = (slug) => `/sciopero/${slug}/`, giornataPronta = null, perAzienda = null }) {
  const en = lingua === 'en';
  const m = mezzoDa(mezzo);
  const nomi = (NOMI[lingua] || NOMI.it)[mezzo];
  const g = giornataPronta || giornata({ scioperi, fasce, giorno, mezzo, luogo });
  const t = Math.min(1439, Math.max(0, minuti(ora)));
  const seg = g.segmenti.find((x) => x.da <= t && t < x.a);
  const frasi = [];
  const fonti = [];
  const qui = dove ? ` ${dove}` : '';
  const quando = dataMedia(giorno, lingua);
  const aggiungiFonte = (testo, url) => { if (url && !fonti.some((f) => f.url === url)) fonti.push({ testo, url }); };
  const inElenco = ({ s, cop }) => ({ titolo: s.titolo, inizio: s.inizio, url: urlSciopero(s.slug), ics: `/ics/sciopero/${s.slug}.ics`, chi: s.chi || '', finestra: finestraTesto(cop, giorno, lingua), cop });
  const elencoScioperi = g.scioperi.map(inElenco);
  const revocati = g.revocati.map((s) => s.titolo);
  // Gli scioperi delle altre zone si dicono con il posto, le ore e il link: guardando tutta Italia «nessuno sciopero in Italia»
  // non sarebbe vero, e chi parte da lì, o ci arriva in aereo, deve saperlo.
  const oreAltrove = oreUguali(g.altrove, giorno, lingua);
  const soloAltrove = !g.scioperi.length && g.altrove.length > 0;
  const diciAltrove = () => {
    // Uno sciopero generale che non nomina il mezzo si chiama con il suo nome: «sciopero dei treni a Trento» non sta scritto.
    const delMezzo = g.altrove.filter(({ s }) => nominaMezzo(s, m));
    const resto = (settore) => g.altrove.filter(({ s }) => !nominaMezzo(s, m) && s.settore === settore);
    let anche = g.scioperi.length > 0;
    for (const [tipo, righe] of [['mezzo', delMezzo], ['generale', resto('generale')], ['piu-settori', resto('piu-settori')]]) {
      if (!righe.length) continue;
      const dovePiuOre = `${luoghiInParole(righe, lingua)}${conVirgola(oreUguali(righe, giorno, lingua))}`;
      if (en) {
        const inizio = tipo === 'mezzo' ? (anche ? 'There is a strike also' : `There is a ${nomi.di} strike`) : `There is ${anche ? 'also ' : ''}a ${tipo === 'generale' ? 'general strike' : 'strike in several transport sectors'}`;
        frasi.push(`${inizio} ${dovePiuOre}: if you travel from or to there, ${luogo ? 'check your flight' : 'choose that area in the form'}.`);
      } else {
        const inizio = tipo === 'mezzo' ? (anche ? "C'è sciopero anche" : `C'è sciopero ${nomi.di}`) : `C'è ${anche ? 'anche ' : ''}uno sciopero ${tipo === 'generale' ? 'generale' : 'di più settori dei trasporti'}`;
        frasi.push(`${inizio} ${dovePiuOre}: se parti da lì o ci arrivi, ${luogo ? 'controlla il tuo volo' : 'scegli quella zona in «Dove»'}.`);
      }
      anche = true;
    }
    elencoScioperi.push(...g.altrove.map((r) => ({ ...inElenco(r), altrove: true })));
  };
  let stato;

  if (!g.scioperi.length) {
    stato = soloAltrove ? 'regolare' : 'nessuno';
    const chi = perAzienda ? ` (${perAzienda})` : '';
    diciAltrove();
    const nessuno = soloAltrove && !luogo ? (en ? `No ${nomi.di} strike in the rest of Italy on ${quando} in the official calendar.` : `Nel resto d'Italia nessuno sciopero ${nomi.di} per ${quando} nel calendario ufficiale.`)
      : (en ? `No ${nomi.di} strike${chi}${qui} on ${quando} in the official calendar.` : `Nessuno sciopero ${nomi.di}${chi}${qui} per ${quando} nel calendario ufficiale.`);
    // Nel calendario ufficiale uno sciopero c'è, ma non per chi viaggia: non si scrive che non ce n'è nessuno.
    frasi.push(senzaViaggiatori(scioperi, giorno, m, luogo) ? `${en ? 'For travellers' : 'Per chi viaggia'}, ${minuscolaIniziale(nessuno)}` : nessuno);
    if (revocati.length) {
      const elenco = revocati.join('; ').replace(/^./, (c) => c.toLowerCase());
      frasi.push(en ? `A strike planned for that day has been called off: ${elenco}.` : `Uno sciopero previsto per quel giorno risulta revocato: ${elenco}.`);
    }
    // Le regole vietano gli scioperi in certi periodi, ma qualcuno c'è stato lo stesso (treni in Emilia-Romagna, 7 gennaio 2026):
    // non si promette che non ce ne saranno, e se altrove ce n'è uno la regola non si cita.
    const fr = soloAltrove ? null : franchigiaDel(franchigie, m.settore, giorno);
    const giorniPrima = oggi ? differenzaGiorni(oggi, giorno) : null;
    if (fr) {
      frasi.push(en ? `And there should not be one: ${periodoTesto(fr, lingua)} the sector's official rules do not allow ${nomi.di} strikes.`
        : `E non dovrebbero essercene: ${periodoTesto(fr, lingua)} le regole ufficiali del settore non permettono scioperi ${nomi.di}.`);
      aggiungiFonte(fr.voce.fonte_titolo, fr.voce.fonte_url);
    } else if (giorniPrima != null && giorniPrima >= 0 && giorniPrima < PREAVVISO_GIORNI) {
      frasi.push(en ? 'New strikes are very unlikely: by law a transport strike must be announced at least 10 days in advance (except in exceptional cases).'
        : 'Ed è molto improbabile che se ne aggiungano: per legge uno sciopero dei trasporti va annunciato almeno 10 giorni prima (salvo casi eccezionali).');
      aggiungiFonte(en ? 'Law 146/1990, art. 2' : 'Legge 146/1990, art. 2', LINK_LEGGE_146);
    } else if (giorniPrima != null && giorniPrima >= PREAVVISO_GIORNI) {
      const ultimo = aggiungiGiorni(giorno, -PREAVVISO_GIORNI);
      frasi.push(en ? `For now. A strike for that day can still be announced until ${dataBreve(ultimo, 'en')}: check again a few days before you travel.`
        : `Per ora. Uno sciopero per quel giorno può ancora essere annunciato fino al ${dataBreve(ultimo)}: ricontrolla qualche giorno prima di partire.`);
    }
  } else if (!seg || seg.stato === 'normale') {
    stato = 'regolare';
    const finestre = [...new Set(elencoScioperi.map((x) => x.finestra))];
    frasi.push(en ? `There is a ${nomi.di} strike${qui} on ${quando}, but not at ${oraTesto(t)}: ${finestre.join('; ')}.`
      : `C'è uno sciopero ${nomi.di}${qui} ${quando}, ma non alle ${oraTesto(t)}: ${finestre.join('; ')}.`);
    diciAltrove();
    // Treni: valgono quelli partiti prima dell'inizio con arrivo entro un'ora (punto 4.2.2.a delle regole del settore).
    const inizioDopo = g.scioperi.map(({ cop }) => cop.da).filter((x) => x > t && x - t <= 240).sort((a, b) => a - b)[0];
    if (m.settore === 'treni' && inizioDopo != null) {
      frasi.push(en ? `The strike starts at ${oraTesto(inizioDopo)}: trains that leave before then are guaranteed if they arrive by ${oraTesto(inizioDopo + 60)}, one hour after the start. If yours arrives later, it may stop before its destination.`
        : `Lo sciopero inizia alle ${oraTesto(inizioDopo)}: i treni partiti prima sono garantiti se arrivano entro le ${oraTesto(inizioDopo + 60)}, un'ora dopo l'inizio. Se il tuo arriva più tardi, può fermarsi prima della destinazione.`);
      aggiungiFonte(en ? 'Guarantee Commission, rail rules (point 4.2.2.a)' : 'Commissione di garanzia, regole del settore ferroviario (punto 4.2.2.a)', LINK_REGOLE_TRENI);
    }
  } else if (seg.stato === 'garantito') {
    stato = 'garantito';
    const fascia = g.garantiti.find((x) => x.da <= t && t < x.a);
    const da = oraTesto(fascia ? fascia.da : seg.da), a = oraTesto(fascia ? fascia.a : seg.a);
    const aziende = [...new Set(g.garantiti.filter((x) => x.da <= t && t < x.a).flatMap((x) => x.aziende || [x.voce.azienda]))];
    const azienda = aziende.length > 1 ? `${aziende.slice(0, -1).join(', ')}${en ? ' and ' : ' e '}${aziende[aziende.length - 1]}` : (aziende[0] || '');
    if (m.id === 'aereo') frasi.push(en ? `Guaranteed hours: flights scheduled to depart between ${da} and ${a} must run even during the strike.` : `Sei in una fascia garantita: i voli in partenza tra le ${da} e le ${a} devono partire anche durante lo sciopero.`);
    else frasi.push(en ? `Guaranteed hours: from ${da} to ${a} ${azienda} must run its services even during the strike.` : `Sei in una fascia garantita: dalle ${da} alle ${a} ${azienda} ${aziende.length > 1 ? 'devono' : 'deve'} garantire il servizio anche durante lo sciopero.`);
    const finestre = [...new Set(elencoScioperi.map((x) => x.finestra))];
    frasi.push(en ? `The strike: ${finestre.join('; ')}.` : `Lo sciopero: ${finestre.join('; ')}.`);
    diciAltrove();
    if (fascia && fascia.a - t <= 60 && fascia.a < 1440) frasi.push(en ? `Careful: the guaranteed hours end at ${oraTesto(fascia.a)}.` : `Attenzione: la fascia garantita finisce alle ${oraTesto(fascia.a)}.`);
    frasi.push(en ? 'Guaranteed hours can change from strike to strike: the company\'s notice is what counts.' : "Le fasce possono cambiare da sciopero a sciopero: fa fede l'avviso dell'azienda.");
  } else {
    stato = 'rischio';
    const per = perAzienda ? (en ? ` for ${perAzienda}` : ` per ${perAzienda}`) : '';
    frasi.push(en ? `At ${oraTesto(t)} there is a strike${per} and it is not within guaranteed hours: ${nomi.rischio}.` : `Alle ${oraTesto(t)} c'è sciopero${per} e non è una fascia garantita: ${nomi.rischio}.`);
    const finestre = [...new Set(elencoScioperi.map((x) => x.finestra))];
    frasi.push(en ? `The strike: ${finestre.join('; ')}.` : `Lo sciopero: ${finestre.join('; ')}.`);
    const incerti = g.scioperi.filter(({ cop }) => !cop.certo);
    if (incerti.length && seg.stato === 'incerto') frasi.push(`${(en ? 'Hours: ' : 'Orari: ')}${motivoTesto(incerti[0].cop.motivo, lingua)}.`);
    else if (g.scioperi.some(({ cop }) => cop.intera && cop.motivo === 'territoriali')) {
      frasi.push(en ? 'Buses and metro: the official calendar says "local arrangements", so the strike lasts all day and each company sets its guaranteed hours.'
        : 'Bus e metro: il calendario ufficiale dice «modalità territoriali», cioè sciopero per tutta la giornata con le fasce garantite decise da ogni azienda.');
    }
    const prossima = g.garantiti.find((x) => x.da > t);
    if (prossima) frasi.push(en ? `The next guaranteed hours are from ${oraTesto(prossima.da)} to ${oraTesto(prossima.a)}.` : `La prossima fascia garantita è dalle ${oraTesto(prossima.da)} alle ${oraTesto(prossima.a)}.`);
    const fine = g.segmenti.find((x) => x.da > t && x.stato === 'normale');
    if (fine && seg.stato === 'sciopero') frasi.push(en ? `Normal service is due to resume from ${oraTesto(fine.da)}.` : `Il servizio dovrebbe tornare normale dalle ${oraTesto(fine.da)}.`);
    diciAltrove();
    if (m.id === 'treno-lunga') {
      frasi.push(en ? 'Check whether your train is on the list of guaranteed trains: Trenitalia publishes it, Italo announces its own for each strike.' : 'Controlla se il tuo treno è nell\'elenco dei treni garantiti: Trenitalia lo pubblica, Italo comunica il suo a ogni sciopero.');
      aggiungiFonte(en ? 'Trenitalia: guaranteed trains' : 'Trenitalia: treni garantiti', LINK_TRENI_GARANTITI);
      aggiungiFonte('Italo', LINK_ITALO);
    }
    if (m.id === 'bus-metro' && luogo && luogo.tipo === 'citta' && !g.garantiti.length) {
      const conAvvisi = g.voci.find((v) => v.avvisi);
      frasi.push(en ? 'We do not have official guaranteed hours for this strike: check the company\'s notices.' : 'Non abbiamo fasce garantite ufficiali per questo sciopero: controlla gli avvisi dell\'azienda.');
      if (conAvvisi) aggiungiFonte(en ? `${conAvvisi.azienda}: notices` : `${conAvvisi.azienda}: avvisi`, conAvvisi.avvisi);
    }
    if (m.id === 'bus-metro' && luogo && luogo.tipo !== 'citta') frasi.push(en ? 'Guaranteed hours for buses and metro change from city to city: choose your city.' : 'Le fasce garantite di bus e metro cambiano da città a città: scegli la tua città.');
  }
  for (const v of g.usate) aggiungiFonte(v.azienda, v.fonte || v.avvisi);
  let etichetta = (ETICHETTE[lingua] || ETICHETTE.it)[stato];
  let breve = soloAltrove ? '' : breveDi(stato, g, t, lingua);
  if (soloAltrove) {
    // Le stesse parole anche dove si vede una riga sola («Tutti i mezzi», il messaggio di WhatsApp).
    const uno = postiDi(g.altrove).size === 1;
    const inAeroporti = g.altrove.every(({ s }) => s.aeroporto);
    const dovePochi = en ? `${luogo ? 'in other' : 'in some'} ${inAeroporti ? 'airports' : 'areas'}` : `${luogo ? 'in altr' : 'in alcun'}${inAeroporti ? 'i aeroporti' : 'e zone'}`;
    etichetta = `${en ? 'Strike only' : 'Sciopero solo'} ${uno ? luoghiInParole(g.altrove, lingua) : dovePochi}`;
    breve = maiuscolaIniziale(uno ? oreAltrove : luoghiInParole(g.altrove, lingua));
  } else if (stato === 'regolare' && g.altrove.length) {
    // «Non alla tua ora» non vale per chi parte da un posto dove a quell'ora si sciopera.
    const inCorso = g.altrove.filter(({ cop }) => cop.certo && cop.intervalli.some(([x, y]) => x <= t && t < y));
    const incerti = g.altrove.filter(({ cop }) => !cop.certo);
    const [come, righe] = inCorso.length ? [en ? 'under way' : 'in corso', inCorso] : (incerti.length ? [en ? 'hours not stated' : 'orari non indicati', incerti] : [en ? 'other hours' : 'altri orari', g.altrove]);
    breve += ` · ${come} ${luoghiInParole(righe, lingua)}`;
  }
  return {
    stato,
    etichetta,
    breve,
    frasi,
    fonti,
    scioperi: elencoScioperi.map(({ cop, ...x }) => x),
    giornata: g,
    minuto: t,
  };
}
