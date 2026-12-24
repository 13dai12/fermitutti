// Interfaccia nel browser. Regole: nessun innerHTML, nessun eval, solo createElement e textContent.
// I dati arrivano da /dati/*.json (stesso sito). Le preferenze restano in localStorage.
import { oggiRoma, dataMedia, dataOraRoma } from './date.mjs';
import { costruisciElenchi, STATI_GIORNO, ancoraGiorno } from './elenchi.mjs';
import { rispostaDomani, prossimiScioperi, testoProssimi, domandaPerLuogo, aCitta } from './risposta.mjs';
import { schedaModello, voceBreveModello, gruppiBrevi, righeDelGiorno, righeContinuano, testoAltri, testoProclamazioni } from './schede.mjs';
import { controlloRecente } from './stato.mjs';
import { el, sostituisci } from './dom.mjs';

const pagina = document.body.dataset.pagina || '';
/** Un file di dati si scarica una volta sola per pagina, anche se lo chiedono in due insieme (qui le richieste, non i dati). */
const inArrivo = new Map();

// ---------- utilità ----------

function memoria(chiave, valore) {
  try {
    if (valore === undefined) return localStorage.getItem(chiave);
    if (valore === null) localStorage.removeItem(chiave); else localStorage.setItem(chiave, valore);
  } catch { /* memoria non disponibile (navigazione privata): si continua senza */ }
  return null;
}

async function caricaJson(url) {
  const r = await fetch(url, { cache: 'no-cache', credentials: 'omit' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function unaVolta(url) {
  if (!inArrivo.has(url)) {
    const richiesta = caricaJson(url);
    inArrivo.set(url, richiesta);
    richiesta.catch(() => inArrivo.delete(url));
  }
  return inArrivo.get(url);
}
const SCIOPERI = '/dati/scioperi.json';
const scioperi = () => unaVolta(SCIOPERI);
const base = () => unaVolta('/dati/base.json');

/**
 * Una scheda lasciata aperta (sul telefono capita per giorni) direbbe ancora «Oggi» di ieri e non saprebbe delle revoche:
 * quando torna davanti dopo mezz'ora, o in un altro giorno, si rileggono i dati e chi li mostra si rifà (evento
 * «dati-nuovi»). Senza rete resta tutto com'era.
 */
function tieniInPari() {
  let letto = Date.now();
  let giorno = oggiRoma();
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || (giorno === oggiRoma() && Date.now() - letto < 30 * 60000)) return;
    let nuovi;
    try { nuovi = await caricaJson(SCIOPERI); } catch { return; }
    letto = Date.now();
    giorno = oggiRoma();
    inArrivo.set(SCIOPERI, Promise.resolve(nuovi));
    document.dispatchEvent(new CustomEvent('dati-nuovi', { detail: nuovi }));
    controllaFreschezza();
  });
}

function tempoFa(iso) {
  const minuti = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minuti)) return '';
  if (minuti < 2) return 'pochi istanti fa';
  if (minuti < 60) return `${minuti} minuti fa`;
  const ore = Math.round(minuti / 60);
  if (ore < 48) return ore === 1 ? "un'ora fa" : `${ore} ore fa`;
  return `${Math.round(ore / 24)} giorni fa`;
}

// ---------- tema ----------

function avviaTema() {
  const btn = document.getElementById('tema-btn');
  if (!btn) return;
  const attuale = () => document.documentElement.getAttribute('data-tema')
    || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'scuro' : 'chiaro');
  const aggiornaEtichetta = () => btn.setAttribute('aria-label', attuale() === 'scuro' ? 'Passa al tema chiaro' : 'Passa al tema scuro');
  aggiornaEtichetta();
  btn.addEventListener('click', () => {
    const nuovo = attuale() === 'scuro' ? 'chiaro' : 'scuro';
    document.documentElement.setAttribute('data-tema', nuovo);
    memoria('tema', nuovo);
    aggiornaEtichetta();
  });
}

// ---------- avviso dati vecchi e tempi relativi ----------

function aggiornaTempi() {
  for (const t of document.querySelectorAll('time[data-relativo]')) {
    const iso = t.getAttribute('datetime');
    if (!iso || t.dataset.fatto) continue;
    t.dataset.fatto = '1';
    t.append(document.createTextNode(` (${tempoFa(iso)})`));
  }
}

