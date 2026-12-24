// La pagina delle novità: che cosa è cambiato negli ultimi 30 giorni, il riquadro in home e il feed.
// La regola: una novità si scrive solo se è successa davvero, e chi legge deve capire com'è adesso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { novitaDi, pagineConNovita, ultimaNovita, chiaveNovita, GIORNI_NOVITA, TIPI_NOVITA } from '../scripts/lib/novita.mjs';
import { riassuntoNovita, paginaNovita, feedNovita } from '../scripts/lib/pagine-novita.mjs';
import { creaContesto } from '../scripts/lib/contesto.mjs';
import { compatto } from '../scripts/lib/presenta.mjs';
import sito from '../config/sito.mjs';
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
const testoDi = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/\s+/g, ' ');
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

test('una revoca dedotta da noi e poi smentita non è un ritorno in programma: è la correzione di un errore', () => {
  const sparito = voce('2026-11-05T10:00:00.000Z', 'revocato', 'Non è più presente nel calendario ufficiale del Ministero.');
  const smentito = voce('2026-11-09T10:00:00.000Z', 'ripristinato', 'Per la Commissione di garanzia è ancora in programma: non è revocato.');
  assert.deepEqual(breve(di(s('a', NASCITA, [sparito, smentito]))), ['2026-11-09 corretto a'], 'la revoca mai avvenuta non si racconta');
  // Revocato davvero dopo la correzione: si dice, e la correzione resta.
  assert.deepEqual(breve(di(s('a', NASCITA, [sparito, smentito, voce('2026-11-12T10:00:00.000Z', 'revocato')]))), ['2026-11-12 revocato a', '2026-11-09 corretto a']);
  assert.deepEqual(breve(di(s('a', NASCITA, [sparito, smentito, voce('2026-11-09T14:00:00.000Z', 'revocato')]))), ['2026-11-09 revocato a'], 'revocato davvero lo stesso giorno della correzione');
  // Durata meno di un giorno: niente, come per una revoca vera. Se poi quel giorno lo revocano davvero, si dice.
  const subito = { ...sparito, quando: '2026-11-09T08:00:00.000Z' };
  assert.deepEqual(di(s('a', NASCITA, [subito, smentito])), []);
  assert.deepEqual(breve(di(s('a', NASCITA, [subito, smentito, voce('2026-11-09T14:00:00.000Z', 'revocato')]))), ['2026-11-09 revocato a']);
  // Quella scritta da una fonte ufficiale c'è stata: allora è tornato in programma. E così chi ricompare nel calendario.
  const scritta = voce('2026-11-05T10:00:00.000Z', 'revocato', 'La Commissione di garanzia lo segna come revocato.');
  assert.deepEqual(breve(di(s('a', NASCITA, [scritta, smentito]))), ['2026-11-09 ripristinato a', '2026-11-05 revocato a']);
  assert.deepEqual(breve(di(s('a', NASCITA, [sparito, voce('2026-11-09T10:00:00.000Z', 'ripristinato', 'È ricomparso nel calendario ufficiale.')]))), ['2026-11-09 ripristinato a', '2026-11-05 revocato a']);
  // Nella pagina e nel feed.
  const a = archivioDiProva();
  Object.assign(a.scioperi.find((y) => y.id === '8598'), { stato: 'confermato', storia: [sparito, smentito] });
  const ctx = creaContesto({ archivio: a, stato: {}, oggi: '2026-11-12', sito, aff: {}, versione: 'x', storico: null });
  const pagina = testoDi(paginaNovita(ctx));
  assert.match(pagina, /1 nostra correzione/);
  assert.match(pagina, /ATVO[^.]*da noi risultava revocato per errore Non è revocato/);
  assert.doesNotMatch(pagina, /Di nuovo in programma|tornat[oi] in programma/);
  assert.match(feedNovita(ctx), /<title>Non è revocato: /);
});

test('revocato e poi tornato: la riga lo dice, anche quando lo sciopero è già passato', () => {
  const storia = [voce('2026-11-05T10:00:00.000Z', 'revocato'), voce('2026-11-07T10:00:00.000Z', 'ripristinato')];
  const tornati = (l) => l.map((n) => [n.tipo, n.tornato]);
  assert.deepEqual(tornati(di(s('a', NASCITA, storia))), [['ripristinato', false], ['revocato', true]]);
  assert.deepEqual(tornati(di(s('a', NASCITA, [...storia, voce('2026-11-09T10:00:00.000Z', 'revocato')]))), [['revocato', false], ['ripristinato', false], ['revocato', true]]);
  // Nella pagina e nel feed: la fonte della revoca vecchia non si inventa, e la nota resta anche dopo il giorno dello sciopero.
  const a = archivioDiProva();
  const x = a.scioperi.find((y) => y.id === '8598');
  Object.assign(x, { stato: 'confermato', rimosso_il: '2026-11-14T00:10:00.000Z', storia: [voce('2026-11-11T10:00:00.000Z', 'revocato'), voce('2026-11-12T10:00:00.000Z', 'ripristinato')] });
  const ctx = creaContesto({ archivio: a, stato: {}, oggi: '2026-11-20', sito, aff: {}, versione: 'x', storico: null });
  const righe = [...paginaNovita(ctx).matchAll(/<li>.*?<\/li>/gs)].map((m) => testoDi(m[0])).filter((t) => /Revocato/.test(t) && /ATVO/.test(t));
  assert.equal(righe.length, 1);
  assert.match(righe[0], /Poi è tornato in programma/);
  assert.doesNotMatch(righe[0], /calendario ufficiale|lo scrive/);
  assert.match(feedNovita(ctx), /Revocato:[^<]*<\/title>(?:(?!<\/entry>)[\s\S])*Poi è tornato in programma/);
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
  const con = (v) => ({ ...v, compatti: new Map(v.archivio.scioperi.map((x) => [x.id, compatto(x, new Map(v.archivio.scioperi.map((y) => [y.slug, y])))])) });
  const pagine = (a, b) => pagineConNovita(con(a), con(b));
  assert.deepEqual(pagine(prima, prima), []);
  assert.deepEqual(pagine(prima, { ...prima, oggi: '2026-12-11' }), [], 'le novità vecchie che escono non sono una novità');
  const dopo = { archivio: senzaVenezia(), oggi: '2026-11-11' };
  assert.deepEqual(pagine(prima, dopo), ['/novita/', '/']);
  // Uno sciopero nuovo che quelle pagine non mostrano non è un motivo per segnalarle.
  const nuovo = (altro) => { const a = archivioDiProva(); const x = a.scioperi.find((y) => y.id === '8598'); a.scioperi.push({ ...structuredClone(x), id: '9999', slug: 'nuovo', visto_prima: '2026-11-11T09:00:00.000Z', storia: [], inizio: '2026-11-25', fine: '2026-11-25', giorno_da: '2026-11-25', giorno_a: '2026-11-25', ...altro }); return { archivio: a, oggi: '2026-11-11' }; };
  assert.deepEqual(pagine(prima, nuovo({})), ['/novita/', '/']);
  assert.deepEqual(pagine(prima, nuovo({ settore: 'Trasporto merci', settore_slug: 'merci', coinvolti: ['merci'] })), ['/novita/'], 'le merci non toccano chi viaggia: in home non ci sono');
  assert.deepEqual(pagine(prima, nuovo({ esclude_trasporti: true })), []);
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
