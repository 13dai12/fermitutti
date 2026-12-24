// Gli scioperi di un aeroporto solo, che il Ministero segna «di tutta Italia»: il sito dice quale aeroporto è, e nelle altre
// città non dice «c'è sciopero». I testi sono quelli veri del Ministero (2014-2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AEROPORTI, aeroportiNominati, aeroportoDi, fermaTuttiGliAerei, soloMerci } from '../scripts/lib/aeroporti.mjs';
import { REGIONI, regioneDaNome } from '../scripts/lib/luoghi.mjs';
import { compatto, titoliPagina, titoloScheda, luogoTesto } from '../scripts/lib/presenta.mjs';
import { normalizza } from '../scripts/lib/normalizza.mjs';
import { creaStorico, conta } from '../scripts/lib/storico.mjs';
import { riassuntoMese, descrizioneMese, scioperiDelMese } from '../scripts/lib/mesi.mjs';
import { TUTTE as FASCE } from '../scripts/lib/fasce.mjs';
import { rispostaDomani, prossimiScioperi } from '../src/js/risposta.mjs';
import { costruisciElenchi, statoGiorno, STATI_GIORNO } from '../src/js/elenchi.mjs';
import { mezziDelGiorno } from '../src/js/orari.mjs';
import { giornata, esitoViaggio } from '../src/js/viaggio.mjs';
import { aeroportiInParole, daNominare, inAltroAeroporto, perPasseggeri, toccaZona } from '../src/js/filtri.mjs';
import { schedaModello } from '../src/js/schede.mjs';
import { firmaZona, pagineDiZona } from '../scripts/lib/indexnow.mjs';
import { ultimaModificaZona } from '../scripts/lib/lastmod.mjs';
import { creaAssistente } from '../src/js/assistente.mjs';
import configSito from '../config/sito.mjs';
import { creaContesto } from '../scripts/lib/contesto.mjs';
import { paginaSciopero, paginaWidget } from '../scripts/lib/pagine.mjs';
import { archivioDiProva, baseDiProva, cartellaDiProva } from './aiuto.mjs';
import { buildDiProva } from './costruisci.mjs';
import { build } from '../scripts/build.mjs';

const nomi = (categoria, settore = 'aerei') => aeroportiNominati(categoria, settore).map((a) => a.nome);
const testoDi = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const citta = (nome, regione) => ({ tipo: 'citta', provincia: nome, regione, nome });
const [NAPOLI, PALERMO, MILANO, VARESE, BARI] = [citta('Napoli', 'Campania'), citta('Palermo', 'Sicilia'), citta('Milano', 'Lombardia'), citta('Varese', 'Lombardia'), citta('Bari', 'Puglia')];
let numero = 0;
const sciopero = (categoria, dati = {}) => {
  const s = { ...normalizza({ id: String(++numero), inizio: '2027-01-15', fine: '2027-01-15', settore: 'Aereo', rilevanza: 'Interregionale', regione: 'Italia', provincia: 'Tutte', sindacati: 'UILT-UIL', categoria, modalita: '24 ORE', note: '', proclamazione: '2026-10-28', ricezione: '2026-10-28', ...dati }), stato: 'confermato' };
  return compatto({ ...s, slug: `s-${s.id}` }, new Map());
};

test('si leggono solo gli aeroporti scritti nel testo ufficiale', () => {
  const casi = {
    'PERSONALE SOC. ENAV APT NAPOLI': ['Napoli'],
    "PERSONALE SOC. LA LUCENTE IMPIEGATO PRESSO IL SITO DELL'AEROPORTO DI BOLOGNA": ['Bologna'],
    'PERSONALE SOC. ENAV DEL C.A. DI VENEZIA TESSERA': ['Venezia'],
    'PERSONALE SOC. GH CATANIA': ['Catania'],
    // Testo vero, con un errore di battitura: il nome proprio dell'aeroporto basta.
    'PERSONALE SERVIZI DI VIGILANZA E SICUREZZA SOC. SECURPOL PRESSO AEROPORTO FALCONE-BORSELLINO DI PALRMO': ['Palermo'],
    "PERSONALE SOC. ENAV DELL'AEROPORTO DI BOLZANO": ['Bolzano'],
    'PERSONALE SOC. ENAV APT BRESCIA': ['Brescia Montichiari'],
    'PERSONALE SOC. SICURITALIA IVRI AEROPORTO MARCO POLO DI VENEZIA': ['Venezia'],
    'PERSONALE SOC. AIRPORT HANDLING DI MILANO LINATE E MALPENSA': ['Milano Linate', 'Milano Malpensa'],
    'PERSONALE SOC. ADR SECURITY AEROPORTI DI ROMA (FIUMICINO E CIAMPINO)': ['Roma Fiumicino', 'Roma Ciampino'],
    'PERSONALE SOCC. ADB, AVIATION S., GH, AVIAPARTNER, FAST FREIGHT,PULITORI E AFFINI, PULISERVICES,AVIS AEROPORTO DI BOLOGNA': ['Bologna'],
    // Nessun aeroporto preciso: resta di tutta Italia.
    'PERSONALE SOC. ENAV': [],
    "PERSONALE SOC. ENAV, ALITALIA SAI, AEROPORTI DI ROMA": [],
    "LAVORATORI COMPARTO AEREO, AEROPORTUALE E INDOTTO DEGLI AEROPORTI": [],
    "PERSONALE AZIENDE CHE SVOLGONO ATTIVITA' DI HANDLERS IN TUTTI GLI AEROPORTI ITALIANI": [],
    'PERSONALE DELLA SOC. AIR ITALY DELLA SEDE DI OLBIA': [],
    // I centri di controllo d'area guidano gli aerei di un pezzo d'Italia, non quelli della loro città.
    'PERSONALE SOC. ENAV ACC DI BRINDISI': [],
    'PERSONALE SOC. ENAV ACC ROMA CIAMPINO': [],
    'PERSONALE SOC. TECHNO SKY AREA DI MILANO ACC, LINATE C.A. E MONTE SETTEPANI CRT': [],
    // «Venezia Giulia» non è Venezia.
    'PERSONALE SOC. X AEROPORTO FRIULI VENEZIA GIULIA': [],
    'PERSONALE SOC. X AEROPORTO DI RONCHI DEI LEGIONARI (FRIULI-VENEZIA GIULIA)': ['Trieste'],
  };
  for (const [testo, attesi] of Object.entries(casi)) assert.deepEqual(nomi(testo), attesi, testo);
  assert.deepEqual(nomi('PERSONALE SOC. ANM DI NAPOLI, FERMATA AEROPORTO DI NAPOLI', 'bus-metro'), [], 'solo il settore aereo');
  assert.equal(new Set(AEROPORTI.map((a) => a.nome)).size, AEROPORTI.length);
  for (const a of AEROPORTI) assert.ok(regioneDaNome(a.regione) && REGIONI.some((r) => r.nome === a.regione) && a.province.length && (a.sempre || a.dopo), a.nome);
});

test('uno sciopero vale per un aeroporto se il testo ne nomina uno, o due della stessa regione', () => {
  assert.equal(aeroportoDi('PERSONALE SOC. SEA DI MILANO LINATE E MALPENSA', 'aerei').nome, 'Milano Linate e Malpensa');
  assert.equal(aeroportoDi('PERSONALE SOC. ENAV AEROPORTI DI BARI E BRINDISI', 'aerei').nome, 'Bari e Brindisi');
  assert.deepEqual(aeroportoDi('PERSONALE SOC. SEA DI MILANO LINATE E MALPENSA', 'aerei').province, ['Milano', 'Varese']);
  // La città che servono, per «Posso partire?»: una sola, o nessuna se sono due.
  const cittaDi = (testo) => aeroportoDi(testo, 'aerei').citta;
  assert.equal(cittaDi('PERSONALE SOC. SEA DI MILANO LINATE E MALPENSA'), 'Milano');
  assert.equal(cittaDi('PERSONALE SOC. ENAV APT TRIESTE'), 'Trieste');
  assert.equal(cittaDi('PERSONALE SOC. ENAV AEROPORTI DI BARI E BRINDISI'), null);
  assert.equal(cittaDi('PERSONALE SOC. TOSCANA AEROPORTI, AEROPORTI DI FIRENZE E PISA'), null);
  // Le basi di una compagnia in tre aeroporti, o due in regioni diverse: vale la zona scritta dal Ministero.
  assert.equal(aeroportoDi('PERSONALE NAVIGANTE DI CABINA SOC. ALITALIA SAI OPERANTE NELLE SEDI DI ROMA FIUMICINO, MILANO LINATE E MILANO MALPENSA', 'aerei'), null);
  assert.equal(aeroportoDi('PERSONALE SOC. X AEROPORTI DI NAPOLI E BARI', 'aerei'), null);
  // Un aeroporto nominato dentro uno sciopero più largo: non è lo sciopero di quell'aeroporto (i primi tre sono testi veri).
  for (const testo of [
    'PERSONALE SOC. OLICAR OPERANTE AEROPORTI DI BARI, BRINDISI, FOGGIA E GROTTAGLIE (TA)',
    'PERSONALE ISTITUTO DI VIGILANZA PRIVATA NOTTURNA E DIURNA REG. CALABRIA COMPRESI ADDETTI SICUREZZA AEROPORTI DI VIBO VALENTIA, REGGIO CAL. E CROTONE',
    "PERSONALE AZIENDE ASSOCIATE AD ASSAEROPORTI, AEROPORTI 2030, ASSOHANDLERS, FEDERCATERING E PERSONALE DI TERRA DEI VETTORI DELL'AEROPORTO DI FIUMICINO",
    'PERSONALE SOC. X PRESSO GLI AEROPORTI DI MILANO, ROMA E ALTRI',
    'PERSONALE SOC. X AEROPORTO DI NAPOLI E ALTRI',
    'PERSONALE SOC. X DI TUTTI GLI AEROPORTI ITALIANI, COMPRESO NAPOLI',
  ]) assert.equal(aeroportoDi(testo, 'aerei'), null, testo);
});

