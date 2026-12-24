// «Ora per ora»: la giornata di sciopero mezzo per mezzo, come barra e come testo (HTML statico, leggibile anche dai motori).
// I dati vengono da src/js/viaggio.mjs (giornata); il browser disegna le stesse barre per il controllo del viaggio
// (src/js/ui-viaggio.mjs), con le stesse classi. La barra è un SVG con attributi (niente style: la CSP non lo permette).
import { e, urlSicuro } from './html.mjs';
import { dataMedia, aggiungiGiorni } from './date.mjs';
import { giornata, giornateBus, nomeGruppo, STATI_GIORNATA, oraTesto, oreTratto, nomeMezzo } from '../../src/js/viaggio.mjs';
import { aCitta } from '../../src/js/risposta.mjs';
import { perAssistente } from './fasce.mjs';

const FASCE = perAssistente();

const TESTI = {
  it: {
    titolo: 'Ora per ora',
    intro: 'Quando c\'è sciopero e quando i servizi sono garantiti, secondo il calendario ufficiale e le fasce pubblicate dalle aziende.',
    nomi: { treno: 'Treni regionali', 'treno-lunga': 'Frecce, Intercity e Italo', 'bus-metro': 'Bus, tram e metro', aereo: 'Aerei', nave: 'Traghetti e navi', taxi: 'Taxi' },
    lunga: 'Viaggiano solo i treni dell\'elenco dei treni garantiti.',
    primaDi: (inizio, fine) => `I treni partiti prima delle ${inizio} sono garantiti se arrivano a destinazione entro le ${fine}.`,
    busAltrove: 'Bus, tram e metro: gli orari e le fasce garantite cambiano da città a città.',
    scegli: 'Guarda la tua città',
    fonti: 'Fasce garantite:',
    senzaFasce: 'Fasce garantite non trovate su una pagina ufficiale: controlla gli',
    avvisiDi: (azienda) => `avvisi di ${azienda}`,
    legenda: 'Legenda',
  },
  en: {
    titolo: 'Hour by hour',
    intro: 'When the strike is on and when services are guaranteed, according to the official calendar and the hours published by the companies.',
    nomi: { treno: 'Regional trains', 'treno-lunga': 'Frecce, Intercity and Italo', 'bus-metro': 'Buses, trams and metro', aereo: 'Flights', nave: 'Ferries', taxi: 'Taxis' },
    lunga: 'Only the trains on the list of guaranteed trains run.',
    primaDi: (inizio, fine) => `Trains that leave before ${inizio} are guaranteed if they reach their destination by ${fine}.`,
    busAltrove: 'Buses, trams and metro: hours and guaranteed times change from city to city.',
    scegli: 'See your city',
    fonti: 'Guaranteed hours:',
    senzaFasce: 'Guaranteed hours not found on an official page: check the',
    avvisiDi: (azienda) => `${azienda} notices`,
    legenda: 'Key',
  },
};

/** La barra: un rettangolo per ogni tratto della giornata (1440 minuti). */
export function htmlBarra(g) {
  return `<svg class="barra" viewBox="0 0 1440 12" preserveAspectRatio="none" aria-hidden="true" focusable="false">${g.segmenti.map((x) => `<rect x="${x.da}" y="0" width="${x.a - x.da}" height="12" class="b-${e(x.stato)}"/>`).join('')}</svg>
<div class="barra-ore" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>`;
}

/** I tratti della giornata in parole: «0:00-6:00 sciopero» (per tutti: chi non vede i colori, chi legge col sintetizzatore, i motori). */
export function htmlFasi(g, lingua = 'it') {
  const stati = STATI_GIORNATA[lingua] || STATI_GIORNATA.it;
  return `<ul class="fasi">${g.segmenti.map((x) => `<li class="f-${e(x.stato)}"><span class="fasi-ore">${e(oreTratto(x, g, lingua))}</span> ${e(stati[x.stato])}</li>`).join('')}</ul>`;
}