function mostraOraControllo(iso) {
  for (const t of document.querySelectorAll('time[data-controllo]')) {
    t.setAttribute('datetime', iso);
    t.textContent = dataOraRoma(iso) + (t.hasAttribute('data-relativo') ? ` (${tempoFa(iso)})` : '');
  }
}

async function controllaFreschezza() {
  // Le due richieste partono insieme; /api/stato può mancare (server locale, funzione ferma) senza conseguenze.
  const vivoInArrivo = caricaJson('/api/stato').catch(() => null);
  let stato;
  try { stato = (await caricaJson('/dati/stato.json')); } catch { return; }
  const recente = controlloRecente(await vivoInArrivo, stato);
  if (recente) mostraOraControllo(recente);
  const avviso = document.getElementById('avviso-dati');
  const testo = document.getElementById('avviso-dati-testo');
  if (!avviso || !testo) return;
  const ore = Number(stato.ore_avviso) || 8;
  const ultima = recente || stato.ultima_pubblicazione || stato.ultima_verifica_riuscita;
  const vecchio = ultima && (Date.now() - Date.parse(ultima)) / 3600000 > ore;
  if (stato.fonte_guasta_dal) {
    testo.textContent = `la fonte ufficiale non risponde dal ${dataOraRoma(stato.fonte_guasta_dal)}. Vedi i dati dell'ultimo controllo riuscito${stato.ultima_verifica_riuscita ? ` (${dataOraRoma(stato.ultima_verifica_riuscita)})` : ''}: verifica con la tua azienda di trasporto.`;
    avviso.hidden = false;
  } else if (vecchio || !ultima) {
    testo.textContent = ultima ? `i dati non vengono aggiornati da ${tempoFa(ultima).replace(' fa', '')} (ultimo aggiornamento: ${dataOraRoma(ultima)}). Verifica con la tua azienda di trasporto.` : 'non sappiamo quando i dati sono stati aggiornati l\'ultima volta.';
    avviso.hidden = false;
  }
}

// ---------- schede ed elenchi (stessa struttura dell'HTML statico) ----------

function nodoScheda(m, livello) {
  const h = `h${Math.min(Math.max(livello, 2), 6)}`;
  return el('li', { class: m.classe, 'data-id': m.id },
    el('p', { class: 'scheda-etichette' }, m.etichette.flatMap((x, i) => [i ? ' ' : null, el('span', { class: `pill ${x.classe}` }, x.testo)])),
    el(h, { class: 'scheda-titolo' }, el('a', { href: m.url }, m.titolo)),
    el('p', { class: 'scheda-quando' }, m.quando, m.orario ? el('span', { class: 'scheda-orario' }, m.orario) : null),
    m.orari ? el('ul', { class: 'scheda-orari' }, m.orari.map((o) => el('li', null, el('span', { class: 'om-mezzi' }, o.mezzi), ` ${o.testo}`))) : null,
    m.modalita ? el('p', { class: 'scheda-modalita' }, `Orari: ${m.modalita}`) : null,
    m.chi ? el('p', { class: 'scheda-chi' }, m.chi) : null,
    m.garantite ? el('p', { class: 'scheda-garantite' }, m.garantite) : null,
    m.note.map((n) => el('p', { class: 'scheda-nota' }, n)),
    m.link ? el('p', { class: 'scheda-nota' }, el('a', { href: m.link.url }, m.link.testo)) : null,
    m.proclamazioni ? el('details', { class: 'scheda-proclamazioni' }, el('summary', {}, testoProclamazioni(m.proclamazioni.length)),
      el('ul', {}, m.proclamazioni.map((p) => el('li', {}, el('a', { href: p.url }, p.testo))))) : null);
}

/** Riga breve (stessa struttura di htmlVoceBreve in scripts/lib/pagine.mjs). */
function nodoBreve(m) {
  return el('li', { class: m.classe, 'data-id': m.id },
    el('a', { href: m.url }, m.titolo),
    m.stato ? ' ' : null, m.stato ? el('span', { class: `pill ${m.stato.classe}` }, m.stato.testo) : null,
    m.dettagli ? ' ' : null, m.dettagli ? el('span', { class: 'breve-dettagli' }, m.dettagli) : null);
}

