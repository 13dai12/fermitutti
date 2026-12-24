// Pagine doppie degli scioperi: titoli unici (Bing li chiede) e canonical delle copie identiche verso il rappresentante.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from '../scripts/build.mjs';
import { chiBreve, sindacatoBreve, etichetteDistintive, compatto, titoliPagina, titoloPagina, quandoBreve } from '../scripts/lib/presenta.mjs';
import { rappresentanti, raggruppa } from '../src/js/elenchi.mjs';
import { schedaModello } from '../src/js/schede.mjs';
import { elabora, paginaCon, cartellaDiProva } from './aiuto.mjs';
import { rigaMit } from '../scripts/fonte-finta.mjs';
import { archivioVuoto } from '../scripts/lib/archivio.mjs';
import { BASE } from './dominio.mjs';

test('chiBreve e sindacatoBreve: poche parole intere, senza «Personale» e senza sigle di rappresentanza', () => {
  assert.equal(chiBreve({ categoria: 'PERSONALE SOC. ENAV AEROPORTO BARI' }).toLowerCase(), 'enav aeroporto bari');
  assert.equal(chiBreve({ categoria: 'Personale Aviation Services aeroporti di Roma Fiumicino e Ciampino' }), 'Aviation Services aeroporti di Roma');
  assert.equal(chiBreve({ categoria: 'Personale ADR Security aeroporti di Roma (Fiumicino e Ciampino)' }), 'ADR Security aeroporti di Roma');
  assert.equal(chiBreve({ categoria: 'Personale addetto alla Gestione Operativa Autolinee (Goa) Ferrovie Sud Est di Bari' }), 'Gestione Operativa Autolinee (Goa)');
  assert.equal(chiBreve({ categoria: '' }), '');
  assert.equal(sindacatoBreve({ sindacati: 'OSR FILT-CGIL/FIT-CISL/UILT-UIL' }), 'FILT-CGIL e altri');
  assert.equal(sindacatoBreve({ sindacati: 'RSA UILT-UIL' }), 'UILT-UIL');
  assert.equal(sindacatoBreve({ sindacati: null }), '');
  assert.ok(sindacatoBreve({ sindacati: 'USB LAVORO PRIVATO/ORSA TPL/FAISA-CONFAIL' }, 25).length <= 25, 'con «e altri» resta nel limite');
});

test('quandoBreve e titoliPagina: versioni sempre più corte, con l\'etichetta e la data che restano', () => {
  const s = { settore: 'Trasporto aereo', settore_slug: 'aerei', zona_tipo: 'nazionale', inizio: '2027-01-15', fine: '2027-01-15' };
  assert.equal(quandoBreve(s), '15 gennaio 2027');
  assert.equal(quandoBreve(s, false), '15 gennaio');
  assert.equal(quandoBreve({ inizio: '2026-12-16', fine: '2026-12-17' }), '16-17 dicembre 2026');
  assert.equal(quandoBreve({ inizio: '2026-11-30', fine: '2026-12-01' }), '30 novembre - 1 dicembre 2026');
  assert.equal(quandoBreve({ inizio: '2026-12-31', fine: '2027-01-01' }), '31 dicembre 2026 - 1 gennaio 2027');
  const titoli = titoliPagina(s, 'ENAV aeroporto Linate');
  assert.equal(titoli[0], `${titoloPagina(s)} (ENAV aeroporto Linate)`, 'il primo è il titolo completo di sempre');
  for (let i = 1; i < titoli.length; i++) assert.ok(titoli[i].length < titoli[i - 1].length, titoli[i]);
  assert.ok(titoli.every((x) => x.endsWith('(ENAV aeroporto Linate)') && x.includes('15 gennaio')), 'etichetta e data in ogni versione');
  assert.ok(titoli.some((x) => !x.includes('in tutta Italia')), 'per gli scioperi nazionali si può togliere «in tutta Italia»');
  const locale = titoliPagina({ ...s, settore: 'Trasporto pubblico locale', settore_slug: 'bus-metro', zona_tipo: 'provincia', provincia: 'Bari', regione: 'Puglia' });
  assert.ok(locale.every((x) => x.includes('a Bari')), 'il luogo di uno sciopero locale resta sempre');
});

