// Orari di uno sciopero mezzo per mezzo, letti dal testo ufficiale delle modalità (solo nella build).
// Negli scioperi generali e di più settori ogni mezzo può avere orari suoi: «AEREO: DALLE 00.00 ALLE 23.59; FERROVIARIO
// DALLE 21.00 DEL 3/12 ALLE 21.00 DEL 4/12; … TPL: MODALITA' TERRITORIALI». Regola di sempre: un orario si scrive solo se il
// testo è chiaro. Altrimenti il mezzo ha una finestra «incerto» sui giorni dello sciopero, con il testo ufficiale: il sito
// dice che lo sciopero c'è e che l'orario lo decide l'azienda o non è indicato (mai orari ricavati o inventati).
// Le finestre finiscono negli oggetti compatti (campo `finestre`) e le usa src/js/viaggio.mjs. Prove: test/finestre.test.mjs.
import { analizzaOrario } from './normalizza.mjs';
import { aggiungiGiorni, componi, differenzaGiorni } from './date.mjs';
import { giorniFinestra } from '../../src/js/filtri.mjs';

/** Mezzi per chi viaggia: sono i settori che il controllo del viaggio sa trattare. */
export const SETTORI_VIAGGIO = ['treni', 'bus-metro', 'aerei', 'traghetti', 'taxi', 'ncc'];

// Parole che aprono il pezzo di testo di un settore. L'ordine conta: «APPALTI FERROVIARI» e «MERCI SU ROTAIA» prima di «FERROVIARIO».
const CHIAVI = [
  ['servizi-ferroviari', /^APPALTI FERROVIARI\b/],
  ['merci', /^(?:TRASPORTO )?MERCI(?: SU ROTAIA| E LOGISTICA)?\b|^LOGISTICA\b/],
  ['treni', /^(?:SETTORE )?(?:TRASPORTO )?(?:FERROVIARIO|FERROVIARIA|FERROVIE|TRENI)\b/],
  ['bus-metro', /^(?:SETTORE )?(?:TPL|TRASPORTO PUBBLICO LOCALE|AUTOFERROTRANVIERI)\b/],
  ['aerei', /^(?:SETTORE )?(?:TRASPORTO )?(?:AEREO|AEREA|AEREI|AEROPORTI)\b/],
  ['traghetti', /^(?:SETTORE )?(?:TRASPORTO )?(?:MARITTIMO|MARITTIMI|PORTI)\b/],
  ['taxi', /^TAXI\b/],
  ['ncc', /^NCC\b/],
  ['autostrade', /^(?:AUTOSTRADE|CIRCOLAZIONE E SICUREZZA STRADALE)\b/],
];

const DIACRITICI = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g');
/** Maiuscolo, senza accenti, con «MODALITA'» scritto sempre allo stesso modo e spazi semplici. */
function pulisci(t) {
  return String(t ?? '').toUpperCase().normalize('NFD').replace(DIACRITICI, '').replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ').replace(/\s*:\s*/g, ': ').trim();
}

/** Settori nominati all'inizio del pezzo («SETTORE FERROVIARIO, TRASPORTO MERCI SU ROTAIA 23 ORE: …») e il resto del testo. */
function settoriInTesta(pezzo) {
  const settori = [];
  let resto = pezzo;
  for (;;) {
    const trovata = CHIAVI.find(([, re]) => re.test(resto));
    if (!trovata) break;
    if (!settori.includes(trovata[0])) settori.push(trovata[0]);
    resto = resto.replace(trovata[1], '').trim();
    const sep = /^(?:,|E\b|-)\s*/.exec(resto);
    if (sep && CHIAVI.some(([, re]) => re.test(resto.slice(sep[0].length)))) { resto = resto.slice(sep[0].length); continue; }
    break;
  }
  return { settori, resto: resto.replace(/^:\s*/, '').trim() };
}

