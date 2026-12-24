// Lo storico degli scioperi: i conti, i due file veri di data/, l'aggiornamento giornaliero contro due fonti finte e le
// parti delle pagine che lo usano. La regola è una sola: meglio nessun numero che un numero sbagliato.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  leggiCsv, scriviCsv, validaStorico, validaRevoche, preparaAziende, aziendeDi, quota, conta, creaStorico, oreDi, perAnno, perGiorno, perMese,
  perDurata, perAzienda, anticipoAnnuncio, conAnticipo, giorniConSciopero, contoAllaRovescia, revochePrimaDi, seguitiDaUnoUguale,
  COLONNE_STORICO, COLONNE_REVOCHE, MINIMO_QUOTA, ANTICIPI_CORTI,
} from '../scripts/lib/storico.mjs';
import { esitoDi, rigaStorico, inOrdine, sostituisciPeriodo, storicoDalMinistero, revocheDallaCommissione, GIORNI_MIT } from '../scripts/lib/storico-fonti.mjs';
import { aggiornaStorico } from '../scripts/aggiorna-storico.mjs';
import { scarica } from '../scripts/aggiorna.mjs';
import { avviaFonteFinta } from '../scripts/fonte-finta.mjs';
import { urlCalendarioMit, MIT_CALENDARIO } from '../scripts/lib/mit.mjs';
import { analizzaDettaglio } from '../scripts/lib/cgsse.mjs';
import { aggiungiGiorni } from '../scripts/lib/date.mjs';
import { barraQuota, centoCartelli } from '../scripts/lib/grafici.mjs';
import { htmlSiFara } from '../scripts/lib/storico-sezioni.mjs';
import { REGIONI } from '../scripts/lib/luoghi.mjs';
import { build } from '../scripts/build.mjs';
import { buildDiProva } from './costruisci.mjs';

const leggi = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const AZIENDE = JSON.parse(leggi('../data/aziende_storico.json')).aziende;
const VERI = { storicoCsv: leggi('../data/storico.csv'), revocheCsv: leggi('../data/revoche.csv'), aziende: AZIENDE };

let fonte, cartella;
before(async () => { fonte = await avviaFonteFinta(0); cartella = mkdtempSync(join(tmpdir(), 'fermitutti-storico-')); });
after(() => { fonte.server.close(); rmSync(cartella, { recursive: true, force: true }); });

const riga = (inizio, esito = 'fatto', altro = {}) => ({
  inizio, fine: inizio, esito, settore: 'Trasporto pubblico locale', rilevanza: 'Locale', regione: 'Campania', provincia: 'Napoli',
  sindacati: 'OSR PROVA', categoria: 'PERSONALE SOC. ANM DI NAPOLI', modalita: '4 ORE: DALLE 09.00 ALLE 13.00', proclamazione: '', ...altro,
});
const revoca = (codice, inizio, esito = 'fatto', giorno = '', altro = {}) => ({ codice: String(codice), inizio, settore: 'Trasporto pubblico locale', generale: '', esito, revoca: giorno, ...altro });
const crea = (righe, revoche = [revoca(1, '2025-01-10')], oggi = '2026-12-01') => creaStorico({
  storicoCsv: scriviCsv(COLONNE_STORICO, inOrdine(righe)), revocheCsv: scriviCsv(COLONNE_REVOCHE, revoche), aziende: AZIENDE, oggi, minimi: { storico: 1, revoche: 1 },
});

// ---------------------------------------------------------------------------------------------------------------
// File e controlli

test('CSV: virgole, virgolette e righe a capo nei campi tornano uguali', () => {
  const colonne = ['a', 'b'];
  const righe = [{ a: 'uno, due', b: 'dice «"ciao"»' }, { a: 'riga\nspezzata', b: '' }];
  assert.deepEqual(leggiCsv(scriviCsv(colonne, righe)), righe);
  assert.deepEqual(leggiCsv(`${String.fromCharCode(0xfeff)}a,b\r\n1,2\r\n`), [{ a: '1', b: '2' }], 'BOM e a capo di Windows');
  assert.deepEqual(leggiCsv(''), []);
  assert.throws(() => leggiCsv('a,b\n1\n'), /riga con 1 campi invece di 2/);
});

