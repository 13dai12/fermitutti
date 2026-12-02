// Il sito semplice del 2 dicembre 2026 (sera): una scheda alla volta sotto la risposta, città in ordine alfabetico con
// la ricerca, nessuna riga rossa sotto i nomi (sembrava un errore di battitura).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDiProva } from './costruisci.mjs';
import { htmlViste } from '../scripts/lib/pagine.mjs';
import { CITTA, REGIONI } from '../scripts/lib/luoghi.mjs';

const leggi = (uscita, p) => readFileSync(join(uscita, p, 'index.html'), 'utf8');
const schedeDi = (html) => [...html.matchAll(/<a class="vista-tab[^"]*" href="#vista-([a-z]+)" id="tab-\1">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);

test('home e pagine di zona: le schede sotto la risposta, la prima aperta da subito', async () => {
  const { uscita } = await buildDiProva();
  for (const p of ['/', '/citta/milano/', '/regione/lombardia/', '/settore/treni/']) {
    const t = leggi(uscita, p);
    // «Ora per ora» c'è solo con uno sciopero nei prossimi giorni; senza barre la scheda mostra le fasce garantite.
    const ore = t.includes('class="ora-per-ora"') ? [['ore', 'Ora per ora']] : (t.includes('class="riquadro fasce"') ? [['ore', 'Fasce garantite']] : []);
    assert.deepEqual(schedeDi(t), [['scioperi', 'Scioperi'], ...ore, ['viaggio', 'Posso partire?']], p);
    assert.match(t, /<div class="viste-barra solo-js" data-viste>/, `${p}: la barra solo con JavaScript`);
    assert.match(t, /<div class="vista attiva" id="vista-scioperi">\s*<nav class="linea"/, `${p}: la prima scheda è aperta e comincia con la linea dei giorni`);
    assert.ok(t.indexOf('id="risposta"') < t.indexOf('class="viste"'), `${p}: la risposta resta sopra le schede`);
    assert.ok(t.indexOf('class="viste"') < t.indexOf('id="faq-titolo"') || !t.includes('id="faq-titolo"'), `${p}: le domande frequenti restano fuori dalle schede`);
    for (const [id] of schedeDi(t)) assert.ok(t.includes(`id="vista-${id}"`), `${p}: manca la scheda ${id}`);
  }
  // Le fasce garantite stanno nella scheda «Ora per ora» (dopo le barre, se ci sono), non più sotto tutto.
  const milano = leggi(uscita, '/citta/milano/');
  const ore = /<div class="vista" id="vista-ore">.*?(?=<div class="vista" id="vista-viaggio">)/s.exec(milano)[0];
  assert.ok(ore.includes('class="riquadro fasce"'));
  assert.equal((milano.match(/class="riquadro fasce"/g) || []).length, 1);
  // In home niente assistente né calendario: hanno le loro schede nel menu in alto.
  const home = leggi(uscita, '/');
  assert.ok(!home.includes('id="chat-form"') && !home.includes('class="servizi"'));
  for (const s of ['roma', 'milano', 'napoli']) assert.ok(home.includes(`href="/citta/${s}/"`), `home: link a ${s}`);
});

test('le schede senza contenuto non ci sono; con una sola scheda niente barra', () => {
  assert.deepEqual(schedeDi(htmlViste('<p>elenco</p>', { fasce: '<section>fasce</section>', viaggio: '<section>modulo</section>' })), [['scioperi', 'Scioperi'], ['ore', 'Fasce garantite'], ['viaggio', 'Posso partire?']]);
  assert.deepEqual(schedeDi(htmlViste('<p>elenco</p>', { ore: '<section>barre</section>' })), [['scioperi', 'Scioperi'], ['ore', 'Ora per ora']]);
  const sola = htmlViste('<p>elenco</p>');
  assert.ok(!sola.includes('viste-barra'));
  assert.match(sola, /<div class="vista attiva" id="vista-scioperi">/);
});

test('indice delle città: città e regioni in ordine alfabetico, tutte, con la casella per cercare', async () => {
  const { uscita } = await buildDiProva();
  const t = leggi(uscita, '/citta/');
  const nomi = (id) => [...(new RegExp(`<ul class="griglia-link" id="${id}">(.*?)</ul>`, 's').exec(t)[1]).matchAll(/data-nome="([^"]+)"/g)].map((m) => m[1].replace(/&#39;/g, "'"));
  const citta = nomi('elenco-citta');
  const regioni = nomi('elenco-regioni');
  const alfabetico = (a) => a.slice().sort((x, y) => x.localeCompare(y, 'it'));
  assert.deepEqual(citta, alfabetico(CITTA.map((c) => c.nome)));
  assert.deepEqual(regioni, alfabetico(REGIONI.map((r) => r.nome)));
  for (const c of CITTA) assert.ok(t.includes(`href="/citta/${c.slug}/"`), c.slug);
  for (const r of REGIONI) assert.ok(t.includes(`href="/regione/${r.slug}/"`), r.slug);
  assert.match(t, /<div class="cerca solo-js">\s*<label for="cerca-luogo">/);
  assert.match(t, /<input id="cerca-luogo" class="campo" type="search"/);
});

test('nessuna riga rossa sotto i nomi: i link sono sottolineati con il colore del testo', () => {
  const css = readFileSync(new URL('../src/stile.css', import.meta.url), 'utf8');
  const regola = /(^|\n)a \{([^}]*)\}/.exec(css)[2];
  assert.ok(!/rosso/.test(regola), `regola dei link: ${regola}`);
  for (const r of css.matchAll(/text-decoration[a-z-]*:[^;}]*/g)) assert.ok(!/rosso/.test(r[0]), r[0]);
});