test('l\'aeroporto di una città può stare in un altro comune o in un\'altra provincia: è comunque il suo', () => {
  const locale = (categoria, regione, provincia) => sciopero(categoria, { rilevanza: 'Locale', regione, provincia });
  const dice = (s, zona) => rispostaDomani([s], '2027-01-14', { zona, dove: `a ${zona.nome}` }).testo;
  // Orio al Serio è un comune: prima la pagina di Bergamo diceva «non c'è sciopero a Bergamo. In provincia: …».
  const orio = locale('PERSONALE SOC. AGS HANDLING AEROPORTO DI ORIO AL SERIO (BG)', 'Lombardia', 'Bergamo');
  assert.equal(dice(orio, citta('Bergamo', 'Lombardia')), "Sì. Domani, venerdì 15 gennaio, c'è sciopero a Bergamo: aerei all'aeroporto di Bergamo Orio al Serio.");
  // Malpensa per il Ministero è in provincia di Varese: è di casa a Varese e a Milano; a Brescia si vede, ma con il suo nome.
  const malpensa = locale('PERSONALE SOC. AUTOGRILL PRESSO AEROPORTO MILANO MALPENSA TERMINAL 1', 'Lombardia', 'Varese');
  assert.deepEqual([MILANO, VARESE, citta('Brescia', 'Lombardia')].map((z) => [toccaZona(malpensa, z), /^Sì/.test(dice(malpensa, z))]), [[true, true], [true, true], [true, false]]);
  const ronchi = locale('PERSONALE SOC. ENAV DEL C.A. DI RONCHI DEI LEGIONARI (GO)', 'Friuli-Venezia Giulia', 'Gorizia');
  assert.equal(statoGiorno([ronchi].filter((s) => toccaZona(s, citta('Trieste', 'Friuli-Venezia Giulia'))), '2027-01-15', citta('Trieste', 'Friuli-Venezia Giulia')), 'sciopero');
  // La regione ufficiale non è quella dell'aeroporto nominato: è di casa nella città e nella regione dell'aeroporto.
  const VENETO = { tipo: 'regione', regione: 'Veneto', nome: 'Veneto' }, LOMBARDIA = { tipo: 'regione', regione: 'Lombardia', nome: 'Lombardia' };
  for (const [rilevanza, provincia] of [['Regionale', 'Tutte'], ['Locale', 'Milano']]) {
    const verona = sciopero('PERSONALE SOC. X AEROPORTO DI VERONA VILLAFRANCA', { rilevanza, regione: 'Lombardia', provincia });
    assert.deepEqual([citta('Verona', 'Veneto'), VENETO, citta('Venezia', 'Veneto'), citta('Napoli', 'Campania')].map((z) => inAltroAeroporto(verona, z)), [false, false, true, true], rilevanza);
    assert.deepEqual([VENETO, LOMBARDIA].map((z) => statoGiorno([verona], '2027-01-15', z)), ['sciopero', 'aeroporto'], rilevanza);
  }
  // I bus di un altro comune restano «in provincia».
  const bus = { ...locale('PERSONALE SOC. X DI TREVIGLIO (BG)', 'Lombardia', 'Bergamo') };
  assert.match(dice({ ...bus, settore: 'bus-metro' }, citta('Bergamo', 'Lombardia')), /^No\. .*In provincia:/);
});

test('uno sciopero di un aeroporto si vede bene nella pagina della sua città e della sua regione', () => {
  const napoli = sciopero('PERSONALE SOC. ENAV APT NAPOLI');
  const CAMPANIA = { tipo: 'regione', regione: 'Campania' };
  for (const [zona, dove] of [[NAPOLI, 'a Napoli'], [CAMPANIA, 'in Campania']]) {
    const testo = rispostaDomani([napoli], '2027-01-14', { zona, dove }).testo;
    assert.equal(testo, `Sì. Domani, venerdì 15 gennaio, c'è sciopero ${dove}: aerei all'aeroporto di Napoli.`);
    // Scheda intera e giorno rosso anche due settimane prima, quando gli scioperi di tutta Italia sono una riga sola.
    for (const oggi of ['2027-01-14', '2027-01-02']) {
      const giorni = costruisciElenchi([napoli, sciopero('PERSONALE SOC. ENAV')], oggi, { zona, giorniAvanti: 60, dettaglio: 7 }).sezioni.flatMap((x) => x.giorni);
      const g = giorni.find((x) => x.giorno === '2027-01-15');
      assert.equal(g.stato, 'sciopero');
      assert.ok(g.principali.some((s) => s.id === napoli.id), `${dove}, visto il ${oggi}: scheda intera`);
    }
  }
  // Altrove, due settimane prima, è una riga con il suo nome.
  const lontano = costruisciElenchi([napoli], '2027-01-02', { zona: PALERMO, giorniAvanti: 60, dettaglio: 7 }).sezioni.flatMap((x) => x.giorni).find((x) => x.giorno === '2027-01-15');
  assert.deepEqual([lontano.stato, lontano.principali.length, lontano.brevi.map((s) => s.titolo)], ['aeroporto', 0, ["Aerei all'aeroporto di Napoli"]]);
});

test('ferma tutti gli aerei solo chi lo dice nel testo ufficiale: non una compagnia, non un centro di controllo', () => {
  const casi = {
    'PERSONALE SOC. ENAV': true,
    'PERSONALE NON DIRIGENTE SOC. ENAV': true,
    'LAVORATORI COMPARTO AEREO, AEROPORTUALE E INDOTTO DEGLI AEROPORTI': true,
    'PERSONALE AZIENDE TRASPORTO AEREO': true,
    "PERSONALE SETTORE TRASPORTO AEREO ED ATTIVITA' AEROPORTUALI": true,
    'PILOTI SOC. EASYJET': false,
    'PERSONALE GRUPPO ALITALIA-SAI': false,
    'PERSONALE SOC. ENAV ACC PADOVA': false,
    'PERSONALE SOC. ENAV FUNZIONE AIS': false,
    'PERSONALE SOC. TECHNO SKY': false,
    'LAVORATORI IMPRESE SERVIZI AEROPORTUALI DI HANDLING': false,
    'PERSONALE DIPENDENTE AZIENDE TRASPORTO AEREO SETTORE HANDLERS': false,
    'PERSONALE AZIENDE COMPARTO AEREO, AEROPORTUALE E INDOTTO ASSOCIATE ASSOHANDLERS': false,
    'LAVORATORI COMPARTO AEREO, AEROPORTUALE E INDOTTO DEGLI AEROPORTI REGIONE LOMBARDIA': false,
    // Due regioni, o tre aeroporti: lo sciopero resta «in tutta Italia», ma non ferma tutti gli aerei.
    'LAVORATORI TRASPORTO AEREO AEROPORTI DI ROMA FIUMICINO E MILANO LINATE': false,
    'PILOTI E ASSISTENTI DI VOLO DEL TRASPORTO AEREO': false,
    'PERSONALE NAVIGANTE AZIENDE TRASPORTO AEREO': false,
  };
  for (const [testo, atteso] of Object.entries(casi)) assert.equal(fermaTuttiGliAerei(testo), atteso, testo);
  assert.equal(sciopero('PERSONALE SOC. ENAV').tutti_gli_aerei, true);
  assert.equal(sciopero('PERSONALE SOC. ENAV', { rilevanza: 'Locale', regione: 'Lazio', provincia: 'Roma' }).tutti_gli_aerei, undefined);
});