/** Il giorno di «DEL 3/12» vicino ai giorni dello sciopero (anche a cavallo dell'anno), oppure null. */
function giornoVicino(g, m, s) {
  const anno = +s.inizio.slice(0, 4);
  for (const a of [anno - 1, anno, anno + 1]) {
    const d = componi(a, m, g);
    if (d && differenzaGiorni(s.giorno_da || s.inizio, d) >= -1 && differenzaGiorni(d, s.giorno_a || s.fine) >= -1) return d;
  }
  return null;
}

/**
 * Il giorno scritto all'inizio di un pezzo («1/2 FERROVIARIO …, 2/2 TPL …, 3/2 AEREO …»): uno sciopero di più giorni che
 * il Ministero a volte registra con il solo primo giorno (e gli altri come scioperi a parte). Si accetta fino a 7 giorni
 * dopo l'inizio: la finestra resta su quel giorno, e nei giorni ufficiali dello sciopero quel mezzo non risulta fermo.
 */
function giornoDelPezzo(g, m, s) {
  const anno = +s.inizio.slice(0, 4);
  for (const a of [anno, anno + 1]) {
    const d = componi(a, m, g);
    if (d && differenzaGiorni(s.inizio, d) >= -1 && differenzaGiorni(s.inizio, d) <= 7) return d;
  }
  return null;
}

