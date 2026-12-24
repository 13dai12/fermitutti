// Lo stesso sciopero scritto due volte dal Ministero, uguale in tutto (ANM Napoli del 15 gennaio 2027), e poi una sola delle due
// righe tolta o segnata revocata. Finché l'altra è in programma lo sciopero c'è: dirlo revocato lascerebbe a piedi chi ci crede.
// È successo il 24 novembre 2026 con lo sciopero GAM e PS del 17 dicembre.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { avviaFonteFinta, rigaMit, REVOCATO } from '../scripts/fonte-finta.mjs';
import { aggiorna } from '../scripts/aggiorna.mjs';
import { guidaDi } from '../scripts/lib/archivio.mjs';
import { validaArchivio } from '../scripts/lib/valida-archivio.mjs';
import { novitaDi } from '../scripts/lib/novita.mjs';
import { paginaCon, cartellaDiProva } from './aiuto.mjs';

const ANM = {
  inizio: '15/01/2027', settore: 'Trasporto pubblico locale', rilevanza: 'Locale', regione: 'Campania', provincia: 'Napoli', modalita: '4 ORE: DALLE 11.00 ALLE 15.00',
  sindacati: 'OSR FILT-CGIL/FIT-CISL', categoria: 'PERSONALE SOC. ANM DI NAPOLI', proclamazione: '05/11/2026', ricezione: '05/11/2026 12:29',
};
const riga = (x = {}) => rigaMit({ ...ANM, ...x });
const C = riga(), R = riga({ stato: REVOCATO }), ILLEGGIBILE = riga({ fine: '01/01/2027' });
const VENTIDUE = { inizio: '22/01/2027' };
// Uguale in tutto, ma proclamato un altro giorno: è un altro sciopero.
const SECONDO_ATTO = { proclamazione: '09/11/2026', ricezione: '09/11/2026 10:00' };
// La riga della Commissione per lo stesso sciopero.
const SUA = { nodo: 383001, da: '2027-01-15', a: '2027-01-15', settore: 'Trasporto pubblico locale', azienda: 'ANM', ambito: 'NAPOLI', sindacato: 'Filt Cgil, Fit Cisl', modalita: 'dalle ore 11.00 alle ore 15.00', stato: 'attivo', rilevanza: 'Locale', proclamazione: '2026-11-05', note: '' };

let ministero, commissione, pagina;
before(async () => {
  commissione = await avviaFonteFinta(0);
  ministero = createServer((_, res) => { res.writeHead(pagina ? 200 : 500, { 'content-type': 'text/html; charset=UTF-8' }); res.end(pagina ?? 'Errore'); });
  await new Promise((ok) => ministero.listen(0, '127.0.0.1', ok));
});
after(() => { ministero.close(); commissione.server.close(); });

const archivioDi = (dir) => JSON.parse(readFileSync(join(dir, 'scioperi.json'), 'utf8'));
const anm = (dir) => archivioDi(dir).scioperi.filter((s) => s.categoria.includes('ANM') && s.inizio >= '2027-01-15');
const stati = (dir) => anm(dir).map((s) => s.stato);
const novita = (dir, oggi) => novitaDi(archivioDi(dir), oggi).filter((n) => n.sciopero.inizio >= '2027-01-15').map((n) => `${n.giorno} ${n.tipo}`);

