// Contesto comune alla build e alla prova di costruzione: oggetti compatti, testi dei calendari e delle anteprime.
import { compatto, titoloScheda, titoloPagina, leggibile, orarioTesto, luogoTesto, etichetteDistintive, esclusiTesto } from './presenta.mjs';
import { elencoSettori, infoSettore } from './normalizza.mjs';
import { REGIONI, CITTA } from './luoghi.mjs';
import { fasceInUnaRiga } from './fasce.mjs';
import { dataLunga, dataMedia } from './date.mjs';
import { STATI, statoMostrato, spiegazioneStato } from '../../src/js/schede.mjs';
import { rappresentanti } from '../../src/js/elenchi.mjs';

/** storico: gli scioperi passati (scripts/lib/storico.mjs), o null se non ci sono: le pagine restano senza quelle parti. */
export function creaContesto({ archivio, stato = {}, oggi, sito, aff, versione, storico = null }) {
  const perSlug = new Map(archivio.scioperi.map((s) => [s.slug, s]));
  const compatti = archivio.scioperi.map((s) => compatto(s, perSlug));
  const compattiPerId = new Map(compatti.map((c) => [c.id, c]));
  // Pagine doppie degli scioperi. canonici: le copie identiche per chi viaggia (stesso sciopero, sindacati diversi) rimandano
  // con il canonical alla pagina del rappresentante, lo stesso delle schede. etichette: le pagine con lo stesso titolo
  // prendono una parola che le distingue (Bing chiede titoli unici).
  const canonici = rappresentanti(compatti);
  const etichette = etichetteDistintive(archivio.scioperi, (s) => `${prefissoTitolo(statoMostrato(compattiPerId.get(s.id), oggi))}${titoloPagina(s)}`, canonici);
  return { sito, versione, oggi, stato, aff, archivio, scioperi: archivio.scioperi, compatti, compattiPerId, perSlug, REGIONI, CITTA, settori: elencoSettori(), canonici, etichette, storico };
}

/** «REVOCATO: » o «RINVIATO: » davanti al titolo della pagina di uno sciopero, secondo lo stato mostrato. */
export function prefissoTitolo(stato) {
  return stato === 'revocato' ? 'REVOCATO: ' : (stato === 'differito' ? 'RINVIATO: ' : '');
}

/** Testi di un evento del calendario. */
export function testiEvento(ctx, s) {
  const { sito } = ctx;
  const c = ctx.compattiPerId.get(s.id);
  const nuovo = s.differito_a ? ctx.perSlug.get(s.differito_a) : null;
  let avviso = null;
  if (s.stato === 'revocato' || s.stato === 'rimosso') avviso = spiegazioneStato(s, s.stato);
  else if (nuovo) avviso = `sciopero rinviato a ${dataLunga(nuovo.inizio)}: ${sito.urlBase}/sciopero/${nuovo.slug}/`;
  else if (s.stato === 'differito' && s.inizio_precedente) avviso = `sciopero rinviato: prima era previsto per ${dataLunga(s.inizio_precedente)}.`;
  if (s.esclude_trasporti) avviso = esclusiTesto(s).replace(/^S/, 's');
  if (c.nota_anticipo && !avviso) avviso = c.nota_anticipo.replace(/^Attenzione: /, '');
  return {
    titolo: titoloScheda(s), chi: leggibile(s.categoria), orari: orarioTesto(s) || leggibile(s.modalita), settore: infoSettore(s.settore).nome,
    luogo: luogoTesto(s), fasce: fasceInUnaRiga(s), note: s.note ? leggibile(s.note) : null, sindacati: s.sindacati,
    url: `${sito.urlBase}/sciopero/${s.slug}/`, dominio: sito.dominio, avviso, daCommissione: s.fonte === 'cgsse',
  };
}

/** Parametri dell'immagine di anteprima di uno sciopero. */
export function datiAnteprima(ctx, s) {
  const c = ctx.compattiPerId.get(s.id);
  const st = c.stato === 'confermato' && c.a < ctx.oggi ? 'concluso' : c.stato;
  const quando = s.inizio === s.fine ? dataLunga(s.inizio) : `${dataMedia(s.inizio)} - ${dataLunga(s.fine)}`;
  return { stato: st, titolo: c.titolo, data: quando[0].toUpperCase() + quando.slice(1), dettaglio: [c.orario, c.chi].filter(Boolean).join(' · '), sito: ctx.sito };
}
