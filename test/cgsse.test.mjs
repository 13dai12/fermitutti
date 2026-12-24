// Fonte di riserva: il calendario della Commissione di garanzia, usato quando il Ministero non risponde.
// Pagine vere salvate in test/fixtures/cgsse-*.html (18 dicembre 2026) e una finta Commissione (scripts/fonte-finta.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import {
  analizzaElenco, analizzaDettaglio, zonaDaAmbito, settoreDaCgsse, recordDaCgsse, erroriRecord, profiloRiga, profiloSciopero,
  abbina, punteggio, stessoSciopero, leggiCalendario, urlElenco, ErroreCgsse,
} from '../scripts/lib/cgsse.mjs';
import { analizzaOrario, normalizza } from '../scripts/lib/normalizza.mjs';
import { avviaFonteFinta, conStato, rigaMit, REVOCATO } from '../scripts/fonte-finta.mjs';
import { aggiorna } from '../scripts/aggiorna.mjs';
import { validaArchivio } from '../scripts/lib/valida-archivio.mjs';
import { comuneDi, aziendaDi } from '../scripts/lib/presenta.mjs';
import { archivioVuoto } from '../scripts/lib/archivio.mjs';
import { elabora, PAGINA_MIT, paginaCon, paginaSenza } from './aiuto.mjs';

