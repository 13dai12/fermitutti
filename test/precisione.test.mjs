// Informazioni precise (dicembre 2026): orari mezzo per mezzo, comune e azienda letti dal testo ufficiale, righe uguali
// raccolte in un gruppo. Testi veri del Ministero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizza } from '../scripts/lib/normalizza.mjs';
import { perPasseggeri } from '../src/js/filtri.mjs';
import { compatto, comuneDi, aziendaDi, doveTesto, luogoTesto, titoliPagina } from '../scripts/lib/presenta.mjs';
import { orariMezzi, orariPerMezzo, testoFinestra } from '../src/js/orari.mjs';
import { gruppiBrevi, voceBreveModello, schedaModello, MIN_GRUPPO_BREVI } from '../src/js/schede.mjs';
import { giornata, giornataTesto } from '../src/js/viaggio.mjs';

let id = 500;
function sciopero({ inizio, fine = inizio, settore, modalita, categoria, regione = 'Italia', provincia = 'Tutte', rilevanza = 'Nazionale' }) {
  const s = normalizza({ id: String(id++), inizio, fine, settore, rilevanza, regione, provincia, modalita, sindacati: 'PROVA', categoria, note: '', proclamazione: inizio, ricezione: inizio });
  s.slug = `${s.slug_base}-${s.id}`;
  s.stato = 'confermato';
  return s;
}

const GENERALE = sciopero({ inizio: '2026-12-04', settore: 'Generale', categoria: 'SCIOPERO GENERALE CATEGORIE PUBBLICHE E PRIVATE',
  modalita: "INTERA GIORNATA - AEREO: DALLE 00.00 ALLE 23.59; FERROVIARIO DALLE 21.00 DEL 3/12 ALLE 21.00 DEL 4/12; AUTOSTRADE: DALLE 22.00 DEL 3/12 ALLE 22.00 DEL 4/12, TPL: MODALITA' TERRITORIALI; MARITTIMO (ADESIONE ORSA CON MODALITA' NON COMUNICATE)" });

test('sciopero generale: gli orari mezzo per mezzo al posto del testo ufficiale', () => {
  const c = compatto(GENERALE, new Map());
  assert.ok(orariPerMezzo(c));
  assert.deepEqual(orariMezzi(c.finestre), [
    { mezzi: 'Treni', testo: 'dalle 21:00 di giovedì 3 alle 21:00 di venerdì 4' },
    { mezzi: 'Bus e metro', testo: 'venerdì 4, tutto il giorno, con le fasce garantite di ogni azienda' },
    { mezzi: 'Aerei', testo: 'venerdì 4, tutto il giorno' },
    { mezzi: 'Traghetti', testo: 'venerdì 4, orari non comunicati' },
  ]);
  const m = schedaModello(c, '2026-12-02');
  assert.equal(m.modalita, null, 'niente testo grezzo nella scheda');
  assert.equal(m.orari.length, 4);
  // Mezzi con lo stesso orario insieme.
  assert.deepEqual(orariMezzi({ treni: { tipo: 'giornata', dal: '2027-03-06', al: '2027-03-06' }, aerei: { tipo: 'giornata', dal: '2027-03-06', al: '2027-03-06' } }),
    [{ mezzi: 'Treni e aerei', testo: 'tutto il giorno' }]);
  assert.equal(testoFinestra({ tipo: 'orario', dal: '2027-01-15T13:00', al: '2027-01-15T17:00' }), 'dalle 13:00 alle 17:00');
  assert.equal(testoFinestra({ tipo: 'incerto', motivo: 'territoriali' }), 'orari decisi da ogni azienda');
  // Uno sciopero di un solo settore resta com'è.
  const treni = compatto(sciopero({ inizio: '2027-01-10', settore: 'Ferroviario', modalita: 'INTERA GIORNATA', categoria: 'PERSONALE SOC. RFI' }), new Map());
  assert.equal(orariPerMezzo(treni), false);
});