/** Stessa struttura di htmlRighe in scripts/lib/pagine.mjs. */
function nodoRighe(righe) {
  return righe.length ? el('ul', { class: 'elenco-brevi' }, righe.map((x) => (x.voce ? nodoBreve(x.voce) : nodoGruppoBrevi(x.gruppo)))) : null;
}
const nodoBrevi = (lista, oggi, giorno) => nodoRighe(gruppiBrevi(lista.map((s) => voceBreveModello(s, oggi, { giorno }))));

/** Stessa struttura di htmlGruppoBrevi in scripts/lib/pagine.mjs. */
function nodoGruppoBrevi(g) {
  return el('li', { class: 'breve gruppo-brevi' }, el('details', null,
    el('summary', null, el('span', { class: 'gb-titolo' }, g.titolo),
      g.stato ? ' ' : null, g.stato ? el('span', { class: `pill ${g.stato.classe}` }, g.stato.testo) : null,
      ' ', el('span', { class: 'breve-dettagli' }, g.sommario)),
    el('ul', { class: 'elenco-brevi' }, g.voci.map(nodoBreve))));
}

/** Stesso testo di TESTO_CONTINUANO in scripts/lib/pagine.mjs. */
const TESTO_CONTINUANO = 'Anche in questo giorno:';

function nodiGruppo(g, oggi, livello) {
  const nodi = [];
  const { altriBrevi, continuano } = g;
  const soli = !g.principali.length && !g.brevi.length && !continuano.length;
  if (soli) nodi.push(el('p', { class: 'nessuno' }, 'Nessuno sciopero per chi viaggia.'));
  else if (g.principali.length) nodi.push(el('ul', { class: 'elenco-schede' }, g.principali.map((s) => nodoScheda(schedaModello(s, oggi, { giorno: g.giorno }), livello))));
  const righe = nodoRighe(righeDelGiorno(g, oggi));
  if (righe) nodi.push(righe);
  if (continuano.length) nodi.push(el('div', { class: 'continuano' }, el('p', { class: 'continuano-eti' }, TESTO_CONTINUANO), nodoRighe(righeContinuano(g, oggi))));
  if (g.altri.length || altriBrevi.length) {
    nodi.push(el('details', { class: 'altri' },
      el('summary', null, testoAltri(g.altri.length + altriBrevi.length, soli)),
      g.altri.length ? el('ul', { class: 'elenco-schede' }, g.altri.map((s) => nodoScheda(schedaModello(s, oggi, { giorno: g.giorno }), livello))) : null,
      nodoBrevi(altriBrevi, oggi, g.giorno)));
  }
  return nodi;
}

function disegnaElenchi(contenitore, elenchi, oggi) {
  const sezioni = elenchi.sezioni.map((sez) => {
    const corpo = [];
    const unGiorno = sez.id === 'oggi' || sez.id === 'domani';
    if (unGiorno) {
      const g = sez.giorni[0];
      if (!g.principali.length && !g.altri.length) corpo.push(el('p', { class: 'nessuno' }, sez.vuoto));
      else corpo.push(...nodiGruppo(g, oggi, 3));
    } else if (!sez.giorni.length) {
      corpo.push(el('p', { class: 'nessuno' }, sez.vuoto));
    } else {
      for (const g of sez.giorni) {
        const t = dataMedia(g.giorno);
        corpo.push(el('h3', { class: `giorno-titolo g-${g.stato}`, id: ancoraGiorno(g.giorno) }, t[0].toUpperCase() + t.slice(1)), ...nodiGruppo(g, oggi, 4));
      }
    }
    // Stesso testo di TESTO_TRALASCIATI in scripts/lib/pagine.mjs.
    if (sez.tralasciati) corpo.push(el('p', { class: 'nota' }, 'Gli scioperi di merci e servizi, che di norma non toccano chi viaggia, sono nelle pagine ', el('a', { href: '/scioperi/' }, 'mese per mese'), '.'));
    const stato = unGiorno ? sez.giorni[0].stato : 'periodo';
    return el('section', { id: sez.id, class: `giorno g-${stato}`, 'aria-labelledby': `t-${sez.id}` },
      el('h2', { id: `t-${sez.id}` }, sez.titolo, sez.data ? ' ' : null, sez.data ? el('span', { class: 'data-sezione' }, sez.data) : null),
      corpo);
  });
  sostituisci(contenitore, ...sezioni);
}

