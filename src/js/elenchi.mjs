// Costruzione delle sezioni "Oggi", "Domani", "Prossimi giorni" e della linea dei prossimi giorni (condivisa tra build e browser).
import { aggiungiGiorni, dataMedia, giornoSettimana } from './date.mjs';
import { toccaZona, toccaSettore, toccaGiorno, neiGiorniDi, ordinaScioperi, perPasseggeri, soloDiNome, attivo, attivoTra, giornoPieno, giornoParziale, inAltroAeroporto } from './filtri.mjs';

/** Chiave di uno sciopero per chi viaggia: due scioperi con la stessa chiave si distinguono solo per i sindacati. */
function firma(s) {
  return [s.settore, s.titolo, s.inizio, s.fine, s.da, s.a, s.orario, s.modalita, s.chi, s.stato, s.differito_a, s.inizio_precedente,
    s.garantite, s.nota_anticipo, s.esclusi_testo, s.esclude_trasporti].map((v) => (v == null ? '' : String(v))).join('|');
}

/**
 * Una scheda per gruppo di scioperi identici per chi viaggia (stesso giorno, luogo, orari e personale, sindacati diversi):
 * il primo fa da rappresentante e porta con sé l'elenco completo in `gruppo`. L'ordine resta quello di partenza.
 */
export function raggruppa(lista) {
  const perFirma = new Map();
  const uscita = [];
  for (const s of lista) {
    const k = firma(s);
    const esistente = perFirma.get(k);
    if (esistente) { esistente.gruppo.push(s); continue; }
    const voce = { ...s, gruppo: [s] };
    perFirma.set(k, voce);
    uscita.push(voce);
  }
  return uscita.map((v) => (v.gruppo.length > 1 ? v : v.gruppo[0]));
}

/**
 * Per ogni sciopero identico a un altro per chi viaggia (stessa firma, sindacati diversi), lo slug del rappresentante:
 * lo stesso delle schede, cioè il primo in ordinaScioperi (a parità di tutto, il codice del Ministero più basso).
 * Serve alla build per il canonical delle pagine doppie. @returns {Map<string, string>} slug -> slug del rappresentante
 */
export function rappresentanti(lista) {
  const perFirma = new Map();
  const uscita = new Map();
  for (const s of ordinaScioperi(lista)) {
    const k = firma(s);
    const primo = perFirma.get(k);
    if (primo) uscita.set(s.slug, primo.slug); else perFirma.set(k, s);
  }
  return uscita;
}

const raggruppati = (g) => ({ principali: raggruppa(g.principali), altri: raggruppa(g.altri) });

/**
 * Gli scioperi principali di una pagina: quelli che fermano chi viaggia. Nella pagina di un settore contano anche gli
 * scioperi di quel settore che di norma non fermano i passeggeri (merci, servizi in appalto): sono quelli che cerca chi la apre.
 * Non quelli che del settore portano solo il nome (soloDiNome).
 */
export function principaleDi(settori) {
  return (s) => perPasseggeri(s) || Boolean(settori && settori.includes(s.settore) && !soloDiNome(s));
}

function dividi(lista, principale) {
  const ordinata = ordinaScioperi(lista);
  return { principali: ordinata.filter(principale), altri: ordinata.filter((s) => !principale(s)) };
}

/** Quanti scioperi della lista si svolgono davvero nel giorno indicato (non quelli spostati da quel giorno). */
function contaNelGiorno(lista, giorno) {
  return lista.filter((s) => attivoTra(s, giorno)).length;
}

/**
 * Giorni degli elenchi nelle pagine di zona. Città e regioni: 60, con le schede intere per i primi GIORNI_DETTAGLIO giorni
 * e poi gli scioperi nazionali in una riga al giorno (vedi giornoLontano): sono gli stessi in tutte le città e regioni.
 * Settori: schede intere per 60 giorni, come prima, e poi righe brevi per tutti gli scioperi in calendario, così ogni
 * pagina di sciopero della sitemap ha almeno un link interno (Bing chiede link normali verso ogni pagina importante).
 * Li usano scripts/lib/pagine.mjs e scripts/lib/indexnow.mjs (pagineDiZona); il browser li legge da data-giorni e data-dettaglio.
 */
export const GIORNI_ZONA = 60;
export const GIORNI_SETTORE = 400;
export const GIORNI_DETTAGLIO = 7;
/** Giorni dopo oggi nella linea in alto delle pagine di zona: oggi più 7, gli stessi delle schede intere. */
export const GIORNI_LINEA = 7;
/** Quanti giorni di sciopero mostra «Più avanti» nella home, dopo i prossimi 7: così nelle feste la pagina non resta vuota. */
export const GIORNI_PIU_AVANTI = 4;

