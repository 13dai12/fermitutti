// Struttura chiesta dalle linee guida di Bing (Bing Webmaster Guidelines): ogni pagina della sitemap raggiungibile con
// link normali, niente pagine quasi uguali tra città e regioni, pagine tecniche fuori dagli indici.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildDiProva } from './costruisci.mjs';
import { archivioDiProva } from './aiuto.mjs';
import { aggiungiGiorni } from '../scripts/lib/date.mjs';
import { GIORNI_DETTAGLIO, GIORNI_ZONA } from '../src/js/elenchi.mjs';
import { BASE, letterale } from './dominio.mjs';
import { aeroportoDi } from '../scripts/lib/aeroporti.mjs';

const OGGI = '2026-11-11'; // il giorno della build di prova
const file = (uscita, p) => (p.endsWith('/') ? join(uscita, p, 'index.html') : join(uscita, p));

test('ogni pagina della sitemap si raggiunge dalla home con link normali (<a href>)', async () => {
  const { uscita } = await buildDiProva();
  const sitemap = [...readFileSync(join(uscita, 'sitemap.xml'), 'utf8').matchAll(new RegExp(`<loc>${letterale(BASE)}(/[^<]*)</loc>`, 'g'))].map((m) => m[1]);
  const visti = new Set(['/']);
  const coda = ['/'];
  while (coda.length) {
    const p = coda.shift();
    if (!existsSync(file(uscita, p))) continue;
    for (const [, h] of readFileSync(file(uscita, p), 'utf8').matchAll(/<a [^>]*href="(\/[^"#?]*)"/g)) {
      if (!visti.has(h) && h.endsWith('/')) { visti.add(h); coda.push(h); }
    }
  }
  assert.deepEqual(sitemap.filter((p) => !visti.has(p)), [], 'pagine della sitemap senza link interni');
});

/** Le righe «Anche in questo giorno» sono scioperi già mostrati più su: non sono le righe brevi degli scioperi lontani. */
const senzaContinuano = (html) => html.replace(/<div class="continuano">.*?<\/div>/gs, '');

test('righe brevi: solo scioperi nazionali, o dell\'aeroporto di un\'altra città, oltre i giorni di dettaglio; i locali e l\'aeroporto di casa restano schede intere', async () => {
  const { uscita } = await buildDiProva();
  const perSlug = new Map(archivioDiProva().scioperi.map((s) => [s.slug, s]));
  const limite = aggiungiGiorni(OGGI, GIORNI_DETTAGLIO);
  let brevi = 0;
  // Malpensa e Linate sono di casa a Milano e in Lombardia, Fiumicino a Roma e nel Lazio.
  const diCasa = (s, p) => {
    const a = aeroportoDi(s.categoria, s.settore_slug);
    return Boolean(a) && (a.province.some((x) => p === `/citta/${x.toLowerCase()}/`) || p === `/regione/${a.regione.toLowerCase()}/`);
  };
  for (const p of ['/citta/milano/', '/citta/roma/', '/citta/aosta/', '/regione/lombardia/', '/regione/lazio/']) {
    const prossimi = senzaContinuano(/<section id="prossimi".*?<\/section>/s.exec(readFileSync(file(uscita, p), 'utf8'))[0]);
    for (const [, slug] of prossimi.matchAll(/<li class="breve [^"]*" data-id="[^"]*"><a href="\/sciopero\/([^/]+)\/">/g)) {
      const s = perSlug.get(slug);
      brevi++;
      assert.ok(!diCasa(s, p) && (s.zona_tipo === 'nazionale' || aeroportoDi(s.categoria, s.settore_slug)), `${p}: ${slug} in riga breve ma è di qui`);
      assert.ok((s.giorno_da || s.inizio) > limite || (s.inizio_precedente || '') > limite, `${p}: ${slug} in riga breve ma è entro ${GIORNI_DETTAGLIO} giorni`);
    }
    for (const [, slug] of prossimi.matchAll(/<li class="scheda [^"]*" data-id="[^"]*">\s*<p class="scheda-etichette">.*?<a href="\/sciopero\/([^/]+)\/">/gs)) {
      const s = perSlug.get(slug);
      const primo = s.giorno_da || s.inizio;
      assert.ok(primo <= limite || s.zona_tipo !== 'nazionale' || diCasa(s, p), `${p}: ${slug} nazionale e lontano ma in scheda intera`);
    }
  }
  assert.ok(brevi > 10, `righe brevi trovate: ${brevi}`);
});

test('pagine dei settori: schede intere per 60 giorni, righe brevi solo oltre', async () => {
  const { uscita } = await buildDiProva();
  const perSlug = new Map(archivioDiProva().scioperi.map((s) => [s.slug, s]));
  const limite = aggiungiGiorni(OGGI, GIORNI_ZONA);
  for (const p of ['/settore/aerei/', '/settore/treni/', '/settore/bus-metro/']) {
    const prossimi = senzaContinuano(/<section id="prossimi".*?<\/section>/s.exec(readFileSync(file(uscita, p), 'utf8'))[0]);
    for (const [, slug] of prossimi.matchAll(/<li class="breve [^"]*" data-id="[^"]*"><a href="\/sciopero\/([^/]+)\/">/g)) {
      const s = perSlug.get(slug);
      assert.ok((s.giorno_da || s.inizio) > limite, `${p}: ${slug} in riga breve entro 60 giorni`);
    }
  }
});

test('fasce dei treni: in breve nelle città e regioni (con fonte e link), per intero nella pagina dei treni', async () => {
  const { uscita } = await buildDiProva();
  const milano = readFileSync(file(uscita, '/citta/milano/'), 'utf8');
  const treni = readFileSync(file(uscita, '/settore/treni/'), 'utf8');
  const lombardia = readFileSync(file(uscita, '/regione/lombardia/'), 'utf8');
  const citazione = 'dalle ore 06.00 alle ore 09.00 e dalle ore 18.00 alle ore 21.00 dei giorni feriali';
  assert.ok(treni.includes(citazione), 'la pagina dei treni ha il testo ufficiale di Trenitalia');
  for (const [nome, t] of [['Milano', milano], ['Lombardia', lombardia]]) {
    assert.ok(!t.includes(citazione), `${nome}: il testo ufficiale di Trenitalia non si ripete`);
    assert.match(t, /<strong>Trenitalia \(treni regionali\)<\/strong>: nei giorni feriali dalle 6:00 alle 9:00/, `${nome}: orari di Trenitalia`);
    assert.match(t, /<span class="fonte-breve">Fonte: <a href="https:\/\/www\.trenitalia\.com\/[^"]+" rel="noopener">[^<]+<\/a>; testo ufficiale e dettagli: <a href="\/settore\/treni\/">scioperi dei treni<\/a>\.<\/span>/, `${nome}: fonte e link alla pagina dei treni`);
    assert.match(t, /<strong>Trenord<\/strong>[^<]*\n?<details class="fonte-fasce">/, `${nome}: le regole regionali (Trenord) restano intere`);
  }
  assert.match(lombardia, /<h3>Bus, tram e metro nelle città<\/h3>/, 'la regione ha le fasce delle sue città');
});

test('le fasce prese da un avviso non sono mai in forma breve: senza la spiegazione sembrerebbero una regola', async () => {
  const { uscita } = await buildDiProva();
  const avvisi = JSON.parse(readFileSync(new URL('../data/fasce_garanzia.json', import.meta.url), 'utf8')).fasce.filter((v) => v.origine === 'avviso' && v.mostra !== false);
  assert.ok(avvisi.length > 0);
  const t = readFileSync(file(uscita, '/regione/lombardia/'), 'utf8');
  for (const v of avvisi.filter((x) => x.regione === 'Lombardia')) {
    const voce = new RegExp(`<li><strong>${letterale(`${v.azienda} (${v.citta})`)}</strong>:[^]*?</li>`).exec(t);
    assert.ok(voce, `${v.azienda}: voce presente`);
    assert.ok(!voce[0].includes('fonte-breve'), `${v.azienda}: avviso in forma breve`);
    assert.ok(voce[0].includes('avviso dell\'azienda') || voce[0].includes('avviso dell&#39;azienda'), `${v.azienda}: spiegazione dell'avviso`);
  }
});

test('pagina tecnica dello stato e scioperi passati: fuori dagli indici', async () => {
  const { uscita } = await buildDiProva();
  assert.match(readFileSync(file(uscita, '/stato/'), 'utf8'), /<meta name="robots" content="noindex">/);
  const sitemap = readFileSync(join(uscita, 'sitemap.xml'), 'utf8');
  assert.ok(!sitemap.includes('/stato/'));
  for (const s of archivioDiProva().scioperi.filter((x) => (x.giorno_a || x.fine) < OGGI)) {
    assert.match(readFileSync(file(uscita, `/sciopero/${s.slug}/`), 'utf8'), /<meta name="robots" content="noindex">/, `${s.slug}: passato ma indicizzabile`);
  }
});