/** La linea dei prossimi giorni: stessa struttura di htmlLinea in scripts/lib/pagine.mjs. */
function nodoLinea(linea) {
  const fermata = (f) => {
    const testo = [el('span', { class: 'l-sigla', 'aria-hidden': 'true' }, f.sigla), el('span', { class: 'l-num', 'aria-hidden': 'true' }, String(f.numero)), el('span', { class: 'nascosto' }, f.etichetta)];
    return el('li', { class: `fermata l-${f.stato}` }, f.ancora ? el('a', { href: `#${f.ancora}` }, testo) : el('span', { class: 'l-voce' }, testo));
  };
  return [
    el('ol', { class: 'fermate' }, linea.fermate.map(fermata)),
    el('ul', { class: 'linea-legenda', 'aria-hidden': 'true' }, linea.legenda.map((s) => el('li', { class: `l-${s}` }, STATI_GIORNO[s]))),
  ];
}

function aggiornaLinea(linea) {
  const nav = document.getElementById('linea');
  if (nav) sostituisci(nav, ...nodoLinea(linea));
}

/** I prossimi scioperi in fondo alle pagine di zona: stessa struttura di htmlProssimi in scripts/lib/pagine.mjs. */
function nodoProssimi(gruppi, dove) {
  if (!gruppi.length) return el('p', { id: 'faq-prossimi' }, testoProssimi([], dove));
  return el('ul', { id: 'faq-prossimi', class: 'elenco-prossimi' }, gruppi.map((g) => el('li', null,
    el('strong', null, g.etichetta), ': ',
    g.voci.flatMap((v, i) => [i ? '; ' : null, el('a', { href: v.url }, v.testo), v.dopo || null]), '.')));
}

/** Riquadro «C'è sciopero domani?» e prossimi scioperi, rifatti con gli stessi testi della build (src/js/risposta.mjs). */
function aggiornaRisposta(scioperiCompatti, oggi, { zona, settori, dove, domanda }) {
  const box = document.getElementById('risposta');
  if (box) {
    const r = rispostaDomani(scioperiCompatti, oggi, { zona, settori, dove });
    box.className = `risposta ${r.oggi || r.domani || r.parziale ? 'risposta-si' : 'risposta-no'}`;
    const titolo = document.getElementById('risposta-titolo');
    if (titolo && domanda) titolo.textContent = domanda;
    const testo = document.getElementById('risposta-testo');
    if (testo) testo.textContent = r.testo;
    const link = document.getElementById('risposta-link');
    if (link) {
      sostituisci(link, ...(r.link ? [el('a', { href: r.link.url }, r.link.testo)] : []));
      link.hidden = !r.link;
    }
  }
  const prossimi = document.getElementById('faq-prossimi');
  if (prossimi) prossimi.replaceWith(nodoProssimi(prossimiScioperi(scioperiCompatti, oggi, { zona, settori }), dove));
}

/** "a Milano", "in Lombardia" oppure "" (tutta Italia). */
function doveDi(zona) {
  if (!zona || !zona.nome) return '';
  return zona.tipo === 'citta' ? aCitta(zona.nome) : `in ${zona.nome}`;
}

function zonaDaOpzione(opt) {
  if (!opt || !opt.value) return null;
  if (opt.dataset.tipo === 'citta') return { tipo: 'citta', provincia: opt.dataset.provincia, regione: opt.dataset.regione, nome: opt.dataset.nome };
  if (opt.dataset.tipo === 'regione') return { tipo: 'regione', regione: opt.dataset.regione, nome: opt.dataset.nome };
  return null;
}

async function ridisegna({ zona = null, settori = null, forza = false, dove = '', domanda = null } = {}) {
  const contenitore = document.getElementById('elenchi');
  if (!contenitore) return;
  const oggi = oggiRoma();
  // La pagina costruita oggi mostra già la zona giusta: nessun download. Si ridisegna solo con un altro giorno o un'altra zona.
  if (!forza && contenitore.dataset.oggi === oggi) return;
  let dati;
  try { dati = await scioperi(); } catch { return; }
  const giorni = Number(contenitore.dataset.giorni) || 7;
  const n = Number(contenitore.dataset.dettaglio);
  const dettaglio = contenitore.dataset.dettaglio && Number.isFinite(n) ? n : null;
  const elenchi = costruisciElenchi(dati.scioperi, oggi, { zona, settori, giorniAvanti: giorni, dettaglio });
  disegnaElenchi(contenitore, elenchi, oggi);
  aggiornaRisposta(dati.scioperi, oggi, { zona, settori, dove, domanda });
  aggiornaLinea(elenchi.linea);
  // Segnale per chi controlla la pagina (anche le prove con il browser): quale zona è disegnata adesso.
  contenitore.dataset.vista = zona ? (zona.nome || '') : 'tutta Italia';
}