test('i due file veri sono validi, in ordine e senza niente nel futuro', () => {
  const st = creaStorico(VERI);
  assert.ok(st.righe.length > 8000 && st.revoche.length > 1000);
  assert.equal(st.dal.slice(0, 4), '2014');
  assert.equal(st.righe.length, st.conEsito.length + st.inAttesa);
  assert.ok(st.inAttesa < 60, 'quasi tutti hanno un esito');
  // Lo stesso file riscritto è identico: l'aggiornamento giornaliero cambia solo le righe nuove.
  assert.equal(scriviCsv(COLONNE_STORICO, inOrdine(leggiCsv(VERI.storicoCsv))), VERI.storicoCsv);
  // Qualche revoca la Commissione l'ha registrata a sciopero passato: sono poche, e contano come arrivate all'ultimo.
  const tardi = st.revoche.filter((r) => r.giorni !== null && r.giorni < 0);
  assert.ok(tardi.length <= st.revoche.length / 100, `${tardi.length} revoche dopo lo sciopero`);
  const ultima = contoAllaRovescia(st.revoche).tappe.at(-1);
  assert.ok(ultima.confermati - ultima.fatti >= tardi.length);
});

test('una riga strana ferma tutto: date, esiti, settori e testo con del codice', () => {
  const ok = [riga('2026-01-10')];
  assert.doesNotThrow(() => validaStorico(ok, { minimo: 1 }));
  assert.throws(() => validaStorico(ok), /solo 1 righe/);
  assert.throws(() => validaStorico([riga('2026-02-30')], { minimo: 1 }), /date non valide/);
  assert.throws(() => validaStorico([{ ...riga('2026-01-10'), fine: '2026-01-09' }], { minimo: 1 }), /date non valide/);
  assert.throws(() => validaStorico([riga('2026-01-10', 'boh')], { minimo: 1 }), /esito sconosciuto/);
  assert.throws(() => validaStorico([riga('2026-01-10', 'fatto', { settore: 'Astronavi' })], { minimo: 1 }), /settore sconosciuto/);
  assert.throws(() => validaStorico([riga('2026-01-10', 'fatto', { categoria: '<img src=x>' })], { minimo: 1 }), /caratteri non ammessi/);
  assert.throws(() => validaStorico([riga('2026-01-10'), riga('2026-01-09')], { minimo: 1 }), /non in ordine/);
  assert.throws(() => validaRevoche([revoca(1, '2026-01-10'), revoca(1, '2026-01-11')], { minimo: 1 }), /ripetuto/);
  assert.throws(() => validaRevoche([revoca(1, '2026-01-10', 'fatto', '2026-01-08')], { minimo: 1 }), /data di revoca/);
});

test('le aziende si riconoscono dal testo ufficiale, ognuna nella sua zona', () => {
  const elenco = preparaAziende(AZIENDE);
  const chi = (categoria, settore, regione) => aziendeDi({ categoria, settore, regione }, elenco);
  assert.deepEqual(chi('PERSONALE SOC. ANM DI NAPOLI', 'bus-metro', 'Campania'), ['ANM']);
  assert.deepEqual(chi('PERSONALE SOC. ANM DI NAPOLI', 'bus-metro', 'Veneto'), [], 'mai un\'azienda fuori dalla sua regione');
  assert.deepEqual(chi('PERSONALE SETTORE PLANETARIO', 'bus-metro', 'Campania'), []);
  assert.throws(() => preparaAziende([{ nome: 'X', cerca: 'X' }, { nome: 'X', cerca: 'Y' }]), /ripetuta/);
  assert.throws(() => preparaAziende([{ nome: 'X', cerca: 'X', regioni: ['Atlantide'] }]), /regione sconosciuta/);
});

// ---------------------------------------------------------------------------------------------------------------
// I conti

test('percentuali intere: mai 100 se ne manca uno, mai 0 se ce n\'è uno', () => {
  assert.equal(quota(0, 0), null);
  assert.equal(quota(999, 1000), 99);
  assert.equal(quota(1, 1000), 1);
  assert.equal(quota(1000, 1000), 100);
  assert.equal(quota(1, 3), 33);
});

test('gli scioperi senza esito non contano né tra i fatti né tra i ritirati', () => {
  const c = conta([riga('2026-01-01'), riga('2026-01-02', 'ritirato'), riga('2026-01-03', 'in attesa')]);
  assert.deepEqual(c, { annunciati: 2, fatti: 1, ritirati: 1, quotaRitirati: 50, quotaFatti: 50 });
});

test('solo gli scioperi prima di oggi: la build con OGGI è ripetibile', () => {
  const st = crea([riga('2026-01-10'), riga('2026-02-10'), riga('2026-03-10')], undefined, '2026-02-10');
  assert.equal(st.righe.length, 1);
  assert.equal(st.al, '2026-01-10');
  assert.throws(() => crea([riga('2026-03-10')], undefined, '2026-02-10'), /nessuno sciopero prima di oggi/);
});