const fixture = (nome) => readFileSync(new URL(`./fixtures/${nome}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------------------------------------------------------
// Lettura delle pagine vere

test('elenco vero del 15 gennaio 2027: 9 scioperi, compreso ANM Napoli che sfogliando le pagine mancava', () => {
  const { righe, piuPagine } = analizzaElenco(fixture('cgsse-elenco-15-gennaio.html'));
  assert.equal(piuPagine, false);
  assert.equal(righe.length, 9);
  const anm = righe.find((r) => r.azienda === 'ANM');
  assert.deepEqual(anm.data, { da: '2027-01-15', a: '2027-01-15' });
  assert.equal(anm.settore, 'Trasporto pubblico locale');
  assert.equal(anm.ambito, 'NAPOLI');
  assert.equal(anm.modalita, 'dalle ore 11.00 alle ore 15.00');
  assert.match(anm.nodo, /^\d+$/);
  assert.ok(righe.every((r) => r.sospetti.length === 0 && r.nodo && r.data));
  assert.equal(righe.find((r) => r.azienda === 'ENAV' && !r.ambito).modalita, 'intera giornata');
});

test('finestra senza scioperi: nessuna riga (la riga «nessun risultato» non conta); elenco con più pagine riconosciuto', () => {
  assert.deepEqual(analizzaElenco(fixture('cgsse-elenco-vuoto.html')), { righe: [], piuPagine: false });
  const lungo = analizzaElenco(fixture('cgsse-elenco-piu-pagine.html'));
  assert.equal(lungo.piuPagine, true);
  assert.equal(lungo.righe.length, 15);
});

test('pagina senza la tabella attesa: errore, mai «zero scioperi»', () => {
  assert.throws(() => analizzaElenco('<html><body><h1>Manutenzione</h1></body></html>'), ErroreCgsse);
  assert.throws(() => analizzaDettaglio('<html><body>niente</body></html>'), ErroreCgsse);
});

test('dettagli veri: stato, rilevanza, proclamazione, note e sindacati con le revoche', () => {
  const d = analizzaDettaglio(fixture('cgsse-dettaglio.html'));
  assert.equal(d.stato, 'attivo');
  assert.equal(d.rilevanza, 'Locale');
  assert.equal(d.proclamazione, '2026-11-16');
  assert.equal(d.note, 'AEROPORTO MARCO POLO VENEZIA');
  assert.deepEqual(d.proclamanti, [{ nome: 'Fisascat Cisl', revocato: false }]);
  const r = analizzaDettaglio(fixture('cgsse-dettaglio-revocato.html'));
  assert.equal(r.stato, 'revocato');
  assert.deepEqual(r.data, { da: '2027-01-21', a: '2027-01-22' });
  assert.ok(r.proclamanti.every((x) => x.revocato));
  const g = analizzaDettaglio(fixture('cgsse-dettaglio-generale.html'));
  assert.equal(g.settore, 'Generale nazionale');
  assert.match(g.note, /ESCLUSO DALLO SCIOPERO L'INTERO COMPARTO DEI TRASPORTI/);
});

test('testo ostile in una riga o in un dettaglio: segnalato, non ripulito in silenzio', () => {
  const ostile = fixture('cgsse-elenco-15-gennaio.html').replace('Securpol', 'SECURPOL &lt;script&gt;alert(1)&lt;/script&gt;').replace(/\n\s*SECURPOL\n/, '\n SECURPOL &lt;img src=x onerror=alert(1)&gt;\n');
  const riga = analizzaElenco(ostile).righe.find((r) => /SECURPOL/.test(r.azienda));
  assert.ok(riga.sospetti.length > 0, JSON.stringify(riga));
  const d = analizzaDettaglio(fixture('cgsse-dettaglio.html').replace('AEROPORTO MARCO POLO VENEZIA', 'javascript:alert(1)'));
  assert.ok(d.sospetti.includes('note'));
});

// ---------------------------------------------------------------------------------------------------------------
// Dal testo della Commissione al modello del sito

test('luoghi: comuni, province, regioni e più nomi; un nome sconosciuto non diventa mai «tutta Italia»', () => {
  assert.deepEqual(zonaDaAmbito(''), { regione: 'Italia', provincia: 'Tutte', comune: null });
  assert.deepEqual(zonaDaAmbito('NAPOLI'), { regione: 'Campania', provincia: 'Napoli', comune: null });
  assert.deepEqual(zonaDaAmbito('VOLLA'), { regione: 'Campania', provincia: 'Napoli', comune: 'VOLLA' });
  assert.deepEqual(zonaDaAmbito('CIVITAVECCHIA'), { regione: 'Lazio', provincia: 'Roma', comune: 'CIVITAVECCHIA' });
  assert.deepEqual(zonaDaAmbito('FIUMICINO, CIAMPINO'), { regione: 'Lazio', provincia: 'Roma', comune: null });
  assert.deepEqual(zonaDaAmbito('SASSARI , NUORO , CAGLIARI , ORISTANO'), { regione: 'Sardegna', provincia: 'Tutte', comune: null });
  assert.deepEqual(zonaDaAmbito('LIGURIA'), { regione: 'Liguria', provincia: 'Tutte', comune: null });
  assert.deepEqual(zonaDaAmbito('MONZA E DELLA BRIANZA'), { regione: 'Lombardia', provincia: 'Monza e della Brianza', comune: null });
  assert.deepEqual(zonaDaAmbito('BOLOGNA, PISA'), { regione: 'Italia', provincia: 'Tutte', comune: null });
  assert.equal(zonaDaAmbito('AEROPORTO MARCO POLO'), null);
  assert.equal(zonaDaAmbito('NAPOLI, LUOGO INVENTATO'), null);
});

test('settori: uno, più settori, generale, settori non dei trasporti ignorati', () => {
  assert.deepEqual(settoreDaCgsse('Trasporto aereo'), { settore: 'Aereo', coinvolti: ['aerei'] });
  assert.deepEqual(settoreDaCgsse('Trasporto merci su gomma'), { settore: 'Trasporto merci', coinvolti: ['merci'] });
  assert.deepEqual(settoreDaCgsse('Trasporto merci su rotaia, Trasporto pubblico locale, Trasporto ferroviario'), { settore: 'Plurisettoriale', coinvolti: ['merci', 'bus-metro', 'treni'] });
  assert.deepEqual(settoreDaCgsse('Trasporto aereo, Istituti di vigilanza, Servizio sanitario nazionale'), { settore: 'Aereo', coinvolti: ['aerei'] });
  assert.deepEqual(settoreDaCgsse('Generale nazionale'), { settore: 'Generale', coinvolti: null });
  assert.equal(settoreDaCgsse('Igiene ambientale'), null);
});

test('orari scritti dalla Commissione («dalle ore … alle ore …») riconosciuti come quelli del Ministero', () => {
  assert.deepEqual(analizzaOrario('dalle ore 9.01 alle ore 16.59', '2027-01-29', '2027-01-29'), { tipo: 'orario', dalle: '09:01', alle: '16:59', giornoFine: '2027-01-29' });
  assert.deepEqual(analizzaOrario('dalle ore 00.00 alle ore 23.59', '2027-02-01', '2027-02-01'), { tipo: 'giornata', dalle: null, alle: null, giornoFine: '2027-02-01' });
  assert.deepEqual(analizzaOrario('dalle  ore 18.00 del 12/02 alle ore 17.59 del 13/02', '2027-02-12', '2027-02-13'), { tipo: 'orario', dalle: '18:00', alle: '17:59', giornoFine: '2027-02-13' });
  assert.equal(analizzaOrario('settore automobilistico 16.46/20.46, ferroviario 17.00/21.00', '2027-01-16', '2027-01-16'), null);
});

test('record dalla Commissione: campi del Ministero, comune a parte, sindacati revocati tolti, generale con trasporti esclusi', () => {
  const riga = { nodo: '383361', data: { da: '2027-02-01', a: '2027-02-01' }, settore: 'Trasporto aereo', azienda: 'SICURITALIA IVRI', sindacato: 'Fisascat Cisl', ambito: 'VENEZIA', modalita: 'dalle ore 00.00 alle ore 23.59' };
  const { record } = recordDaCgsse(riga, analizzaDettaglio(fixture('cgsse-dettaglio.html')));
  assert.equal(record.id, 'c383361');
  assert.equal(record.settore, 'Aereo');
  assert.equal(record.rilevanza, 'Locale');
  assert.equal(record.regione, 'Veneto');
  assert.equal(record.provincia, 'Venezia');
  assert.deepEqual(erroriRecord(record, '2026-12-18'), []);
  const s = normalizza(record);
  assert.equal(s.fonte, 'cgsse');
  assert.equal(s.zona_tipo, 'provincia');
  assert.deepEqual(s.orario, { tipo: 'giornata', dalle: null, alle: null, giornoFine: '2027-02-01' });

  const csp = normalizza(recordDaCgsse({ ...riga, nodo: '1', settore: 'Trasporto pubblico locale', azienda: 'CSP', ambito: 'CIVITAVECCHIA' }, { ...analizzaDettaglio(fixture('cgsse-dettaglio.html')), settore: 'Trasporto pubblico locale', azienda: 'CSP', ambito: 'CIVITAVECCHIA' }).record);
  assert.equal(comuneDi(csp), 'Civitavecchia', 'lo sciopero dei bus di Civitavecchia non è «bus a Roma»');
  assert.equal(aziendaDi(csp), 'CSP');

  const g = analizzaDettaglio(fixture('cgsse-dettaglio-generale.html'));
  const generale = normalizza(recordDaCgsse({ nodo: '382773', data: g.data, settore: g.settore, azienda: g.azienda, sindacato: 'Usi 1912', ambito: '', modalita: g.modalita }, g).record);
  assert.equal(generale.settore_slug, 'generale');
  assert.equal(generale.esclude_trasporti, true, 'la nota dice che il comparto trasporti è escluso');

  const scartato = recordDaCgsse({ ...riga, ambito: 'POSTO INVENTATO' }, { ...analizzaDettaglio(fixture('cgsse-dettaglio.html')), ambito: 'POSTO INVENTATO' });
  assert.equal(scartato.scarta, 'luogo non riconosciuto');
  assert.match(erroriRecord({ ...record, categoria: 'X'.repeat(600) }, '2026-12-18')[0], /troppo lungo/);
});

test('abbinamento con il Ministero: ogni aeroporto ENAV con il suo, due aziende diverse nella stessa città mai insieme', () => {
  const riga = (azienda, ambito, settore = 'Trasporto aereo', sindacato = 'Uiltrasporti') => ({ data: { da: '2027-01-15', a: '2027-01-15' }, settore, azienda, ambito, sindacato });
  const mit = (id, categoria, extra = {}) => ({ id, inizio: '2027-01-15', settore_slug: 'aerei', coinvolti: ['aerei'], categoria, sindacati: 'RSA UILT-UIL', regione: 'Italia', provincia: null, zona_tipo: 'nazionale', ...extra });
  const righe = [riga('ENAV', 'MILANO'), riga('ENAV', ''), riga('ENAV', 'NAPOLI'), riga('ENAV', 'BARI')];
  const archivio = [mit('8613', 'PERSONALE SOC. ENAV'), mit('8623', 'PERSONALE SOC. ENAV APT NAPOLI'), mit('8627', 'PERSONALE SOC. ENAV APT BARI'), mit('8631', 'PERSONALE SOC. ENAV APT LINATE')];
  const coppie = abbina(righe.map(profiloRiga), archivio.map(profiloSciopero));
  assert.deepEqual([...coppie].map(([i, j]) => [righe[i].ambito, archivio[j].id]).sort(), [['', '8613'], ['BARI', '8627'], ['MILANO', '8631'], ['NAPOLI', '8623']]);
  // EAV e ANM a Napoli lo stesso giorno: sono due scioperi diversi.
  const eav = profiloRiga(riga('EAV', 'NAPOLI', 'Trasporto pubblico locale', 'Orsa'));
  const anm = profiloSciopero(mit('8660', 'PERSONALE SOC. ANM DI NAPOLI', { settore_slug: 'bus-metro', coinvolti: ['bus-metro'], regione: 'Campania', provincia: 'Napoli', zona_tipo: 'provincia', sindacati: 'OSR FILT-CGIL' }));
  assert.equal(punteggio(eav, anm), -1);
  // Stessa azienda ma altro giorno o altro settore: no.
  assert.equal(punteggio(profiloRiga({ ...riga('ENAV', ''), data: { da: '2027-01-16', a: '2027-01-16' } }), profiloSciopero(archivio[0])), -1);
  assert.equal(punteggio(profiloRiga(riga('ENAV', '', 'Trasporto ferroviario')), profiloSciopero(archivio[0])), -1);
});

test('abbinamento: «Plurisettoriale trasporti» della Commissione è lo sciopero di più settori del Ministero (caso vero dell\'1/2/2027)', () => {
  const riga = profiloRiga({ data: { da: '2027-02-01', a: '2027-02-01' }, settore: 'PLURISETTORIALE TRASPORTI', azienda: 'AZIENDE DEL SETTORE', ambito: '', sindacato: 'Usb Lavoro Privato' });
  const mit = { id: '8653', inizio: '2027-02-01', settore_slug: 'piu-settori', coinvolti: ['treni', 'bus-metro', 'aerei', 'traghetti'], sindacati: 'USB LAVORO PRIVATO', categoria: "PERSONALE AZIENDE ATTIVITA' FERROVIARIE, TRASPORTO PUBBLICO LOCALE, MARITTIMO ED AEREO", regione: 'Italia', provincia: null, zona_tipo: 'nazionale' };
  assert.ok(punteggio(riga, profiloSciopero(mit)) >= 0);
  assert.equal(punteggio(riga, profiloSciopero({ ...mit, sindacati: 'CUB TRASPORTI', categoria: 'PERSONALE' })), -1);
});

test('indirizzo dell\'elenco: date, settori e filtri come nel modulo del sito', () => {
  const u = new URL(urlElenco({ da: '2027-01-01', a: '2027-01-31', settori: [108, 110], revocati: true }));
  assert.equal(u.origin + u.pathname, 'https://cgsse.it/calendario-scioperi');
  assert.equal(u.searchParams.get('data_inizio'), '2027-01-01');
  assert.equal(u.searchParams.get('data_fine'), '2027-01-31');
  assert.deepEqual(u.searchParams.getAll('settore[]'), ['108', '110']);
  assert.equal(u.searchParams.get('revocato'), '1');
});

// ---------------------------------------------------------------------------------------------------------------
// Aggiornamento completo: Ministero guasto, Commissione finta

let fonte;
const cartelle = [];
before(async () => { fonte = await avviaFonteFinta(0); });
after(() => { fonte.server.close(); for (const c of cartelle) rmSync(c, { recursive: true, force: true }); });
const nuovaCartella = () => { const c = mkdtempSync(join(tmpdir(), 'fermitutti-cgsse-')); cartelle.push(c); return c; };
const leggi = (dir, f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const opz = (dir, scenario, adesso, extra = {}) => ({
  fonteUrl: `${fonte.url}/scioperi?scenario=${scenario}`, riservaUrl: `${fonte.url}/calendario-scioperi`, dataDir: dir,
  tentativi: 1, attesaMs: 1, timeoutMs: 2000, log: () => {}, adesso: new Date(adesso), ...extra,
});
const r = (nodo, da, settore, azienda, ambito, sindacato, extra = {}) => ({ nodo, da, a: da, settore, azienda, ambito, sindacato, modalita: 'dalle ore 11.00 alle ore 15.00', stato: 'attivo', rilevanza: ambito ? 'Locale' : 'Nazionale', proclamazione: '2026-11-01', note: '', ...extra });
function righeBase() {
  return [
    // Le due fonti scrivono la stessa data di proclamazione: è quella che dice se due righe sono lo stesso sciopero.
    r(381917, '2026-11-13', 'Trasporto pubblico locale', 'ATVO', 'VENEZIA', 'Sgb, Fast Mobilita', { proclamazione: '2026-10-08' }),
    r(382016, '2026-11-13', 'Trasporto pubblico locale', 'GRUPPO ATM', 'MILANO, MONZA E DELLA BRIANZA', 'Al Cobas'),
    r(382170, '2026-11-14', 'Trasporto pubblico locale', 'AMTAB', 'BARI', 'Filt Cgil, Fit Cisl, Uiltrasporti', { stato: 'revocato' }),
    r(382318, '2027-01-15', 'Trasporto aereo', 'ENAV', '', 'Uiltrasporti'),
    r(382777, '2027-01-15', 'Trasporto aereo', 'ENAV', 'NAPOLI', 'Uiltrasporti'),
    r(999001, '2026-11-15', 'Trasporto pubblico locale', 'AMT', 'GENOVA', 'Ugl', { modalita: 'dalle ore 11.30 alle ore 15.30', proclamazione: '2026-11-02' }),
    r(999002, '2026-11-18', 'Trasporto aereo', 'SECURPOL', 'PALERMO', 'Uiltucs', { modalita: 'intera giornata' }),
    r(999003, '2026-11-17', 'Trasporto pubblico locale', 'CSP', 'CIVITAVECCHIA', 'Usb Lavoro Privato'),
    r(999004, '2026-11-19', 'Trasporto pubblico locale', 'XYZ', 'LUOGO INESISTENTE', 'Cobas'),
    r(999005, '2026-11-27', 'Generale nazionale', 'TUTTE LE CATEGORIE PUBBLICHE E PRIVATE', '', 'Usi 1912', { modalita: 'intera giornata', note: "VIENE ESCLUSO DALLO SCIOPERO L'INTERO COMPARTO DEI TRASPORTI" }),
  ];
}
// Archivio di partenza preso dal Ministero l'11 novembre, poi il Ministero si guasta.
async function archivioDalMinistero() {
  const dir = nuovaCartella();
  // I codici sono quelli del vecchio feed (8605…): il calendario nuovo non li ha, ma gli scioperi già noti li tengono.
  writeFileSync(join(dir, 'scioperi.json'), JSON.stringify(elabora(PAGINA_MIT, archivioVuoto(), '2026-11-10T09:00:00.000Z').archivio));
  const ok = await aggiorna(opz(dir, 'ok', '2026-11-11T09:00:00Z', { riservaUrl: '' }));
  assert.equal(ok.ok, true);
  assert.equal(ok.diff.aggiunti.length, 0);
  assert.ok(leggi(dir, 'scioperi.json').scioperi.every((s) => /^\d{4}$/.test(s.id)));
  return dir;
}

test('Ministero guasto: si legge la Commissione, gli scioperi del Ministero restano, i nuovi si aggiungono, le revoche scritte valgono', async () => {
  const dir = await archivioDalMinistero();
  const prima = leggi(dir, 'scioperi.json');
  fonte.riserva.righe = righeBase();
  fonte.riserva.guasta = false;
  const esito = await aggiorna(opz(dir, 'errore500', '2026-11-12T09:00:00Z'));
  assert.equal(esito.ok, true, esito.messaggio);
  assert.equal(esito.riserva, true);
  assert.equal(esito.pubblica, true);
  const a = leggi(dir, 'scioperi.json');
  validaArchivio(a);
  const st = leggi(dir, 'stato.json');
  assert.equal(st.fonte_attiva, 'cgsse');
  assert.equal(st.fonte_guasta_dal, null, 'con la riserva che funziona il sito non mostra l\'avviso di fonte guasta');
  assert.match(st.fonte_principale_errore, /HTTP 500/);
  assert.ok(st.avvisi.some((x) => /999004 non usato: luogo non riconosciuto/.test(x)));

  // Gli scioperi del Ministero ci sono tutti, con lo stesso stato, tranne AMTAB che la Commissione segna come revocato.
  for (const s of prima.scioperi) {
    const dopo = a.scioperi.find((x) => x.id === s.id);
    assert.ok(dopo, `sciopero ${s.id} perso`);
    if (s.id === '8605') continue;
    assert.equal(dopo.stato, s.stato, `stato di ${s.id} cambiato`);
    assert.equal(dopo.visto_ultimo, s.visto_ultimo, `${s.id}: non visto dal Ministero, visto_ultimo non deve cambiare`);
  }
  const amtab = a.scioperi.find((x) => x.id === '8605');
  assert.equal(amtab.stato, 'revocato');
  assert.equal(amtab.revoca_esplicita, true);
  assert.match(amtab.storia.at(-1).testo, /Commissione di garanzia lo segna come revocato/);

  // Nuovi: AMT Genova, Securpol Palermo, CSP Civitavecchia, sciopero generale. ATVO, ATM ed ENAV erano già noti.
  const nuovi = a.scioperi.filter((s) => s.fonte === 'cgsse').map((s) => s.id).sort();
  assert.deepEqual(nuovi, ['c999001', 'c999002', 'c999003', 'c999005']);
  const csp = a.scioperi.find((s) => s.id === 'c999003');
  assert.equal(csp.provincia, 'Roma');
  assert.equal(csp.comune, 'CIVITAVECCHIA');
  assert.equal(a.scioperi.find((s) => s.id === 'c999005').esclude_trasporti, true);

  // Secondo giro con gli stessi dati: nessun dettaglio riletto, nessun cambiamento.
  fonte.riserva.richieste.length = 0;
  const giro2 = await aggiorna(opz(dir, 'errore500', '2026-11-12T09:30:00Z'));
  assert.equal(giro2.ok, true);
  assert.equal(giro2.cambiato, false);
  // Si rilegge solo lo sciopero scartato (luogo non riconosciuto), che non viene salvato.
  assert.deepEqual(fonte.riserva.richieste.filter((x) => x.includes('dettaglio-sciopero')), ['/calendario-scioperi/dettaglio-sciopero/999004'], 'i dettagli già letti non si rileggono');

  // La Commissione revoca Securpol: revoca scritta, anche per uno sciopero preso da lei.
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 999002 ? { ...x, stato: 'revocato' } : x));
  const giro3 = await aggiorna(opz(dir, 'errore500', '2026-11-12T10:00:00Z'));
  assert.equal(giro3.ok, true);
  const securpol = leggi(dir, 'scioperi.json').scioperi.find((s) => s.id === 'c999002');
  assert.equal(securpol.stato, 'revocato');
  assert.equal(securpol.revoca_esplicita, true);
});

test('uno sciopero della Commissione che sparisce: niente per 24 ore, poi «tolto»', async () => {
  const dir = await archivioDalMinistero();
  fonte.riserva.guasta = false;
  fonte.riserva.righe = righeBase();
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-12T09:00:00Z'))).ok, true);
  // Una lettura senza CSP: resta confermato, e si salva l'ora della prima assenza.
  fonte.riserva.righe = righeBase().filter((x) => x.nodo !== 999003);
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-12T12:00:00Z'))).ok, true);
  let csp = leggi(dir, 'scioperi.json').scioperi.find((s) => s.id === 'c999003');
  assert.equal(csp.stato, 'confermato', 'una lettura incompleta non cambia lo stato');
  assert.equal(csp.assente_dal, '2026-11-12T12:00:00.000Z');
  // Ricompare: l'assenza si dimentica.
  fonte.riserva.righe = righeBase();
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-12T12:30:00Z'))).ok, true);
  assert.equal(leggi(dir, 'scioperi.json').scioperi.find((s) => s.id === 'c999003').assente_dal, undefined);
  // Sparisce di nuovo e resta assente: dopo 22 ore ancora confermato, dopo più di 24 ore tolto.
  fonte.riserva.righe = righeBase().filter((x) => x.nodo !== 999003);
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-12T13:00:00Z'))).ok, true);
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-13T11:00:00Z'))).ok, true);
  assert.equal(leggi(dir, 'scioperi.json').scioperi.find((s) => s.id === 'c999003').stato, 'confermato');
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-13T13:30:00Z'))).ok, true);
  csp = leggi(dir, 'scioperi.json').scioperi.find((s) => s.id === 'c999003');
  assert.equal(csp.stato, 'revocato');
  assert.match(csp.storia.at(-1).testo, /calendario della Commissione di garanzia/);
  assert.notEqual(csp.revoca_esplicita, true);
});

test('quando il Ministero torna: lo sciopero già preso dalla Commissione prende il codice del Ministero e tiene pagina e UID', async () => {
  const dir = await archivioDalMinistero();
  fonte.riserva.guasta = false;
  fonte.riserva.righe = righeBase();
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-12T09:00:00Z'))).ok, true);
  const genova = leggi(dir, 'scioperi.json').scioperi.find((s) => s.id === 'c999001');
  const torna = await aggiorna(opz(dir, 'con-genova', '2026-11-12T10:00:00Z'));
  assert.equal(torna.ok, true);
  assert.equal(torna.pubblica, true);
  const a = leggi(dir, 'scioperi.json');
  validaArchivio(a);
  const s = a.scioperi.find((x) => x.slug === genova.slug);
  assert.equal(s.id, 'm2611021015');
  assert.equal(s.fonte, undefined);
  assert.equal(s.ics_uid, 'mit-c999001');
  assert.equal(s.stato, 'confermato');
  assert.deepEqual(s.cgsse, { nodo: '999001', modalita: 'dalle ore 11.30 alle ore 15.30' }, 'si tiene il numero della Commissione, con i suoi orari');
  assert.equal(a.scioperi.filter((x) => x.inizio === '2026-11-15' && x.settore_slug === 'bus-metro').length, 1, 'nessun doppione');
  // Gli altri presi dalla Commissione restano (il Ministero non li ha, ma non vuol dire che siano revocati).
  assert.equal(a.scioperi.find((x) => x.id === 'c999003').stato, 'confermato');
  const st = leggi(dir, 'stato.json');
  assert.equal(st.fonte_attiva, 'mit');
});

test('anche la Commissione guasta, senza tabella o con testo ostile: dati intatti, fonte guasta, messaggio con tutte e due', async () => {
  for (const guasto of ['errore', 'senza-tabella', 'ostile']) {
    const dir = await archivioDalMinistero();
    const prima = readFileSync(join(dir, 'scioperi.json'), 'utf8');
    fonte.riserva.guasta = guasto === 'errore';
    fonte.riserva.senzaTabella = guasto === 'senza-tabella';
    fonte.riserva.righe = guasto === 'ostile' ? [...righeBase(), r(999009, '2026-11-20', 'Taxi', 'TAXI &lt;script&gt;alert(1)&lt;/script&gt;', 'ROMA', 'Uti')] : righeBase();
    const esito = await aggiorna(opz(dir, 'errore500', '2026-11-12T09:00:00Z'));
    fonte.riserva.guasta = false;
    fonte.riserva.senzaTabella = false;
    assert.equal(esito.ok, false, guasto);
    assert.equal(readFileSync(join(dir, 'scioperi.json'), 'utf8'), prima, `${guasto}: i dati non devono cambiare`);
    const st = leggi(dir, 'stato.json');
    assert.ok(st.fonte_guasta_dal);
    assert.match(st.ultimo_errore.messaggio, /HTTP 500.*Commissione di garanzia/);
  }
});

test('lettura a finestre: più di 15 scioperi si dividono finché ogni risposta sta in una pagina, nessuno si perde', async () => {
  fonte.riserva.guasta = false;
  const tanti = [];
  for (let i = 0; i < 40; i++) tanti.push(r(500000 + i, `2027-01-${String(1 + (i % 20)).padStart(2, '0')}`, 'Trasporto aereo', `AZIENDA${i}`, 'ROMA', 'Uiltrasporti'));
  // Lo stesso giorno 17 scioperi di settori diversi: si divide anche per settore.
  for (let i = 0; i < 17; i++) tanti.push(r(600000 + i, '2027-02-10', i < 9 ? 'Trasporto aereo' : 'Trasporto ferroviario', `DITTA${i}`, 'MILANO', 'Orsa'));
  fonte.riserva.righe = tanti;
  const cal = await leggiCalendario({ oggi: '2026-12-20', base: `${fonte.url}/calendario-scioperi`, scarica: async (u) => (await fetch(u)).text() });
  assert.equal(cal.attive.length, tanti.length);
  assert.deepEqual(cal.avvisi, []);
  assert.equal(new Set(cal.attive.map((x) => x.nodo)).size, tanti.length);
});

test('lettura a finestre: gli scioperi di più giorni a cavallo di un taglio, i generali senza spunta e i «plurisettoriali» non si perdono', async () => {
  fonte.riserva.guasta = false;
  const base = `${fonte.url}/calendario-scioperi`;
  const scaricaPagina = async (u) => (await fetch(u)).text();
  const tanti = [];
  // Quaranta scioperi aerei, uno al giorno, e tre di più giorni: ovunque cada il taglio, qualcuno resta a cavallo.
  for (let i = 0; i < 40; i++) tanti.push(r(500000 + i, `2027-0${1 + Math.floor(i / 28)}-${String(1 + (i % 28)).padStart(2, '0')}`, 'Trasporto aereo', `AZIENDA${i}`, 'ROMA', 'Uiltrasporti'));
  for (let i = 0; i < 26; i++) tanti.push({ ...r(510000 + i, `2027-01-${String(2 + i).padStart(2, '0')}`, 'Trasporto aereo', `DUEGIORNI${i}`, 'MILANO', 'Orsa'), a: `2027-01-${String(3 + i).padStart(2, '0')}` });
  tanti.push(r(520001, '2027-02-01', 'PLURISETTORIALE TRASPORTI', 'AZIENDE DEL SETTORE', '', 'Usb Lavoro Privato'));
  tanti.push(r(520002, '2027-02-02', 'Generale nazionale', 'TUTTE LE CATEGORIE', '', 'Cobas', { senzaSpunta: true }));
  tanti.push(r(520003, '2027-02-03', 'Generale nazionale', 'TUTTE LE CATEGORIE', '', 'Cgil'));
  fonte.riserva.righe = tanti;
  const cal = await leggiCalendario({ oggi: '2026-12-20', base, scarica: scaricaPagina });
  assert.deepEqual(tanti.map((x) => String(x.nodo)).filter((n) => !cal.attive.some((x) => x.nodo === n)), []);
  assert.deepEqual(cal.avvisi, []);
  assert.deepEqual(settoreDaCgsse('PLURISETTORIALE TRASPORTI'), { settore: 'Plurisettoriale', coinvolti: null });
  assert.deepEqual(settoreDaCgsse('Circolazione e sicurezza stradale'), { settore: 'Circolazione e sicurezza stradale', coinvolti: ['autostrade'] });
});

// ---------------------------------------------------------------------------------------------------------------
// Il Ministero funziona, ma toglie uno sciopero senza scriverlo come revocato: si chiede alla Commissione

/** Un Ministero che risponde con la pagina indicata, e la finta Commissione di prima. */
async function conMinistero(pagina, dir, adesso) {
  const server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=UTF-8' }); res.end(pagina); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    return await aggiorna(opz(dir, 'ok', adesso, { fonteUrl: `http://127.0.0.1:${server.address().port}/scioperi` }));
  } finally { server.close(); }
}
const cerca = (dir, id) => leggi(dir, 'scioperi.json').scioperi.find((s) => s.id === id);

