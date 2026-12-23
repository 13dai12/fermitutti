// Dal testo ufficiale ai dati del sito: orari, settori coinvolti ed esclusi, giorni toccati, zona, indirizzo della pagina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizza, analizzaOrario, analizzaCoinvolgimento, giorniToccati, zonaDi, slugify } from '../scripts/lib/normalizza.mjs';
import { validaElementi } from '../scripts/lib/valida.mjs';
import { elementiDi, PAGINA_MIT } from './aiuto.mjs';

test('orari riconosciuti solo quando sono certi', () => {
  assert.deepEqual(analizzaOrario('4 ORE: DALLE 09.59 ALLE 13.59', '2026-11-10', '2026-11-10'), { tipo: 'orario', dalle: '09:59', alle: '13:59', giornoFine: '2026-11-10' });
  assert.deepEqual(analizzaOrario('24 ORE', '2026-11-13', '2026-11-13'), { tipo: 'giornata', dalle: null, alle: null, giornoFine: '2026-11-13' });
  assert.deepEqual(analizzaOrario('24 ORE: DALLE 00.00 ALLE 24.00', '2026-11-14', '2026-11-14').tipo, 'giornata');
  assert.deepEqual(analizzaOrario('23 ORE: DALLE 21.00 DEL 20/11 ALLE 20.00 DEL 21/11', '2026-11-20', '2026-11-21'), { tipo: 'orario', dalle: '21:00', alle: '20:00', giornoFine: '2026-11-21' });
  assert.deepEqual(analizzaOrario('8 ORE: DALLE 16.00 ALLE 24.00', '2026-11-10', '2026-11-10'), { tipo: 'orario', dalle: '16:00', alle: '00:00', giornoFine: '2026-11-11' });
  assert.equal(analizzaOrario("24 ORE: VARIE MODALITA'", '2026-11-13', '2026-11-13'), null);
  assert.equal(analizzaOrario('DALLE 21.00 DEL 19/11 ALLE 21.00 DEL 20/11', '2026-11-20', '2026-11-21'), null, 'date nel testo diverse da quelle ufficiali');
  assert.equal(analizzaOrario('DALLE 25.00 ALLE 26.00', '2026-11-20', '2026-11-20'), null);
  assert.equal(analizzaOrario('', '2026-11-20', '2026-11-20'), null);
});

test('settori coinvolti ed esclusi letti dal testo ufficiale', () => {
  assert.deepEqual(analizzaCoinvolgimento('treni', 'X', 'Y'), { coinvolti: ['treni'], esclusi: [], escludeTrasporti: false });
  const esclusione = analizzaCoinvolgimento('generale', 'SCIOPERO GENERALE CATEGORIE PUBBLICHE E PRIVATE CON ESCLUSIONE SETTORE TRASPORTI', 'INTERA GIORNATA');
  assert.equal(esclusione.escludeTrasporti, true);
  const parziale = analizzaCoinvolgimento('generale', 'SCIOPERO GENERALE', 'INTERA GIORNATA - ESCLUSO TRASPORTO FERROVIARIO, MERCI SU ROTAIA E VARIE AZIENDE TPL');
  assert.deepEqual(parziale, { coinvolti: null, esclusi: ['treni'], escludeTrasporti: false }, 'le merci su rotaia non escludono le merci su strada');
  const cgil = analizzaCoinvolgimento('generale', 'SCIOPERO GENERALE', "INTERA GIORNATA DI LAVORO - FERROVIARIO: GRUPPO FSI DALLE 21.00 DEL 19/11 ALLE 20.59 DEL 20/11, ITALO-NTV 00.00-23.59; AEREO, TPL, TAXI, NCC, MARITTIMO, PORTI: VARIE MODALITA'");
  assert.deepEqual(cgil.coinvolti, ['treni', 'bus-metro', 'aerei', 'traghetti', 'taxi', 'ncc']);
  assert.equal(analizzaCoinvolgimento('piu-settori', 'PERSONALE', 'X').coinvolti, null);
});

