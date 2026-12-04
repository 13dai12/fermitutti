// Scioperi mese per mese (scripts/lib/mesi.mjs, paginaMese e paginaMesi in scripts/lib/pagine.mjs): quali mesi hanno
// una pagina, il riassunto scritto dai dati, le franchigie ufficiali, la sitemap e gli avvisi a Bing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { slugMese, nomeMese, meseDopo, mesePrima, mesiDelSito, scioperiDelMese, riassuntoMese, franchigieDelMese, firmaMese } from '../scripts/lib/mesi.mjs';
import { pagineMesiCambiate } from '../scripts/lib/indexnow.mjs';
import { normalizza } from '../scripts/lib/normalizza.mjs';
import { compatto } from '../scripts/lib/presenta.mjs';
import { buildDiProva } from './costruisci.mjs';

const FRANCHIGIE = JSON.parse(readFileSync(new URL('../data/franchigie.json', import.meta.url), 'utf8')).franchigie;

let id = 900;
function sciopero({ inizio, fine = inizio, settore, modalita = '24 ORE', categoria = 'PERSONALE', regione = 'Italia', provincia = 'Tutte', rilevanza = 'Nazionale', stato = 'confermato' }) {
  const s = normalizza({ id: String(id++), inizio, fine, settore, rilevanza, regione, provincia, modalita, sindacati: 'PROVA', categoria, note: '', proclamazione: '2026-11-01', ricezione: '2026-11-01' });
  s.slug = `${s.slug_base}-${s.id}`;
  s.stato = stato;
  return compatto(s, new Map());
}

test('nomi e indirizzi dei mesi, anche a cavallo dell\'anno', () => {
  assert.equal(slugMese('2026-12'), 'dicembre-2026');
  assert.equal(nomeMese('2027-01'), 'gennaio 2027');
  assert.equal(meseDopo('2026-12'), '2027-01');
  assert.equal(mesePrima('2027-01'), '2026-12');
});

test('quali mesi: quello in corso e i successivi fino all\'ultimo sciopero, almeno il mese dopo; il mese prima fuori dagli indici', () => {
  const treni = sciopero({ inizio: '2027-02-10', settore: 'Ferroviario' });
  assert.deepEqual(mesiDelSito([treni], '2026-12-04'), { indicizzati: ['2026-12', '2027-01', '2027-02'], passato: '2026-11' });
  assert.deepEqual(mesiDelSito([], '2026-12-31'), { indicizzati: ['2026-12', '2027-01'], passato: '2026-11' });
  // Uno sciopero revocato non allunga l'elenco dei mesi.
  const revocato = sciopero({ inizio: '2027-05-10', settore: 'Aereo', stato: 'revocato' });
  assert.deepEqual(mesiDelSito([revocato], '2026-12-04').indicizzati, ['2026-12', '2027-01']);
});

test('il riassunto del mese: giorni nazionali, scioperi locali, revoche, franchigia delle feste, preavviso', () => {
  const lista = [
    sciopero({ inizio: '2026-12-04', settore: 'Generale', categoria: 'SCIOPERO GENERALE CATEGORIE PUBBLICHE E PRIVATE' }),
    sciopero({ inizio: '2026-12-14', settore: 'Aereo', categoria: 'PERSONALE SOC. ENAV' }),
    sciopero({ inizio: '2026-12-15', settore: 'Trasporto pubblico locale', categoria: 'PERSONALE SOC. CSP DI CIVITAVECCHIA (RM)', regione: 'Lazio', provincia: 'Roma', rilevanza: 'Territoriale', modalita: '4 ORE: DALLE 8.30 ALLE 12.30' }),
    sciopero({ inizio: '2026-12-15', settore: 'Taxi', stato: 'revocato' }),
    sciopero({ inizio: '2026-12-18', settore: 'Trasporto merci', categoria: 'PERSONALE IMPRESE AUTOTRASPORTO MERCI' }),
  ];
  const franchigie = franchigieDelMese(FRANCHIGIE, '2026-12');
  assert.deepEqual(franchigie.map(({ settori, dal, al }) => ({ settori, dal, al })), [{ settori: ['treni', 'aerei'], dal: '2026-12-18', al: '2027-01-07' }]);
  assert.ok(franchigie[0].fonti.length === 2 && franchigie[0].fonti.every((f) => f.url.startsWith('https://')));
  assert.deepEqual(riassuntoMese(scioperiDelMese(lista, '2026-12'), '2026-12', '2026-12-04', franchigie), [
    'A dicembre 2026 il calendario ufficiale ha 4 scioperi dei trasporti (uno riguarda solo le merci, i servizi in appalto o altri settori che di norma non fermano chi viaggia).',
    'In tutta Italia: venerdì 4 (sciopero generale) e lunedì 14 (aerei).',
    'Scioperi locali o regionali: Civitavecchia (Roma).',
    'Uno sciopero risulta revocato: li trovi qui sotto, segnati.',
    'Dal 18 dicembre 2026 al 7 gennaio 2027 le regole ufficiali non permettono scioperi dei treni e degli aerei: è un periodo di franchigia.',
    'Uno sciopero dei trasporti va annunciato almeno 10 giorni prima: la pagina si aggiorna da sola quando ne arrivano di nuovi.',
  ]);
  assert.equal(riassuntoMese([], '2027-03', '2026-12-04')[0], 'Per ora a marzo 2027 non c\'è nessuno sciopero dei trasporti nel calendario ufficiale.');
  // Un mese già finito non parla di scioperi in arrivo.
  assert.ok(!riassuntoMese([], '2026-11', '2026-12-04').some((f) => f.includes('10 giorni prima')));
});