test('tolto dal Ministero ma in programma per la Commissione: non diventa «revocato», e una revoca dedotta per errore si corregge', async () => {
  const dir = await archivioDalMinistero();
  fonte.riserva.guasta = false;
  fonte.riserva.righe = righeBase();
  // ATVO (8598) sparisce dal Ministero; la Commissione lo ha ancora (381917).
  assert.equal((await conMinistero(paginaSenza(8598), dir, '2026-11-11T10:00:00Z')).ok, true);
  let atvo = cerca(dir, '8598');
  assert.equal(atvo.stato, 'confermato');
  assert.equal(atvo.assente_dal, undefined);
  assert.equal(atvo.cgsse.nodo, '381917');
  assert.equal(atvo.cgsse.solo, true);
  // La Commissione non risponde: resta com'era, anche dopo più di un giorno.
  fonte.riserva.guasta = true;
  const guasta = await conMinistero(paginaSenza(8598), dir, '2026-11-12T12:00:00Z');
  assert.equal(guasta.ok, true, 'la Commissione guasta non ferma l\'aggiornamento');
  assert.match(guasta.avvisi.join(' '), /Commissione non letto/);
  assert.equal(cerca(dir, '8598').stato, 'confermato');
  // La Commissione lo revoca: revoca scritta, con la fonte giusta.
  fonte.riserva.guasta = false;
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 381917 ? { ...x, stato: 'revocato' } : x));
  assert.equal((await conMinistero(paginaSenza(8598), dir, '2026-11-12T12:30:00Z')).ok, true);
  atvo = cerca(dir, '8598');
  assert.equal(atvo.stato, 'revocato');
  assert.equal(atvo.revoca_esplicita, true);

  // Il caso del 23 novembre 2026: il vecchio programma lo aveva dato per revocato solo perché era sparito.
  const altra = await archivioDalMinistero();
  const a = leggi(altra, 'scioperi.json');
  Object.assign(a.scioperi.find((s) => s.id === '8598'), { stato: 'revocato', rimosso_il: '2026-11-11T09:30:00.000Z' });
  writeFileSync(join(altra, 'scioperi.json'), JSON.stringify(a));
  fonte.riserva.righe = righeBase();
  assert.equal((await conMinistero(paginaSenza(8598), altra, '2026-11-11T10:00:00Z')).ok, true);
  assert.equal(cerca(altra, '8598').stato, 'revocato', 'le revoche dedotte si ricontrollano una volta al giorno');
  assert.equal((await conMinistero(paginaSenza(8598), altra, '2026-11-12T00:10:00Z')).ok, true);
  assert.equal(cerca(altra, '8598').stato, 'confermato');
  assert.match(cerca(altra, '8598').storia.at(-1).testo, /Per la Commissione di garanzia è ancora in programma/);
  // Il Ministero lo rimette: torna uno sciopero come gli altri, con il numero della Commissione.
  assert.equal((await conMinistero(PAGINA_MIT, altra, '2026-11-12T01:00:00Z')).ok, true);
  assert.equal(cerca(altra, '8598').cgsse.solo, undefined);
});

