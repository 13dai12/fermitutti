// Gli elenchi delle pagine: «Più avanti» nella home, i giorni lontani di città e regioni (una riga sola per gli scioperi
// nazionali, uguali in tutte le pagine) e i testi delle righe. Dati: calendario del 10/11/2026 più scioperi inventati.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { costruisciElenchi, GIORNI_PIU_AVANTI, GIORNI_DETTAGLIO } from '../src/js/elenchi.mjs';
import { righeDelGiorno, righeNazionali, voceBreveModello, testoAltri } from '../src/js/schede.mjs';
import { creaAssistente } from '../src/js/assistente.mjs';
import { orariMezzi, mezziDelGiorno } from '../src/js/orari.mjs';
import { aggiungiGiorni } from '../src/js/date.mjs';
import { htmlElenchi } from '../scripts/lib/pagine.mjs';
import { fasceInBreve, htmlRigheCitta, htmlFasce, tplTutte } from '../scripts/lib/fasce.mjs';
import { compattiDiProva, baseDiProva } from './aiuto.mjs';
import { buildDiProva } from './costruisci.mjs';

const compatti = compattiDiProva();
const OGGI = '2026-11-10';
const MILANO = { tipo: 'citta', provincia: 'Milano', regione: 'Lombardia' };
const diMilano = () => costruisciElenchi(compatti, OGGI, { zona: MILANO, giorniAvanti: 60, dettaglio: GIORNI_DETTAGLIO });
const sezione = (elenchi, id) => elenchi.sezioni.find((s) => s.id === id);
const giornoDi = (elenchi, id, giorno) => sezione(elenchi, id).giorni.find((g) => g.giorno === giorno);
const righe = (g) => righeDelGiorno(g, OGGI).map((r) => r.voce || r.gruppo);

test('home: dopo i 7 giorni «Più avanti» mostra i primi giorni di sciopero, in righe brevi e solo per chi viaggia', () => {
  const elenchi = costruisciElenchi(compatti, OGGI, { giorniAvanti: 7 });
  const avanti = sezione(elenchi, 'avanti');
  assert.deepEqual(avanti.giorni.map((g) => g.giorno), ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']);
  assert.equal(avanti.giorni.length, GIORNI_PIU_AVANTI);
  for (const g of avanti.giorni) {
    assert.ok(g.giorno > aggiungiGiorni(OGGI, 7));
    assert.ok(g.brevi.length > 0 && !g.principali.length && !g.altri.length);
    assert.ok(g.brevi.every((s) => s.stato === 'confermato' && s.settore !== 'merci'), 'niente revocati, rinviati e merci');
  }
  assert.ok(giornoDi(elenchi, 'avanti', '2026-11-21').continuano.some((s) => s.id === '8635'), 'i treni fermi fino alle 20 di sabato si leggono anche il sabato');
  const html = htmlElenchi(elenchi, OGGI);
  assert.match(html, /<section id="avanti" class="giorno g-periodo"[^>]*>\n<h2 id="t-avanti">Più avanti<\/h2>/);
  const id = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(id).size, id.length, 'nessun id ripetuto');
});

test('home: «Più avanti» non c\'è se non c\'è niente dopo i 7 giorni; nelle pagine di città è l\'elenco dei prossimi', () => {
  assert.equal(sezione(costruisciElenchi(compatti, '2027-01-20', { giorniAvanti: 7 }), 'avanti'), undefined);
  assert.equal(sezione(diMilano(), 'avanti'), undefined);
  assert.equal(sezione(diMilano(), 'prossimi').titolo, 'Più avanti');
});

