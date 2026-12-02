// Avvisi IndexNow (Bing, Yandex, Seznam, Naver, Yep...): quali pagine sono cambiate tra due versioni del sito.
// Le regole del protocollo (indexnow.org) chiedono di mandare solo le pagine il cui contenuto è cambiato e di non mandare
// la stessa pagina più volte al giorno senza motivo. Funzioni senza rete e senza file, provate in test/indexnow.test.mjs.
import { createHash } from 'node:crypto';
import { CITTA, REGIONI } from './luoghi.mjs';
import { elencoSettori } from './normalizza.mjs';
import { compatto } from './presenta.mjs';
import { costruisciElenchi, GIORNI_ZONA, GIORNI_SETTORE, GIORNI_DETTAGLIO } from '../../src/js/elenchi.mjs';
import { rispostaDomani, prossimiScioperi } from '../../src/js/risposta.mjs';
import { toccaZona, toccaSettore, attivoTra } from '../../src/js/filtri.mjs';
import { aggiungiGiorni } from './date.mjs';

/**
 * Impronta del commit pubblicato (variabile CF_PAGES_COMMIT_SHA di Cloudflare Pages), scritta dalla build in
 * /dati/stato.json: così l'avviso sa quando quel commit è online. Si pubblica l'impronta e non il codice del commit,
 * che porterebbe dritto al repository: il sito non lo nomina, per scelta del proprietario.
 */
export function improntaCommit(commit) {
  return typeof commit === 'string' && /^[0-9a-f]{40}$/.test(commit) ? createHash('sha256').update(commit).digest('hex').slice(0, 16) : null;
}

/** Le pagine di zona (home, città, regioni, settori) con i filtri dei loro elenchi, come in scripts/lib/pagine.mjs. */
export function pagineDiZona() {
  return [
    { percorso: '/', zona: null, settori: null, giorniAvanti: 7, dettaglio: null },
    ...CITTA.map((c) => ({ percorso: `/citta/${c.slug}/`, zona: { tipo: 'citta', provincia: c.provincia, regione: c.regione }, settori: null, giorniAvanti: GIORNI_ZONA, dettaglio: GIORNI_DETTAGLIO })),
    ...REGIONI.map((r) => ({ percorso: `/regione/${r.slug}/`, zona: { tipo: 'regione', regione: r.nome }, settori: null, giorniAvanti: GIORNI_ZONA, dettaglio: GIORNI_DETTAGLIO })),
    ...elencoSettori().map((s) => ({ percorso: `/settore/${s.slug}/`, zona: null, settori: [s.slug], giorniAvanti: GIORNI_SETTORE, dettaglio: GIORNI_ZONA })),
  ];
}

/**
 * Cosa mostra una pagina di zona, senza le date relative («oggi», «domani»): due firme uguali vogliono dire che la
 * pagina mostra gli stessi scioperi negli stessi posti e dà la stessa risposta, anche se è passato un giorno.
 * Così una pagina si manda quando cambia qualcosa (uno sciopero arriva a domani, viene revocato...), non ogni notte.
 */
export function firmaZona(compatti, oggi, { zona, settori, giorniAvanti, dettaglio = null }) {
  const id = (s) => `${s.id}:${s.stato}:${s.gruppo ? s.gruppo.length : 1}`;
  const elenchi = costruisciElenchi(compatti, oggi, { zona, settori, giorniAvanti, dettaglio });
  const r = rispostaDomani(compatti, oggi, { zona, settori });
  return JSON.stringify({
    sezioni: elenchi.sezioni.map((sez) => sez.giorni.map((g) => [sez.id === 'prossimi' ? g.giorno : sez.id, g.principali.map(id), g.altri.map(id), g.brevi.map(id), g.altriBrevi.map(id)])),
    risposta: [r.oggi, r.domani, r.parziale, r.link && r.link.url],
    prossimi: prossimiScioperi(compatti, oggi, { zona, settori }).map((g) => [g.giorno, g.voci.map((v) => v.url + v.dopo)]),
    // «Ora per ora»: gli scioperi dei prossimi giorni che hanno una barra (vedi giorniOrePerOra in scripts/lib/pagine.mjs).
    ore: compatti.filter((s) => toccaZona(s, zona) && toccaSettore(s, settori) && attivoTra(s, oggi, aggiungiGiorni(oggi, GIORNI_DETTAGLIO))).map(id),
  });
}