test('tolto dal Ministero e sconosciuto alla Commissione: 24 ore di prudenza, poi «revocato»', async () => {
  const dir = await archivioDalMinistero();
  fonte.riserva.guasta = false;
  fonte.riserva.righe = [];
  assert.equal((await conMinistero(paginaSenza(8598), dir, '2026-11-11T10:00:00Z')).ok, true);
  assert.equal(cerca(dir, '8598').stato, 'confermato');
  assert.equal(cerca(dir, '8598').assente_dal, '2026-11-11T10:00:00.000Z');
  assert.equal((await conMinistero(paginaSenza(8598), dir, '2026-11-12T09:30:00Z')).ok, true);
  assert.equal(cerca(dir, '8598').stato, 'confermato');
  assert.equal((await conMinistero(paginaSenza(8598), dir, '2026-11-12T10:30:00Z')).ok, true);
  const s = cerca(dir, '8598');
  assert.equal(s.stato, 'revocato');
  assert.equal(s.revoca_esplicita, undefined, 'è una deduzione: il sito lo spiega');
  validaArchivio(leggi(dir, 'scioperi.json'));
});

test('uno sciopero che ha solo la Commissione: la sua revoca si vede anche mentre il Ministero funziona', async () => {
  const dir = await archivioDalMinistero();
  fonte.riserva.guasta = false;
  fonte.riserva.righe = righeBase();
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-12T09:00:00Z'))).ok, true);
  assert.equal(cerca(dir, 'c999002').stato, 'confermato');
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 999002 ? { ...x, stato: 'revocato' } : x));
  assert.equal((await aggiorna(opz(dir, 'ok', '2026-11-12T10:00:00Z'))).ok, true);
  assert.equal(cerca(dir, 'c999002').stato, 'revocato');
  assert.equal(cerca(dir, 'c999002').revoca_esplicita, true);
  assert.equal(cerca(dir, 'c999003').stato, 'confermato');
});