/**
 * Come va un giorno per chi viaggia, con le stesse regole della risposta in alto (src/js/risposta.mjs):
 * 'sciopero' se è un giorno ufficiale di uno sciopero; 'parte' se lo toccano solo l'anticipo o la coda di uno sciopero
 * (per alcuni settori, per esempio i treni dalle 21 della sera prima); 'nessuno' se no. Senza una zona (tutta Italia, i
 * settori) contano come 'sciopero' e 'parte' solo gli scioperi nazionali: un giorno con soli scioperi locali è 'locale'. Lo
 * sciopero di un aeroporto solo conta nella sua zona; nelle altre il giorno è 'aeroporto'.
 * @param {Array} lista - gli scioperi principali della pagina (zona e settore già filtrati)
 */
export function statoGiorno(lista, giorno, zona = null) {
  const pieni = lista.filter((s) => giornoPieno(s, giorno));
  const parziali = lista.filter((s) => giornoParziale(s, giorno));
  const conta = (s) => !inAltroAeroporto(s, zona) && (zona ? !inAltroComune(s, zona) : s.zona === 'nazionale');
  if (pieni.some(conta)) return 'sciopero';
  if (parziali.some(conta)) return 'parte';
  const altri = [...pieni, ...parziali];
  if (!altri.length) return 'nessuno';
  if (!zona) return 'locale';
  return altri.some((s) => inAltroComune(s, zona)) ? 'provincia' : 'aeroporto';
}

/**
 * Vero se nella pagina di una città lo sciopero è di un altro comune della provincia («bus a Civitavecchia» nella pagina di
 * Roma): si mostra, ma non fa dire «sciopero a Roma». Per un aeroporto conta la città che serve, non il comune dove sta
 * (inAltroAeroporto in filtri.mjs): quello di Orio al Serio è di Bergamo.
 */
export function inAltroComune(s, zona) {
  return Boolean(zona && zona.tipo === 'citta' && s.comune && !s.aeroporto);
}

/** Lo stato del giorno in parole, per chi legge con il sintetizzatore e per la legenda della linea. */
export const STATI_GIORNO = {
  sciopero: 'sciopero',
  parte: 'in parte, solo per alcuni settori',
  locale: 'solo scioperi locali',
  provincia: 'solo in altri comuni della provincia',
  aeroporto: 'solo in altri aeroporti',
  nessuno: 'nessuno sciopero',
};
const ABBREVIAZIONI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];

/**
 * La linea dei prossimi giorni: oggi e i GIORNI_LINEA giorni dopo, ognuno come una fermata.
 * @returns {{ fermate: Array<{ giorno, stato, sigla, numero, etichetta, ancora }>, legenda: string[] }}
 *   sigla: «oggi» o il giorno della settimana in breve; ancora: l'id della parte della pagina dove si legge lo sciopero
 *   di quel giorno (null se non c'è sciopero); legenda: gli stati presenti, sempre nello stesso ordine.
 */
function lineaGiorni(lista, oggi, zona, ancoraDi) {
  const fermate = [];
  for (let i = 0; i <= GIORNI_LINEA; i++) {
    const giorno = aggiungiGiorni(oggi, i);
    const stato = statoGiorno(lista, giorno, zona);
    const d = dataMedia(giorno);
    fermate.push({
      giorno,
      stato,
      sigla: i === 0 ? 'oggi' : ABBREVIAZIONI[giornoSettimana(giorno)],
      numero: Number(giorno.slice(8)),
      etichetta: `${i === 0 ? `oggi, ${d}` : (i === 1 ? `domani, ${d}` : d)}: ${STATI_GIORNO[stato]}`,
      ancora: stato === 'nessuno' ? null : ancoraDi(giorno),
    });
  }
  const presenti = new Set(fermate.map((f) => f.stato));
  return { fermate, legenda: Object.keys(STATI_GIORNO).filter((s) => presenti.has(s)) };
}

const locale = (s) => s.zona !== 'nazionale';
/** Gli scioperi di una zona. Quello di un aeroporto solo è di lì se è il suo aeroporto, comunque lo registri il Ministero. */
const dellaZona = (zona) => (s) => (s.aeroporto ? !inAltroAeroporto(s, zona) : locale(s));

