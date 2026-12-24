// «Posso partire?» e giornata ora per ora (src/js/viaggio.mjs): esiti con dati veri e inventati, solo fatti dai dati.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizza } from '../scripts/lib/normalizza.mjs';
import { compatto } from '../scripts/lib/presenta.mjs';
import { giornata, giornateBus, esitoViaggio, franchigiaDel, validaFranchigie, intervalliFasce, minuti, oraTesto, giornataTesto } from '../src/js/viaggio.mjs';

const FRANCHIGIE = JSON.parse(readFileSync(new URL('../data/franchigie.json', import.meta.url), 'utf8')).franchigie;

let progressivo = 100;
/** Oggetto compatto (come in /dati/scioperi.json) a partire dai campi del Ministero. */
function compattoDi({ inizio, fine = inizio, settore, modalita, categoria = 'PERSONALE', regione = 'Italia', provincia = 'Tutte', rilevanza = 'Nazionale', stato = 'confermato' }) {
  const s = normalizza({ id: String(progressivo++), inizio, fine, settore, rilevanza, regione, provincia, modalita, sindacati: 'PROVA', categoria, note: '', proclamazione: inizio, ricezione: inizio });
  s.slug = `${s.slug_base}-${s.id}`;
  s.stato = stato;
  return compatto(s, new Map());
}

const GENERALE = compattoDi({ inizio: '2026-12-04', settore: 'Generale', categoria: 'SCIOPERO GENERALE CATEGORIE PUBBLICHE E PRIVATE',
  modalita: "INTERA GIORNATA - AEREO: DALLE 00.00 ALLE 23.59; FERROVIARIO DALLE 21.00 DEL 3/12 ALLE 21.00 DEL 4/12; AUTOSTRADE: DALLE 22.00 DEL 3/12 ALLE 22.00 DEL 4/12, TPL: MODALITA' TERRITORIALI; MARITTIMO (ADESIONE ORSA CON MODALITA' NON COMUNICATE)" });

const TRENI = [
  { id: 'trenitalia', tipo: 'ferroviario', regione: null, azienda: 'Trenitalia (treni regionali)', fasce: [{ giorni: 'feriali', dalle: '06:00', alle: '09:00' }, { giorni: 'feriali', dalle: '18:00', alle: '21:00' }, { giorni: 'festivi', dalle: '07:00', alle: '10:00' }, { giorni: 'festivi', dalle: '18:00', alle: '21:00' }], fonte: 'https://www.trenitalia.com/', origine: 'regola' },
  { id: 'trenord', tipo: 'ferroviario', regione: 'Lombardia', azienda: 'Trenord', fasce: [{ giorni: 'feriali', dalle: '06:00', alle: '09:00' }, { giorni: 'feriali', dalle: '18:00', alle: '21:00' }], fonte: 'https://www.trenord.it/', origine: 'regola' },
  { id: 'ferroviario-cgsse', tipo: 'ferroviario', regione: null, azienda: 'Gruppo Ferrovie dello Stato', fasce: [{ giorni: 'feriali', dalle: '06:00', alle: '09:00' }], fonte: 'https://cgsse.it/', origine: 'regola' },
];
const AEREI = [{ id: 'aereo-enac', tipo: 'aereo', regione: null, azienda: 'Trasporto aereo', fasce: [{ giorni: 'tutti', dalle: '07:00', alle: '10:00' }, { giorni: 'tutti', dalle: '18:00', alle: '21:00' }], fonte: 'https://www.enac.gov.it/', origine: 'regola' }];
const ATAC = { id: 'roma-atac', tipo: 'tpl', citta: 'Roma', regione: 'Lazio', azienda: 'ATAC', fasce: [{ giorni: 'tutti', dalle: 'inizio servizio', alle: '08:30' }, { giorni: 'tutti', dalle: '17:00', alle: '20:00' }], fonte: 'https://www.atac.roma.it/', avvisi: 'https://www.atac.roma.it/avvisi', origine: 'regola' };
const EAV = { id: 'napoli-eav', tipo: 'tpl', citta: 'Napoli', regione: 'Campania', azienda: 'EAV (Circumvesuviana e bus regionali)', fasce: [{ giorni: 'tutti', dalle: '05:30', alle: '08:30' }], fonte: 'https://www.eavsrl.it/avviso', avvisi: 'https://www.eavsrl.it/avvisi', origine: 'avviso', avviso_del: '2026-12-04' };
const FASCE = [...TRENI, ...AEREI, ATAC, EAV];

const LOMBARDIA = { tipo: 'regione', regione: 'Lombardia', nome: 'Lombardia' };
const ROMA = { tipo: 'citta', provincia: 'Roma', regione: 'Lazio', nome: 'Roma' };
const NAPOLI = { tipo: 'citta', provincia: 'Napoli', regione: 'Campania', nome: 'Napoli' };
const esito = (p) => esitoViaggio({ scioperi: [GENERALE], fasce: FASCE, franchigie: FRANCHIGIE, oggi: '2026-12-02', ...p });

