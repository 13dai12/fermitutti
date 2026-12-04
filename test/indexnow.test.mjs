// Avvisi IndexNow: quali pagine si segnalano a Bing e agli altri motori, chiave pubblicata e impronta del commit.
// Le regole del protocollo chiedono di mandare solo pagine cambiate: qui si controlla che una notte tranquilla non
// faccia segnalare tutto il sito e che un cambio vero faccia segnalare le pagine giuste e solo quelle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { improntaCommit, pagineCambiate, tipoDiCambio, indirizziSitemap, firmaZona, pagineDiZona, testoIndicizzabile, pagineConTestoCambiato } from '../scripts/lib/indexnow.mjs';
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
    assert.equal(tipoDiCambio(['data/scioperi.json', f]), 'codice', f);
  }
  assert.equal(tipoDiCambio(['NOTE_PROGETTO.md', 'DEPLOY.md', 'test/indexnow.test.mjs', '.github/workflows/indexnow.yml']), 'niente');
  assert.equal(tipoDiCambio(['package.json', 'package-lock.json']), 'niente', 'le dipendenze npm non entrano nelle pagine');
  assert.equal(tipoDiCambio(['scripts/lib/indexnow.mjs', 'scripts/indexnow.mjs', 'package-lock.json']), 'niente', 'il codice dell\'avviso non entra nelle pagine');
  assert.equal(tipoDiCambio(['scripts/lib/indexnow.mjs', 'scripts/lib/pagine.mjs']), 'codice');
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
  // Anche la pagina del suo mese e l'elenco dei mesi (scripts/lib/mesi.mjs).
  assert.deepEqual(p.sort(), [`/sciopero/${s.slug}/`, '/citta/verona/', '/regione/veneto/', '/settore/bus-metro/', '/scioperi/novembre-2026/', '/scioperi/'].sort());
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

// Una pagina finta con le parti che contano per i motori e quelle che no (classi, file in /r/<versione>/, ora del controllo).
function paginaFinta(o = {}) {
  const v = { titolo: 'Sciopero a Roma oggi e domani?', descrizione: 'Domani nessuno sciopero a Roma.', robots: '', canonical: 'https://fermitutti.com/citta/roma/', versione: 'aaa111', classe: 'risposta', ora: '2 dicembre 2026 alle ore 14:08', testo: 'Nessuno sciopero per chi viaggia.', link: '/citta/milano/', dati: '{"@type":"WebPage","name":"Roma"}', ...o };
  return `<!DOCTYPE html><html lang="it"><head><title>${v.titolo}</title><meta name="description" content="${v.descrizione}">${v.robots ? `<meta name="robots" content="${v.robots}">` : ''}<link rel="canonical" href="${v.canonical}"><link rel="stylesheet" href="/r/${v.versione}/stile.css"><script src="/r/${v.versione}/tema.js"></script><script type="application/ld+json">${v.dati}</script></head><body><main class="${v.classe}"><h1>Sciopero a Roma</h1><p>Ultimo controllo: <time datetime="2026-12-02T13:08:53Z" data-controllo>${v.ora}</time></p><p class="${v.classe}-testo">${v.testo}</p><a class="${v.classe}" href="${v.link}">Milano</a></main><script src="/r/${v.versione}/app.js"></script></body></html>`;
}

test('testo indicizzabile: conta quello che leggono i motori, non l\'aspetto né l\'ora del controllo', () => {
  const base = testoIndicizzabile(paginaFinta());
  for (const solo of [{ classe: 'fascia fascia-no' }, { versione: 'bbb222' }, { ora: '3 dicembre 2026 alle ore 07:37' }, { testo: 'Nessuno   sciopero per\n chi viaggia.' }, { testo: 'Nessuno&nbsp;sciopero per chi viaggia.' }]) {
    assert.equal(testoIndicizzabile(paginaFinta(solo)), base, JSON.stringify(solo));
  }
  for (const cambio of [{ titolo: 'Sciopero a Roma domani?' }, { descrizione: 'Domani sciopero dei bus.' }, { robots: 'noindex' }, { canonical: 'https://fermitutti.com/citta/milano/' }, { testo: 'Sciopero dei bus ATAC.' }, { link: '/rimborsi/' }, { dati: '{"@type":"Event"}' }]) {
    assert.notEqual(testoIndicizzabile(paginaFinta(cambio)), base, JSON.stringify(cambio));
  }
  assert.equal(testoIndicizzabile(paginaFinta({ testo: 'Treni &amp; bus' })), testoIndicizzabile(paginaFinta({ testo: 'Treni &#38; bus' })));
});