test('etichetteDistintive: la pagina principale resta com\'è, le altre prendono la prima voce che le distingue', () => {
  const s = (slug, x = {}) => ({ slug, id: slug.length, settore_slug: 'aerei', categoria: 'Personale ENAV', sindacati: 'UILT-UIL', ...x });
  const scioperi = [
    s('a-enav'), s('a-enav-bari', { categoria: 'Personale ENAV aeroporto Bari' }), s('a-techno', { categoria: 'Personale Techno Sky' }),
    s('a-enav-2', { sindacati: 'USB' }), s('a-enav-3', { id: 99 }),
    s('g-cub', { settore_slug: 'generale', categoria: 'Sciopero generale', sindacati: 'CUB/SGB' }),
    s('g-unione', { settore_slug: 'generale', categoria: 'Sciopero generale', sindacati: 'USI', esclude_trasporti: true }),
    s('solo'),
  ];
  const gruppo = (x) => (x.slug === 'solo' ? 'solo' : x.slug[0]);
  const et = etichetteDistintive(scioperi, gruppo, new Map([['a-enav-2', 'a-enav'], ['a-enav-3', 'a-enav']]));
  assert.equal(et.has('a-enav'), false, 'principale: prima per indirizzo tra quelle che non sono copie');
  assert.match(et.get('a-enav-bari'), /^ENAV aeroporto Bari$/i);
  assert.equal(et.get('a-techno'), 'Techno Sky');
  assert.equal(et.get('a-enav-2'), 'USB', 'copia con sindacati diversi');
  assert.equal(et.get('a-enav-3'), 'codice 99', 'copia identica in tutto: il codice del Ministero');
  assert.equal(et.has('g-cub'), false, 'principale: quella che riguarda i trasporti');
  assert.equal(et.get('g-unione'), 'esclusi i trasporti');
  assert.equal(et.has('solo'), false);
});

// Tre scioperi nello stesso giorno e luogo: due identici per chi viaggia (sindacati diversi), uno di un'altra azienda.
const NAPOLI = { inizio: '28/12/2026', settore: 'Trasporto pubblico locale', rilevanza: 'Locale', regione: 'Campania', provincia: 'Napoli' };
const PRIMO = rigaMit({ ...NAPOLI, codice: 9101, modalita: '4 ORE: DALLE 11.00 ALLE 15.00', sindacati: 'OSR FILT-CGIL/FIT-CISL', categoria: 'PERSONALE SOC. ANM DI NAPOLI' });
const COPIA = rigaMit({ ...NAPOLI, codice: 9102, modalita: '4 ORE: DALLE 11.00 ALLE 15.00', sindacati: 'USB LAVORO PRIVATO', categoria: 'PERSONALE SOC. ANM DI NAPOLI' });
const ALTRO = rigaMit({ ...NAPOLI, codice: 9103, modalita: '4 ORE: DALLE 18.00 ALLE 22.00', sindacati: 'ORSA TPL', categoria: 'PERSONALE SOC. EAV DI NAPOLI' });

function archivioConDoppioni() {
  return elabora(paginaCon(PRIMO, COPIA, ALTRO), archivioVuoto(), '2026-11-10T22:00:00.000Z').archivio;
}

test('rappresentanti: la copia identica rimanda allo sciopero con il codice più basso, come nelle schede', () => {
  const archivio = archivioConDoppioni();
  const perSlug = new Map(archivio.scioperi.map((s) => [s.slug, s]));
  const perId = new Map(archivio.scioperi.map((s) => [s.id, s]));
  const mappa = rappresentanti(archivio.scioperi.map((s) => compatto(s, perSlug)));
  assert.equal(mappa.get(perId.get('9102').slug), perId.get('9101').slug);
  assert.equal(mappa.has(perId.get('9101').slug), false);
  assert.equal(mappa.has(perId.get('9103').slug), false, 'un altro orario e un\'altra azienda: non è una copia');
});

