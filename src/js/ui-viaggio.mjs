// «Posso partire?» nel browser: legge il modulo, calcola l'esito con src/js/viaggio.mjs e lo disegna senza innerHTML.
// Si carica solo nelle pagine che hanno il modulo (import dinamico da app.mjs). Le scelte restano in localStorage.
import { esitoViaggio, CALENDARIO_MIT, MEZZI, nomeMezzo, oraTesto, oreTratto, STATI_GIORNATA } from './viaggio.mjs';
import { oggiRoma, partiRoma, aggiungiGiorni, dataMedia, isoValida, differenzaGiorni } from './date.mjs';
import { aCitta } from './risposta.mjs';
import { insieme, urlDelGiorno } from './schede.mjs';
import { el, svg, sostituisci } from './dom.mjs';

const TESTI = {
  it: {
    oggi: 'Oggi', domani: 'Domani', a: 'alle', inItalia: 'in Italia', scioperi: 'Sciopero:', quanti: 'scioperi', fonti: 'Fonti:',
    ministero: 'calendario ufficiale del Ministero', whatsapp: 'Manda su WhatsApp', calendario: 'Aggiungi al calendario',
    copia: 'Copia il link', copiato: 'Link copiato', errore: 'Non riesco a caricare i dati in questo momento. Riprova tra poco.',
    controlla: 'Controlla il tuo viaggio:', tutti: (dove, quando) => `Tutti i mezzi ${dove}, ${quando}`, sceltaMezzo: 'Tocca un mezzo per i dettagli.',
    dataNonValida: 'Scegli una data da oggi in poi.', adesso: 'Adesso',
  },
  en: {
    oggi: 'Today', domani: 'Tomorrow', a: 'at', inItalia: 'in Italy', scioperi: 'Strike:', quanti: 'strikes', fonti: 'Sources:',
    ministero: 'official Ministry calendar', whatsapp: 'Send on WhatsApp', calendario: 'Add to calendar',
    copia: 'Copy link', copiato: 'Link copied', errore: 'I cannot load the data right now. Please try again shortly.',
    controlla: 'Check your trip:', tutti: (dove, quando) => `All transport ${dove}, ${quando}`, sceltaMezzo: 'Tap a type of transport for details.',
    dataNonValida: 'Choose a date from today onwards.', adesso: 'Now',
  },
};
const ORDINE = ['treno', 'treno-lunga', 'bus-metro', 'aereo', 'nave', 'taxi'];

// Il campo «Ora» è un elenco, non l'orologio del telefono: un tocco e si sceglie, uguale su Android, iPhone e computer.
const PASSO_ORE = 15;
const ORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minutiDi = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));

/** Minuto di adesso a Roma (0-1439). */
function minutoAdesso() {
  const p = partiRoma(new Date());
  return p.ore * 60 + p.minuti;
}

/**
 * Le voci del campo «Ora», un quarto d'ora alla volta. Per oggi «Adesso» in cima e poi solo gli orari che devono ancora
 * venire; per gli altri giorni tutta la giornata. Un orario arrivato da un link condiviso (per esempio 10:37) entra al suo posto.
 */
export function vociOra({ perOggi, adesso = 0, extra = null }) {
  const voci = [];
  for (let m = perOggi ? (Math.floor(adesso / PASSO_ORE) + 1) * PASSO_ORE : 0; m < 1440; m += PASSO_ORE) voci.push(hhmm(m));
  if (extra && ORA_VALIDA.test(extra) && !voci.includes(extra)) { voci.push(extra); voci.sort(); }
  return perOggi ? ['adesso', ...voci] : voci;
}

/**
 * La voce da tenere quando l'elenco cambia: la stessa se c'è ancora; per oggi, al posto di un orario già passato, «Adesso»;
 * per un altro giorno, al posto di «Adesso», lo stesso momento della giornata al quarto d'ora successivo.
 */
export function oraDaScegliere(voci, voluta, adesso = 0) {
  if (voci.includes(voluta)) return voluta;
  if (voci[0] === 'adesso') return 'adesso';
  const m = voluta === 'adesso' ? adesso : (ORA_VALIDA.test(voluta || '') ? minutiDi(voluta) : 480);
  const scelta = hhmm(Math.min(1440 - PASSO_ORE, Math.ceil(m / PASSO_ORE) * PASSO_ORE));
  return voci.includes(scelta) ? scelta : voci[0];
}