test('un aeroporto non si nomina solo se è già dentro uno sciopero di tutti gli aerei, nelle stesse ore', () => {
  const napoli = sciopero('PERSONALE SOC. ENAV APT NAPOLI');
  const resta = (altro, aeroporto = napoli) => daNominare([aeroporto, altro]).includes(aeroporto);
  const orario = (modalita, dati = {}) => ({ modalita, ...dati });
  assert.equal(resta(sciopero('PERSONALE SOC. ENAV')), false, 'tutti gli aerei, tutto il giorno');
  assert.equal(resta(sciopero('PERSONALE SOC. ENAV', orario('4 ORE: DALLE 13.00 ALLE 17.00'))), true, 'quattro ore non bastano');
  assert.equal(resta(sciopero('PERSONALE SOC. ENAV', orario('4 ORE'))), true, 'non si sa quali ore');
  assert.equal(resta(sciopero('PERSONALE SOC. ENAV', { inizio: '2027-01-16', fine: '2027-01-16' })), true, 'un altro giorno');
  assert.equal(resta({ ...sciopero('PERSONALE SOC. ENAV'), stato: 'revocato' }), true, 'revocato');
  assert.equal(resta(sciopero('PILOTI SOC. EASYJET')), true, 'una compagnia sola');
  assert.equal(resta(sciopero('PERSONALE SOC. ENAV ACC ROMA')), true, 'un centro di controllo');
  const quattro = sciopero('PERSONALE SOC. ENAV APT NAPOLI', orario('4 ORE: DALLE 13.00 ALLE 17.00'));
  assert.equal(resta(sciopero('PERSONALE AZIENDE TRASPORTO AEREO', orario('8 ORE: DALLE 10.00 ALLE 18.00')), quattro), false, 'le quattro ore stanno nelle otto');
  assert.equal(resta(sciopero('PERSONALE AZIENDE TRASPORTO AEREO', orario('4 ORE: DALLE 12.00 ALLE 16.00')), quattro), true, 'solo in parte');
  // Lo stesso per gli aerei di una regione: a chi legge «in tutta Italia» non aggiungono niente. I bus di Napoli sì.
  const zona = (settore, categoria) => sciopero(categoria, { settore, rilevanza: 'Regionale', regione: 'Sicilia', provincia: 'Tutte' });
  assert.equal(resta(sciopero('PERSONALE SOC. ENAV'), zona('Aereo', 'PERSONALE AEROPORTUALE')), false);
  assert.equal(resta(sciopero('PERSONALE SOC. ENAV', orario('4 ORE: DALLE 13.00 ALLE 17.00')), zona('Aereo', 'PERSONALE AEROPORTUALE')), true);
  assert.equal(resta(sciopero('PERSONALE SOC. ENAV'), zona('Trasporto pubblico locale', 'PERSONALE SOC. AST')), true);
});

test('fino a quattro aeroporti si dicono tutti per nome', () => {
  const lista = ['NAPOLI', 'BARI', 'PALERMO', 'BOLOGNA', 'PISA'].map((x) => sciopero(`PERSONALE SOC. ENAV APT ${x}`));
  assert.deepEqual([1, 2, 4, 5].map((n) => aeroportiInParole(lista.slice(0, n))), [
    "all'aeroporto di Napoli", 'agli aeroporti di Napoli e Bari', 'agli aeroporti di Napoli, Bari, Palermo e Bologna', 'in diversi aeroporti',
  ]);
});

test('titoli e luoghi dicono quale aeroporto, e i titoli corti stanno nel limite', () => {
  const s = (categoria, dati = {}) => normalizza({ id: '1', inizio: '2027-01-15', fine: '2027-01-15', settore: 'Aereo', rilevanza: 'Nazionale', regione: 'Italia', provincia: 'Tutte', sindacati: 'USB', categoria, modalita: '24 ORE', note: '', ...dati });
  const napoli = s('PERSONALE SOC. ENAV APT NAPOLI');
  assert.equal(titoloScheda(napoli), "Aerei all'aeroporto di Napoli");
  assert.equal(luogoTesto(napoli), 'Aeroporto di Napoli');
  assert.equal(titoliPagina(napoli)[0], "Sciopero aerei all'aeroporto di Napoli, venerdì 15 gennaio 2027");
  const roma = s('PERSONALE SOC. ADR SECURITY AEROPORTI DI ROMA (FIUMICINO E CIAMPINO)');
  assert.equal(titoloScheda(roma), 'Aerei agli aeroporti di Roma Fiumicino e Ciampino');
  assert.ok(titoliPagina(roma).some((t) => `REVOCATO: ${t}`.length <= 65 && /Fiumicino e Ciampino/.test(t)), titoliPagina(roma).join('\n'));
  // Uno locale: Malpensa sta in provincia di Varese, ma «aerei a Varese» non lo cerca nessuno.
  const malpensa = s('PERSONALE SOC. SEA AEROPORTO DI MALPENSA', { regione: 'Lombardia', provincia: 'Varese', rilevanza: 'Locale' });
  assert.equal(titoloScheda(malpensa), "Aerei all'aeroporto di Milano Malpensa");
  assert.equal(luogoTesto(malpensa), 'Aeroporto di Milano Malpensa (Lombardia)');
  assert.equal(titoloScheda(s('PERSONALE SOC. ENAV')), 'Aerei in tutta Italia');
});

