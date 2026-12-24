// Calendario degli scioperi della Commissione di garanzia sciopero (cgsse.it): la fonte di riserva.
// Si usa quando il calendario del Ministero non risponde (dal 15 al 23 dicembre 2026, quando il Ministero ha cambiato sito), e
// anche quando funziona, per gli scioperi che il Ministero non ha e per quelli che toglie senza scriverli come revocati.
// È una fonte ufficiale: alla Commissione arrivano per legge (L. 146/1990) le proclamazioni di tutti gli scioperi nei servizi
// pubblici essenziali, e il suo calendario dice in chiaro se uno sciopero è stato revocato.
//
// Come si legge (verificato il 18 dicembre 2026):
// - l'elenco pubblico https://cgsse.it/calendario-scioperi accetta i filtri data_inizio, data_fine (AAAA-MM-GG), settore[]
//   (numeri dei settori), revocato=1 (solo revocati) e generale=1 (solo scioperi generali); mostra 15 righe per pagina,
//   dalla data più lontana alla più vicina;
// - le pagine successive NON sono affidabili: con molte righe della stessa data alcune si ripetono e altre spariscono
//   (il 15/1/2027 ANM Napoli mancava sfogliando le pagine e c'era chiedendo solo quel giorno). Per questo si divide la
//   richiesta finché il risultato sta in una pagina sola;
// - il filtro delle date dà solo gli scioperi che stanno PER INTERO tra data_inizio e data_fine (verificato il 23 dicembre
//   2026: quello del 12-13/11/2024 c'è chiedendo 12-13 e manca chiedendo 12-12 o 13-15). Quindi si divide prima per settore,
//   che non perde nulla, e solo dopo per date, con una finestra in più a cavallo del taglio;
// - ogni riga ha il link al dettaglio (/calendario-scioperi/dettaglio-sciopero/<numero>) con rilevanza, data di
//   proclamazione, note e stato (data-stato="attivo" o "revocato").
// Tutto ciò che arriva è NON fidato: si usano le stesse pulizie della pagina del Ministero e ogni campo sospetto blocca tutto.
import { readFileSync } from 'node:fs';
import { pulisciTesto, contieneMarkup } from './pulizia.mjs';
import { chiaveLuogo } from '../../src/js/filtri.mjs';
import { REGIONI } from './luoghi.mjs';
import { aggiungiGiorni, differenzaGiorni, daItaliana, isoValida } from './date.mjs';

export const CGSSE_BASE = 'https://cgsse.it';
export const CGSSE_ELENCO = `${CGSSE_BASE}/calendario-scioperi`;
export const CGSSE_DETTAGLIO = `${CGSSE_BASE}/calendario-scioperi/dettaglio-sciopero/`;
/**
 * Settori dei trasporti della Commissione, dal suo elenco ufficiale (https://cgsse.it/api/scioperi/settore, 23 dicembre 2026):
 * aereo, ferroviario, marittimo, merci su gomma e su rotaia, locale, taxi, elicotteri, noleggio con conducente, appalti
 * ferroviari, circolazione e sicurezza stradale, «Plurisettoriale trasporti».
 */
export const SETTORI_TRASPORTI = [108, 110, 114, 372, 118, 112, 122, 124, 126, 128, 186, 25538];
/** Scioperi generali (nazionali, provinciali, regionali, territoriali, dei trasporti): non tutti hanno la spunta «generale». */
export const SETTORI_GENERALI = [382, 384, 386, 388, 390];
/** Giorni in avanti da controllare: le proclamazioni arrivano di solito entro due mesi. */
export const ORIZZONTE_GIORNI = 180;
const GIORNI_INDIETRO = 7;
/** Limiti: una pagina reale pesa circa 100 KB; un controllo completo fa 10-30 richieste. */
const LIMITE_PAGINA = 3_000_000;
export const MASSIMO_RICHIESTE = 150;
export const MASSIMO_DETTAGLI = 80;
const MASSIMO_RIGHE = 600;

export class ErroreCgsse extends Error {
  constructor(messaggio) { super(messaggio); this.name = 'ErroreCgsse'; }
}

// ---------------------------------------------------------------------------------------------------------------
// Settori: dal nome della Commissione a quello usato dal Ministero (data/settori.json).
const SETTORI = {
  'trasporto aereo': 'Aereo',
  'trasporto ferroviario': 'Ferroviario',
  'trasporto pubblico locale': 'Trasporto pubblico locale',
  'trasporto marittimo': 'Marittimo',
  'trasporto merci su rotaia': 'Trasporto merci',
  'trasporto merci su gomma': 'Trasporto merci',
  'taxi': 'Taxi',
  'elicotteri': 'Elicotteri',
  'noleggio con conducente': 'Ncc',
  'appalti ferroviari': 'Appalti ferroviari',
  'circolazione e sicurezza stradale': 'Circolazione e sicurezza stradale',
};
const SLUG_SETTORE = {
  Aereo: 'aerei', Ferroviario: 'treni', 'Trasporto pubblico locale': 'bus-metro', Marittimo: 'traghetti', 'Trasporto merci': 'merci',
  Taxi: 'taxi', Elicotteri: 'elicotteri', Ncc: 'ncc', 'Appalti ferroviari': 'servizi-ferroviari',
  'Circolazione e sicurezza stradale': 'autostrade',
};