/** Un giro dello script, a tante ore dal primo. righe: quelle ANM nella pagina del Ministero; null: il Ministero non risponde. */
async function giro(dir, ore, righe) {
  pagina = righe && paginaCon(...righe);
  const r = await aggiorna({
    fonteUrl: `http://127.0.0.1:${ministero.address().port}/scioperi`, riservaUrl: `${commissione.url}/calendario-scioperi`, dataDir: dir,
    adesso: new Date(Date.parse('2026-11-11T09:00:00Z') + ore * 3600000), tentativi: 1, attesaMs: 1, timeoutMs: 2000, log: () => {},
  });
  assert.equal(r.ok, true);
  validaArchivio(archivioDi(dir));
  return r;
}
/** Un sito che ha già letto quelle righe. La Commissione di norma non ha niente su di loro. */
async function sito(righe, dellaCommissione = []) {
  Object.assign(commissione.riserva, { righe: dellaCommissione, guasta: false });
  const dir = cartellaDiProva('gemelle');
  await giro(dir, 0, righe);
  assert.deepEqual(stati(dir), righe.map(() => 'confermato'));
  commissione.riserva.richieste.length = 0;
  return dir;
}
/** Cambia a mano nell'archivio le copie indicate (0, 1), per partire da una situazione che qui non può nascere. */
function cambia(dir, quali, come) {
  const a = archivioDi(dir), codici = anm(dir).filter((_, i) => quali.includes(i)).map((s) => s.id);
  for (const s of a.scioperi.filter((x) => codici.includes(x.id))) come(s);
  writeFileSync(join(dir, 'scioperi.json'), JSON.stringify(a));
}

test('tolta o revocata una sola delle righe uguali: lo sciopero resta in programma, senza novità e senza ripubblicare', async () => {
  const casi = {
    'tolta una': [[C, C], [C]],
    'revocata la prima': [[C, C], [R, C]],
    'revocata la seconda': [[C, C], [C, R]],
    'revocata una, e le righe cambiano posto a ogni lettura': [[C, C], [R, C], [C, R]],
    'di tre, una tolta e una revocata': [[C, C, C], [R, C], [C, R]],
    'tolta una, e l\'altra non si legge': [[C, C], [ILLEGGIBILE]],
    'revocata una, e l\'altra non si legge': [[C, C], [R, ILLEGGIBILE], [ILLEGGIBILE, R]],
  };
  for (const [nome, [prima, ...dopo]] of Object.entries(casi)) {
    const dir = await sito(prima);
    for (const [k, ore] of [0.5, 1, 26, 26.5, 50].entries()) {
      const r = await giro(dir, ore, dopo[k % dopo.length]);
      assert.deepEqual(stati(dir), prima.map(() => 'confermato'), `${nome}, dopo ${ore} ore`);
      assert.equal(r.cambiato, false, `${nome}, dopo ${ore} ore: i dati non sono cambiati`);
    }
    assert.deepEqual(novita(dir, '2026-11-13'), [], nome);
    assert.deepEqual(commissione.riserva.richieste, [], `${nome}: alla Commissione non serve chiedere niente`);
  }
});