test('treni regionali venerdì 4 dicembre: la giornata ora per ora', () => {
  const g = giornata({ scioperi: [GENERALE], fasce: FASCE, giorno: '2026-12-04', mezzo: 'treno', luogo: LOMBARDIA });
  assert.deepEqual(g.segmenti, [
    { da: 0, a: 360, stato: 'sciopero' }, { da: 360, a: 540, stato: 'garantito' }, { da: 540, a: 1080, stato: 'sciopero' },
    { da: 1080, a: 1260, stato: 'garantito' }, { da: 1260, a: 1440, stato: 'normale' },
  ]);
  assert.equal(giornataTesto(g), '0:00-6:00 sciopero; 6:00-9:00 fascia garantita; 9:00-18:00 sciopero; 18:00-21:00 fascia garantita; 21:00-24:00 servizio normale');
  assert.ok(!g.usate.some((v) => v.id === 'ferroviario-cgsse'), 'la regola generale non si ripete come azienda');
  // Giovedì: lo sciopero dei treni comincia alle 21.
  const gio = giornata({ scioperi: [GENERALE], fasce: FASCE, giorno: '2026-12-03', mezzo: 'treno', luogo: LOMBARDIA });
  assert.deepEqual(gio.segmenti, [{ da: 0, a: 1260, stato: 'normale' }, { da: 1260, a: 1440, stato: 'sciopero' }]);
});

