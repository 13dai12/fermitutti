// «Posso partire?» nel browser: legge il modulo, calcola l'esito con src/js/viaggio.mjs e lo disegna senza innerHTML.
// Si carica solo nelle pagine che hanno il modulo (import dinamico da app.mjs). Le scelte restano in localStorage.
import { esitoViaggio, MEZZI, nomeMezzo, oraTesto, STATI_GIORNATA } from './viaggio.mjs';
import { oggiRoma, partiRoma, aggiungiGiorni, dataMedia, isoValida, differenzaGiorni } from './date.mjs';
import { aCitta } from './risposta.mjs';
import { el, svg } from './dom.mjs';

const TESTI = {
  it: {
    oggi: 'Oggi', domani: 'Domani', a: 'alle', inItalia: 'in Italia', scioperi: 'Sciopero:', fonti: 'Fonti:',
    ministero: 'calendario ufficiale del Ministero', whatsapp: 'Manda su WhatsApp', calendario: 'Aggiungi al calendario',
    copia: 'Copia il link', copiato: 'Link copiato', errore: 'Non riesco a caricare i dati in questo momento. Riprova tra poco.',
    controlla: 'Controlla il tuo viaggio:', tutti: (dove, quando) => `Tutti i mezzi ${dove}, ${quando}`, sceltaMezzo: 'Tocca un mezzo per i dettagli.',
    dataNonValida: 'Scegli una data da oggi in poi.',
  },
  en: {
    oggi: 'Today', domani: 'Tomorrow', a: 'at', inItalia: 'in Italy', scioperi: 'Strike:', fonti: 'Sources:',
    ministero: 'official Ministry calendar', whatsapp: 'Send on WhatsApp', calendario: 'Add to calendar',
    copia: 'Copy link', copiato: 'Link copied', errore: 'I cannot load the data right now. Please try again shortly.',
    controlla: 'Check your trip:', tutti: (dove, quando) => `All transport ${dove}, ${quando}`, sceltaMezzo: 'Tap a type of transport for details.',
    dataNonValida: 'Choose a date from today onwards.',
  },
};
const MIT = 'https://scioperi.mit.gov.it/mit2/public/scioperi';
const ORDINE = ['treno', 'treno-lunga', 'bus-metro', 'aereo', 'nave', 'taxi'];