const chiaveSettore = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Settore (nome del Ministero) e settori dei trasporti coinvolti, dal campo «Settore» della Commissione
 * («Trasporto merci su rotaia, Trasporto pubblico locale, Trasporto ferroviario»). I settori che non sono trasporti
 * (per esempio «Istituti di vigilanza») si ignorano. null se non c'è nessun settore dei trasporti.
 */
export function settoreDaCgsse(testo) {
  const nomi = String(testo ?? '').split(',').map(chiaveSettore).filter(Boolean);
  if (nomi.some((n) => /^generale\b/.test(n))) return { settore: 'Generale', coinvolti: null };
  // «Plurisettoriale trasporti»: più mezzi, ma la Commissione non dice quali.
  if (nomi.includes('plurisettoriale trasporti')) return { settore: 'Plurisettoriale', coinvolti: null };
  const mit = [...new Set(nomi.map((n) => SETTORI[n]).filter(Boolean))];
  if (mit.length === 0) return null;
  if (mit.length === 1) return { settore: mit[0], coinvolti: [SLUG_SETTORE[mit[0]]] };
  return { settore: 'Plurisettoriale', coinvolti: [...new Set(mit.map((m) => SLUG_SETTORE[m]))] };
}

// ---------------------------------------------------------------------------------------------------------------
// Luoghi: l'«ambito geografico» è un nome di regione, provincia o comune (anche più d'uno, separati da virgole),
// oppure vuoto per gli scioperi nazionali. Province e comuni vengono dall'elenco ISTAT (data/comuni.json).
const ISTAT = JSON.parse(readFileSync(new URL('../../data/comuni.json', import.meta.url), 'utf8'));
const provincePerChiave = new Map(Object.entries(ISTAT.province).map(([p, r]) => [chiaveLuogo(p), { provincia: p, regione: r }]));
const regioniPerChiave = new Map();
for (const r of REGIONI) for (const k of [r.nome, ...r.alias]) regioniPerChiave.set(chiaveLuogo(k), r.nome);

function unLuogo(nome) {
  const k = chiaveLuogo(nome);
  if (!k) return null;
  if (regioniPerChiave.has(k)) return { regione: regioniPerChiave.get(k), provincia: null, comune: null };
  if (provincePerChiave.has(k)) return { ...provincePerChiave.get(k), comune: null };
  if (Object.hasOwn(ISTAT.comuni, k)) {
    const provincia = ISTAT.comuni[k];
    return { provincia, regione: ISTAT.province[provincia], comune: nome };
  }
  return null;
}

/**
 * Zona nel formato del Ministero ({ regione, provincia }, con «Italia» e «Tutte» per l'intero paese o l'intera regione),
 * più il comune se l'ambito è un solo comune diverso dalla città della provincia. null se un nome non si riconosce:
 * meglio non pubblicare quello sciopero che metterlo nel posto sbagliato.
 */
