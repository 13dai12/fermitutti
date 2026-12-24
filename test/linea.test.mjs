// La linea dei prossimi giorni (le fermate in alto nelle pagine di zona) e i giorni che non devono mai dire «nessuno
// sciopero» quando prosegue uno sciopero già mostrato più su. Dati: feed reale del 10/11/2026 più scioperi inventati.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { costruisciElenchi, statoGiorno, GIORNI_LINEA } from '../src/js/elenchi.mjs';
import { hrefSicuro } from '../src/js/filtri.mjs';
import { htmlElenchi, htmlLinea, TESTO_CONTINUANO } from '../scripts/lib/pagine.mjs';
import { compattiDiProva } from './aiuto.mjs';
import { buildDiProva } from './costruisci.mjs';

const compatti = compattiDiProva();
const MILANO = { tipo: 'citta', provincia: 'Milano', regione: 'Lombardia' };
const NAPOLI = { tipo: 'citta', provincia: 'Napoli', regione: 'Campania' };
const statiDi = (linea) => Object.fromEntries(linea.fermate.map((f) => [f.giorno, f.stato]));

test('linea: oggi e i 7 giorni dopo, con le regole della risposta in alto', () => {
  const { linea } = costruisciElenchi(compatti, '2026-11-18', { giorniAvanti: 7 });
  assert.equal(linea.fermate.length, GIORNI_LINEA + 1);
  assert.deepEqual(linea.fermate.map((f) => f.giorno), ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25']);
  const stati = statiDi(linea);
  assert.equal(stati['2026-11-18'], 'nessuno', 'lo sciopero revocato del 18 non conta');
  assert.equal(stati['2026-11-19'], 'parte', 'il 19 c\'è solo l\'anticipo dei treni dello sciopero del 20');
  assert.equal(stati['2026-11-20'], 'sciopero');
  assert.equal(stati['2026-11-21'], 'sciopero');
  assert.equal(stati['2026-11-22'], 'locale', 'il 22 solo gli aeroporti di Malpensa e Venezia, che il Ministero segna di tutta Italia');
  assert.equal(stati['2026-11-23'], 'nessuno');
  assert.equal(linea.fermate[0].sigla, 'oggi');
  assert.equal(linea.fermate[1].sigla, 'gio');
  assert.equal(linea.fermate[2].numero, 20);
  assert.match(linea.fermate[1].etichetta, /^domani, giovedì 19 novembre: in parte/);
  assert.deepEqual(linea.legenda, ['sciopero', 'parte', 'locale', 'nessuno']);
  const diCitta = (zona) => statiDi(costruisciElenchi(compatti, '2026-11-18', { zona, giorniAvanti: 60, dettaglio: 7 }).linea)['2026-11-22'];
  assert.equal(diCitta(MILANO), 'sciopero', 'Malpensa è di casa a Milano');
  assert.equal(diCitta(NAPOLI), 'aeroporto', 'a Napoli si mostra, ma non è uno sciopero a Napoli');
});

test('linea: senza zona, i giorni con soli scioperi locali sono «locale»; in città lo stesso giorno è «sciopero»', () => {
  const italia = statiDi(costruisciElenchi(compatti, '2026-11-13', { giorniAvanti: 7 }).linea);
  assert.equal(italia['2026-11-13'], 'locale', 'il 13 solo bus a Venezia e in Lombardia');
  assert.equal(italia['2026-11-16'], 'locale', 'il 16 solo bus a Napoli');
  const napoli = statiDi(costruisciElenchi(compatti, '2026-11-13', { zona: NAPOLI, giorniAvanti: 60, dettaglio: 7 }).linea);
  assert.equal(napoli['2026-11-13'], 'nessuno', 'a Napoli il 13 non c\'è niente');
  assert.equal(napoli['2026-11-16'], 'sciopero');
  assert.equal(statoGiorno([], '2026-11-16'), 'nessuno');
});

test('linea: ogni fermata con uno sciopero porta alla parte della pagina dove lo si legge', () => {
  const elenchi = costruisciElenchi(compatti, '2026-11-18', { giorniAvanti: 7 });
  const ancore = Object.fromEntries(elenchi.linea.fermate.map((f) => [f.giorno, f.ancora]));
  assert.equal(ancore['2026-11-18'], null);
  assert.equal(ancore['2026-11-19'], 'domani');
  assert.equal(ancore['2026-11-20'], 'g-2026-11-20');
  assert.equal(ancore['2026-11-23'], null);
  const html = htmlElenchi(elenchi, '2026-11-18');
  for (const f of elenchi.linea.fermate.filter((x) => x.ancora)) assert.ok(html.includes(`id="${f.ancora}"`), `${f.giorno}: manca l'ancora ${f.ancora}`);
  // Uno sciopero di più giorni: i giorni dopo il primo non hanno una sezione e portano a quella del primo giorno.
  const lungo = { id: '7777', slug: '2026-11-20-treni-prova', titolo: 'Treni in tutta Italia', settore: 'treni', zona: 'nazionale', regione: 'Italia', provincia: null, inizio: '2026-11-20', fine: '2026-11-22', da: '2026-11-20', a: '2026-11-22', stato: 'confermato', chi: 'Personale di prova' };
  const solo = costruisciElenchi([lungo], '2026-11-18', { giorniAvanti: 7 });
  assert.deepEqual(solo.linea.fermate.slice(2, 5).map((f) => f.ancora), ['g-2026-11-20', 'g-2026-11-20', 'g-2026-11-20']);
  for (const x of ['#oggi', '#domani', '#g-2026-11-20']) assert.equal(hrefSicuro(x), x);
  for (const x of ['#', '#1a', '#a b', '#"x', '#javascript:alert(1)']) assert.equal(hrefSicuro(x), null, x);
});

test('un giorno con uno sciopero già mostrato più su non dice mai «Nessuno sciopero per chi viaggia»', () => {
  // Milano, 19/11: lo sciopero dei treni del 20-21 è sotto «Domani»; il 21 comincia solo lo sciopero delle merci, che di
  // norma non ferma i passeggeri. Prima il 21 diceva «Nessuno sciopero per chi viaggia», mentre i treni scioperavano.
  const elenchi = costruisciElenchi(compatti, '2026-11-19', { zona: MILANO, giorniAvanti: 60, dettaglio: 7 });
  const g21 = elenchi.sezioni.find((s) => s.id === 'prossimi').giorni.find((g) => g.giorno === '2026-11-21');
  assert.ok(g21, 'il 21 ha la sua sezione (comincia lo sciopero delle merci)');
  assert.equal(g21.principali.length, 0);
  assert.ok(g21.continuano.some((s) => s.id === '8635'), 'prosegue lo sciopero dei treni del 20-21');
  assert.equal(g21.stato, 'sciopero');
  const html = htmlElenchi(elenchi, '2026-11-19');
  const parte = /<h3 class="giorno-titolo[^"]*" id="g-2026-11-21">.*?(?=<h3 |<\/section>)/s.exec(html)[0];
  assert.ok(!parte.includes('Nessuno sciopero per chi viaggia'), parte);
  assert.ok(parte.includes(TESTO_CONTINUANO));
  assert.match(parte, /<div class="continuano">.*<a href="\/sciopero\/[^"]+\/">/s);
  // Mai due volte lo stesso sciopero nello stesso giorno, e mai tra i «continuano» uno sciopero revocato.
  for (const g of elenchi.sezioni.flatMap((s) => s.giorni)) {
    const qui = new Set([...g.principali, ...g.altri, ...g.brevi, ...g.altriBrevi].map((s) => s.id));
    for (const s of g.continuano) {
      assert.ok(!qui.has(s.id), `${g.giorno}: ${s.id} due volte`);
      assert.ok(s.stato === 'confermato' || s.stato === 'differito', `${g.giorno}: ${s.id} ${s.stato}`);
    }
  }
});

test('pagine generate: la linea in home, città, regioni e settori, con fermate che portano a parti esistenti', async () => {
  const { uscita } = await buildDiProva();
  for (const p of ['/', '/citta/milano/', '/regione/lazio/', '/settore/treni/', '/settore/merci/']) {
    const html = readFileSync(join(uscita, p, 'index.html'), 'utf8');
    const nav = /<nav class="linea" id="linea" aria-label="I prossimi giorni">.*?<\/nav>/s.exec(html);
    assert.ok(nav, `${p}: linea`);
    assert.equal([...nav[0].matchAll(/<li class="fermata l-(sciopero|parte|locale|nessuno)">/g)].length, GIORNI_LINEA + 1, p);
    for (const [, id] of nav[0].matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(` id="${id}"`), `${p}: #${id} non esiste`);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${p}: id ripetuti`);
    assert.ok(!html.includes('class="riepilogo"'), `${p}: il vecchio riepilogo a tre numeri non c'è più`);
  }
  assert.equal(htmlLinea({ fermate: [], legenda: [] }).includes('<ol class="fermate"></ol>'), true);
});