test('esclusioni richiamate da un asterisco nelle note (caso reale dell\'11/11/2026)', () => {
  const cgil = analizzaCoinvolgimento('generale', 'SCIOPERO GENERALE SETTORI PUBBLICI E PRIVATI ANCHE IN APPALTO E STRUMENTALI',
    "INTERA GIORNATA DI LAVORO* - APPALTI FERROVIARI, TPL, TAXI, NCC, MARITTIMO, PORTI, CIRCOLAZIONE E SICUREZZA STRADALE, MERCI E LOGISTICA: VARIE MODALITA'",
    'ADESIONE OS CSS - *ESCLUSI SETTORI TRASPORTO AEREO, FERROVIARIO, TRASPORTO MERCI SU ROTAIA, E VARIE SOCC. TPL');
  assert.deepEqual(cgil.esclusi.sort(), ['aerei', 'treni']);
  assert.deepEqual(cgil.coinvolti, ['servizi-ferroviari', 'bus-metro', 'traghetti', 'taxi', 'ncc', 'autostrade', 'merci']);
  assert.equal(cgil.escludeTrasporti, false);
  // Senza asterisco nelle modalità la nota riguarda solo l'adesione di un altro sindacato e non si applica.
  const adesione = analizzaCoinvolgimento('generale', 'SCIOPERO GENERALE', 'INTERA GIORNATA', 'ADESIONE DELLE OO.SS CUB CON ESCLUSIONE INTERO COMPARTO TRASPORTI');
  assert.equal(adesione.escludeTrasporti, false);
  // Un asterisco che rimanda a una nota senza esclusioni non cambia nulla.
  const solotpl = analizzaCoinvolgimento('piu-settori', 'PERSONALE', 'SETTORE FERROVIARIO; *TPL: INTERA PRESTAZIONE', '*PER TPL SOCC. FER. SUD EST, GTT');
  assert.deepEqual(solotpl.esclusi, []);
  assert.deepEqual(solotpl.coinvolti, ['treni', 'bus-metro']);
});

test('giorni toccati: modalità che iniziano la sera prima', () => {
  assert.deepEqual(giorniToccati('2026-11-20', '2026-11-20', 'FERROVIARIO: DALLE 21.00 DEL 19/11 ALLE 20.59 DEL 20/11', null), { da: '2026-11-19', a: '2026-11-20' });
  assert.deepEqual(giorniToccati('2026-11-20', '2026-11-20', 'DALLE 21.00 DEL 01/10', null), { da: '2026-11-20', a: '2026-11-20' }, 'date lontane ignorate');
  assert.deepEqual(giorniToccati('2027-01-01', '2027-01-01', 'DALLE 21.00 DEL 31/12', null), { da: '2026-12-31', a: '2027-01-01' }, 'a cavallo dell\'anno');
  // Il Ministero scrive solo il primo giorno nelle date, ma il testo dice anche i seguenti (sciopero 8653).
  const usb = "1/2 FERROVIARIO 8 ORE: DALLE 9.00 ALLE 17.00 - 2/2 TPL E MARITTIMO 4 ORE CON MODALITA' TERRITORIALI - 3/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00";
  assert.deepEqual(giorniToccati('2027-02-01', '2027-02-01', usb, null), { da: '2027-02-01', a: '2027-02-03' });
  assert.deepEqual(giorniToccati('2026-12-31', '2026-12-31', '31/12 AEREO: 24 ORE; 1/1 TPL: 24 ORE', null), { da: '2026-12-31', a: '2027-01-01' });
  assert.deepEqual(giorniToccati('2027-02-01', '2027-02-01', '1/2 FERROVIARIO 8 ORE - 20/3 AEREO 4 ORE', null), { da: '2027-02-01', a: '2027-02-01' }, 'un giorno lontano non è dello stesso sciopero');
});

test('zona e indirizzo della pagina', () => {
  assert.deepEqual(zonaDi('Italia', 'Tutte'), { tipo: 'nazionale', nome: 'Italia', provincia: null, regione: null });
  assert.equal(zonaDi('Lombardia', 'Tutte').tipo, 'regione');
  assert.equal(zonaDi('Campania', 'Napoli').tipo, 'provincia');
  assert.equal(slugify("Valle d'Aosta <script>"), 'valle-d-aosta-script');
  const r = validaElementi(elementiDi(PAGINA_MIT), { oggi: '2026-11-11' }).record.map(normalizza);
  for (const s of r) assert.match(s.slug_base, /^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/);
  assert.equal(r.find((s) => s.id === '8605').slug_base, '2026-11-14-bus-metro-bari-amtab-bari');
});
