// Logica condivisa (build e browser): quali scioperi toccano una zona, un settore, un giorno.
// Nessun accesso al DOM né al file system: solo dati.
import { aggiungiGiorni } from './date.mjs';

/** Link ammessi nell'interfaccia: percorsi interni (mai "//dominio" o "/\\dominio"), ancore della pagina oppure https verso un host. */
export function hrefSicuro(url) {
  const s = String(url || '');
  if (/^\/(?![\/\\])[a-z0-9/#._-]*$/i.test(s)) return s;
  if (/^#[a-z][a-z0-9-]*$/i.test(s)) return s;
  if (/^https:\/\/[a-z0-9.-]+(\/[^\s"'<>\\]*)?$/i.test(s)) return s;
  return null;
}

/** Chiave di confronto per i luoghi: minuscolo, senza accenti e punteggiatura, senza articoli e preposizioni. */
export function chiaveLuogo(testo) {
  return String(testo ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !['di', 'del', 'della', 'nell', 'nel', 'e', 'd', 'l', 'provincia', 'citta', 'metropolitana'].includes(w))
    .join(' ');
}

function contiene(a, b) {
  const pa = a.split(' '), pb = new Set(b.split(' '));
  return pa.length > 0 && pa.every((p) => pb.has(p));
}

/** Vero se il nome della provincia del Ministero corrisponde alla provincia indicata (con tolleranza: "Bolzano/Bozen", "Monza e della Brianza"). */
export function stessaProvincia(provinciaMit, provinciaNostra) {
  const a = chiaveLuogo(provinciaMit), b = chiaveLuogo(provinciaNostra);
  if (!a || !b) return false;
  return a === b || contiene(a, b) || contiene(b, a);
}

export function stessaRegione(a, b) {
  return chiaveLuogo(a) === chiaveLuogo(b) && chiaveLuogo(a) !== '';
}

/**
 * Vero se lo sciopero riguarda la zona, o se nella zona si mostra con il suo nome (quello di un aeroporto solo).
 * zona: null (tutta Italia) | { tipo: 'citta', provincia, regione } | { tipo: 'regione', regione }
 */
export function toccaZona(s, zona) {
  if (!zona || s.zona === 'nazionale') return true;
  // Un aeroporto solo si mostra ovunque, comunque lo registri il Ministero («Italia», «Sicilia», «Locale»): un volo tocca due
  // città, e la risposta, la linea dei giorni e l'elenco di una pagina devono parlare degli stessi scioperi. Se è di casa o di
  // un'altra città lo dice inAltroAeroporto. Chi lavora solo con le merci interessa solo dove sta.
  if (s.aeroporto && (!s.solo_merci || !inAltroAeroporto(s, zona))) return true;
  if (zona.tipo === 'regione' || s.zona === 'regione') return stessaRegione(s.regione, zona.regione);
  return stessaProvincia(s.provincia, zona.provincia);
}

/** Settori per cui uno sciopero "Generale" o "Plurisettoriale" va mostrato. */
export function toccaSettore(s, settori) {
  if (!settori || settori.length === 0) return true;
  if (settori.includes(s.settore)) return true;
  if (s.settore !== 'generale' && s.settore !== 'piu-settori') return false;
  if (s.esclude_trasporti) return false;
  const esclusi = s.esclusi || [];
  const coinvolti = s.coinvolti; // null = non indicato: può toccare tutti
  return settori.some((x) => !esclusi.includes(x) && (coinvolti == null || coinvolti.includes(x)));
}

/** Il primo e l'ultimo giorno di una finestra oraria di uno sciopero (la fine è esclusa: «…T00:00» è ancora la sera prima). */
export function giorniFinestra(f) {
  return [f.dal.slice(0, 10), f.tipo === 'orario' && f.al.endsWith('T00:00') ? aggiungiGiorni(f.al.slice(0, 10), -1) : f.al.slice(0, 10)];
}

/** Le finestre di uno sciopero in corso in un giorno: [[mezzo, finestra], …]. */
export function finestreDelGiorno(s, giorno) {
  return Object.entries(s.finestre || {}).filter(([, f]) => { const [dal, al] = giorniFinestra(f); return dal <= giorno && giorno <= al; });
}

/** Fino a quando durano le astensioni in corso in quel giorno: non la fine dello sciopero, se poi si fermano altri mezzi. */
export function ultimoGiornoDa(s, giorno) {
  return finestreDelGiorno(s, giorno).map(([, f]) => giorniFinestra(f)[1]).sort().pop() || s.a;
}

/** Vero se i mezzi scioperano in giorni diversi, senza un giorno in comune («1/2 FERROVIARIO … - 3/2 AEREO …»). */
export function giorniSeparati(finestre) {
  const periodi = Object.values(finestre || {}).map(giorniFinestra);
  return periodi.some(([dal]) => periodi.some(([, al]) => al < dal));
}

/**
 * Uno sciopero di più mezzi con un giorno diverso per ognuno («1/2 FERROVIARIO … - 3/2 AEREO …»), visto da chi ha scelto dei
 * settori: contano i giorni di quei mezzi, non il primo e nemmeno l'ultimo dello sciopero. In tutti gli altri casi resta com'è.
 */
export function neiGiorniDi(s, settori) {
  if (!settori || !settori.length || !s.finestre || (s.settore !== 'piu-settori' && s.settore !== 'generale')) return s;
  // Di un mezzo di cui il testo non dice bene il giorno non si toglie nessun giorno.
  if (settori.some((x) => s.finestre[x]?.motivo === 'testo non chiaro')) return s;
  const periodi = settori.map((x) => s.finestre[x]).filter(Boolean).map(giorniFinestra);
  if (!periodi.length || (!giorniSeparati(s.finestre) && periodi.some(([dal, al]) => dal <= s.fine && al >= s.inizio))) return s;
  const da = periodi.map((p) => p[0]).sort()[0], a = periodi.map((p) => p[1]).sort().at(-1);
  return { ...s, inizio: da, fine: a, da, a, nota_anticipo: null };
}

/** Vero se lo sciopero tocca il giorno (anche il giorno della vecchia data se è stato rinviato). */
export function toccaGiorno(s, giorno) {
  if (s.da <= giorno && giorno <= s.a) return true;
  return s.stato === 'differito' && s.inizio_precedente === giorno;
}

export function toccaPeriodo(s, dal, al) {
  if (s.da <= al && s.a >= dal) return true;
  return s.stato === 'differito' && s.inizio_precedente != null && s.inizio_precedente >= dal && s.inizio_precedente <= al;
}

const PRIORITA_SETTORI = ['treni', 'bus-metro', 'aerei', 'traghetti', 'generale', 'piu-settori', 'taxi', 'ncc', 'autostrade', 'servizi-ferroviari', 'elicotteri', 'merci', 'altro'];
const PRIORITA_STATO = { confermato: 0, differito: 1, revocato: 2, rimosso: 3, concluso: 4 };

export function ordinaScioperi(lista) {
  return [...lista].sort((x, y) => x.inizio.localeCompare(y.inizio)
    || (PRIORITA_STATO[x.stato] ?? 9) - (PRIORITA_STATO[y.stato] ?? 9)
    || PRIORITA_SETTORI.indexOf(x.settore) - PRIORITA_SETTORI.indexOf(y.settore)
    || String(x.id).localeCompare(String(y.id), 'it', { numeric: true }));
}

/**
 * Uno sciopero conta per chi viaggia? No le merci (anche negli aeroporti: s.solo_merci), i servizi in appalto, gli scioperi
 * che escludono i trasporti, quelli che nel testo ufficiale escludono tutti i mezzi dei passeggeri («ESCLUSO SERVIZIO TRASPORTO
 * PASSEGGERI») e quelli di un servizio su un solo tratto di autostrada (s.tratta), che non fermano chi viaggia nel resto d'Italia.
 */
export function perPasseggeri(s) {
  if (s.settore === 'merci' || s.solo_merci || s.settore === 'servizi-ferroviari' || s.esclude_trasporti || s.tratta) return false;
  const esclusi = s.esclusi || [];
  return !['treni', 'bus-metro', 'aerei', 'traghetti'].every((x) => esclusi.includes(x));
}

/**
 * Del suo settore porta solo il nome: il testo ufficiale lo tiene fuori («ESCLUSO … GLI SCALI AEROPORTUALI») o parla solo di chi in
 * aeroporto carica le merci. Nemmeno nella pagina degli aerei fa dire «c'è sciopero degli aerei»: chi la apre vuole sapere se si vola.
 */
export function soloDiNome(s) {
  return Boolean(s.solo_merci) || (s.esclusi || []).includes(s.settore);
}

/** Uno sciopero attivo (non revocato, non tolto). */
export function attivo(s) {
  return s.stato === 'confermato' || (s.stato === 'differito' && !s.differito_a);
}

/**
 * Vero se lo sciopero è attivo e si svolge davvero tra i due giorni indicati. A differenza di toccaGiorno e toccaPeriodo
 * non conta il giorno da cui uno sciopero è stato spostato: lì la scheda «Rinviato» si mostra, ma lo sciopero non c'è.
 */
export function attivoTra(s, dal, al = dal) {
  return attivo(s) && s.da <= al && s.a >= dal;
}

/** Il giorno è tra quelli ufficiali dello sciopero (attivo). */
export function giornoPieno(s, giorno) {
  return attivo(s) && s.inizio <= giorno && giorno <= s.fine;
}

/**
 * Il giorno è toccato solo da un anticipo o da una coda dello sciopero, per alcuni settori (per esempio i treni dalle 21
 * della sera prima): il Ministero dà un solo giorno di inizio, quindi quel giorno non è mai un giorno di sciopero pieno.
 */
export function giornoParziale(s, giorno) {
  return attivoTra(s, giorno) && !(s.inizio <= giorno && giorno <= s.fine);
}

/**
 * Lo sciopero di un aeroporto solo (s.aeroporto, letto nel testo ufficiale) vale lì. Nelle altre zone, e per tutta Italia, si
 * mostra con il suo nome, perché un volo può partire da qui e arrivare là, ma non fa dire «c'è sciopero a Palermo».
 */
export function inAltroAeroporto(s, zona) {
  if (!s.aeroporto) return false;
  if (!zona) return true;
  if (zona.tipo === 'regione') return !stessaRegione(s.aeroporto.regione, zona.regione);
  return !s.aeroporto.province.some((p) => stessaProvincia(p, zona.provincia));
}

/** Da quando a quando dura una finestra. Se il testo ufficiale non dice le ore, i suoi giorni per intero. */
const estremi = (f) => (f.tipo === 'orario' ? [f.dal, f.al] : [`${f.dal}T00:00`, `${aggiungiGiorni(f.al, 1)}T00:00`]);

/**
 * Gli scioperi da nominare: via quelli degli aerei di un aeroporto o di una zona che stanno già dentro uno sciopero di tutti gli
 * aerei d'Italia. Ci stanno dentro solo se quello è davvero di tutti (s.tutti_gli_aerei: non di una compagnia sola o di un centro di controllo) e dura
 * almeno le stesse ore. Se no si nominano tutti e due: quattro ore in tutta Italia non dicono che a Napoli dura tutto il giorno.
 */
export function daNominare(lista, altri = lista) {
  const grandi = altri.filter((s) => s.tutti_gli_aerei && attivo(s) && ['orario', 'giornata'].includes(s.finestre?.aerei?.tipo)).map((s) => estremi(s.finestre.aerei));
  return lista.filter((s) => {
    const soloLi = s.aeroporto || (s.settore === 'aerei' && s.zona !== 'nazionale');
    if (!soloLi || !s.finestre?.aerei) return true;
    const [da, a] = estremi(s.finestre.aerei);
    return !grandi.some(([x, y]) => x <= da && a <= y);
  });
}

/** Dove, per uno o più scioperi di aeroporti: «all'aeroporto di Napoli», «agli aeroporti di Napoli, Bari e Milano Linate» (fino a quattro). */
export function aeroportiInParole(lista) {
  if (lista.every((s) => s.titolo === lista[0].titolo)) return lista[0].titolo.replace(/^Aerei /, '');
  const nomi = [...new Set(lista.flatMap((s) => s.aeroporto.nomi))];
  return nomi.length > 4 ? 'in diversi aeroporti' : `agli aeroporti di ${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}`;
}
