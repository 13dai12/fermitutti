// Avvisi IndexNow: quali pagine si segnalano a Bing e agli altri motori, chiave pubblicata e impronta del commit.
// Le regole del protocollo chiedono di mandare solo pagine cambiate: qui si controlla che una notte tranquilla non
// faccia segnalare tutto il sito e che un cambio vero faccia segnalare le pagine giuste e solo quelle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { improntaCommit, pagineCambiate, tipoDiCambio, indirizziSitemap, firmaZona, pagineDiZona } from '../scripts/lib/indexnow.mjs';
import { build, chiaveIndexNow } from '../scripts/build.mjs';
import { archivioDiProva, compattiDiProva, elabora, itemFinto, FINTI, FEED_REALE } from './aiuto.mjs';
import { buildDiProva } from './costruisci.mjs';
import configSito from '../config/sito.mjs';

const prima = () => ({ archivio: archivioDiProva(), oggi: '2026-11-11' });
const conItem = (xml, ...extra) => xml.replace('</channel>', `${extra.join('\n')}\n</channel>`);

test('che cosa segnalare dipende dai file cambiati', () => {
  assert.equal(tipoDiCambio(['data/scioperi.json', 'data/stato.json']), 'dati');
  assert.equal(tipoDiCambio(['data/stato.json']), 'dati');
  for (const f of ['scripts/lib/pagine.mjs', 'src/js/risposta.mjs', 'config/sito.mjs', 'data/fasce_garanzia.json', 'data/luoghi.json', 'functions/api/stato.js']) {
    assert.equal(tipoDiCambio(['data/scioperi.json', f]), 'tutte', f);
  }
  assert.equal(tipoDiCambio(['NOTE_PROGETTO.md', 'DEPLOY.md', 'test/indexnow.test.mjs', '.github/workflows/indexnow.yml']), 'niente');
  assert.equal(tipoDiCambio(['package.json', 'package-lock.json']), 'niente', 'le dipendenze npm non entrano nelle pagine');
  assert.equal(tipoDiCambio(['scripts/lib/indexnow.mjs', 'scripts/indexnow.mjs', 'package-lock.json']), 'niente', 'il codice dell\'avviso non entra nelle pagine');
  assert.equal(tipoDiCambio(['scripts/lib/indexnow.mjs', 'scripts/lib/pagine.mjs']), 'tutte');
});

test('stessi dati e stesso giorno: nessuna pagina da segnalare', () => {
  assert.deepEqual(pagineCambiate(prima(), prima()), []);
});

test('un giorno nuovo senza dati nuovi: solo le pagine in cui uno sciopero cambia posto', () => {
  const a = archivioDiProva();
  const giorno = (prima, dopo) => pagineCambiate({ archivio: a, oggi: prima }, { archivio: a, oggi: dopo }).sort();
  // Il 26/11 c'è il bus di Roma (9003): il 25 diventa «domani». Nessuno sciopero nazionale entra nei 7 giorni delle schede intere.
  assert.deepEqual(giorno('2026-11-24', '2026-11-25'), ['/', '/citta/roma/', '/regione/lazio/', '/settore/bus-metro/']);
  // Un giorno in cui non cambia niente: nessuna pagina da segnalare.
  assert.deepEqual(giorno('2026-11-23', '2026-11-24'), []);
});

test('uno sciopero nazionale che entra nei 7 giorni: tutte le pagine di città e regione cambiano (da riga breve a scheda intera)', () => {
  const a = archivioDiProva();
  const p = pagineCambiate({ archivio: a, oggi: '2026-12-06' }, { archivio: a, oggi: '2026-12-07' });
  const zone = pagineDiZona().map((x) => x.percorso).filter((x) => x.startsWith('/citta/') || x.startsWith('/regione/'));
  assert.deepEqual(zone.filter((x) => !p.includes(x)), [], 'il 14/12 (aerei) entra nei 7 giorni: ogni città e regione ora mostra la scheda intera');
  assert.ok(!p.some((x) => x.startsWith('/sciopero/')), 'le pagine degli scioperi non cambiano');
});

test('uno sciopero nuovo: la sua pagina e le pagine di zona che lo mostrano, non le altre', () => {
  const nuovo = itemFinto({ id: 9100, inizio: '25/11/2026', settore: 'Trasporto pubblico locale', rilevanza: 'Locale', regione: 'Veneto', provincia: 'Verona', modalita: '4 ORE: DALLE 09.00 ALLE 13.00', sindacati: 'OSR PROVA', categoria: 'PERSONALE SOC. ATV DI VERONA' });
  const dopo = { archivio: elabora(conItem(FEED_REALE, FINTI[9003], nuovo), archivioDiProva(), '2026-11-11T09:00:00.000Z').archivio, oggi: '2026-11-11' };
  const s = dopo.archivio.scioperi.find((x) => x.id === '9100');
  const p = pagineCambiate(prima(), dopo);
  assert.deepEqual(p.sort(), [`/sciopero/${s.slug}/`, '/citta/verona/', '/regione/veneto/', '/settore/bus-metro/'].sort());
});