test('anni, giorni, mesi, durata e anticipo', () => {
  const st = crea([
    riga('2024-03-01', 'fatto', { proclamazione: '2024-02-10' }), riga('2024-03-08', 'ritirato'), riga('2024-07-05', 'fatto', { modalita: '24 ORE: DALLE 00.00 ALLE 23.59' }),
    riga('2025-07-04', 'fatto', { modalita: 'INTERA GIORNATA' }), riga('2025-07-04', 'fatto', { modalita: 'VARIE' }), riga('2026-01-09'),
  ]);
  assert.deepEqual(st.anniInteri, [2024, 2025], 'il 2026 non è finito');
  assert.deepEqual(perAnno(st.conEsito, 2024, 2026).map((a) => [a.anno, a.annunciati, a.ritirati]), [[2024, 3, 1], [2025, 2, 0], [2026, 1, 0]]);
  assert.deepEqual(perGiorno(st.conEsito).find((g) => g.giorno === 5), { giorno: 5, fatti: 5, quota: 100 }, 'sono tutti venerdì');
  assert.equal(perMese(st.conEsito, st.anniInteri)[6].media, 1.5, 'luglio: tre in due anni interi');
  assert.deepEqual(perDurata(st.conEsito).map((d) => d.fatti), [2, 0, 0, 2], '«VARIE» non dice le ore e non conta');
  assert.equal(anticipoAnnuncio(st.righe), 20);
  assert.equal(giorniConSciopero(st.righe, 2025), 1, 'due scioperi lo stesso giorno sono un giorno solo');
  const lunghi = [riga('2025-07-04', 'fatto', { fine: '2025-07-05' }), riga('2025-12-31', 'fatto', { fine: '2026-01-01' }), riga('2025-09-01', 'ritirato', { fine: '2025-09-09' })];
  assert.deepEqual([2025, 2026].map((anno) => giorniConSciopero(crea(lunghi).righe, anno)), [3, 1], 'si contano tutti i giorni, ognuno nel suo anno');
  assert.equal(oreDi('4 ORE: DALLE 08.30 ALLE 12.30'), 4);
  assert.equal(oreDi('99 ORE'), null);
  assert.deepEqual(['1 ORA: DALLE 14.00 ALLE 15.00', 'ULTIME 4 ORE DEL TURNO', 'PRIMA 1 ORA', '4  ORE', '48 ORE: DALLE 00.00 DEL 9/1 ALLE 24.00 DEL 10/1', '360 ORE', 'ORE 4'].map(oreDi), [1, 4, 1, 4, 48, null, null]);
});

test('conto alla rovescia: più si avvicina, più è sicuro, e un ritiro senza data conta come arrivato all\'ultimo', () => {
  const st = crea([riga('2025-01-10')], [
    revoca(1, '2025-03-20'), revoca(2, '2025-03-20'), revoca(3, '2025-03-20', 'ritirato', '2025-03-08'), revoca(4, '2025-03-20', 'ritirato', '2025-03-18'),
    revoca(5, '2025-03-20', 'ritirato'),
  ]);
  const c = contoAllaRovescia(st.revoche);
  assert.deepEqual([c.casi, c.fatti, c.ritirati], [5, 2, 3]);
  assert.deepEqual(c.tappe.map((t) => [t.giorni, t.confermati]), [[null, 5], [10, 4], [7, 4], [5, 4], [3, 4], [1, 3]]);
  assert.equal(revochePrimaDi(st.revoche, 5), 50);
  for (let i = 1; i < c.tappe.length; i++) assert.ok(c.tappe[i].quota >= c.tappe[i - 1].quota);
});

test('conto alla rovescia: uno sciopero generale non entra nei conti dei treni, uno di treni e merci sì', () => {
  const st = crea([riga('2025-01-10')], [
    revoca(1, '2025-03-20', 'fatto', '', { settore: 'Generale nazionale', generale: '1' }),
    revoca(2, '2025-03-20', 'fatto', '', { settore: 'Trasporto ferroviario, Trasporto merci su rotaia' }),
  ]);
  assert.deepEqual(st.revoche[0].settori, ['generale']);
  assert.deepEqual([...st.revoche[1].settori].sort(), ['merci', 'piu-settori', 'treni']);
  assert.equal(contoAllaRovescia(st.revoche, 'treni').casi, 1);
});

test('dopo un ritiro lo sciopero torna: si conta solo chi ha avuto il tempo di tornare', () => {
  const st = crea([riga('2025-01-10', 'ritirato'), riga('2025-01-31'), riga('2025-06-10', 'ritirato'), riga('2025-06-20', 'fatto', { provincia: 'Salerno' }), riga('2025-12-01', 'ritirato'), riga('2025-12-05')]);
  const s = seguitiDaUnoUguale(st, 30);
  assert.equal(s.casi, 2, 'quello di dicembre è troppo recente per saperlo');
  assert.equal(s.ritirati, 50);
});