export function zonaDaAmbito(testo) {
  const nomi = String(testo ?? '').split(',').map((n) => n.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (nomi.length === 0) return { regione: 'Italia', provincia: 'Tutte', comune: null };
  const luoghi = nomi.map(unLuogo);
  if (luoghi.some((l) => !l)) return null;
  const regioni = new Set(luoghi.map((l) => l.regione));
  const province = new Set(luoghi.map((l) => l.provincia));
  if (regioni.size > 1) return { regione: 'Italia', provincia: 'Tutte', comune: null };
  const [regione] = regioni;
  if (province.size === 1 && !province.has(null)) {
    const [provincia] = province;
    const comune = luoghi.length === 1 && luoghi[0].comune && chiaveLuogo(luoghi[0].comune) !== chiaveLuogo(provincia) ? luoghi[0].comune : null;
    return { regione, provincia, comune };
  }
  return { regione, provincia: 'Tutte', comune: null };
}

// ---------------------------------------------------------------------------------------------------------------
// Lettura delle pagine. Si cercano solo marcatori fissi con indexOf o espressioni senza annidamenti (tempo lineare).

/** Testo pulito di un frammento HTML; segnala se dentro c'erano markup o schemi pericolosi una volta tolti i tag previsti. */
function testoCella(html, sospetti, nome) {
  // I tag veri della pagina si tolgono; un "<" o un "javascript:" che resta dopo vuol dire testo ostile.
  const senzaTag = String(html ?? '').replace(/<[^<>]*>/g, ' ');
  if (contieneMarkup(senzaTag)) sospetti.push(nome);
  return pulisciTesto(senzaTag);
}

const COLONNE = {
  'view-field-data-inizio-table-column': 'data',
  'view-nothing-2-table-column': 'settore',
  'view-nothing-table-column': 'azienda',
  'view-nothing-5-table-column': 'sindacato',
  'view-nothing-1-table-column': 'ambito',
  'view-field-dettagli-table-column': 'modalita',
};
const ETICHETTE = ['Data', 'Settore', 'Azienda', 'Sindacato', 'Ambito geografico', 'Modalità', 'Dettagli'];

/** «12-02-2027» o «Dal 12-02-2027 al 13-02-2027» (elenco), «12/02/2027» o «Dal 12/02/2027 al 13/02/2027» (dettaglio). */
export function leggiDate(testo) {
  const t = String(testo ?? '').replace(/\s+/g, ' ').trim();
  let m = /^Dal (\d{2})[-/](\d{2})[-/](\d{4}) al (\d{2})[-/](\d{2})[-/](\d{4})$/i.exec(t);
  if (m) {
    const da = daItaliana(`${m[1]}/${m[2]}/${m[3]}`), a = daItaliana(`${m[4]}/${m[5]}/${m[6]}`);
    return da && a ? { da, a } : null;
  }
  m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(t);
  if (m) {
    const d = daItaliana(`${m[1]}/${m[2]}/${m[3]}`);
    return d ? { da: d, a: d } : null;
  }
  return null;
}

/**
 * Righe dell'elenco: { nodo, data: {da, a}, settore, azienda, sindacato, ambito, modalita, sospetti }.
 * piuPagine è vero se l'elenco ha altre pagine (allora la finestra va divisa).
 * Lancia ErroreCgsse se la pagina non è l'elenco atteso (manca l'intestazione della tabella).
 */
export function analizzaElenco(html) {
  if (typeof html !== 'string') throw new ErroreCgsse('la risposta non è testo');
  const inizioTabella = html.indexOf('<ul class="responsive-table">');
  if (inizioTabella < 0 || html.indexOf('view-nothing-1-table-column', inizioTabella) < 0) {
    throw new ErroreCgsse('la pagina della Commissione non contiene la tabella degli scioperi attesa');
  }
  const fineTabella = html.indexOf('</ul>', inizioTabella);
  const tabella = html.slice(inizioTabella, fineTabella < 0 ? undefined : fineTabella);
  // Una finestra senza scioperi ha una sola riga «La ricerca non ha prodotto risultati» (classe views-empty): non è una riga.
  const pezzi = tabella.split('<li class="table-row views-row">').slice(1).filter((p) => !p.includes('class="views-empty"'));
  if (pezzi.length > 100) throw new ErroreCgsse('troppe righe in una sola pagina della Commissione');
  const righe = pezzi.map((pezzo) => {
    const sospetti = [];
    const riga = { sospetti };
    // Celle: <div ... headers="view-...-table-column" ...> <div class="... label-sciopero">Etichetta</div> valore </div>
    const re = /<div [^<>]*headers="(view-[a-z0-9-]+-table-column)"[^<>]*>/g;
    const posizioni = [];
    let m;
    while ((m = re.exec(pezzo))) posizioni.push({ colonna: m[1], da: m.index + m[0].length });
    posizioni.forEach((p, i) => {
      const fine = i + 1 < posizioni.length ? posizioni[i + 1].da : pezzo.length;
      const cella = pezzo.slice(p.da, fine);
      if (p.colonna === 'view-nothing-4-table-column') {
        const n = /href="\/calendario-scioperi\/dettaglio-sciopero\/(\d{1,9})"/.exec(cella);
        riga.nodo = n ? n[1] : null;
        return;
      }
      const nome = COLONNE[p.colonna];
      if (!nome) return;
      let testo = testoCella(cella, sospetti, nome);
      // Ogni cella comincia con la propria etichetta (visibile solo sul telefono): la si toglie.
      for (const e of ETICHETTE) if (testo.startsWith(`${e} `) || testo === e) { testo = testo.slice(e.length).trim(); break; }
      riga[nome] = testo;
    });
    riga.data = leggiDate(riga.data);
    return riga;
  });
  const piuPagine = /href="\?[^"]*\bpage=[1-9]/.test(html);
  return { righe, piuPagine };
}

/** Indirizzo dell'elenco per una finestra di date (e facoltativamente un settore, solo revocati o solo generali). */
export function urlElenco({ base = CGSSE_ELENCO, da, a, settori = SETTORI_TRASPORTI, revocati = false, attivi = false, generale = false }) {
  const p = new URLSearchParams();
  p.set('data_inizio', da);
  p.set('data_fine', a);
  for (const s of settori) p.append('settore[]', String(s));
  if (revocati) p.set('revocato', '1');
  if (attivi) p.set('attivo', '1');
  if (generale) p.set('generale', '1');
  return `${base}?${p.toString()}`;
}

function campoDettaglio(html, nome) {
  const marcatore = `<div class="views-field views-field-${nome}`;
  const i = html.indexOf(marcatore);
  if (i < 0) return null;
  const fine = html.indexOf('<div class="views-field views-field-', i + marcatore.length);
  return html.slice(i, fine < 0 ? html.indexOf('</section>', i) : fine);
}

