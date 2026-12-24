// Avvisi IndexNow (Bing, Yandex, Seznam, Naver, Yep...): quali pagine sono cambiate tra due versioni del sito.
// Le regole del protocollo (indexnow.org) chiedono di mandare solo le pagine il cui contenuto è cambiato e di non mandare
// la stessa pagina più volte al giorno senza motivo. Funzioni senza rete e senza file, provate in test/indexnow.test.mjs.
import { createHash } from 'node:crypto';
import { mesiDelSito, firmaMese, slugMese } from './mesi.mjs';
import { CITTA, REGIONI } from './luoghi.mjs';
import { elencoSettori } from './normalizza.mjs';
import { compatto } from './presenta.mjs';
import { costruisciElenchi, GIORNI_ZONA, GIORNI_SETTORE, GIORNI_DETTAGLIO } from '../../src/js/elenchi.mjs';
import { rispostaDomani, prossimiScioperi } from '../../src/js/risposta.mjs';
import { toccaZona, toccaSettore, attivoTra } from '../../src/js/filtri.mjs';
import { aggiungiGiorni } from './date.mjs';
import { pagineConNovita } from './novita.mjs';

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
    sezioni: elenchi.sezioni.map((sez) => sez.giorni.map((g) => [['oggi', 'domani'].includes(sez.id) ? sez.id : g.giorno, g.principali.map(id), g.altri.map(id), g.brevi.map(id), g.altriBrevi.map(id)])),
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
  const perCodice = (compatti) => new Map(compatti.map((s) => [s.id, s]));
  const novita = pagineConNovita({ ...prima, compatti: perCodice(cPrima) }, { ...dopo, compatti: perCodice(cDopo) }).filter((p) => !zone.includes(p));
  return [...zone, ...novita, ...pagineMesiCambiate(cPrima, prima.oggi, cDopo, dopo.oggi), ...pagineScioperiCambiate(prima, dopo)];
}

/**
 * Pagine dei mesi (scripts/lib/mesi.mjs) da segnalare: quelle in cui cambiano gli scioperi del mese o il loro stato, e
 * quelle che entrano o escono dalla sitemap (il primo del mese). Con una di loro anche l'elenco dei mesi.
 */
export function pagineMesiCambiate(cPrima, oggiPrima, cDopo, oggiDopo) {
  const prima = mesiDelSito(cPrima, oggiPrima).indicizzati;
  const dopo = mesiDelSito(cDopo, oggiDopo).indicizzati;
  const mesi = [...new Set([...prima, ...dopo])].filter((m) => prima.includes(m) !== dopo.includes(m) || firmaMese(cPrima, m) !== firmaMese(cDopo, m));
  const percorsi = mesi.sort().map((m) => `/scioperi/${slugMese(m)}/`);
  return percorsi.length ? [...percorsi, '/scioperi/'] : [];
}

/**
 * Che cosa fare dato l'elenco dei file cambiati tra due commit: 'codice' se è cambiato il codice o un file di dati che
 * entra in tutte le pagine (fasce, luoghi, settori...): allora si costruiscono le due versioni e si confrontano
 * (pagineConTestoCambiato). 'dati' se sono cambiati solo scioperi, stato e storico (che ogni giorno sposta di poco i suoi
 * numeri in tutte le città: non è un motivo per segnalarle), 'niente' se non cambia nulla delle pagine
 * (documenti, prove, workflow, dipendenze npm). Le dipendenze non entrano nell'HTML: servono alle immagini di anteprima
 * (resvg) e alle prove (puppeteer, ical.js). Aggiornarle non cambia nessuna pagina, quindi non si manda niente a
 * IndexNow (Bing chiede di segnalare solo i contenuti cambiati).
 */
export function tipoDiCambio(file) {
  const dati = ['data/scioperi.json', 'data/stato.json', 'data/storico.csv', 'data/revoche.csv'];
  // Il codice dell'avviso stesso non entra nelle pagine: cambiarlo non è un motivo per segnalarle.
  const soloAvviso = (f) => f === 'scripts/indexnow.mjs' || f === 'scripts/lib/indexnow.mjs';
  if (file.some((f) => (/^(scripts|src|config|functions)\//.test(f) && !soloAvviso(f)) || (f.startsWith('data/') && !dati.includes(f)))) return 'codice';
  if (file.some((f) => dati.includes(f))) return 'dati';
  return 'niente';
}

/** Gli indirizzi elencati in una sitemap (solo quelli del sito indicato). */
export function indirizziSitemap(xml, urlBase) {
  return [...String(xml).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => u.startsWith(`${urlBase}/`));
}

// Le entità più comuni; lo spazio duro diventa uno spazio come gli altri (in JavaScript \s comprende anche lui).
const ENTITA = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodifica(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e) => {
    if (e[0] !== '#') return ENTITA[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}
const pulito = (s) => decodifica(s).replace(/\s+/g, ' ').trim();

/**
 * Quello che i motori leggono di una pagina: lingua, titolo, descrizione, robots, canonical, dati strutturati, testo
 * visibile e indirizzi dei link. Restano fuori l'aspetto (tag, classi, colori, i file CSS e JS in /r/<versione>/) e
 * l'ora dell'ultimo controllo della fonte (<time data-controllo>), che cambia a ogni giro anche quando la pagina non
 * dice niente di nuovo. Due pagine con lo stesso testoIndicizzabile sono la stessa pagina per un motore di ricerca.
 */
export function testoIndicizzabile(html) {
  const s = String(html);
  const tutti = (re, f = (m) => m[1]) => [...s.matchAll(re)].map((m) => pulito(f(m)));
  const corpo = (/<body\b[^>]*>([\s\S]*)<\/body>/i.exec(s) || [null, s])[1];
  const testo = corpo
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<time\b[^>]*\bdata-controllo\b[^>]*>[\s\S]*?<\/time>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return JSON.stringify({
    lingua: tutti(/<html\b[^>]*\blang="([^"]*)"/gi),
    titolo: tutti(/<title>([\s\S]*?)<\/title>/gi),
    meta: tutti(/<meta name="(description|robots)" content="([^"]*)"/gi, (m) => `${m[1]}=${m[2]}`),
    canonical: tutti(/<link rel="canonical" href="([^"]*)"/gi),
    dati: tutti(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi),
    testo: pulito(testo),
    link: tutti(/<a\b[^>]*\bhref="([^"]*)"/gi),
  });
}

/**
 * Le pagine da segnalare dopo un cambio di codice, confrontando due build fatte con lo stesso giorno: quelle entrate o
 * uscite dalla sitemap (nuove, tolte, diventate noindex o copie) e quelle in cui cambia quello che leggono i motori.
 * Un cambio che tocca solo l'aspetto (colori, impaginazione, CSS e JavaScript) non segnala niente: le regole di IndexNow
 * chiedono di non mandare la stessa pagina più volte al giorno senza un cambio vero del contenuto.
 * prima e dopo: { sitemap: percorsi come '/citta/roma/', pagina: (percorso) => HTML, oppure null se manca }.
 */
export function pagineConTestoCambiato(prima, dopo) {
  const inPrima = new Set(prima.sitemap);
  const inDopo = new Set(dopo.sitemap);
  const percorsi = [];
  for (const p of dopo.sitemap) {
    if (!inPrima.has(p)) { percorsi.push(p); continue; }
    const a = prima.pagina(p);
    const b = dopo.pagina(p);
    if (a === null || b === null || testoIndicizzabile(a) !== testoIndicizzabile(b)) percorsi.push(p);
  }
  for (const p of prima.sitemap) if (!inDopo.has(p)) percorsi.push(p);
  return percorsi;
}