/** Una giornata per un mezzo: titolo, barra, testo, aziende delle fasce usate. */
export function htmlGiornata(g, { titolo, nota = '', lingua = 'it' }) {
  const t = TESTI[lingua] || TESTI.it;
  const aziende = g.usate.filter((v) => (v.fasce || []).length);
  const fonti = aziende.length ? `<p class="giornata-fonti">${e(t.fonti)} ${aziende.map((v) => (v.fonte ? `<a href="${urlSicuro(v.fonte)}" rel="noopener">${e(v.azienda)}</a>` : e(v.azienda))).join(', ')}.</p>` : '';
  // Aziende di bus e metro senza fasce lette su una pagina ufficiale (per esempio ANM): lo si dice, con i loro avvisi.
  const senzaFasce = g.mezzo === 'bus-metro' ? g.voci.filter((v) => !(v.fasce || []).length && !(v.sciopero_orari || []).length && v.avvisi) : [];
  const avvisi = senzaFasce.length ? `<p class="giornata-fonti">${e(t.senzaFasce)} ${senzaFasce.map((v) => `<a href="${urlSicuro(v.avvisi)}" rel="noopener">${e(t.avvisiDi(v.azienda))}</a>`).join(', ')}.</p>` : '';
  return `<figure class="giornata" data-giorno="${e(g.giorno)}" data-mezzo="${e(g.mezzo)}">
<figcaption class="giornata-titolo">${e(titolo)}</figcaption>
${htmlBarra(g)}
${htmlFasi(g, lingua)}
${nota ? `<p class="giornata-nota">${e(nota)}</p>` : ''}${fonti}${avvisi}
</figure>`;
}

/** Vero se la giornata ha qualcosa da mostrare (almeno un tratto non normale). */
const conSciopero = (g) => g.segmenti.some((x) => x.stato !== 'normale');

const SETTORE_DI = { nave: 'traghetti', taxi: 'taxi' };

/**
 * Le giornate di sciopero per una zona: per ogni giorno con almeno uno sciopero, una barra per ogni mezzo toccato.
 * luogo: zona (città con nome, regione) o null per tutta Italia. Una barra c'è solo per gli scioperi di quella zona (per tutta
 * Italia quelli nazionali); quelli delle altre zone si dicono sotto la barra (altrove, in src/js/viaggio.mjs).
 * mezzi: quali mostrare, in ordine. soloSpecifici: mezzi da mostrare solo se c'è uno sciopero proprio di quel settore
 * (traghetti e taxi non compaiono in ogni città per ogni sciopero generale). giorni: i giorni da guardare, in ordine.
 * @returns {Array<{ giorno, giornate: Array }>} al massimo `maxGiorni` giorni con almeno uno sciopero
 */
export function giornateDi(compatti, { giorni, maxGiorni = 2, luogo = null, mezzi, soloSpecifici = ['nave', 'taxi'] }) {
  const out = [];
  for (const giorno of giorni) {
    if (out.length >= maxGiorni) break;
    const giornate = mezzi.flatMap((mezzo) => (mezzo === 'bus-metro' && luogo && luogo.tipo === 'citta'
      ? giornateBusCitta({ scioperi: compatti, giorno, luogo })
      : [giornata({ scioperi: compatti, fasce: FASCE, giorno, mezzo, luogo })]))
      .filter(conSciopero)
      .filter((g) => !soloSpecifici.includes(g.mezzo) || g.scioperi.some(({ s }) => s.settore === SETTORE_DI[g.mezzo]));
    if (giornate.length) out.push({ giorno, giornate });
  }
  return out;
}

/**
 * Bus, tram e metro in una città: una barra per azienda (o per gruppo di aziende con la stessa giornata), con il nome
 * nel titolo. Le aziende note senza sciopero quel giorno si nominano sotto l'ultima barra: «Nessuno sciopero per EAV».
 */
function giornateBusCitta({ scioperi, giorno, luogo }) {
  const gruppi = giornateBus({ scioperi, fasce: FASCE, giorno, luogo });
  const con = gruppi.filter((gr) => conSciopero(gr.giornata));
  const senza = gruppi.filter((gr) => gr.nota && !conSciopero(gr.giornata));
  // Nel titolo della barra il nome intero, che dice anche cosa gestisce l'azienda («EAV (Circumvesuviana e bus regionali)»).
  const nomeIntero = (gr) => (gr.aziende.length === 1 && gr.aziende[0] ? `${gr.aziende[0]}${gr.comune ? ` ${aCitta(gr.comune)}` : ''}` : nomeGruppo(gr));
  return con.map((gr, i) => ({
    ...gr.giornata,
    titolo: gr.aziende.length ? `${TESTI.it.nomi['bus-metro']}: ${nomeIntero(gr)}` : null,
    dopo: i === con.length - 1 && senza.length ? `Nessuno sciopero per ${senza.map((x) => nomeGruppo(x)).join(', ')}.` : '',
  }));
}

/** I giorni da oggi in avanti, oggi compreso: ['2026-12-02', '2026-12-03', …]. */
export function prossimiGiorni(oggi, quanti) {
  return Array.from({ length: quanti }, (_, i) => aggiungiGiorni(oggi, i));
}