/** I sindacati di un blocco del dettaglio, con l'eventuale data di revoca della loro adesione. */
function sindacatiDi(blocco, sospetti) {
  if (!blocco) return [];
  const out = [];
  const marcatore = 'field--name-field-sindacato-sciopero';
  let i = blocco.indexOf(marcatore);
  while (i >= 0) {
    const inizioNome = blocco.indexOf('>', i) + 1;
    const fineNome = blocco.indexOf('</div>', inizioNome);
    const prossimo = blocco.indexOf(marcatore, fineNome);
    const resto = blocco.slice(fineNome, prossimo < 0 ? blocco.length : prossimo);
    const nome = testoCella(blocco.slice(inizioNome, fineNome), sospetti, 'sindacati');
    const revoca = /field--name-field-data-revoca[\s\S]{0,400}?data-revoca="(\d{2}\/\d{2}\/\d{4})"/.exec(resto);
    if (nome) out.push({ nome, revocato: Boolean(revoca) });
    i = prossimo;
  }
  return out;
}

/**
 * Dettaglio di uno sciopero: { data, proclamazione, stato, revoca, settore, azienda, sindacati, ambito, rilevanza, modalita, note, sospetti }.
 * stato è 'attivo', 'revocato' o null se la pagina non lo dice; revoca è il giorno della revoca (AAAA-MM-GG) o null.
 */