/** La barra della giornata con il segno dell'ora scelta (stesse classi della barra statica di scripts/lib/giornate.mjs). */
export function nodoBarra(g, minuto = null) {
  const rett = g.segmenti.map((x) => svg('rect', { x: x.da, y: 0, width: x.a - x.da, height: 12, class: `b-${x.stato}` }));
  if (minuto != null) rett.push(svg('rect', { x: Math.max(0, Math.min(1436, minuto - 4)), y: 0, width: 8, height: 12, class: 'b-adesso' }));
  return [
    svg('svg', { class: 'barra', viewBox: '0 0 1440 12', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' }, rett),
    el('div', { class: 'barra-ore', 'aria-hidden': 'true' }, ['0', '6', '12', '18', '24'].map((x) => el('span', null, x))),
  ];
}

function nodoFasi(g, lingua) {
  const stati = STATI_GIORNATA[lingua] || STATI_GIORNATA.it;
  // Lo sciopero è solo in alcune zone: «servizio normale» vale per tutte le altre.
  const dove = g.altrove.length && !g.scioperi.length ? (lingua === 'en' ? ' in the rest of Italy' : " nel resto d'Italia") : '';
  return el('ul', { class: 'fasi' }, g.segmenti.map((x) => el('li', { class: `f-${x.stato}` }, el('span', { class: 'fasi-ore' }, oreTratto(x, g, lingua)), ` ${stati[x.stato]}${dove}`)));
}

/** Zona come in filtri.mjs, dall'opzione scelta nel modulo. */
function zonaDa(opt) {
  if (!opt || !opt.value) return null;
  if (opt.dataset.tipo === 'citta') return { tipo: 'citta', provincia: opt.dataset.provincia, regione: opt.dataset.regione, nome: opt.dataset.nome };
  if (opt.dataset.tipo === 'regione') return { tipo: 'regione', regione: opt.dataset.regione, nome: opt.dataset.nome };
  return null;
}

/**
 * Avvia il controllo del viaggio.
 * @param {object} p - { sezione, caricaScioperi, caricaBase, memoria (chiave, valore), lingua, urlSciopero }
 */
export function avviaViaggio({ sezione, caricaScioperi, caricaBase, memoria, lingua = 'it', urlSciopero }) {
  const t = TESTI[lingua] || TESTI.it;
  const form = sezione.querySelector('#viaggio-form');
  const selGiorno = sezione.querySelector('#v-giorno');
  const boxData = sezione.querySelector('#v-data-box');
  const inData = sezione.querySelector('#v-data');
  const selOra = sezione.querySelector('#v-ora');
  const selMezzo = sezione.querySelector('#v-mezzo');
  const selLuogo = sezione.querySelector('#v-luogo');
  const esito = sezione.querySelector('#viaggio-esito');
  if (!form || !selGiorno || !selOra || !selMezzo || !selLuogo || !esito) return;
  let oggi = sezione.dataset.oggi;

  // Giorni: se la pagina è di un altro giorno (costruita ieri, o rimasta aperta la notte), si rifanno (oggi + 13 giorni).
  const mettiGiorni = () => {
    if (oggi === oggiRoma()) return;
    oggi = oggiRoma();
    const scelto = selGiorno.value;
    const opzioni = Array.from({ length: 14 }, (_, i) => {
      const g = aggiungiGiorni(oggi, i);
      const d = dataMedia(g, lingua);
      const testo = i === 0 ? `${t.oggi}, ${d}` : (i === 1 ? `${t.domani}, ${d}` : d[0].toUpperCase() + d.slice(1));
      return el('option', { value: g, selected: g === scelto }, testo);
    });
    const altro = selGiorno.querySelector('option[value="altro"]');
    sostituisci(selGiorno, ...opzioni, altro || el('option', { value: 'altro' }, '…'));
    if (inData) inData.setAttribute('min', oggi);
  };
  mettiGiorni();
  // Scelte di prima e indirizzo condiviso (?v=AAAA-MM-GGTHH:MM&m=mezzo&l=c:slug): valori controllati prima di usarli.
  const parametri = new URLSearchParams(location.search);
  const opzioneLuogo = (v) => [...selLuogo.options].find((o) => o.value === v);
  const v = parametri.get('v');
  const daLink = v && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && isoValida(v.slice(0, 10)) && v.slice(0, 10) >= oggi ? v : null;
  const mezzoLink = parametri.get('m');
  const luogoLink = parametri.get('l');
  if (mezzoLink && [...selMezzo.options].some((o) => o.value === mezzoLink)) selMezzo.value = mezzoLink;
  else { const salvato = memoria('mezzo'); if (salvato && [...selMezzo.options].some((o) => o.value === salvato)) selMezzo.value = salvato; }
  if (luogoLink && /^[cr]:[a-z0-9-]+$/.test(luogoLink) && opzioneLuogo(luogoLink)) selLuogo.value = luogoLink;
  else if (!selLuogo.value) { const salvato = memoria('luogo'); if (salvato && opzioneLuogo(salvato)) selLuogo.value = salvato; }
  const impostaGiorno = (g) => {
    if ([...selGiorno.options].some((o) => o.value === g)) { selGiorno.value = g; if (boxData) boxData.hidden = true; }
    else if (inData && boxData) { selGiorno.value = 'altro'; boxData.hidden = false; inData.value = g; }
  };
  const giornoScelto = () => {
    if (selGiorno.value !== 'altro') return selGiorno.value;
    const d = inData && inData.value;
    return d && isoValida(d) && d >= oggi && differenzaGiorni(oggi, d) <= 400 ? d : null;
  };
  // Il campo «Ora» si rifà quando cambia il giorno: l'orario scelto a mano resta, «Adesso» c'è solo per oggi.
  // Se l'orario l'ha messo il sito al posto di «Adesso» (passando a un altro giorno), tornando a oggi torna «Adesso».
  let oraDaAdesso = false;
  const riempiOre = (richiesta) => {
    const adesso = minutoAdesso();
    const voluta = oraDaAdesso ? 'adesso' : richiesta;
    const voci = vociOra({ perOggi: giornoScelto() === oggi, adesso, extra: ORA_VALIDA.test(voluta || '') ? voluta : null });
    const scelta = oraDaScegliere(voci, voluta, adesso);
    oraDaAdesso = voluta === 'adesso' && scelta !== 'adesso';
    sostituisci(selOra, ...voci.map((x) => el('option', { value: x, selected: x === scelta }, x === 'adesso' ? t.adesso : oraTesto(minutiDi(x)))));
    selOra.value = scelta;
  };
  const oraScelta = () => (selOra.value === 'adesso' ? hhmm(minutoAdesso()) : (ORA_VALIDA.test(selOra.value) ? selOra.value : '08:00'));
  if (daLink) impostaGiorno(daLink.slice(0, 10));
  else if (selGiorno.value < oggi) impostaGiorno(oggi);
  riempiOre(daLink ? daLink.slice(11) : (giornoScelto() === oggi ? 'adesso' : '08:00'));

  let dati = null;
  let oraDisegnata = null;

  const disegna = () => {
    if (!dati) return;
    const giorno = giornoScelto();
    if (!giorno) { sostituisci(esito, el('p', { class: 'esito-attesa' }, t.dataNonValida)); return; }
    const ora = oraScelta();
    oraDisegnata = selOra.value === 'adesso' ? ora : null;
    const opt = selLuogo.options[selLuogo.selectedIndex];
    const luogo = zonaDa(opt);
    const nomeLuogo = opt && opt.value ? (opt.dataset.nomeLingua || opt.dataset.nome) : '';
    const dove = !luogo ? t.inItalia : (luogo.tipo === 'citta' ? (lingua === 'en' ? `in ${nomeLuogo}` : aCitta(nomeLuogo)) : `in ${nomeLuogo}`);
    // Per tutta Italia ci sono anche gli scioperi locali: non colorano la giornata, ma si dice dove sono (viaggio.mjs).
    const comune = { scioperi: dati.scioperi, fasce: dati.fasce, franchigie: dati.franchigie, giorno, ora, luogo, dove, oggi, lingua, urlSciopero };
    const quando = `${dataMedia(giorno, lingua)} ${t.a} ${oraTesto(Number(ora.slice(0, 2)) * 60 + Number(ora.slice(3)))}`;
    const indirizzo = `${location.origin}${location.pathname}?v=${giorno}T${ora}&m=${encodeURIComponent(selMezzo.value)}${opt && opt.value ? `&l=${encodeURIComponent(opt.value)}` : ''}#viaggio`;
    if (selMezzo.value === 'tutti') {
      const righe = ORDINE.map((m) => {
        const r = esitoViaggio({ ...comune, mezzo: m });
        const b = el('button', { type: 'button', class: 'et-riga', 'data-mezzo': m },
          el('span', { class: 'et-nome' }, nomeMezzo(m, lingua)),
          el('span', { class: `pill esito-pill p-${r.stato}` }, r.etichetta),
          r.breve ? el('span', { class: 'et-breve' }, r.breve) : null);
        b.addEventListener('click', () => { selMezzo.value = m; memoria('mezzo', m); disegna(); });
        return el('li', { class: `et-${r.stato}` }, b);
      });
      esito.className = 'esito esito-tutti';
      sostituisci(esito,
        el('p', { class: 'esito-richiesta' }, t.tutti(dove, quando)),
        el('ul', { class: 'esito-tutti-elenco' }, righe),
        el('p', { class: 'nota' }, t.sceltaMezzo));
      return;
    }
    const r = esitoViaggio({ ...comune, mezzo: selMezzo.value });
    const richiesta = `${nomeMezzo(selMezzo.value, lingua)} ${dove}${r.azienda ? ` (${r.azienda})` : ''}, ${quando}`;
    const testoWa = `${richiesta}: ${r.etichetta}${r.breve ? ` (${r.breve})` : ''}. ${t.controlla} ${indirizzo}`;
    const copia = el('button', { type: 'button', class: 'btn btn-secondario btn-piccolo' }, t.copia);
    copia.addEventListener('click', async () => { try { await navigator.clipboard.writeText(indirizzo); copia.textContent = t.copiato; } catch { /* niente appunti: resta il link */ } });
    // Nel calendario del telefono non si mette lo sciopero di un'altra zona.
    const primoSciopero = r.scioperi.find((s) => !s.altrove);
    esito.className = `esito esito-${r.stato}`;
    sostituisci(esito,
      el('p', { class: 'esito-stato' }, el('span', { class: `pill esito-pill p-${r.stato}` }, r.etichetta), ' ', el('span', { class: 'esito-richiesta' }, richiesta)),
      // Bus e metro con più aziende: una barra per azienda, con il nome e il suo esito.
      ...(r.aziende ? r.aziende.map((a) => el('figure', { class: 'giornata' },
        el('figcaption', { class: 'giornata-titolo' }, a.nome, ' ', el('span', { class: `pill esito-pill p-${a.stato}` }, a.etichetta)),
        nodoBarra(a.giornata, r.minuto), nodoFasi(a.giornata, lingua)))
        : [el('figure', { class: 'giornata' }, nodoBarra(r.giornata, r.minuto), nodoFasi(r.giornata, lingua))]),
      el('ul', { class: 'esito-frasi' }, r.frasi.map((f) => el('li', null, f))),
      r.scioperi.length ? el('p', { class: 'esito-scioperi' }, `${t.scioperi} `, insieme(r.scioperi, (s) => s.titolo).flatMap((g, i) => [i ? '; ' : null,
        el('a', { href: g.length > 1 && lingua === 'it' ? urlDelGiorno(g, giorno) : g[0].url }, g[0].titolo), g.length > 1 ? ` (${g.length} ${t.quanti})` : null])) : null,
      el('p', { class: 'esito-fonti' }, `${t.fonti} `, [...r.fonti.map((f) => el('a', { href: f.url, rel: 'noopener' }, f.testo)), el('a', { href: CALENDARIO_MIT, rel: 'noopener' }, t.ministero)].flatMap((a, i) => [i ? ', ' : null, a])),
      r.stato === 'rischio' && lingua === 'it' ? el('p', { class: 'esito-fonti' }, 'Se il viaggio salta: ', el('a', { href: '/rimborsi/' }, 'cosa ti spetta e come chiederlo'), '.') : null,
      r.stato === 'nessuno' && lingua === 'it' ? el('p', { class: 'esito-fonti' }, 'Per saperlo se arriva uno sciopero: ', el('a', { href: '/calendario/' }, 'metti gli scioperi nel calendario del telefono'), '.') : null,
      el('div', { class: 'esito-azioni' },
        el('a', { class: 'btn btn-whatsapp btn-piccolo', href: `https://wa.me/?text=${encodeURIComponent(testoWa)}`, rel: 'noopener' }, t.whatsapp),
        primoSciopero ? el('a', { class: 'btn btn-secondario btn-piccolo', href: primoSciopero.ics }, t.calendario) : null,
        copia));
  };

  const salva = () => {
    memoria('mezzo', selMezzo.value || null);
    memoria('luogo', selLuogo.value || null);
  };
  selGiorno.addEventListener('change', () => { if (boxData) boxData.hidden = selGiorno.value !== 'altro'; riempiOre(selOra.value); disegna(); });
  if (inData) inData.addEventListener('change', () => { riempiOre(selOra.value); disegna(); });
  selOra.addEventListener('change', () => { oraDaAdesso = false; disegna(); });
  const rifai = () => { const ora = selOra.value; mettiGiorni(); riempiOre(ora); disegna(); };
  // «Adesso» vuol dire adesso e «Oggi» oggi: tornando sulla pagina più tardi, l'esito si rifà con l'ora e il giorno nuovi.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !dati) return;
    if (oggi !== oggiRoma() || (selOra.value === 'adesso' && oraDisegnata !== hhmm(minutoAdesso()))) rifai();
  });
  document.addEventListener('dati-nuovi', (ev) => {
    if (!dati) return;
    dati.scioperi = ev.detail.scioperi;
    rifai();
  });
  for (const x of [selMezzo, selLuogo]) x.addEventListener('change', () => { salva(); disegna(); });
  form.addEventListener('submit', (ev) => { ev.preventDefault(); disegna(); });

  Promise.all([caricaScioperi(), caricaBase()]).then(([s, b]) => {
    dati = { scioperi: s.scioperi, fasce: b.fasce || [], franchigie: b.franchigie || [] };
    disegna();
  }).catch(() => { sostituisci(esito, el('p', { class: 'esito-attesa' }, t.errore)); });
}

