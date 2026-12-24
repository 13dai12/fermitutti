// La pagina delle novità: che cosa è cambiato negli ultimi 30 giorni, il riquadro in home e il feed.
// La regola: una novità si scrive solo se è successa davvero, e chi legge deve capire com'è adesso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { novitaDi, novitaNuove, ultimaNovita, chiaveNovita, GIORNI_NOVITA, TIPI_NOVITA } from '../scripts/lib/novita.mjs';
import { riassuntoNovita } from '../scripts/lib/pagine-novita.mjs';
import { pagineCambiate, tipoDiCambio } from '../scripts/lib/indexnow.mjs';
import { GIORNI_CONSERVAZIONE } from '../scripts/lib/archivio.mjs';
import { aggiungiGiorni } from '../scripts/lib/date.mjs';
import { archivioDiProva, elabora, paginaSenza, FINTI } from './aiuto.mjs';
import { conRighe } from '../scripts/fonte-finta.mjs';
import { buildDiProva } from './costruisci.mjs';

const NASCITA = '2026-11-01T06:00:00.000Z';
const s = (slug, visto, storia = [], altro = {}) => ({ slug, inizio: '2026-12-20', fine: '2026-12-20', visto_prima: visto, storia, ...altro });
const voce = (quando, tipo, testo = '') => ({ quando, tipo, testo });
const di = (...scioperi) => novitaDi({ scioperi: [s('primo', NASCITA), ...scioperi] }, '2026-11-20');
/** L'archivio di prova dopo che lo sciopero ATVO di Venezia (8598, del 13 novembre) è sparito dal calendario. */
const senzaVenezia = () => elabora(conRighe(paginaSenza(8598), FINTI[9003]), archivioDiProva(), '2026-11-11T09:00:00.000Z').archivio;
const breve = (n) => n.map((x) => `${x.giorno} ${x.tipo} ${x.sciopero.slug}`);

test('il giorno in cui è nato l\'archivio non è una novità', () => {
  assert.deepEqual(di(s('stesso-giorno', '2026-11-01T20:00:00.000Z')), []);
  assert.deepEqual(breve(di(s('dopo', '2026-11-03T08:00:00.000Z'))), ['2026-11-03 nuovo dopo']);
});

test('i giorni sono quelli di Roma', () => {
  assert.deepEqual(breve(di(s('sera', '2026-11-05T23:30:00.000Z'))), ['2026-11-06 nuovo sera']);
});

test('di ogni giorno conta com\'è finita', () => {
  const revocato = voce('2026-11-10T10:00:00.000Z', 'revocato'), tornato = voce('2026-11-10T11:00:00.000Z', 'ripristinato');
  assert.deepEqual(di(s('a', NASCITA, [revocato, tornato])), [], 'revocato e tornato lo stesso giorno: niente');
  assert.deepEqual(breve(di(s('a', NASCITA, [revocato]))), ['2026-11-10 revocato a']);
  assert.deepEqual(breve(di(s('a', '2026-11-10T09:00:00.000Z', [revocato]))), ['2026-11-10 revocato a'], 'comparso e subito revocato: è revocato');
  assert.deepEqual(breve(di(s('a', NASCITA, [revocato, voce('2026-11-12T09:00:00.000Z', 'ripristinato')]))), ['2026-11-12 ripristinato a', '2026-11-10 revocato a']);
  assert.deepEqual(breve(di(s('a', NASCITA, [voce('2026-11-10T08:00:00.000Z', 'modificato', 'Il Ministero ha aggiornato: modalita'), revocato]))), ['2026-11-10 revocato a']);
  // Revocato da giorni, torna con un'altra data (l'archivio scrive due voci insieme): la novità è la data nuova.
  const tornaSpostato = [voce('2026-11-05T10:00:00.000Z', 'revocato'), tornato, voce('2026-11-10T11:00:00.000Z', 'differito')];
  assert.deepEqual(breve(di(s('a', NASCITA, tornaSpostato))), ['2026-11-10 rinviato a', '2026-11-05 revocato a']);
  assert.deepEqual(breve(di(s('a', NASCITA, [voce('2026-11-05T10:00:00.000Z', 'revocato'), tornato, voce('2026-11-10T12:00:00.000Z', 'revocato')]))), ['2026-11-05 revocato a'], 'tornato e di nuovo revocato lo stesso giorno: niente di nuovo');
});