const ENAV_NAPOLI = { nodo: 999010, da: '2026-11-20', a: '2026-11-20', settore: 'Trasporto aereo', azienda: 'ENAV', ambito: 'NAPOLI', sindacato: 'Uiltrasporti', modalita: 'dalle ore 10.00 alle ore 14.00', stato: 'attivo', rilevanza: 'Locale', proclamazione: '2026-10-28', note: '' };
const enavMit = (luogo, extra = {}) => rigaMit({
  inizio: '20/11/2026', settore: 'Aereo', rilevanza: 'Nazionale', regione: 'Italia', provincia: 'Tutte', modalita: '4 ORE: DALLE 10.00 ALLE 14.00',
  sindacati: 'RSA UILT-UIL', categoria: `PERSONALE SOC. ENAV APT ${luogo}`, proclamazione: '28/10/2026', ricezione: `29/10/2026 10:${luogo.length + 10}`, ...extra,
});
/** L'archivio con dentro gli scioperi presi dalla Commissione mentre il Ministero era guasto. */
async function conRiserva(...righe) {
  const dir = await archivioDalMinistero();
  Object.assign(fonte.riserva, { guasta: false, rotte: [], righe: [...righeBase(), ...righe] });
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-12T09:00:00Z'))).ok, true);
  return dir;
}