test('aziende: solo quelle con abbastanza scioperi, dalla più citata', () => {
  const st = crea([riga('2025-01-10'), riga('2025-02-10', 'ritirato'), riga('2025-03-10'), riga('2025-04-10', 'fatto', { categoria: 'PERSONALE SOC. EAV DI NAPOLI' })]);
  assert.deepEqual(perAzienda(st.conEsito).map((a) => [a.nome, a.annunciati, a.ritirati]), [['ANM', 3, 1]]);
});

test('grafici: nessuno stile dentro l\'SVG (la politica di sicurezza lo bloccherebbe) e i numeri tornano', () => {
  const cento = centoCartelli(66);
  assert.doesNotMatch(cento, /style=|<script|<style/);
  assert.match(cento, /<svg[^>]*(aria-hidden="true"|role="img")/, 'un lettore di schermo non deve leggere il disegno pezzo per pezzo');
  for (const [fatti, ritirati] of [[10, 5], [0, 3], [7, 0]]) assert.doesNotMatch(barraQuota(fatti, ritirati, 20), /style=|NaN|Infinity/);
});

// ---------------------------------------------------------------------------------------------------------------
// Dalle fonti alle righe

test('gli stati del Ministero diventano esiti; uno mai visto resta in attesa', () => {
  assert.equal(esitoDi('Effettuato'), 'fatto');
  assert.equal(esitoDi('Revocato (include le azioni di revoca, sospensione e differimento)'), 'ritirato');
  assert.equal(esitoDi('In Programma'), 'in attesa');
  assert.equal(esitoDi('Boh'), 'in attesa');
  assert.equal(esitoDi(undefined), 'in attesa');
});

test('una data di fine impossibile vale il primo giorno; senza data di inizio la riga non c\'è', () => {
  const campi = (inizio, fine) => ({ inizio, fine, stato: 'Effettuato', settore: 'Aereo', rilevanza: '', regione: '', provincia: '', sindacati: '', categoria: '', modalita: '', proclamazione: '31/02/2026' });
  assert.equal(rigaStorico(campi('10/01/2026', '11/01/2026')).fine, '2026-01-11');
  for (const f of ['10/01/2107', '09/01/2026', '31/02/2026', '10/06/2026', '']) assert.equal(rigaStorico(campi('10/01/2026', f)).fine, '2026-01-10', f);
  assert.equal(rigaStorico(campi('10/01/2026', '10/01/2026')).proclamazione, '', 'una data di proclamazione impossibile resta vuota');
  assert.equal(rigaStorico(campi('31/02/2026', '31/02/2026')), null);
});

test('il periodo riletto prende il posto del vecchio, ma solo se è completo', () => {
  const vecchie = [riga('2026-01-10'), riga('2026-06-10', 'in attesa'), riga('2026-06-11'), riga('2026-06-12'), riga('2026-06-13'), riga('2026-06-14')];
  const nuove = [riga('2026-06-10', 'ritirato'), riga('2026-06-11'), riga('2026-06-12'), riga('2026-06-13')];
  const dopo = sostituisciPeriodo(vecchie, nuove, '2026-06-01');
  assert.deepEqual(dopo.map((r) => [r.inizio, r.esito]), [['2026-01-10', 'fatto'], ['2026-06-10', 'ritirato'], ['2026-06-11', 'fatto'], ['2026-06-12', 'fatto'], ['2026-06-13', 'fatto']]);
  assert.throws(() => sostituisciPeriodo(vecchie, nuove.slice(0, 3), '2026-06-01'), /lette 3 righe dal 2026-06-01, prima erano 5/);
});

test('indirizzo del Ministero per un periodo: con i ritirati e con le due date', () => {
  const u = new URL(urlCalendarioMit(MIT_CALENDARIO, 1, { dal: '2026-09-01', al: '2026-11-30' }));
  assert.equal(u.searchParams.get('stato'), 'all');
  assert.equal(u.searchParams.get('dataInizio'), '2026-09-01');
  assert.equal(u.searchParams.get('dataFine'), '2026-11-30');
  assert.equal(new URL(urlCalendarioMit()).searchParams.has('dataInizio'), false, 'gli scioperi in calendario si leggono senza date');
});

test('la Commissione dice in che giorno è arrivata la revoca', () => {
  const pagina = (f) => leggi(`./fixtures/${f}`);
  assert.equal(analizzaDettaglio(pagina('cgsse-dettaglio-revocato.html')).revoca, '2026-12-14');
  assert.equal(analizzaDettaglio(pagina('cgsse-dettaglio.html')).revoca, null, 'uno sciopero attivo non ha una data di revoca');
});

// ---------------------------------------------------------------------------------------------------------------
// L'aggiornamento giornaliero, contro le due fonti finte

