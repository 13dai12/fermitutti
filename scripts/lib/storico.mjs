// Lo storico: che fine hanno fatto gli scioperi annunciati, dal 2014 a ieri. È quello che il calendario ufficiale non dice:
// il Ministero pubblica ogni sciopero con il suo esito, ma nessuno conta quanti se ne fanno davvero.
// Due file, presi da fonti ufficiali con scripts/aggiorna-storico.mjs:
// - data/storico.csv: il calendario del Ministero dal 2014, una riga per proclamazione, con l'esito scritto dal Ministero;
// - data/revoche.csv: il calendario della Commissione di garanzia dal 2025, che dice anche in che giorno è arrivata la revoca.
// Parole: «ritirato» vuol dire revocato, sospeso o rinviato, perché il Ministero li mette insieme nello stesso stato; «fatto»
// vuol dire che per il Ministero lo sciopero si è svolto, non quante persone hanno aderito.
// Regole: nessuna previsione e nessuna classifica dei sindacati; niente percentuali sotto MINIMO_QUOTA casi.
// Funzioni senza rete e senza file, provate in test/storico.test.mjs.
import { infoSettore, zonaDi } from './normalizza.mjs';
import { settoreDaCgsse } from './cgsse.mjs';
import { cittaDaProvincia, regioneDaNome } from './luoghi.mjs';
import { isoValida, aggiungiGiorni, differenzaGiorni, giornoSettimana } from './date.mjs';
import { aeroportiNominati } from './aeroporti.mjs';

export const COLONNE_STORICO = ['inizio', 'fine', 'esito', 'settore', 'rilevanza', 'regione', 'provincia', 'sindacati', 'categoria', 'modalita', 'proclamazione'];
export const COLONNE_REVOCHE = ['codice', 'inizio', 'settore', 'generale', 'esito', 'revoca'];
export const ESITI = ['fatto', 'ritirato', 'in attesa'];
/** Sotto questo numero di scioperi non si danno percentuali: si dicono solo i numeri. */
export const MINIMO_QUOTA = 20;
/** Sotto questo numero il conto alla rovescia di un settore non è affidabile: si usa quello di tutti i settori. */
export const MINIMO_CURVA = 40;
/**
 * Le tappe del conto alla rovescia, in giorni prima dello sciopero. La prima è l'annuncio. Non si va oltre i 10 giorni perché
 * per legge uno sciopero dei trasporti va annunciato almeno 10 giorni prima: da lì in poi li contiamo tutti.
 */
export const TAPPE = [null, 10, 7, 5, 3, 1];
/**
 * Chi annuncia con meno dei 10 giorni di legge non è come gli altri, e i due gruppi vanno in modo opposto: quelli annunciati
 * nei 3 giorni prima si fanno quasi tutti, quelli annunciati da 4 a 9 giorni prima si ritirano quasi due volte su tre
 * (controllato il 24 dicembre 2026: 179 su 199 e 43 su 121).
 */
export const ANTICIPI_CORTI = [[0, 3], [4, 9]];

// ---------- CSV (RFC 4180) ----------

