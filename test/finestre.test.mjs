// Orari mezzo per mezzo letti dal testo ufficiale (scripts/lib/finestre.mjs): solo quando il testo è chiaro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finestreSciopero, giornoDelMezzo } from '../scripts/lib/finestre.mjs';
import { fasceInBreve } from '../scripts/lib/fasce.mjs';
import { normalizza, analizzaCoinvolgimento } from '../scripts/lib/normalizza.mjs';
import { compatto } from '../scripts/lib/presenta.mjs';
import { neiGiorniDi } from '../src/js/filtri.mjs';
import { creaAssistente } from '../src/js/assistente.mjs';
import { evento } from '../scripts/lib/ics.mjs';
import { baseDiProva } from './aiuto.mjs';
import { rispostaDomani } from '../src/js/risposta.mjs';

/** Uno sciopero del modello interno a partire dai campi del Ministero. */
function sciopero({ inizio, fine = inizio, settore, modalita, categoria = 'PERSONALE', regione = 'Italia', provincia = 'Tutte', rilevanza = 'Nazionale' }) {
  return normalizza({ id: '1', inizio, fine, settore, rilevanza, regione, provincia, modalita, sindacati: 'PROVA', categoria, note: '', proclamazione: inizio, ricezione: inizio });
}

test('sciopero generale del 4 dicembre: orari diversi per treni, aerei, bus e navi', () => {
  const s = sciopero({ inizio: '2026-12-04', settore: 'Generale', categoria: 'SCIOPERO GENERALE CATEGORIE PUBBLICHE E PRIVATE',
    modalita: "INTERA GIORNATA - AEREO: DALLE 00.00 ALLE 23.59; FERROVIARIO DALLE 21.00 DEL 3/12 ALLE 21.00 DEL 4/12; AUTOSTRADE: DALLE 22.00 DEL 3/12 ALLE 22.00 DEL 4/12, TPL: MODALITA' TERRITORIALI; MARITTIMO (ADESIONE ORSA CON MODALITA' NON COMUNICATE)" });
  const f = finestreSciopero(s);
  assert.deepEqual(f.treni, { tipo: 'orario', dal: '2026-12-03T21:00', al: '2026-12-04T21:00' });
  assert.deepEqual(f.aerei, { tipo: 'orario', dal: '2026-12-04T00:00', al: '2026-12-05T00:00' });
  // «Intera giornata … TPL: modalità territoriali»: tutto il giorno, con le fasce decise da ogni azienda.
  assert.deepEqual(f['bus-metro'], { tipo: 'incerto', dal: '2026-12-04', al: '2026-12-04', motivo: 'territoriali', intera: true });
  assert.deepEqual(f.traghetti, { tipo: 'incerto', dal: '2026-12-04', al: '2026-12-04', motivo: 'non comunicate' });
  assert.equal(f.autostrade, undefined, 'solo i mezzi di chi viaggia');
});

test('più settori con giorni diversi scritti all\'inizio dei pezzi («1/2 … - 2/2 … - 3/2 …»)', () => {
  const s = sciopero({ inizio: '2027-02-01', settore: 'Plurisettoriale', categoria: 'PERSONALE AZIENDE ATTIVITA\' FERROVIARIE, TRASPORTO PUBBLICO LOCALE, MARITTIME E AEREE',
    modalita: "1/2 FERROVIARIO 8 ORE: DALLE 9.00 ALLE 17.00 - 2/2 TPL E MARITTIMO 4 ORE CON MODALITA' TERRITORIALI - 3/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00" });
  const f = finestreSciopero(s);
  assert.deepEqual(f.treni, { tipo: 'orario', dal: '2027-02-01T09:00', al: '2027-02-01T17:00' });
  assert.deepEqual(f['bus-metro'], { tipo: 'incerto', dal: '2027-02-02', al: '2027-02-02', motivo: 'territoriali' });
  assert.deepEqual(f.traghetti, f['bus-metro']);
  assert.deepEqual(f.aerei, { tipo: 'orario', dal: '2027-02-03T10:00', al: '2027-02-03T14:00' });
});