const OGGI = '2026-11-11';
const italiana = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
/** Le righe del file vero, com'erano a una certa data, e le stesse come le darebbe il Ministero. */
const finoA = (giorno) => leggiCsv(VERI.storicoCsv).filter((r) => r.fine < giorno && r.inizio < giorno);
const comeIlMinistero = (r) => ({
  ...r, inizio: italiana(r.inizio), fine: italiana(r.fine), proclamazione: italiana(r.proclamazione), ricezione: '01/11/2026 09:00', note: '',
  stato: { fatto: 'Effettuato', ritirato: 'Revocato (include le azioni di revoca, sospensione e differimento)', 'in attesa': 'In Programma' }[r.esito],
});
const cartellaCon = (storico, revoche) => {
  const d = mkdtempSync(join(cartella, 'dati-'));
  writeFileSync(join(d, 'storico.csv'), scriviCsv(COLONNE_STORICO, storico));
  writeFileSync(join(d, 'revoche.csv'), scriviCsv(COLONNE_REVOCHE, revoche));
  return d;
};
const testo = async (url) => (await scarica(url, { timeoutMs: 3000, accept: 'text/html', limite: 3_000_000 })).testo;
const senzaRipetute = (righe) => [...new Map(righe.map((r) => [JSON.stringify(r), r])).values()];

test('Ministero: gli stessi scioperi ridanno lo stesso file, uno nuovo ci entra e un esito arrivato dopo si corregge', async () => {
  const dal = aggiungiGiorni(OGGI, -GIORNI_MIT);
  // Nel file vero qualche riga è doppia (il Ministero le distingue solo per l'ora di ricezione): qui la fonte finta non lo fa.
  const vecchie = inOrdine(senzaRipetute(finoA(OGGI)));
  const recenti = vecchie.filter((r) => r.inizio >= dal);
  assert.ok(recenti.length > 50, `${recenti.length} scioperi nel periodo`);
  fonte.passati.righe = recenti.map(comeIlMinistero);
  const base = `${fonte.url}/scioperi?scenario=ok`;
  assert.deepEqual(await storicoDalMinistero(vecchie, { oggi: OGGI, scarica: testo, base }), vecchie);

  const daCorreggere = recenti.findLast((r) => r.esito === 'fatto');
  fonte.passati.righe = [
    ...recenti.map((r) => comeIlMinistero(r === daCorreggere ? { ...r, esito: 'ritirato' } : r)),
    comeIlMinistero(riga('2026-11-10', 'fatto', { categoria: 'PERSONALE SOC. NUOVA' })),
    comeIlMinistero(riga('2026-11-10', 'fatto', { categoria: 'PERSONALE SOC. NUOVA' })),
  ];
  const dopo = await storicoDalMinistero(vecchie, { oggi: OGGI, scarica: testo, base });
  assert.equal(dopo.length, vecchie.length + 1, 'la riga doppia vale una volta');
  assert.equal(dopo.filter((r) => r.esito === 'ritirato').length, vecchie.filter((r) => r.esito === 'ritirato').length + 1);
  assert.equal(dopo.filter((r) => r.categoria === 'PERSONALE SOC. NUOVA' && r.inizio === '2026-11-10').length, 1);

  fonte.passati.righe = [...recenti.map(comeIlMinistero), { ...comeIlMinistero(riga('2026-11-10')), categoria: '&lt;script&gt;alert(1)&lt;/script&gt;' }];
  await assert.rejects(storicoDalMinistero(vecchie, { oggi: OGGI, scarica: testo, base }), /markup/);
});

const daCommissione = (nodo, da, altro = {}) => ({ nodo, da, a: da, settore: 'Trasporto pubblico locale', azienda: 'ANM', sindacato: 'Prova', ambito: 'NAPOLI', modalita: '4 ore', stato: 'attivo', rilevanza: 'Locale', ...altro });

test('Commissione: nuovi, revocati con il loro giorno, generali; le pagine già lette non si rileggono', async () => {
  const base = `${fonte.url}/calendario-scioperi`;
  fonte.riserva.righe = [
    daCommissione(501, '2026-10-20'),
    daCommissione(502, '2026-11-09', { stato: 'revocato' }),
    daCommissione(503, '2026-11-06', { settore: 'Generale nazionale', ambito: '' }),
    daCommissione(504, '2026-11-20', { stato: 'revocato' }),
  ];
  const vecchie = [revoca(400, '2026-01-10', 'ritirato', '2026-01-02'), revoca(501, '2026-10-20')];
  const dopo = await revocheDallaCommissione(vecchie, { oggi: OGGI, scarica: testo, base });
  assert.deepEqual(dopo.map((r) => [r.codice, r.inizio, r.generale, r.esito, r.revoca]), [
    ['400', '2026-01-10', '', 'ritirato', '2026-01-02'], ['501', '2026-10-20', '', 'fatto', ''],
    ['503', '2026-11-06', '1', 'fatto', ''], ['502', '2026-11-09', '', 'ritirato', '2026-11-10'],
  ], 'quello del 20 novembre deve ancora arrivare');
  assert.equal(fonte.riserva.richieste.filter((r) => r.includes('dettaglio-sciopero')).length, 1);
  fonte.riserva.richieste.length = 0;
  assert.deepEqual(await revocheDallaCommissione(dopo, { oggi: OGGI, scarica: testo, base }), dopo);
  assert.deepEqual(fonte.riserva.richieste.filter((r) => r.includes('dettaglio-sciopero')), [], 'la data della revoca si legge una volta sola');
});