test('comune e azienda dal testo ufficiale, solo dove il Ministero li scrive così', () => {
  const casi = [
    ['PERSONALE SOC. CSP DI CIVITAVECCHIA (RM)', 'Roma', 'Lazio', 'CSP', 'Civitavecchia'],
    ['PERSONALE SOC. AMC DI CASALE MONFERRATO (AL)', 'Alessandria', 'Piemonte', 'AMC', 'Casale Monferrato'],
    ['PERSONALE SOC. FASA DI RENDE (CS)', 'Cosenza', 'Calabria', 'FASA', 'Rende'],
    ['PERSONALE SOC. ANM DI NAPOLI', 'Napoli', 'Campania', 'ANM', null],
    ['PERSONALE SOC. AIR CAMPANIA DI NAPOLI', 'Napoli', 'Campania', 'Air Campania', null],
    ['OPERATORI DI ESERCIZIO SOC. FERROVIE SUD EST DI BARI', 'Bari', 'Puglia', 'Ferrovie Sud Est', null],
    ['PERSONALE SOCC.AUTOLINEE ROMANO REGIONALI E FRATELLI ROMANO DI CROTONE', 'Crotone', 'Calabria', 'Autolinee Romano regionali e Fratelli Romano', null],
    ['PERSONALE AUTOFERROTRANVIERI', 'Roma', 'Lazio', null, null],
  ];
  for (const [categoria, provincia, regione, azienda, comune] of casi) {
    const s = sciopero({ inizio: '2026-12-15', settore: 'Trasporto pubblico locale', modalita: '4 ORE: DALLE 8.30 ALLE 12.30', categoria, regione, provincia, rilevanza: 'Locale' });
    assert.equal(aziendaDi(s), azienda, categoria);
    assert.equal(comuneDi(s), comune, categoria);
  }
  const csp = sciopero({ inizio: '2026-12-15', settore: 'Trasporto pubblico locale', modalita: '4 ORE: DALLE 8.30 ALLE 12.30', categoria: 'PERSONALE SOC. CSP DI CIVITAVECCHIA (RM)', regione: 'Lazio', provincia: 'Roma', rilevanza: 'Territoriale' });
  assert.equal(doveTesto(csp), 'a Civitavecchia (Roma)');
  assert.equal(luogoTesto(csp), 'Civitavecchia, provincia di Roma (Lazio)');
  // Gli scioperi nazionali non hanno comune, anche se il testo nomina un luogo.
  const adr = sciopero({ inizio: '2026-12-14', settore: 'Aereo', modalita: '24 ORE', categoria: 'PERSONALE SOC. ADR SECURITY AEROPORTI DI ROMA (FIUMICINO E CIAMPINO)' });
  assert.equal(comuneDi(adr), null);
});

test('righe uguali dello stesso giorno: un gruppo apribile, dentro chi sciopera e l\'orario', () => {
  const enav = ['ENAV', 'TECHNO SKY', 'ENAV APT NAPOLI', 'ENAV APT BARI'].map((chi) => compatto(sciopero({ inizio: '2027-01-15', settore: 'Aereo', modalita: '24 ORE', categoria: `PERSONALE SOC. ${chi}` }), new Map()));
  const treni = compatto(sciopero({ inizio: '2027-01-15', settore: 'Ferroviario', modalita: '8 ORE: DALLE 9.00 ALLE 17.00', categoria: 'PERSONALE SOC. RFI' }), new Map());
  const voci = gruppiBrevi([...enav, treni].map((s) => voceBreveModello(s, '2027-01-01')));
  assert.equal(voci.length, 2);
  assert.equal(voci[0].gruppo.titolo, 'Aerei in tutta Italia');
  assert.equal(voci[0].gruppo.voci.length, 4);
  assert.equal(voci[0].gruppo.sommario, '4 scioperi · tutto il giorno');
  assert.deepEqual(voci[0].gruppo.voci.map((v) => v.titolo), ['Personale ENAV', 'Personale Techno Sky', 'Personale ENAV aeroporto Napoli', 'Personale ENAV aeroporto Bari']);
  assert.ok(voci[0].gruppo.voci.every((v) => v.url.startsWith('/sciopero/')), 'ogni sciopero resta raggiungibile');
  assert.equal(voci[1].voce.titolo, 'Treni in tutta Italia');
  // Sotto la soglia niente gruppo.
  assert.equal(gruppiBrevi(enav.slice(0, MIN_GRUPPO_BREVI - 1).map((s) => voceBreveModello(s, '2027-01-01'))).every((x) => x.voce), true);
});

test('fasce fino a «fine servizio»: in parole non si scrive 24:00', () => {
  const amat = { id: 'palermo-amat', tipo: 'tpl', citta: 'Palermo', regione: 'Sicilia', azienda: 'AMAT Palermo', fasce: [{ giorni: 'tutti', dalle: 'inizio servizio', alle: '08:30' }, { giorni: 'tutti', dalle: '17:30', alle: 'fine servizio' }], fonte: 'https://amat.pa.it/', origine: 'regola' };
  const g = giornata({ scioperi: [compatto(GENERALE, new Map())], fasce: [amat], giorno: '2026-12-04', mezzo: 'bus-metro', luogo: { tipo: 'citta', provincia: 'Palermo', regione: 'Sicilia', nome: 'Palermo' } });
  assert.equal(giornataTesto(g), 'inizio servizio-8:30 fascia garantita; 8:30-17:30 sciopero; 17:30-fine servizio fascia garantita');
});