test('tolte o revocate tutte e due: revocate tutte e due, nello stesso momento', async () => {
  for (const righe of [[R], [R, R]]) {
    const dir = await sito([C, C]);
    await giro(dir, 0.5, righe);
    assert.deepEqual(anm(dir).map((s) => [s.stato, s.revoca_esplicita]), [['revocato', 'mit'], ['revocato', 'mit']], 'la revoca scritta su una riga vale per la copia che non c\'è più');
    assert.deepEqual(novita(dir, '2026-11-11'), ['2026-11-11 revocato', '2026-11-11 revocato']);
    // Una torna in programma: tornano tutte e due, e la seconda lettura non cambia niente. La revoca era vera: non è una correzione.
    await giro(dir, 26, [C]);
    assert.deepEqual(stati(dir), ['confermato', 'confermato']);
    assert.deepEqual(novita(dir, '2026-11-12').slice(0, 2), ['2026-11-12 ripristinato', '2026-11-12 ripristinato']);
    assert.equal((await giro(dir, 26.5, [C])).cambiato, false);
  }
  // La riga può essere quella della seconda copia: la prima viene dal vecchio feed, e il suo codice non dice il minuto.
  const vecchia = await sito([C, C]);
  cambia(vecchia, [0], (s) => { s.id = '8660'; });
  await giro(vecchia, 0.5, [R]);
  assert.deepEqual(anm(vecchia).map((s) => [s.id === '8660', s.stato, s.revoca_esplicita]), [[true, 'revocato', 'mit'], [false, 'revocato', 'mit']]);
  // Prima una e giorni dopo l'altra: la copia non aspetta altre 24 ore.
  const poi = await sito([C, C]);
  await giro(poi, 0.5, [C]);
  await giro(poi, 50, [R]);
  assert.deepEqual(stati(poi), ['revocato', 'revocato']);
  // Sparite e basta: 24 ore di prudenza per tutte e due, poi una deduzione.
  const sparite = await sito([C, C]);
  await giro(sparite, 0.5, [C]);
  await giro(sparite, 30, []);
  await giro(sparite, 53, []);
  assert.deepEqual(stati(sparite), ['confermato', 'confermato'], 'il giorno di attesa comincia quando sparisce l\'ultima');
  assert.deepEqual(anm(sparite).map((s) => s.assente_dal), Array(2).fill('2026-11-12T15:00:00.000Z'));
  const tornata = await sito([C, C]);
  await giro(tornata, 0.5, []);
  await giro(tornata, 1, [C]);
  assert.deepEqual(anm(tornata).map((s) => s.assente_dal), [undefined, undefined], 'l\'attesa finisce per tutte e due');
  await giro(sparite, 54.5, []);
  assert.deepEqual(anm(sparite).map((s) => [s.stato, s.revoca_esplicita]), [['revocato', undefined], ['revocato', undefined]]);
  // Ne torna una: è lo stesso ritorno per tutte e due, non una correzione per una sola.
  await giro(sparite, 80, [C]);
  assert.deepEqual(novita(sparite, '2026-11-14').slice(0, 2), ['2026-11-14 ripristinato', '2026-11-14 ripristinato']);
});

test('la copia tolta segue quella rimasta: orari, data, rinvio con un codice nuovo', async () => {
  const orari = await sito([C, C]);
  await giro(orari, 0.5, [C]);
  await giro(orari, 30, [riga({ modalita: '4 ORE: DALLE 17.00 ALLE 21.00' })]);
  assert.deepEqual(anm(orari).map((s) => [s.stato, s.orario.dalle]), [['confermato', '17:00'], ['confermato', '17:00']]);
  // Il Ministero corregge insieme l'orario e la data di ricezione: la copia resta una copia, anche nei giorni dopo.
  const corretta = riga({ modalita: '4 ORE: DALLE 18.00 ALLE 22.00', ricezione: '12/11/2026 08:00' });
  for (const ore of [31, 31.5, 57]) await giro(orari, ore, [corretta]);
  assert.deepEqual(anm(orari).map((s) => [s.stato, s.orario.dalle, s.ricezione]), Array(2).fill(['confermato', '18:00', '2026-11-12']));

  const data = await sito([C, C]);
  await giro(data, 0.5, [C]);
  await giro(data, 30, [riga(VENTIDUE)]);
  assert.deepEqual(anm(data).map((s) => [s.stato, s.inizio, s.inizio_precedente]), [['differito', '2027-01-22', '2027-01-15'], ['differito', '2027-01-22', '2027-01-15']]);

  // Spariscono tutte e due e arriva uno sciopero uguale, con un altro atto e un'altra data: rimandano lì tutte e due.
  const nuovo = await sito([C, C]);
  await giro(nuovo, 0.5, [riga({ ...VENTIDUE, proclamazione: '10/11/2026', ricezione: '10/11/2026 10:00' })]);
  const [prima, copia, arrivato] = anm(nuovo);
  assert.deepEqual([prima.stato, copia.stato, arrivato.stato], ['differito', 'differito', 'confermato']);
  assert.deepEqual([prima.differito_a, copia.differito_a], [arrivato.slug, arrivato.slug]);
  assert.equal(arrivato.differito_da, prima.slug);
});