test('cambio di codice: si segnalano le pagine nuove, uscite dalla sitemap o con il testo cambiato, non quelle cambiate solo d\'aspetto', () => {
  const sito = (pagine) => ({ sitemap: Object.keys(pagine), pagina: (p) => pagine[p] ?? null });
  const prima = sito({ '/': paginaFinta(), '/citta/roma/': paginaFinta(), '/citta/milano/': paginaFinta(), '/sciopero/vecchio/': paginaFinta() });
  const dopo = sito({ '/': paginaFinta({ classe: 'nuova', versione: 'ccc333' }), '/citta/roma/': paginaFinta({ testo: 'Anche in questo giorno: treni.' }), '/citta/milano/': paginaFinta({ ora: 'adesso' }), '/sciopero/nuovo/': paginaFinta() });
  assert.deepEqual(pagineConTestoCambiato(prima, dopo), ['/citta/roma/', '/sciopero/nuovo/', '/sciopero/vecchio/']);
  assert.deepEqual(pagineConTestoCambiato(prima, prima), []);
  // Una pagina della sitemap che manca da una delle due build si segnala: meglio un avviso in più che uno in meno.
  assert.deepEqual(pagineConTestoCambiato(prima, { ...prima, pagina: (p) => (p === '/' ? null : paginaFinta()) }), ['/']);
});

test('pagine vere: un altro controllo della fonte o un aspetto nuovo non cambiano niente per i motori', async () => {
  const costruisci = async (ora) => {
    const radice = mkdtempSync(join(tmpdir(), 'fermitutti-indicizzabile-'));
    mkdirSync(join(radice, 'dati'));
    writeFileSync(join(radice, 'dati', 'scioperi.json'), JSON.stringify(archivioDiProva()));
    writeFileSync(join(radice, 'dati', 'stato.json'), JSON.stringify({ ultima_verifica_riuscita: ora, ultima_modifica_dati: '2026-11-11T07:00:00.000Z', ultima_pubblicazione: ora, fonte_guasta_dal: null, scioperi_nel_feed: 33 }));
    const uscita = join(radice, 'public');
    await build({ dataDir: join(radice, 'dati'), uscita, oggi: '2026-11-11', immagini: false, log: () => {}, ambiente: {} });
    const sitemap = indirizziSitemap(readFileSync(join(uscita, 'sitemap.xml'), 'utf8'), configSito.urlBase).map((u) => u.slice(configSito.urlBase.length));
    return { sitemap, pagina: (p) => { try { return readFileSync(join(uscita, p, 'index.html'), 'utf8'); } catch { return null; } } };
  };
  const prima = await costruisci('2026-11-11T07:00:00.000Z');
  const dopo = await costruisci('2026-11-11T13:30:00.000Z');
  assert.ok(prima.sitemap.length > 100, `${prima.sitemap.length} pagine nella sitemap`);
  assert.ok(prima.pagina('/').includes('data-controllo'), 'la home mostra l\'ora del controllo');
  assert.notEqual(prima.pagina('/'), dopo.pagina('/'), 'l\'HTML cambia davvero con l\'ora del controllo');
  assert.deepEqual(pagineConTestoCambiato(prima, dopo), [], 'solo l\'ora del controllo è diversa');
  // Nuovo aspetto: classi diverse e file CSS e JS con un'altra versione nel percorso.
  const ridipinta = { sitemap: dopo.sitemap, pagina: (p) => dopo.pagina(p).replace(/class="/g, 'class="nuovo ').replace(/\/r\/[0-9a-z]+\//g, '/r/zzz999/') };
  assert.deepEqual(pagineConTestoCambiato(prima, ridipinta), []);
  const riscritta = { sitemap: dopo.sitemap, pagina: (p) => (p === '/citta/roma/' ? dopo.pagina(p).replace('</h1>', ' oggi</h1>') : dopo.pagina(p)) };
  assert.deepEqual(pagineConTestoCambiato(prima, riscritta), ['/citta/roma/']);
});