// ---------- home: scelta della città ----------

function avviaHome() {
  const sel = document.getElementById('scegli-luogo');
  if (!sel) return ridisegna();
  const salvato = memoria('luogo');
  if (salvato && [...sel.options].some((o) => o.value === salvato)) sel.value = salvato;
  const applica = (forza) => {
    const opt = sel.options[sel.selectedIndex];
    const zona = zonaDaOpzione(opt);
    const dove = doveDi(zona);
    ridisegna({ zona, forza, dove, domanda: domandaPerLuogo(dove) });
  };
  sel.addEventListener('change', () => { memoria('luogo', sel.value || null); applica(true); allinea(sel, document.getElementById('v-luogo')); });
  // Un solo luogo per tutta la pagina: «Dove» di «Posso partire?» segue la scelta in alto, e viceversa.
  const dove = document.getElementById('v-luogo');
  if (dove) dove.addEventListener('change', () => allinea(dove, sel));
  applica(Boolean(sel.value));
  document.addEventListener('dati-nuovi', () => applica(true));
}

/** Porta su `verso` la scelta di `da`, se c'è tra le sue voci, e avvisa chi ascolta `verso` (una volta sola: poi i valori sono uguali). */
function allinea(da, verso) {
  if (!verso || verso.value === da.value || ![...verso.options].some((o) => o.value === da.value)) return;
  verso.value = da.value;
  verso.dispatchEvent(new Event('change'));
}

function avviaZona() {
  const b = document.body.dataset;
  let zona = null;
  if (b.zonaTipo === 'citta') zona = { tipo: 'citta', provincia: b.zonaProvincia, regione: b.zonaRegione };
  else if (b.zonaTipo === 'regione') zona = { tipo: 'regione', regione: b.zonaRegione };
  const settori = b.settore ? [b.settore] : null;
  // Le pagine di zona contengono già i dati della zona: si ridisegna solo se la data è cambiata. Una pagina costruita oggi
  // è già giusta: nessun download dei dati (una richiesta in meno a ogni visita, anche per i motori che disegnano la pagina).
  const luogo = { zona, settori, dove: b.dove || '' };
  ridisegna(luogo);
  document.addEventListener('dati-nuovi', () => ridisegna({ ...luogo, forza: true }));
}

// ---------- calendario e widget ----------

function avviaCalendario() {
  const sel = document.getElementById('scegli-feed');
  const box = document.getElementById('iscrizione');
  if (!sel || !box) return;
  const webcal = document.getElementById('link-webcal');
  const google = document.getElementById('link-google');
  const https = document.getElementById('link-https');
  const titolo = document.getElementById('iscrizione-titolo');
  const host = location.host;
  const salvato = memoria('luogo');
  if (salvato && [...sel.options].some((o) => o.value === salvato)) sel.value = salvato;
  const applica = () => {
    const v = sel.value;
    let nome = 'italia', etichetta = 'Tutti gli scioperi in Italia';
    const opt = sel.options[sel.selectedIndex];
    if (v.startsWith('c:')) { nome = `citta-${v.slice(2)}`; etichetta = `Scioperi ${aCitta(opt.dataset.nome)}`; }
    else if (v.startsWith('r:')) { nome = `regione-${v.slice(2)}`; etichetta = `Scioperi in ${opt.dataset.nome}`; }
    else if (v.startsWith('s:')) { nome = `settore-${v.slice(2)}`; etichetta = `Scioperi: ${opt.dataset.nome.toLowerCase()} (tutta Italia)`; }
    if (!/^[a-z0-9-]+$/.test(nome)) return;
    const percorso = `/ics/${nome}.ics`;
    webcal.setAttribute('href', `webcal://${host}${percorso}`);
    google.setAttribute('href', `https://www.google.com/calendar/render?cid=webcal://${host}${percorso}`);
    https.textContent = `https://${host}${percorso}`;
    titolo.textContent = etichetta;
  };
  sel.addEventListener('change', applica);
  applica();
}