/**
 * Nota per i treni: la lunga percorrenza viaggia solo con i treni garantiti; se lo sciopero comincia durante il giorno,
 * i treni partiti prima arrivano se arrivano entro un'ora dall'inizio (regole del settore ferroviario, punto 4.2.2.a).
 */
function notaTreni(g, t) {
  if (g.mezzo !== 'treno' && g.mezzo !== 'treno-lunga') return '';
  const inizio = g.scioperi.map(({ cop }) => cop.da).filter((x) => x > 0).sort((a, b) => a - b)[0];
  const parti = [];
  if (g.mezzo === 'treno-lunga') parti.push(t.lunga);
  if (inizio != null) parti.push(t.primaDi(oraTesto(inizio), oraTesto(Math.min(1440, inizio + 60))));
  return parti.join(' ');
}

/**
 * Sezione «Ora per ora» con le giornate già calcolate (giornateDi). Vuota se non c'è nessuno sciopero.
 * busCitta: link alle pagine delle città quando bus e metro non si possono mostrare (zona più grande di una città).
 */
export function htmlOraPerOra(giorniCalcolati, { lingua = 'it', titoloLivello = 2, busCitta = null, id = 'ora-per-ora' } = {}) {
  if (!giorniCalcolati.length) return '';
  const t = TESTI[lingua] || TESTI.it;
  const h = `h${titoloLivello}`, hGiorno = `h${titoloLivello + 1}`;
  const corpo = giorniCalcolati.map(({ giorno, giornate }) => {
    const d = dataMedia(giorno, lingua);
    return `<${hGiorno} class="ore-giorno">${e(d[0].toUpperCase() + d.slice(1))}</${hGiorno}>
${giornate.map((g) => htmlGiornata(g, { titolo: g.titolo || t.nomi[g.mezzo], nota: [notaTreni(g, t), g.dopo || ''].filter(Boolean).join(' '), lingua })).join('\n')}`;
  }).join('\n');
  const bus = busCitta && busCitta.length ? `<p class="ore-bus">${e(t.busAltrove)} ${e(t.scegli)}: ${busCitta.map((c) => `<a href="${urlSicuro(c.url)}">${e(c.nome)}</a>`).join(', ')}.</p>` : '';
  return `<section class="ora-per-ora" id="${e(id)}" aria-labelledby="${e(id)}-titolo">
<${h} id="${e(id)}-titolo">${e(t.titolo)}</${h}>
<p class="nota">${e(t.intro)}</p>
${corpo}
${bus}
${htmlLegenda(lingua)}
</section>`;
}

export function htmlLegenda(lingua = 'it') {
  const stati = STATI_GIORNATA[lingua] || STATI_GIORNATA.it;
  const t = TESTI[lingua] || TESTI.it;
  return `<p class="legenda"><span class="nascosto">${e(t.legenda)}: </span>${['sciopero', 'incerto', 'garantito', 'normale'].map((x) => `<span class="leg leg-${x}">${e(stati[x])}</span>`).join(' ')}</p>`;
}

// ---------- «Posso partire?» (il modulo; l'esito lo calcola il browser con src/js/ui-viaggio.mjs) ----------

const TESTI_VIAGGIO = {
  it: {
    titolo: 'Posso partire?',
    sotto: 'Scegli giorno, ora e mezzo: ti diciamo se lo sciopero ti tocca e quali orari restano garantiti.',
    giorno: 'Giorno', ora: 'Ora', mezzo: 'Mezzo', dove: 'Dove', data: 'Data', adesso: 'Adesso',
    tutti: 'Tutti i mezzi', altro: 'Un altro giorno…', oggi: 'Oggi', domani: 'Domani',
    citta: 'Città', regioni: 'Regioni', italia: 'Tutta Italia',
    attesa: 'Sto controllando il calendario ufficiale…',
    nota: 'Le scelte restano sul tuo dispositivo: non le riceviamo.',
  },
  en: {
    titolo: 'Can I travel?',
    sotto: 'Choose day, time and transport: we tell you whether the strike affects you and which hours stay guaranteed.',
    giorno: 'Day', ora: 'Time', mezzo: 'Transport', dove: 'Where', data: 'Date', adesso: 'Now',
    tutti: 'All transport', altro: 'Another day…', oggi: 'Today', domani: 'Tomorrow',
    citta: 'Cities', regioni: 'Regions', italia: 'All of Italy',
    attesa: 'Checking the official calendar…',
    nota: 'Your choices stay on your device: we do not receive them.',
  },
};