test('ferrovie e merci con lo stesso orario, poi il TPL per l\'intera giornata del giorno dopo', () => {
  const s = sciopero({ inizio: '2026-11-20', fine: '2026-11-21', settore: 'Plurisettoriale', categoria: 'PERSONALE SETTORE FERROVIARIO E TPL',
    modalita: 'SETTORE FERROVIARIO, TRASPORTO MERCI SU ROTAIA 23 ORE: DALLE 21.00 DEL 20/11 ALLE 20.00 DEL 21/11; *TPL: INTERA PRESTAZIONE DEL 21/11' });
  const f = finestreSciopero(s);
  assert.deepEqual(f.treni, { tipo: 'orario', dal: '2026-11-20T21:00', al: '2026-11-21T20:00' });
  assert.deepEqual(f['bus-metro'], { tipo: 'giornata', dal: '2026-11-21', al: '2026-11-21' });
});

test('testo non chiaro: lo sciopero c\'è, l\'orario no (mai orari inventati)', () => {
  const s = sciopero({ inizio: '2026-11-19', settore: 'Generale', categoria: 'SCIOPERO GENERALE',
    modalita: "INTERA GIORNATA DI LAVORO - FERROVIARIO: GRUPPO FSI DALLE 21.00 DEL 19/11 ALLE 20.59 DEL 20/11, ITALO-NTV 00.00-23.59; AEREO, TPL, TAXI, NCC, MARITTIMO, PORTI, CIRCOLAZIONE E SICUREZZA STRADALE, MERCI E LOGISTICA: VARIE MODALITA'" });
  const f = finestreSciopero(s);
  assert.equal(f.treni.tipo, 'incerto', 'due orari diversi per due aziende: incerto');
  for (const x of ['aerei', 'bus-metro', 'taxi', 'traghetti']) assert.deepEqual(f[x], { tipo: 'incerto', dal: '2026-11-19', al: '2026-11-19', motivo: 'varie' }, x);
});

test('un solo settore: orario del Ministero, giornata intera, durata con i minuti, varie modalità', () => {
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-12-16', settore: 'Trasporto pubblico locale', modalita: '4 ORE: DALLE 8.30 ALLE 12.29', regione: 'Puglia', provincia: 'Lecce', rilevanza: 'Locale' }))['bus-metro'],
    { tipo: 'orario', dal: '2026-12-16T08:30', al: '2026-12-16T12:29' });
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-12-15', settore: 'Trasporto pubblico locale', modalita: '2 ORE E 30 MIN.: DALLE 9.00 ALLE 11.30', regione: 'Piemonte', provincia: 'Alessandria', rilevanza: 'Locale' }))['bus-metro'],
    { tipo: 'orario', dal: '2026-12-15T09:00', al: '2026-12-15T11:30' });
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2027-01-10', settore: 'Ferroviario', modalita: '24 ORE' })).treni, { tipo: 'giornata', dal: '2027-01-10', al: '2027-01-10' });
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-12-14', settore: 'Aereo', modalita: '24 ORE: DALLE 00.00 ALLE 24.00' })).aerei, { tipo: 'giornata', dal: '2026-12-14', al: '2026-12-14' });
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-12-16', settore: 'Ferroviario', modalita: '23 ORE: DALLE 3.00 DEL 16/12 ALLE 2.00 DEL 17/12', fine: '2026-12-17' })).treni,
    { tipo: 'orario', dal: '2026-12-16T03:00', al: '2026-12-17T02:00' });
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-12-16', settore: 'Trasporto pubblico locale', modalita: "4 ORE VARIE MODALITA'", regione: 'Liguria', provincia: 'Genova', rilevanza: 'Locale' }))['bus-metro'],
    { tipo: 'incerto', dal: '2026-12-16', al: '2026-12-16', motivo: 'varie' });
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-12-16', settore: 'Trasporto pubblico locale', modalita: 'PERSONALE SOC. AMC DI CASALE MONFERRATO (AL)', regione: 'Piemonte', provincia: 'Alessandria', rilevanza: 'Locale' }))['bus-metro'].tipo, 'incerto');
});