test('due aeroporti ENAV lo stesso giorno: la revoca di uno non passa all\'altro', async () => {
  let dir = await conRiserva(ENAV_NAPOLI);
  assert.equal(cerca(dir, 'c999010').stato, 'confermato');
  // Il Ministero elenca come revocato quello di Linate, che il sito non aveva mai visto.
  assert.equal((await conMinistero(paginaCon(enavMit('LINATE', { stato: REVOCATO })), dir, '2026-11-12T10:00:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999010').stato, 'confermato');
  // Quello di Napoli, con la stessa data di proclamazione, è proprio lui.
  assert.equal((await conMinistero(paginaCon(enavMit('NAPOLI', { stato: REVOCATO })), dir, '2026-11-12T10:30:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999010').stato, 'revocato');
  assert.equal(cerca(dir, 'c999010').revoca_esplicita, 'mit');
  // Proclamato in un'altra data: è un altro sciopero, decide la scheda della Commissione.
  dir = await conRiserva(ENAV_NAPOLI);
  assert.equal((await conMinistero(paginaCon(enavMit('NAPOLI', { stato: REVOCATO, proclamazione: '02/10/2026' })), dir, '2026-11-12T10:00:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999010').stato, 'confermato');
  // Regioni diverse: mai lo stesso sciopero, anche se il nome dell'azienda è uguale.
  const p = (regione, provincia) => profiloSciopero({ inizio: '2026-11-20', settore_slug: 'aerei', coinvolti: ['aerei'], categoria: 'PERSONALE SOC. ENAV', sindacati: 'UILT-UIL', regione, provincia, zona_tipo: 'provincia', proclamazione: '2026-10-28' });
  assert.equal(punteggio(p('Campania', 'Napoli'), p('Lombardia', 'Milano')), -1);
  assert.equal(stessoSciopero(p('Campania', 'Napoli'), p('Campania', 'Napoli')), true);
  assert.equal(stessoSciopero(p('Campania', 'Napoli'), { ...p('Campania', 'Napoli'), proclamazione: null }), false);
  // Stessa regione ma due città, o la regione intera e una città: non è sicuro.
  assert.equal(stessoSciopero(p('Lombardia', 'Milano'), p('Lombardia', 'Varese')), false);
  assert.equal(stessoSciopero(p('Lombardia', 'Milano'), p('Lombardia', 'Tutte')), false);
  assert.equal(stessoSciopero(p('Lombardia', 'Tutte'), p('Lombardia', 'Tutte')), true);
  // Due scioperi nazionali dello stesso sindacato, di due aziende: non è lo stesso.
  const naz = (categoria) => profiloSciopero({ inizio: '2026-11-20', settore_slug: 'aerei', coinvolti: ['aerei'], categoria, sindacati: 'UILT-UIL', regione: 'Italia', provincia: null, zona_tipo: 'nazionale', proclamazione: '2026-10-28' });
  assert.equal(stessoSciopero(naz('PERSONALE SOC. ENAV'), naz('PERSONALE SOC. TECHNO SKY')), false);
  assert.equal(stessoSciopero(naz('PERSONALE SOC. ENAV'), naz('ENAV')), true);
});

test('uno sciopero tolto dal Ministero non prende lo stato di un altro dello stesso giorno', async () => {
  const dir = await archivioDalMinistero();
  const due = paginaCon(enavMit('LINATE'), enavMit('NAPOLI'));
  Object.assign(fonte.riserva, { guasta: false, rotte: [], righe: righeBase() });
  assert.equal((await conMinistero(due, dir, '2026-11-11T10:00:00Z')).ok, true);
  const linate = leggi(dir, 'scioperi.json').scioperi.find((s) => /LINATE/.test(s.categoria)).id;
  // Linate sparisce; la Commissione ha solo Napoli, revocato: è la riga dell'altro sciopero, che il Ministero ha ancora.
  fonte.riserva.righe = [...righeBase(), { ...ENAV_NAPOLI, stato: 'revocato' }];
  assert.equal((await conMinistero(paginaCon(enavMit('NAPOLI')), dir, '2026-11-11T11:00:00Z')).ok, true);
  assert.equal(cerca(dir, linate).stato, 'confermato');
  assert.equal(cerca(dir, linate).cgsse, undefined);
  assert.equal(cerca(dir, linate).assente_dal, '2026-11-11T11:00:00.000Z', 'valgono le 24 ore di prudenza');
  // Una riga libera, ma di uno sciopero proclamato in un'altra data: non è lui.
  fonte.riserva.righe = [...righeBase(), ENAV_NAPOLI, { ...ENAV_NAPOLI, nodo: 999011, ambito: 'MILANO', proclamazione: '2026-10-02' }];
  assert.equal((await conMinistero(paginaCon(enavMit('NAPOLI')), dir, '2026-11-11T11:30:00Z')).ok, true);
  assert.equal(cerca(dir, linate).cgsse, undefined);
  fonte.riserva.righe = [...righeBase(), ENAV_NAPOLI, { ...ENAV_NAPOLI, nodo: 999011, ambito: 'MILANO' }];
  assert.equal((await conMinistero(paginaCon(enavMit('NAPOLI')), dir, '2026-11-11T12:00:00Z')).ok, true);
  assert.deepEqual(cerca(dir, linate).cgsse, { nodo: '999011', modalita: 'dalle ore 10.00 alle ore 14.00', solo: true });
  assert.equal(cerca(dir, linate).assente_dal, undefined, 'confermato: l\'assenza non conta più');
});

test('uno sciopero di due giorni non prende la riga di quello di un giorno solo', async () => {
  const dir = await archivioDalMinistero();
  const enav = (extra) => enavMit('LINATE', { categoria: 'PERSONALE SOC. ENAV', ...extra });
  Object.assign(fonte.riserva, { guasta: false, rotte: [], righe: righeBase() });
  assert.equal((await conMinistero(paginaCon(enav({ fine: '21/11/2026' }), enav({ ricezione: '29/10/2026 11:11' })), dir, '2026-11-11T10:00:00Z')).ok, true);
  const uno = leggi(dir, 'scioperi.json').scioperi.find((s) => s.categoria === 'PERSONALE SOC. ENAV' && s.inizio === '2026-11-20' && s.fine === '2026-11-20').id;
  fonte.riserva.righe = [...righeBase(), { ...ENAV_NAPOLI, nodo: 999012, ambito: '', rilevanza: 'Nazionale' }];
  assert.equal((await conMinistero(paginaCon(enav({ fine: '21/11/2026' })), dir, '2026-11-11T11:00:00Z')).ok, true);
  assert.equal(cerca(dir, uno).cgsse?.nodo, '999012');
});

test('la Commissione cambia pagina e tutte le schede risultano vuote: nessuno sciopero si dà per tolto', async () => {
  const dir = await conRiserva();
  fonte.riserva.righe = [];
  for (const ora of ['2026-11-12T10:00:00Z', '2026-11-13T11:00:00Z', '2026-11-14T11:00:00Z']) {
    const giro = await conMinistero(PAGINA_MIT, dir, ora);
    assert.equal(giro.ok, true);
    assert.match(giro.avvisi.join(' '), /schede vuote/);
  }
  const suoi = leggi(dir, 'scioperi.json').scioperi.filter((s) => s.fonte === 'cgsse' && s.fine >= '2026-11-14');
  assert.ok(suoi.length >= 3);
  for (const s of suoi) assert.deepEqual([s.stato, s.assente_dal], ['confermato', undefined], s.id);
});

test('una scheda della Commissione che non si legge non ferma le altre; una che non c\'è più conta dopo 24 ore', async () => {
  const dir = await conRiserva();
  // La prima (999001, Genova) è rotta: la revoca della seconda si vede lo stesso.
  Object.assign(fonte.riserva, { rotte: [999001], righe: righeBase().map((x) => (x.nodo === 999002 ? { ...x, stato: 'revocato' } : x)) });
  const giro = await conMinistero(PAGINA_MIT, dir, '2026-11-12T10:00:00Z');
  assert.equal(giro.ok, true);
  assert.match(giro.avvisi.join(' '), /Commissione non letto per uno sciopero/);
  assert.equal(cerca(dir, 'c999002').stato, 'revocato');
  assert.equal(cerca(dir, 'c999001').stato, 'confermato');
  // Tutte rotte: dopo tre di fila si smette di chiedere.
  Object.assign(fonte.riserva, { rotte: [999001, 999003, 999004, 999005], richieste: [] });
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-12T10:30:00Z')).ok, true);
  assert.ok(fonte.riserva.richieste.length <= 3);
  // La Commissione toglie quello di Civitavecchia: resta per 24 ore, poi si considera tolto. Se torna, si ricomincia a contare.
  Object.assign(fonte.riserva, { rotte: [], righe: righeBase().filter((x) => x.nodo !== 999003) });
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-12T11:00:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999003').assente_dal, '2026-11-12T11:00:00.000Z');
  fonte.riserva.righe = righeBase();
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-12T12:00:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999003').assente_dal, undefined);
  fonte.riserva.righe = righeBase().filter((x) => x.nodo !== 999003);
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-12T13:00:00Z')).ok, true);
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-13T12:30:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999003').stato, 'confermato');
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-13T13:30:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999003').stato, 'revocato');
  assert.equal(cerca(dir, 'c999003').storia.at(-1).testo, 'Non è più presente nel calendario della Commissione di garanzia.');
  // La scheda torna: lo si rivede al primo giro del giorno dopo.
  fonte.riserva.righe = righeBase();
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-13T14:00:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999003').stato, 'revocato');
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-14T00:10:00Z')).ok, true);
  assert.equal(cerca(dir, 'c999003').stato, 'confermato');
  assert.equal(cerca(dir, 'c999003').storia.at(-1).testo, 'È di nuovo nel calendario della Commissione di garanzia.');
  validaArchivio(leggi(dir, 'scioperi.json'));
});

test('orari e giorno cambiati sulla scheda di uno sciopero che ha solo la Commissione: si vedono anche con il Ministero in funzione', async () => {
  const dir = await conRiserva();
  const prima = cerca(dir, 'c999003');
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-12T10:00:00Z')).ok, true);
  assert.deepEqual({ ...cerca(dir, 'c999003'), visto_ultimo: null }, { ...prima, visto_ultimo: null }, 'riletto uguale: non cambia niente');
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 999003 ? { ...x, modalita: 'dalle ore 9.00 alle ore 17.00' } : x));
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-12T10:30:00Z')).ok, true);
  assert.deepEqual([cerca(dir, 'c999003').orario.dalle, cerca(dir, 'c999003').orario.alle], ['09:00', '17:00']);
  // La scheda resta senza gli orari: si tengono quelli che c'erano. Una nota lunga non ferma l'aggiornamento del Ministero.
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 999003 ? { ...x, modalita: '', note: 'nota '.repeat(220).trim() } : x));
  const lunga = await conMinistero(PAGINA_MIT, dir, '2026-11-12T10:45:00Z');
  assert.deepEqual([lunga.ok, lunga.riserva], [true, undefined]);
  assert.deepEqual([cerca(dir, 'c999003').orario.dalle, cerca(dir, 'c999003').note.length], ['09:00', 1099]);
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 999003 ? { ...x, da: '2026-11-24', a: '2026-11-24' } : x));
  assert.equal((await conMinistero(PAGINA_MIT, dir, '2026-11-12T11:00:00Z')).ok, true);
  assert.deepEqual([cerca(dir, 'c999003').stato, cerca(dir, 'c999003').inizio, cerca(dir, 'c999003').inizio_precedente], ['differito', '2026-11-24', '2026-11-17']);
  validaArchivio(leggi(dir, 'scioperi.json'));
});