export function analizzaDettaglio(html) {
  if (typeof html !== 'string') throw new ErroreCgsse('la risposta non è testo');
  const inizio = html.indexOf('id="dettaglio-section"');
  if (inizio < 0) throw new ErroreCgsse('la pagina di dettaglio della Commissione non ha la forma attesa');
  const fine = html.indexOf('id="intervento-section"', inizio);
  const s = html.slice(inizio, fine < 0 ? inizio + 200_000 : fine);
  const sospetti = [];
  const valore = (nome, chiave) => {
    const blocco = campoDettaglio(s, nome);
    if (blocco == null) return null;
    const dopoEtichetta = blocco.indexOf('</span>');
    return testoCella(dopoEtichetta < 0 ? '' : blocco.slice(dopoEtichetta + 7), sospetti, chiave);
  };
  const statoBlocco = campoDettaglio(s, 'field-data-di-revoca') || '';
  const st = /data-stato="([a-z]{1,20})"/.exec(statoBlocco);
  const revoca = /data-revoca="(\d{2}\/\d{2}\/\d{4})"/.exec(statoBlocco);
  const statoTesto = valore('field-data-di-revoca', 'stato') || '';
  const stato = st ? st[1] : (/^attivo$/i.test(statoTesto) ? 'attivo' : (/^revocato/i.test(statoTesto) ? 'revocato' : null));
  const proclamanti = sindacatiDi(campoDettaglio(s, 'field-sindacati-pro'), sospetti);
  const aderenti = sindacatiDi(campoDettaglio(s, 'field-sindacati-aderenti'), sospetti);
  return {
    data: leggiDate(valore('field-data-inizio', 'data')),
    proclamazione: daItaliana(String(valore('field-data-proclamazione', 'proclamazione') || '').slice(0, 10)),
    stato,
    revoca: stato === 'revocato' && revoca ? daItaliana(revoca[1]) : null,
    settore: valore('field-settore', 'settore') || '',
    azienda: valore('field-azienda', 'azienda') || '',
    proclamanti,
    aderenti,
    ambito: valore('nothing', 'ambito') || '',
    rilevanza: valore('field-rilevanza', 'rilevanza') || '',
    modalita: valore('field-dettagli', 'modalita') || '',
    note: valore('body', 'note') || '',
    sospetti,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Dal dettaglio (e dalla riga) al record nel formato del Ministero, pronto per normalizza().

/** Impronta della riga dell'elenco: se non cambia, i dati del dettaglio già letti valgono ancora. */
export function improntaRiga(r) {
  return [r.data?.da, r.data?.a, r.settore, r.azienda, r.sindacato, r.ambito, r.modalita].map((x) => String(x ?? '')).join('|');
}

const rilevanzaMit = (r) => {
  const t = String(r ?? '').trim();
  return t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : '';
};

/**
 * Record da riga + dettaglio. Restituisce { record } oppure { scarta: motivo } (per esempio un luogo che non si riconosce
 * o un settore che non è dei trasporti). I dati della riga e del dettaglio devono coincidere su date e settore.
 */
export function recordDaCgsse(riga, dettaglio) {
  const d = dettaglio;
  const data = d.data || riga.data;
  if (!data) return { scarta: 'date non leggibili' };
  if (riga.data && (riga.data.da !== data.da || riga.data.a !== data.a)) return { scarta: 'date diverse tra elenco e dettaglio' };
  const settore = settoreDaCgsse(d.settore || riga.settore);
  if (!settore) return { scarta: 'settore non dei trasporti' };
  const zona = zonaDaAmbito(d.ambito || riga.ambito);
  if (!zona) return { scarta: 'luogo non riconosciuto' };
  const attivi = (lista) => lista.filter((x) => !x.revocato).map((x) => x.nome);
  let sindacati = [...attivi(d.proclamanti), ...attivi(d.aderenti)];
  if (sindacati.length === 0) sindacati = [...d.proclamanti, ...d.aderenti].map((x) => x.nome);
  if (sindacati.length === 0 && riga.sindacato) sindacati = [riga.sindacato];
  return {
    record: {
      id: `c${riga.nodo}`,
      fonte: 'cgsse',
      cgsse_riga: improntaRiga(riga),
      inizio: data.da,
      fine: data.a,
      settore: settore.settore,
      coinvolti_fonte: settore.coinvolti,
      rilevanza: rilevanzaMit(d.rilevanza) || (zona.regione === 'Italia' ? 'Nazionale' : ''),
      regione: zona.regione,
      provincia: zona.provincia,
      comune: zona.comune || null,
      modalita: d.modalita || riga.modalita || '',
      sindacati: [...new Set(sindacati)].join(', '),
      categoria: d.azienda || riga.azienda || '',
      note: d.note || '',
      proclamazione: d.proclamazione || null,
      ricezione: null,
    },
  };
}

// Stessi limiti dei campi del Ministero (scripts/lib/valida.mjs), con un margine per i sindacati elencati per intero.
const LIMITI = { modalita: 700, categoria: 500, sindacati: 600, note: 1500, settore: 80, rilevanza: 40, regione: 60, provincia: 60, comune: 80 };
const DURATA_MASSIMA_GIORNI = 60;

/** Controlli sul record prima di usarlo: messaggi senza i valori della fonte (vedi validaElementi). */
export function erroriRecord(r, oggi) {
  const dove = `sciopero della Commissione ${r.id}`;
  if (!/^c\d{1,9}$/.test(r.id)) return [`${dove}: numero non valido`];
  if (!isoValida(r.inizio) || !isoValida(r.fine)) return [`${dove}: date non valide`];
  if (r.fine < r.inizio) return [`${dove}: la fine precede l'inizio`];
  if (differenzaGiorni(r.inizio, r.fine) > DURATA_MASSIMA_GIORNI) return [`${dove}: durata anomala`];
  if (oggi && differenzaGiorni(oggi, r.inizio) > ORIZZONTE_GIORNI + 220) return [`${dove}: inizio troppo lontano`];
  for (const [k, lim] of Object.entries(LIMITI)) {
    if (r[k] != null && (typeof r[k] !== 'string' || r[k].length > lim)) return [`${dove}: campo ${k} troppo lungo o non valido`];
    if (typeof r[k] === 'string' && /[<>]/.test(r[k])) return [`${dove}: il campo ${k} contiene caratteri non ammessi`];
  }
  return [];
}

// ---------------------------------------------------------------------------------------------------------------
// Abbinamento con gli scioperi già nell'archivio (presi dal Ministero), per non creare doppioni e per riconoscere le revoche.

const PAROLE_VUOTE = new Set(('PERSONALE SOC SOCC SOCIETA AZIENDE AZIENDA SETTORE DEL DELLA DELLE DEI DEGLI DELL CHE CON PER GRUPPO SPA SRL ' +
  'ADDETTO ADDETTI ADDETTA DIPENDENTE DIPENDENTI IMPRESE IMPRESA LAVORATORI TUTTE TUTTI CATEGORIE PUBBLICHE PRIVATE TRASPORTO ' +
  'TRASPORTI SERVIZIO SERVIZI ITALIA NAZIONALE DIVISIONE OPERATORI ESERCIZIO PRESSO ALLA ALLE AGLI SUL SULLA NEL NELLA LAVORO ' +
  'PRIVATO OSR OSP RSA RSU TUTTE APT ACC AEROPORTO EQUIPAGGI DIREZIONE REGIONALE TPL').split(' '));

/** Le parole che contano in un nome di azienda, luogo o sindacato (senza «personale», «soc.», «trasporti»…). */
export function parole(testo) {
  return new Set(String(testo ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/[^A-Z0-9]+/).filter((w) => w.length >= 3 && !PAROLE_VUOTE.has(w)));
}
const comuni = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };
/** Le sigle dei sindacati: «Uiltrasporti» della Commissione è la «UILT-UIL» del Ministero. */
const sigle = (testo) => parole(String(testo ?? '').replace(/\bUILTRASPORTI\b/gi, 'UILT'));

/** Profilo di una riga della Commissione per l'abbinamento. */
export function profiloRiga(r) {
  const s = settoreDaCgsse(r.settore);
  const zona = zonaDaAmbito(r.ambito);
  const slugs = new Set(s?.coinvolti || []);
  if (s?.settore === 'Generale') slugs.add('generale');
  if (s?.settore === 'Plurisettoriale') slugs.add('piu-settori');
  return {
    inizio: r.data?.da,
    slugs,
    azienda: parole(r.azienda),
    zona: parole(`${r.ambito || ''} ${zona && zona.provincia !== 'Tutte' ? zona.provincia : ''} ${zona && zona.regione !== 'Italia' ? zona.regione : ''}`),
    regione: zona && zona.regione !== 'Italia' ? zona.regione : null,
    citta: parole(zona && zona.provincia !== 'Tutte' ? `${zona.provincia} ${zona.comune || ''}` : ''),
    sindacati: sigle(r.sindacato),
    nazionale: !String(r.ambito || '').trim(),
  };
}

/** Profilo di uno sciopero dell'archivio (dal Ministero o dalla Commissione). */
export function profiloSciopero(s) {
  const slugs = new Set([s.settore_slug, ...(s.coinvolti || [])]);
  return {
    inizio: s.inizio,
    slugs,
    azienda: parole(s.categoria),
    zona: parole(`${s.provincia || ''} ${s.regione && s.regione !== 'Italia' ? s.regione : ''} ${s.comune || ''}`),
    regione: s.regione && s.regione !== 'Italia' ? s.regione : null,
    citta: parole(`${s.provincia && s.provincia !== 'Tutte' ? s.provincia : ''} ${s.comune || ''}`),
    sindacati: sigle(s.sindacati),
    nazionale: s.zona_tipo === 'nazionale',
    proclamazione: s.proclamazione || null,
  };
}

/**
 * Punteggio di somiglianza tra due profili, o -1 se non possono essere lo stesso sciopero.
 * Serve lo stesso giorno di inizio, almeno un settore in comune e almeno un nome in comune tra azienda o sindacati.
 * Le parole del luogo valgono anche contro la categoria (il Ministero scrive «ENAV APT NAPOLI», la Commissione «ENAV» e «NAPOLI»).
 * Due regioni diverse, o due date di proclamazione diverse, sono due scioperi diversi (le due fonti scrivono la stessa data:
 * controllato su 19 scioperi il 23 dicembre 2026; l'elenco della Commissione non la riporta, la sua scheda sì).
 * La seconda copia di uno sciopero scritto due volte (copia) vale solo per gli stessi sindacati, e a parità sceglie per ultima:
 * se no prenderebbe la riga di un altro sciopero della stessa azienda.
 */
export function punteggio(a, b) {
  if (!a.inizio || a.inizio !== b.inizio) return -1;
  if (comuni(a.slugs, b.slugs) === 0) return -1;
  if (a.regione && b.regione && a.regione !== b.regione) return -1;
  if (a.proclamazione && b.proclamazione && a.proclamazione !== b.proclamazione) return -1;
  const azienda = comuni(a.azienda, b.azienda);
  const sindacati = comuni(a.sindacati, b.sindacati);
  const copia = a.copia || b.copia;
  if (copia && sindacati === 0) return -1;
  const tuttiA = new Set([...a.azienda, ...a.zona]), tuttiB = new Set([...b.azienda, ...b.zona]);
  const luogo = comuni(tuttiA, tuttiB) - azienda;
  const stessaZona = (a.nazionale && b.nazionale) || luogo > 0;
  if (azienda === 0 && !(sindacati > 0 && stessaZona)) return -1;
  return 4 * Math.min(azienda, 3) + 2 * Math.min(luogo, 2) + Math.min(sindacati, 3) + (a.nazionale && b.nazionale ? 2 : 0) - (copia ? 0.5 : 0);
}

/**
 * Vero solo se è senza dubbio lo stesso sciopero: oltre al punteggio, la stessa data di proclamazione, la stessa azienda e lo
 * stesso luogo (la città, se c'è: Milano e Varese sono tutte e due in Lombardia). Serve per dare per revocato uno sciopero con
 * quello che un'altra fonte scrive del suo: due aeroporti ENAV nello stesso giorno si somigliano.
 */
export function stessoSciopero(a, b) {
  if (punteggio(a, b) < 0 || !a.proclamazione || a.proclamazione !== b.proclamazione || comuni(a.azienda, b.azienda) === 0) return false;
  // Il Ministero a volte mette la città nel nome dell'azienda («ENAV APT NAPOLI») e lascia il luogo su tutta Italia.
  if (a.citta.size && b.citta.size) return comuni(a.citta, b.citta) > 0;
  if (a.citta.size || b.citta.size) return comuni(a.citta, b.azienda) + comuni(b.citta, a.azienda) > 0;
  return (a.nazionale && b.nazionale) || (a.regione !== null && a.regione === b.regione);
}

/**
 * Abbinamento uno a uno, dal punteggio più alto: restituisce Map(indice in "a" -> indice in "b").
 * A parità di punteggio vince l'ordine degli elenchi, quindi il risultato non dipende dal caso.
 */
export function abbina(profiliA, profiliB, gia = new Set()) {
  const coppie = [];
  profiliA.forEach((a, i) => profiliB.forEach((b, j) => {
    if (gia.has(j)) return;
    const p = punteggio(a, b);
    if (p >= 0) coppie.push([p, i, j]);
  }));
  coppie.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]);
  const usatiA = new Set(), usatiB = new Set(gia), esito = new Map();
  for (const [, i, j] of coppie) {
    if (usatiA.has(i) || usatiB.has(j)) continue;
    usatiA.add(i); usatiB.add(j); esito.set(i, j);
  }
  return esito;
}