test('scioperi che non fermano chi viaggia: nessuna finestra', () => {
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-12-18', settore: 'Trasporto merci', modalita: '24 ORE: DALLE 00.00 ALLE 24.00' })), {});
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-12-04', settore: 'Generale', modalita: 'INTERA GIORNATA', categoria: 'SCIOPERO GENERALE DI TUTTI I COMPARTI CON ESCLUSIONE DEL SETTORE TRASPORTI' })), {});
  assert.deepEqual(finestreSciopero(sciopero({ inizio: '2026-11-20', settore: 'Generale', modalita: 'INTERA GIORNATA - ESCLUSO SERVIZIO TRASPORTO PASSEGGERI', categoria: 'SCIOPERO GENERALE' })), {});
});

test('«escluso servizio trasporto passeggeri»: fuori tutti i mezzi di chi viaggia', () => {
  const c = analizzaCoinvolgimento('generale', 'SCIOPERO GENERALE', 'INTERA GIORNATA - ESCLUSO SERVIZIO TRASPORTO PASSEGGERI');
  assert.deepEqual(c.esclusi.sort(), ['aerei', 'bus-metro', 'ncc', 'taxi', 'traghetti', 'treni']);
  assert.equal(c.escludeTrasporti, false, 'le merci possono restare');
});

test('modalità territoriali: tutta la giornata solo con «24 ore» o con l\'intestazione «intera giornata»', () => {
  const tpl24 = sciopero({ inizio: '2027-03-06', settore: 'Trasporto pubblico locale', modalita: "24 ORE CON MODALITA' TERRITORIALI", categoria: 'PERSONALE AZIENDE TRASPORTO PUBBLICO LOCALE' });
  assert.deepEqual(finestreSciopero(tpl24)['bus-metro'], { tipo: 'incerto', dal: '2027-03-06', al: '2027-03-06', motivo: 'territoriali', intera: true });
  const tpl4 = sciopero({ inizio: '2027-03-06', settore: 'Trasporto pubblico locale', modalita: "4 ORE CON MODALITA' TERRITORIALI", categoria: 'PERSONALE AZIENDE TRASPORTO PUBBLICO LOCALE' });
  assert.deepEqual(finestreSciopero(tpl4)['bus-metro'], { tipo: 'incerto', dal: '2027-03-06', al: '2027-03-06', motivo: 'territoriali' }, 'quali 4 ore lo decide l\'azienda');
  const piu = sciopero({ inizio: '2027-02-01', settore: 'Plurisettoriale', categoria: 'PERSONALE AZIENDE ATTIVITA\' FERROVIARIE, TRASPORTO PUBBLICO LOCALE, MARITTIME E AEREE',
    modalita: "1/2 FERROVIARIO 8 ORE: DALLE 9.00 ALLE 17.00 - 2/2 TPL E MARITTIMO 4 ORE CON MODALITA' TERRITORIALI - 3/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00" });
  assert.equal(finestreSciopero(piu)['bus-metro'].intera, undefined);
});