function ora(h, m) {
  const hh = +h, mm = +m;
  if (hh > 24 || mm > 59 || (hh === 24 && mm !== 0)) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Le modalità di un pezzo, senza i settori: «8 ORE: DALLE 9.00 ALLE 17.00», «DALLE 21.00 DEL 3/12 ALLE 21.00 DEL 4/12»,
 * «INTERA PRESTAZIONE DEL 21/11», «MODALITA' TERRITORIALI». giorno: il giorno del pezzo se il testo lo dice («1/2 FERROVIARIO …»).
 * @returns {object|null} finestra, oppure null se il pezzo non dice nulla (vale la regola generale dello sciopero)
 */
function finestraDaModalita(resto, s, giorno = null) {
  const t = resto.replace(/^\d{1,2} ORE(?: E \d{1,2} MIN\.?)?:?\s*/, '').replace(/^\(|\)$/g, '').trim();
  const incerto = (motivo) => ({ tipo: 'incerto', dal: giorno || s.inizio, al: giorno || s.fine, motivo });
  if (!t) return giorno ? { tipo: 'giornata', dal: giorno, al: giorno } : null;
  let m = /^DALLE (\d{1,2})[.:](\d{2})(?: DEL (\d{1,2})\/(\d{1,2}))? ALLE (\d{1,2})[.:](\d{2})(?: DEL (\d{1,2})\/(\d{1,2}))?$/.exec(t);
  if (m) {
    const dalle = ora(m[1], m[2]), alle = ora(m[5], m[6]);
    if (!dalle || !alle) return incerto('orario non chiaro');
    const base = giorno || (s.inizio === s.fine ? s.inizio : null);
    const gDal = m[3] ? giornoVicino(+m[3], +m[4], s) : base;
    let gAl = m[7] ? giornoVicino(+m[7], +m[8], s) : gDal;
    if (!gDal || !gAl || (giorno && m[3] && gDal !== giorno)) return incerto('date non chiare');
    let fine = alle;
    if (alle === '24:00' || alle === '23:59') { fine = '00:00'; gAl = aggiungiGiorni(gAl, 1); }
    else if (!m[7] && alle <= dalle) gAl = aggiungiGiorni(gAl, 1);
    const inizio = dalle === '00:01' ? '00:00' : dalle;
    const dal = `${gDal}T${inizio}`, al = `${gAl}T${fine}`;
    if (al <= dal || differenzaGiorni(gDal, gAl) > 2) return incerto('orario non chiaro');
    return { tipo: 'orario', dal, al };
  }
  m = /^(?:INTERA (?:GIORNATA|PRESTAZIONE)(?: DI LAVORO| LAVORATIVA)?|24 ORE)(?: DEL (\d{1,2})\/(\d{1,2}))?\*?$/.exec(t);
  if (m) {
    const g = m[1] ? giornoVicino(+m[1], +m[2], s) : giorno;
    if (m[1] && !g) return incerto('date non chiare');
    return { tipo: 'giornata', dal: g || s.inizio, al: g || s.fine };
  }
  if (/MODALITA' TERRITORIALI/.test(t)) {
    // «24 ORE CON MODALITA' TERRITORIALI»: tutta la giornata, con le fasce garantite decise da ogni azienda.
    const ore = /^(\d{1,2}) ORE\b/.exec(resto);
    return ore ? { ...incerto('territoriali'), ore: +ore[1] } : incerto('territoriali');
  }
  if (/MODALITA' NON COMUNICATE/.test(t)) return incerto('non comunicate');
  if (/VARIE MODALITA'|MODALITA' VARIE/.test(t)) return incerto('varie');
  return incerto('testo non chiaro');
}

/** Divide le modalità di uno sciopero di più settori nei pezzi dei singoli settori. */
function pezzi(testo) {
  const out = [];
  for (const parte of testo.split(/\s*;\s*|\s+-\s+/)) {
    // «…ALLE 22.00 DEL 4/12, TPL: MODALITA' TERRITORIALI»: la virgola separa due settori solo se il pezzo prima è completo
    // (ha già un orario o delle modalità) e dopo comincia un settore seguito dai due punti.
    let resto = parte.replace(/^\*+\s*/, '');
    for (;;) {
      const re = /,\s*(?=(?:SETTORE )?(?:TPL|TRASPORTO PUBBLICO LOCALE|AEREO|FERROVIARIO|MARITTIMO|PORTI|TAXI|NCC|AUTOSTRADE)\b[^,:]*:)/g;
      let taglio = null, m;
      while ((m = re.exec(resto))) { if (/ALLE \d|MODALITA'|INTERA /.test(resto.slice(0, m.index))) { taglio = m.index; break; } }
      if (taglio === null) break;
      out.push(resto.slice(0, taglio).trim());
      resto = resto.slice(taglio).replace(/^,\s*/, '');
    }
    if (resto.trim()) out.push(resto.trim());
  }
  return out;
}

/** I settori dei trasporti che lo sciopero tocca secondo il modello interno (vedi analizzaCoinvolgimento). */
function settoriToccati(s) {
  if (s.esclude_trasporti) return [];
  if (s.settore_slug !== 'generale' && s.settore_slug !== 'piu-settori') return [s.settore_slug];
  const esclusi = new Set(s.esclusi || []);
  const base = s.coinvolti == null ? SETTORI_VIAGGIO : s.coinvolti;
  return base.filter((x) => !esclusi.has(x));
}

/**
 * Finestre orarie dello sciopero per i settori di chi viaggia (SETTORI_VIAGGIO).
 * Ogni finestra è { tipo: 'orario', dal: 'AAAA-MM-GGTHH:MM', al: '…' } (ora di Roma, fine esclusa),
 * { tipo: 'giornata', dal: 'AAAA-MM-GG', al: 'AAAA-MM-GG' } (giorni interi, estremi compresi: «24 ore», «intera giornata»)
 * oppure { tipo: 'incerto', dal, al, motivo } (giorni interi, orario non indicato o non chiaro).
 * @param {object} s - sciopero del modello interno (vedi normalizza)
 * @returns {object} settore -> finestra (solo i settori toccati)
 */
export function finestreSciopero(s) {
  const toccati = settoriToccati(s).filter((x) => SETTORI_VIAGGIO.includes(x));
  if (!toccati.length) return {};
  const generale = s.settore_slug === 'generale' || s.settore_slug === 'piu-settori';
  const daOrario = (o) => {
    if (!o) return null;
    if (o.tipo === 'giornata') return { tipo: 'giornata', dal: s.inizio, al: s.fine };
    return { tipo: 'orario', dal: `${s.inizio}T${o.dalle === '00:01' ? '00:00' : o.dalle}`, al: o.alle === '23:59' ? `${aggiungiGiorni(o.giornoFine, 1)}T00:00` : `${o.giornoFine}T${o.alle}` };
  };
  const uguale = (f) => Object.fromEntries(toccati.map((x) => [x, { ...f }]));
  // Un orario valido per tutto lo sciopero (anche di più settori): lo stesso per ogni mezzo.
  const comune = daOrario(s.orario || analizzaOrario(s.modalita, s.inizio, s.fine));
  if (comune) return uguale(comune);
  const testo = pulisci(s.modalita);
  if (!generale) {
    const f = interaGiornata(finestraDaModalita(testo, s), null) || { tipo: 'incerto', dal: s.inizio, al: s.fine, motivo: 'testo non chiaro' };
    return uguale(f);
  }
  // Di più settori: un'intestazione comune («INTERA GIORNATA») e i pezzi dei singoli settori.
  let regolaComune = null;
  const perSettore = new Map();
  const doppi = new Set();
  pezzi(testo).forEach((pezzo, i) => {
    const data = /^(\d{1,2})\/(\d{1,2})\s+(?=\D)/.exec(pezzo);
    const giorno = data ? giornoDelPezzo(+data[1], +data[2], s) : null;
    const corpo = data ? pezzo.slice(data[0].length) : pezzo;
    const { settori, resto } = settoriInTesta(corpo);
    if (!settori.length) {
      if (i === 0 && !data) regolaComune = finestraDaModalita(resto, s);
      return;
    }
    if (data && !giorno) { for (const x of settori) doppi.add(x); return; }
    const f = finestraDaModalita(resto, s, giorno);
    for (const x of settori) {
      if (perSettore.has(x)) doppi.add(x);
      perSettore.set(x, f);
    }
  });
  const out = {};
  for (const x of toccati) {
    if (doppi.has(x)) out[x] = { tipo: 'incerto', dal: s.inizio, al: s.fine, motivo: 'testo non chiaro' };
    else out[x] = interaGiornata(perSettore.get(x), regolaComune) || regolaComune || { tipo: 'incerto', dal: s.inizio, al: s.fine, motivo: 'testo non chiaro' };
  }
  return out;
}

/**
 * «INTERA GIORNATA - … TPL: MODALITA' TERRITORIALI»: per bus e metro lo sciopero dura tutta la giornata, ma orari e fasce
 * garantite li decide ogni azienda. Si segna con `intera`, così chi conosce le fasce dell'azienda può dire «sciopero» fuori
 * dalle fasce e «garantito» dentro; senza fasce l'orario resta non indicato. Non vale se il pezzo dice una durata più breve
 * («4 ORE CON MODALITA' TERRITORIALI»): quali ore lo decide l'azienda, e il sito non lo sa.
 */
function interaGiornata(f, regolaComune) {
  if (!f || f.tipo !== 'incerto' || f.motivo !== 'territoriali') return f;
  const intera = f.ore != null ? f.ore >= 24 : Boolean(regolaComune && regolaComune.tipo === 'giornata');
  const { ore, ...resto } = f;
  return intera ? { ...resto, intera: true } : resto;
}

/**
 * Il giorno in cui si ferma un mezzo: da lì dipende se valgono le fasce garantite dei giorni feriali o quelle dei festivi. Può
 * non essere il primo dello sciopero («1/2 FERROVIARIO … - 2/2 TPL …»). Tra due giorni vale quello con più ore: «dalle 21 di
 * sabato alle 21 di domenica» è uno sciopero della domenica, «dalle 18 di sabato alle 2 di domenica» del sabato. A pari ore (un
 * minuto non conta: «dalle 00.01») il primo. Senza orari propri del mezzo vale il giorno ufficiale.
 */
export function giornoDelMezzo(s, settore) {
  const f = finestreSciopero(s)[settore];
  if (!f) return s.inizio;
  const [dal, al] = giorniFinestra(f);
  if (f.tipo !== 'orario') return dal;
  const oraDi = (istante) => Number(istante.slice(11, 13)) + Number(istante.slice(14, 16)) / 60;
  let scelto = dal, piuOre = 0;
  for (let g = dal; g <= al; g = aggiungiGiorni(g, 1)) {
    const ore = (g === f.al.slice(0, 10) ? oraDi(f.al) : 24) - (g === dal ? oraDi(f.dal) : 0);
    if (ore >= piuOre + 1) { scelto = g; piuOre = ore; }
  }
  return scelto;
}