// ---------- «Adesso»: come va ogni mezzo in questo momento, nei giorni di sciopero ----------

/** Gli stessi nomi del riquadro statico (NOMI_ADESSO in scripts/lib/pagine.mjs). */
const NOMI_ADESSO = {
  it: { treno: 'Treni regionali', 'treno-lunga': 'Frecce, Intercity e Italo', 'bus-metro': 'Bus, tram e metro', aereo: 'Aerei', nave: 'Traghetti e navi', taxi: 'Taxi' },
  en: { treno: 'Regional trains', 'treno-lunga': 'Frecce, Intercity and Italo', 'bus-metro': 'Buses, trams and metro', aereo: 'Flights', nave: 'Ferries', taxi: 'Taxis' },
};

/**
 * Il riquadro «Adesso» (htmlAdesso in scripts/lib/pagine.mjs): per ogni mezzo con uno sciopero oggi, l'esito di «Posso
 * partire?» per questo momento, con le stesse regole e gli stessi dati. Si rifà ogni minuto e quando si torna sulla
 * pagina. Senza sciopero oggi (per esempio dopo la mezzanotte, o in home con una città senza scioperi) si nasconde.
 * @param {object} p - { sezione, caricaScioperi, caricaBase, luogoAttuale: () => zona o null, lingua }
 * @returns {() => void} la funzione che lo ridisegna (la home la chiama quando si sceglie un altro luogo)
 */