/** Ora di adesso a Roma arrotondata ai 5 minuti successivi, come 'HH:MM' (al massimo 23:55). */
function oraAdesso() {
  const p = partiRoma(new Date());
  const m = Math.min(23 * 60 + 55, Math.ceil((p.ore * 60 + p.minuti) / 5) * 5);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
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
  return el('ul', { class: 'fasi' }, g.segmenti.map((x) => el('li', { class: `f-${x.stato}` }, el('span', { class: 'fasi-ore' }, `${oraTesto(x.da)}–${oraTesto(x.a)}`), ` ${stati[x.stato]}`)));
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
  const inOra = sezione.querySelector('#v-ora');
  const selMezzo = sezione.querySelector('#v-mezzo');
  const selLuogo = sezione.querySelector('#v-luogo');
  const esito = sezione.querySelector('#viaggio-esito');
  if (!form || !selGiorno || !inOra || !selMezzo || !selLuogo || !esito) return;
  const oggi = oggiRoma();

  // Giorni: se la pagina è stata costruita un altro giorno, si rifanno (oggi + 13 giorni).
  if (sezione.dataset.oggi !== oggi) {
    const scelto = selGiorno.value;
    const opzioni = Array.from({ length: 14 }, (_, i) => {
      const g = aggiungiGiorni(oggi, i);
      const d = dataMedia(g, lingua);
      const testo = i === 0 ? `${t.oggi}, ${d}` : (i === 1 ? `${t.domani}, ${d}` : d[0].toUpperCase() + d.slice(1));
      return el('option', { value: g, selected: g === scelto }, testo);
    });
    const altro = selGiorno.querySelector('option[value="altro"]');
    selGiorno.replaceChildren(...opzioni, altro || el('option', { value: 'altro' }, '…'));
    if (inData) inData.setAttribute('min', oggi);
  }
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
  if (daLink) { impostaGiorno(daLink.slice(0, 10)); inOra.value = daLink.slice(11); }
  else if (selGiorno.value < oggi) impostaGiorno(oggi);
  if (!daLink) inOra.value = selGiorno.value === oggi ? oraAdesso() : '08:00';

  let dati = null;
  const giornoScelto = () => {
    if (selGiorno.value !== 'altro') return selGiorno.value;
    const d = inData && inData.value;
    return d && isoValida(d) && d >= oggi && differenzaGiorni(oggi, d) <= 400 ? d : null;
  };

  const disegna = () => {
    if (!dati) return;
    const giorno = giornoScelto();
    if (!giorno) { esito.replaceChildren(el('p', { class: 'esito-attesa' }, t.dataNonValida)); return; }
    const ora = /^\d{2}:\d{2}$/.test(inOra.value) ? inOra.value : '08:00';
    const opt = selLuogo.options[selLuogo.selectedIndex];
    const luogo = zonaDa(opt);
    const nomeLuogo = opt && opt.value ? (opt.dataset.nomeLingua || opt.dataset.nome) : '';
    const dove = !luogo ? t.inItalia : (luogo.tipo === 'citta' ? (lingua === 'en' ? `in ${nomeLuogo}` : aCitta(nomeLuogo)) : `in ${nomeLuogo}`);
    // Tutta Italia: contano solo gli scioperi nazionali (uno sciopero locale non ferma il resto del Paese).
    const scioperi = luogo ? dati.scioperi : dati.scioperi.filter((s) => s.zona === 'nazionale');
    const comune = { scioperi, fasce: dati.fasce, franchigie: dati.franchigie, giorno, ora, luogo, dove, oggi, lingua, urlSciopero };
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
      esito.replaceChildren(
        el('p', { class: 'esito-richiesta' }, t.tutti(dove, quando)),
        el('ul', { class: 'esito-tutti-elenco' }, righe),
        el('p', { class: 'nota' }, t.sceltaMezzo));
      return;
    }
    const r = esitoViaggio({ ...comune, mezzo: selMezzo.value });
    const richiesta = `${nomeMezzo(selMezzo.value, lingua)} ${dove}, ${quando}`;
    const testoWa = `${richiesta}: ${r.etichetta}${r.breve ? ` (${r.breve})` : ''}. ${t.controlla} ${indirizzo}`;
    const copia = el('button', { type: 'button', class: 'btn btn-secondario btn-piccolo' }, t.copia);
    copia.addEventListener('click', async () => { try { await navigator.clipboard.writeText(indirizzo); copia.textContent = t.copiato; } catch { /* niente appunti: resta il link */ } });
    const primoSciopero = r.scioperi[0];
    esito.className = `esito esito-${r.stato}`;
    esito.replaceChildren(
      el('p', { class: 'esito-stato' }, el('span', { class: `pill esito-pill p-${r.stato}` }, r.etichetta), ' ', el('span', { class: 'esito-richiesta' }, richiesta)),
      el('figure', { class: 'giornata' }, nodoBarra(r.giornata, r.minuto), nodoFasi(r.giornata, lingua)),
      el('ul', { class: 'esito-frasi' }, r.frasi.map((f) => el('li', null, f))),
      r.scioperi.length ? el('p', { class: 'esito-scioperi' }, `${t.scioperi} `, r.scioperi.flatMap((s, i) => [i ? '; ' : null, el('a', { href: s.url }, s.titolo)])) : null,
      el('p', { class: 'esito-fonti' }, `${t.fonti} `, [...r.fonti.map((f) => el('a', { href: f.url, rel: 'noopener' }, f.testo)), el('a', { href: MIT, rel: 'noopener' }, t.ministero)].flatMap((a, i) => [i ? ', ' : null, a])),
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
  selGiorno.addEventListener('change', () => { if (boxData) boxData.hidden = selGiorno.value !== 'altro'; disegna(); });
  for (const x of [inData, inOra]) if (x) x.addEventListener('change', disegna);
  for (const x of [selMezzo, selLuogo]) x.addEventListener('change', () => { salva(); disegna(); });
  form.addEventListener('submit', (ev) => { ev.preventDefault(); disegna(); });

  Promise.all([caricaScioperi(), caricaBase()]).then(([s, b]) => {
    dati = { scioperi: s.scioperi, fasce: b.fasce || [], franchigie: b.franchigie || [] };
    disegna();
  }).catch(() => { esito.replaceChildren(el('p', { class: 'esito-attesa' }, t.errore)); });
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