test('Bing: si segnala il mese che cambia (e l\'elenco dei mesi), non gli altri', () => {
  const prima = [sciopero({ inizio: '2027-01-15', settore: 'Aereo' })];
  const dopo = [...prima, sciopero({ inizio: '2027-01-20', settore: 'Ferroviario' })];
  assert.notEqual(firmaMese(prima, '2027-01'), firmaMese(dopo, '2027-01'));
  assert.deepEqual(pagineMesiCambiate(prima, '2026-12-04', dopo, '2026-12-04'), ['/scioperi/gennaio-2027/', '/scioperi/']);
  assert.deepEqual(pagineMesiCambiate(prima, '2026-12-04', prima, '2026-12-05'), []);
  // Il primo del mese il mese scorso esce dalla sitemap e il mese dopo entra: si segnalano tutti e due.
  assert.deepEqual(pagineMesiCambiate(prima, '2026-12-31', prima, '2027-01-01'), ['/scioperi/dicembre-2026/', '/scioperi/febbraio-2027/', '/scioperi/']);
});

test('build: elenco dei mesi e pagine dei mesi nella sitemap, il mese scorso solo raggiungibile', async () => {
  const { uscita } = await buildDiProva();
  const sitemap = readFileSync(join(uscita, 'sitemap.xml'), 'utf8');
  const elenco = readFileSync(join(uscita, 'scioperi', 'index.html'), 'utf8');
  const mesi = [...elenco.matchAll(/<a href="\/scioperi\/([a-z]+-\d{4})\/">/g)].map((m) => m[1]);
  assert.ok(mesi.includes('novembre-2026') && mesi.includes('dicembre-2026'), mesi.join(','));
  assert.match(sitemap, /<loc>[^<]*\/scioperi\/<\/loc>/);
  for (const m of mesi.filter((x) => x !== 'ottobre-2026')) {
    const html = readFileSync(join(uscita, 'scioperi', m, 'index.html'), 'utf8');
    const titolo = /<title>([^<]*)<\/title>/.exec(html)[1];
    assert.ok(titolo.length <= 65 && !titolo.includes('…'), titolo);
    assert.match(html, /<h1>Scioperi di [a-z]+ \d{4}<\/h1>/);
    assert.match(html, /<h2 id="breve-titolo">Il mese in breve<\/h2>/);
    assert.ok(sitemap.includes(`/scioperi/${m}/</loc>`), `${m} nella sitemap`);
  }
  const passato = join(uscita, 'scioperi', 'ottobre-2026', 'index.html');
  assert.ok(existsSync(passato));
  assert.match(readFileSync(passato, 'utf8'), /<meta name="robots" content="noindex/);
  assert.ok(!sitemap.includes('/scioperi/ottobre-2026/'));
  // Il piè di pagina porta all'elenco dei mesi da ogni pagina; la pagina di uno sciopero porta al suo mese.
  assert.match(readFileSync(join(uscita, 'index.html'), 'utf8'), /<a href="\/scioperi\/">Scioperi per mese<\/a>/);
});