function compattiDi(archivio) {
  const perSlug = new Map(archivio.scioperi.map((s) => [s.slug, s]));
  return archivio.scioperi.map((s) => compatto(s, perSlug));
}

/** Pagine degli scioperi da segnalare: nuove, cambiate, appena finite (diventano noindex) o tolte (ora rispondono 404). */
export function pagineScioperiCambiate(prima, dopo) {
  const vecchi = new Map(prima.archivio.scioperi.map((s) => [s.slug, s]));
  const nuovi = new Map(dopo.archivio.scioperi.map((s) => [s.slug, s]));
  const percorsi = [];
  for (const [slug, s] of nuovi) {
    const v = vecchi.get(slug);
    const finito = v && v.giorno_a >= prima.oggi && s.giorno_a < dopo.oggi;
    if (!v || v.modificato_il !== s.modificato_il || v.stato !== s.stato || finito) percorsi.push(`/sciopero/${slug}/`);
  }
  for (const slug of vecchi.keys()) if (!nuovi.has(slug)) percorsi.push(`/sciopero/${slug}/`);
  return percorsi;
}

/**
 * Tutte le pagine cambiate tra due versioni dei dati: prima e dopo sono { archivio, oggi }, con oggi il giorno (fuso di
 * Roma) in cui Cloudflare ha costruito quella versione. Le altre pagine (calendario, fonti...) cambiano solo con il codice.
 */
export function pagineCambiate(prima, dopo) {
  const cPrima = compattiDi(prima.archivio);
  const cDopo = compattiDi(dopo.archivio);
  const zone = pagineDiZona().filter((p) => firmaZona(cPrima, prima.oggi, p) !== firmaZona(cDopo, dopo.oggi, p)).map((p) => p.percorso);
  return [...zone, ...pagineScioperiCambiate(prima, dopo)];
}

/**
 * Che cosa fare dato l'elenco dei file cambiati tra due commit: 'tutte' le pagine se è cambiato il codice o un file di
 * dati che entra in tutte le pagine (fasce, luoghi, settori...), 'dati' se sono cambiati solo scioperi e stato,
 * 'niente' se non cambia nulla delle pagine (documenti, prove, workflow, dipendenze npm). Le dipendenze non entrano
 * nell'HTML: servono alle immagini di anteprima (resvg) e alle prove (puppeteer, ical.js). Aggiornarle non cambia
 * nessuna pagina, quindi non si manda niente a IndexNow (Bing chiede di segnalare solo i contenuti cambiati).
 */
export function tipoDiCambio(file) {
  const dati = ['data/scioperi.json', 'data/stato.json'];
  // Il codice dell'avviso stesso non entra nelle pagine: cambiarlo non è un motivo per segnalarle tutte.
  const soloAvviso = (f) => f === 'scripts/indexnow.mjs' || f === 'scripts/lib/indexnow.mjs';
  if (file.some((f) => (/^(scripts|src|config|functions)\//.test(f) && !soloAvviso(f)) || (f.startsWith('data/') && !dati.includes(f)))) return 'tutte';
  if (file.some((f) => dati.includes(f))) return 'dati';
  return 'niente';
}

/** Gli indirizzi elencati in una sitemap (solo quelli del sito indicato). */
export function indirizziSitemap(xml, urlBase) {
  return [...String(xml).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => u.startsWith(`${urlBase}/`));
}