function avviaIncorpora() {
  const sel = document.getElementById('scegli-widget');
  const area = document.getElementById('codice-widget');
  const anteprima = document.getElementById('anteprima-widget');
  if (!sel || !area) return;
  const salvato = memoria('luogo');
  if (salvato && salvato.startsWith('c:') && [...sel.options].some((o) => o.value === salvato)) sel.value = salvato;
  const applica = () => {
    const opt = sel.options[sel.selectedIndex];
    if (!opt || !opt.value.startsWith('c:')) return;
    const slug = opt.value.slice(2);
    if (!/^[a-z0-9-]+$/.test(slug)) return;
    const baseUrl = area.dataset.base;
    area.value = `<iframe src="${baseUrl}/widget/${slug}/" title="Prossimi scioperi ${aCitta(opt.dataset.nome.replace(/["<>&]/g, ''))}" width="100%" height="380" style="border:0" loading="lazy"></iframe>`;
    if (anteprima) anteprima.setAttribute('href', `/widget/${slug}/`);
  };
  sel.addEventListener('change', applica);
  applica();
}

// ---------- copia e condividi ----------

function avviaPulsanti() {
  for (const b of document.querySelectorAll('[data-copia]')) {
    b.addEventListener('click', async () => {
      const bersaglio = document.getElementById(b.dataset.copia);
      if (!bersaglio) return;
      const testo = 'value' in bersaglio && bersaglio.tagName === 'TEXTAREA' ? bersaglio.value : bersaglio.textContent;
      try { await navigator.clipboard.writeText(testo); b.textContent = 'Copiato'; } catch {
        if (bersaglio.select) bersaglio.select();
        b.textContent = 'Seleziona e copia';
      }
    });
  }
  for (const b of document.querySelectorAll('[data-condividi]')) {
    if (!navigator.share) { b.hidden = true; continue; }
    b.addEventListener('click', () => {
      navigator.share({ title: b.dataset.titolo || document.title, url: b.dataset.condividi }).catch(() => {});
    });
  }
}

// ---------- assistente ----------

let assistente = null;

async function preparaAssistente() {
  if (assistente) return assistente;
  const [{ creaAssistente }, dati, b] = await Promise.all([import('./assistente.mjs'), scioperi(), base()]);
  assistente = creaAssistente({ scioperi: dati.scioperi, base: b });
  return assistente;
}

function nodoRisposta(r) {
  const parti = [el('p', null, r.testo)];
  if (r.elenco && r.elenco.length) {
    parti.push(el('ul', null, r.elenco.map((x) => el('li', null,
      x.url ? el('a', { href: x.url, rel: /^https:/.test(x.url) ? 'noopener' : null }, x.titolo) : x.titolo,
      x.dettaglio ? el('br') : null, x.dettaglio ? el('span', { class: 'nota' }, x.dettaglio) : null))));
  }
  for (const a of r.aggiunte || []) parti.push(el('p', null, a));
  if (r.link && r.link.length) {
    parti.push(el('p', { class: 'chat-link' }, r.link.flatMap((l, i) => [i ? ' · ' : null, el('a', { href: l.url, rel: /^https:/.test(l.url) ? 'noopener' : null }, l.testo)])));
  }
  return el('div', { class: 'msg msg-bot' }, parti);
}