test('Commissione: una pagina che non si legge resta senza data, ma se sono tante ci si ferma', async () => {
  const base = `${fonte.url}/calendario-scioperi`;
  const con = (n) => { fonte.riserva.righe = Array.from({ length: n }, (_, i) => daCommissione(600 + i, '2026-11-05', { stato: 'revocato' })); };
  const senzaDettagli = async (url) => { if (url.includes('dettaglio')) throw new Error('HTTP 500'); return testo(url); };
  con(2);
  const dopo = await revocheDallaCommissione([], { oggi: OGGI, scarica: senzaDettagli, base });
  assert.deepEqual(dopo.map((r) => r.revoca), ['', '']);
  assert.ok((await revocheDallaCommissione(dopo, { oggi: OGGI, scarica: testo, base })).every((r) => r.revoca === '2026-11-10'), 'il giorno dopo si riprova');
  con(5);
  await assert.rejects(revocheDallaCommissione([], { oggi: OGGI, scarica: senzaDettagli, base }), /HTTP 500/);
});

test('ogni fonte per conto suo: se una non risponde restano i suoi numeri, e l\'altra si aggiorna', async () => {
  const vecchie = inOrdine(senzaRipetute(finoA(OGGI)));
  const revoche = leggiCsv(VERI.revocheCsv).filter((r) => r.inizio < '2026-09-20');
  const d = cartellaCon(vecchie, revoche);
  const righe = [];
  const avvia = (scenario) => aggiornaStorico({ dataDir: d, oggi: OGGI, scarica: testo, fonteUrl: `${fonte.url}/scioperi?scenario=${scenario}`, riservaUrl: `${fonte.url}/calendario-scioperi`, log: (m) => righe.push(m) });
  fonte.riserva.righe = [daCommissione(999001, '2026-11-09')];
  fonte.passati.righe = [];
  const prima = readFileSync(join(d, 'storico.csv'), 'utf8');

  // Il Ministero non risponde, o risponde «nessuno sciopero»: il suo file non cambia, quello della Commissione sì.
  assert.deepEqual(await avvia('errore500'), { cambiati: ['revoche'], errori: ['storico'] });
  assert.equal(readFileSync(join(d, 'storico.csv'), 'utf8'), prima);
  assert.equal(leggiCsv(readFileSync(join(d, 'revoche.csv'), 'utf8')).at(-1).codice, '999001');
  assert.deepEqual(await avvia('ok'), { cambiati: [], errori: ['storico'] });
  assert.match(righe.join('\n'), /lette 0 righe/);
  // Niente file a metà nella cartella.
  assert.deepEqual(readdirSync(d).sort(), ['revoche.csv', 'storico.csv']);

  // Tutte e due guaste: nessun file toccato.
  fonte.riserva.guasta = true;
  assert.deepEqual(await avvia('errore500'), { cambiati: [], errori: ['storico', 'revoche'] });
  fonte.riserva.guasta = false;
});

test('una fonte lenta ha il suo tempo: quello che si è già letto resta', async () => {
  const revoche = leggiCsv(VERI.revocheCsv).filter((r) => r.inizio < '2026-09-20');
  const dal = aggiungiGiorni(OGGI, -GIORNI_MIT);
  const base = finoA(OGGI);
  fonte.passati.righe = [...base.filter((r) => r.inizio >= dal).map(comeIlMinistero), comeIlMinistero(riga('2026-11-10', 'fatto', { categoria: 'NUOVO' }))];
  const righe = [];
  const avvia = (d, lenta, tempi) => aggiornaStorico({
    dataDir: d, oggi: OGGI, tempi, fonteUrl: `${fonte.url}/scioperi`, riservaUrl: `${fonte.url}/calendario-scioperi`, log: (m) => righe.push(m),
    scarica: async (url) => { if (lenta(url)) await new Promise((r) => setTimeout(r, 60)); return testo(url); },
  });
  // La Commissione non finisce in tempo: lo storico del Ministero, già letto, è scritto.
  fonte.riserva.righe = [daCommissione(999001, '2026-11-09')];
  const d = cartellaCon(inOrdine(senzaRipetute(base)), revoche);
  assert.deepEqual(await avvia(d, (url) => url.includes('calendario-scioperi'), { storico: 5000, revoche: 50 }), { cambiati: ['storico'], errori: ['revoche'] });
  assert.ok(readFileSync(join(d, 'storico.csv'), 'utf8').includes('NUOVO'));
  assert.match(righe.join(' '), /troppo lenta/);
  // L'elenco c'è, ma il tempo finisce mentre si leggono i giorni delle revoche: valgono quelli letti, gli altri domani.
  fonte.riserva.righe = Array.from({ length: 6 }, (_, i) => daCommissione(999100 + i, '2026-11-05', { stato: 'revocato' }));
  const dopo = cartellaCon(inOrdine(senzaRipetute(base)), revoche);
  assert.deepEqual((await avvia(dopo, (url) => url.includes('dettaglio-sciopero'), { storico: 5000, revoche: 150 })).errori, []);
  const nuove = leggiCsv(readFileSync(join(dopo, 'revoche.csv'), 'utf8')).filter((r) => r.codice.startsWith('9991'));
  assert.equal(nuove.length, 6);
  assert.ok(nuove.some((r) => r.revoca === ''));
});

