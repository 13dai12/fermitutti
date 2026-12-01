// Costruzione delle sezioni "Oggi", "Domani", "Prossimi giorni" (condivisa tra build e browser).
import { aggiungiGiorni, dataMedia } from './date.mjs';
import { toccaZona, toccaSettore, toccaGiorno, ordinaScioperi, perPasseggeri, attivoTra } from './filtri.mjs';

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
 */
export function principaleDi(settori) {
  return (s) => perPasseggeri(s) || Boolean(settori && settori.includes(s.settore));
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
 * e poi gli scioperi nazionali in righe brevi (vedi costruisciElenchi): sono gli stessi in tutte le città e regioni.
 * Settori: schede intere per 60 giorni, come prima, e poi righe brevi per tutti gli scioperi in calendario, così ogni
 * pagina di sciopero della sitemap ha almeno un link interno (Bing chiede link normali verso ogni pagina importante).
 * Li usano scripts/lib/pagine.mjs e scripts/lib/indexnow.mjs (pagineDiZona); il browser li legge da data-giorni e data-dettaglio.
 */
export const GIORNI_ZONA = 60;
export const GIORNI_SETTORE = 400;
export const GIORNI_DETTAGLIO = 7;

/**
 * Oltre `dettaglio` giorni gli scioperi nazionali diventano righe brevi (brevi, altriBrevi) con il link alla loro pagina,
 * mentre quelli della zona (regionali e locali) restano schede intere. I nazionali sono gli stessi in tutte le pagine di
 * città e regione: ripeterli per intero rendeva quelle pagine quasi uguali tra loro, e Bing scarta le pagine simili.
 */
function separaBrevi(g, oltre) {
  if (!oltre) return { ...g, brevi: [], altriBrevi: [] };
  const locale = (s) => s.zona !== 'nazionale';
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
 * @returns {{ sezioni: Array, conteggi: { oggi, domani, prossimi } }} ogni giorno: { giorno, principali, altri, brevi, altriBrevi }
 */
export function costruisciElenchi(scioperi, oggi, { zona = null, settori = null, giorniAvanti = 7, dettaglio = null } = {}) {
  const pertinenti = scioperi.filter((s) => toccaZona(s, zona) && toccaSettore(s, settori));
  const principale = principaleDi(settori);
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
  const giorniProssimi = giorniInteri.map((g) => separaBrevi({ giorno: g.giorno, ...raggruppati(g) }, limite != null && g.giorno > limite));
  const sezioni = [
    { id: 'oggi', titolo: 'Oggi', data: dataMedia(oggi), giorni: [separaBrevi({ giorno: oggi, ...raggruppati(diOggi) }, false)], vuoto: 'Nessuno sciopero in calendario per oggi.' },
    { id: 'domani', titolo: 'Domani', data: dataMedia(domani), giorni: [separaBrevi({ giorno: domani, ...raggruppati(diDomani) }, false)], vuoto: 'Nessuno sciopero in calendario per domani.' },
    {
      id: 'prossimi',
      titolo: giorniAvanti <= 7 ? 'Prossimi 7 giorni' : 'Più avanti',
      data: null,
      giorni: giorniProssimi,
      vuoto: giorniAvanti <= 7 ? 'Nessun altro sciopero in calendario nei prossimi 7 giorni.' : 'Nessun altro sciopero in calendario per ora.',
    },
  ];
  const conteggi = {
    oggi: contaNelGiorno(diOggi.principali, oggi),
    domani: contaNelGiorno(diDomani.principali, domani),
    prossimi: giorniInteri.reduce((n, g) => n + contaNelGiorno(g.principali, g.giorno), 0),
  };
  return { sezioni, conteggi };
}

/** "Nessuno sciopero" / "1 sciopero" / "3 scioperi". */
export function contaTesto(n) {
  if (n === 0) return 'nessuno sciopero';
  return n === 1 ? '1 sciopero' : `${n} scioperi`;
}