test('righe uguali che il Ministero non ha più: alla Commissione si chiede una volta, e la risposta vale per tutte e due', async () => {
  const sola = await sito([C], [SUA]);
  await giro(sola, 0.5, []);
  const domande = commissione.riserva.richieste.length;
  assert.ok(domande > 0);

  const dir = await sito([C, C], [SUA]);
  await giro(dir, 0.5, []);
  assert.equal(commissione.riserva.richieste.length, domande, 'per due righe uguali le stesse domande che per una');
  await giro(dir, 30, []);
  assert.deepEqual(anm(dir).map((s) => [s.stato, s.cgsse?.nodo, s.cgsse?.solo]), [['confermato', '383001', true], ['confermato', '383001', true]], 'per lei è in programma: vale per tutte e due');
  assert.equal((await giro(dir, 30.5, [])).cambiato, false);
  // Lei cambia gli orari: li cambiano tutte e due.
  commissione.riserva.righe = [{ ...SUA, modalita: 'dalle ore 17.00 alle ore 21.00' }];
  await giro(dir, 30.75, []);
  assert.deepEqual(anm(dir).map((s) => s.cgsse.modalita), Array(2).fill('dalle ore 17.00 alle ore 21.00'));
  // Il Ministero ne rimette una: niente più «il Ministero non lo elenca».
  await giro(dir, 31, [C]);
  assert.deepEqual(anm(dir).map((s) => s.cgsse?.solo), [undefined, undefined]);
  // Lei lo revoca mentre il Ministero non lo ha.
  await giro(dir, 32, []);
  commissione.riserva.righe = [{ ...SUA, stato: 'revocato' }];
  await giro(dir, 33, []);
  assert.deepEqual(anm(dir).map((s) => [s.stato, s.revoca_esplicita, s.cgsse.solo]), [['revocato', true, undefined], ['revocato', true, undefined]]);
});

test('Commissione: il suo numero vale per tutte e due, e una copia non prende la riga di un altro sciopero', async () => {
  // Spariscono tutte e due mentre lei non risponde: basta che una abbia il suo numero, e nel dubbio restano.
  for (const quale of [0, 1]) {
    const dir = await sito([C, C], [SUA]);
    cambia(dir, [quale], (s) => { s.cgsse = { nodo: SUA.nodo, modalita: '' }; });
    commissione.riserva.guasta = true;
    for (const ore of [0.5, 26, 50]) await giro(dir, ore, []);
    assert.deepEqual(stati(dir), ['confermato', 'confermato']);
  }
  // Un secondo atto degli stessi sindacati sparisce insieme a una copia: la riga che lei ha per lui resta sua.
  const dir = await sito([C, C, riga(SECONDO_ATTO)], [SUA, { ...SUA, nodo: 383004, proclamazione: '2026-11-09' }]);
  await giro(dir, 0.5, [C]);
  await giro(dir, 30, [C]);
  assert.deepEqual(anm(dir).map((s) => [s.proclamazione, s.stato, s.cgsse?.nodo]), [['2026-11-05', 'confermato', undefined], ['2026-11-05', 'confermato', undefined], ['2026-11-09', 'confermato', '383004']]);
});