export function avviaAdesso({ sezione, caricaScioperi, caricaBase, luogoAttuale, lingua = 'it' }) {
  const elenco = sezione.querySelector('.adesso-elenco');
  const etichetta = sezione.querySelector('.adesso-eti');
  const ora = sezione.querySelector('.adesso-ora');
  const nomi = NOMI_ADESSO[lingua] || NOMI_ADESSO.it;
  const base = (sezione.dataset.mezzi || '').split(',').filter((m) => MEZZI.some((x) => x.id === m));
  // Nella pagina di uno sciopero: solo quello sciopero, nel suo luogo, con tutti i suoi mezzi.
  const idSciopero = sezione.dataset.sciopero || null;
  let luogoSciopero = null;
  if (idSciopero) { try { luogoSciopero = JSON.parse(sezione.dataset.luogo || 'null'); } catch { luogoSciopero = null; } }
  let dati = null;
  const disegna = () => {
    if (!dati || !elenco) return;
    const oggi = oggiRoma();
    const minuto = minutoAdesso();
    const luogo = idSciopero ? luogoSciopero : luogoAttuale();
    // In home, con una città scelta, anche bus e metro di quella città.
    const mezzi = !idSciopero && luogo && luogo.tipo === 'citta' && !base.includes('bus-metro') ? ['bus-metro', ...base] : base;
    const scioperi = idSciopero ? dati.scioperi.filter((s) => String(s.id) === idSciopero)
      : (luogo ? dati.scioperi : dati.scioperi.filter((s) => s.zona === 'nazionale'));
    const righe = [];
    for (const mezzo of ORDINE.filter((m) => mezzi.includes(m))) {
      const r = esitoViaggio({ scioperi, fasce: dati.fasce, franchigie: dati.franchigie, giorno: oggi, ora: hhmm(minuto), mezzo, luogo, oggi, lingua });
      // Traghetti e taxi solo con uno sciopero del loro settore, come in «Ora per ora».
      const proprio = idSciopero || (mezzo !== 'nave' && mezzo !== 'taxi') ? true : r.giornata.scioperi.some(({ s }) => s.settore === (mezzo === 'nave' ? 'traghetti' : 'taxi'));
      if (!r.giornata.scioperi.length || !proprio) continue;
      const nome = mezzo === 'bus-metro' && r.azienda ? `${nomi[mezzo]}: ${r.azienda}` : nomi[mezzo];
      righe.push(el('li', { class: `ad-voce et-${r.stato}`, 'data-mezzo': mezzo },
        el('span', { class: 'ad-nome' }, nome),
        // «Non alla tua ora» qui non ha senso: adesso quel mezzo va normalmente (lo sciopero è finito o deve cominciare).
        el('span', { class: 'ad-stato' }, r.stato === 'regolare' ? (lingua === 'en' ? 'Normal service' : 'Servizio normale') : r.etichetta),
        r.breve ? el('span', { class: 'ad-breve' }, r.breve) : null));
    }
    sezione.hidden = !righe.length;
    if (!righe.length) return;
    sostituisci(elenco, ...righe);
    if (etichetta) etichetta.textContent = lingua === 'en' ? 'Right now' : 'Adesso';
    if (ora) ora.textContent = lingua === 'en' ? `at ${oraTesto(minuto)}` : `alle ${oraTesto(minuto)}`;
  };
  Promise.all([caricaScioperi(), caricaBase()]).then(([s, b]) => {
    dati = { scioperi: s.scioperi, fasce: b.fasce || [], franchigie: b.franchigie || [] };
    disegna();
    setInterval(() => { if (!document.hidden) disegna(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) disegna(); });
    document.addEventListener('dati-nuovi', (ev) => { dati.scioperi = ev.detail.scioperi; disegna(); });
  }).catch(() => {});
  return disegna;
}