test('Commissione: un giorno con più di 15 scioperi in un settore si legge per intero', async () => {
  const base = `${fonte.url}/calendario-scioperi`;
  const tanti = (attivi, revocati) => { fonte.riserva.righe = Array.from({ length: attivi + revocati }, (_, i) => daCommissione(700 + i, '2026-11-05', { stato: i < attivi ? 'attivo' : 'revocato' })); };
  const leggi = async () => { const avvisi = []; return [(await revocheDallaCommissione([], { oggi: OGGI, scarica: testo, base, avvisi })).length, avvisi.length]; };
  tanti(14, 9);
  assert.deepEqual(await leggi(), [23, 0]);
  // Più di 15 dello stesso tipo: la lettura non è completa, e si dice.
  tanti(17, 1);
  const [quanti, avvisi] = await leggi();
  assert.ok(quanti < 18 && avvisi > 0);
});

test('dati che il sito non saprebbe usare: non si scrive niente', async () => {
  const d = cartellaCon(inOrdine(senzaRipetute(finoA(OGGI))), leggiCsv(VERI.revocheCsv).filter((r) => r.inizio < '2026-09-20'));
  const prima = readFileSync(join(d, 'storico.csv'), 'utf8');
  fonte.riserva.righe = [];
  const dal = aggiungiGiorni(OGGI, -GIORNI_MIT);
  fonte.passati.righe = [...finoA(OGGI).filter((r) => r.inizio >= dal).map(comeIlMinistero), comeIlMinistero(riga('2026-11-10', 'fatto', { settore: 'Astronavi' }))];
  const righe = [];
  const esito = await aggiornaStorico({ dataDir: d, oggi: OGGI, scarica: testo, fonteUrl: `${fonte.url}/scioperi`, riservaUrl: `${fonte.url}/calendario-scioperi`, log: (m) => righe.push(m) });
  assert.ok(esito.errori.includes('storico') && !esito.cambiati.includes('storico'));
  assert.match(righe.join(' '), /settore sconosciuto/);
  assert.equal(readFileSync(join(d, 'storico.csv'), 'utf8'), prima);
  // Una cartella senza storico non è un errore: non c'è niente da aggiornare.
  const vuota = mkdtempSync(join(cartella, 'vuota-'));
  assert.deepEqual(await aggiornaStorico({ dataDir: vuota, oggi: OGGI, scarica: testo, log: () => {} }), { cambiati: [], errori: [] });
  assert.deepEqual(readdirSync(vuota), []);
});

// ---------------------------------------------------------------------------------------------------------------
// Le pagine

const testoDi = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