test('rinviato dal Ministero mentre la Commissione lo dà ancora in programma: vale il rinvio', async () => {
  const dir = await archivioDalMinistero();
  Object.assign(fonte.riserva, { guasta: false, rotte: [], righe: righeBase() });
  const vecchio = cerca(dir, '8598');
  const nuovo = rigaMit({ inizio: '27/11/2026', settore: vecchio.settore, rilevanza: vecchio.rilevanza, regione: vecchio.regione, provincia: vecchio.provincia, modalita: vecchio.modalita, sindacati: vecchio.sindacati, categoria: vecchio.categoria, proclamazione: '10/11/2026', ricezione: '11/11/2026 09:40' });
  const pagina = paginaSenza(8598).replace('</tbody>', () => `${nuovo}\n</tbody>`);
  assert.equal((await conMinistero(pagina, dir, '2026-11-11T10:00:00Z')).ok, true);
  const s = cerca(dir, '8598');
  assert.equal(s.stato, 'differito');
  assert.equal(leggi(dir, 'scioperi.json').scioperi.find((x) => x.slug === s.differito_a).inizio, '2026-11-27');
  // Se il giorno dopo la Commissione lo dà ancora in programma erano due scioperi: tornano tutti e due.
  assert.equal((await conMinistero(pagina, dir, '2026-11-11T12:00:00Z')).ok, true);
  assert.equal(cerca(dir, '8598').stato, 'differito');
  assert.equal((await conMinistero(pagina, dir, '2026-11-12T00:10:00Z')).ok, true);
  assert.deepEqual([cerca(dir, '8598').stato, cerca(dir, '8598').differito_a, cerca(dir, '8598').cgsse.solo], ['confermato', undefined, true]);
});