test('la vigilanza privata che esclude gli aeroporti non è uno sciopero degli aerei (caso vero del 31 dicembre 2026)', () => {
  const base = { id: 'c384009', inizio: '2026-12-31', fine: '2027-01-01', settore: 'Aereo', rilevanza: 'Regionale', regione: 'Lombardia', provincia: 'Tutte', fonte: 'cgsse',
    modalita: 'dalle ore 15.00 del 31/12/2026 alle ore 15.00 del 1/01/2027', sindacati: 'Cisal Sinalv', categoria: 'ISTITUTI DI VIGILANZA PRIVATA E SERVIZI SICUREZZA', proclamazione: '2026-12-17', ricezione: null };
  const s = { ...normalizza({ ...base, note: 'ESCLUSO I LAVORATORI OPERANTI PRESSO GLI SCALI AEROPORTUALI E PRESSO LE STRUTTURE SANITARIE' }), slug: 'x', stato: 'confermato' };
  assert.equal(s.esclude_trasporti, true);
  const c = compatto(s, new Map());
  assert.equal(c.titolo, 'Settore aereo in Lombardia (esclusi gli aeroporti)');
  assert.equal(perPasseggeri(c), false);
  assert.deepEqual(c.finestre, {});
  assert.match(c.esclusi_testo, /^Secondo la Commissione di garanzia chi lavora negli aeroporti non sciopera/);
  // Se il testo esclude solo un aeroporto (o due), negli altri i voli restano a rischio.
  for (const note of ['ESCLUSO AEROPORTO DI CATANIA', 'AD ESCLUSIONE DEGLI AEROPORTI DI BARI E BRINDISI', 'ESCLUSI GLI SCALI AEROPORTUALI DI MILANO', 'ESCLUSI AEROPORTI SICILIANI', 'ESCLUSI GLI AEROPORTI: BARI E BRINDISI', 'ESCLUSI AEROPORTI (CATANIA, PALERMO)']) {
    const n = normalizza({ ...base, regione: 'Italia', rilevanza: 'Nazionale', categoria: 'PERSONALE SOC. ENAV', note });
    assert.deepEqual([n.esclude_trasporti, n.coinvolti], [false, ['aerei']], note);
  }
  for (const note of ['ESCLUSI GLI AEROPORTI', 'ESCLUSI AEROPORTI E PORTI', 'CON ESCLUSIONE DEGLI SCALI AEROPORTUALI, DEGLI OSPEDALI']) assert.equal(normalizza({ ...base, note }).esclude_trasporti, true, note);
  // La vigilanza dentro un aeroporto invece conta.
  const palermo = normalizza({ ...base, note: "PERSONALE IMPEGNATO NEI SERVIZI DI VIGILANZA PRESSO L'AEROPORTO INTERNAZIONALE FALCONE E BORSELLINO" });
  assert.equal(palermo.esclude_trasporti, false);
});

test('un servizio su un solo tratto di autostrada: il titolo dice quale e non conta per chi viaggia altrove', () => {
  const s = { ...normalizza({ id: '8672', inizio: '2027-01-11', fine: '2027-01-12', settore: 'Circolazione e sicurezza stradale', rilevanza: 'Nazionale', regione: 'Italia', provincia: 'Tutte',
    modalita: '24 ORE', sindacati: 'USB', categoria: 'PERSONALE SOC. GSA ADDETTO ALLA SORVEGLIANZA ANTINCENDIO AUTOSTRADA A1 TRATTA INCISA-SASSO MARCONI', note: '', proclamazione: '2026-12-10', ricezione: '2026-12-10' }), slug: 'x', stato: 'confermato' };
  const c = compatto(s, new Map());
  assert.equal(c.titolo, 'Autostrada A1, tratto Incisa-Sasso Marconi');
  assert.equal(perPasseggeri(c), false);
  assert.ok(titoliPagina(s).every((t) => t.includes('A1 Incisa-Sasso Marconi')));
  assert.equal(perPasseggeri(compatto({ ...s, categoria: 'PERSONALE SOC. AUTOSTRADE PER L\'ITALIA' }, new Map())), true);
});