test('mezzi con giorni diversi: chi guarda gli aerei vede il giorno degli aerei, non il primo dello sciopero', () => {
  const usb = normalizza({ id: '8653', inizio: '2027-02-01', fine: '2027-02-01', settore: 'Plurisettoriale', rilevanza: 'Nazionale', regione: 'Italia', provincia: 'Tutte',
    sindacati: 'USB', categoria: 'PERSONALE IMPRESE TRASPORTI', note: '', proclamazione: '2026-11-21', ricezione: '2026-11-22',
    modalita: "1/2 FERROVIARIO 8 ORE: DALLE 9.00 ALLE 17.00 - 2/2 TPL E MARITTIMO 4 ORE CON MODALITA' TERRITORIALI - 3/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00" });
  const s = compatto({ ...usb, slug: 'x', stato: 'confermato' }, new Map());
  assert.deepEqual([s.da, s.a], ['2027-02-01', '2027-02-03']);
  const giorni = (settori) => { const x = neiGiorniDi(s, settori); return [x.inizio, x.fine]; };
  assert.deepEqual(giorni(['aerei']), ['2027-02-03', '2027-02-03']);
  assert.deepEqual(giorni(['bus-metro']), ['2027-02-02', '2027-02-02']);
  assert.deepEqual(giorni(['treni']), ['2027-02-01', '2027-02-01']);
  assert.equal(neiGiorniDi(s, null), s, 'senza un settore scelto non cambia niente');
  assert.match(JSON.stringify(rispostaDomani([s], '2027-01-20', { settori: ['aerei'], dove: 'degli aerei' })), /3 feb/);
  // L'assistente risponde allo stesso modo: i treni il 3 non si fermano, gli aerei sì, e la riga porta il giorno degli aerei.
  const assistente = creaAssistente({ scioperi: [s], base: baseDiProva() });
  const chiedi = (domanda) => assistente.rispondi(domanda, { oggi: '2027-01-20' });
  assert.deepEqual(chiedi("c'è sciopero dei treni il 3 febbraio?").ids, []);
  assert.deepEqual(chiedi("c'è sciopero dei treni il 1 febbraio?").ids, ['8653']);
  const voli = chiedi("c'è sciopero degli aerei il 3 febbraio?");
  assert.deepEqual(voli.ids, ['8653']);
  assert.match(voli.elenco[0].dettaglio, /3 feb/);
  assert.doesNotMatch(voli.elenco[0].dettaglio, /1 feb/);
  // Uno sciopero generale con i treni dalla sera prima resta com'è: i suoi giorni si toccano con quello ufficiale.
  const generale = compatto({ ...normalizza({ ...usb, id: '1', settore: 'Generale', provincia: 'Tutte', modalita: 'FERROVIARIO: DALLE 21.00 DEL 31/1 ALLE 21.00 DEL 1/2; AEREO: DALLE 00.00 ALLE 23.59' }), slug: 'y', stato: 'confermato' }, new Map());
  assert.equal(neiGiorniDi(generale, ['treni']), generale);
  // Un mezzo nominato due volte: il giorno non è chiaro, quindi non se ne toglie nessuno.
  const doppio = compatto({ ...normalizza({ ...usb, provincia: 'Tutte', modalita: "1/2 FERROVIARIO 8 ORE: DALLE 9.00 ALLE 17.00 - 2/2 TPL 4 ORE CON MODALITA' TERRITORIALI - 3/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00 - 4/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00" }), slug: 'z', stato: 'confermato' }, new Map());
  assert.deepEqual([neiGiorniDi(doppio, ['aerei']).da, neiGiorniDi(doppio, ['aerei']).a], [doppio.da, doppio.a]);
});

test('calendario del telefono: la coda di un solo settore non allunga l\'evento per tutti, i giorni diversi sì', () => {
  const fine = (dati) => {
    const s = { ...normalizza({ id: '1', rilevanza: 'Nazionale', regione: 'Italia', provincia: 'Tutte', sindacati: 'USB', categoria: 'SCIOPERO GENERALE', note: '', proclamazione: '2026-11-01', ricezione: '2026-11-01', ...dati }),
      slug: 'x', stato: 'confermato', sequence: 0, visto_prima: '2026-11-01T08:00:00.000Z', modificato_il: '2026-11-01T08:00:00.000Z' };
    return evento(s, { titolo: 'prova', luogo: 'Italia', settore: 'Generale', url: 'https://example.it/', dominio: 'example.it' }).find((r) => r.startsWith('DTEND'));
  };
  assert.equal(fine({ inizio: '2026-11-20', fine: '2026-11-20', settore: 'Generale', modalita: 'INTERA GIORNATA; FERROVIARIO DALLE 21.00 DEL 20/11 ALLE 21.00 DEL 21/11' }), 'DTEND;VALUE=DATE:20261121');
  assert.equal(fine({ inizio: '2026-11-20', fine: '2026-11-20', settore: 'Ferroviario', modalita: '24 ORE: DALLE 21.00 DEL 20/11 ALLE 21.00 DEL 21/11' }), 'DTEND;VALUE=DATE:20261122', 'un settore solo: tutti e due i giorni');
  assert.equal(fine({ inizio: '2027-02-01', fine: '2027-02-01', settore: 'Plurisettoriale', modalita: "1/2 FERROVIARIO 8 ORE: DALLE 9.00 ALLE 17.00 - 2/2 TPL E MARITTIMO 4 ORE CON MODALITA' TERRITORIALI - 3/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00" }), 'DTEND;VALUE=DATE:20270204');
});