export function leggiCsv(testo, separatore = ',') {
  const t = String(testo ?? '');
  const righe = [];
  let riga = [], campo = '', dentro = false;
  for (let i = t.charCodeAt(0) === 0xfeff ? 1 : 0; i < t.length; i++) {
    const c = t[i];
    if (dentro) {
      if (c !== '"') campo += c;
      else if (t[i + 1] === '"') { campo += '"'; i++; } else dentro = false;
    } else if (c === '"') dentro = true;
    else if (c === separatore) { riga.push(campo); campo = ''; }
    else if (c === '\n') { riga.push(campo); righe.push(riga); riga = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || riga.length) { riga.push(campo); righe.push(riga); }
  if (!righe.length) return [];
  const [colonne, ...resto] = righe;
  return resto.map((r) => {
    if (r.length !== colonne.length) throw new Error(`CSV: riga con ${r.length} campi invece di ${colonne.length} (${r[0]})`);
    return Object.fromEntries(colonne.map((k, i) => [k, r[i]]));
  });
}

export function scriviCsv(colonne, righe, separatore = ',') {
  const cella = (v) => {
    const s = String(v ?? '');
    return s.includes(separatore) || /["\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return `${[colonne, ...righe.map((r) => colonne.map((k) => r[k]))].map((r) => r.map(cella).join(separatore)).join('\n')}\n`;
}

// ---------- controlli ----------

const TESTO_VIETATO = (s) => [...s].some((c) => { const n = c.codePointAt(0); return n < 32 || n === 60 || n === 62 || (n >= 127 && n < 160); });

/** Lancia un errore se una riga dello storico non è come ci si aspetta: meglio nessuna statistica che una sbagliata. */
export function validaStorico(righe, { minimo = 1000 } = {}) {
  if (righe.length < minimo) throw new Error(`storico: solo ${righe.length} righe`);
  for (const [i, r] of righe.entries()) {
    const dove = `storico, riga ${i + 2}`;
    for (const k of COLONNE_STORICO) if (typeof r[k] !== 'string') throw new Error(`${dove}: manca ${k}`);
    if (!isoValida(r.inizio) || !isoValida(r.fine) || r.fine < r.inizio) throw new Error(`${dove}: date non valide`);
    if (r.proclamazione && !isoValida(r.proclamazione)) throw new Error(`${dove}: data di proclamazione non valida`);
    if (!ESITI.includes(r.esito)) throw new Error(`${dove}: esito sconosciuto`);
    if (!infoSettore(r.settore).noto) throw new Error(`${dove}: settore sconosciuto`);
    if (COLONNE_STORICO.some((k) => TESTO_VIETATO(r[k]))) throw new Error(`${dove}: caratteri non ammessi`);
    if (i && r.inizio < righe[i - 1].inizio) throw new Error(`${dove}: righe non in ordine di data`);
  }
  return righe;
}

export function validaRevoche(righe, { minimo = 100 } = {}) {
  if (righe.length < minimo) throw new Error(`revoche: solo ${righe.length} righe`);
  const visti = new Set();
  for (const [i, r] of righe.entries()) {
    const dove = `revoche, riga ${i + 2}`;
    for (const k of COLONNE_REVOCHE) if (typeof r[k] !== 'string') throw new Error(`${dove}: manca ${k}`);
    if (!/^\d{1,9}$/.test(r.codice) || visti.has(r.codice)) throw new Error(`${dove}: codice non valido o ripetuto`);
    visti.add(r.codice);
    if (!isoValida(r.inizio)) throw new Error(`${dove}: data non valida`);
    if (r.esito !== 'fatto' && r.esito !== 'ritirato') throw new Error(`${dove}: esito sconosciuto`);
    if (r.revoca && (!isoValida(r.revoca) || r.esito !== 'ritirato')) throw new Error(`${dove}: data di revoca non valida`);
    if (!['', '1'].includes(r.generale) || TESTO_VIETATO(r.settore)) throw new Error(`${dove}: settore non valido`);
  }
  return righe;
}

export function preparaAziende(elenco) {
  const nomi = new Set();
  return elenco.map((a) => {
    if (!a.nome || !a.cerca || nomi.has(a.nome)) throw new Error(`aziende_storico.json: voce non valida o ripetuta (${a.nome})`);
    nomi.add(a.nome);
    for (const r of a.regioni || []) if (r !== 'Italia' && !regioneDaNome(r)) throw new Error(`aziende_storico.json: regione sconosciuta in ${a.nome}`);
    return { ...a, re: new RegExp(a.cerca) };
  });
}

/** Le aziende nominate nel testo ufficiale di uno sciopero (può nominarne più d'una). */
export function aziendeDi({ categoria, settore, regione }, aziende) {
  const t = String(categoria ?? '').toUpperCase().replace(/\s+/g, ' ');
  return aziende.filter((a) => (!a.settori || a.settori.includes(settore)) && (!a.regioni || a.regioni.includes(regione || 'Italia')) && a.re.test(t)).map((a) => a.nome);
}

// ---------- numeri ----------

/** Percentuale intera: mai 100 se ne manca uno, mai 0 se ce n'è uno. */
export function quota(parte, totale) {
  if (!totale) return null;
  const q = Math.round((100 * parte) / totale);
  if (q === 100 && parte < totale) return 99;
  if (q === 0 && parte > 0) return 1;
  return q;
}

/** Quanti annunciati, quanti fatti, quanti ritirati. Quelli senza esito («in attesa») non contano. */
export function conta(righe) {
  let fatti = 0, ritirati = 0;
  for (const r of righe) { if (r.esito === 'fatto') fatti++; else if (r.esito === 'ritirato') ritirati++; }
  const annunciati = fatti + ritirati;
  return { annunciati, fatti, ritirati, quotaRitirati: quota(ritirati, annunciati), quotaFatti: quota(fatti, annunciati) };
}

function mediana(numeri) {
  if (!numeri.length) return null;
  const n = [...numeri].sort((a, b) => a - b), m = n.length >> 1;
  return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2;
}

/**
 * Le ore di sciopero scritte all'inizio delle modalità («4 ORE: DALLE…», «1 ORA: DALLE…», «ULTIME 4 ORE DEL TURNO»); 24 per
 * l'intera giornata; null se non c'è scritto. Oltre le 72 ore non è uno sciopero solo («360 ORE»: lo straordinario di due settimane).
 */
export function oreDi(modalita) {
  const t = String(modalita ?? '').toUpperCase().trim();
  const m = /^(?:(?:ULTIM|PRIM)[AE]\s+)?(\d{1,3})\s+OR[AE]\b/.exec(t);
  if (m) return +m[1] >= 1 && +m[1] <= 72 ? +m[1] : null;
  return /^(INTERA (GIORNATA|PRESTAZIONE)|INTERO TURNO)/.test(t) ? 24 : null;
}

/**
 * Dai testi dei due file allo storico pronto per le pagine. Lancia un errore se qualcosa non torna.
 * Si contano solo gli scioperi prima di `oggi`: così la build con OGGI è ripetibile e un file più nuovo non cambia il passato.
 */
export function creaStorico({ storicoCsv, revocheCsv, aziende, oggi = '9999-12-31', minimi = {} }) {
  const elenco = preparaAziende(aziende);
  const righe = validaStorico(leggiCsv(storicoCsv), { minimo: minimi.storico }).filter((r) => r.inizio < oggi).map((r) => {
    const settore = infoSettore(r.settore).slug;
    const zona = zonaDi(r.regione, r.provincia);
    return {
      ...r, nomeSettore: r.settore, settore, zona: zona.tipo, regione: zona.regione, provincia: zona.provincia, anno: +r.inizio.slice(0, 4),
      citta: zona.provincia ? cittaDaProvincia(zona.provincia)?.slug ?? null : null, ore: oreDi(r.modalita),
      aziende: aziendeDi({ categoria: r.categoria, settore, regione: zona.regione }, elenco), aeroporti: aeroportiNominati(r.categoria, settore).map((a) => a.nome), originali: { regione: r.regione, provincia: r.provincia },
    };
  });
  const revoche = validaRevoche(leggiCsv(revocheCsv), { minimo: minimi.revoche }).filter((r) => r.inizio < oggi)
    .map((r) => ({ inizio: r.inizio, esito: r.esito, settori: settoriDaCommissione(r), giorni: r.revoca ? differenzaGiorni(r.revoca, r.inizio) : null, originali: r }));
  const conEsito = righe.filter((r) => r.esito !== 'in attesa');
  if (!conEsito.length || !revoche.length) throw new Error('storico: nessuno sciopero prima di oggi');
  // Gli anni interi: servono per le medie (l'anno in corso è a metà, un anno appena cominciato non dice niente).
  const primoAnno = conEsito[0].anno, ultimoAnno = conEsito[conEsito.length - 1].anno;
  const anniInteri = [];
  for (let a = primoAnno; `${a}-12-31` < oggi && a <= ultimoAnno; a++) anniInteri.push(a);
  return {
    righe, conEsito, revoche, aziende: elenco, totale: conta(conEsito), primoAnno, ultimoAnno, anniInteri,
    dal: conEsito[0].inizio, al: conEsito[conEsito.length - 1].inizio, inAttesa: righe.length - conEsito.length,
    revocheDal: revoche[0].inizio, revocheAl: revoche[revoche.length - 1].inizio,
  };
}

/**
 * I settori toccati da uno sciopero della Commissione. Uno sciopero di treni e merci su rotaia conta per tutti e due: per chi
 * viaggia è uno sciopero dei treni. E conta anche tra quelli di più settori. Gli scioperi generali stanno a parte: si ritirano
 * molto meno degli altri.
 */
function settoriDaCommissione(r) {
  if (r.generale) return ['generale'];
  const s = settoreDaCgsse(r.settore);
  return s ? [...new Set([infoSettore(s.settore).slug, ...(s.coinvolti || [])])] : ['altro'];
}

export function perAnno(righe, primo, ultimo) {
  const anni = [];
  for (let a = primo; a <= ultimo; a++) anni.push({ anno: a, ...conta(righe.filter((r) => r.anno === a)) });
  return anni;
}

/** Gli scioperi fatti, giorno per giorno della settimana (da lunedì), contando il giorno di inizio. */
export function perGiorno(righe) {
  const n = Array(7).fill(0);
  for (const r of righe) if (r.esito === 'fatto') n[(giornoSettimana(r.inizio) + 6) % 7]++;
  const totale = n.reduce((a, b) => a + b, 0);
  return n.map((fatti, i) => ({ giorno: (i + 1) % 7, fatti, quota: quota(fatti, totale) }));
}

/** La media degli scioperi fatti in ogni mese, solo sugli anni interi. */
export function perMese(righe, anniInteri) {
  const n = Array(12).fill(0);
  for (const r of righe) if (r.esito === 'fatto' && anniInteri.includes(r.anno)) n[+r.inizio.slice(5, 7) - 1]++;
  return n.map((x, i) => ({ mese: i, media: anniInteri.length ? x / anniInteri.length : 0 }));
}

/** Quanto durano gli scioperi fatti: fino a 4 ore, da 5 a 8, da 9 a 23, 24 ore o più (o l'intera giornata). */
export function perDurata(righe) {
  const fatti = righe.filter((r) => r.esito === 'fatto' && r.ore !== null);
  const gruppi = [['al massimo 4 ore', (o) => o <= 4], ['da 5 a 8 ore', (o) => o >= 5 && o <= 8], ['da 9 a 23 ore', (o) => o >= 9 && o < 24], ['tutta la giornata o di più', (o) => o >= 24]];
  return gruppi.map(([nome, vale]) => { const n = fatti.filter((r) => vale(r.ore)).length; return { nome, fatti: n, quota: quota(n, fatti.length) }; });
}

/** Le aziende (o gli aeroporti) nominate più spesso, dalla più citata: solo quelle con almeno `minimo` scioperi. */
export function perAzienda(righe, { minimo = 3, massimo = Infinity, campo = 'aziende' } = {}) {
  const gruppi = new Map();
  for (const r of righe) for (const a of r[campo]) { if (!gruppi.has(a)) gruppi.set(a, []); gruppi.get(a).push(r); }
  return [...gruppi].map(([nome, l]) => ({ nome, ...conta(l) })).filter((x) => x.annunciati >= minimo)
    .sort((a, b) => b.annunciati - a.annunciati || a.nome.localeCompare(b.nome, 'it')).slice(0, massimo);
}

/** Gli scioperi annunciati con un anticipo da `da` a `a` giorni. */
export function conAnticipo(righe, da, a) {
  return righe.filter((r) => {
    const g = r.proclamazione ? differenzaGiorni(r.proclamazione, r.inizio) : -1;
    return g >= da && g <= a;
  });
}

/** Quanti giorni prima viene annunciato uno sciopero: la mediana. */
export function anticipoAnnuncio(righe) {
  return mediana(righe.filter((r) => r.proclamazione).map((r) => differenzaGiorni(r.proclamazione, r.inizio)).filter((g) => g >= 0 && g < 200));
}

/** I giorni di un anno con almeno uno sciopero fatto in corso, da qualche parte in Italia: uno dalle 21 alle 21 ne prende due. */
export function giorniConSciopero(righe, anno) {
  const giorni = new Set();
  for (const r of righe) {
    if (r.esito !== 'fatto') continue;
    for (let g = r.inizio; g <= r.fine; g = aggiungiGiorni(g, 1)) if (g.startsWith(`${anno}-`)) giorni.add(g);
  }
  return giorni.size;
}

/**
 * Il conto alla rovescia: se a N giorni dalla data uno sciopero è ancora confermato, quante volte poi si è fatto?
 * Per ogni tappa si contano gli scioperi fatti più quelli ritirati dopo quel giorno. Un ritiro senza data (non succede quasi
 * mai) conta come arrivato all'ultimo, così la quota non è mai troppo ottimista.
 */
export function contoAllaRovescia(revoche, settore = null, tappe = TAPPE) {
  const lista = settore ? revoche.filter((r) => r.settori.includes(settore)) : revoche;
  const fatti = lista.filter((r) => r.esito === 'fatto').length;
  const ritirati = lista.filter((r) => r.esito === 'ritirato');
  return {
    casi: lista.length, fatti, ritirati: ritirati.length,
    tappe: tappe.map((giorni) => {
      const dopo = giorni === null ? ritirati.length : ritirati.filter((r) => r.giorni === null || r.giorni < giorni).length;
      return { giorni, confermati: fatti + dopo, fatti, quota: quota(fatti, fatti + dopo) };
    }),
  };
}

/** Quante revoche arrivano almeno N giorni prima dello sciopero, in percentuale (di un settore, o di tutti). */
export function revochePrimaDi(revoche, giorni, settore = null) {
  const r = revoche.filter((x) => x.giorni !== null && (!settore || x.settori.includes(settore)));
  return quota(r.filter((x) => x.giorni >= giorni).length, r.length);
}

/**
 * Dopo un ritiro spesso lo sciopero torna: quante volte, entro `giorni`, ne arriva un altro uguale (stesso personale, stesso
 * settore, stessa zona)? Lo stesso conto sugli scioperi fatti serve da confronto. Gli ultimi `giorni` non contano, perché
 * quello che viene dopo non si sa ancora.
 */
export function seguitiDaUnoUguale(storico, giorni = 30) {
  const gruppi = new Map();
  for (const r of storico.righe) {
    const k = [r.settore, r.regione, r.provincia, r.categoria.replace(/\s+/g, ' ').trim()].join('|');
    if (!gruppi.has(k)) gruppi.set(k, []);
    gruppi.get(k).push(r);
  }
  const conti = { fatto: [0, 0], ritirato: [0, 0] };
  for (const g of gruppi.values()) for (const r of g) {
    if (!conti[r.esito] || differenzaGiorni(r.inizio, storico.al) < giorni) continue;
    conti[r.esito][0]++;
    if (g.some((x) => x.inizio > r.inizio && differenzaGiorni(r.inizio, x.inizio) <= giorni)) conti[r.esito][1]++;
  }
  return { ritirati: quota(conti.ritirato[1], conti.ritirato[0]), fatti: quota(conti.fatto[1], conti.fatto[0]), casi: conti.ritirato[0] };
}