test('la Commissione sposta un suo sciopero e il Ministero lo pubblica nello stesso momento: resta una pagina sola', async () => {
  const dir = await conRiserva();
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 999001 ? { ...x, da: '2026-11-22', a: '2026-11-22' } : x));
  const pagina = paginaCon(rigaMit({
    inizio: '22/11/2026', settore: 'Trasporto pubblico locale', rilevanza: 'Locale', regione: 'Liguria', provincia: 'Genova', modalita: '4 ORE: DALLE 11.30 ALLE 15.30',
    sindacati: 'UGL AUTOFERROTRANVIERI', categoria: 'PERSONALE SOC. AMT DI GENOVA', proclamazione: '02/11/2026', ricezione: '02/11/2026 10:15',
  }));
  assert.equal((await conMinistero(pagina, dir, '2026-11-12T10:00:00Z')).ok, true);
  const genova = leggi(dir, 'scioperi.json').scioperi.filter((s) => s.provincia === 'Genova' && s.settore_slug === 'bus-metro' && s.fine >= '2026-11-12');
  assert.deepEqual(genova.map((s) => [s.id, s.inizio, s.stato]), [['m2611021015', '2026-11-22', 'confermato']]);
});

test('gli orari presi dalla Commissione non restano quando il Ministero cambia i suoi, e una volta al giorno si rileggono', async () => {
  const dir = await conRiserva();
  assert.equal((await aggiorna(opz(dir, 'con-genova', '2026-11-12T10:00:00Z'))).ok, true);
  assert.equal(cerca(dir, 'm2611021015').cgsse.modalita, 'dalle ore 11.30 alle ore 15.30');
  // La Commissione corregge la sua scheda: si vede al primo giro del giorno dopo, non a ogni giro.
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 999001 ? { ...x, modalita: 'dalle ore 12.00 alle ore 16.00' } : x));
  assert.equal((await aggiorna(opz(dir, 'con-genova', '2026-11-12T10:30:00Z'))).ok, true);
  assert.equal(cerca(dir, 'm2611021015').cgsse.modalita, 'dalle ore 11.30 alle ore 15.30');
  assert.equal((await aggiorna(opz(dir, 'con-genova', '2026-11-13T00:10:00Z'))).ok, true);
  assert.equal(cerca(dir, 'm2611021015').cgsse.modalita, 'dalle ore 12.00 alle ore 16.00');
  // Il Ministero cambia i suoi: quelli della Commissione valevano per il testo di prima.
  const pagina = paginaCon(rigaMit({
    inizio: '15/11/2026', settore: 'Trasporto pubblico locale', rilevanza: 'Locale', regione: 'Liguria', provincia: 'Genova', modalita: '4 ORE: DALLE 17.00 ALLE 21.00',
    sindacati: 'UGL AUTOFERROTRANVIERI', categoria: 'PERSONALE SOC. AMT DI GENOVA', proclamazione: '02/11/2026', ricezione: '02/11/2026 10:15',
  }));
  assert.equal((await conMinistero(pagina, dir, '2026-11-13T01:00:00Z')).ok, true);
  assert.deepEqual([cerca(dir, 'm2611021015').orario.dalle, cerca(dir, 'm2611021015').cgsse], ['17:00', { nodo: '999001', modalita: '' }]);
  fonte.riserva.righe = righeBase().map((x) => (x.nodo === 999001 ? { ...x, modalita: 'dalle ore 17.00 alle ore 21.00' } : x));
  assert.equal((await conMinistero(pagina, dir, '2026-11-14T00:10:00Z')).ok, true);
  assert.equal(cerca(dir, 'm2611021015').cgsse.modalita, 'dalle ore 17.00 alle ore 21.00');
  validaArchivio(leggi(dir, 'scioperi.json'));
});

test('tutti gli scioperi segnati come revocati in un colpo solo: non ci si crede, i dati restano', async () => {
  const dir = await archivioDalMinistero();
  const prima = readFileSync(join(dir, 'scioperi.json'), 'utf8');
  const giro = await conMinistero(PAGINA_MIT.replaceAll('data-stato="In Programma"', `data-stato="${REVOCATO}"`), dir, '2026-11-11T10:00:00Z');
  assert.notEqual(giro.riserva, undefined, 'si passa alla Commissione');
  assert.ok(JSON.parse(readFileSync(join(dir, 'scioperi.json'), 'utf8')).scioperi.filter((s) => s.stato === 'revocato').length <= JSON.parse(prima).scioperi.filter((s) => s.stato === 'revocato').length + 1);
  const senza = await aggiorna(opz(dir, 'ok', '2026-11-11T11:00:00Z', { riservaUrl: '' }));
  assert.equal(senza.ok, true);
  // Molti insieme invece possono capitare (un accordo, un'ordinanza): valgono subito.
  const uno = await conMinistero(PAGINA_MIT.replace(/data-stato="In Programma"/g, (x, i) => (i % 3 === 0 ? x : `data-stato="${REVOCATO}"`)), await archivioDalMinistero(), '2026-11-11T12:00:00Z');
  assert.deepEqual([uno.ok, uno.riserva], [true, undefined]);
  assert.ok(uno.diff.rimossi.length >= 5);
  assert.equal((await conMinistero(conStato(PAGINA_MIT, 'PERSONALE SOC. ATVO DI VENEZIA', REVOCATO), dir, '2026-11-11T12:00:00Z')).ok, true);
  assert.equal(cerca(dir, '8598').stato, 'revocato');
});

test('build: la pagina di uno sciopero preso dalla Commissione cita la Commissione, con il link alla sua scheda', async () => {
  const dir = await archivioDalMinistero();
  fonte.riserva.guasta = false;
  fonte.riserva.righe = righeBase();
  assert.equal((await aggiorna(opz(dir, 'errore500', '2026-11-12T09:00:00Z'))).ok, true);
  const { build } = await import('../scripts/build.mjs');
  const uscita = nuovaCartella();
  await build({ dataDir: dir, uscita, oggi: '2026-11-12', immagini: false, log: () => {}, ambiente: {}, pubblicazione: false });
  const a = leggi(dir, 'scioperi.json');
  const genova = a.scioperi.find((s) => s.id === 'c999001');
  const html = readFileSync(join(uscita, 'sciopero', genova.slug, 'index.html'), 'utf8');
  assert.match(html, /Il testo ufficiale della Commissione di garanzia/);
  assert.match(html, /href="https:\/\/cgsse\.it\/calendario-scioperi\/dettaglio-sciopero\/999001"/);
  assert.doesNotMatch(html, /Il testo ufficiale del Ministero/);
  const amtab = a.scioperi.find((s) => s.id === '8605');
  const htmlAmtab = readFileSync(join(uscita, 'sciopero', amtab.slug, 'index.html'), 'utf8');
  assert.match(htmlAmtab, /La Commissione di garanzia lo segna come revocato/);
  // Nei file .ics le righe lunghe vanno a capo con «CRLF + spazio»: si riuniscono prima di cercare il testo.
  const ics = readFileSync(join(uscita, 'ics', 'sciopero', `${genova.slug}.ics`), 'utf8').replace(/\r\n /g, '');
  assert.match(ics, /Commissione di garanzia/);
  const stato = readFileSync(join(uscita, 'stato', 'index.html'), 'utf8');
  assert.match(stato, /Il calendario del Ministero non risponde/);
});