test('fasce garantite: vale il giorno in cui si ferma quel mezzo, non il primo dello sciopero', () => {
  const s = (dati) => normalizza({ id: '1', rilevanza: 'Nazionale', regione: 'Italia', provincia: 'Tutte', sindacati: 'USB', categoria: 'PERSONALE', note: '', proclamazione: '2026-11-01', ricezione: '2026-11-01', settore: 'Plurisettoriale', ...dati });
  const usb = s({ inizio: '2027-02-01', fine: '2027-02-01', modalita: "1/2 FERROVIARIO 8 ORE: DALLE 9.00 ALLE 17.00 - 2/2 TPL E MARITTIMO 4 ORE CON MODALITA' TERRITORIALI - 3/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00" });
  assert.deepEqual(['treni', 'bus-metro', 'aerei', 'taxi'].map((m) => giornoDelMezzo(usb, m)), ['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-01']);
  // Dalle 21 di sabato alle 21 di domenica: è uno sciopero della domenica, e la domenica le fasce dei regionali sono altre.
  const treni = (inizio, fine, modalita) => s({ settore: 'Ferroviario', inizio, fine, modalita });
  const domenica = treni('2024-05-04', '2024-05-05', '24 ORE: DALLE 21.00 DEL 4/5 ALLE 20.59 DEL 5/5');
  assert.equal(giornoDelMezzo(domenica, 'treni'), '2024-05-05');
  assert.equal(fasceInBreve(domenica), 'Garantiti: treni regionali 7-10 e 18-21');
  const lunedi = treni('2024-05-05', '2024-05-06', '24 ORE: DALLE 21.00 DEL 5/5 ALLE 20.59 DEL 6/5');
  assert.match(fasceInBreve(lunedi), /treni regionali 6-9 e 18-21/);
  assert.equal(giornoDelMezzo(treni('2026-12-16', '2026-12-17', '23 ORE: DALLE 3.00 DEL 16/12 ALLE 2.00 DEL 17/12'), 'treni'), '2026-12-16');
  // Il giorno con più ore: sei di sabato e due di domenica fanno uno sciopero del sabato.
  assert.equal(giornoDelMezzo(treni('2024-05-04', '2024-05-05', '8 ORE: DALLE 18.00 DEL 4/5 ALLE 2.00 DEL 5/5'), 'treni'), '2024-05-04');
  assert.equal(giornoDelMezzo(treni('2024-05-04', '2024-05-05', '24 ORE: DALLE 15.00 DEL 4/5 ALLE 15.00 DEL 5/5'), 'treni'), '2024-05-05');
  assert.equal(giornoDelMezzo(treni('2024-05-04', '2024-05-05', '12 ORE: DALLE 18.00 DEL 4/5 ALLE 6.00 DEL 5/5'), 'treni'), '2024-05-04', 'a pari ore il primo');
  assert.equal(giornoDelMezzo(treni('2024-05-03', '2024-05-05', '72 ORE: DALLE 00.01 DEL 3/5 ALLE 24.00 DEL 5/5'), 'treni'), '2024-05-03', 'un minuto in meno non conta');
  assert.equal(giornoDelMezzo(treni('2024-05-02', '2024-05-04', '48 ORE: DALLE 21.00 DEL 2/5 ALLE 21.00 DEL 4/5'), 'treni'), '2024-05-03');
});