test('città: oltre i 7 giorni gli scioperi nazionali di un giorno stanno in una riga, con quanto durano e il link al mese', () => {
  const elenchi = diMilano();
  const [riga, ...altre] = righe(giornoDi(elenchi, 'prossimi', '2026-11-20'));
  assert.equal(altre.length, 0);
  assert.equal(riga.titolo, 'Sciopero generale in tutta Italia');
  assert.equal(riga.dettagli, '5 scioperi, fino a sabato 21 novembre');
  assert.equal(riga.url, '/scioperi/novembre-2026/#g-2026-11-20');
  // Il 22 si fermano solo due aeroporti: Malpensa è di casa a Milano (scheda intera), Venezia no (una riga con il suo nome).
  const g22 = giornoDi(elenchi, 'prossimi', '2026-11-22');
  assert.deepEqual(g22.principali.map((s) => s.titolo), ["Aerei all'aeroporto di Milano Malpensa"]);
  assert.deepEqual(righe(g22).map((r) => r.titolo), ["Aerei all'aeroporto di Venezia"]);
  assert.equal(g22.stato, 'sciopero');
  const palermo = costruisciElenchi(compatti, OGGI, { zona: { tipo: 'citta', provincia: 'Palermo', regione: 'Sicilia' }, giorniAvanti: 60, dettaglio: GIORNI_DETTAGLIO });
  const riga22 = righe(giornoDi(palermo, 'prossimi', '2026-11-22'));
  assert.deepEqual(riga22.map((r) => [r.titolo, r.dettagli]), [['Aerei agli aeroporti di Milano Malpensa e Venezia', '2 scioperi']]);
  assert.equal(giornoDi(palermo, 'prossimi', '2026-11-22').stato, 'aeroporto');
  // Il 21 comincia solo uno sciopero delle merci, ma i treni sono ancora fermi: il giorno resta, senza le merci.
  const g21 = giornoDi(elenchi, 'prossimi', '2026-11-21');
  assert.match(righe(g21)[0].titolo, /^Treni/);
  assert.equal(g21.altri.length, 0);
  // Uno sciopero solo: la riga è la sua e porta alla sua pagina.
  assert.match(righe(giornoDi(elenchi, 'prossimi', '2026-12-14'))[0].url, /^\/sciopero\//);
});

test('città: gli scioperi della zona restano schede intere; di quelli che non toccano chi viaggia si dice dove sono', () => {
  const elenchi = diMilano();
  assert.deepEqual(giornoDi(elenchi, 'prossimi', '2026-11-18').principali.map((s) => s.id), ['9001']);
  assert.ok(sezione(elenchi, 'prossimi').tralasciati > 0);
  assert.match(htmlElenchi(elenchi, OGGI), /di norma non toccano chi viaggia, sono nelle pagine <a href="\/scioperi\/">mese per mese<\/a>/);
  const soloMerci = compatti.filter((s) => s.settore === 'merci');
  const vuoto = sezione(costruisciElenchi(soloMerci, '2026-11-11', { zona: MILANO, giorniAvanti: 60, dettaglio: GIORNI_DETTAGLIO }), 'prossimi');
  assert.equal(vuoto.giorni.length, 0);
  assert.equal(vuoto.vuoto, 'Nessun altro sciopero per chi viaggia, per ora.');
});

test('riga dei nazionali: revocati e rinviati restano a parte con la loro etichetta, e il link porta a un giorno che c\'è', () => {
  const aerei = compatti.filter((s) => s.inizio === '2027-01-15' && !s.aeroporto);
  const conRevoca = righeNazionali([{ ...aerei[0], stato: 'revocato' }, ...aerei.slice(1, 3)], OGGI, '2027-01-15').map((r) => r.voce);
  assert.deepEqual(conRevoca.map((r) => [r.titolo, r.stato && r.stato.testo]), [['Aerei in tutta Italia', null], ['Aerei in tutta Italia', 'Revocato']]);
  assert.equal(conRevoca[0].dettagli, '2 scioperi');
  // Due scioperi generali del 20 con i treni dalla sera del 19: nella pagina del mese stanno sotto il 20.
  const generali = compatti.filter((s) => s.id === '8610').flatMap((s) => [s, { ...s, id: 'x' }]);
  assert.equal(righeNazionali(generali, OGGI, '2026-11-19')[0].voce.url, '/scioperi/novembre-2026/#g-2026-11-20');
});

test('mezzi in giorni diversi: il giorno sta davanti all\'orario, e in ogni giorno si dicono solo i mezzi di quel giorno', () => {
  const finestre = {
    treni: { tipo: 'giornata', dal: '2027-02-01', al: '2027-02-01' },
    'bus-metro': { tipo: 'altro', motivo: 'territoriali', dal: '2027-02-02', al: '2027-02-02' },
    aerei: { tipo: 'orario', dal: '2027-02-03T10:00', al: '2027-02-03T14:00' },
  };
  assert.deepEqual(orariMezzi(finestre).map((o) => o.testo), ['lunedì 1, tutto il giorno', 'martedì 2, orari decisi da ogni azienda', 'mercoledì 3, dalle 10:00 alle 14:00']);
  assert.equal(orariMezzi({ aerei: finestre.aerei })[0].testo, 'dalle 10:00 alle 14:00');
  const traghetti = { titolo: 'Traghetti e navi in tutta Italia', finestre: { traghetti: { tipo: 'giornata', dal: '2027-02-02', al: '2027-02-02' } } };
  assert.equal(mezziDelGiorno([{ titolo: 'Più settori dei trasporti in tutta Italia', finestre }, traghetti], '2027-02-02'), 'traghetti, bus e metro');
});

test('gli scioperi che non toccano chi viaggia sono «altri» solo se quel giorno ce n\'è anche uno per chi viaggia', () => {
  assert.equal(testoAltri(1, true), 'C\'è uno sciopero che di norma non tocca chi viaggia');
  assert.equal(testoAltri(3, true), 'Ci sono 3 scioperi che di norma non toccano chi viaggia');
  assert.match(testoAltri(1), /^Un altro/);
});

test('pagine generate: ogni link a un giorno di un mese porta a un giorno che c\'è', async () => {
  const { uscita } = await buildDiProva();
  let link = 0;
  for (const p of ['citta/milano', 'citta/roma', 'citta/napoli', 'regione/lombardia', 'regione/sicilia']) {
    for (const [, mese, ancora] of readFileSync(join(uscita, p, 'index.html'), 'utf8').matchAll(/href="\/scioperi\/([a-z]+-\d{4})\/#(g-[\d-]+)"/g)) {
      link++;
      assert.ok(readFileSync(join(uscita, 'scioperi', mese, 'index.html'), 'utf8').includes(`id="${ancora}"`), `/${p}/ -> /scioperi/${mese}/#${ancora}`);
    }
  }
  assert.ok(link >= 5, `link trovati: ${link}`);
});

test('scioperi uguali nello stesso giorno: una riga sola nell\'assistente e nel widget, con quanti sono', async () => {
  const r = creaAssistente({ scioperi: compatti, base: baseDiProva() }).rispondi('posso volare il 15 gennaio?', { oggi: OGGI });
  assert.equal(r.ids.length, 6);
  assert.deepEqual(r.elenco.map((x) => x.titolo), ['Aerei in tutta Italia', "Aerei all'aeroporto di Napoli", "Aerei all'aeroporto di Bari", "Aerei all'aeroporto di Milano Linate"]);
  assert.deepEqual([r.elenco[0].dettaglio, r.elenco[0].url], ['Venerdì 15 gennaio · 3 scioperi · Confermato', '/scioperi/gennaio-2027/#g-2027-01-15']);
  assert.ok(!r.aggiunte.some((a) => /Ce ne sono altri/.test(a)), 'sono già tutti nella riga');
  const { uscita } = await buildDiProva();
  const widget = readFileSync(join(uscita, 'widget', 'milano', 'index.html'), 'utf8');
  const righe = [...widget.matchAll(/<li class="[^"]*"><span class="q">([^<]+)<\/span><br>\n<a href="([^"]+)"[^>]*>([^<]+)<\/a><br><span class="s">([^<]+)</g)].map((m) => m.slice(1));
  assert.ok(righe.length > 1);
  assert.equal(new Set(righe.map(([q, , t, s]) => q + t + s)).size, righe.length, 'nessuna riga ripetuta');
  assert.ok(righe.some(([, url, , s]) => /^\d scioperi/.test(s) && /\/scioperi\/novembre-2026\/#g-2026-11-20$/.test(url)));
});

test('righe brevi degli scioperi di più settori: mezzi e orari, e in ogni giorno solo quelli di quel giorno', () => {
  const s = { ...compatti.find((x) => x.id === '8592'), orario: null, finestre: {
    treni: { tipo: 'orario', dal: '2027-01-19T21:00', al: '2027-01-20T20:59' },
    'bus-metro': { tipo: 'giornata', dal: '2027-01-20', al: '2027-01-20' },
  } };
  const tutta = 'Treni dalle 21:00 di martedì 19 alle 20:59 di mercoledì 20; bus e metro mercoledì 20, tutto il giorno';
  assert.equal(voceBreveModello(s, OGGI, { giorno: '2027-01-19' }).dettagli, tutta);
  assert.equal(voceBreveModello(s, OGGI, { giorno: '2027-01-19', soloGiorno: true }).dettagli, 'Treni dalle 21:00 di martedì 19 alle 20:59 di mercoledì 20');
  assert.equal(voceBreveModello(s, OGGI, { giorno: '2027-01-20', soloGiorno: true }).dettagli, tutta);
});

test('scheda: le fasce lette nell\'avviso di uno sciopero non si promettono per un altro', () => {
  const amt = (giorno) => fasceInBreve({ inizio: giorno, fine: giorno, giorno_da: giorno, giorno_a: giorno, settore_slug: 'bus-metro', zona_tipo: 'provincia', regione: 'Liguria', provincia: 'Genova', categoria: 'PERSONALE SOC. AMT DI GENOVA' });
  assert.equal(amt('2026-12-04'), 'Garantiti: bus e metro AMT 6-9 e 17:30-20:30');
  assert.equal(amt('2027-01-08'), null);
});

test('fasce garantite di tutta Italia: una riga per città, e un vecchio avviso non diventa una promessa', async () => {
  const voce = (altro) => ({ id: 'x', tipo: 'tpl', citta: 'Genova', azienda: 'AMT (Genova)', fasce: [{ giorni: 'tutti', dalle: '06:00', alle: '09:00' }, { giorni: 'tutti', dalle: '17:30', alle: 'fine servizio' }], fasce_testo: 'testo', ...altro });
  const riga = (v, giorno) => htmlRigheCitta([v], giorno).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.match(htmlRigheCitta([voce({ origine: 'regola' })], '2027-02-02'), /<a href="\/citta\/genova\/">Genova<\/a><span><strong>.*6-9.*<\/strong><small>AMT<\/small>/);
  assert.equal(riga(voce({ origine: 'regola' }), '2027-02-02'), 'Genova 6-9 e dalle 17:30 a fine servizio AMT');
  const avviso = voce({ origine: 'avviso', avviso_del: '2026-12-04' });
  assert.equal(riga(avviso, '2027-02-02'), "Genova l'ultima volta 6-9 e dalle 17:30 a fine servizio AMT");
  assert.doesNotMatch(htmlRigheCitta([avviso], '2027-02-02'), /<strong>/);
  assert.equal(riga(avviso, '2026-12-04'), 'Genova 6-9 e dalle 17:30 a fine servizio AMT', 'nel giorno del suo sciopero l\'avviso vale');
  assert.equal(riga(voce({ fasce: [], fasce_testo: null }), null), 'Genova AMT, orari non trovati');
  // Tutte le città con almeno un'azienda, una volta sola e in ordine alfabetico.
  const citta = [...htmlRigheCitta(tplTutte()).matchAll(/<li><a href="\/citta\/[^"]+">([^<]+)<\/a>/g)].map((m) => m[1].replaceAll('&#39;', "'"));
  assert.deepEqual(citta, [...new Set(tplTutte().map((v) => v.citta))].sort((a, b) => a.localeCompare(b, 'it')));
  // I testi ufficiali di 52 aziende non si ripetono in ogni sciopero nazionale: stanno nella pagina della loro città.
  const sezione = htmlFasce([{ titolo: 'Bus, tram e metro: città per città', voci: tplTutte(), aperto: false, righe: { giorno: '2027-02-02' } }]);
  assert.doesNotMatch(sezione, /<blockquote/);
  assert.match(sezione, /martedì 2 febbraio/);
  const { uscita } = await buildDiProva();
  assert.match(readFileSync(join(uscita, 'settore/bus-metro/index.html'), 'utf8'), /class="fasce-citta"/);
});