/**
 * Un giorno oltre i primi `dettaglio` nella pagina di una città o di una regione. Gli scioperi della zona, compresi quelli del
 * suo aeroporto, restano schede intere; i nazionali e quelli degli aeroporti di altre città, uguali in più di cento pagine, stanno
 * in righe brevi insieme a quelli cominciati prima e ancora in corso (righeNazionali in schede.mjs); quelli nazionali che di
 * norma non toccano chi viaggia restano nelle pagine dei mesi. null se non resta niente da mostrare.
 */
function giornoLontano(g, continuano, zona) {
  const diQui = dellaZona(zona);
  const principali = g.principali.filter(diQui), altri = g.altri.filter(diQui);
  const brevi = [...g.principali, ...continuano].filter((s) => !diQui(s));
  if (!brevi.length && !principali.length && !altri.length) return null;
  return { ...g, principali, altri, brevi, altriBrevi: [], continuano: continuano.filter(diQui), riassunto: true };
}

/** Nelle pagine dei settori, oltre `dettaglio` giorni gli scioperi nazionali diventano righe brevi con il link alla loro pagina. */
function separaBrevi(g, oltre) {
  if (!oltre) return { ...g, brevi: [], altriBrevi: [] };
  return {
    ...g,
    principali: g.principali.filter(locale),
    altri: g.altri.filter(locale),
    brevi: g.principali.filter((s) => !locale(s)),
    altriBrevi: g.altri.filter((s) => !locale(s)),
  };
}

/**
 * @param {Array} scioperi - oggetti compatti
 * @param {string} oggi - YYYY-MM-DD (fuso di Roma)
 * @param {object} opzioni - { zona, settori, giorniAvanti: 7 per la home, 60 per città e regioni, di più per i settori,
 *   dettaglio: giorni con le schede intere per tutti; oltre, i nazionali in righe brevi (null: sempre schede intere) }
 * @returns {{ sezioni: Array, conteggi: { oggi, domani, prossimi }, linea }} sezioni: oggi, domani, prossimi e, nella home,
 *   avanti (i primi giorni di sciopero dopo i 7, in righe brevi); ogni giorno: { giorno, stato, principali, altri, brevi,
 *   altriBrevi, continuano, riassunto }; continuano: gli scioperi già mostrati più su (cominciati prima) che sono in corso anche
 *   quel giorno, così un giorno di sciopero non dice mai «Nessuno sciopero per chi viaggia»; linea: vedi lineaGiorni.
 */