function avviaAssistente() {
  const form = document.getElementById('chat-form');
  const campo = document.getElementById('chat-domanda');
  const risposte = document.getElementById('chat-risposte');
  const sugg = document.getElementById('chat-suggerimenti');
  if (!form || !campo || !risposte || !sugg) return;
  const mostraSuggerimenti = (lista) => {
    sostituisci(sugg, ...lista.slice(0, 4).map((t) => {
      const b = el('button', { type: 'button' }, t);
      b.addEventListener('click', () => { campo.value = t; chiedi(t); });
      return b;
    }));
  };
  const chiedi = async (domanda) => {
    const q = String(domanda || '').trim().slice(0, 200);
    if (!q) return;
    risposte.append(el('div', { class: 'msg msg-utente' }, q));
    let r;
    try {
      const a = await preparaAssistente();
      r = a.rispondi(q, { oggi: oggiRoma() });
    } catch {
      r = { testo: 'Non riesco a caricare i dati in questo momento. Riprova tra poco o guarda la pagina iniziale.', aggiunte: [], elenco: [], link: [{ testo: 'Scioperi di oggi e domani', url: '/' }], suggerimenti: [] };
    }
    risposte.append(nodoRisposta(r));
    while (risposte.children.length > 20) risposte.firstElementChild.remove();
    mostraSuggerimenti(r.suggerimenti && r.suggerimenti.length ? r.suggerimenti : []);
    campo.value = '';
    risposte.lastElementChild.scrollIntoView({ block: 'nearest' });
  };
  form.addEventListener('submit', (ev) => { ev.preventDefault(); chiedi(campo.value); });
  campo.addEventListener('focus', () => { preparaAssistente().catch(() => {}); }, { once: true });
  mostraSuggerimenti(["C'è sciopero domani?", 'Scioperi dei treni questa settimana', 'Fasce garantite a Roma', 'Come metto gli scioperi nel calendario?']);
  const domandaIniziale = new URLSearchParams(location.search).get('d');
  if (domandaIniziale) { campo.value = domandaIniziale.slice(0, 200); chiedi(domandaIniziale); }
}

// ---------- «Posso partire?» e «Ora per ora» (modulo a parte, caricato solo dove serve) ----------

const lingua = document.documentElement.lang === 'en' ? 'en' : 'it';

/** Il luogo della pagina per «Adesso»: in home quello scelto in alto, nelle pagine di città e regioni il loro. */
function luogoAttuale() {
  const sel = document.getElementById('scegli-luogo');
  if (sel) return zonaDaOpzione(sel.options[sel.selectedIndex]);
  const b = document.body.dataset;
  if (b.zonaTipo === 'citta') return { tipo: 'citta', provincia: b.zonaProvincia, regione: b.zonaRegione, nome: b.zonaNome };
  if (b.zonaTipo === 'regione') return { tipo: 'regione', regione: b.zonaRegione, nome: b.zonaRegione };
  return null;
}

function avviaViaggioSePresente() {
  const sezione = document.getElementById('viaggio');
  const adesso = document.getElementById('adesso');
  if (!sezione && !adesso && !document.querySelector('.ora-per-ora')) return;
  import('./ui-viaggio.mjs').then((m) => {
    m.aggiornaOrePerOra();
    if (sezione) {
      m.avviaViaggio({
        sezione, caricaScioperi: scioperi, caricaBase: base, memoria, lingua,
        urlSciopero: lingua === 'en' ? (slug) => `/en/strike/${slug}/` : (slug) => `/sciopero/${slug}/`,
      });
    }
    if (adesso) {
      const ridisegnaAdesso = m.avviaAdesso({ sezione: adesso, caricaScioperi: scioperi, caricaBase: base, luogoAttuale, lingua });
      const sel = document.getElementById('scegli-luogo');
      if (sel) sel.addEventListener('change', () => ridisegnaAdesso());
    }
  }).catch(() => {});
}

// ---------- schede: «Scioperi», «Ora per ora», «Posso partire?» ----------

/**
 * Una scheda alla volta (vedi htmlViste in scripts/lib/pagine.mjs). Le schede sono link alle parti della pagina: senza
 * JavaScript non servono e le parti stanno una sotto l'altra; con JavaScript si vede solo la parte scelta. Tastiera:
 * frecce, Inizio e Fine tra le schede. Un indirizzo con #ancora (un giorno della linea, una parte della pagina) apre la
 * scheda che la contiene; un indirizzo condiviso di «Posso partire?» (?v=...) apre quella scheda.
 */