test('posso partire? treno regionale: fascia garantita, a rischio, dopo la fine, poco prima dell\'inizio', () => {
  const alle740 = esito({ giorno: '2026-12-04', ora: '07:40', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardia' });
  assert.equal(alle740.stato, 'garantito');
  assert.match(alle740.frasi[0], /dalle 6:00 alle 9:00 Trenitalia \(treni regionali\) e Trenord devono garantire/);
  const mezzogiorno = esito({ giorno: '2026-12-04', ora: '12:00', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardia' });
  assert.equal(mezzogiorno.stato, 'rischio');
  assert.ok(mezzogiorno.frasi.some((f) => f === 'La prossima fascia garantita è dalle 18:00 alle 21:00.'));
  assert.ok(mezzogiorno.frasi.some((f) => f === 'Lo sciopero: dalle 21:00 di giovedì alle 21:00 di venerdì.'));
  assert.equal(mezzogiorno.scioperi.length, 1);
  assert.equal(mezzogiorno.scioperi[0].url, `/sciopero/${GENERALE.slug}/`);
  const sera = esito({ giorno: '2026-12-04', ora: '22:15', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardia' });
  assert.equal(sera.stato, 'regolare');
  const giovedi = esito({ giorno: '2026-12-03', ora: '20:30', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardia' });
  assert.equal(giovedi.stato, 'regolare');
  assert.ok(giovedi.frasi.some((f) => f.includes('sono garantiti se arrivano entro le 22:00')), 'treni partiti prima dell\'inizio (punto 4.2.2.a)');
  assert.ok(giovedi.fonti.some((f) => f.url.includes('cgsse.it')));
});

test('posso partire? bus a Roma con le fasce ATAC, aerei con le fasce ENAC, navi senza orari', () => {
  const g = giornata({ scioperi: [GENERALE], fasce: FASCE, giorno: '2026-12-04', mezzo: 'bus-metro', luogo: ROMA });
  // Intera giornata con modalità territoriali e fasce di ATAC note: sciopero fuori dalle fasce, garantito dentro.
  assert.deepEqual(g.segmenti, [{ da: 0, a: 510, stato: 'garantito' }, { da: 510, a: 1020, stato: 'sciopero' }, { da: 1020, a: 1200, stato: 'garantito' }, { da: 1200, a: 1440, stato: 'sciopero' }]);
  assert.equal(giornataTesto(g), 'inizio servizio-8:30 fascia garantita; 8:30-17:00 sciopero; 17:00-20:00 fascia garantita; 20:00-24:00 sciopero');
  assert.equal(esito({ giorno: '2026-12-04', ora: '18:30', mezzo: 'bus-metro', luogo: ROMA, dove: 'a Roma' }).stato, 'garantito');
  const bus = esito({ giorno: '2026-12-04', ora: '12:00', mezzo: 'bus-metro', luogo: ROMA, dove: 'a Roma' });
  assert.equal(bus.stato, 'rischio');
  assert.ok(bus.frasi.some((f) => f.startsWith('Alle 12:00 c\'è sciopero per ATAC e non è una fascia garantita')));
  assert.ok(bus.frasi.some((f) => f.startsWith('Bus e metro: il calendario ufficiale dice «modalità territoriali»')));
  assert.equal(bus.azienda, 'ATAC');
  assert.ok(bus.frasi.some((f) => f === 'La prossima fascia garantita è dalle 17:00 alle 20:00.'));
  assert.equal(esito({ giorno: '2026-12-04', ora: '08:00', mezzo: 'aereo', luogo: ROMA, dove: 'a Roma' }).stato, 'garantito');
  assert.equal(esito({ giorno: '2026-12-04', ora: '13:00', mezzo: 'aereo', luogo: ROMA, dove: 'a Roma' }).stato, 'rischio');
  const nave = esito({ giorno: '2026-12-04', ora: '13:00', mezzo: 'nave', luogo: NAPOLI, dove: 'a Napoli' });
  assert.equal(nave.stato, 'rischio');
  assert.ok(nave.frasi.some((f) => f.includes('modalità non comunicate')));
  assert.equal(esito({ giorno: '2026-12-04', ora: '13:00', mezzo: 'taxi', luogo: ROMA, dove: 'a Roma' }).stato, 'nessuno', 'i taxi non sono nel testo ufficiale');
});

test('le fasce di un avviso valgono solo per lo sciopero di quell\'avviso', () => {
  assert.equal(esito({ giorno: '2026-12-04', ora: '07:00', mezzo: 'bus-metro', luogo: NAPOLI, dove: 'a Napoli' }).stato, 'garantito');
  const locale = compattoDi({ inizio: '2026-12-16', settore: 'Trasporto pubblico locale', modalita: '24 ORE', categoria: 'PERSONALE SOC. EAV', regione: 'Campania', provincia: 'Napoli', rilevanza: 'Locale' });
  const e = esitoViaggio({ scioperi: [locale], fasce: FASCE, franchigie: FRANCHIGIE, oggi: '2026-12-02', giorno: '2026-12-16', ora: '07:00', mezzo: 'bus-metro', luogo: NAPOLI, dove: 'a Napoli' });
  assert.equal(e.stato, 'rischio', 'avviso del 4 dicembre: non vale il 16');
  assert.ok(e.frasi.some((f) => f.startsWith('Non abbiamo fasce garantite ufficiali')));
});

test('uno sciopero locale di un\'altra azienda non usa le fasce di ATAC', () => {
  const altra = compattoDi({ inizio: '2026-12-15', settore: 'Trasporto pubblico locale', modalita: '24 ORE', categoria: 'PERSONALE SOC. ROMA TPL', regione: 'Lazio', provincia: 'Roma', rilevanza: 'Locale' });
  const g = giornata({ scioperi: [altra], fasce: FASCE, giorno: '2026-12-15', mezzo: 'bus-metro', luogo: ROMA });
  assert.deepEqual(g.segmenti, [{ da: 0, a: 1440, stato: 'sciopero' }]);
  const atac = compattoDi({ inizio: '2026-12-15', settore: 'Trasporto pubblico locale', modalita: '24 ORE', categoria: 'PERSONALE SOC. ATAC DI ROMA', regione: 'Lazio', provincia: 'Roma', rilevanza: 'Locale' });
  assert.equal(giornata({ scioperi: [atac], fasce: FASCE, giorno: '2026-12-15', mezzo: 'bus-metro', luogo: ROMA }).segmenti[0].stato, 'garantito');
});

test('Italo non ferma i regionali, Trenord non ferma le Frecce', () => {
  const italo = compattoDi({ inizio: '2026-12-16', settore: 'Ferroviario', modalita: '8 ORE: DALLE 9.01 ALLE 16.59', categoria: 'PERSONALE SOC. ITALO NTV' });
  const trenord = compattoDi({ inizio: '2026-12-16', settore: 'Ferroviario', modalita: '8 ORE: DALLE 9.00 ALLE 17.00', categoria: 'PERSONALE SOC. TRENORD', regione: 'Lombardia', rilevanza: 'Regionale' });
  const p = { scioperi: [italo, trenord], fasce: FASCE, franchigie: FRANCHIGIE, oggi: '2026-12-02', giorno: '2026-12-16', ora: '12:00', luogo: LOMBARDIA, dove: 'in Lombardia' };
  const regionale = esitoViaggio({ ...p, mezzo: 'treno' });
  assert.deepEqual(regionale.scioperi.map((x) => x.titolo), [trenord.titolo]);
  const lunga = esitoViaggio({ ...p, mezzo: 'treno-lunga' });
  assert.deepEqual(lunga.scioperi.map((x) => x.titolo), [italo.titolo]);
  assert.equal(lunga.stato, 'rischio');
  assert.ok(lunga.fonti.some((f) => f.url.includes('treni-garantiti')));
});

test('nessuno sciopero: preavviso di 10 giorni, franchigie ufficiali, giorni ancora aperti, revoche', () => {
  const vicino = esito({ giorno: '2026-12-09', ora: '08:00', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardia' });
  assert.equal(vicino.stato, 'nessuno');
  assert.match(vicino.frasi[1], /almeno 10 giorni prima/);
  const natale = esito({ giorno: '2026-12-23', ora: '08:00', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardia' });
  assert.match(natale.frasi[1], /^E non dovrebbero essercene: dal 18 dicembre al 7 gennaio/);
  assert.ok(natale.fonti.some((f) => f.url.includes('cgsse.it')));
  const voloNatale = esito({ giorno: '2027-01-02', ora: '08:00', mezzo: 'aereo', luogo: ROMA, dove: 'a Roma' });
  assert.match(voloNatale.frasi[1], /dal 18 dicembre al 7 gennaio/);
  const bus = esito({ giorno: '2026-12-28', ora: '08:00', mezzo: 'bus-metro', luogo: ROMA, dove: 'a Roma' });
  assert.match(bus.frasi[1], /^Per ora\. Uno sciopero per quel giorno può ancora essere annunciato fino al 18 dicembre/, 'per bus e metro nessuna franchigia ufficiale trovata');
  const revocato = compattoDi({ inizio: '2026-12-10', settore: 'Ferroviario', modalita: '24 ORE', stato: 'revocato' });
  const e = esitoViaggio({ scioperi: [revocato], fasce: FASCE, franchigie: FRANCHIGIE, oggi: '2026-12-02', giorno: '2026-12-10', ora: '08:00', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardia' });
  assert.equal(e.stato, 'nessuno');
  assert.ok(e.frasi.some((f) => f.startsWith('Uno sciopero previsto per quel giorno risulta revocato')));
});

test('in franchigia uno sciopero c\'è stato lo stesso: la risposta non si contraddice', () => {
  // Treni in Emilia-Romagna il 7 gennaio 2026 e aeroporti di Pisa e Firenze il 30 ottobre 2026: fatti tutti e due.
  const treni = compattoDi({ inizio: '2026-01-07', settore: 'Ferroviario', rilevanza: 'Regionale', regione: 'Emilia-Romagna', categoria: 'PERSONALE SOCC. TRENITALIA TPER, TRENITALIA, RFI, FER E FS SECURITY REGIONE EMILIA ROMAGNA', modalita: '8 ORE: DALLE 09.01 ALLE 17.00' });
  const toscana = compattoDi({ inizio: '2026-10-30', settore: 'Aereo', rilevanza: 'Regionale', regione: 'Toscana', categoria: 'PERSONALE SOCC. TOSCANA AEROPORTI, GH TOSCANA E CONSULTA OPERANTI PRESSO GLI AEROPORTI DI PISA E FIRENZE', modalita: '24 ORE: DALLE 00.00 ALLE 23.59' });
  const REGOLE = /regole ufficiali|official rules/;
  for (const [s, mezzo, luogo, dove] of [[treni, 'treno', null, 'in Italia'], [toscana, 'aereo', null, 'in Italia'], [toscana, 'aereo', ROMA, 'a Roma']]) {
    const p = { scioperi: [s], giorno: s.inizio, ora: '12:00', mezzo, luogo, dove };
    for (const lingua of ['it', 'en']) assert.doesNotMatch(esito({ ...p, oggi: s.inizio, lingua }).frasi.join(' '), REGOLE, `${mezzo} ${dove} ${lingua}`);
    assert.match(esito({ ...p, oggi: s.inizio }).frasi.join(' '), /^C'è sciopero .* Ed è molto improbabile che se ne aggiungano: per legge/);
  }
  // Dove non ce n'è nessuno la regola si cita, ma senza promettere.
  const lombardia = esito({ scioperi: [treni], giorno: '2026-01-07', ora: '12:00', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardia', oggi: '2026-01-05' });
  assert.match(lombardia.frasi.join(' '), /^Nessuno sciopero .* E non dovrebbero essercene: dal 18 dicembre al 7 gennaio le regole ufficiali del settore non permettono scioperi dei treni regionali\.$/);
});

test('uno sciopero generale di una zona si chiama con il suo nome; per aerei e navi conta solo se li nomina', () => {
  const locale = (settore, categoria, modalita, regione, provincia = 'Tutte') => compattoDi({ inizio: '2027-01-20', settore, categoria, modalita, regione, provincia, rilevanza: provincia === 'Tutte' ? 'Regionale' : 'Provinciale' });
  // Testi veri: Trento 30/5/2025, Taranto, Emilia-Romagna 11/4/2024, Bolzano. A Trento non c'è un aeroporto.
  const trento = locale('Generale', 'SCIOPERO GENERALE CATEGORIE PUBBLICHE E PRIVATE PROVINCIA DI TRENTO', 'INTERA GIORNATA - ESCLUSI SETTORE FERROVIARIO E TPL', 'Trentino-Alto Adige', 'Trento');
  const taranto = locale('Generale', 'SCIOPERO GENERALE SETTORI PUBBLICI E PRIVATI PROVINCIA DI TARANTO', 'INTERA GIORNATA: DALLE 00.01 ALLE 23.59', 'Puglia', 'Taranto');
  const emilia = locale('Generale', 'SCIOPERO GENERALE SETTORI PUBBLICI E PRIVATI REGIONE EMILIA ROMAGNA', '8 ORE - AEREO: DALLE 10.01 ALLE 18.00; FERROVIARIO: DALLE 9.01 ALLE 17.00', 'Emilia-Romagna');
  const bolzano = locale('Plurisettoriale', 'PERSONALE SOCC. TRASPORTO PUBBLICO PROVINCIA DI BOLZANO', '4 ORE: DALLE 15.00 ALLE 19.00', 'Trentino-Alto Adige', 'Bolzano');
  const liguria = locale('Ferroviario', 'PERSONALE GRUPPO FS', '8 ORE: DALLE 9.00 ALLE 17.00', 'Liguria');
  const chiedi = (scioperi, mezzo, luogo = null, altro = {}) => esito({ scioperi, giorno: '2027-01-20', ora: '12:00', mezzo, luogo, dove: luogo ? 'a Roma' : 'in Italia', oggi: '2027-01-12', ...altro });
  for (const luogo of [null, ROMA]) for (const mezzo of ['aereo', 'nave']) assert.deepEqual([chiedi([trento, taranto, bolzano], mezzo, luogo).stato, chiedi([trento, taranto, bolzano], mezzo, luogo).giornata.altrove], ['nessuno', []], mezzo);
  assert.match(chiedi([trento, emilia], 'aereo', ROMA).frasi[0], /^C'è sciopero degli aerei in Emilia-Romagna, dalle 10:01 alle 18:00: se parti da lì o ci arrivi, controlla il tuo volo\.$/);
  assert.match(chiedi([taranto], 'treno').frasi[0], /^C'è uno sciopero generale a Taranto, .*: se parti da lì o ci arrivi, scegli quella zona in «Dove»\.$/);
  assert.match(chiedi([bolzano], 'treno').frasi[0], /^C'è uno sciopero di più settori dei trasporti a Bolzano, dalle 15:00 alle 19:00: /);
  // Insieme a uno dei treni: prima quello che nomina il mezzo, poi l'altro, ognuno con le sue ore e il suo link.
  const insieme = chiedi([taranto, liguria], 'treno');
  assert.match(insieme.frasi[0], /^C'è sciopero dei treni regionali in Liguria, dalle 9:00 alle 17:00: /);
  assert.match(insieme.frasi[1], /^C'è anche uno sciopero generale a Taranto, /);
  assert.match(insieme.frasi[2], /^Nel resto d'Italia nessuno sciopero dei treni regionali /);
  assert.equal(insieme.scioperi.length, 2);
  const nazionale = compattoDi({ inizio: '2027-01-20', settore: 'Ferroviario', categoria: 'PERSONALE GRUPPO FS', modalita: '8 ORE: DALLE 9.00 ALLE 17.00' });
  assert.ok(chiedi([nazionale, taranto], 'treno').frasi.some((f) => f.startsWith("C'è anche uno sciopero generale a Taranto, ")));
  assert.match(chiedi([taranto], 'treno', null, { lingua: 'en' }).frasi[0], /^There is a general strike in Puglia, .*: if you travel from or to there, choose that area in the form\.$/);
});

test('franchigie: periodi a cavallo dell\'anno e intorno alla Pasqua, dati controllati', () => {
  assert.equal(validaFranchigie({ franchigie: FRANCHIGIE }), true);
  assert.equal(franchigiaDel(FRANCHIGIE, 'treni', '2027-01-07').al, '2027-01-07');
  assert.equal(franchigiaDel(FRANCHIGIE, 'treni', '2027-01-08'), null);
  assert.equal(franchigiaDel(FRANCHIGIE, 'aerei', '2027-09-05').dal, '2027-07-27');
  assert.equal(franchigiaDel(FRANCHIGIE, 'treni', '2027-09-05'), null, 'per i treni l\'estate finisce il 3 settembre');
  // Pasqua 2027: 28 marzo. Dal giovedì prima (25) al giovedì dopo (1 aprile).
  assert.deepEqual([franchigiaDel(FRANCHIGIE, 'treni', '2027-03-25')?.dal, franchigiaDel(FRANCHIGIE, 'treni', '2027-04-01')?.al], ['2027-03-25', '2027-04-01']);
  assert.equal(franchigiaDel(FRANCHIGIE, 'treni', '2027-03-24'), null);
  assert.equal(franchigiaDel(FRANCHIGIE, 'bus-metro', '2026-12-25'), null);
  assert.throws(() => validaFranchigie({ franchigie: [{ ...FRANCHIGIE[0], fonte_url: 'http://esempio.it' }] }), /https/);
  assert.throws(() => validaFranchigie({ franchigie: [{ ...FRANCHIGIE[0], periodi: [{ dal: '13-01', al: '12-31' }] }] }), /periodo non valido/);
});

test('fasce del giorno: festivi, sabato, inizio e fine servizio', () => {
  const v = { fasce: [{ giorni: 'feriali', dalle: '06:00', alle: '09:00' }, { giorni: 'festivi', dalle: '07:00', alle: '10:00' }, { giorni: 'tutti', dalle: '18:00', alle: 'fine servizio' }] };
  assert.deepEqual(intervalliFasce(v, '2026-12-04'), [[360, 540], [1080, 1440]], 'venerdì');
  assert.deepEqual(intervalliFasce(v, '2026-12-05'), [[360, 540], [1080, 1440]], 'sabato: feriale se la voce non lo distingue');
  assert.deepEqual(intervalliFasce(v, '2026-12-08'), [[420, 600], [1080, 1440]], '8 dicembre: festa');
  assert.deepEqual(intervalliFasce({ fasce: [{ giorni: 'sabato', dalle: '08:00', alle: '10:00' }, { giorni: 'feriali', dalle: '06:00', alle: '09:00' }] }, '2026-12-05'), [[480, 600]]);
  assert.equal(minuti('inizio servizio'), 0);
  assert.equal(oraTesto(1440), '24:00');
});

test('esito in inglese', () => {
  const e = esito({ giorno: '2026-12-04', ora: '12:00', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardy', lingua: 'en' });
  assert.equal(e.etichetta, 'At risk');
  assert.equal(e.frasi[1], 'The strike: from 21:00 on Thursday to 21:00 on Friday.');
  const n = esito({ giorno: '2026-12-23', ora: '12:00', mezzo: 'treno', luogo: LOMBARDIA, dove: 'in Lombardy', lingua: 'en' });
  assert.equal(n.frasi[0], 'No regional train strike in Lombardy on Wednesday 23 December in the official calendar.');
  assert.match(n.frasi[1], /from 18 December to 7 January/);
});

test('due aziende con fasce diverse: è garantito solo l\'orario garantito da tutte e due', () => {
  const altra = { id: 'roma-altra', tipo: 'tpl', citta: 'Roma', regione: 'Lazio', azienda: 'Altra', fasce: [{ giorni: 'tutti', dalle: '06:00', alle: '08:00' }], fonte: 'https://esempio.it/', origine: 'regola' };
  const g = giornata({ scioperi: [GENERALE], fasce: [ATAC, altra], giorno: '2026-12-04', mezzo: 'bus-metro', luogo: ROMA });
  assert.deepEqual(g.segmenti.filter((x) => x.stato === 'garantito').map((x) => [x.da, x.a]), [[360, 480]], 'ATAC fino alle 8:30, l\'altra dalle 6 alle 8: insieme dalle 6 alle 8');
  // «Posso partire?» invece guarda un'azienda alla volta: la principale dà l'esito, le altre hanno una frase e la loro barra.
  const p = { scioperi: [GENERALE], fasce: [{ ...ATAC, principale: true }, altra], franchigie: FRANCHIGIE, oggi: '2026-12-02', giorno: '2026-12-04', mezzo: 'bus-metro', luogo: ROMA, dove: 'a Roma' };
  const e = esitoViaggio({ ...p, ora: '07:00' });
  assert.equal(e.stato, 'garantito');
  assert.match(e.frasi[0], /dalle 0:00 alle 8:30 ATAC deve garantire/);
  assert.ok(e.frasi.includes('Altra: garantito fino alle 8:00.'));
  assert.deepEqual(e.aziende.map((a) => [a.nome, a.stato]), [['ATAC', 'garantito'], ['Altra', 'garantito']]);
  const dopo = esitoViaggio({ ...p, ora: '08:15' });
  assert.equal(dopo.stato, 'garantito', 'per ATAC alle 8:15 è ancora fascia garantita');
  assert.ok(dopo.frasi.some((f) => f.startsWith('Altra: sciopero')));
  assert.match(dopo.breve, /altre aziende diverse/);
});

const ANM = { id: 'napoli-anm', tipo: 'tpl', citta: 'Napoli', regione: 'Campania', azienda: 'ANM', fasce: [], avvisi: 'https://www.anm.it/', origine: null, principale: true };

test('Napoli: ANM senza fasce e EAV con l\'avviso del 4 dicembre hanno due barre diverse, mai le fasce di EAV per ANM', () => {
  const fasce = [...TRENI, ...AEREI, ANM, EAV];
  const gruppi = giornateBus({ scioperi: [GENERALE], fasce, giorno: '2026-12-04', luogo: NAPOLI });
  assert.deepEqual(gruppi.map((x) => x.aziende), [['ANM'], ['EAV (Circumvesuviana e bus regionali)']]);
  assert.deepEqual(gruppi[0].giornata.segmenti, [{ da: 0, a: 1440, stato: 'incerto' }], 'ANM: fasce non note');
  assert.deepEqual(gruppi[1].giornata.segmenti, [{ da: 0, a: 330, stato: 'sciopero' }, { da: 330, a: 510, stato: 'garantito' }, { da: 510, a: 1440, stato: 'sciopero' }]);
  const e = esitoViaggio({ scioperi: [GENERALE], fasce, franchigie: FRANCHIGIE, oggi: '2026-12-02', giorno: '2026-12-04', ora: '07:00', mezzo: 'bus-metro', luogo: NAPOLI, dove: 'a Napoli' });
  assert.equal(e.stato, 'rischio', 'ANM è l\'azienda dei bus di Napoli e non ha fasce note');
  assert.equal(e.azienda, 'ANM');
  assert.ok(e.frasi.includes('EAV: garantito fino alle 8:30.'));
  // Uno sciopero della sola ANM non tocca EAV.
  const soloAnm = compattoDi({ inizio: '2027-01-15', settore: 'Trasporto pubblico locale', modalita: '4 ORE: DALLE 8.30 ALLE 12.30', categoria: 'PERSONALE SOC. ANM DI NAPOLI', regione: 'Campania', provincia: 'Napoli', rilevanza: 'Locale' });
  const g2 = giornateBus({ scioperi: [soloAnm], fasce, giorno: '2027-01-15', luogo: NAPOLI });
  assert.equal(g2[1].giornata.scioperi.length, 0, 'EAV: nessuno sciopero');
  const e2 = esitoViaggio({ scioperi: [soloAnm], fasce, franchigie: FRANCHIGIE, oggi: '2027-01-10', giorno: '2027-01-15', ora: '09:00', mezzo: 'bus-metro', luogo: NAPOLI, dove: 'a Napoli' });
  assert.equal(e2.stato, 'rischio');
  assert.ok(e2.frasi.includes('EAV: nessuno sciopero.'));
});

test('lo sciopero dei bus di un altro comune (CSP a Civitavecchia) non è lo sciopero dei bus di Roma', () => {
  const csp = compattoDi({ inizio: '2026-12-15', settore: 'Trasporto pubblico locale', modalita: '4 ORE: DALLE 8.30 ALLE 12.30', categoria: 'PERSONALE SOC. CSP DI CIVITAVECCHIA (RM)', regione: 'Lazio', provincia: 'Roma', rilevanza: 'Territoriale' });
  assert.equal(csp.titolo, 'Bus, tram e metro a Civitavecchia (Roma)');
  assert.equal(csp.comune, 'Civitavecchia');
  assert.equal(csp.azienda, 'CSP');
  const fasce = [{ ...ATAC, principale: true }];
  const gruppi = giornateBus({ scioperi: [csp], fasce, giorno: '2026-12-15', luogo: ROMA });
  assert.deepEqual(gruppi.map((x) => [x.aziende, x.comune]), [[['ATAC'], null], [['CSP'], 'Civitavecchia']]);
  const e = esitoViaggio({ scioperi: [csp], fasce, franchigie: FRANCHIGIE, oggi: '2026-12-02', giorno: '2026-12-15', ora: '10:00', mezzo: 'bus-metro', luogo: ROMA, dove: 'a Roma' });
  assert.equal(e.stato, 'nessuno');
  assert.ok(e.frasi[0].startsWith('Nessuno sciopero di bus, tram e metro (ATAC) a Roma'));
  assert.ok(e.frasi.includes('CSP a Civitavecchia: sciopero fino alle 12:30.'));
});


test('orari dello sciopero scritti dall\'azienda (ATM): sciopero solo in quelle ore, mai fasce ricavate per differenza', () => {
  const ATM = { id: 'milano-atm', tipo: 'tpl', citta: 'Milano', regione: 'Lombardia', azienda: 'ATM', fasce: [], sciopero_orari: [{ dalle: '08:45', alle: '15:00' }, { dalle: '18:00', alle: 'fine servizio' }], citazione: 'Le nostre linee potrebbero non essere garantite dalle 8:45 alle 15 e dopo le 18, fino al termine del servizio.', fonte: 'https://www.atm.it/', avvisi: 'https://www.atm.it/avvisi', origine: 'avviso', avviso_del: '2026-12-04' };
  const MILANO = { tipo: 'citta', provincia: 'Milano', regione: 'Lombardia', nome: 'Milano' };
  const g = giornata({ scioperi: [GENERALE], fasce: [ATM], giorno: '2026-12-04', mezzo: 'bus-metro', luogo: MILANO });
  assert.deepEqual(g.segmenti, [{ da: 0, a: 525, stato: 'normale' }, { da: 525, a: 900, stato: 'sciopero' }, { da: 900, a: 1080, stato: 'normale' }, { da: 1080, a: 1440, stato: 'sciopero' }]);
  const p = { scioperi: [GENERALE], fasce: [ATM], franchigie: FRANCHIGIE, oggi: '2026-12-02', giorno: '2026-12-04', mezzo: 'bus-metro', luogo: MILANO, dove: 'a Milano' };
  const mattina = esitoViaggio({ ...p, ora: '07:30' });
  assert.equal(mattina.stato, 'regolare');
  assert.match(mattina.frasi[0], /dalle 8:45 alle 15:00 e dalle 18:00 a fine servizio, secondo l'avviso di ATM/);
  const dieci = esitoViaggio({ ...p, ora: '10:00' });
  assert.equal(dieci.stato, 'rischio');
  assert.ok(dieci.frasi.some((f) => f === 'Il servizio dovrebbe tornare normale dalle 15:00.'));
  // In un altro giorno (un altro sciopero) l'avviso del 4 dicembre non vale: tutto il giorno, orari non indicati.
  const altro = { ...GENERALE, da: '2026-12-11', a: '2026-12-11', inizio: '2026-12-11', fine: '2026-12-11', finestre: { 'bus-metro': { tipo: 'incerto', dal: '2026-12-11', al: '2026-12-11', motivo: 'territoriali' } } };
  assert.deepEqual(giornata({ scioperi: [altro], fasce: [ATM], giorno: '2026-12-11', mezzo: 'bus-metro', luogo: MILANO }).segmenti, [{ da: 0, a: 1440, stato: 'incerto' }]);
});

test('Tutta Italia: gli scioperi locali si dicono, con il posto e le ore, e «nessuno sciopero in Italia» non si scrive', () => {
  const bus = (provincia, regione, modalita = '24 ORE: DALLE 00.00 ALLE 24.00', altro = {}) => compattoDi({
    inizio: '2027-01-15', settore: 'Trasporto pubblico locale', rilevanza: 'Locale', regione, provincia, modalita, ...altro,
  });
  const chiedi = (scioperi, altro = {}) => esito({ scioperi, giorno: '2027-01-15', ora: '12:00', mezzo: 'bus-metro', luogo: null, dove: 'in Italia', oggi: '2027-01-02', ...altro });
  const napoli = bus('Napoli', 'Campania', '4 ORE: DALLE 11.00 ALLE 15.00');

  const uno = chiedi([napoli]);
  assert.deepEqual([uno.stato, uno.etichetta, uno.breve], ['regolare', 'Sciopero solo a Napoli', 'Dalle 11:00 alle 15:00']);
  assert.equal(uno.frasi[0], "C'è sciopero di bus, tram e metro a Napoli, dalle 11:00 alle 15:00: se parti da lì o ci arrivi, scegli quella zona in «Dove».");
  assert.equal(uno.frasi[1], "Nel resto d'Italia nessuno sciopero di bus, tram e metro per venerdì 15 gennaio nel calendario ufficiale.");
  assert.doesNotMatch(uno.frasi.join(' '), /metro in Italia/);
  assert.deepEqual(uno.scioperi.map((s) => [s.titolo, s.altrove]), [['Bus, tram e metro a Napoli', true]]);
  // La barra resta quella del resto d'Italia: uno sciopero locale non la colora.
  assert.deepEqual(uno.giornata.segmenti, [{ da: 0, a: 1440, stato: 'normale' }]);

  const due = chiedi([bus('Firenze', 'Toscana'), bus('Genova', 'Liguria'), bus('Firenze', 'Toscana')]);
  assert.deepEqual([due.etichetta, due.breve], ['Sciopero solo in alcune zone', 'A Firenze e a Genova']);
  assert.match(due.frasi[0], /metro a Firenze e a Genova, tutto il giorno: /);
  // Ore diverse: non se ne scrive nessuna. Più di tre posti: i primi due e quanti sono gli altri.
  const tanti = chiedi([napoli, bus('Firenze', 'Toscana'), bus('Genova', 'Liguria'), bus('Tutte', 'Sicilia', undefined, { rilevanza: 'Regionale' })]);
  assert.match(tanti.frasi[0], /metro a Napoli, a Firenze e in altre 2 zone: se parti/);
  assert.equal(tanti.scioperi.length, 4);

  // Orari che il testo ufficiale non dice: si scrive, senza inventarli.
  assert.match(chiedi([bus('Napoli', 'Campania', "4 ORE CON MODALITA' TERRITORIALI")]).frasi[0], /a Napoli, orari non indicati: /);
  // Un altro giorno, o un altro mezzo: nessuno sciopero, come prima. Chi sceglie Napoli ha la sua risposta.
  assert.equal(chiedi([napoli], { giorno: '2027-01-16' }).stato, 'nessuno');
  assert.equal(chiedi([napoli], { mezzo: 'treno' }).stato, 'nessuno');
  const scelta = chiedi([napoli], { luogo: NAPOLI, dove: 'a Napoli' });
  assert.deepEqual([scelta.stato, scelta.scioperi[0].altrove], ['rischio', undefined]);
  // Uno sciopero locale revocato non interessa chi guarda tutta Italia.
  assert.equal(chiedi([{ ...napoli, stato: 'revocato' }]).frasi.some((f) => /revocato/.test(f)), false);
});

test('Tutta Italia: accanto a uno sciopero nazionale si nominano anche quelli locali con altri orari', () => {
  const treni = (altro) => compattoDi({ inizio: '2027-01-20', settore: 'Ferroviario', categoria: 'PERSONALE GRUPPO FS', ...altro });
  const nazionale = treni({ modalita: '8 ORE: DALLE 9.00 ALLE 17.00' });
  const liguria = treni({ rilevanza: 'Regionale', regione: 'Liguria', modalita: '24 ORE: DALLE 00.00 ALLE 24.00' });
  const chiedi = (ora) => esito({ scioperi: [nazionale, liguria], giorno: '2027-01-20', ora, mezzo: 'treno', luogo: null, dove: 'in Italia', oggi: '2027-01-12' });
  const anche = "C'è sciopero anche in Liguria, tutto il giorno: se parti da lì o ci arrivi, scegli quella zona in «Dove».";
  const sera = chiedi('18:30');
  assert.deepEqual([sera.stato, sera.etichetta, sera.breve], ['regolare', 'Non alla tua ora', 'Sciopero finito alle 17:00 · in corso in Liguria']);
  assert.ok(sera.frasi.includes(anche));
  // A quell'ora non si sciopera nemmeno lì: resta detto che gli orari sono altri.
  const altriOrari = esito({ scioperi: [nazionale, treni({ rilevanza: 'Regionale', regione: 'Liguria', modalita: '3 ORE: DALLE 21.00 ALLE 24.00' })], giorno: '2027-01-20', ora: '18:30', mezzo: 'treno', luogo: null, dove: 'in Italia', oggi: '2027-01-12' });
  assert.equal(altriOrari.breve, 'Sciopero finito alle 17:00 · altri orari in Liguria');
  const giorno = chiedi('12:00');
  assert.equal(giorno.stato, 'rischio');
  assert.ok(giorno.frasi.includes(anche));
  // Le ore dello sciopero nazionale restano le sue.
  assert.ok(giorno.frasi.includes('Lo sciopero: dalle 9:00 alle 17:00.'), giorno.frasi.join(' '));
  assert.deepEqual(giorno.scioperi.map((s) => s.altrove), [undefined, true]);
});