/** Nelle barre statiche («Ora per ora»): via i giorni passati, segno dell'ora attuale sulle barre di oggi. */
export function aggiornaOrePerOra(documento = document) {
  const oggi = oggiRoma();
  const p = partiRoma(new Date());
  const minuto = p.ore * 60 + p.minuti;
  for (const sez of documento.querySelectorAll('.ora-per-ora')) {
    let visibili = 0;
    for (const f of sez.querySelectorAll('figure.giornata[data-giorno]')) {
      const g = f.getAttribute('data-giorno');
      if (g < oggi) { f.hidden = true; continue; }
      visibili++;
      const barra = f.querySelector('svg.barra');
      if (g === oggi && barra && !barra.querySelector('.b-adesso')) barra.append(svg('rect', { x: Math.max(0, Math.min(1436, minuto - 4)), y: 0, width: 8, height: 12, class: 'b-adesso' }));
    }
    for (const h of sez.querySelectorAll('.ore-giorno')) {
      let n = h.nextElementSibling;
      let tutteNascoste = true;
      while (n && n.matches('figure.giornata')) { if (!n.hidden) tutteNascoste = false; n = n.nextElementSibling; }
      if (tutteNascoste) h.hidden = true;
    }
    if (!visibili) sez.hidden = true;
  }
}

export { MEZZI };