function avviaViste() {
  const barra = document.querySelector('[data-viste]');
  if (!barra) return;
  const schede = [...barra.querySelectorAll('.vista-tab')];
  const viste = schede.map((s) => document.getElementById(s.getAttribute('href').slice(1)));
  if (!schede.length || viste.some((v) => !v)) return;
  barra.setAttribute('role', 'tablist');
  barra.setAttribute('aria-label', 'Cosa vuoi vedere');
  schede.forEach((s, i) => {
    s.setAttribute('role', 'tab');
    s.setAttribute('aria-controls', viste[i].id);
    viste[i].setAttribute('role', 'tabpanel');
    viste[i].setAttribute('aria-labelledby', s.id);
  });
  const mostra = (i) => schede.forEach((s, j) => {
    const scelta = i === j;
    s.classList.toggle('attiva', scelta);
    s.setAttribute('aria-selected', String(scelta));
    s.tabIndex = scelta ? 0 : -1;
    viste[j].classList.toggle('attiva', scelta);
  });
  const attuale = () => Math.max(0, schede.findIndex((s) => s.classList.contains('attiva')));
  barra.addEventListener('click', (ev) => {
    const s = ev.target.closest('.vista-tab');
    if (!s) return;
    ev.preventDefault();
    mostra(schede.indexOf(s));
  });
  barra.addEventListener('keydown', (ev) => {
    if (ev.key === ' ') { ev.preventDefault(); ev.target.click(); return; }
    const verso = { ArrowRight: attuale() + 1, ArrowLeft: attuale() - 1, Home: 0, End: schede.length - 1 }[ev.key];
    if (verso === undefined) return;
    ev.preventDefault();
    const j = (verso + schede.length) % schede.length;
    mostra(j);
    schede[j].focus();
  });
  const daIndirizzo = () => {
    let id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { /* ancora non valida: si resta dove si è */ }
    const bersaglio = id ? document.getElementById(id) : null;
    let i = bersaglio ? viste.findIndex((v) => v.contains(bersaglio)) : -1;
    if (i < 0 && new URLSearchParams(location.search).has('v')) i = viste.findIndex((v) => v.id === 'vista-viaggio');
    if (i < 0) return;
    mostra(i);
    if (bersaglio && bersaglio !== viste[i]) bersaglio.scrollIntoView();
  };
  mostra(attuale());
  daIndirizzo();
  window.addEventListener('hashchange', daIndirizzo);
}

// ---------- indice delle città: cerca mentre scrivi ----------

/** Nome senza accenti, apostrofi, spazi e trattini: «L'Aquila» si trova con «laquila», «Forlì» con «forli». */
function chiaveRicerca(t) {
  return String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function avviaCerca() {
  const campo = document.getElementById('cerca-luogo');
  if (!campo) return;
  const voci = [...document.querySelectorAll('.indice li[data-nome]')];
  const nomi = voci.map((li) => chiaveRicerca(li.dataset.nome));
  const sezioni = [...document.querySelectorAll('.indice')];
  const esito = document.getElementById('cerca-esito');
  const filtra = () => {
    const q = chiaveRicerca(campo.value);
    let trovate = 0;
    voci.forEach((li, i) => { const si = !q || nomi[i].includes(q); li.hidden = !si; if (si) trovate += 1; });
    sezioni.forEach((s) => { s.hidden = !s.querySelector('li[data-nome]:not([hidden])'); });
    if (esito) esito.textContent = q && !trovate ? 'Nessuna città o regione con questo nome. Le città più piccole non hanno una pagina: cerca la tua regione.' : '';
  };
  campo.addEventListener('input', filtra);
  // Invio con un solo risultato: si apre la sua pagina.
  campo.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const visibili = voci.filter((li) => !li.hidden);
    if (campo.value.trim() && visibili.length === 1) { ev.preventDefault(); visibili[0].querySelector('a').click(); }
  });
  if (campo.value) filtra();
}

// ---------- avvio ----------

avviaTema();
avviaViste();
avviaCerca();
aggiornaTempi();
controllaFreschezza();
avviaPulsanti();
if (pagina === 'home') avviaHome();
if (pagina === 'zona') avviaZona();
if (pagina === 'calendario') avviaCalendario();
if (pagina === 'incorpora') avviaIncorpora();
if (document.getElementById('chat-form')) avviaAssistente();
avviaViaggioSePresente();
if (document.querySelector('#elenchi, #viaggio, #adesso')) tieniInPari();
const sezioneRimborsi = document.getElementById('richiesta');
if (sezioneRimborsi) import('./ui-rimborsi.mjs').then((m) => m.avviaRimborsi(sezioneRimborsi)).catch(() => {});
if (document.querySelector('[data-colonne], #si-fara')) import('./ui-storico.mjs').catch(() => {});