test('un aeroporto solo: è sciopero nella sua città; nelle altre si dice dov\'è, senza dire «c\'è sciopero a Palermo»', () => {
  const napoli = sciopero('PERSONALE SOC. ENAV APT NAPOLI'), linate = sciopero('PERSONALE SOC. ENAV APT LINATE'), malpensa = sciopero('PERSONALE SOC. SEA AEROPORTO DI MILANO MALPENSA');
  const G = '2027-01-15', IERI = '2027-01-14';
  assert.deepEqual([NAPOLI, PALERMO, MILANO, null].map((z) => inAltroAeroporto(napoli, z)), [false, true, true, true]);
  assert.deepEqual([MILANO, VARESE].map((z) => inAltroAeroporto(malpensa, z)), [false, false]);
  assert.equal(inAltroAeroporto(linate, { tipo: 'regione', regione: 'Lombardia' }), false);
  assert.deepEqual([NAPOLI, PALERMO, null].map((z) => statoGiorno([napoli], G, z)), ['sciopero', 'aeroporto', 'locale']);
  const dice = (lista, zona, dove) => rispostaDomani(lista, IERI, { zona, dove });
  const palermo = dice([napoli, linate], PALERMO, 'a Palermo');
  assert.equal(palermo.domani, false);
  assert.match(palermo.testo, /^No\. Domani, venerdì 15 gennaio, non c'è sciopero a Palermo nel calendario ufficiale\. Se voli: domani c'è sciopero agli aeroporti di Napoli e Milano Linate\./);
  assert.match(dice([napoli], NAPOLI, 'a Napoli').testo, /^Sì\. .*c'è sciopero a Napoli: aerei all'aeroporto di Napoli\.$/);
  assert.match(dice([napoli], null, '').testo, /^Sì\. .*: aerei all'aeroporto di Napoli\.$/, 'in home come gli altri scioperi locali');
  assert.match(dice([napoli, linate], null, '').testo, /^Sì\. .*: aerei agli aeroporti di Napoli e Milano Linate\.$/, 'più aeroporti, una voce sola');
  // Il Ministero segna Malpensa come sciopero locale di Varese: per chi vola da Palermo è uguale. Un bus di Varese invece no.
  const locale = (categoria, settore) => sciopero(categoria, { settore, rilevanza: 'Locale', regione: 'Lombardia', provincia: 'Varese' });
  const varese = [locale('PERSONALE SOC. AGS HANDLING AEROPORTO DI MALPENSA', 'Aereo'), locale('PERSONALE SOC. CTPI', 'Trasporto pubblico locale')];
  assert.match(dice([napoli, ...varese], PALERMO, 'a Palermo').testo, /^No\. .*Se voli: domani c'è sciopero agli aeroporti di Napoli e Milano Malpensa\. Per ora non/);
  assert.match(dice(varese, MILANO, 'a Milano').testo, /^Sì\. .*c'è sciopero a Milano: aerei all'aeroporto di Milano Malpensa\.$/);
  assert.doesNotMatch(rispostaDomani([varese[0]], IERI, { zona: PALERMO, settori: ['treni'], dove: 'a Palermo' }).testo, /Se voli/);
  // Se si fermano gli aerei di tutta Italia, l'aeroporto è già compreso.
  const enav = sciopero('PERSONALE SOC. ENAV');
  const insieme = dice([napoli, enav], PALERMO, 'a Palermo').testo;
  assert.match(insieme, /^Sì\. .*: aerei in tutta Italia\.$/);
  assert.deepEqual(prossimiScioperi([napoli, enav], IERI, {})[0].voci.map((v) => v.testo), ['aerei in tutta Italia']);
  // Quello di casa si nomina sempre. Accanto a una compagnia sola o a un centro di controllo si nomina dappertutto.
  assert.match(dice([napoli, enav], NAPOLI, 'a Napoli').testo, /: aerei all'aeroporto di Napoli; aerei in tutta Italia\.$/);
  for (const altro of [sciopero('PILOTI SOC. EASYJET'), sciopero('PERSONALE SOC. ENAV ACC PADOVA', { modalita: '4 ORE: DALLE 13.00 ALLE 17.00' })]) {
    assert.match(dice([napoli, altro], NAPOLI, 'a Napoli').testo, /: aerei all'aeroporto di Napoli; aerei in tutta Italia\.$/);
    assert.match(dice([napoli, altro], PALERMO, 'a Palermo').testo, /: aerei in tutta Italia\. Se voli: domani c'è sciopero all'aeroporto di Napoli\.$/);
  }
  // Spostato a un giorno in cui si fermano tutti gli aerei: in home si dice lo stesso che domani non c'è più.
  const rinviato = { ...sciopero('PERSONALE SOC. ENAV APT NAPOLI', { inizio: '2027-01-30', fine: '2027-01-30' }), stato: 'differito', inizio_precedente: G };
  const spostato = dice([rinviato, sciopero('PERSONALE SOC. ENAV', { inizio: '2027-01-30', fine: '2027-01-30' })], null, '').testo;
  assert.match(spostato, /Rinviato a sabato 30 gennaio: aerei all'aeroporto di Napoli\. Il prossimo è sabato 30 gennaio: aerei in tutta Italia\.$/);
  // Il giorno stesso: lo si dice anche per oggi, e i prossimi scioperi di Palermo non si contraddicono con la risposta.
  const oggi = rispostaDomani([napoli], G, { zona: PALERMO, dove: 'a Palermo' });
  assert.match(oggi.testo, /^No\. .*Se voli: oggi c'è sciopero all'aeroporto di Napoli\. Per ora non c'è nessun altro sciopero a Palermo in calendario\.$/);
  assert.equal(oggi.oggi, false);
  assert.deepEqual(prossimiScioperi([napoli], G, { zona: PALERMO }), []);
  assert.deepEqual(prossimiScioperi([napoli], G, { zona: NAPOLI })[0].voci.map((v) => v.testo), ["aerei all'aeroporto di Napoli"]);
  // Il prossimo sciopero di tutta Italia non è quello di un aeroporto, se lo stesso giorno ce n'è uno nazionale.
  const [a, b] = [sciopero('PERSONALE SOC. ENAV APT NAPOLI', { inizio: '2027-02-10', fine: '2027-02-10' }), sciopero('PERSONALE SOC. ENAV', { inizio: '2027-02-10', fine: '2027-02-10' })];
  assert.match(rispostaDomani([a, b], IERI).testo, /Il prossimo è mercoledì 10 febbraio: aerei in tutta Italia/);
  assert.equal(mezziDelGiorno([{ ...napoli, finestre: {} }], G), 'aerei');
});

test('«Posso partire?» e «Ora per ora»: un aeroporto di un\'altra città non colora la giornata, ma si dice', () => {
  const napoli = sciopero('PERSONALE SOC. ENAV APT NAPOLI');
  const enav4 = sciopero('PERSONALE SOC. ENAV', { modalita: '4 ORE: DALLE 13.00 ALLE 17.00' });
  const chiedi = (scioperi, luogo, ora) => esitoViaggio({ scioperi, fasce: FASCE, giorno: '2027-01-15', ora, mezzo: 'aereo', luogo, dove: luogo ? `a ${luogo.nome}` : 'in Italia', oggi: '2027-01-10' });
  const palermo = chiedi([napoli], PALERMO, '12:00');
  // Anche dove si vede una riga sola («Tutti i mezzi», WhatsApp) non resta un «nessuno sciopero» e basta.
  assert.deepEqual([palermo.stato, palermo.etichetta, palermo.breve], ['regolare', "Sciopero solo all'aeroporto di Napoli", 'Tutto il giorno']);
  assert.match(palermo.frasi.join(' '), /^C'è sciopero degli aerei all'aeroporto di Napoli, tutto il giorno: se parti da lì o ci arrivi, controlla il tuo volo\. Nessuno sciopero degli aerei a Palermo per venerdì 15 gennaio/);
  const italia = chiedi([napoli], null, '12:00');
  assert.deepEqual([italia.etichetta, italia.breve], ["Sciopero solo all'aeroporto di Napoli", 'Tutto il giorno']);
  assert.match(italia.frasi.join(' '), /^C'è sciopero degli aerei all'aeroporto di Napoli, tutto il giorno: se parti da lì o ci arrivi, scegli quella zona in «Dove»\. Nel resto d'Italia nessuno sciopero degli aerei per venerdì 15 gennaio/);
  assert.doesNotMatch(italia.frasi.join(' '), /Nessuno sciopero degli aerei/, 'non sarebbe vero');
  assert.deepEqual([chiedi([], PALERMO, '12:00').stato, chiedi([], PALERMO, '12:00').breve], ['nessuno', '']);
  assert.deepEqual(palermo.scioperi.map((s) => s.titolo), ["Aerei all'aeroporto di Napoli"], 'con il link allo sciopero');
  assert.equal(chiedi([napoli], NAPOLI, '12:00').stato, 'rischio');
  // Uno sciopero di quattro ore in tutta Italia e uno di un giorno a Napoli: a Palermo la mattina si vola.
  const mattina = chiedi([napoli, enav4], PALERMO, '11:00');
  assert.equal(mattina.stato, 'regolare');
  assert.equal(mattina.breve, "Sciopero dalle 13:00 · in corso all'aeroporto di Napoli");
  assert.equal(chiedi([napoli, enav4], NAPOLI, '11:00').stato, 'rischio');
  // Alla sua ora, nella fascia garantita e fuori: chi vola da Bari a Napoli lo deve sapere sempre, con il link.
  const bari = sciopero('PERSONALE SOC. ENAV APT BARI');
  for (const [r, stato] of [[mattina, 'regolare'], [chiedi([napoli, enav4], PALERMO, '14:00'), 'rischio'], [chiedi([bari, napoli], BARI, '08:00'), 'garantito'], [chiedi([bari, napoli], BARI, '12:00'), 'rischio']]) {
    assert.equal(r.stato, stato);
    assert.match(r.frasi.join(' '), /C'è sciopero anche all'aeroporto di Napoli, tutto il giorno: se parti da lì o ci arrivi, controlla il tuo volo\./, stato);
    assert.ok(r.scioperi.some((s) => s.titolo === "Aerei all'aeroporto di Napoli"), stato);
  }
  assert.doesNotMatch(chiedi([napoli, sciopero('PERSONALE SOC. ENAV')], PALERMO, '12:00').frasi.join(' '), /Napoli/, 'già compreso');
  // Se il testo ufficiale non dice le ore, non si scrive «tutto il giorno».
  const senzaOre = sciopero('PERSONALE SOC. ENAV APT NAPOLI', { modalita: '4 ORE' });
  assert.match(chiedi([senzaOre], PALERMO, '12:00').frasi[0], /^C'è sciopero degli aerei all'aeroporto di Napoli, orari non indicati: /);
  assert.equal(chiedi([senzaOre, enav4], PALERMO, '11:00').breve, "Sciopero dalle 13:00 · orari non indicati all'aeroporto di Napoli");
  const g = (luogo, scioperi = [napoli]) => giornata({ scioperi, fasce: FASCE, giorno: '2027-01-15', mezzo: 'aereo', luogo });
  assert.equal(g(BARI, [napoli, bari]).dopo, "All'aeroporto di Bari. C'è sciopero anche all'aeroporto di Napoli, tutto il giorno.");
  assert.equal(g(PALERMO, [napoli, enav4]).dopo, "C'è sciopero anche all'aeroporto di Napoli, tutto il giorno.");
  assert.equal(g(NAPOLI).dopo, "Solo all'aeroporto di Napoli.");
  assert.deepEqual([g(PALERMO).scioperi.length, g(PALERMO).altrove.length, g(PALERMO).dopo], [0, 1, '']);
});

test('«Posso partire?»: per un volo si dicono gli scioperi degli aerei di tutte le altre zone, anche quelli segnati «Locale»', () => {
  const locale = (categoria, regione, provincia, altro = {}) => sciopero(categoria, { rilevanza: provincia === 'Tutte' ? 'Regionale' : 'Locale', regione, provincia, ...altro });
  const napoli = sciopero('PERSONALE SOC. ENAV APT NAPOLI');
  const malpensa = locale('PERSONALE SOC. AGS HANDLING AEROPORTO DI MALPENSA', 'Lombardia', 'Varese');
  const sicilia = locale('PERSONALE AEROPORTUALE', 'Sicilia', 'Tutte');
  const chiedi = (scioperi, luogo, altro = {}) => esitoViaggio({ scioperi, fasce: FASCE, giorno: '2027-01-15', ora: '12:00', mezzo: 'aereo', luogo, dove: luogo ? `a ${luogo.nome}` : 'in Italia', oggi: '2027-01-10', ...altro });
  const casi = [
    // Il Ministero segna Napoli «Italia» e Malpensa «Locale»: per chi vola è lo stesso.
    [[napoli, malpensa], null, 'Sciopero solo in alcuni aeroporti', 'Agli aeroporti di Napoli e Milano Malpensa'],
    [[napoli, malpensa], PALERMO, 'Sciopero solo in altri aeroporti', 'Agli aeroporti di Napoli e Milano Malpensa'],
    [[malpensa], PALERMO, "Sciopero solo all'aeroporto di Milano Malpensa", 'Tutto il giorno'],
    // Non è un aeroporto solo: resta la zona ufficiale.
    [[napoli, sicilia], null, 'Sciopero solo in alcune zone', "All'aeroporto di Napoli e in Sicilia"],
    [[napoli, sicilia], BARI, 'Sciopero solo in altre zone', "All'aeroporto di Napoli e in Sicilia"],
    [[sicilia], BARI, 'Sciopero solo in Sicilia', 'Tutto il giorno'],
  ];
  for (const [scioperi, luogo, etichetta, breve] of casi) {
    const r = chiedi(scioperi, luogo);
    assert.deepEqual([r.stato, r.etichetta, r.breve], ['regolare', etichetta, breve]);
    assert.equal(r.scioperi.filter((s) => s.altrove).length, scioperi.length, 'tutti con il link, nessuno nel calendario del telefono');
    assert.deepEqual(r.giornata.segmenti, [{ da: 0, a: 1440, stato: 'normale' }]);
    assert.match(r.frasi[1], luogo ? /^Nessuno sciopero degli aerei a / : /^Nel resto d'Italia nessuno sciopero degli aerei per /);
  }
  // Milano è la città di Malpensa: lì è sciopero, e l'altro aeroporto si dice accanto.
  const milano = chiedi([napoli, malpensa], MILANO);
  assert.equal(milano.stato, 'rischio');
  assert.ok(milano.frasi.includes("C'è sciopero anche all'aeroporto di Napoli, tutto il giorno: se parti da lì o ci arrivi, controlla il tuo volo."), milano.frasi.join(' '));
  // Un bus non arriva in un'altra città: lì conta solo il posto scelto.
  const bus = locale('PERSONALE SOC. ANM DI NAPOLI', 'Campania', 'Napoli', { settore: 'Trasporto pubblico locale' });
  assert.deepEqual(chiedi([bus], PALERMO, { mezzo: 'bus-metro' }).giornata.altrove, []);
  assert.equal(chiedi([bus], PALERMO, { mezzo: 'bus-metro' }).stato, 'nessuno');
  const liguria = locale('PERSONALE GRUPPO FS', 'Liguria', 'Tutte', { settore: 'Ferroviario' });
  assert.deepEqual([chiedi([liguria], PALERMO, { mezzo: 'treno' }).stato, chiedi([liguria], null, { mezzo: 'treno' }).etichetta], ['nessuno', 'Sciopero solo in Liguria']);
  // Due scioperi nello stesso aeroporto sono un posto solo; uno sciopero di due aeroporti sono due posti.
  const pulizie = sciopero('APPALTO PULIZIE PRESSO AEROPORTO DI NAPOLI', { modalita: '4 ORE: DALLE 13.00 ALLE 17.00' });
  assert.deepEqual([chiedi([napoli, pulizie], null).etichetta, chiedi([napoli, pulizie], null).breve], ["Sciopero solo all'aeroporto di Napoli", ''], 'con ore diverse non se ne scrive nessuna');
  assert.equal(chiedi([sciopero('PERSONALE SOC. ADR SECURITY AEROPORTI DI ROMA (FIUMICINO E CIAMPINO)')], null).etichetta, 'Sciopero solo in alcuni aeroporti');
});

test('pagina del mese: gli aeroporti si dicono a parte e non fanno un giorno «in tutta Italia»', () => {
  const lista = scioperiDelMese([
    sciopero('PERSONALE SOC. ENAV'),
    sciopero('PERSONALE SOC. ENAV APT NAPOLI', { inizio: '2027-01-20', fine: '2027-01-20' }),
    sciopero('PERSONALE SOC. ADR SECURITY AEROPORTI DI ROMA (FIUMICINO E CIAMPINO)', { inizio: '2027-01-21', fine: '2027-01-21' }),
    sciopero('PERSONALE SOC. ANM DI NAPOLI', { inizio: '2027-01-22', fine: '2027-01-22', settore: 'Trasporto pubblico locale', regione: 'Campania', provincia: 'Napoli', rilevanza: 'Locale' }),
  ], '2027-01');
  assert.deepEqual(riassuntoMese(lista, '2027-01', '2027-01-10').slice(0, 4), [
    'A gennaio 2027 il calendario ufficiale ha 4 scioperi dei trasporti.',
    'In tutta Italia: venerdì 15 (aerei).',
    'Scioperi locali o regionali: Napoli.',
    'Scioperi di singoli aeroporti: Napoli, Roma Ciampino e Roma Fiumicino.',
  ]);
  assert.match(descrizioneMese(lista, '2027-01'), /in tutta Italia venerdì 15 \(aerei\); 3 scioperi locali/);
});

test('ogni stato di un giorno ha il suo segno nel foglio di stile, sulla linea e accanto al giorno', () => {
  const stile = readFileSync(new URL('../src/stile.css', import.meta.url), 'utf8');
  // «Nessuno sciopero» è il cerchio grigio di base.
  const stati = Object.keys(STATI_GIORNO).filter((x) => x !== 'nessuno');
  for (const segno of stati.flatMap((x) => [`.l-${x} `, `.g-${x} `])) assert.ok(stile.includes(segno), segno);
});

test('un aeroporto solo si dice allo stesso modo, comunque lo registri il Ministero: risposta, linea, elenco e avvisi ai motori', () => {
  const [G, IERI, PRIMA] = ['2027-01-15', '2027-01-14', '2027-01-02'];
  // Il testo vero è del 15 gennaio e del 19 febbraio 2027, segnato «Sicilia»; altri sono segnati «Italia» o «Locale».
  const modi = [{}, { rilevanza: 'Regionale', regione: 'Sicilia' }, { rilevanza: 'Locale', regione: 'Sicilia', provincia: 'Palermo' }];
  const viste = modi.map((dati) => {
    const s = { ...sciopero('PERSONALE SERVIZI DI VIGILANZA E SICUREZZA SOC. SECURPOL PRESSO AEROPORTO FALCONE-BORSELLINO DI PALRMO', dati), id: 'x', slug: 's-x' };
    const elenchi = (oggi, zona) => costruisciElenchi([s], oggi, { zona, giorniAvanti: 60, dettaglio: 7 });
    const giorno = (e) => e.sezioni.flatMap((x) => x.giorni).find((g) => g.giorno === G) || null;
    const quanti = (g) => g && [g.stato, g.principali.length, g.brevi.length];
    const pagina = pagineDiZona().find((p) => p.percorso === '/citta/milano/');
    return {
      risposta: rispostaDomani([s], IERI, { zona: MILANO, dove: 'a Milano' }).testo,
      linea: elenchi(IERI, MILANO).linea.fermate[1].stato,
      vicino: quanti(giorno(elenchi(IERI, MILANO))),
      lontano: quanti(giorno(elenchi(PRIMA, MILANO))),
      casa: quanti(giorno(elenchi(PRIMA, PALERMO))),
      motori: firmaZona([s], PRIMA, pagina) !== firmaZona([], PRIMA, pagina),
      modificata: ultimaModificaZona([s], new Map([['x', '2027-01-01T10:00:00.000Z']]), PRIMA, new Date('2027-01-02T12:00:00Z'), pagina),
    };
  });
  assert.match(viste[0].risposta, /^No\. .*non c'è sciopero a Milano nel calendario ufficiale\. Se voli: domani c'è sciopero all'aeroporto di Palermo\./);
  assert.deepEqual({ ...viste[0], risposta: '' }, {
    risposta: '', linea: 'aeroporto', vicino: ['aeroporto', 1, 0], lontano: ['aeroporto', 0, 1], casa: ['sciopero', 1, 0], motori: true, modificata: '2027-01-01T10:00:00.000Z',
  });
  for (const v of viste.slice(1)) assert.deepEqual(v, viste[0]);
});

test('chi in aeroporto lavora solo con le merci non ferma chi vola: si mostra come il settore merci', () => {
  // Testi veri, 2014-2026. Con i bagagli, altre società o una compagnia accanto resta uno sciopero degli aerei.
  const merci = ['PERSONALE ADDETTO ALLO SCARICO E CARICO MERCI SOC. GDA HANDLING AEROPORTO DI BRESCIA MONTICHIARI', 'PERSONALE SOC. ALHA ADDETTO AL MAGAZZINO MERCI AEROPORTO DI MALPENSA',
    'PERSONALE SOC. SAVE CARGO C/O AEROPORTO DI VENEZIA TESSERA', 'FERMO CARICO E SCARICO MERCI SOC. SAVE CARGO DI VENEZIA', 'PERSONALE NAVIGANTE TECNICO DELLA SOC. POSTE AIR CARGO'];
  const altri = ['PERSONALE SOC. GDA HANDLING AEROPORTO DI BRESCIA MONTICHIARI', 'PERSONALE DI TERRA DELLA COMPAGNIA EMIRATES E DELLA SOC. CARGO PLUS',
    "PERSONALE APPALTI DELLA SOC. CFT LOGISTICA COOPERATIVA FACCHINAGGIO OPERANTE NELL'APPALTO BHS, CARICO E SCARICO BAGAGLI, PULIZIE AEROMOBILI E CARGO AEROPORTO DI PISA",
    'PERSONALE SOC. SAVE CARGO E ADDETTI DI SCALO AEROPORTO DI VENEZIA', 'PERSONALE SOC. ENAV'];
  assert.deepEqual([merci.filter((t) => soloMerci(t, 'aerei')), altri.filter((t) => soloMerci(t, 'aerei')), soloMerci(merci[0], 'treni')], [merci, [], false]);
  const locale = (categoria) => sciopero(categoria, { rilevanza: 'Locale', regione: 'Lombardia', provincia: 'Brescia' });
  const gda = locale(merci[0]), BRESCIA = citta('Brescia', 'Lombardia');
  assert.deepEqual([gda, locale(altri[0])].map(perPasseggeri), [false, true]);
  // A Brescia e nella pagina degli aerei resta nell'elenco, tra quelli che di norma non fermano chi viaggia; nelle altre città non serve.
  const giorno = (zona, settori = null) => costruisciElenchi([gda], '2027-01-14', { zona, settori, giorniAvanti: 60, dettaglio: 7 }).sezioni[1].giorni[0];
  assert.deepEqual([giorno(BRESCIA), giorno(PALERMO), giorno(null, ['aerei'])].map((g) => [g.stato, g.principali.length, g.altri.length]), [['nessuno', 0, 1], ['nessuno', 0, 0], ['nessuno', 0, 1]]);
  // Segnato «Italia»: a Milano, l'aeroporto di casa, si vede; altrove si rimanda alle pagine dei mesi. L'assistente non dice «se voli».
  const alha = sciopero(merci[1]);
  const lontano = (zona) => costruisciElenchi([alha], '2027-01-02', { zona, giorniAvanti: 60, dettaglio: 7 }).sezioni.find((x) => x.id === 'prossimi');
  assert.deepEqual([MILANO, PALERMO].map(lontano).map((x) => [x.giorni.flatMap((g) => g.altri).length, x.tralasciati]), [[1, 0], [0, 1]]);
  const chiesto = creaAssistente({ scioperi: [alha], base: baseDiProva() }).rispondi("c'è sciopero degli aerei a Palermo il 15 gennaio?", { oggi: '2027-01-10' });
  assert.equal(chiesto.elenco.length, 1);
  assert.doesNotMatch(chiesto.aggiunte.join(' '), /Se voli/);
  assert.ok(schedaModello(gda, '2027-01-14').etichette.some((x) => x.testo === 'Merci: di norma non ferma i passeggeri'));
  for (const zona of [BRESCIA, PALERMO]) assert.doesNotMatch(rispostaDomani([gda], '2027-01-14', { zona, dove: `a ${zona.nome}` }).testo, /^Sì|Se voli/);
  for (const luogo of [BRESCIA, PALERMO, null]) {
    const r = esitoViaggio({ scioperi: [gda], fasce: FASCE, giorno: '2027-01-15', ora: '12:00', mezzo: 'aereo', luogo, dove: luogo ? `a ${luogo.nome}` : 'in Italia', oggi: '2027-01-10' });
    assert.deepEqual([r.stato, r.giornata.altrove.length, r.scioperi.length], ['nessuno', 0, 0]);
    // Nel calendario ufficiale lo sciopero c'è: dove riguarda non si scrive che non ce n'è nessuno.
    assert.match(r.frasi[0], luogo === PALERMO ? /^Nessuno sciopero degli aerei a Palermo per / : /^Per chi viaggia, nessuno sciopero degli aerei (?:a Brescia|in Italia) per venerdì 15 gennaio nel calendario ufficiale\.$/);
  }
  // Nella sua pagina niente «Ora per ora», diritti dei passeggeri o alternative al volo.
  const s = { ...normalizza({ id: '9998', inizio: '2026-11-20', fine: '2026-11-20', settore: 'Aereo', rilevanza: 'Locale', regione: 'Lombardia', provincia: 'Brescia', sindacati: 'USB', categoria: merci[0], modalita: '24 ORE: DALLE 00.00 ALLE 23.59', note: '', proclamazione: '2026-11-01', ricezione: '2026-11-01' }), stato: 'confermato', slug: 'gda', storia: [], visto_prima: '2026-11-01T10:00:00.000Z' };
  const pagina = (categoria) => {
    const archivio = archivioDiProva();
    const x = { ...s, categoria };
    archivio.scioperi = [...archivio.scioperi, x];
    return paginaSciopero(creaContesto({ archivio, stato: {}, oggi: '2026-11-11', sito: configSito, aff: { airhelp: null, flixbus: null, noleggio: null, pubblicita: false, adsense: null }, versione: 'prova' }), x);
  };
  const [solo, tutti] = [pagina(merci[0]), pagina(altri[0])];
  for (const pezzo of ['<figure class="giornata"', 'id="adesso', 'diritti']) assert.deepEqual([solo.includes(pezzo), tutti.includes(pezzo)], [false, true], pezzo);
});

// Riga vera della Commissione di garanzia: sta nel settore «Aereo», ma chi lavora negli aeroporti non sciopera.
const VIGILANZA = { inizio: '2026-12-31', fine: '2027-01-01', rilevanza: 'Regionale', regione: 'Lombardia', modalita: 'dalle ore 15.00 del 31/12/2026 alle ore 15.00 del 1/01/2027', note: 'ESCLUSO I LAVORATORI OPERANTI PRESSO GLI SCALI AEROPORTUALI E PRESSO LE STRUTTURE SANITARIE' };

test('pagina di un settore: chi di quel settore porta solo il nome non fa dire «c\'è sciopero degli aerei»', async () => {
  const vigilanza = sciopero('ISTITUTI DI VIGILANZA PRIVATA E SERVIZI SICUREZZA', VIGILANZA), enav = sciopero('PERSONALE SOC. ENAV');
  const merci = sciopero('PERSONALE ADDETTO ALLO SCARICO E CARICO MERCI SOC. GDA HANDLING AEROPORTO DI BRESCIA MONTICHIARI', { inizio: '2026-12-31', fine: '2026-12-31', rilevanza: 'Locale', regione: 'Lombardia', provincia: 'Brescia' });
  const AEREI = { settori: ['aerei'], dove: 'degli aerei' }, IERI = '2026-12-30';
  for (const s of [vigilanza, merci]) {
    const r = rispostaDomani([s, enav], IERI, AEREI);
    assert.deepEqual([r.domani, r.testo], [false, "No. Domani, giovedì 31 dicembre, non c'è sciopero degli aerei per chi viaggia nel calendario ufficiale. Il prossimo è venerdì 15 gennaio: aerei in tutta Italia."]);
    // Resta nell'elenco del suo giorno, tra quelli che di norma non fermano chi viaggia.
    const { sezioni, linea } = costruisciElenchi([s, enav], IERI, { settori: ['aerei'], giorniAvanti: 400, dettaglio: 60 });
    const g = sezioni[1].giorni[0];
    assert.deepEqual([g.stato, g.principali.length, g.altri.length, linea.fermate[1].stato], ['nessuno', 0, 1, 'nessuno']);
    assert.deepEqual(prossimiScioperi([s, enav], IERI, AEREI).map((x) => x.giorno), ['2027-01-15']);
  }
  // Le pagine delle merci, dei servizi in appalto e degli scioperi generali parlano proprio di quelli: lì contano come prima.
  for (const [settore, slug, categoria] of [['Trasporto merci', 'merci', 'PERSONALE SOC. CFT'], ['Appalti ferroviari', 'servizi-ferroviari', 'PERSONALE SOC. DUSSMANN'],
    ['Generale', 'generale', 'SCIOPERO GENERALE CATEGORIE PUBBLICHE E PRIVATE ESCLUSO SETTORE TRASPORTI'], ['Circolazione e sicurezza stradale', 'autostrade', 'PERSONALE AUTOSTRADE PER L\'ITALIA']]) {
    const s = sciopero(categoria, { inizio: '2026-12-31', fine: '2026-12-31', settore });
    assert.equal(rispostaDomani([s], IERI, { settori: [slug] }).domani, true, slug);
  }
  // Il sito del 30 dicembre: titolo della pagina, guida e calendario per il telefono.
  const radice = cartellaDiProva('vigilanza'), uscita = join(radice, 'public');
  const archivio = archivioDiProva();
  const riga = { id: 'c384009', slug: 'vigilanza-lombardia', ...normalizza({ id: 'c384009', settore: 'Aereo', provincia: 'Tutte', fonte: 'cgsse', sindacati: 'Cisal Sinalv', categoria: 'ISTITUTI DI VIGILANZA PRIVATA E SERVIZI SICUREZZA', proclamazione: '2026-12-17', ricezione: null, ...VIGILANZA }), stato: 'confermato', storia: [], visto_prima: '2026-12-17T10:00:00.000Z', modificato_il: '2026-12-17T10:00:00.000Z', sequence: 0 };
  writeFileSync(join(radice, 'scioperi.json'), JSON.stringify({ ...archivio, scioperi: [...archivio.scioperi, riga] }));
  await build({ dataDir: radice, uscita, oggi: IERI, immagini: false, log: () => {}, ambiente: {} });
  const leggi = (p) => readFileSync(join(uscita, p), 'utf8');
  const pagina = leggi('settore/aerei/index.html');
  assert.doesNotMatch(/<title>([^<]*)/.exec(pagina)[1], /domani \(/);
  assert.match(testoDi(pagina), /Domani, giovedì 31 dicembre, non c'è sciopero degli aerei per chi viaggia nel calendario ufficiale\./);
  assert.match(pagina, /href="\/sciopero\/vigilanza-lombardia\/"/);
  assert.doesNotMatch(leggi('guide/sciopero-aerei/index.html'), /vigilanza-lombardia/);
  assert.deepEqual(['italia', 'settore-aerei', 'regione-lombardia'].map((x) => leggi(`ics/${x}.ics`).includes('vigilanza-lombardia')), [true, false, false]);
});

test('uno sciopero che non tocca chi viaggia non fa scrivere che il calendario ufficiale è vuoto', () => {
  // Righe vere: merci a Firenze il 28 dicembre 2026, vigilanza in Lombardia (esclusi gli aeroporti) il 31.
  const merci = sciopero('PERSONALE SOC. CFT', { inizio: '2026-12-28', fine: '2026-12-28', settore: 'Trasporto merci', rilevanza: 'Locale', regione: 'Toscana', provincia: 'Firenze' });
  const vigilanza = sciopero('ISTITUTI DI VIGILANZA PRIVATA E SERVIZI SICUREZZA', VIGILANZA);
  const dice = (oggi, zona, dove) => rispostaDomani([merci, vigilanza], oggi, { zona, dove }).testo;
  assert.match(dice('2026-12-27', null, ''), /^No\. Domani, lunedì 28 dicembre, non c'è sciopero per chi viaggia nel calendario ufficiale\. Per ora non c'è nessun altro sciopero per chi viaggia in calendario\.$/);
  assert.match(dice('2026-12-27', citta('Firenze', 'Toscana'), 'a Firenze'), /non c'è sciopero a Firenze per chi viaggia nel calendario ufficiale\. Per ora non c'è nessun altro sciopero a Firenze in calendario\.$/);
  assert.match(dice('2026-12-30', MILANO, 'a Milano'), /^No\. Domani, giovedì 31 dicembre, non c'è sciopero a Milano per chi viaggia nel calendario ufficiale\./);
  // Dove quel giorno non c'è proprio niente la frase resta quella di sempre.
  assert.match(dice('2026-12-27', PALERMO, 'a Palermo'), /non c'è sciopero a Palermo nel calendario ufficiale\./);
  assert.match(dice('2026-12-25', null, ''), /^No\. Domani, sabato 26 dicembre, non c'è sciopero nel calendario ufficiale\./);
  const volo = (luogo, dove, lingua = 'it') => esitoViaggio({ scioperi: [merci, vigilanza], fasce: FASCE, giorno: '2026-12-31', ora: '12:00', mezzo: 'aereo', luogo, dove, oggi: '2026-12-24', lingua });
  assert.match(volo(null, 'in Italia').frasi[0], /^Per chi viaggia, nessuno sciopero degli aerei in Italia per giovedì 31 dicembre nel calendario ufficiale\.$/);
  assert.match(volo(MILANO, 'a Milano').frasi[0], /^Per chi viaggia, nessuno sciopero degli aerei a Milano /);
  assert.match(volo(PALERMO, 'a Palermo').frasi[0], /^Nessuno sciopero degli aerei a Palermo /);
  assert.match(volo(null, 'in Italy', 'en').frasi[0], /^For travellers, no air strike in Italy /);
});

test('widget di una città: gli aeroporti di altre città non sono scioperi di lì e non tolgono posto agli altri', () => {
  const ctx = (oggi) => creaContesto({ archivio: archivioDiProva(), stato: {}, oggi, sito: configSito, aff: { airhelp: null, flixbus: null, noleggio: null, pubblicita: false, adsense: null }, versione: 'prova' });
  const righe = (nome, regione, oggi = '2027-01-10') => [...paginaWidget(ctx(oggi), { slug: nome.toLowerCase(), nome, provincia: nome, regione }).matchAll(/rel="noopener">([^<]*)<\/a><br>/g)].map((m) => m[1].replace(/&#39;/g, "'"));
  assert.ok(righe('Napoli', 'Campania').includes("Aerei all'aeroporto di Napoli"));
  const palermo = righe('Palermo', 'Sicilia');
  assert.ok(palermo.includes('Aerei in tutta Italia'));
  assert.deepEqual(palermo.filter((x) => /aeroport/.test(x)), []);
  // Trenta giorni senza niente per la città: non si dice che il calendario è vuoto.
  assert.match(paginaWidget(ctx('2028-08-01'), { slug: 'palermo', nome: 'Palermo', provincia: 'Palermo', regione: 'Sicilia' }), /Nessuno sciopero a Palermo per chi viaggia nei prossimi 30 giorni \(fino a giovedì 31 agosto\)/);
});

test('assistente: gli aeroporti di altre città non nascondono uno sciopero revocato che la risposta dice di guardare', () => {
  const altri = ['NAPOLI', 'BARI', 'GENOVA', 'PISA', 'TORINO', 'CATANIA', 'OLBIA'].map((x) => sciopero(`PERSONALE SOC. ENAV APT ${x}`));
  const revocato = { ...sciopero('PERSONALE SOC. X', { settore: 'Ferroviario', rilevanza: 'Regionale', regione: 'Sicilia' }), stato: 'revocato' };
  const r = creaAssistente({ scioperi: [...altri, revocato], base: baseDiProva() }).rispondi("c'è sciopero a Palermo il 15 gennaio?", { oggi: '2027-01-10' });
  assert.match(r.aggiunte.join(' '), /è stato revocato o rinviato \(vedi sotto\)/);
  assert.ok(r.elenco.some((x) => x.stato === 'revocato'), r.elenco.map((x) => x.titolo).join('; '));
  assert.match(r.aggiunte.join(' '), /Se voli: c'è sciopero in diversi aeroporti\..*Ce ne sono altri 2: li trovi nella pagina collegata\./);
});

test('assistente: «posso volare da Palermo?» non conta lo sciopero di Napoli, ma lo dice e lo elenca', () => {
  const napoli = sciopero('PERSONALE SOC. ENAV APT NAPOLI'), enav = sciopero('PERSONALE SOC. ENAV');
  const chiedi = (scioperi, domanda) => creaAssistente({ scioperi, base: baseDiProva() }).rispondi(domanda, { oggi: '2027-01-10' });
  const palermo = chiedi([napoli], "c'è sciopero degli aerei a Palermo il 15 gennaio?");
  assert.match(palermo.testo, /non risultano scioperi/);
  assert.match(palermo.aggiunte.join(' '), /Se voli: c'è sciopero all'aeroporto di Napoli\./);
  assert.deepEqual(palermo.elenco.map((x) => x.titolo), ["Aerei all'aeroporto di Napoli"]);
  assert.match(chiedi([napoli], "c'è sciopero degli aerei a Napoli il 15 gennaio?").testo, /risulta 1 sciopero/);
  assert.match(chiedi([napoli], "c'è sciopero degli aerei il 15 gennaio?").testo, /risulta 1 sciopero/, 'senza un luogo conta come gli altri');
  assert.doesNotMatch(chiedi([napoli, enav], "c'è sciopero degli aerei a Palermo il 15 gennaio?").aggiunte.join(' '), /Se voli/, 'compreso in quello di tutti gli aerei');
  // Anche un aeroporto che il Ministero segna come sciopero locale: nella risposta e nell'elenco, con il link.
  const malpensa = sciopero('PERSONALE SOC. AGS HANDLING AEROPORTO DI MALPENSA', { rilevanza: 'Locale', regione: 'Lombardia', provincia: 'Varese' });
  const due = chiedi([napoli, malpensa], "c'è sciopero degli aerei a Palermo il 15 gennaio?");
  assert.match(due.aggiunte.join(' '), /Se voli: c'è sciopero agli aeroporti di Napoli e Milano Malpensa\./);
  assert.equal(due.elenco.length, 2);
  assert.doesNotMatch(chiedi([malpensa], "c'è sciopero dei treni a Palermo il 15 gennaio?").aggiunte.join(' '), /Se voli/);
  // Senza una data si guardano due mesi: quello di tutti gli aerei di un altro giorno non lo copre.
  const dopo = sciopero('PERSONALE SOC. ENAV', { inizio: '2027-02-10', fine: '2027-02-10' });
  assert.match(chiedi([napoli, dopo], 'sciopero aerei a Palermo').aggiunte.join(' '), /Se voli: c'è sciopero all'aeroporto di Napoli\./);
  // «Il prossimo» di Palermo non è quello di Napoli.
  assert.doesNotMatch(chiedi([napoli], "c'è sciopero a Palermo domani?").aggiunte.join(' '), /prossimo in calendario/);
});

test('la provincia ufficiale non è quella dell\'aeroporto nominato: la pagina segue l\'aeroporto del titolo', () => {
  // Riga vera del 2024: provincia di Verona, ma lo scalo è quello di Venezia.
  const s = { ...normalizza({ id: '9999', inizio: '2026-11-20', fine: '2026-11-20', settore: 'Aereo', rilevanza: 'Locale', regione: 'Veneto', provincia: 'Verona', sindacati: 'USB', categoria: 'PERSONALE SOC. GH VENEZIA AEROPORTO DI VENEZIA TESSERA', modalita: '24 ORE', note: '', proclamazione: '2026-11-01', ricezione: '2026-11-01' }), stato: 'confermato', slug: 'prova-venezia', storia: [], visto_prima: '2026-11-01T10:00:00.000Z' };
  const archivio = archivioDiProva();
  archivio.scioperi = [...archivio.scioperi, s];
  const ctx = creaContesto({ archivio, stato: {}, oggi: '2026-11-11', sito: configSito, aff: { airhelp: null, flixbus: null, noleggio: null, pubblicita: false, adsense: null }, versione: 'prova' });
  const html = paginaSciopero(ctx, s);
  assert.match(html, /<h1>Sciopero aerei all&#39;aeroporto di Venezia, venerdì 20 novembre 2026<\/h1>/);
  assert.match(html, /<option value="c:venezia"[^>]* selected/, '«Posso partire?» parte da Venezia');
  assert.match(html, /<figure class="giornata"/, 'e «Ora per ora» ha la sua barra');
  assert.match(html, /<a href="\/citta\/venezia\/">Venezia<\/a>/);
  assert.ok(html.includes('citta-venezia') && !html.includes('citta-verona'), 'il calendario da seguire è quello di Venezia');
  const c = ctx.compattiPerId.get('9999');
  assert.deepEqual([citta('Venezia', 'Veneto'), citta('Verona', 'Veneto')].map((z) => statoGiorno([c].filter((x) => toccaZona(x, z)), '2026-11-20', z)), ['sciopero', 'aeroporto'], 'a Verona si vede, ma non è uno sciopero a Verona');
});

test('build: la pagina dello sciopero parla del suo aeroporto, e quella degli aerei li confronta', async () => {
  const { uscita } = await buildDiProva();
  const leggi = (p) => readFileSync(join(uscita, p, 'index.html'), 'utf8');
  const napoli = leggi('sciopero/2027-01-15-aerei-nazionale-enav-napoli');
  assert.match(napoli, /<h1>Sciopero aerei all&#39;aeroporto di Napoli, venerdì 15 gennaio 2027<\/h1>/);
  assert.match(testoDi(napoli), /Zona ufficiale Italia per il Ministero, ma il testo nomina solo l'aeroporto di Napoli\./);
  assert.match(testoDi(napoli), /Aeroporto di Napoli : \d+ scioperi annunciati dal 2014/);
  assert.match(napoli, /<option value="c:napoli"[^>]* selected/, '«Posso partire?» parte dalla città dell\'aeroporto');
  assert.match(testoDi(napoli), /Solo all'aeroporto di Napoli\./);
  const evento = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(napoli)[1]);
  assert.deepEqual([evento.location.name, evento.location.address.addressLocality, evento.location.address.addressRegion], ['Aeroporto di Napoli', 'Napoli', 'Campania']);
  const nazionale = leggi('sciopero/2027-01-15-aerei-nazionale-enav');
  assert.doesNotMatch(testoDi(nazionale), /il testo nomina solo/);
  const st = creaStorico({ storicoCsv: readFileSync(new URL('../data/storico.csv', import.meta.url), 'utf8'), revocheCsv: readFileSync(new URL('../data/revoche.csv', import.meta.url), 'utf8'), aziende: JSON.parse(readFileSync(new URL('../data/aziende_storico.json', import.meta.url), 'utf8')).aziende, oggi: '2026-11-10' });
  const aerei = testoDi(leggi('settore/aerei'));
  const linate = conta(st.conEsito.filter((r) => r.aeroporti.includes('Milano Linate')));
  assert.ok(linate.annunciati > 200 && aerei.includes(`Milano Linate ${linate.annunciati} ${linate.fatti} ${linate.quotaRitirati}`), 'i numeri della tabella vengono dallo storico');
  assert.match(aerei, /è successo a \d+ scioperi aerei nazionali su 100/);
  assert.match(testoDi(leggi('citta/milano')), /Agli aeroporti Aeroporto di Milano Linate : \d+ scioperi annunciati.*Aeroporto di Milano Malpensa : \d+ scioperi/);
  assert.doesNotMatch(testoDi(leggi('citta/aosta')), /All'aeroporto/);
  // Nel calendario per il telefono l'aeroporto di Napoli sta a Napoli, in Campania e in quello degli aerei, non a Palermo.
  const conNapoli = (nome) => readFileSync(join(uscita, 'ics', `${nome}.ics`), 'utf8').includes('2027-01-15-aerei-nazionale-enav-napoli');
  assert.deepEqual(['citta-napoli', 'regione-campania', 'settore-aerei', 'italia', 'citta-palermo', 'regione-sicilia'].map(conNapoli), [true, true, true, true, false, false]);
});