export function costruisciElenchi(scioperi, oggi, { zona = null, settori = null, giorniAvanti = 7, dettaglio = null } = {}) {
  const pertinenti = scioperi.filter((s) => toccaZona(s, zona) && toccaSettore(s, settori)).map((s) => neiGiorniDi(s, settori));
  const principale = principaleDi(settori);
  const perChiViaggia = pertinenti.filter(principale);
  const domani = aggiungiGiorni(oggi, 1);
  const fine = aggiungiGiorni(oggi, giorniAvanti);
  const diOggi = dividi(pertinenti.filter((s) => toccaGiorno(s, oggi)), principale);
  const diDomani = dividi(pertinenti.filter((s) => toccaGiorno(s, domani)), principale);
  // Prossimi giorni: solo ciò che non è già nelle sezioni di oggi e domani, raggruppato per primo giorno.
  const giaMostrati = new Set([...diOggi.principali, ...diOggi.altri, ...diDomani.principali, ...diDomani.altri].map((s) => s.id));
  const gruppi = new Map();
  for (const s of pertinenti) {
    if (giaMostrati.has(s.id)) continue;
    let primo = null;
    if (s.da > domani && s.da <= fine) primo = s.da;
    else if (s.stato === 'differito' && s.inizio_precedente && s.inizio_precedente > domani && s.inizio_precedente <= fine) primo = s.inizio_precedente;
    if (!primo) continue;
    if (!gruppi.has(primo)) gruppi.set(primo, []);
    gruppi.get(primo).push(s);
  }
  // I conteggi restano per singolo sciopero, come nel calendario ufficiale; le schede invece raggruppano quelli identici.
  const giorniInteri = [...gruppi.keys()].sort().map((g) => ({ giorno: g, ...dividi(gruppi.get(g), principale) }));
  const limite = dettaglio == null ? null : aggiungiGiorni(oggi, dettaglio);
  // Dove si legge ogni sciopero: la sezione di oggi o di domani, oppure il suo primo giorno tra i prossimi (id dell'ancora).
  const posto = new Map();
  for (const s of [...diOggi.principali, ...diOggi.altri]) posto.set(s.id, 'oggi');
  for (const s of [...diDomani.principali, ...diDomani.altri]) if (!posto.has(s.id)) posto.set(s.id, 'domani');
  for (const g of giorniInteri) for (const s of [...g.principali, ...g.altri]) if (!posto.has(s.id)) posto.set(s.id, ancoraGiorno(g.giorno));
  let tralasciati = 0;
  const giorniProssimi = giorniInteri.map((g) => {
    const qui = new Set([...g.principali, ...g.altri].map((s) => s.id));
    const continuano = raggruppa(ordinaScioperi(perChiViaggia.filter((s) => attivoTra(s, g.giorno) && !qui.has(s.id) && posto.has(s.id))));
    const stato = statoGiorno(perChiViaggia, g.giorno, zona);
    const oltre = limite != null && g.giorno > limite;
    if (!oltre || !zona) return { ...separaBrevi({ giorno: g.giorno, ...raggruppati(g) }, oltre), stato, continuano };
    tralasciati += g.altri.filter((s) => !dellaZona(zona)(s)).length;
    return giornoLontano({ giorno: g.giorno, stato, ...raggruppati(g) }, continuano, zona);
  }).filter(Boolean);
  const conStato = (g) => ({ ...g, stato: statoGiorno(perChiViaggia, g.giorno, zona), continuano: [] });
  const sezioni = [
    { id: 'oggi', titolo: 'Oggi', data: dataMedia(oggi), giorni: [conStato(separaBrevi({ giorno: oggi, ...raggruppati(diOggi) }, false))], vuoto: 'Nessuno sciopero in calendario per oggi.' },
    { id: 'domani', titolo: 'Domani', data: dataMedia(domani), giorni: [conStato(separaBrevi({ giorno: domani, ...raggruppati(diDomani) }, false))], vuoto: 'Nessuno sciopero in calendario per domani.' },
    {
      id: 'prossimi',
      titolo: giorniAvanti <= 7 ? 'Prossimi 7 giorni' : 'Più avanti',
      data: null,
      giorni: giorniProssimi,
      vuoto: giorniAvanti <= 7 ? 'Nessun altro sciopero in calendario nei prossimi 7 giorni.' : (tralasciati ? 'Nessun altro sciopero per chi viaggia, per ora.' : 'Nessun altro sciopero in calendario per ora.'),
      tralasciati,
    },
  ];
  if (giorniAvanti <= 7) {
    const dopo = new Map();
    for (const s of perChiViaggia) {
      if (!attivo(s) || s.da <= fine) continue;
      if (!dopo.has(s.da)) dopo.set(s.da, []);
      dopo.get(s.da).push(s);
    }
    const giorni = [...dopo.keys()].sort().slice(0, GIORNI_PIU_AVANTI).map((giorno) => ({
      giorno, stato: statoGiorno(perChiViaggia, giorno, zona), principali: [], altri: [], brevi: raggruppa(ordinaScioperi(dopo.get(giorno))), altriBrevi: [],
      continuano: raggruppa(ordinaScioperi(perChiViaggia.filter((s) => s.da < giorno && attivoTra(s, giorno)))),
    }));
    if (giorni.length) sezioni.push({ id: 'avanti', titolo: 'Più avanti', data: null, giorni, vuoto: '' });
  }
  const conteggi = {
    oggi: contaNelGiorno(diOggi.principali, oggi),
    domani: contaNelGiorno(diDomani.principali, domani),
    prossimi: giorniInteri.reduce((n, g) => n + contaNelGiorno(g.principali, g.giorno), 0),
  };
  // L'ancora di un giorno della linea: la sua sezione se c'è, se no quella dove si legge il primo sciopero in corso.
  const conSezione = new Set(giorniInteri.map((g) => g.giorno));
  const ancoraDi = (giorno) => {
    if (giorno === oggi) return 'oggi';
    if (giorno === domani) return 'domani';
    if (conSezione.has(giorno)) return ancoraGiorno(giorno);
    const s = ordinaScioperi(perChiViaggia.filter((x) => attivoTra(x, giorno) && posto.has(x.id)))[0];
    return s ? posto.get(s.id) : null;
  };
  return { sezioni, conteggi, linea: lineaGiorni(perChiViaggia, oggi, zona, ancoraDi) };
}

/** L'id del titolo di un giorno tra i prossimi: «g-2026-12-04». */
export function ancoraGiorno(giorno) {
  return `g-${giorno}`;
}

/** "Nessuno sciopero" / "1 sciopero" / "3 scioperi". */
export function contaTesto(n) {
  if (n === 0) return 'nessuno sciopero';
  return n === 1 ? '1 sciopero' : `${n} scioperi`;
}
