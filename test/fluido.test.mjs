// Il sito più fluido (4 dicembre 2026): «Adesso» nei giorni di sciopero, pagine scaricate in anticipo, la pagina dello
// sciopero a schede. Build di prova con i dati del 10/11/2026 e «oggi» 11/11/2026 (test/costruisci.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDiProva } from './costruisci.mjs';
import { htmlAdesso } from '../scripts/lib/pagine.mjs';
import { normalizza } from '../scripts/lib/normalizza.mjs';
import { compatto } from '../scripts/lib/presenta.mjs';

const leggi = (uscita, p) => readFileSync(join(uscita, p, 'index.html'), 'utf8');

function generale(giorno) {
  const s = normalizza({ id: '4242', inizio: giorno, fine: giorno, settore: 'Generale', rilevanza: 'Nazionale', regione: 'Italia', provincia: 'Tutte',
    modalita: "INTERA GIORNATA - AEREO: DALLE 00.00 ALLE 23.59; FERROVIARIO DALLE 21.00 DEL 3/12 ALLE 21.00 DEL 4/12; TPL: MODALITA' TERRITORIALI",
    sindacati: 'PROVA', categoria: 'SCIOPERO GENERALE CATEGORIE PUBBLICHE E PRIVATE', note: '', proclamazione: '2026-11-01', ricezione: '2026-11-01' });
  s.slug = `${s.slug_base}-4242`;
  s.stato = 'confermato';
  return compatto(s, new Map());
}

test('«Adesso»: nei giorni di sciopero un riquadro per mezzo, leggibile anche senza JavaScript; negli altri giorni nascosto', () => {
  const s = generale('2026-12-04');
  const roma = { tipo: 'citta', provincia: 'Roma', regione: 'Lazio', nome: 'Roma' };
  const oggi = htmlAdesso({ compatti: [s], oggi: '2026-12-04' }, { luogo: roma, mezzi: ['bus-metro', 'treno', 'treno-lunga', 'aereo', 'nave', 'taxi'] });
  assert.doesNotMatch(oggi, /<section[^>]*hidden/);
  const voci = [...oggi.matchAll(/<li class="ad-voce et-rischio" data-mezzo="([a-z-]+)"><span class="ad-nome">([^<]+)<\/span><span class="ad-stato">Sciopero oggi<\/span><span class="ad-breve">([^<]+)<\/span><\/li>/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(voci, [
    ['bus-metro', 'Bus, tram e metro: ATAC e Cotral', 'Tutto il giorno, con fasce garantite'],
    ['treno', 'Treni regionali', 'Fino alle 21:00, con fasce garantite'],
    ['treno-lunga', 'Frecce, Intercity e Italo', 'Fino alle 21:00'],
    ['aereo', 'Aerei', 'Tutto il giorno, con fasce garantite'],
  ]);
  assert.match(oggi, /<a href="#vista-ore">Tutta la giornata, ora per ora<\/a><a href="#vista-viaggio">Controlla il tuo viaggio<\/a>/);
  // Il giorno prima il riquadro c'è (lo usa il browser) ma è nascosto.
  const prima = htmlAdesso({ compatti: [s], oggi: '2026-12-02' }, { luogo: roma, mezzi: ['bus-metro', 'treno'] });
  assert.match(prima, /<section class="adesso"[^>]*hidden>/);
  // Nella pagina dello sciopero: il suo codice e il suo luogo per il browser, anche i traghetti.
  const pagina = htmlAdesso({ compatti: [], oggi: '2026-12-04' }, { luogo: null, mezzi: ['treno', 'aereo'], scioperi: [s], id: s.id, conTab: false });
  assert.match(pagina, /data-sciopero="4242" data-luogo="null"/);
  assert.doesNotMatch(pagina, /adesso-link/);
});

test('pagine scaricate in anticipo: regole servite dal sito, mai calendari, dati o widget', async () => {
  const { uscita } = await buildDiProva();
  const regole = JSON.parse(readFileSync(join(uscita, 'regole-anticipo.json'), 'utf8'));
  assert.equal(regole.prefetch.length, 1);
  assert.equal(regole.prerender, undefined, 'niente prerender: nessuno script prima del clic');
  assert.equal(regole.prefetch[0].eagerness, 'moderate');
  const esclusi = regole.prefetch[0].where.and.filter((x) => x.not).map((x) => x.not.href_matches);
  for (const p of ['/ics/*', '/dati/*', '/api/*', '/widget/*']) assert.ok(esclusi.includes(p), p);
  const headers = readFileSync(join(uscita, '_headers'), 'utf8');
  assert.match(headers, /^\/\*\n(?: {2}.+\n)* {2}Speculation-Rules: "\/regole-anticipo\.json"\n/m);
  assert.match(headers, /^\/regole-anticipo\.json\n {2}Content-Type: application\/speculationrules\+json\n/m);
  assert.match(headers, /^\/widget\/\*\n(?: {2}.+\n)* {2}! Speculation-Rules\n/m);
  // Passaggio tra le pagine con la dissolvenza, ma non per chi ha chiesto meno movimento.
  const css = readFileSync(join(uscita, 'stile.css'), 'utf8');
  assert.match(css, /@view-transition\s*\{\s*navigation:\s*auto;?\s*\}/);
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{\s*@view-transition\s*\{\s*navigation:\s*none;?\s*\}/);
});

test('pagina dello sciopero: «Ora per ora», «Posso partire?» e fasce garantite in schede', async () => {
  const { uscita } = await buildDiProva();
  const elenco = JSON.parse(readFileSync(join(uscita, 'dati', 'scioperi.json'), 'utf8')).scioperi;
  const futuro = elenco.find((s) => s.settore === 'treni' && s.stato === 'confermato' && s.a >= '2026-11-11');
  assert.ok(futuro, 'serve uno sciopero dei treni non ancora passato');
  const t = leggi(uscita, `/sciopero/${futuro.slug}`);
  const schede = [...t.matchAll(/<a class="vista-tab[^"]*" href="#vista-([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(schede, ['ore', 'viaggio', 'garantite'].filter((id) => t.includes(`id="vista-${id}"`)));
  assert.ok(schede.length >= 2);
  assert.ok(t.indexOf('class="fatti"') < t.indexOf('class="viste"'), 'prima i fatti, poi le schede');
});