test('uno sciopero revocato o tolto dall\'archivio: si segnala la sua pagina con le zone', () => {
  const senza8598 = FEED_REALE.replace(/<item>(?:(?!<\/item>)[\s\S])*?scioperi\.mit\.gov\.it\/8598[\s\S]*?<\/item>/, '');
  assert.notEqual(senza8598, FEED_REALE);
  const dopo = { archivio: elabora(conItem(senza8598, FINTI[9003]), archivioDiProva(), '2026-11-11T09:00:00.000Z').archivio, oggi: '2026-11-11' };
  const revocato = dopo.archivio.scioperi.find((x) => x.id === '8598');
  assert.equal(revocato.stato, 'revocato');
  const p = pagineCambiate(prima(), dopo);
  for (const x of [`/sciopero/${revocato.slug}/`, '/', '/citta/venezia/', '/regione/veneto/', '/settore/bus-metro/']) assert.ok(p.includes(x), x);
  assert.ok(!p.includes('/citta/milano/'));
  // Uno sciopero tolto dall'archivio (dopo 60 giorni): la sua pagina ora risponde 404 e si segnala anche quella.
  const tolto = archivioDiProva();
  const via = tolto.scioperi.shift();
  assert.ok(pagineCambiate(prima(), { archivio: tolto, oggi: '2026-11-11' }).includes(`/sciopero/${via.slug}/`));
});

test('la firma di una pagina non cambia solo perché è cambiata la data', () => {
  const aosta = pagineDiZona().find((p) => p.percorso === '/citta/aosta/');
  assert.equal(firmaZona(compattiDiProva(), '2026-11-23', aosta), firmaZona(compattiDiProva(), '2026-11-24', aosta));
  assert.notEqual(firmaZona(compattiDiProva(), '2026-11-11', aosta), firmaZona(compattiDiProva(), '2026-11-19', aosta));
  // Uno sciopero nazionale passa da riga breve a scheda intera: la pagina cambia davvero.
  assert.notEqual(firmaZona(compattiDiProva(), '2026-12-06', aosta), firmaZona(compattiDiProva(), '2026-12-07', aosta));
});

test('sitemap: si segnalano solo indirizzi del sito', () => {
  const xml = `<urlset><url><loc>${configSito.urlBase}/</loc></url><url><loc>${configSito.urlBase}/citta/roma/</loc></url><url><loc>https://altro.example/x</loc></url></urlset>`;
  assert.deepEqual(indirizziSitemap(xml, configSito.urlBase), [`${configSito.urlBase}/`, `${configSito.urlBase}/citta/roma/`]);
});

test('chiave IndexNow: pubblicata nel suo file e controllata', async () => {
  const { uscita } = await buildDiProva();
  assert.equal(chiaveIndexNow(configSito.indexNow), configSito.indexNow);
  assert.equal(readFileSync(join(uscita, `${configSito.indexNow}.txt`), 'utf8'), configSito.indexNow);
  for (const cattiva of ['corta', '../../etc/passwd', 'con spazi dentro', 'a'.repeat(129), 42]) assert.throws(() => chiaveIndexNow(cattiva), /indexNow/, String(cattiva));
});

test('impronta del commit pubblicato: solo su Cloudflare e mai il codice del commit', async () => {
  const commit = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
  assert.match(improntaCommit(commit), /^[0-9a-f]{16}$/);
  assert.equal(improntaCommit('non-un-commit'), null);
  assert.equal(improntaCommit(undefined), null);
  const { uscita } = await buildDiProva();
  assert.equal(JSON.parse(readFileSync(join(uscita, 'dati', 'stato.json'), 'utf8')).impronta_commit, null, 'in locale non c\'è');
  const radice = mkdtempSync(join(tmpdir(), 'fermitutti-impronta-'));
  mkdirSync(join(radice, 'dati'));
  writeFileSync(join(radice, 'dati', 'scioperi.json'), JSON.stringify(archivioDiProva()));
  await build({ dataDir: join(radice, 'dati'), uscita: join(radice, 'public'), oggi: '2026-11-11', immagini: false, log: () => {}, ambiente: { CF_PAGES_COMMIT_SHA: commit } });
  const pubblicato = readFileSync(join(radice, 'public', 'dati', 'stato.json'), 'utf8');
  assert.equal(JSON.parse(pubblicato).impronta_commit, improntaCommit(commit));
  assert.ok(!pubblicato.includes(commit), 'il codice del commit porterebbe al repository');
});