/**
 * Il modulo del controllo del viaggio. Visibile solo con JavaScript (l'esito si calcola nel browser con l'ora vera).
 * @param {object} p - { citta, regioni (con nome e slug, e nome_en/slug_en per l'inglese), oggi, lingua,
 *   giorno (predefinito), mezzo (predefinito: 'tutti' o un id di MEZZI), luogo ('c:slug', 'r:slug' o '') }
 */
export function htmlControlloViaggio({ citta, regioni, oggi, lingua = 'it', giorno = null, mezzo = 'tutti', luogo = '' }) {
  const t = TESTI_VIAGGIO[lingua] || TESTI_VIAGGIO.it;
  const nomeDi = (x) => (lingua === 'en' && x.nome_en) || x.nome;
  const giorni = Array.from({ length: 14 }, (_, i) => aggiungiGiorni(oggi, i));
  const scelto = giorno && giorni.includes(giorno) ? giorno : oggi;
  const etichettaGiorno = (g, i) => {
    const d = dataMedia(g, lingua);
    if (i === 0) return `${t.oggi}, ${d}`;
    if (i === 1) return `${t.domani}, ${d}`;
    return d[0].toUpperCase() + d.slice(1);
  };
  const opzGiorni = giorni.map((g, i) => `<option value="${e(g)}"${g === scelto ? ' selected' : ''}>${e(etichettaGiorno(g, i))}</option>`).join('');
  const mezzi = ['tutti', 'treno', 'treno-lunga', 'bus-metro', 'aereo', 'nave', 'taxi'];
  const nomiMezzi = { tutti: t.tutti, ...Object.fromEntries(mezzi.slice(1).map((m) => [m, nomeMezzo(m, lingua)])) };
  const opzMezzi = mezzi.map((m) => `<option value="${e(m)}"${m === mezzo ? ' selected' : ''}>${e(nomiMezzi[m])}</option>`).join('');
  const ordinate = citta.slice().sort((a, b) => nomeDi(a).localeCompare(nomeDi(b), lingua));
  const opzCitta = ordinate.map((c) => `<option value="c:${e(c.slug)}" data-tipo="citta" data-provincia="${e(c.provincia)}" data-regione="${e(c.regione)}" data-nome="${e(c.nome)}" data-nome-lingua="${e(nomeDi(c))}"${luogo === `c:${c.slug}` ? ' selected' : ''}>${e(nomeDi(c))}</option>`).join('');
  const opzRegioni = regioni.slice().sort((a, b) => nomeDi(a).localeCompare(nomeDi(b), lingua)).map((r) => `<option value="r:${e(r.slug)}" data-tipo="regione" data-regione="${e(r.nome)}" data-nome="${e(r.nome)}" data-nome-lingua="${e(nomeDi(r))}"${luogo === `r:${r.slug}` ? ' selected' : ''}>${e(nomeDi(r))}</option>`).join('');
  return `<section class="viaggio solo-js" id="viaggio" aria-labelledby="viaggio-titolo" data-oggi="${e(oggi)}">
<h2 id="viaggio-titolo">${e(t.titolo)}</h2>
<p class="viaggio-sotto">${e(t.sotto)}</p>
<form class="viaggio-form" id="viaggio-form" action="#" autocomplete="off">
<div class="v-campo v-giorno"><label for="v-giorno">${e(t.giorno)}</label><select id="v-giorno" class="campo">${opzGiorni}<option value="altro">${e(t.altro)}</option></select></div>
<div class="v-campo v-data" id="v-data-box" hidden><label for="v-data">${e(t.data)}</label><input id="v-data" class="campo" type="date" min="${e(oggi)}" max="${e(aggiungiGiorni(oggi, 400))}"></div>
<div class="v-campo v-ora"><label for="v-ora">${e(t.ora)}</label><select id="v-ora" class="campo">${scelto === oggi ? `<option value="adesso" selected>${e(t.adesso)}</option>` : '<option value="08:00" selected>8:00</option>'}</select></div>
<div class="v-campo v-dove"><label for="v-luogo">${e(t.dove)}</label><select id="v-luogo" class="campo"><option value=""${luogo ? '' : ' selected'}>${e(t.italia)}</option><optgroup label="${e(t.citta)}">${opzCitta}</optgroup><optgroup label="${e(t.regioni)}">${opzRegioni}</optgroup></select></div>
<div class="v-campo v-mezzo"><label for="v-mezzo">${e(t.mezzo)}</label><select id="v-mezzo" class="campo">${opzMezzi}</select></div>
</form>
<div class="esito" id="viaggio-esito" aria-live="polite"><p class="esito-attesa">${e(t.attesa)}</p></div>
<p class="nota viaggio-nota">${e(t.nota)}</p>
</section>`;
}