test('Ministero guasto: uno sciopero nuovo di altri sindacati, stessa azienda e stesso giorno, non sparisce dietro la copia', async () => {
  const usb = { ...SUA, nodo: 383005, sindacato: 'Usb Lavoro Privato', modalita: 'dalle ore 17.00 alle ore 21.00', proclamazione: '2026-11-10' };
  const altra = { ...SUA, nodo: 383002, da: '2026-11-13', a: '2026-11-13', azienda: 'ATVO', ambito: 'VENEZIA', sindacato: 'Sgb', proclamazione: '2026-10-08' };
  for (const numero of [false, true]) {
    const dir = await sito([C, C], [SUA]);
    if (numero) { await giro(dir, 0.5, []); await giro(dir, 1, []); }
    commissione.riserva.righe = [SUA, usb, altra];
    await giro(dir, 2, null);
    assert.deepEqual(anm(dir).map((s) => [s.id.replace(/^m.*/, 'copia'), s.stato]).sort(), [['c383005', 'confermato'], ['copia', 'confermato'], ['copia', 'confermato']]);
  }
  // Con un secondo atto degli stessi sindacati: ognuno ha la sua riga, e quella nuova resta nuova.
  const atti = await sito([C, C, riga(SECONDO_ATTO)], [SUA, { ...SUA, nodo: 383004, proclamazione: '2026-11-09' }, usb, altra]);
  await giro(atti, 0.5, null);
  assert.deepEqual(anm(atti).map((s) => (s.fonte === 'cgsse' ? s.id : s.proclamazione)).sort(), ['2026-11-05', '2026-11-05', '2026-11-09', 'c383005']);
  // Se però lei lo ha scritto due volte, gli stessi sindacati, la seconda riga è la copia: non diventa un terzo sciopero.
  const due = await sito([C, C], [SUA, { ...SUA, nodo: 383006 }, altra]);
  await giro(due, 0.5, null);
  assert.equal(anm(due).length, 2);
});

test('Ministero guasto: la revoca scritta dalla Commissione vale per tutte e due le copie, se per lei non ce n\'è un\'altra in programma', async () => {
  const altra = { ...SUA, nodo: 383002, da: '2026-11-13', a: '2026-11-13', azienda: 'ATVO', ambito: 'VENEZIA', sindacato: 'Sgb', proclamazione: '2026-10-08' };
  const una = await sito([C, C], [{ ...SUA, stato: 'revocato' }, altra]);
  await giro(una, 0.5, null);
  assert.deepEqual(anm(una).map((s) => [s.stato, s.revoca_esplicita]), [['revocato', true], ['revocato', true]]);

  const due = await sito([C, C], [{ ...SUA, stato: 'revocato' }, { ...SUA, nodo: 383003 }, altra]);
  await giro(due, 0.5, null);
  assert.deepEqual(stati(due), ['confermato', 'confermato']);
});

test('nel dubbio sono due scioperi: un altro atto o una nota diversa, e nessuno prende lo stato dell\'altro', async () => {
  // Lo stesso sindacato revoca il primo atto e ne lascia un secondo, uguale ma proclamato un altro giorno: lo dice il Ministero.
  const atti = await sito([C, riga(SECONDO_ATTO)]);
  await giro(atti, 0.5, [R, riga(SECONDO_ATTO)]);
  assert.deepEqual(anm(atti).map((s) => [s.proclamazione, s.stato]), [['2026-11-05', 'revocato'], ['2026-11-09', 'confermato']]);
  assert.equal((await giro(atti, 1, [riga(SECONDO_ATTO), R])).cambiato, false);
  // Uguali tranne la nota, o la rilevanza: ognuno tiene il suo codice e il suo stato, anche se le righe cambiano posto.
  for (const altro of [{ note: 'SOLO LINEA 1' }, { rilevanza: 'Territoriale' }]) {
    for (const quale of [0, 1]) {
      const dir = await sito([C, riga(altro)]);
      const righe = [{}, altro].map((x, i) => riga({ ...x, ...(i === quale ? { stato: REVOCATO } : {}) }));
      const attesi = anm(dir).map((s, i) => [s.id, s.note, s.rilevanza, i === quale ? 'revocato' : 'confermato']);
      for (const k of [0, 1, 2, 3]) {
        const r = await giro(dir, 0.5 * (k + 1), k === 2 ? righe : [...righe].reverse());
        assert.deepEqual(anm(dir).map((s) => [s.id, s.note, s.rilevanza, s.stato]), attesi);
        assert.equal(r.cambiato, k === 0, 'i dati cambiano una volta sola');
      }
    }
  }
});

