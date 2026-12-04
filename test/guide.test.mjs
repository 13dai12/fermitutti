// Le guide (scripts/lib/guide.mjs): date dei periodi senza scioperi calcolate dalle regole ufficiali, pagine nella
// sitemap con titoli e descrizioni nei limiti, collegate dall'elenco e dal piè di pagina, fonti sempre in https.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prossimeFranchigie, GUIDE } from '../scripts/lib/guide.mjs';
import { buildDiProva } from './costruisci.mjs';

test('i prossimi periodi senza scioperi: Natale, Pasqua mobile, estate diversa per treni e aerei', () => {
  const p = prossimeFranchigie('2026-12-04');
  assert.deepEqual(p[0], { dal: '2026-12-18', al: '2027-01-07', settori: ['treni', 'aerei'] });
  // Pasqua 2027 è il 28 marzo: dal giovedì prima al giovedì dopo.
  assert.deepEqual(p.find((x) => x.pasqua), { dal: '2027-03-25', al: '2027-04-01', pasqua: true, settori: ['treni', 'aerei'] });
  const estate = p.filter((x) => x.dal === '2027-07-27');
  assert.deepEqual(estate.map((x) => [x.al, x.settori]), [['2027-09-03', ['treni']], ['2027-09-05', ['aerei']]]);
  // Durante un periodo, quello in corso resta il primo.
  assert.deepEqual(prossimeFranchigie('2026-12-25')[0], { dal: '2026-12-18', al: '2027-01-07', settori: ['treni', 'aerei'] });
  // Mai più di un anno avanti.
  assert.ok(prossimeFranchigie('2026-12-04').every((x) => x.dal <= '2027-12-05'));
});

test('build: le guide nella sitemap, titoli e descrizioni nei limiti, collegate, fonti in https', async () => {
  const { uscita } = await buildDiProva();
  const sitemap = readFileSync(join(uscita, 'sitemap.xml'), 'utf8');
  const elenco = readFileSync(join(uscita, 'guide', 'index.html'), 'utf8');
  for (const g of GUIDE) {
    const html = readFileSync(join(uscita, 'guide', g.slug, 'index.html'), 'utf8');
    const titolo = /<title>([^<]*)<\/title>/.exec(html)[1].replace(/&#39;/g, "'");
    const descrizione = /<meta name="description" content="([^"]*)"/.exec(html)[1].replace(/&#39;/g, "'");
    assert.ok(titolo.length <= 65 && !titolo.includes('…'), titolo);
    assert.ok(descrizione.length <= 160, descrizione);
    assert.equal((html.match(/<h1>/g) || []).length, 1);
    assert.ok(sitemap.includes(`/guide/${g.slug}/</loc>`), g.slug);
    assert.ok(elenco.includes(`href="/guide/${g.slug}/"`), `${g.slug} nell'elenco`);
    const esterni = [...html.matchAll(/<a href="(https?:[^"]+)"/g)].map((m) => m[1]);
    assert.ok(esterni.every((u) => u.startsWith('https://')), `${g.slug}: link esterni solo https`);
  }
  assert.match(readFileSync(join(uscita, 'index.html'), 'utf8'), /<a href="\/guide\/">Guide<\/a>/);
  // Bus e metro: dove l'avviso dice le ore di sciopero e non le fasce, non si scrivono fasce.
  const bus = readFileSync(join(uscita, 'guide', 'sciopero-bus-metro', 'index.html'), 'utf8');
  assert.match(bus, /<th scope="row"><a href="\/citta\/roma\/">Roma<\/a><\/th><td>ATAC<\/td><td>da inizio servizio alle 8:30 e dalle 17:00 alle 20:00<\/td>/);
  // La pagina dei treni porta alla guida dei treni.
  assert.match(readFileSync(join(uscita, 'settore', 'treni', 'index.html'), 'utf8'), /<a href="\/guide\/sciopero-treni\/">/);
});