test('/storico/: i numeri della pagina sono quelli dei file, e i file si scaricano', async () => {
  const { uscita } = await buildDiProva();
  const t = readFileSync(join(uscita, 'storico', 'index.html'), 'utf8');
  const st = creaStorico({ ...VERI, oggi: OGGI });
  const n = (x) => x.toLocaleString('it-IT', { useGrouping: 'always' });
  assert.ok(testoDi(t).includes(n(st.totale.annunciati)), `il totale degli scioperi (${n(st.totale.annunciati)})`);
  assert.doesNotMatch(t, /NaN|undefined|Infinity|\[object/);
  const csv = [...t.matchAll(/href="([^"]+[.]csv)"/g)].map((m) => m[1]);
  assert.equal(csv.length, 2);
  for (const c of csv) {
    const scaricato = readFileSync(join(uscita, c), 'utf8');
    assert.ok(scaricato.split('\n').length > 900, c);
    assert.doesNotMatch(scaricato, /(^|[,;])[=+@]/m, 'nessuna cella che un foglio di calcolo prenderebbe per una formula');
  }
  assert.match(t, /creativecommons[.]org|CC BY/, 'licenza e fonte');
});

test('«Si farà davvero?»: chi annuncia con meno di 10 giorni ha i suoi numeri, e la linea ha sempre la sua forma', () => {
  const st = creaStorico({ ...VERI, oggi: OGGI });
  const css = leggi('../src/stile.css');
  const s = { settore: 'Ferroviario', settore_slug: 'treni', zona_tipo: 'nazionale', regione: 'Italia', provincia: null, categoria: 'PERSONALE GRUPPO FSI', inizio: '2026-11-20', fine: '2026-11-20' };
  const sezione = (giorni) => { const proclamazione = aggiungiGiorni(s.inizio, -giorni); return htmlSiFara({ storico: st, oggi: proclamazione, REGIONI }, { ...s, proclamazione }, 'confermato'); };
  for (let g = 1; g <= 40; g++) {
    const t = sezione(g);
    const fascia = ANTICIPI_CORTI.find(([da, a]) => g >= da && g <= a);
    const classe = /class="rovescia (rovescia-\d)"/.exec(t)?.[1];
    assert.equal(Boolean(classe), !fascia, `${g} giorni prima`);
    if (classe) assert.ok(css.includes(`.${classe} {`), `${g} giorni prima: ${classe} non ha la sua regola`);
    else assert.ok(t.includes(`<strong>${conta(conAnticipo(st.conEsito, ...fascia)).quotaFatti} poi si sono fatti</strong>`));
    assert.doesNotMatch(t, /undefined|NaN|null/);
  }
  assert.match(testoDi(sezione(1)), /annunciato il giorno prima/);
  assert.match(testoDi(sezione(7)), /annunciato 7 giorni prima.*da 4 a 9 giorni prima/);
  // Più settori: pochi casi dalla Commissione, ma non zero.
  const t = htmlSiFara({ storico: st, oggi: '2026-10-20', REGIONI }, { ...s, settore: 'Plurisettoriale', settore_slug: 'piu-settori', proclamazione: '2026-10-20' }, 'confermato');
  const casi = /sono solo (\d+)/.exec(testoDi(t));
  assert.ok(casi && +casi[1] > 0, 'non «sono solo 0»');
});

test('sotto i 20 casi niente percentuali: si dicono i numeri', async () => {
  const { uscita } = await buildDiProva();
  const st = creaStorico({ ...VERI, oggi: OGGI });
  const poche = [...new Set(st.conEsito.map((r) => r.citta).filter(Boolean))].map((c) => [c, conta(st.conEsito.filter((r) => r.citta === c))]).filter(([, c]) => c.annunciati < MINIMO_QUOTA);
  for (const [citta] of poche) {
    const file = join(uscita, 'citta', citta, 'index.html');
    if (!existsSync(file)) continue;
    const sezione = /<section[^>]*storico[\s\S]*?<\/section>/.exec(readFileSync(file, 'utf8'))?.[0] ?? '';
    // Le righe degli aeroporti hanno i loro casi, contati a parte: vale la stessa regola, una per una.
    const aeroporti = [...sezione.matchAll(/<li><strong>Aeroporto di [\s\S]*?<\/li>/g)].map((m) => m[0]);
    for (const r of aeroporti) assert.equal(/\d+ su 100/.test(r), +/: (\d+) scioperi/.exec(testoDi(r))[1] >= MINIMO_QUOTA, testoDi(r));
    assert.doesNotMatch(testoDi(aeroporti.reduce((t, r) => t.replace(r, ''), sezione)).replace(/Gli ultimi scioperi[\s\S]*/, ''), /\d+ su 100/, citta);
  }
});

test('senza lo storico, o con un file rotto, il sito si costruisce lo stesso e non lo nomina', async () => {
  const { radice } = await buildDiProva();
  const d = mkdtempSync(join(cartella, 'rotto-'));
  for (const f of ['scioperi.json', 'stato.json']) writeFileSync(join(d, f), readFileSync(join(radice, 'dati', f)));
  writeFileSync(join(d, 'storico.csv'), 'inizio,fine\n2026-01-01\n');
  const uscita = join(cartella, 'sito-senza');
  const messaggi = [];
  await build({ dataDir: d, uscita, oggi: OGGI, immagini: false, log: (m) => messaggi.push(m), ambiente: {} });
  assert.match(messaggi.join('\n'), /sito costruito senza lo storico/);
  assert.equal(existsSync(join(uscita, 'storico', 'index.html')), false);
  for (const p of ['index.html', 'citta/napoli/index.html', 'regione/campania/index.html', 'settore/treni/index.html', 'novita/index.html']) {
    assert.doesNotMatch(readFileSync(join(uscita, p), 'utf8'), /href="\/storico\//, p);
  }
});