// ---------------------------------------------------------------------------------------------------------------
// Scaricamento: la richiesta si divide finché ogni risposta sta in una sola pagina.

/** Mezze larghezze, in giorni, delle finestre a cavallo di un taglio: si prova la più larga che sta in una pagina. */
const A_CAVALLO = [14, 7, 3, 1];

/**
 * Lettore dell'elenco: leggi(da, a, opzioni, settori) restituisce tutte le righe degli scioperi compresi tra i due giorni,
 * anche quelle ripetute (le toglie chi chiama, per numero). richieste() dice quante pagine ha scaricato.
 */
function creaLettore({ scarica, base, avvisi }) {
  let richieste = 0;
  const chiedi = async (da, a, opzioni, settori) => {
    if (++richieste > MASSIMO_RICHIESTE) throw new ErroreCgsse(`troppe richieste alla Commissione in un solo controllo (${MASSIMO_RICHIESTE})`);
    return analizzaElenco(await scarica(urlElenco({ base, da, a, settori, ...opzioni })));
  };
  async function leggi(da, a, opzioni, settori) {
    const { righe, piuPagine } = await chiedi(da, a, opzioni, settori);
    if (!piuPagine) return righe;
    if (settori.length > 1) {
      const meta = Math.ceil(settori.length / 2);
      return [...righe, ...await leggi(da, a, opzioni, settori.slice(0, meta)), ...await leggi(da, a, opzioni, settori.slice(meta))];
    }
    if (da === a) {
      // Un giorno e un settore soli, con più di 15 scioperi (successo due volte nel 2025, con gli aerei): si chiedono a parte
      // quelli in programma e quelli revocati, perché le pagine dopo la prima ripetono e saltano righe.
      if (!opzioni.revocati && !opzioni.attivi) return [...righe, ...await leggi(da, a, { ...opzioni, attivi: true }, settori), ...await leggi(da, a, { ...opzioni, revocati: true }, settori)];
      avvisi.push(`il ${da} un settore ha più di una pagina di scioperi: letta solo la prima`);
      return righe;
    }
    const taglio = aggiungiGiorni(da, Math.floor(differenzaGiorni(da, a) / 2));
    const tutte = [...righe, ...await leggi(da, taglio, opzioni, settori), ...await leggi(aggiungiGiorni(taglio, 1), a, opzioni, settori)];
    // Gli scioperi di più giorni che cominciano prima del taglio e finiscono dopo non stanno in nessuna delle due metà.
    for (const semi of A_CAVALLO) {
      const dal = aggiungiGiorni(taglio, 1 - semi), al = aggiungiGiorni(taglio, semi);
      const r = await chiedi(dal > da ? dal : da, al < a ? al : a, opzioni, settori);
      tutte.push(...r.righe);
      if (!r.piuPagine) break;
    }
    return tutte;
  }
  return { leggi, richieste: () => richieste };
}

