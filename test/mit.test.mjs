// Il calendario del Ministero (pagina nuova, 23 dicembre 2026): lettura, validazione e codici, anche con dati sbagliati o ostili.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analizzaPaginaMit, leggiCalendarioMit, urlCalendarioMit, statoMit, assegnaCodici, somiglianza, ErroreMit, MIT_CALENDARIO } from '../scripts/lib/mit.mjs';
import { pulisciTesto, contieneMarkup } from '../scripts/lib/pulizia.mjs';
import { validaElementi } from '../scripts/lib/valida.mjs';
import { normalizza } from '../scripts/lib/normalizza.mjs';
import { rigaMit } from '../scripts/fonte-finta.mjs';
import { PAGINA_MIT, elementiDi, paginaCon, archivioDiProva, FINTI } from './aiuto.mjs';

const OGGI = '2026-11-11';
const VERA = readFileSync(new URL('./fixtures/mit-pagina-reale.html', import.meta.url), 'utf8');
const valida = (pagina, opz = {}) => validaElementi(elementiDi(pagina), { oggi: OGGI, ...opz });

test('la pagina vera del Ministero: righe, note, scioperi revocati, data di aggiornamento', () => {
  const p = analizzaPaginaMit(VERA);
  assert.equal(p.aggiornatoAl, '23/12/2026');
  assert.equal(p.totale, null);
  assert.equal(p.altrePagine, false);
  assert.equal(p.righe.length, 7);
  assert.ok(p.righe.every((r) => r.sospetti.length === 0));
  const anm = p.righe[1].campi;
  assert.equal(anm.inizio, '15/01/2027');
  assert.equal(anm.categoria, 'PERSONALE SOC. ANM DI NAPOLI');
  assert.equal(anm.provincia, 'Napoli');
  assert.match(anm.ricezione, /^\d\d\/\d\d\/2026 \d\d:\d\d$/);
  assert.match(p.righe[3].campi.note, /^\*PER TPL SOCC/);
  assert.deepEqual(p.righe.map((r) => statoMit(r.campi.stato)), ['attivo', 'attivo', 'attivo', 'attivo', 'revocato', 'revocato', 'attivo']);
  // La riga del 2017 che «finisce» nel 2107 si salta senza avvisi: le altre valgono.
  const v = validaElementi(p.righe, { oggi: '2026-12-23' });
  assert.equal(v.ok, true, v.errori.join('; '));
  assert.equal(v.record.length, 6);
  assert.deepEqual(v.avvisi, []);
});

test('i dati di prova si leggono per intero e sono validi', () => {
  const p = analizzaPaginaMit(PAGINA_MIT);
  assert.equal(p.righe.length, 32);
  assert.deepEqual(p.righe[0].campi, {
    inizio: '10/11/2026', fine: '10/11/2026', sindacati: p.righe[0].campi.sindacati, settore: 'Trasporto pubblico locale', categoria: 'PERSONALE SOC. BUSITALIA RAIL SERVICE - B.U. CALABRIA',
    modalita: '4 ORE: DALLE 09.59 ALLE 13.59', rilevanza: p.righe[0].campi.rilevanza, proclamazione: p.righe[0].campi.proclamazione, ricezione: p.righe[0].campi.ricezione, note: '', stato: 'In Programma', regione: 'Calabria', provincia: 'Cosenza',
  });
  const v = valida(PAGINA_MIT);
  assert.equal(v.ok, true, v.errori.join('; '));
  assert.equal(v.record.length, 32);
  assert.deepEqual(v.avvisi, []);
  assert.equal(v.record.filter((r) => r.note).length, 5);
});