test('cambiano per chi viaggia solo gli orari e le date, non le note', () => {
  const con = (testo) => breve(di(s('a', NASCITA, [voce('2026-11-10T08:00:00.000Z', 'modificato', testo)])));
  assert.deepEqual(con('Il Ministero ha aggiornato: modalita'), ['2026-11-10 orari a']);
  assert.deepEqual(con('Il Ministero ha aggiornato: inizio, fine'), ['2026-11-10 orari a']);
  assert.deepEqual(con('Il Ministero ha aggiornato: note'), []);
  assert.deepEqual(con('Il Ministero ha aggiornato: sindacati, settore'), []);
});

test('un rinvio è una novità sola: lo sciopero nuovo che lo sostituisce non è «nuovo»', () => {
  const vecchio = s('vecchio', NASCITA, [voce('2026-11-10T08:00:00.000Z', 'differito')]);
  assert.deepEqual(breve(di(vecchio, s('nuovo', '2026-11-10T08:00:00.000Z', [], { differito_da: 'vecchio' }))), ['2026-11-10 rinviato vecchio']);
});

test('dopo 30 giorni una novità esce, e l\'archivio la conserva di più', () => {
  const a = { scioperi: [s('primo', NASCITA), s('x', '2026-11-03T08:00:00.000Z')] };
  assert.equal(novitaDi(a, aggiungiGiorni('2026-11-03', GIORNI_NOVITA)).length, 1);
  assert.equal(novitaDi(a, aggiungiGiorni('2026-11-03', GIORNI_NOVITA + 1)).length, 0);
  assert.ok(GIORNI_CONSERVAZIONE > GIORNI_NOVITA);
  assert.deepEqual(novitaDi({ scioperi: [] }, '2026-11-20'), []);
  assert.equal(ultimaNovita([]), null);
});

test('ordine: prima il giorno più recente, e in un giorno prima quello che libera o sposta un viaggio', () => {
  const l = di(s('n', '2026-11-10T07:00:00.000Z'), s('r', NASCITA, [voce('2026-11-10T09:00:00.000Z', 'revocato')]), s('z', '2026-11-12T07:00:00.000Z'));
  assert.deepEqual(breve(l), ['2026-11-12 nuovo z', '2026-11-10 revocato r', '2026-11-10 nuovo n']);
  assert.equal(ultimaNovita(l), '2026-11-12T07:00:00.000Z');
  assert.equal(new Set(l.map(chiaveNovita)).size, l.length);
});

test('riassunto: singolare e plurale, e solo quello che c\'è', () => {
  const n = (...tipi) => riassuntoNovita(tipi.map((tipo) => ({ tipo })));
  assert.equal(n(), '');
  assert.equal(n('nuovo'), '1 sciopero nuovo');
  assert.equal(n('nuovo', 'nuovo', 'revocato', 'tolto', 'rinviato'), '2 scioperi nuovi, 2 revocati e 1 rinviato');
  assert.equal(n('ripristinato', 'orari'), '1 tornato in programma e 1 con gli orari cambiati');
});

test('avvisi ai motori di ricerca: la pagina delle novità solo quando ce n\'è una nuova', () => {
  const prima = { archivio: archivioDiProva(), oggi: '2026-11-11' };
  assert.equal(novitaNuove(prima, prima), false);
  assert.equal(novitaNuove(prima, { ...prima, oggi: '2026-12-11' }), false, 'le novità vecchie che escono non sono una novità');
  const dopo = { archivio: senzaVenezia(), oggi: '2026-11-11' };
  assert.equal(novitaNuove(prima, dopo), true);
  const p = pagineCambiate(prima, dopo);
  assert.ok(p.includes('/novita/') && p.includes('/'));
  assert.equal(new Set(p).size, p.length, 'nessuna pagina segnalata due volte');
  assert.ok(!pagineCambiate(prima, prima).includes('/novita/'));
  assert.equal(tipoDiCambio(['data/scioperi.json', 'data/stato.json', 'data/storico.csv', 'data/revoche.csv']), 'dati');
  assert.equal(tipoDiCambio(['data/aziende_storico.json']), 'codice', 'cambia le pagine: si confronta tutto il sito');
});