/** Le righe senza ripetizioni, controllate: link al dettaglio, niente markup, date leggibili. */
function righeUniche(righe) {
  const perNodo = new Map();
  for (const r of righe) {
    if (!r.nodo) throw new ErroreCgsse('una riga della Commissione non ha il link al dettaglio');
    if (r.sospetti.length) throw new ErroreCgsse(`markup o link non attesi in una riga della Commissione (campi ${[...new Set(r.sospetti)].join(', ')})`);
    if (!r.data) throw new ErroreCgsse('una riga della Commissione ha date non leggibili');
    perNodo.set(r.nodo, r);
  }
  return [...perNodo.values()];
}

/** Scioperi generali per lo storico: tutti tranne quelli dei soli trasporti (390), che contano come trasporti. */
const GENERALI_STORICO = SETTORI_GENERALI.filter((s) => s !== 390);
/** Settori dello storico: quelli dei trasporti senza la sicurezza stradale (186), che nel file della prima raccolta non c'è. */
const SETTORI_STORICO = [...SETTORI_TRASPORTI.filter((s) => s !== 186), 390];

/**
 * Gli scioperi dei trasporti e generali già passati, tra due giorni, per lo storico (scripts/aggiorna-storico.mjs).
 * @returns {Promise<Array<{ nodo, data: { da, a }, settore, generale: boolean, revocato: boolean, pagina: string }>>} pagina: l'indirizzo
 *   del dettaglio, l'unico posto con il giorno della revoca. In avvisi finisce che cosa non si è potuto leggere per intero.
 */