test('chi decide fra due copie: quella in programma, poi quella che non si legge, quella revocata, la prima ancora in calendario', () => {
  const s = (id, x = {}) => ({ id, inizio: '2027-01-15', categoria: 'ANM', proclamazione: '2026-11-05', rimosso_il: null, ...x });
  const [a, b, c] = [s('1'), s('2'), s('3', { proclamazione: '2026-11-09' })], tutti = [a, b, c];
  const chi = (x, attivi = [], tenuti = [], revocati = []) => guidaDi(x, tutti, new Set(attivi), new Set(tenuti), new Set(revocati)).id;
  assert.deepEqual([chi(a, ['2']), chi(b, ['2']), chi(c, ['2'])], ['2', '2', '3']);
  assert.deepEqual([chi(a, ['2'], ['1']), chi(a, ['2'], [], ['1']), chi(a, [], ['2'], ['1'])], ['2', '2', '2']);
  assert.deepEqual([chi(a, [], [], ['2']), chi(b, [], [], ['2'])], ['2', '2']);
  assert.deepEqual([chi(a), chi(b)], ['1', '1']);
  a.rimosso_il = '2026-11-11T09:30:00.000Z';
  assert.deepEqual([chi(a), chi(b)], ['2', '2']);
  b.rimosso_il = a.rimosso_il;
  assert.deepEqual([chi(a), chi(b)], ['1', '1']);
  // Gli scioperi presi dalla Commissione hanno ognuno il suo numero: non sono mai copie.
  const sua = { ...b, id: 'c9', fonte: 'cgsse' };
  assert.equal(guidaDi(sua, [...tutti, sua], new Set(['2'])), sua);
});

/** Quello che faceva il programma di prima: una copia data per revocata solo perché la sua riga era sparita. */
function dataPerRevocata(s) {
  Object.assign(s, { stato: 'revocato', rimosso_il: '2026-11-11T09:30:00.000Z' });
  s.storia.push({ quando: '2026-11-11T09:30:00.000Z', tipo: 'revocato', testo: 'Non è più presente nel calendario ufficiale del Ministero.' });
}

test('una copia già data per revocata dal programma di prima torna in programma, e le novità la chiamano correzione', async () => {
  const dir = await sito([C, C]);
  cambia(dir, [1], dataPerRevocata);
  await giro(dir, 26, [C]);
  assert.deepEqual(stati(dir), ['confermato', 'confermato']);
  assert.match(anm(dir)[1].storia.at(-1).testo, /scritto due volte.*non è revocato/);
  assert.deepEqual(novita(dir, '2026-11-12'), ['2026-11-12 corretto']);
  // Se intanto è sparita anche l'altra riga, quella revocata non ricompare e l'altra ha il suo giorno di attesa.
  for (const [quale, attesi] of [[1, ['confermato', 'revocato']], [0, ['revocato', 'confermato']]]) {
    const sparita = await sito([C, C]);
    cambia(sparita, [quale], dataPerRevocata);
    await giro(sparita, 2, []);
    assert.deepEqual(stati(sparita), attesi);
  }
  // Tutte e due date per revocate, ma la Commissione lo ha in programma: tornano tutte e due, con il suo perché.
  const lei = await sito([C, C], [SUA]);
  cambia(lei, [0, 1], dataPerRevocata);
  await giro(lei, 26, []);
  assert.deepEqual(anm(lei).map((s) => [s.stato, s.cgsse.solo, s.storia.at(-1).testo]), Array(2).fill(['confermato', true, 'Per la Commissione di garanzia è ancora in programma: non è revocato.']));
  assert.equal((await giro(lei, 26.5, [])).cambiato, false);
  assert.deepEqual(novita(lei, '2026-11-12'), ['2026-11-12 corretto', '2026-11-12 corretto']);
});