// ---------------------------------------------------------------------------------------------------------------
// Pagina, home e feed

const pagina = (uscita, p) => readFileSync(join(uscita, p), 'utf8');
const testoDi = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/\s+/g, ' ');

test('/novita/: ogni riga porta alla pagina dello sciopero e dice che cosa è successo', async () => {
  const { uscita } = await buildDiProva();
  const t = pagina(uscita, 'novita/index.html');
  const novita = novitaDi(archivioDiProva(), '2026-11-11');
  assert.ok(novita.length > 0);
  for (const n of novita) assert.ok(t.includes(`href="/sciopero/${n.sciopero.slug}/"`), chiaveNovita(n));
  // Il 9001 è sparito dalla fonte (revocato) e il 9002 è diventato il 9003 (rinviato).
  assert.match(testoDi(t), /Revocato/);
  assert.match(testoDi(t), /nuova data giovedì 26 novembre/);
  assert.doesNotMatch(t, /undefined|\[object|NaN/);
  assert.doesNotMatch(testoDi(t), /\b(ieri|domani)\b/i, 'la pagina resta online per ore: date intere, mai «ieri»');
});

test('home: le ultime novità stanno sotto la risposta e portano alla pagina completa', async () => {
  const { uscita } = await buildDiProva();
  const t = pagina(uscita, 'index.html');
  assert.ok(t.includes('id="novita-titolo"') && t.includes('href="/novita/"'));
  assert.ok(t.indexOf('id="risposta"') < t.indexOf('id="novita-titolo"'));
  assert.match(t, /<link rel="alternate" type="application\/atom\+xml"[^>]*href="[^"]*\/novita[.]xml"/);
});

test('feed Atom: ben formato, con date e codici unici', async () => {
  const { uscita } = await buildDiProva();
  const x = pagina(uscita, 'novita.xml');
  assert.match(x, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<feed xmlns="http:\/\/www.w3.org\/2005\/Atom" xml:lang="it">/);
  const codici = [...x.matchAll(/<id>([^<]+)<\/id>/g)].map((m) => m[1]);
  assert.equal(new Set(codici).size, codici.length);
  const voci = x.split('<entry>').slice(1);
  assert.ok(voci.length > 0);
  for (const v of voci) {
    assert.match(v, /<title>[^<]+<\/title>/);
    assert.match(v, /<updated>\d{4}-\d\d-\d\dT[\d:.]+Z<\/updated>/);
    assert.match(v, /<link rel="alternate" type="text\/html" href="https?:\/\/[^"]+\/sciopero\/[^"]+\/"\/>/);
  }
  // Ogni «&» è un'entità e i tag si chiudono tutti: un lettore di notizie rifiuta il feed al primo errore.
  assert.doesNotMatch(x, /&(?!(amp|lt|gt|quot|#\d+);)/);
  const pila = [];
  for (const [, chiude, nome, vuoto] of x.replace(/<\?[^>]*\?>/, '').matchAll(/<(\/?)([a-z]+)[^>]*?(\/?)>/g)) {
    if (chiude) assert.equal(pila.pop(), nome); else if (!vuoto) pila.push(nome);
  }
  assert.deepEqual(pila, []);
});

test('ogni tipo di novità ha un\'etichetta con uno stato che il sito conosce', () => {
  const css = readFileSync(new URL('../src/stile.css', import.meta.url), 'utf8');
  for (const [tipo, t] of Object.entries(TIPI_NOVITA)) {
    assert.ok(t.testo && t.classe, tipo);
    assert.ok(css.includes(`.pill-stato.${t.classe}`) || css.includes(`.pill.${t.classe}`) || css.includes(`.${t.classe}`), `${tipo}: manca lo stile .${t.classe}`);
  }
});

test('uno sciopero tolto dal calendario prima del suo giorno compare fra le novità', () => {
  const n = novitaDi(senzaVenezia(), '2026-11-11').filter((x) => x.sciopero.id === '8598');
  assert.deepEqual(n.map((x) => [x.tipo, x.giorno]), [['revocato', '2026-11-11']]);
});