export async function leggiPeriodo({ dal, al, scarica, base = CGSSE_ELENCO, avvisi = [] }) {
  const lettore = creaLettore({ scarica, base, avvisi });
  const trasporti = await lettore.leggi(dal, al, {}, SETTORI_STORICO);
  const generali = [...await lettore.leggi(dal, al, {}, GENERALI_STORICO), ...await lettore.leggi(dal, al, { generale: true }, [])];
  const revocati = [...await lettore.leggi(dal, al, { revocati: true }, [...SETTORI_STORICO, ...GENERALI_STORICO]), ...await lettore.leggi(dal, al, { generale: true, revocati: true }, [])];
  const nodi = (righe) => new Set(righeUniche(righe).map((r) => r.nodo));
  const nodiGenerali = nodi(generali), nodiRevocati = nodi(revocati);
  return righeUniche([...trasporti, ...generali, ...revocati]).map((r) => ({
    nodo: r.nodo, data: r.data, settore: r.settore || '', generale: nodiGenerali.has(r.nodo), revocato: nodiRevocati.has(r.nodo),
    pagina: `${base.replace(/\/+$/, '')}/dettaglio-sciopero/${r.nodo}`,
  }));
}

/**
 * Legge dal calendario della Commissione tutte le righe dei trasporti da "oggi" a oggi + ORIZZONTE_GIORNI, più gli scioperi
 * generali e l'elenco dei revocati.
 * @param {object} o - { oggi, scarica: (url) => Promise<string>, base, orizzonte, log }
 * @returns {Promise<{ attive: object[], revocate: object[], dal: string, richieste: number, avvisi: string[] }>} dal: il primo
 *   giorno letto; uno sciopero cominciato prima non può comparire, anche se è ancora in corso
 */
export async function leggiCalendario({ oggi, scarica, base = CGSSE_ELENCO, orizzonte = ORIZZONTE_GIORNI, log = () => {} }) {
  // Si parte da una settimana fa: uno sciopero di più giorni già cominciato deve risultare ancora in calendario.
  const dal = aggiungiGiorni(oggi, -GIORNI_INDIETRO);
  const al = aggiungiGiorni(oggi, orizzonte);
  const avvisi = [];
  const lettore = creaLettore({ scarica, base, avvisi });
  const settori = [...SETTORI_TRASPORTI, ...SETTORI_GENERALI];
  const tutte = [...await lettore.leggi(dal, al, {}, settori), ...await lettore.leggi(dal, al, { generale: true }, [])];
  const conRevoca = [...await lettore.leggi(dal, al, { revocati: true }, settori), ...await lettore.leggi(dal, al, { generale: true, revocati: true }, [])];
  log(`Commissione di garanzia: ${lettore.richieste()} richieste`);

  // Si tengono solo gli scioperi non ancora finiti.
  const nonFinite = (righe) => righeUniche(righe).filter((r) => r.data.a >= oggi);
  const revocate = nonFinite(conRevoca);
  const nodiRevocati = new Set(revocate.map((r) => r.nodo));
  const attive = nonFinite(tutte).filter((r) => !nodiRevocati.has(r.nodo));
  if (attive.length + revocate.length > MASSIMO_RIGHE) throw new ErroreCgsse(`troppe righe dalla Commissione (${attive.length + revocate.length})`);
  return { attive, revocate, dal, richieste: lettore.richieste(), avvisi };
}

/**
 * Cerca nel calendario della Commissione alcuni scioperi dell'archivio (quelli che il Ministero ha tolto senza scriverli come
 * revocati). Una richiesta per ogni periodo diverso, poi l'abbinamento per nomi. Prima scelgono la loro riga gli altri scioperi
 * degli stessi giorni: una riga che è già di qualcuno non vale per quello che manca (ENAV sciopera spesso in più aeroporti insieme).
 * @param {object[]} o.altri - gli altri scioperi dell'archivio
 * @returns {Promise<Map<string, string>>} codice dell'archivio -> numero della Commissione
 */
export async function cercaScioperi(scioperi, { altri = [], scarica, base = CGSSE_ELENCO }) {
  const lettore = creaLettore({ scarica, base, avvisi: [] });
  const numero = (s) => (s.fonte === 'cgsse' ? String(s.id).slice(1) : s.cgsse?.nodo);
  const presi = new Set(altri.map(numero).filter(Boolean));
  const trovati = new Map();
  for (const periodo of new Set(scioperi.map((s) => `${s.inizio} ${s.fine}`))) {
    const [da, a] = periodo.split(' ');
    const qui = scioperi.filter((s) => s.inizio === da && s.fine === a);
    const vicini = altri.filter((s) => s.inizio === da && s.fine === a && !numero(s));
    const righe = righeUniche(await lettore.leggi(da, a, {}, [...SETTORI_TRASPORTI, ...SETTORI_GENERALI]))
      .filter((r) => r.data.da === da && r.data.a === a && !presi.has(r.nodo));
    for (const [i, j] of abbina([...vicini, ...qui].map(profiloSciopero), righe.map(profiloRiga))) {
      if (i >= vicini.length) trovati.set(qui[i - vicini.length].id, righe[j].nodo);
    }
  }
  return trovati;
}