test('risposte che non sono il calendario: rifiutate, mai prese per «nessuno sciopero»', () => {
  assert.throws(() => analizzaPaginaMit('<html><body>Manutenzione</body></html>'), ErroreMit);
  assert.throws(() => analizzaPaginaMit(''), ErroreMit);
  assert.throws(() => analizzaPaginaMit(null), ErroreMit);
  assert.throws(() => analizzaPaginaMit('x'.repeat(6_000_000)), /troppo grande/);
  assert.throws(() => analizzaPaginaMit(PAGINA_MIT.replace(/ data-stato="[^"]*"/g, '')), /manca il dato "stato"/);
  assert.deepEqual(analizzaPaginaMit('<table><tr><td>Nessuno sciopero trovato.</td></tr></table>').righe, []);
});

test('più pagine: si leggono tutte, e se il conto non torna si riprova', async () => {
  const piede = (n, altre) => `<div>Showing <span class="fw-semibold">1</span> to <span class="fw-semibold">20</span> of <span class="fw-semibold">${n}</span> results</div>${altre ? '<a class="page-link" href="https://scioperi.mit.gov.it/scioperi?per_page=100&amp;page=2" rel="next">Next</a>' : ''}`;
  const righe = PAGINA_MIT.match(/<tr style=[\s\S]*?<\/tr>/g);
  const pagina = (da, a, piedePagina) => `<table>${righe.slice(da, a).join('')}</table>${piedePagina}`;
  const lette = [];
  const scarica = (totale) => async (url) => {
    const n = Number(new URL(url).searchParams.get('page') ?? 1);
    lette.push(n);
    return n === 1 ? pagina(0, 20, piede(totale, true)) : pagina(20, 32, piede(totale, false));
  };
  const c = await leggiCalendarioMit({ base: MIT_CALENDARIO, scarica: scarica(32) });
  assert.equal(c.righe.length, 32);
  assert.equal(c.pagine, 2);
  assert.deepEqual(lette, [1, 2]);
  await assert.rejects(leggiCalendarioMit({ base: MIT_CALENDARIO, scarica: scarica(33) }), /lette 32 righe .* su 33/);
  await assert.rejects(leggiCalendarioMit({ base: MIT_CALENDARIO, scarica: async () => pagina(0, 5, piede(500, true)) }), /più di 5 pagine/);
  const u = new URL(urlCalendarioMit(`${MIT_CALENDARIO}?scenario=x`, 2));
  assert.equal(u.searchParams.get('stato'), 'all', 'servono anche i revocati');
  assert.equal(u.searchParams.get('page'), '2');
  assert.equal(u.searchParams.get('scenario'), 'x');
});

test('stati del Ministero', () => {
  assert.equal(statoMit('In Programma'), 'attivo');
  assert.equal(statoMit('Effettuato'), 'attivo');
  assert.equal(statoMit('Revocato (include le azioni di revoca, sospensione e differimento)'), 'revocato');
  assert.equal(statoMit('Sospeso'), 'revocato');
  assert.equal(statoMit('Boh'), null);
  assert.equal(statoMit(''), null);
});

test('pulizia del testo: tag, entità, caratteri invisibili e di direzione', () => {
  const c = String.fromCharCode;
  assert.equal(pulisciTesto('<b>Ciao</b> &amp; &lt;script&gt;x&lt;/script&gt;'), 'Ciao & x');
  assert.equal(pulisciTesto(`A${c(0x202e)}B${c(0x200b)}C${c(0x2028)}D${c(7)}E${c(0xfeff)}`), 'ABCDE');
  assert.equal(pulisciTesto('&#65;&#x42;&#0;&#xd800;'), 'AB');
  assert.equal(pulisciTesto('  molti   spazi \n a capo '), 'molti spazi a capo');
});

test('del markup in un campo blocca tutto, anche in una riga che si salterebbe', () => {
  assert.equal(contieneMarkup('PERSONALE ATM'), false);
  assert.equal(contieneMarkup('<script>alert(1)</script>'), true);
  assert.equal(contieneMarkup('&lt;img src=x onerror=alert(1)&gt;'), true);
  assert.equal(contieneMarkup('vedi javascript:alert(1)'), true);
  const cattiva = valida(PAGINA_MIT.replace('PERSONALE SOC. ANM DI NAPOLI', '&lt;img src=x onerror=alert(1)&gt;ANM'));
  assert.equal(cattiva.ok, false);
  assert.match(cattiva.errori.join(' '), /markup o link non attesi/);
  assert.equal(valida(PAGINA_MIT.replace('data-inizio="10/11/2026"', 'data-inizio="31/02/2026"').replace('Cosenza', '&lt;svg onload=alert(1)&gt;')).ok, false);
});

test('una riga sbagliata si salta con un avviso; se sono troppe, o la tabella è crollata o cresciuta, ci si ferma', () => {
  const una = (cosa, con) => { const v = valida(PAGINA_MIT.replace(cosa, con)); assert.equal(v.ok, true, v.errori.join('; ')); assert.equal(v.record.length, 31); assert.equal(v.avvisi.length, 1); return v.avvisi[0]; };
  assert.match(una('data-inizio="10/11/2026"', 'data-inizio="31/02/2026"'), /data di inizio non valida/);
  assert.match(una('data-fine="10/11/2026"', 'data-fine="01/11/2026"'), /precede/);
  assert.match(una('data-fine="10/11/2026"', 'data-fine="10/11/2027"'), /durata anomala/);
  assert.match(una('PERSONALE SOC. ATVO DI VENEZIA', 'X'.repeat(3000)), /troppo lungo/);
  const troppe = valida(PAGINA_MIT.replace(/data-inizio="1\d\/11\/2026"/g, 'data-inizio="31/02/2026"'));
  assert.equal(troppe.ok, false);
  assert.equal(validaElementi([], { oggi: OGGI }).ok, false, 'un calendario vuoto non è credibile');
  assert.match(valida(PAGINA_MIT, { attesiMinimi: 80 }).errori[0], /crollato/);
  assert.equal(valida(PAGINA_MIT, { attesiMinimi: 80, accettaVariazione: true }).ok, true);
  assert.match(valida(PAGINA_MIT.replace(/data-settore="(Aereo|Trasporto pubblico locale|Generale)"/g, 'data-settore="Sconosciuto"')).errori.join(' '), /settori sconosciuti/);
});

test('codici: gli scioperi noti tengono il loro, quelli nuovi prendono il minuto di ricezione', () => {
  const archivio = archivioDiProva();
  const nuovo = rigaMit({ codice: 'x', inizio: '25/11/2026', settore: 'Aereo', rilevanza: 'Nazionale', regione: 'Italia', provincia: 'Tutte', modalita: '24 ORE', sindacati: 'OSR PROVA', categoria: 'PERSONALE SOC. ALFA', ricezione: '10/11/2026 13:47' });
  const gemello = nuovo.replace('SOC. ALFA', 'SOC. BETA');
  const elementi = elementiDi(paginaCon(FINTI[9003], nuovo, gemello));
  const { record } = validaElementi(elementi.map((x) => ({ ...x, id: undefined })), { oggi: OGGI });
  const { record: conCodice, noti, tenuti } = assegnaCodici(record, [], archivio, OGGI);
  const codiceDi = (righe) => Object.fromEntries(righe.map((r) => [`${r.categoria} ${r.inizio} ${r.sindacati}`, r.id]));
  const attesi = codiceDi(validaElementi(elementi, { oggi: OGGI }).record);
  attesi['PERSONALE SOC. ALFA 2026-11-25 OSR PROVA'] = 'm2611101347';
  attesi['PERSONALE SOC. BETA 2026-11-25 OSR PROVA'] = 'm2611101347-2';
  assert.deepEqual(codiceDi(conCodice), attesi);
  assert.equal(noti.size, 33);
  assert.equal(tenuti.size, 0);
  // Il giorno dopo quei codici si ritrovano, anche se il Ministero ha corretto l'orario o cambiato l'ordine delle righe.
  const dopo = { scioperi: [...archivio.scioperi, ...conCodice.slice(-2).map((r) => ({ ...normalizza(r), rimosso_il: null }))] };
  const cambiati = record.map((r) => (r.categoria === 'PERSONALE SOC. BETA' ? { ...r, modalita: '8 ORE: DALLE 09.00 ALLE 17.00' } : r)).reverse();
  const giro2 = assegnaCodici(cambiati, [], dopo, OGGI);
  assert.deepEqual(codiceDi(giro2.record), attesi);
});

test('codici: scioperi quasi uguali dello stesso giorno restano distinti, una data cambiata si riconosce', () => {
  const base = { inizio: '2027-01-15', fine: '2027-01-15', settore: 'Aereo', categoria: 'PERSONALE SOC. ENAV APT NAPOLI', sindacati: 'RSA UILT-UIL', ricezione: '2026-12-01', proclamazione: '2026-12-01', regione: 'Campania', provincia: 'Napoli', modalita: '4 ORE', rimosso_il: null };
  const a = { ...base, id: '8623' };
  assert.ok(somiglianza(a, base) > somiglianza(a, { ...base, categoria: 'PERSONALE SOC. ENAV APT BARI', provincia: 'Bari', regione: 'Puglia' }));
  assert.equal(somiglianza(a, { ...base, categoria: 'PERSONALE SOC. ANM', sindacati: 'USB' }), -1, 'nessun nome in comune');
  assert.ok(somiglianza(a, { ...base, inizio: '2027-01-22', fine: '2027-01-22' }) >= 0, 'stesso atto, altra data');
  assert.equal(somiglianza(a, { ...base, inizio: '2027-01-22', fine: '2027-01-22', ricezione: '2026-12-09' }), -1, 'un altro atto è un altro sciopero');
  // Una riga saltata perché sbagliata tiene fermo lo sciopero noto a cui assomiglia.
  const saltata = { ...base, inizio: '2027-01-15', fine: null };
  assert.deepEqual([...assegnaCodici([], [saltata], { scioperi: [a] }, '2026-12-23').tenuti], ['8623']);
});
