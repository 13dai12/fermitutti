// Risposta a «c'è sciopero domani?», prossimi scioperi, titoli e dati strutturati delle pagine di città, regioni e settori.
// Dati: feed reale del 10/11/2026 più gli scioperi inventati di test/aiuto.mjs (9001 revocato, 9002 rinviato a 9003).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { rispostaDomani, prossimiScioperi, testoProssimi, domandaPerLuogo, aCitta } from '../src/js/risposta.mjs';
import { costruisciElenchi } from '../src/js/elenchi.mjs';
import { creaAssistente } from '../src/js/assistente.mjs';
import { compattiDiProva, baseDiProva, archivioDiProva, elabora, paginaCon, FINTI } from './aiuto.mjs';
import { archivioVuoto } from '../scripts/lib/archivio.mjs';
import { compatto } from '../scripts/lib/presenta.mjs';
import { creaContesto } from '../scripts/lib/contesto.mjs';
import { validaAziendeCitta } from '../scripts/lib/fasce.mjs';
import { CITTA } from '../scripts/lib/luoghi.mjs';
import * as P from '../scripts/lib/pagine.mjs';
import configSito from '../config/sito.mjs';
import { buildDiProva } from './costruisci.mjs';

const MILANO = { tipo: 'citta', provincia: 'Milano', regione: 'Lombardia' };
const ROMA = { tipo: 'citta', provincia: 'Roma', regione: 'Lazio' };
const VENEZIA = { tipo: 'citta', provincia: 'Venezia', regione: 'Veneto' };
const NAPOLI = { tipo: 'citta', provincia: 'Napoli', regione: 'Campania' };
const compatti = compattiDiProva();

/** Archivio in cui lo sciopero 9001 (treni in Lombardia, 18/11) è stato spostato al 25/11 con lo stesso codice. */
function compattiConRinvio() {
  const primo = elabora(paginaCon(FINTI[9001]), archivioVuoto(), '2026-11-10T22:00:00.000Z');
  const spostato = FINTI[9001].replace(/18\/11\/2026/g, '25/11/2026');
  const a = elabora(paginaCon(spostato), primo.archivio, '2026-11-11T08:00:00.000Z').archivio;
  const perSlug = new Map(a.scioperi.map((s) => [s.slug, s]));
  return a.scioperi.map((s) => compatto(s, perSlug));
}