test('scheda: «Proclamato N volte da sindacati diversi» solo se i sindacati sono davvero diversi', () => {
  const schede = (...righe) => {
    const { archivio } = elabora(paginaCon(...righe), archivioVuoto(), '2026-11-10T22:00:00.000Z');
    const perSlug = new Map(archivio.scioperi.map((s) => [s.slug, s]));
    return raggruppa(archivio.scioperi.filter((s) => s.inizio === '2026-12-28').map((s) => compatto(s, perSlug))).map((s) => schedaModello(s, '2026-11-11'));
  };
  const DOPPIA = PRIMO.replace('data-codice="9101"', 'data-codice="9104"');
  const sola = schede(PRIMO, DOPPIA);
  assert.equal(sola.length, 1, 'la stessa riga scritta due volte: una scheda');
  assert.equal(sola[0].proclamazioni, null);
  const [tre] = schede(PRIMO, COPIA, DOPPIA);
  assert.deepEqual(tre.proclamazioni.map((p) => p.testo), ['OSR FILT-CGIL/FIT-CISL', 'USB LAVORO PRIVATO']);
  assert.equal(tre.proclamazioni[0].url, tre.url, 'la prima è quella della scheda');
});

test('build: titoli unici, la copia ha il canonical del rappresentante e resta fuori dalla sitemap', async () => {
  const radice = cartellaDiProva('doppioni');
  const dati = join(radice, 'dati');
  mkdirSync(dati);
  const archivio = archivioConDoppioni();
  writeFileSync(join(dati, 'scioperi.json'), JSON.stringify(archivio));
  writeFileSync(join(dati, 'stato.json'), JSON.stringify({ ultima_verifica_riuscita: '2026-11-11T07:00:00.000Z', ultima_modifica_dati: '2026-11-11T07:00:00.000Z', ultima_pubblicazione: '2026-11-11T07:00:00.000Z', fonte_guasta_dal: null, scioperi_nel_feed: 1 }));
  const uscita = join(radice, 'public');
  await build({ dataDir: dati, uscita, oggi: '2026-11-11', immagini: false, log: () => {}, ambiente: {} });
  const slug = (id) => archivio.scioperi.find((s) => s.id === id).slug;
  const leggi = (id) => readFileSync(join(uscita, 'sciopero', slug(id), 'index.html'), 'utf8');
  const titolo = (t) => /<title>([^<]+)<\/title>/.exec(t)[1];
  const canonical = (t) => /<link rel="canonical" href="([^"]+)">/.exec(t)[1];
  const [primo, copia, altro] = ['9101', '9102', '9103'].map(leggi);
  assert.equal(new Set([primo, copia, altro].map(titolo)).size, 3, 'tre titoli diversi');
  assert.doesNotMatch(titolo(primo), /\(/, 'il rappresentante tiene il titolo semplice');
  assert.match(titolo(copia), /\(USB LAVORO PRIVATO\)/);
  assert.match(titolo(altro), /di Napoli\)/i);
  assert.equal(canonical(primo), `${BASE}/sciopero/${slug('9101')}/`);
  assert.equal(canonical(copia), `${BASE}/sciopero/${slug('9101')}/`, 'la copia rimanda al rappresentante');
  assert.equal(canonical(altro), `${BASE}/sciopero/${slug('9103')}/`);
  const sitemap = readFileSync(join(uscita, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.includes(`/sciopero/${slug('9101')}/`));
  assert.ok(sitemap.includes(`/sciopero/${slug('9103')}/`));
  assert.ok(!sitemap.includes(`/sciopero/${slug('9102')}/`), 'la copia non va nella sitemap');
});
