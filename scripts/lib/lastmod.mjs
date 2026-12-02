// Data dell'ultima modifica vera di ogni pagina, per il <lastmod> della sitemap.
// Bing: «lastmod must be set to the date the linked page was last modified, not when the sitemap is generated» e, se le
// date cambiano sempre, «we will suspect the validity of those dates and may disregard them». Prima ogni pagina di zona
// prendeva la data dell'ultimo cambio dei dati, anche quando la pagina non era cambiata.
// Funzioni senza rete e senza file, provate in test/lastmod.test.mjs.
import { aggiungiGiorni, istanteRoma } from './date.mjs';
import { toccaZona, toccaSettore } from '../../src/js/filtri.mjs';
import { GIORNI_LINEA } from '../../src/js/elenchi.mjs';

/**
 * L'ultimo istante in cui è cambiato il contenuto di una pagina di zona (home, città, regione, settore), senza contare
 * le parole relative («oggi», «domani») che cambiano ogni giorno. Il contenuto cambia:
 *   - quando cambia uno sciopero che la riguarda (modificato_il: arriva, cambia stato o data);
 *   - nei giorni in cui uno di quegli scioperi entra negli elenchi (giorniAvanti prima), diventa una scheda intera
 *     (dettaglio prima), entra nella linea dei prossimi giorni in alto (GIORNI_LINEA prima), diventa «domani», «oggi», e
 *     quando finisce ed esce dalla pagina (il giorno dopo l'ultimo).
 * Per uno sciopero rinviato contano anche i giorni della vecchia data, dove resta segnalato.
 * @param {Array} compatti - oggetti compatti di tutti gli scioperi (con id, zona, settore, da, a, inizio_precedente)
 * @param {Map<string, string>} modificati - id -> modificato_il (ISO) dallo sciopero completo
 * @param {string} oggi - YYYY-MM-DD, fuso di Roma
 * @param {Date} adesso - nessuna data dopo questo istante
 * @param {object} pagina - { zona, settori, giorniAvanti, dettaglio } come in scripts/lib/indexnow.mjs (pagineDiZona)
 * @returns {string|null} istante ISO, o null se nessuno sciopero riguarda la pagina
 */
export function ultimaModificaZona(compatti, modificati, oggi, adesso, { zona, settori, giorniAvanti, dettaglio = null }) {
  let ultimo = null;
  const considera = (istante) => {
    if (!istante || Number.isNaN(istante.getTime()) || istante > adesso) return;
    if (!ultimo || istante > ultimo) ultimo = istante;
  };
  const giorno = (iso) => { if (iso && iso <= oggi) considera(istanteRoma(iso)); };
  for (const s of compatti) {
    if (!toccaZona(s, zona) || !toccaSettore(s, settori)) continue;
    considera(new Date(modificati.get(s.id)));
    for (const primo of [s.da, s.inizio_precedente].filter(Boolean)) {
      giorno(aggiungiGiorni(primo, -giorniAvanti));
      if (dettaglio != null) giorno(aggiungiGiorni(primo, -dettaglio));
      giorno(aggiungiGiorni(primo, -GIORNI_LINEA));
      giorno(aggiungiGiorni(primo, -1));
      giorno(primo);
    }
    giorno(aggiungiGiorni(s.a, 1));
  }
  return ultimo ? ultimo.toISOString() : null;
}

/** Istante per la sitemap nel formato W3C con data e ora, come chiede Bing: «2026-12-01T09:38:53+00:00». */
export function lastmodSitemap(istante) {
  const d = new Date(istante);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace(/\.\d{3}Z$/, '+00:00');
}