const SENZA_AFFILIAZIONI = { airhelp: null, flixbus: null, noleggio: null, pubblicita: false, adsense: null };
function contesto(oggi) {
  return creaContesto({ archivio: archivioDiProva(), stato: {}, oggi, sito: configSito, aff: SENZA_AFFILIAZIONI, versione: 'prova' });
}
const titoloDi = (html) => /<title>([^<]*)<\/title>/.exec(html)[1].replace(/&#39;/g, "'");
const citta = (slug) => CITTA.find((c) => c.slug === slug);

/** Testo visibile di una pagina: senza script, tag ed entità. */
function testoVisibile(html) {
  return html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').replace(/ ([.,;:])/g, '$1');
}

test('nessuno sciopero domani: «No» con la data esatta e il prossimo sciopero', () => {
  const r = rispostaDomani(compatti, '2026-11-11', { zona: MILANO, dove: 'a Milano' });
  assert.equal(r.testo, "No. Domani, giovedì 12 novembre, non c'è sciopero a Milano nel calendario ufficiale. Il prossimo è venerdì 13 novembre: bus, tram e metro in Lombardia.");
  assert.deepEqual([r.oggi, r.domani, r.parziale], [false, false, false]);
  assert.equal(r.link.url, '/sciopero/2026-11-13-bus-metro-lombardia-atm-milano/');
  assert.equal(domandaPerLuogo('a Milano'), "C'è sciopero domani a Milano?");
  assert.equal(domandaPerLuogo(), "C'è sciopero domani?");
  assert.equal(aCitta('Ancona'), 'ad Ancona');
  assert.equal(aCitta('Verona'), 'a Verona');
});

test('sciopero domani: «Sì» con la data esatta e cosa si ferma', () => {
  const r = rispostaDomani(compatti, '2026-11-12', { zona: VENEZIA, dove: 'a Venezia' });
  assert.equal(r.testo, "Sì. Domani, venerdì 13 novembre, c'è sciopero a Venezia: bus, tram e metro a Venezia.");
  assert.equal(r.domani, true);
  assert.equal(r.link, null);
  const due = rispostaDomani(compatti, '2026-11-20', { settori: ['treni'], dove: 'dei treni' });
  assert.match(due.testo, /^Sì\. Domani, sabato 21 novembre, c'è sciopero dei treni: treni in tutta Italia; .+ Anche oggi, venerdì 20 novembre: /);
  assert.deepEqual([due.oggi, due.domani], [true, true]);
});

test('un giorno toccato solo da chi comincia prima è «in parte», mai «sì»', () => {
  // Lo sciopero generale del 20/11 per alcuni settori comincia il 19: il Ministero non dice quali, quindi niente «sì».
  const r = rispostaDomani(compatti, '2026-11-18', { zona: ROMA, dove: 'a Roma' });
  assert.equal(r.testo, 'In parte. Domani, giovedì 19 novembre, per alcuni settori comincia già lo sciopero del 20 novembre (sciopero generale in tutta Italia): guarda gli orari qui sotto. Rinviato a giovedì 26 novembre: bus, tram e metro a Roma.');
  assert.deepEqual([r.oggi, r.domani, r.parziale], [false, false, true]);
  const aerei = rispostaDomani(compatti, '2026-11-18', { settori: ['aerei'], dove: 'degli aerei' });
  assert.match(aerei.testo, /^In parte\. /);
  const vigilia = rispostaDomani(compatti, '2026-11-19', { zona: ROMA, dove: 'a Roma' });
  assert.match(vigilia.testo, /^Sì\. Domani, venerdì 20 novembre, c'è sciopero a Roma: .+ Per alcuni settori comincia già oggi, giovedì 19 novembre: guarda gli orari qui sotto\.$/);
  assert.equal(vigilia.oggi, false, 'oggi è toccato solo in parte');
});

test('revocati e rinviati: la risposta lo dice e i conteggi non li contano più', () => {
  const r = rispostaDomani(compatti, '2026-11-17', { zona: MILANO, dove: 'a Milano' });
  assert.match(r.testo, /^No\. Domani, mercoledì 18 novembre, non c'è sciopero a Milano nel calendario ufficiale\. Risulta revocato: treni in Lombardia\. Il prossimo è venerdì 20 novembre: sciopero generale in tutta Italia, per alcuni settori già dal 19 novembre\.$/);
  // Rinvio con lo stesso codice: il 18 la scheda «Rinviato» resta visibile, ma lo sciopero non c'è più.
  const conRinvio = compattiConRinvio();
  const s = rispostaDomani(conRinvio, '2026-11-17', { zona: MILANO, dove: 'a Milano' });
  assert.match(s.testo, /Rinviato a mercoledì 25 novembre: treni in Lombardia\./);
  assert.equal(s.domani, false);
  const elenchi = costruisciElenchi(conRinvio, '2026-11-17', { zona: MILANO, giorniAvanti: 60 });
  assert.deepEqual(elenchi.sezioni[1].giorni[0].principali.map((x) => x.id), ['9001'], 'la scheda del rinvio resta nel giorno di prima');
  assert.equal(elenchi.conteggi.domani, 0, 'ma non conta come sciopero di quel giorno');
  const assistente = creaAssistente({ scioperi: conRinvio, base: baseDiProva() });
  const a = assistente.rispondi("c'è sciopero domani a milano?", { oggi: '2026-11-17' });
  assert.match(a.testo, /non risultano scioperi/);
  assert.ok(a.aggiunte.some((x) => /revocato o rinviato/.test(x)));
});

test('prossimi scioperi: divisi per giorno ufficiale, con l\'avvertenza per chi comincia prima', () => {
  const p = prossimiScioperi(compatti, '2026-11-11', { zona: NAPOLI });
  assert.equal(p.length, 4);
  assert.equal(p[0].etichetta, 'Lunedì 16 novembre');
  assert.deepEqual(p[0].voci.map((v) => v.testo), ['bus, tram e metro a Napoli']);
  assert.ok(p[1].voci.some((v) => v.dopo === ', per alcuni settori già dal 19 novembre'));
  assert.match(testoProssimi(p), /^Lunedì 16 novembre: bus, tram e metro a Napoli\. Venerdì 20 novembre: treni in tutta Italia; /);
  assert.equal(prossimiScioperi(compatti, '2026-11-15', { zona: NAPOLI })[0].etichetta, 'Domani, lunedì 16 novembre');
  assert.equal(testoProssimi([], 'a Pisa'), "Per ora non c'è nessuno sciopero a Pisa in calendario.");
});

test('titoli: la data esatta se c\'è sciopero oggi o domani, una domanda se no, mai «nessuno sciopero»', () => {
  assert.equal(titoloDi(P.paginaCitta(contesto('2026-11-11'), citta('milano'))), 'Sciopero a Milano oggi e domani? ATM, treni e aerei | Fermi Tutti');
  assert.equal(titoloDi(P.paginaCitta(contesto('2026-11-12'), citta('venezia'))), 'Sciopero a Venezia domani (13 novembre): orari e fasce garantite');
  assert.equal(titoloDi(P.paginaCitta(contesto('2026-11-13'), citta('venezia'))), 'Sciopero a Venezia oggi (13 novembre): orari e fasce garantite');
  assert.equal(titoloDi(P.paginaCitta(contesto('2026-11-18'), citta('roma'))), 'Sciopero a Roma oggi e domani? ATAC, treni e aerei | Fermi Tutti', 'il giorno «in parte» non va nel titolo');
  assert.equal(titoloDi(P.paginaCitta(contesto('2026-11-20'), citta('roma'))), 'Sciopero a Roma oggi e domani (20 e 21 novembre)', 'oltre 65 caratteri: senza «orari e fasce garantite», mai senza la data');
  assert.equal(titoloDi(P.paginaCitta(contesto('2026-11-11'), citta('vicenza'))), 'Sciopero a Vicenza oggi e domani? Bus, treni e aerei', 'senza azienda verificata, nessun nome; senza il nome del sito, che non ci sta');
  const settori = contesto('2026-11-19').settori;
  assert.equal(titoloDi(P.paginaSettore(contesto('2026-11-19'), settori.find((s) => s.slug === 'treni'))), 'Sciopero dei treni domani (20 novembre): orari e fasce garantite');
  assert.equal(titoloDi(P.paginaSettore(contesto('2026-11-11'), settori.find((s) => s.slug === 'taxi'))), 'Sciopero dei taxi oggi e domani? Calendario e orari | Fermi Tutti');
  assert.equal(titoloDi(P.paginaRegione(contesto('2026-11-12'), contesto('2026-11-12').REGIONI.find((r) => r.slug === 'lombardia'))), 'Sciopero in Lombardia domani (13 novembre)');
});

test('nomi delle aziende nei titoli solo se sono tra le fasce garantite con fonte ufficiale', () => {
  assert.equal(validaAziendeCitta(), true);
  assert.ok(CITTA.filter((c) => c.azienda_bus).length >= 30);
  const finta = [{ ...citta('verona'), azienda_bus: 'Bus Inventati' }];
  assert.throws(() => validaAziendeCitta(undefined, finta), /Verona: azienda_bus/);
  assert.throws(() => validaAziendeCitta(undefined, [{ ...citta('vicenza'), azienda_bus: 'ATV' }]), /Vicenza/, 'l\'azienda deve essere della stessa città');
  assert.throws(() => validaAziendeCitta(undefined, [{ ...citta('verona'), azienda_bus: '<b>ATV</b>' }]), /Verona/);
});

test('pagine di zona: riquadro della risposta, domande frequenti e dati strutturati con i testi visibili', async () => {
  const { uscita } = await buildDiProva();
  for (const p of ['citta/milano', 'citta/vicenza', 'regione/lombardia', 'settore/treni', 'settore/merci']) {
    const html = readFileSync(join(uscita, p, 'index.html'), 'utf8');
    const visibile = testoVisibile(html);
    assert.match(html, /<section class="risposta risposta-(si|no)" id="risposta" aria-labelledby="risposta-titolo">/, p);
    const ld = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
    assert.equal(ld.length, 1, p);
    const tipi = ld[0]['@graph'].map((x) => x['@type']);
    assert.deepEqual(tipi, ['BreadcrumbList', 'FAQPage'], p);
    const briciole = ld[0]['@graph'][0].itemListElement;
    assert.equal(briciole.at(-1).item, `${configSito.urlBase}/${p}/`);
    const faq = ld[0]['@graph'][1].mainEntity;
    assert.ok(faq.length >= 2, p);
    for (const q of faq) {
      assert.ok(visibile.includes(q.name), `${p}: domanda non visibile: ${q.name}`);
      assert.ok(visibile.includes(q.acceptedAnswer.text), `${p}: risposta non visibile: ${q.acceptedAnswer.text}`);
    }
    // La descrizione per i motori di ricerca comincia con la risposta.
    const descrizione = /<meta name="description" content="([^"]*)"/.exec(html)[1].replace(/&#39;/g, "'");
    assert.ok(descrizione.startsWith(faq[0].acceptedAnswer.text.slice(0, 40)), p);
  }
  // Le fasce per bus e tram vengono dalle fonti, con la data dell'avviso; dove non ci sono, lo si dice.
  const milano = testoVisibile(readFileSync(join(uscita, 'citta', 'milano', 'index.html'), 'utf8'));
  assert.match(milano, /ATM \(bus e tram\): nell'avviso dell'azienda per lo sciopero di venerdì 4 dicembre 2026 si legge «/);
  assert.match(milano, /Trenord: nei giorni feriali dalle 6:00 alle 9:00/);
  assert.match(testoVisibile(readFileSync(join(uscita, 'citta', 'cosenza', 'index.html'), 'utf8')), /Per bus e tram di Cosenza non abbiamo ancora trovato una fonte ufficiale con le fasce\./);
});

test('nessun titolo dice «nessuno sciopero» e la risposta non promette servizi garantiti', async () => {
  const { uscita } = await buildDiProva();
  const tutti = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? tutti(join(dir, f)) : [join(dir, f)]));
  for (const f of tutti(uscita).filter((x) => x.endsWith('.html'))) {
    const html = readFileSync(f, 'utf8');
    const titolo = titoloDi(html);
    assert.doesNotMatch(titolo, /nessuno sciopero|non c'è sciopero/i, relative(uscita, f));
    // Senza sciopero non c'è nessuna fascia da garantire: la risposta in alto non ne parla mai (le fasce sono più in basso, con le fonti).
    const risposta = /<p id="risposta-testo">([^<]*)<\/p>/.exec(html);
    if (risposta) assert.doesNotMatch(risposta[1], /garantit/i, relative(uscita, f));
  }
});

test('città: lo sciopero di un altro comune della provincia si dice «in provincia», non «sciopero a Roma»', async () => {
  const { normalizza } = await import('../scripts/lib/normalizza.mjs');
  const { statoGiorno } = await import('../src/js/elenchi.mjs');
  const s = normalizza({ id: '7701', inizio: '2026-12-15', fine: '2026-12-15', settore: 'Trasporto pubblico locale', rilevanza: 'Territoriale', regione: 'Lazio', provincia: 'Roma',
    modalita: '4 ORE: DALLE 8.30 ALLE 12.30', sindacati: 'PROVA', categoria: 'PERSONALE SOC. CSP DI CIVITAVECCHIA (RM)', note: '', proclamazione: '2026-11-20', ricezione: '2026-11-20' });
  s.slug = `${s.slug_base}-7701`;
  s.stato = 'confermato';
  const csp = compatto(s, new Map());
  const r = rispostaDomani([csp], '2026-12-14', { zona: { ...ROMA, nome: 'Roma' }, dove: 'a Roma' });
  assert.equal(r.domani, false, 'il titolo non deve dire «sciopero a Roma domani»');
  assert.match(r.testo, /^No\. Domani, martedì 15 dicembre, non c'è sciopero a Roma nel calendario ufficiale\. In provincia: bus, tram e metro a Civitavecchia \(Roma\)\./);
  assert.equal(statoGiorno([csp], '2026-12-15', { ...ROMA, nome: 'Roma' }), 'provincia');
  assert.equal(statoGiorno([csp], '2026-12-15', { tipo: 'regione', regione: 'Lazio' }), 'sciopero', 'nella pagina del Lazio è uno sciopero della regione');
  // Nella pagina di Civitavecchia non c'è, ma in tutta Italia sì, con il comune giusto.
  const italia = rispostaDomani([csp], '2026-12-14', {});
  assert.match(italia.testo, /bus, tram e metro a Civitavecchia \(Roma\)/);
});

test('in home il prossimo sciopero, a parità di giorno, è quello nazionale', async () => {
  const locale = compatti.find((s) => s.zona === 'provincia' && s.settore === 'bus-metro');
  const nazionale = compatti.find((s) => s.zona === 'nazionale' && s.settore !== 'merci' && !s.esclude_trasporti);
  assert.ok(locale && nazionale);
  const giorno = '2027-03-10';
  const sposta = (s, id) => ({ ...s, id, slug: `${s.slug}-${id}`, inizio: giorno, fine: giorno, da: giorno, a: giorno, stato: 'confermato' });
  const r = rispostaDomani([sposta(locale, 'a1'), sposta(nazionale, 'a2')], '2027-03-01', {});
  assert.match(r.testo, new RegExp(`Il prossimo è mercoledì 10 marzo: ${nazionale.titolo[0].toLowerCase()}${nazionale.titolo.slice(1).replace(/[()]/g, '.')}`));
});
