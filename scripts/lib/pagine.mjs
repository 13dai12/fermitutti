// Modelli delle pagine. Ogni valore variabile passa da e() o urlSicuro().
import { e, urlSicuro, pagina } from './html.mjs';
import { dataLunga, dataMedia, dataBreve, dataOraRoma, aggiungiGiorni } from './date.mjs';
import { schedaModello, voceBreveModello, gruppiBrevi, righeDelGiorno, righeContinuano, urlDelGiorno, insieme, testoAltri, STATI, statoMostrato, testoProclamazioni, spiegazioneStato } from '../../src/js/schede.mjs';
import { costruisciElenchi, raggruppa, GIORNI_ZONA, GIORNI_SETTORE, GIORNI_DETTAGLIO, STATI_GIORNO, ancoraGiorno } from '../../src/js/elenchi.mjs';
import { rispostaDomani, prossimiScioperi, testoProssimi, domandaPerLuogo, aCitta } from '../../src/js/risposta.mjs';
import { titoloPagina, titoliPagina, luogoTesto, leggibile, orarioTesto, elencoSettoriTesto, aeroportoDello } from './presenta.mjs';
import { prefissoTitolo } from './contesto.mjs';
import { infoSettore, analizzaOrario } from './normalizza.mjs';
import { CITTA, cittaDaProvincia, cittaDellaRegione, regioneDaNome } from './luoghi.mjs';
import { giornoDelMezzo } from './finestre.mjs';
import { fascePerSciopero, htmlFasce, ferroviariePer, tplPerCitta, tplPerRegione, aeree, tplTutte, TUTTE as TUTTE_FASCE, testoFasce, linkFonte } from './fasce.mjs';
import { htmlDirittiVolo, htmlAlternative, htmlPubblicita, LINK_UE_DIRITTI_AEREI } from './affiliati.mjs';
import { giornateDi, prossimiGiorni, htmlOraPerOra, htmlControlloViaggio } from './giornate.mjs';
import { LINK_LEGGE_146, CALENDARIO_MIT, oraTesto } from '../../src/js/viaggio.mjs';
import { orariMezzi, orariPerMezzo } from '../../src/js/orari.mjs';
import { giorniSeparati, inAltroAeroporto } from '../../src/js/filtri.mjs';
import { nomeMese, slugMese, scioperiDelMese, riassuntoMese, descrizioneMese, franchigieDelMese, giornoNelMese, mesiDelSito } from './mesi.mjs';
import { htmlRimborsi } from './rimborsi.mjs';
import { htmlSiFara, htmlStoricoCitta, htmlStoricoRegione, htmlStoricoSettore, htmlStoricoHome } from './storico-sezioni.mjs';
import { htmlNovitaHome, FEED_NOVITA } from './pagine-novita.mjs';
import { readFileSync } from 'node:fs';

const FRANCHIGIE = JSON.parse(readFileSync(new URL('../../data/franchigie.json', import.meta.url), 'utf8')).franchigie;

/** Città principali, per i link quando bus e metro cambiano da città a città. */
const CITTA_PRINCIPALI = ['roma', 'milano', 'napoli', 'torino', 'palermo', 'genova', 'bologna', 'firenze', 'bari', 'catania', 'venezia', 'verona'];
/** Giorni guardati da «Ora per ora» nelle pagine di zona: gli stessi delle schede intere (GIORNI_DETTAGLIO). */
const giorniOrePerOra = (ctx) => prossimiGiorni(ctx.oggi, GIORNI_DETTAGLIO + 1);
/** Il mezzo proposto dal controllo del viaggio nella pagina di un settore. */
const MEZZO_DEL_SETTORE = { treni: 'treno', aerei: 'aereo', 'bus-metro': 'bus-metro', traghetti: 'nave', taxi: 'taxi' };

const MIT_PAGINA = CALENDARIO_MIT;
/** Il calendario del Ministero aperto sui giorni di uno sciopero, compresi quelli già passati o revocati. */
const giorniNelCalendario = (s) => `${MIT_PAGINA}?stato=all&dataInizio=${s.inizio}&dataFine=${s.fine}`;
const MIT_NOTE_LEGALI = 'https://www.mit.gov.it/note-legali';
// Fonte di riserva (scripts/lib/cgsse.mjs): il certificato del server copre cgsse.it ma non www.cgsse.it.
const CGSSE_PAGINA = 'https://cgsse.it/calendario-scioperi';
const daCommissione = (s) => s?.fonte === 'cgsse';
/** Scheda dello sciopero sul sito della Commissione: indirizzo costruito solo dal numero, mai preso dalla fonte. */
const schedaCommissione = (s) => `${CGSSE_PAGINA}/dettaglio-sciopero/${s.cgsse ? s.cgsse.nodo : String(s.id).replace(/\D/g, '')}`;
/** Gli orari scritti dalla Commissione, se dicono qualcosa in più: il Ministero a volte scrive solo «24 ORE». */
function oreDellaCommissione(s) {
  const testo = s.cgsse?.modalita;
  if (!testo || !/\d{1,2}[.:,]\d{2}/.test(testo)) return null;
  const orario = analizzaOrario(testo, s.inizio, s.fine);
  return orario && JSON.stringify(orario) === JSON.stringify(s.orario) ? null : maiuscolaIniziale(testo);
}
const CRUSCOTTO_PA = 'https://crusc-gepas.perlapa.gov.it/';

// ---------- Componenti ----------

export function maiuscolaIniziale(t) { return t ? t[0].toUpperCase() + t.slice(1) : t; }

export function htmlScheda(m, livello = 3) {
  const h = `h${Math.min(Math.max(livello, 2), 6)}`;
  return `<li class="${e(m.classe)}" data-id="${e(m.id)}">
<p class="scheda-etichette">${m.etichette.map((x) => `<span class="pill ${e(x.classe)}">${e(x.testo)}</span>`).join(' ')}</p>
<${h} class="scheda-titolo"><a href="${urlSicuro(m.url)}">${e(m.titolo)}</a></${h}>
<p class="scheda-quando">${e(m.quando)}${m.orario ? `<span class="scheda-orario">${e(m.orario)}</span>` : ''}</p>
${m.orari ? htmlOrariMezzi(m.orari, 'scheda-orari') : ''}${m.modalita ? `<p class="scheda-modalita">Orari: ${e(m.modalita)}</p>` : ''}${m.chi ? `<p class="scheda-chi">${e(m.chi)}</p>` : ''}${m.garantite ? `<p class="scheda-garantite">${e(m.garantite)}</p>` : ''}
${m.note.map((n) => `<p class="scheda-nota">${e(n)}</p>`).join('')}${m.link ? `<p class="scheda-nota"><a href="${urlSicuro(m.link.url)}">${e(m.link.testo)}</a></p>` : ''}${m.proclamazioni ? `<details class="scheda-proclamazioni"><summary>${e(testoProclamazioni(m.proclamazioni.length))}</summary><ul>${m.proclamazioni.map((p) => `<li><a href="${urlSicuro(p.url)}">${e(p.testo)}</a></li>`).join('')}</ul></details>` : ''}
</li>`;
}

/** Gli orari mezzo per mezzo (src/js/orari.mjs): «Treni dalle 21:00 di giovedì 3 alle 21:00 di venerdì 4», uno per riga. */
export function htmlOrariMezzi(orari, classe) {
  return `<ul class="${e(classe)}">${orari.map((o) => `<li><span class="om-mezzi">${e(o.mezzi)}</span> ${e(o.testo)}</li>`).join('')}</ul>`;
}

/** Riga breve di uno sciopero lontano: titolo con il link alla sua pagina, stato se non è confermato, orari e chi sciopera. */
export function htmlVoceBreve(m) {
  return `<li class="${e(m.classe)}" data-id="${e(m.id)}"><a href="${urlSicuro(m.url)}">${e(m.titolo)}</a>${m.stato ? ` <span class="pill ${e(m.stato.classe)}">${e(m.stato.testo)}</span>` : ''}${m.dettagli ? ` <span class="breve-dettagli">${e(m.dettagli)}</span>` : ''}</li>`;
}

/** Righe brevi già pronte (righeDelGiorno, gruppiBrevi). */
function htmlRighe(righe) {
  return righe.length ? `<ul class="elenco-brevi">${righe.map((x) => (x.voce ? htmlVoceBreve(x.voce) : htmlGruppoBrevi(x.gruppo))).join('')}</ul>` : '';
}
const htmlBrevi = (lista, oggi, giorno) => htmlRighe(gruppiBrevi(lista.map((s) => voceBreveModello(s, oggi, { giorno }))));

/** Un gruppo di righe con lo stesso titolo nello stesso giorno: una riga che si apre sull'elenco (gruppiBrevi). */
export function htmlGruppoBrevi(g) {
  return `<li class="breve gruppo-brevi"><details><summary><span class="gb-titolo">${e(g.titolo)}</span>${g.stato ? ` <span class="pill ${e(g.stato.classe)}">${e(g.stato.testo)}</span>` : ''} <span class="breve-dettagli">${e(g.sommario)}</span></summary><ul class="elenco-brevi">${g.voci.map(htmlVoceBreve).join('')}</ul></details></li>`;
}

/** Testo prima degli scioperi già mostrati più su che sono in corso anche in quel giorno (stesso testo nel browser). */
export const TESTO_CONTINUANO = 'Anche in questo giorno:';

function htmlGruppo(g, oggi, livello) {
  const { brevi, altriBrevi, continuano } = g;
  const principali = g.principali.map((s) => htmlScheda(schedaModello(s, oggi, { giorno: g.giorno }), livello)).join('\n');
  const nAltri = g.altri.length + altriBrevi.length;
  const soli = !g.principali.length && !brevi.length && !continuano.length;
  const altri = nAltri ? `<details class="altri"><summary>${e(testoAltri(nAltri, soli))}</summary>
${g.altri.length ? `<ul class="elenco-schede">${g.altri.map((s) => htmlScheda(schedaModello(s, oggi, { giorno: g.giorno }), livello)).join('\n')}</ul>` : ''}${htmlBrevi(altriBrevi, oggi, g.giorno)}</details>` : '';
  const vuoto = soli ? '<p class="nessuno">Nessuno sciopero per chi viaggia.</p>' : '';
  const anche = continuano.length ? `<div class="continuano"><p class="continuano-eti">${e(TESTO_CONTINUANO)}</p>${htmlRighe(righeContinuano(g, oggi))}</div>` : '';
  return `${vuoto}${principali ? `<ul class="elenco-schede">${principali}</ul>` : ''}${htmlRighe(righeDelGiorno(g, oggi))}${anche}${altri}`;
}

/** In fondo a «Più avanti» nelle pagine di città e regioni: dove sono gli scioperi che lì non si elencano. */
const TESTO_TRALASCIATI = `<p class="nota">Gli scioperi di merci e servizi, che di norma non toccano chi viaggia, sono nelle pagine <a href="/scioperi/">mese per mese</a>.</p>`;

/** Sezioni Oggi / Domani / Prossimi / Più avanti (HTML statico; il browser le ricostruisce con la data del telefono). La classe g-<stato> segna la fermata sulla linea. */
export function htmlElenchi(elenchi, oggi) {
  return elenchi.sezioni.map((sez) => {
    let corpo;
    const unGiorno = sez.id === 'oggi' || sez.id === 'domani';
    if (unGiorno) {
      const g = sez.giorni[0];
      corpo = (!g.principali.length && !g.altri.length) ? `<p class="nessuno">${e(sez.vuoto)}</p>` : htmlGruppo(g, oggi, 3);
    } else if (!sez.giorni.length) {
      corpo = `<p class="nessuno">${e(sez.vuoto)}</p>`;
    } else {
      corpo = sez.giorni.map((g) => `<h3 class="giorno-titolo g-${e(g.stato)}" id="${e(ancoraGiorno(g.giorno))}">${e(maiuscolaIniziale(dataMedia(g.giorno)))}</h3>\n${htmlGruppo(g, oggi, 4)}`).join('\n');
    }
    const stato = unGiorno ? sez.giorni[0].stato : 'periodo';
    return `<section id="${e(sez.id)}" class="giorno g-${e(stato)}" aria-labelledby="t-${e(sez.id)}">
<h2 id="t-${e(sez.id)}">${e(sez.titolo)}${sez.data ? ` <span class="data-sezione">${e(sez.data)}</span>` : ''}</h2>
${corpo}${sez.tralasciati ? `\n${TESTO_TRALASCIATI}` : ''}
</section>`;
  }).join('\n');
}

/**
 * La linea dei prossimi giorni in alto: oggi e i 7 giorni dopo come fermate, con il cartello del logo nei giorni di
 * sciopero. Ogni fermata con uno sciopero porta alla parte della pagina dove lo si legge. Il browser la rifà con
 * nodoLinea (src/js/app.mjs), stessa struttura.
 */
export function htmlLinea(linea) {
  const fermata = (f) => {
    const testo = `<span class="l-sigla" aria-hidden="true">${e(f.sigla)}</span><span class="l-num" aria-hidden="true">${e(f.numero)}</span><span class="nascosto">${e(f.etichetta)}</span>`;
    return `<li class="fermata l-${e(f.stato)}">${f.ancora ? `<a href="#${e(f.ancora)}">${testo}</a>` : `<span class="l-voce">${testo}</span>`}</li>`;
  };
  return `<nav class="linea" id="linea" aria-label="I prossimi giorni">
<ol class="fermate">${linea.fermate.map(fermata).join('')}</ol>
<ul class="linea-legenda" aria-hidden="true">${linea.legenda.map((s) => `<li class="l-${e(s)}">${e(STATI_GIORNO[s])}</li>`).join('')}</ul>
</nav>`;
}

/** Selettore di città e regioni (visibile solo con JavaScript). */
export function htmlSceltaLuogo(ctx, { id = 'scegli-luogo', etichetta = 'La tua città o regione', conTutta = true, settori = false } = {}) {
  const opzCitta = ctx.CITTA.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'it'))
    .map((c) => `<option value="c:${e(c.slug)}" data-tipo="citta" data-provincia="${e(c.provincia)}" data-regione="${e(c.regione)}" data-nome="${e(c.nome)}">${e(c.nome)}</option>`).join('');
  const opzRegioni = ctx.REGIONI.map((r) => `<option value="r:${e(r.slug)}" data-tipo="regione" data-regione="${e(r.nome)}" data-nome="${e(r.nome)}">${e(r.nome)}</option>`).join('');
  const opzSettori = settori ? `<optgroup label="Settori (tutta Italia)">${ctx.settori.map((s) => `<option value="s:${e(s.slug)}" data-tipo="settore" data-nome="${e(s.nome)}">${e(s.nome)}</option>`).join('')}</optgroup>` : '';
  return `<div class="scegli solo-js">
<label for="${e(id)}">${e(etichetta)}</label>
<select id="${e(id)}" class="campo">
${conTutta ? '<option value="">Tutta Italia</option>' : ''}
<optgroup label="Città">${opzCitta}</optgroup>
<optgroup label="Regioni">${opzRegioni}</optgroup>
${opzSettori}
</select>
<p class="nota">La scelta resta solo su questo dispositivo: non la riceviamo.</p>
</div>`;
}

export function feedPer(ctx, nome) {
  const host = new URL(ctx.sito.urlBase).host;
  const percorso = `/ics/${nome}.ics`;
  return {
    https: `${ctx.sito.urlBase}${percorso}`,
    webcal: `webcal://${host}${percorso}`,
    google: `https://www.google.com/calendar/render?cid=webcal://${host}${percorso}`,
    percorso,
  };
}

export function htmlIscrizione(ctx, nome, titolo) {
  const f = feedPer(ctx, nome);
  return `<div class="feed" id="iscrizione" data-feed="${e(nome)}">
<h2 id="iscrizione-titolo">${e(titolo)}</h2>
<div class="bottoni">
<a class="btn" id="link-webcal" href="${urlSicuro(f.webcal)}">Aggiungi su iPhone o Mac</a>
<a class="btn btn-secondario" id="link-google" href="${urlSicuro(f.google)}" rel="noopener">Aggiungi a Google Calendar (Android)</a>
</div>
<p class="nota">Altro calendario (Outlook e simili)? Copia questo indirizzo e aggiungilo come "calendario da Internet":</p>
<div class="da-copiare"><code class="codice" id="link-https">${e(f.https)}</code> <button type="button" class="btn btn-piccolo btn-secondario solo-js-inline" data-copia="link-https">Copia</button></div>
</div>`;
}

/** Riquadro breve per iscriversi a un calendario: due pulsanti e il rimando alla pagina con tutte le istruzioni. */
export function htmlIscrizioneBreve(ctx, nome, testo) {
  const f = feedPer(ctx, nome);
  return `<section class="riquadro iscrizione-breve" aria-labelledby="iscr-titolo">
<h2 id="iscr-titolo">Nel calendario del telefono</h2>
<p>${e(testo)}</p>
<div class="bottoni">
<a class="btn" href="${urlSicuro(f.webcal)}">Aggiungi su iPhone o Mac</a>
<a class="btn btn-secondario" href="${urlSicuro(f.google)}" rel="noopener">Aggiungi a Google Calendar</a>
</div>
<p class="nota"><a href="/calendario/">Altri calendari e come funziona l'aggiornamento</a></p>
</section>`;
}

export function htmlNotaCalendario() {
  return `<p class="nota"><strong>Quanto è veloce?</strong> Il calendario si aggiorna da solo, ma i tempi li decide il telefono. Sull'iPhone puoi scegliere ogni quanto controllare (Impostazioni › Calendario › Account › Scarica nuovi dati). Google Calendar invece può metterci 12 ore o anche di più, e non si può accelerare. Per le revoche dell'ultimo minuto controlla il sito il giorno prima.</p>`;
}

function htmlAssistente(compatto = false) {
  return `<section class="chat solo-js" id="assistente" aria-labelledby="assistente-titolo">
<h2 id="assistente-titolo">${compatto ? 'Hai una domanda?' : 'Fai la tua domanda'}</h2>
<p class="nota">Risposte automatiche dai dati ufficiali, senza intelligenza artificiale. Non scrivere dati personali: la domanda resta sul tuo dispositivo.</p>
<div class="chat-risposte" id="chat-risposte" aria-live="polite"></div>
<form class="chat-form" id="chat-form" action="#" autocomplete="off">
<label for="chat-domanda" class="nascosto">La tua domanda</label>
<input id="chat-domanda" class="campo" type="text" maxlength="200" placeholder="Es.: c'è sciopero domani a Milano?" enterkeyhint="send">
<button class="btn" type="submit">Chiedi</button>
</form>
<div class="suggerimenti" id="chat-suggerimenti" aria-label="Domande frequenti"></div>
</section>`;
}

export function htmlBriciole(voci) {
  return `<nav class="percorso" aria-label="Sei qui"><ol>${voci.map(([testo, url]) => (url ? `<li><a href="${urlSicuro(url)}">${e(testo)}</a></li>` : `<li aria-current="page">${e(testo)}</li>`)).join('')}</ol></nav>`;
}

/**
 * Riquadro con la risposta diretta a «c'è sciopero domani?»: è quello che cerca chi arriva da un motore di ricerca.
 * Il browser lo rifà con gli stessi testi (src/js/risposta.mjs) se il giorno è cambiato o se si sceglie un'altra città.
 */
export function htmlRisposta(r, domanda) {
  return `<section class="risposta ${r.oggi || r.domani || r.parziale ? 'risposta-si' : 'risposta-no'}" id="risposta" aria-labelledby="risposta-titolo">
<h2 id="risposta-titolo">${e(domanda)}</h2>
<p id="risposta-testo">${e(r.testo)}</p>
<p id="risposta-link"${r.link ? '' : ' hidden'}>${r.link ? `<a href="${urlSicuro(r.link.url)}">${e(r.link.testo)}</a>` : ''}</p>
</section>`;
}

/** I nomi dei mezzi nel riquadro «Adesso» (gli stessi di «Ora per ora»; nel browser NOMI_ADESSO in src/js/ui-viaggio.mjs). */
const NOMI_ADESSO = { treno: 'Treni regionali', 'treno-lunga': 'Frecce, Intercity e Italo', 'bus-metro': 'Bus, tram e metro', aereo: 'Aerei', nave: 'Traghetti e navi', taxi: 'Taxi' };

/** La giornata di sciopero di un mezzo in poche parole: «tutto il giorno, con fasce garantite», «dalle 21:00». */
function giornataInBreve(g) {
  const toccati = g.segmenti.filter((x) => x.stato !== 'normale');
  if (!toccati.length) return '';
  const da = toccati[0].da, a = toccati[toccati.length - 1].a;
  let quando;
  if (da === 0 && a === 1440) quando = 'tutto il giorno';
  else if (da === 0) quando = `fino alle ${oraTesto(a)}`;
  else if (a === 1440) quando = `dalle ${oraTesto(da)}`;
  else quando = `dalle ${oraTesto(da)} alle ${oraTesto(a)}`;
  const garantite = g.segmenti.some((x) => x.stato === 'garantito') ? ', con fasce garantite' : '';
  const incerto = g.segmenti.some((x) => x.stato === 'incerto') ? ', orari non indicati' : '';
  return `${quando}${garantite}${incerto}`;
}

/**
 * «Adesso»: nei giorni di sciopero, sotto la risposta, un riquadro per mezzo con come va in questo momento. Nella pagina
 * c'è la giornata in breve («Sciopero oggi, fino alle 21:00, con fasce garantite»), leggibile anche senza JavaScript; il
 * browser lo rifà ogni minuto con l'ora vera (avviaAdesso in src/js/ui-viaggio.mjs), con le stesse regole di «Posso partire?».
 * Senza sciopero oggi il riquadro c'è ma è nascosto: lo usa la home quando si sceglie una città.
 */
export function htmlAdesso(ctx, { luogo = null, mezzi, conTab = true, scioperi = ctx.compatti, id = null }) {
  // Nella pagina di uno sciopero si mostrano tutti i suoi mezzi (anche traghetti e taxi), come in «Ora per ora».
  const [oggi] = giornateDi(scioperi, { giorni: [ctx.oggi], maxGiorni: 1, luogo, mezzi, ...(id ? { soloSpecifici: [] } : {}) });
  const visti = new Set();
  const righe = [];
  for (const g of oggi ? oggi.giornate : []) {
    if (visti.has(g.mezzo)) continue;
    visti.add(g.mezzo);
    const nome = g.titolo || NOMI_ADESSO[g.mezzo];
    righe.push(`<li class="ad-voce et-rischio" data-mezzo="${e(g.mezzo)}"><span class="ad-nome">${e(nome)}</span><span class="ad-stato">Sciopero oggi</span><span class="ad-breve">${e(maiuscolaIniziale(giornataInBreve(g)))}</span></li>`);
  }
  const link = conTab ? '<p class="adesso-link"><a href="#vista-ore">Tutta la giornata, ora per ora</a><a href="#vista-viaggio">Controlla il tuo viaggio</a></p>' : '';
  // Nella pagina di uno sciopero il browser deve sapere quale sciopero e quale luogo (le altre pagine lo sanno già).
  const perSciopero = id ? ` data-sciopero="${e(id)}" data-luogo="${e(JSON.stringify(luogo))}"` : '';
  return `<section class="adesso" id="adesso" data-mezzi="${e(mezzi.join(','))}"${perSciopero} aria-labelledby="adesso-titolo"${righe.length ? '' : ' hidden'}>
<h2 id="adesso-titolo"><span class="adesso-eti">Oggi, mezzo per mezzo</span> <span class="adesso-ora"></span></h2>
<ul class="adesso-elenco">${righe.join('')}</ul>
${link}
</section>`;
}

/** Prossimi scioperi per giorno, con lo stesso testo dei dati strutturati (testoProssimi). Il browser lo rifà con nodoProssimi. */
function htmlProssimi(gruppi, dove) {
  if (!gruppi.length) return `<p id="faq-prossimi">${e(testoProssimi([], dove))}</p>`;
  return `<ul id="faq-prossimi" class="elenco-prossimi">${gruppi.map((g) => `<li><strong>${e(g.etichetta)}</strong>: ${g.voci.map((v) => `<a href="${urlSicuro(v.url)}">${e(v.testo)}</a>${e(v.dopo)}`).join('; ')}.</li>`).join('')}</ul>`;
}

/**
 * Le fasce garantite in poche frasi, dalle stesse voci del riquadro con le citazioni: orari solo se la fonte li scrive come
 * garantiti, altrimenti la citazione testuale o il rimando agli avvisi (mai orari ricavati per differenza).
 */
export function riassuntoFasce(voci) {
  return voci.map((v) => {
    const t = testoFasce(v);
    const avviso = v.origine === 'avviso' && v.avviso_del ? `avviso dell'azienda per lo sciopero di ${dataLunga(v.avviso_del)}` : null;
    const nome = v.tipo === 'tpl' && !v.azienda.includes('(') ? `${v.azienda} (bus e tram)` : v.azienda;
    if (t) return `${nome}: ${t}${avviso ? `, secondo l'${avviso}` : ''}.`;
    if (v.fasce_testo) return `${nome}: ${avviso ? `nell'${avviso}` : 'nella fonte ufficiale'} si legge «${v.fasce_testo}»`;
    if (v.tipo === 'tpl') return `${nome}: non abbiamo trovato le fasce su una pagina ufficiale, controlla gli avvisi dell'azienda.`;
    return v.note || `${nome}: non abbiamo trovato le fasce su una pagina ufficiale.`;
  }).join(' ');
}

const AVVERTENZA_FASCE = "Le fasce possono cambiare da sciopero a sciopero: fanno fede gli avvisi dell'azienda.";

/** Due giorni vicini in breve: "3 e 4 dicembre", "30 novembre e 1 dicembre". */
function dueGiorni(a, b) {
  return a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)} e ${dataBreve(b)}` : `${dataBreve(a)} e ${dataBreve(b)}`;
}

/** «A», «A e B», «A, B e C». */
function elencoE(voci) {
  return voci.length < 2 ? (voci[0] || '') : `${voci.slice(0, -1).join(', ')} e ${voci[voci.length - 1]}`;
}

/**
 * Titoli di una pagina di zona o di settore, dal più completo al più corto (pagina() usa il primo che sta nel limite).
 * Con uno sciopero oggi o domani il titolo porta la data esatta, così un titolo rimasto qualche giorno nei risultati di
 * ricerca non inganna nessuno; la versione corta toglie «orari e fasce garantite», mai la data. Senza scioperi fa una
 * domanda e non afferma nulla: un «nessuno sciopero domani» rimasto vecchio nei risultati sarebbe pericoloso. Le versioni
 * corte tolgono le voci di `senza` dall'ultima («ATAC, treni e aerei» -> «ATAC e treni» -> «ATAC»).
 */
export function titoliZona({ dove, r, oggi, conFasce, senza }) {
  const qui = dove ? ` ${dove}` : '';
  const domani = aggiungiGiorni(oggi, 1);
  const coda = conFasce ? 'orari e fasce garantite' : 'orari e dettagli';
  let date = null;
  let conData = null;
  if (r.oggi && r.domani) { date = dueGiorni(oggi, domani); conData = `Sciopero${qui} oggi e domani (${date})`; }
  else if (r.domani) { date = dataBreve(domani); conData = `Sciopero${qui} domani (${date})`; }
  else if (r.oggi) { date = dataBreve(oggi); conData = `Sciopero${qui} oggi (${date})`; }
  // Ultima versione: solo le date («Sciopero in Friuli-Venezia Giulia il 15 e 16 dicembre»), per i nomi di zona lunghi.
  if (conData) return [`${conData}: ${coda}`, conData, `Sciopero${qui} il ${date}`];
  const voci = [].concat(senza || []);
  return [...voci.map((_, i) => `Sciopero${qui} oggi e domani? ${elencoE(voci.slice(0, voci.length - i))}`), `Sciopero${qui} oggi e domani?`];
}

/** Descrizione per i motori di ricerca: prima la risposta, poi cosa offre la pagina. La accorcia pagina() (descrizioneBreve). */
function descrizioneZona(r, coda) {
  return `${r.testo} ${coda}`;
}

/** Dati strutturati delle pagine di zona: percorso (BreadcrumbList) e domande frequenti (FAQPage), con i testi visibili nella pagina. */
function jsonLdZona(ctx, percorso, briciole, faq) {
  const base = ctx.sito.urlBase;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BreadcrumbList', itemListElement: briciole.map(([nome, url], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: `${base}${url || percorso}` })) },
      { '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.domanda, acceptedAnswer: { '@type': 'Answer', text: f.testo } })) },
    ],
  };
}

function aggiornatoTesto(ctx) {
  const t = ctx.stato.ultima_verifica_riuscita;
  // Senza "X minuti fa" aggiunto da JavaScript: allungherebbe il paragrafo dopo il caricamento e sposterebbe la pagina.
  // data-controllo: JavaScript la sostituisce con l'ora del controllo più recente, che arriva ogni 30 minuti da /api/stato.
  return t ? `Ultimo controllo della fonte ufficiale: <time datetime="${e(t)}" data-controllo>${e(dataOraRoma(t))}</time>.` : '';
}

// ---------- Pagine ----------

/**
 * Le schede sotto la risposta, una cosa alla volta: «Scioperi» (la linea dei giorni e l'elenco), «Ora per ora» (le barre
 * e le fasce garantite; si chiama «Fasce garantite» se le barre non ci sono) e «Posso partire?». Senza JavaScript sono
 * una sotto l'altra, ognuna con il suo titolo; con JavaScript se ne vede una alla volta e la barra in alto passa dall'una
 * all'altra (avviaViste in src/js/app.mjs). La prima è visibile da subito, quindi la pagina non si sposta. Le schede
 * senza contenuto non ci sono; con una sola scheda non c'è la barra.
 */
export function htmlViste(scioperiHtml, { ore = '', fasce = '', viaggio = '' } = {}) {
  return htmlSchede([
    ['scioperi', 'Scioperi', scioperiHtml],
    ['ore', ore ? 'Ora per ora' : 'Fasce garantite', `${ore}${ore && fasce ? '\n' : ''}${fasce}`],
    ['viaggio', 'Posso partire?', viaggio],
  ]);
}

/** Le schede, date come [id, nome, html]: quelle vuote non ci sono; con una sola scheda non c'è la barra. */
export function htmlSchede(elenco) {
  const viste = elenco.filter((v) => v[2]);
  const barra = viste.length > 1 ? `<div class="viste-barra solo-js" data-viste>${viste.map(([id, nome], i) => `<a class="vista-tab${i ? '' : ' attiva'}" href="#vista-${id}" id="tab-${id}">${e(nome)}</a>`).join('')}</div>\n` : '';
  return `<div class="viste">
${barra}${viste.map(([id, , html], i) => `<div class="vista${i ? '' : ' attiva'}" id="vista-${id}">\n${html}\n</div>`).join('\n')}
</div>`;
}

/** Bottoni per le città più cercate e per tutte le altre (home): gli stessi collegamenti di prima, da toccare. */
function htmlCittaPrincipali(citta) {
  return `<section class="principali" aria-labelledby="citta-titolo">
<h2 id="citta-titolo">Città principali</h2>
<ul class="griglia-link">${citta.map((c) => `<li><a href="/citta/${e(c.slug)}/">${e(c.nome)}</a></li>`).join('')}</ul>
<ul class="link-sotto"><li><a href="/citta/">Tutte le città e le regioni</a></li><li><a href="/settore/">Scioperi per settore</a></li><li><a href="/scioperi/">Scioperi mese per mese</a></li><li><a href="/guide/">Guide: fasce, feste, rimborsi</a></li></ul>
</section>`;
}

export function paginaHome(ctx) {
  const elenchi = costruisciElenchi(ctx.compatti, ctx.oggi, { giorniAvanti: 7 });
  const citta = ['roma', 'milano', 'napoli', 'torino', 'palermo', 'genova', 'bologna', 'firenze', 'bari', 'catania', 'venezia', 'verona'].map((s) => ctx.CITTA.find((c) => c.slug === s)).filter(Boolean);
  const corpo = `<section class="apertura">
<h1>Scioperi dei trasporti: oggi, domani e nei prossimi giorni</h1>
<p class="sotto">Lo sciopero tocca il tuo viaggio? Leggiamo il calendario ufficiale dei trasporti ogni 30 minuti e ti diciamo orari, fasce garantite e revoche, mezzo per mezzo e città per città.</p>
${aggiornatoTesto(ctx) ? `<p class="aggiornato">${aggiornatoTesto(ctx)}</p>` : ''}
</section>
${htmlSceltaLuogo(ctx)}
${htmlRisposta(rispostaDomani(ctx.compatti, ctx.oggi), domandaPerLuogo())}
${htmlAdesso(ctx, { mezzi: ['treno', 'treno-lunga', 'aereo', 'nave', 'taxi'] })}
${htmlViste(`${htmlLinea(elenchi.linea)}
<div id="elenchi" data-giorni="7" data-oggi="${e(ctx.oggi)}">
${htmlElenchi(elenchi, ctx.oggi)}
</div>`, {
    ore: htmlOraPerOra(giornateDi(ctx.compatti, { giorni: giorniOrePerOra(ctx), mezzi: ['treno', 'treno-lunga', 'aereo', 'nave', 'taxi'] }), { busCitta: citta.map((c) => ({ nome: c.nome, url: `/citta/${c.slug}/` })) }),
    viaggio: htmlControlloViaggio({ citta: ctx.CITTA, regioni: ctx.REGIONI, oggi: ctx.oggi, mezzo: 'tutti', luogo: '' }),
  })}
${htmlNovitaHome(ctx)}
${htmlStoricoHome(ctx)}
${htmlCittaPrincipali(citta)}
${htmlPubblicita(ctx.aff)}`;
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso: '/', tipoPagina: 'home', feed: FEED_NOVITA,
    titolo: 'scioperi dei trasporti oggi e domani',
    titoloCompleto: `Scioperi oggi e domani: treni, aerei, bus e metro | ${ctx.sito.nome}`,
    descrizione: ctx.sito.descrizione,
    corpo,
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebSite', name: ctx.sito.nome, url: `${ctx.sito.urlBase}/`, inLanguage: 'it' },
  });
}

// Per Google un evento rinviato ha startDate = nuova data e previousStartDate = vecchia data.
// Rinvio con nuovo codice: la nuova pagina è l'evento rinviato; la vecchia non ha più un evento da descrivere
// (un secondo Event con la nuova data sarebbe un doppione), quindi resta senza dati strutturati.
function eventStatus(s) {
  if (s.stato === 'revocato' || s.stato === 'rimosso') return 'https://schema.org/EventCancelled';
  if (s.inizio_precedente) return 'https://schema.org/EventRescheduled';
  return 'https://schema.org/EventScheduled';
}

function istanteLd(giorno, ora) {
  return ora ? `${giorno}T${ora}:00` : giorno;
}

export function jsonLdSciopero(ctx, s) {
  if (s.stato === 'differito' && !s.inizio_precedente) return null;
  const url = `${ctx.sito.urlBase}/sciopero/${s.slug}/`;
  // Un aeroporto ha la sua città e la sua regione anche quando la zona ufficiale è «Italia».
  const aeroporto = aeroportoDello(s);
  const provincia = aeroporto ? aeroporto.citta : (s.zona_tipo === 'provincia' ? s.provincia : null);
  const regione = aeroporto ? aeroporto.regione : (s.zona_tipo !== 'nazionale' ? s.regione : null);
  const indirizzo = { '@type': 'PostalAddress', addressCountry: 'IT' };
  if (regione) indirizzo.addressRegion = regione;
  if (provincia) indirizzo.addressLocality = cittaDaProvincia(provincia)?.nome ?? leggibile(provincia);
  const o = s.orario && s.orario.tipo === 'orario' ? s.orario : null;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: titoloPagina(s),
    description: `${leggibile(s.categoria)}. ${orarioTesto(s) || leggibile(s.modalita)}. Fonte: ${daCommissione(s) ? 'Commissione di garanzia sciopero' : 'Ministero delle Infrastrutture e dei Trasporti'}.`,
    startDate: istanteLd(s.inizio, o ? o.dalle : null),
    endDate: o ? istanteLd(o.giornoFine, o.alle) : s.fine,
    eventStatus: eventStatus(s),
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: luogoTesto(s), address: indirizzo },
    image: [`${ctx.sito.urlBase}/og/${s.slug}.png`],
    url,
  };
  if (s.sindacati) ld.organizer = { '@type': 'Organization', name: s.sindacati };
  if (ld.eventStatus.endsWith('EventRescheduled')) ld.previousStartDate = s.inizio_precedente;
  return ld;
}

export function testoCondivisione(ctx, s) {
  const stato = statoMostrato({ ...ctx.compattiPerId.get(s.id) }, ctx.oggi);
  const pref = stato === 'revocato' ? 'REVOCATO: ' : (stato === 'differito' ? 'RINVIATO: ' : '');
  const orario = orarioTesto(s);
  return `${pref}${titoloPagina(s)}${orario ? ` (${orario})` : ''}. Dettagli e aggiornamenti: ${ctx.sito.urlBase}/sciopero/${s.slug}/`;
}

export function paginaSciopero(ctx, s) {
  const c = ctx.compattiPerId.get(s.id);
  const stato = statoMostrato(c, ctx.oggi);
  const info = STATI[stato];
  const settore = infoSettore(s.settore);
  const titolo = titoloPagina(s);
  const orario = orarioTesto(s);
  // «GH VENEZIA AEROPORTO DI VENEZIA TESSERA», provincia di Verona per il Ministero: la pagina segue l'aeroporto del titolo.
  const aeroporto = aeroportoDello(s);
  const fuoriZona = aeroporto && s.zona_tipo !== 'nazionale' && inAltroAeroporto(c, { tipo: s.zona_tipo === 'provincia' ? 'citta' : 'regione', provincia: s.provincia, regione: s.regione });
  const zona = fuoriZona ? cittaDaProvincia(aeroporto.citta) : (s.zona_tipo === 'provincia' ? cittaDaProvincia(s.provincia) : null);
  const regione = s.zona_tipo !== 'nazionale' ? regioneDaNome(fuoriZona ? aeroporto.regione : s.regione) : null;
  const wa = `https://wa.me/?text=${encodeURIComponent(testoCondivisione(ctx, s))}`;
  const nuovo = s.differito_a ? ctx.perSlug.get(s.differito_a) : null;
  const vecchio = s.differito_da ? ctx.perSlug.get(s.differito_da) : null;
  const avvisoStato = [];
  if (stato !== 'confermato') avvisoStato.push(`<p class="avviso ${({ differito: 'avviso-attenzione', concluso: 'avviso-neutro' })[stato] || 'avviso-errore'}">${e(spiegazioneStato(s, stato))}${nuovo ? ` <a href="/sciopero/${e(nuovo.slug)}/">Vai allo sciopero del ${e(dataMedia(nuovo.inizio))}</a>.` : ''}${s.inizio_precedente && !nuovo ? ` Prima era previsto per ${e(dataLunga(s.inizio_precedente))}.` : ''}</p>`);
  if (vecchio) avvisoStato.push(`<p class="avviso avviso-attenzione">Questo sciopero sostituisce quello previsto per ${e(dataLunga(vecchio.inizio))}, ${vecchio.revoca_esplicita ? `che ${vecchio.revoca_esplicita === 'mit' ? 'il Ministero' : 'la Commissione di garanzia'} segna come revocato` : (daCommissione(vecchio) ? 'che la Commissione di garanzia ha tolto dal calendario' : 'che il Ministero ha tolto dal calendario')}.</p>`);
  if (s.esclude_trasporti && s.settore_slug === 'aerei') avvisoStato.push(`<p class="avviso avviso-ok">Secondo ${daCommissione(s) ? 'la Commissione di garanzia' : 'il Ministero'} <strong>chi lavora negli aeroporti non sciopera</strong>: i voli non dovrebbero essere toccati.</p>`);
  else if (s.esclude_trasporti) avvisoStato.push(`<p class="avviso avviso-ok">Secondo ${daCommissione(s) ? 'la Commissione di garanzia' : 'il Ministero'} questo sciopero generale <strong>esclude il settore dei trasporti</strong>: treni, aerei, bus e metro non dovrebbero fermarsi per questo sciopero.</p>`);
  // «1/2 ferroviario … 2/2 TPL … 3/2 aereo»: ogni mezzo ha il suo giorno, e lo sciopero dura dal primo all'ultimo.
  const separati = giorniSeparati(c.finestre);
  const [dal, al] = separati ? [c.da, c.a] : [s.inizio, s.fine];
  const fatti = [
    ['Quando', maiuscolaIniziale(dal === al ? dataLunga(dal) : `da ${dataLunga(dal)} a ${dataLunga(al)}${separati ? ', ogni mezzo nel suo giorno' : ''}`), 'grande'],
    ['Orari', orario || leggibile(s.modalita) || 'non comunicati', '', orariPerMezzo(c) ? htmlOrariMezzi(orariMezzi(c.finestre), 'fatto-orari') : null],
    ['Dove', luogoTesto(s), ''],
    ['Chi sciopera', leggibile(s.categoria) || 'non indicato', ''],
  ];
  const coinvolti = (s.settore_slug === 'generale' || s.settore_slug === 'piu-settori') && !s.esclude_trasporti
    ? (s.coinvolti && s.coinvolti.length ? `Nel testo ufficiale sono citati: ${elencoSettoriTesto(s.coinvolti)}.` : 'Il testo ufficiale non indica i settori: può toccare tutti i trasporti.') : null;
  const esclusi = s.esclusi && s.esclusi.length && !s.esclude_trasporti ? `Esclusi secondo il testo ufficiale: ${elencoSettoriTesto(s.esclusi)}.` : null;
  const oreCommissione = oreDellaCommissione(s);
  const anticipo = separati ? null
    : (s.giorno_da < s.inizio ? `Per alcuni settori inizia già ${dataLunga(s.giorno_da)}: leggi gli orari.`
      : (s.giorno_a > s.fine ? `Per alcuni settori continua ${dataLunga(s.giorno_a)}: leggi gli orari.` : null));
  const gruppiFasce = fascePerSciopero(s).map((g) => gruppoSciopero(g, s));
  // Chi in aeroporto lavora solo con le merci non ferma chi vola: niente diritti, alternative e «Ora per ora», come per le merci.
  const settorePerChiViaggia = c.solo_merci ? 'merci' : s.settore_slug;
  const aereo = (settorePerChiViaggia === 'aerei' && !s.esclude_trasporti) || ((s.settore_slug === 'generale' || s.settore_slug === 'piu-settori') && !s.esclude_trasporti && !(s.esclusi || []).includes('aerei') && (s.coinvolti == null || s.coinvolti.includes('aerei')));
  const viaggio = ['treni', 'aerei', 'generale', 'piu-settori'].includes(settorePerChiViaggia) && !s.esclude_trasporti && stato !== 'revocato' && stato !== 'concluso';
  const feedLuogo = zona ? { nome: `citta-${zona.slug}`, titolo: `Scioperi ${aCitta(zona.nome)}` } : (regione ? { nome: `regione-${regione.slug}`, titolo: `Scioperi in ${regione.nome}` } : { nome: `settore-${settore.slug}`, titolo: `Scioperi: ${settore.nome.toLowerCase()} (tutta Italia)` });
  const storia = (s.storia || []).filter((x) => x.tipo !== 'concluso');
  // Ora per ora e controllo del viaggio: solo per questo sciopero, nei suoi giorni (al massimo tre), nella sua zona.
  const passato = (s.giorno_a || s.fine) < ctx.oggi;
  const giorniSciopero = [];
  for (let g = c.da; g <= c.a && giorniSciopero.length < 3; g = aggiungiGiorni(g, 1)) giorniSciopero.push(g);
  // Quello di un aeroporto solo vale per la sua città, anche se il Ministero lo segna di tutta Italia.
  const posto = zona || cittaDaProvincia(aeroporto?.citta);
  const regioneSciopero = regione || (aeroporto ? regioneDaNome(aeroporto.regione) : null);
  const luogoSciopero = posto ? { tipo: 'citta', provincia: posto.provincia, regione: posto.regione, nome: posto.nome } : (regioneSciopero ? { tipo: 'regione', regione: regioneSciopero.nome, nome: regioneSciopero.nome } : null);
  const mezziSciopero = c.solo_merci ? [] : [...new Set(Object.keys(c.finestre || {}).flatMap((x) => ({ treni: ['treno', 'treno-lunga'], 'bus-metro': zona ? ['bus-metro'] : [], aerei: ['aereo'], traghetti: ['nave'], taxi: ['taxi'] })[x] || []))];
  const busAltrove = !zona && (c.finestre || {})['bus-metro'] ? (regione ? cittaDellaRegione(regione) : CITTA_PRINCIPALI.map((x) => ctx.CITTA.find((y) => y.slug === x)).filter(Boolean)).map((x) => ({ nome: x.nome, url: `/citta/${x.slug}/` })) : null;
  const orePerOra = passato ? '' : htmlOraPerOra(giornateDi([c], { giorni: giorniSciopero, maxGiorni: 3, luogo: luogoSciopero, mezzi: mezziSciopero, soloSpecifici: [] }), { busCitta: busAltrove });
  // Il mese dello sciopero, se ha una pagina (il mese scorso, quello in corso e i successivi).
  const mesi = mesiDi(ctx);
  const meseSciopero = s.inizio.slice(0, 7);
  const linkMese = [mesi.passato, ...mesi.indicizzati].includes(meseSciopero) ? `<p class="link-sotto-testo"><a href="/scioperi/${e(slugMese(meseSciopero))}/">Tutti gli scioperi di ${e(nomeMese(meseSciopero))}</a></p>` : '';
  // «Adesso» nella pagina dello sciopero: solo questo sciopero, nei suoi giorni e nella sua zona.
  const adessoSciopero = passato || !mezziSciopero.length ? '' : htmlAdesso(ctx, { luogo: luogoSciopero, mezzi: mezziSciopero, scioperi: [c], id: c.id, conTab: false });
  const controllo = passato ? '' : htmlControlloViaggio({ citta: ctx.CITTA, regioni: ctx.REGIONI, oggi: ctx.oggi, giorno: c.inizio >= ctx.oggi ? c.inizio : null, mezzo: mezziSciopero[0] || 'tutti', luogo: posto ? `c:${posto.slug}` : (regioneSciopero ? `r:${regioneSciopero.slug}` : '') });
  const dettagli = (daCommissione(s) ? [
    ['Settore', settore.nome], ['Rilevanza', s.rilevanza], ['Ambito geografico', luogoTesto(s)],
    ['Modalità', s.modalita], ['Azienda', s.categoria], ['Sindacati', s.sindacati], ['Note', s.note],
    ['Data proclamazione', s.proclamazione ? dataLunga(s.proclamazione) : ''],
  ] : [
    ['Settore', s.settore], ['Rilevanza', s.rilevanza], ['Regione', s.regione], ['Provincia', s.provincia || 'Tutte'],
    ['Modalità', s.modalita], ['Categoria interessata', s.categoria], ['Sindacati', s.sindacati], ['Note', s.note],
    ['Data proclamazione', s.proclamazione ? dataLunga(s.proclamazione) : ''], ['Data ricezione', s.ricezione ? dataLunga(s.ricezione) : ''],
  ]).filter(([, v]) => v);
  const briciole = [['Home', '/'], [settore.nome, `/settore/${settore.slug}/`]];
  if (zona) briciole.push([zona.nome, `/citta/${zona.slug}/`]);
  else if (regione) briciole.push([regione.nome, `/regione/${regione.slug}/`]);
  briciole.push([maiuscolaIniziale(dataMedia(s.inizio)), null]);
  const corpo = `${htmlBriciole(briciole)}
<article class="sciopero" data-id="${e(s.id)}">
<h1>${e(titolo)}</h1>
<p class="stato-grande ${e(info.classe)}">${e(info.testo)}</p>
${avvisoStato.join('\n')}
<ul class="fatti">
${fatti.map(([eti, val, cl, html]) => `<li${html ? ' class="largo"' : ''}><span class="eti">${e(eti)}</span>${html ? `<div class="val">${html}</div>` : `<span class="val ${cl}">${e(val)}</span>`}</li>`).join('\n')}
${anticipo ? `<li class="largo"><span class="eti">Attenzione</span><span class="val">${e(anticipo)}</span></li>` : ''}
${c.aeroporto && s.zona_tipo === 'nazionale' ? `<li class="largo"><span class="eti">Zona ufficiale</span><span class="val">Italia per ${daCommissione(s) ? 'la Commissione di garanzia' : 'il Ministero'}, ma il testo nomina solo ${c.aeroporto.nomi.length === 1 ? "l'" : 'gli '}${e(luogoTesto(s).replace(/^A/, 'a'))}.</span></li>` : ''}
${coinvolti ? `<li class="largo"><span class="eti">Settori</span><span class="val">${e(coinvolti)}</span></li>` : ''}
${esclusi ? `<li class="largo"><span class="eti">Esclusi</span><span class="val">${e(esclusi)}</span></li>` : ''}
${oreCommissione ? `<li class="largo"><span class="eti">Orari secondo la Commissione di garanzia</span><span class="val">${e(oreCommissione)}</span></li>` : ''}
${s.note ? `<li class="largo"><span class="eti">${daCommissione(s) ? 'Note della Commissione' : 'Note del Ministero'}</span><span class="val">${e(leggibile(s.note))}</span></li>` : ''}
</ul>
<div class="bottoni">
<a class="btn btn-whatsapp" href="${urlSicuro(wa)}" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>Manda su WhatsApp</a>
<a class="btn btn-secondario" href="/ics/sciopero/${e(s.slug)}.ics">Aggiungi al calendario</a>
<button type="button" class="btn btn-secondario solo-js-inline" data-condividi="${e(`${ctx.sito.urlBase}/sciopero/${s.slug}/`)}" data-titolo="${e(titolo)}">Condividi</button>
</div>
${adessoSciopero}
${htmlSiFara(ctx, s, stato)}
${htmlSchede([['ore', 'Ora per ora', orePerOra], ['viaggio', 'Posso partire?', controllo], ['garantite', 'Fasce garantite', htmlFasce(gruppiFasce)]])}
${aereo ? htmlDirittiVolo(s, ctx.aff) : ''}
${['treni', 'aerei', 'generale', 'piu-settori'].includes(settorePerChiViaggia) && !s.esclude_trasporti && stato !== 'revocato' && stato !== 'rimosso' ? htmlRimandoRimborsi() : ''}
${viaggio ? htmlAlternative(s, ctx.aff) : ''}
${htmlIscrizioneBreve(ctx, feedLuogo.nome, `Tutti gli scioperi ${zona ? `di ${zona.nome}` : (regione ? `della regione ${regione.nome}` : `del settore ${settore.nome.toLowerCase()}`)} nel tuo calendario: compaiono da soli e si aggiornano se vengono revocati.`)}
<section aria-labelledby="ufficiale-titolo">
<details class="ufficiale">
<summary><h2 id="ufficiale-titolo">${daCommissione(s) ? 'Il testo ufficiale della Commissione di garanzia' : 'Il testo ufficiale del Ministero'}</h2></summary>
<dl class="dettagli">${dettagli.map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join('')}</dl>
${daCommissione(s)
    ? `<p class="fonte-mit">Fonte: <a href="${e(schedaCommissione(s))}" rel="noopener">scheda dello sciopero nel calendario della Commissione di garanzia sciopero</a>. Nel calendario del Ministero, la nostra fonte principale, non l'abbiamo trovato. Visto per la prima volta: ${e(dataOraRoma(s.visto_prima))}.</p>`
    : `<p class="fonte-mit">Fonte: <a href="${e(giorniNelCalendario(s))}" rel="noopener">calendario degli scioperi del Ministero delle Infrastrutture e dei Trasporti</a>${ctx.archivio.fonte?.aggiornato_al ? `, aggiornato dal Ministero al ${e(ctx.archivio.fonte.aggiornato_al)}` : ''}. Visto per la prima volta: ${e(dataOraRoma(s.visto_prima))}.${s.cgsse ? ` ${s.cgsse.solo ? 'Il Ministero non lo elenca più, ma per la Commissione di garanzia è ancora in programma' : 'È anche nel calendario della Commissione di garanzia'}: <a href="${e(schedaCommissione(s))}" rel="noopener">scheda dello sciopero</a>.` : ''}</p>`}
</details>
</section>
${storia.length ? `<section aria-labelledby="storia-titolo"><h2 id="storia-titolo">Cosa è cambiato</h2><ul>${storia.map((x) => `<li><time datetime="${e(x.quando)}">${e(dataOraRoma(x.quando))}</time>: ${e(x.testo)}</li>`).join('')}</ul></section>` : ''}
${linkMese}
<p class="nota">Le informazioni possono cambiare fino all'ultimo momento: prima di partire verifica con la tua azienda di trasporto.</p>
</article>
${htmlPubblicita(ctx.aff)}`;
  // Passato: concluso, oppure revocato, tolto o rinviato con una data già trascorsa. Fuori dagli indici, come nella sitemap.
  const vecchioSciopero = statoMostrato(c, ctx.oggi) === 'concluso' || ((stato === 'revocato' || stato === 'rimosso' || stato === 'differito') && (s.giorno_a || s.fine) < ctx.oggi);
  // Titolo unico tra le pagine (etichetta) e, per le copie identiche ancora indicizzabili, canonical verso il rappresentante.
  // Il <title> è il primo di titoli che sta nel limite dei motori di ricerca (versioni corte: vedi titoliPagina).
  const etichetta = ctx.etichette?.get(s.slug);
  const titoloUnico = etichetta ? `${titolo} (${etichetta})` : titolo;
  const titoli = titoliPagina(s, etichetta).map((x) => `${prefissoTitolo(stato)}${x}`);
  const rappresentante = vecchioSciopero ? null : ctx.canonici?.get(s.slug);
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso: `/sciopero/${s.slug}/`, tipoPagina: 'sciopero',
    canonico: rappresentante ? `/sciopero/${rappresentante}/` : null,
    titolo: titoli[0],
    titoliBrevi: titoli.slice(1),
    // Chi sciopera può essere lungo: prima l'esclusione dei trasporti, che con le descrizioni brevi (160 caratteri) andrebbe persa.
    descrizione: `${info.testo}. ${titoloUnico}${orario ? `, ${orario}` : ''}. ${s.esclude_trasporti ? 'Esclude i trasporti, che non dovrebbero fermarsi. ' : ''}${leggibile(s.categoria)}. Fasce garantite, calendario e aggiornamenti dai dati ufficiali.`,
    corpo,
    ogImmagine: `/og/${s.slug}.png`,
    ogAlt: `${info.testo}: ${titolo}`,
    ogTipo: 'article',
    jsonLd: jsonLdSciopero(ctx, s),
    noindex: vecchioSciopero,
  });
}

/**
 * Treni nelle pagine di città e regione: Trenitalia e Italo valgono in tutta Italia, quindi qui sono in forma breve (orari,
 * fonte e link alla pagina dei treni con il testo ufficiale intero); le regole regionali (Trenord, Trenitalia Tper) restano
 * intere. Così le pagine di città e regione non ripetono tutte lo stesso testo (Bing scarta le pagine quasi uguali).
 */
function gruppoTreni(regione) {
  return { titolo: 'Treni regionali', voci: ferroviariePer(regione), aperto: true, breve: (v) => v.ambito === 'nazionale', dettagli: () => ({ url: '/settore/treni/', testo: 'scioperi dei treni' }) };
}

/** La pagina della città di un'azienda, dove c'è il testo ufficiale intero delle sue fasce. */
function paginaDellaCitta(v) {
  const c = CITTA.find((x) => x.nome === v.citta);
  return c ? { url: `/citta/${c.slug}/`, testo: `scioperi ${aCitta(c.nome)}` } : null;
}

/**
 * Le fasce nella pagina di uno sciopero: i testi ufficiali interi solo per l'azienda della sua città. Quelli che valgono per
 * tutta Italia, o per tante città insieme, sono in breve con il link alla pagina che li ha interi.
 */
function gruppoSciopero(g, s) {
  if (g.titolo === 'Treni') return { ...gruppoTreni(null), titolo: g.titolo, voci: g.voci };
  if (g.titolo === 'Aerei') return { ...g, breve: () => true, dettagli: () => ({ url: '/settore/aerei/', testo: 'scioperi degli aerei' }) };
  if (!g.aperto) return { ...g, righe: { giorno: giornoDelMezzo(s, 'bus-metro') } };
  if (s.zona_tipo === 'regione') return { ...g, breve: () => true, dettagli: paginaDellaCitta };
  return g;
}

function htmlFasceCitta(c) {
  const gruppi = [];
  const tpl = tplPerCitta(c.nome);
  if (tpl.length) gruppi.push({ titolo: 'Bus, tram e metro', voci: tpl, aperto: true });
  gruppi.push(gruppoTreni(c.regione));
  return htmlFasce(gruppi, { titolo: `Fasce garantite ${aCitta(c.nome)}`, intro: 'Durante uno sciopero alcuni servizi restano garantiti per legge in alcune fasce orarie. Ecco quelle pubblicate dalle aziende.' });
}

/**
 * Pagina di una città, di una regione o di un settore. In alto la risposta a «c'è sciopero domani?», in fondo le domande
 * frequenti: tutti i testi vengono dai dati e sono gli stessi dei dati strutturati (FAQPage).
 * @param {object} p - dove: "a Verona", "in Veneto", "dei treni"; domanda: la domanda del riquadro; senza: la fine del titolo
 *   quando oggi e domani non ci sono scioperi, come elenco di voci (le versioni corte del titolo tolgono le ultime);
 *   conFasce: la pagina mostra le fasce garantite; faqProssimi: la domanda sui
 *   prossimi scioperi; faqFasce: { domanda, testo } facoltativa; coda: la fine della descrizione; giorniAvanti e dettaglio:
 *   i giorni degli elenchi e quelli con le schede intere (vedi GIORNI_ZONA in src/js/elenchi.mjs).
 */
function paginaZona(ctx, { percorso, titoloH1, intro, zona, settori, attributi, fasceHtml, feed, briciole, extra = '', dove, domanda, senza, conFasce, faqProssimi, faqFasce = null, coda, giorniAvanti = GIORNI_ZONA, dettaglio = GIORNI_DETTAGLIO, viaggio = null, orePerOra = '', adesso = null }) {
  const elenchi = costruisciElenchi(ctx.compatti, ctx.oggi, { zona, settori, giorniAvanti, dettaglio });
  const r = rispostaDomani(ctx.compatti, ctx.oggi, { zona, settori, dove });
  const prossimi = prossimiScioperi(ctx.compatti, ctx.oggi, { zona, settori });
  const faq = [{ domanda, testo: r.testo }, { domanda: faqProssimi, testo: testoProssimi(prossimi, dove), html: htmlProssimi(prossimi, dove) }];
  if (faqFasce) faq.push({ ...faqFasce, html: `<p>${e(faqFasce.testo)}</p>` });
  // La prima domanda è il riquadro in alto: in fondo si ripetono solo le altre.
  const corpo = `${htmlBriciole(briciole)}
<h1>${e(titoloH1)}</h1>
<p class="sotto">${intro}</p>
${aggiornatoTesto(ctx) ? `<p class="aggiornato">${aggiornatoTesto(ctx)}</p>` : ''}
${htmlRisposta(r, domanda)}
${adesso ? htmlAdesso(ctx, { ...adesso, conTab: Boolean(orePerOra && viaggio) }) : ''}
${htmlViste(`${htmlLinea(elenchi.linea)}
<div id="elenchi" data-giorni="${giorniAvanti}" data-dettaglio="${dettaglio}" data-oggi="${e(ctx.oggi)}">
${htmlElenchi(elenchi, ctx.oggi)}
</div>`, { ore: orePerOra, fasce: fasceHtml || '', viaggio: viaggio ? htmlControlloViaggio({ citta: ctx.CITTA, regioni: ctx.REGIONI, oggi: ctx.oggi, ...viaggio }) : '' })}
<section class="faq" aria-labelledby="faq-titolo">
<h2 id="faq-titolo">Domande frequenti</h2>
${faq.slice(1).map((f) => `<h3>${e(f.domanda)}</h3>\n${f.html}`).join('\n')}
</section>
${htmlIscrizioneBreve(ctx, feed.nome, `${feed.titolo} nel tuo calendario: compaiono da soli e si aggiornano se vengono revocati.`)}
${extra}
${htmlPubblicita(ctx.aff)}`;
  const titoli = titoliZona({ dove, r, oggi: ctx.oggi, conFasce, senza });
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso, tipoPagina: 'zona', corpo,
    titolo: titoli[0],
    titoliBrevi: titoli.slice(1),
    descrizione: descrizioneZona(r, coda),
    attributi: { ...attributi, dove },
    jsonLd: jsonLdZona(ctx, percorso, briciole, faq),
  });
}

export function paginaCitta(ctx, c) {
  const altre = cittaDellaRegione(ctx.REGIONI.find((r) => r.nome === c.regione)).filter((x) => x.slug !== c.slug);
  const regione = ctx.REGIONI.find((r) => r.nome === c.regione);
  const extra = `${htmlStoricoCitta(ctx, c)}
<section aria-labelledby="vicine-titolo"><h2 id="vicine-titolo">Vicino ${e(aCitta(c.nome))}</h2>
<ul class="griglia-link"><li><a href="/regione/${e(regione.slug)}/">Tutta la regione ${e(regione.nome)}</a></li>${altre.map((x) => `<li><a href="/citta/${e(x.slug)}/">${e(x.nome)}</a></li>`).join('')}</ul>
<p><a href="/incorpora/">Metti i prossimi scioperi di ${e(c.nome)} sul sito della tua scuola o azienda</a></p></section>`;
  const azienda = c.azienda_bus || null;
  const tpl = tplPerCitta(c.nome);
  const fasceBus = tpl.length ? riassuntoFasce(tpl) : `Per bus e tram di ${c.nome} non abbiamo ancora trovato una fonte ufficiale con le fasce.`;
  const a = aCitta(c.nome);
  return paginaZona(ctx, {
    percorso: `/citta/${c.slug}/`,
    dove: a,
    domanda: domandaPerLuogo(a),
    senza: [azienda || 'Bus', 'treni', 'aerei'],
    conFasce: true,
    titoloH1: `Scioperi ${a} oggi e domani`,
    intro: `Scioperi che toccano ${e(c.nome)}: quelli locali, quelli della regione ${e(c.regione)} e quelli nazionali, per ${azienda ? `bus e tram ${e(azienda)}` : 'bus e tram'}, treni e aerei.`,
    coda: `Orari, fasce garantite ${azienda ? `di ${azienda} e dei treni` : 'dei treni'}, calendario per il telefono: dati ufficiali del Ministero dei Trasporti.`,
    faqProssimi: `Quali sono i prossimi scioperi ${a}?`,
    faqFasce: { domanda: `Quali sono le fasce garantite ${a} durante uno sciopero?`, testo: `${fasceBus} ${riassuntoFasce(ferroviariePer(c.regione))} ${AVVERTENZA_FASCE}` },
    zona: { tipo: 'citta', provincia: c.provincia, regione: c.regione },
    attributi: { 'zona-tipo': 'citta', 'zona-provincia': c.provincia, 'zona-regione': c.regione, 'zona-nome': c.nome },
    fasceHtml: htmlFasceCitta(c),
    feed: { nome: `citta-${c.slug}`, titolo: `Scioperi ${aCitta(c.nome)}` },
    briciole: [['Home', '/'], ['Città', '/citta/'], [c.nome, null]],
    extra,
    viaggio: { mezzo: 'tutti', luogo: `c:${c.slug}` },
    orePerOra: htmlOraPerOra(giornateDi(ctx.compatti, { giorni: giorniOrePerOra(ctx), luogo: { tipo: 'citta', provincia: c.provincia, regione: c.regione, nome: c.nome }, mezzi: ['bus-metro', 'treno', 'treno-lunga', 'aereo', 'nave', 'taxi'] })),
    adesso: { luogo: { tipo: 'citta', provincia: c.provincia, regione: c.regione, nome: c.nome }, mezzi: ['bus-metro', 'treno', 'treno-lunga', 'aereo', 'nave', 'taxi'] },
  });
}

export function paginaRegione(ctx, r) {
  const citta = cittaDellaRegione(r);
  const extra = `${htmlStoricoRegione(ctx, r)}\n` + (citta.length ? `<section aria-labelledby="citta-reg-titolo"><h2 id="citta-reg-titolo">Città della regione</h2>
<ul class="griglia-link">${citta.map((x) => `<li><a href="/citta/${e(x.slug)}/">${e(x.nome)}</a></li>`).join('')}</ul></section>` : '');
  const treni = ferroviariePer(r.nome);
  // Le fasce di bus, tram e metro di ogni città della regione, in breve con il link alla pagina della città (che ha il
  // testo ufficiale): è il contenuto proprio della pagina della regione.
  const tpl = tplPerRegione(r.nome);
  const gruppi = [
    ...(tpl.length ? [{ titolo: 'Bus, tram e metro nelle città', voci: tpl, aperto: true, breve: () => true, dettagli: paginaDellaCitta }] : []),
    gruppoTreni(r.nome),
  ];
  return paginaZona(ctx, {
    percorso: `/regione/${r.slug}/`,
    dove: `in ${r.nome}`,
    domanda: domandaPerLuogo(`in ${r.nome}`),
    senza: ['Treni', 'bus', 'aerei'],
    conFasce: true,
    titoloH1: `Scioperi in ${r.nome} oggi e domani`,
    intro: `Scioperi che toccano la regione ${e(r.nome)}: locali, regionali e nazionali.`,
    coda: 'Orari, fasce garantite dei treni e calendario per il telefono: dati ufficiali del Ministero dei Trasporti.',
    faqProssimi: `Quali sono i prossimi scioperi in ${r.nome}?`,
    faqFasce: { domanda: `Quali treni sono garantiti in ${r.nome} durante uno sciopero?`, testo: `${riassuntoFasce(treni)} Per bus, tram e metro le fasce cambiano da città a città: le trovi nelle pagine delle città. ${AVVERTENZA_FASCE}` },
    zona: { tipo: 'regione', regione: r.nome },
    attributi: { 'zona-tipo': 'regione', 'zona-regione': r.nome, 'zona-nome': r.nome },
    fasceHtml: htmlFasce(gruppi, { titolo: `Fasce garantite in ${r.nome}`, intro: tpl.length ? 'Durante uno sciopero alcuni servizi restano garantiti in fasce orarie. Ecco quelle pubblicate dalle aziende della regione: il testo ufficiale è nelle pagine delle città e dei treni.' : 'Per bus, tram e metro le fasce cambiano da città a città: le trovi nelle pagine delle città.' }),
    feed: { nome: `regione-${r.slug}`, titolo: `Scioperi in ${r.nome}` },
    briciole: [['Home', '/'], ['Città', '/citta/'], [r.nome, null]],
    extra,
    viaggio: { mezzo: 'tutti', luogo: `r:${r.slug}` },
    orePerOra: htmlOraPerOra(giornateDi(ctx.compatti, { giorni: giorniOrePerOra(ctx), luogo: { tipo: 'regione', regione: r.nome, nome: r.nome }, mezzi: ['treno', 'treno-lunga', 'aereo', 'nave', 'taxi'] }),
      { busCitta: citta.map((x) => ({ nome: x.nome, url: `/citta/${x.slug}/` })) }),
    adesso: { luogo: { tipo: 'regione', regione: r.nome, nome: r.nome }, mezzi: ['treno', 'treno-lunga', 'aereo', 'nave', 'taxi'] },
  });
}

export function paginaSettore(ctx, st) {
  let gruppi = [];
  if (st.slug === 'treni' || st.slug === 'servizi-ferroviari') gruppi = [{ titolo: 'Treni in tutta Italia', voci: ferroviariePer(null), aperto: true },
    { titolo: 'Treni regionali con regole proprie', voci: TUTTE_FASCE.filter((v) => v.tipo === 'ferroviario' && v.mostra !== false && v.ambito !== 'nazionale'), aperto: true }];
  if (st.slug === 'aerei') gruppi = [{ titolo: 'Aerei', voci: aeree(), aperto: true }];
  if (st.slug === 'bus-metro') gruppi = [{ titolo: 'Città per città', voci: tplTutte(), aperto: false, righe: { giorno: null } }];
  const conFasce = gruppi.some((g) => g.voci.length);
  let faqFasce = null;
  if (st.slug === 'treni') faqFasce = { domanda: 'Quali treni sono garantiti durante uno sciopero?', testo: `${riassuntoFasce(ferroviariePer(null))} Alcune regioni hanno regole proprie, per esempio Trenord in Lombardia: le trovi qui sopra. ${AVVERTENZA_FASCE}` };
  if (st.slug === 'aerei') faqFasce = { domanda: 'Quali voli sono garantiti durante uno sciopero?', testo: `${riassuntoFasce(aeree())} ${AVVERTENZA_FASCE}` };
  return paginaZona(ctx, {
    percorso: `/settore/${st.slug}/`,
    dove: st.di,
    domanda: `C'è sciopero ${st.di} domani?`,
    senza: ['Calendario', conFasce ? 'fasce garantite' : 'orari'],
    conFasce,
    titoloH1: `${st.titolo} oggi e domani`,
    intro: `${e(st.descrizione)} Sono inclusi anche gli scioperi generali e di più settori che lo riguardano.`,
    coda: `Orari${conFasce ? ', fasce garantite' : ''} e calendario per il telefono: dati ufficiali del Ministero dei Trasporti.`,
    faqProssimi: `Quali sono i prossimi ${st.titolo.toLowerCase()}?`,
    faqFasce,
    zona: null,
    settori: [st.slug],
    attributi: { settore: st.slug },
    fasceHtml: htmlFasce(gruppi.filter((g) => g.voci.length), { titolo: 'Fasce garantite' }),
    feed: { nome: `settore-${st.slug}`, titolo: `Scioperi: ${st.nome.toLowerCase()}` },
    briciole: [['Home', '/'], ['Settori', '/settore/'], [st.nome, null]],
    // La guida del settore, dove c'è: regole spiegate, rimborsi, periodi senza scioperi.
    extra: htmlStoricoSettore(ctx, st) + (GUIDA_DEL_SETTORE[st.slug] ? `<p class="link-sotto-testo"><a href="/guide/${e(GUIDA_DEL_SETTORE[st.slug][0])}/">${e(GUIDA_DEL_SETTORE[st.slug][1])}</a></p>` : ''),
    giorniAvanti: GIORNI_SETTORE,
    dettaglio: GIORNI_ZONA,
    viaggio: MEZZO_DEL_SETTORE[st.slug] ? { mezzo: MEZZO_DEL_SETTORE[st.slug], luogo: '' } : null,
    orePerOra: { treni: ['treno', 'treno-lunga'], aerei: ['aereo'], traghetti: ['nave'], taxi: ['taxi'] }[st.slug]
      ? htmlOraPerOra(giornateDi(ctx.compatti, { giorni: giorniOrePerOra(ctx), mezzi: { treni: ['treno', 'treno-lunga'], aerei: ['aereo'], traghetti: ['nave'], taxi: ['taxi'] }[st.slug], soloSpecifici: [] }))
      : '',
    adesso: MEZZI_ADESSO_SETTORE[st.slug] ? { mezzi: MEZZI_ADESSO_SETTORE[st.slug] } : null,
  });
}

/** La guida di ogni settore (scripts/lib/guide.mjs): indirizzo e testo del link. */
const GUIDA_DEL_SETTORE = {
  treni: ['sciopero-treni', 'Guida: sciopero dei treni, cosa sapere'],
  aerei: ['sciopero-aerei', 'Guida: sciopero degli aerei, cosa sapere'],
  'bus-metro': ['sciopero-bus-metro', 'Guida: le fasce garantite di bus e metro città per città'],
};

/** I mezzi del riquadro «Adesso» nelle pagine dei settori (bus e metro no: cambiano da città a città). */
const MEZZI_ADESSO_SETTORE = { treni: ['treno', 'treno-lunga'], aerei: ['aereo'], traghetti: ['nave'], taxi: ['taxi'], generale: ['treno', 'treno-lunga', 'aereo', 'nave', 'taxi'], 'piu-settori': ['treno', 'treno-lunga', 'aereo', 'nave', 'taxi'] };

/**
 * Indice delle città e delle regioni: tutte in ordine alfabetico, come si cercano (prima le città, poi le regioni), con
 * una casella che filtra mentre si scrive (avviaCerca in src/js/app.mjs). Senza JavaScript restano i due elenchi.
 */
export function paginaElencoCitta(ctx) {
  const perNome = (a, b) => a.nome.localeCompare(b.nome, 'it');
  const voce = (url, nome) => `<li data-nome="${e(nome)}"><a href="${url}">${e(nome)}</a></li>`;
  const corpo = `${htmlBriciole([['Home', '/'], ['Città e regioni', null]])}
<h1>Scioperi per città e regione</h1>
<p class="sotto">Scegli la tua città o la tua regione: vedi gli scioperi locali, regionali e nazionali che ti riguardano.</p>
<div class="cerca solo-js">
<label for="cerca-luogo">Cerca la tua città o regione</label>
<input id="cerca-luogo" class="campo" type="search" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" placeholder="Es.: Bologna">
<p class="nota" id="cerca-esito" aria-live="polite"></p>
</div>
<section class="indice" aria-labelledby="t-citta">
<h2 id="t-citta">Città</h2>
<ul class="griglia-link" id="elenco-citta">${ctx.CITTA.slice().sort(perNome).map((c) => voce(`/citta/${e(c.slug)}/`, c.nome)).join('')}</ul>
</section>
<section class="indice" aria-labelledby="t-regioni">
<h2 id="t-regioni">Regioni</h2>
<ul class="griglia-link" id="elenco-regioni">${ctx.REGIONI.slice().sort(perNome).map((r) => voce(`/regione/${e(r.slug)}/`, r.nome)).join('')}</ul>
</section>`;
  return pagina({ sito: ctx.sito, versione: ctx.versione, percorso: '/citta/', tipoPagina: 'elenco', titolo: 'Scioperi per città e regione', descrizione: 'Scioperi dei trasporti in ogni regione e nelle principali città italiane: bus, tram, metro, treni e aerei, dai dati ufficiali.', corpo });
}

export function paginaElencoSettori(ctx) {
  const corpo = `${htmlBriciole([['Home', '/'], ['Settori', null]])}
<h1>Scioperi per settore</h1>
<p class="sotto">Il Ministero divide gli scioperi dei trasporti in settori. Ecco cosa significa ciascuno.</p>
<ul class="elenco-settori">${ctx.settori.map((s) => `<li><h2><a href="/settore/${e(s.slug)}/">${e(s.nome)}</a></h2><p>${e(s.descrizione)}</p></li>`).join('')}</ul>`;
  return pagina({ sito: ctx.sito, versione: ctx.versione, percorso: '/settore/', tipoPagina: 'elenco', titolo: 'Scioperi per settore', descrizione: 'Scioperi di treni, aerei, bus e metro, traghetti, taxi e altri settori dei trasporti in Italia, dai dati ufficiali.', corpo });
}

export function elencoFeed(ctx) {
  return [
    { nome: 'italia', titolo: 'Tutti gli scioperi in Italia', gruppo: 'Tutta Italia' },
    ...ctx.CITTA.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'it')).map((c) => ({ nome: `citta-${c.slug}`, titolo: `Scioperi ${aCitta(c.nome)}`, gruppo: 'Città', valore: `c:${c.slug}` })),
    ...ctx.REGIONI.map((r) => ({ nome: `regione-${r.slug}`, titolo: `Scioperi in ${r.nome}`, gruppo: 'Regioni', valore: `r:${r.slug}` })),
    ...ctx.settori.map((s) => ({ nome: `settore-${s.slug}`, titolo: `Scioperi: ${s.nome.toLowerCase()} (tutta Italia)`, gruppo: 'Settori', valore: `s:${s.slug}` })),
  ];
}

export function paginaCalendario(ctx) {
  const feed = elencoFeed(ctx);
  const gruppi = ['Tutta Italia', 'Città', 'Regioni', 'Settori'];
  const corpo = `${htmlBriciole([['Home', '/'], ['Calendario', null]])}
<h1>Gli scioperi nel calendario del telefono</h1>
<p class="sotto">Scegli la tua città, la tua regione o un settore: gli scioperi compaiono da soli nel calendario, con orari e fasce garantite, e si aggiornano se vengono revocati o rinviati. Gratis, senza registrazione. Per leggerli mese per mese: <a href="/scioperi/">scioperi per mese</a>.</p>
${htmlSceltaLuogo(ctx, { id: 'scegli-feed', etichetta: 'Quale calendario vuoi?', settori: true })}
${htmlIscrizione(ctx, 'italia', 'Tutti gli scioperi in Italia')}
${htmlNotaCalendario()}
<section aria-labelledby="come-titolo">
<h2 id="come-titolo">Come si fa</h2>
<h3>iPhone e iPad</h3>
<p>Tocca «Aggiungi su iPhone o Mac» e poi «Iscriviti». Fatto.</p>
<h3>Android e Google Calendar</h3>
<p>Tocca «Aggiungi a Google Calendar»: si apre Google Calendar, conferma con «Aggiungi». Se dal telefono non funziona, apri lo stesso link dal computer. Poi, nell'app Google Calendar del telefono, controlla che il nuovo calendario sia attivo (Impostazioni › nome del calendario › Sincronizza).</p>
<h3>Computer (Outlook e altri)</h3>
<p>Copia l'indirizzo che inizia con https e aggiungilo come «calendario da Internet» o «iscrizione a calendario».</p>
<p class="nota">Nei calendari delle città e delle regioni non mettiamo gli scioperi del solo trasporto merci, che di norma non fermano i passeggeri. Li trovi nel calendario del settore merci.</p>
</section>
<details class="tutti-feed"><summary>Tutti i calendari disponibili</summary>
${gruppi.map((g) => `<h3>${e(g)}</h3><ul class="elenco-feed">${feed.filter((f) => f.gruppo === g).map((f) => {
    const x = feedPer(ctx, f.nome);
    return `<li>${e(f.titolo)}: <a href="${urlSicuro(x.webcal)}">iPhone</a> · <a href="${urlSicuro(x.google)}" rel="noopener">Google</a> · <a href="${urlSicuro(x.percorso)}">file</a></li>`;
  }).join('')}</ul>`).join('\n')}
</details>`;
  return pagina({ sito: ctx.sito, versione: ctx.versione, percorso: '/calendario/', tipoPagina: 'calendario', titolo: 'Gli scioperi nel calendario del telefono', descrizione: 'Aggiungi gli scioperi della tua città al calendario di iPhone, Android o Google: si aggiornano da soli, anche quando vengono revocati.', corpo });
}

export function paginaAssistente(ctx) {
  const corpo = `${htmlBriciole([['Home', '/'], ['Assistente', null]])}
<h1>Chiedi all'assistente</h1>
<p class="sotto">Scrivi la tua domanda come la diresti a voce: «c'è sciopero domani a Milano?», «treni venerdì», «fasce garantite Roma». L'assistente cerca negli scioperi ufficiali e ti risponde con i link giusti.</p>
${htmlAssistente(false)}
<noscript><p class="avviso">L'assistente funziona solo con JavaScript attivo. Puoi comunque vedere <a href="/">gli scioperi di oggi e domani</a> e le <a href="/citta/">pagine delle città</a>.</p></noscript>
<section aria-labelledby="cosa-titolo">
<h2 id="cosa-titolo">Cosa sa fare</h2>
<ul>
<li>Capisce date come oggi, domani, venerdì, «14 novembre», «14/11», questo fine settimana, la prossima settimana.</li>
<li>Riconosce città, regioni, settori (treni, aerei, bus e metro, traghetti, taxi) e aziende come Trenitalia, Italo, ATM, ATAC.</li>
<li>Risponde su fasce garantite, rimborsi e calendario.</li>
</ul>
<p>Non usa intelligenza artificiale e non invia la tua domanda a nessuno: funziona tutto sul tuo dispositivo. Se non sa rispondere, te lo dice.</p>
</section>`;
  return pagina({ sito: ctx.sito, versione: ctx.versione, percorso: '/assistente/', tipoPagina: 'assistente', titolo: "Chiedi all'assistente sugli scioperi", descrizione: "Chiedi se c'è sciopero domani nella tua città, le fasce garantite o come avere il rimborso: risposte dai dati ufficiali, senza intelligenza artificiale.", corpo });
}

export function paginaRimborsi(ctx) {
  const corpo = `${htmlBriciole([['Home', '/'], ['Rimborsi', null]])}
<article class="testo rimborsi">
<h1>Sciopero: cosa ti spetta se il treno o il volo salta</h1>
${htmlRimborsi()}
</article>`;
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso: '/rimborsi/', tipoPagina: 'rimborsi',
    titolo: 'Rimborso per sciopero: treni e voli, cosa ti spetta',
    descrizione: 'Treno o volo cancellato o in ritardo per sciopero: rimborsi e indennizzi secondo le regole ufficiali, con il testo della richiesta pronto da copiare.',
    corpo,
  });
}

/** Rimando alla guida dei rimborsi, nelle pagine degli scioperi di treni e aerei. */
function htmlRimandoRimborsi() {
  return `<section class="riquadro rimando-rimborsi" aria-labelledby="rimborsi-titolo">
<h2 id="rimborsi-titolo">Se il viaggio salta</h2>
<p>Treno cancellato o in ritardo, volo cancellato: spesso ti spetta almeno il rimborso del biglietto, a volte un indennizzo. <a href="/rimborsi/">Cosa ti spetta e il testo della richiesta pronto da copiare</a>.</p>
</section>`;
}

export function paginaIncorpora(ctx) {
  const esempio = ctx.CITTA.find((c) => c.slug === 'milano') || ctx.CITTA[0];
  const codice = (c) => `<iframe src="${ctx.sito.urlBase}/widget/${c.slug}/" title="Prossimi scioperi ${aCitta(c.nome)}" width="100%" height="380" style="border:0" loading="lazy"></iframe>`;
  const corpo = `${htmlBriciole([['Home', '/'], ['Widget', null]])}
<h1>I prossimi scioperi sul tuo sito</h1>
<p class="sotto">Per scuole, aziende, condomini e associazioni: un riquadro gratuito con i prossimi scioperi della tua città, che si aggiorna da solo. Nessun cookie e nessun tracciamento.</p>
${htmlSceltaLuogo(ctx, { id: 'scegli-widget', etichetta: 'Città', conTutta: false })}
<label for="codice-widget">Copia questo codice nella pagina del tuo sito:</label>
<textarea id="codice-widget" class="codice" readonly rows="4" data-base="${e(ctx.sito.urlBase)}">${e(codice(esempio))}</textarea>
<p><button type="button" class="btn btn-secondario solo-js-inline" data-copia="codice-widget">Copia il codice</button> <a class="btn btn-secondario" id="anteprima-widget" href="/widget/${e(esempio.slug)}/">Guarda l'anteprima</a></p>
<details><summary>Indirizzi di tutti i widget</summary><ul class="elenco-feed">${ctx.CITTA.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'it')).map((c) => `<li><a href="/widget/${e(c.slug)}/">${e(c.nome)}</a>: <code class="codice">${e(`${ctx.sito.urlBase}/widget/${c.slug}/`)}</code></li>`).join('')}</ul></details>`;
  return pagina({ sito: ctx.sito, versione: ctx.versione, percorso: '/incorpora/', tipoPagina: 'incorpora', titolo: 'Widget con i prossimi scioperi per il tuo sito', descrizione: 'Inserisci gratis nel sito della tua scuola, azienda o condominio un riquadro con i prossimi scioperi della tua città, sempre aggiornato.', corpo });
}

/** Pagina del widget: autonoma, senza JavaScript, incorporabile in altri siti. */
export function paginaWidget(ctx, c) {
  const fine = aggiungiGiorni(ctx.oggi, 30);
  const zona = { tipo: 'citta', provincia: c.provincia, regione: c.regione };
  const elenchi = costruisciElenchi(ctx.compatti, ctx.oggi, { zona, giorniAvanti: 30 });
  const visti = new Set();
  const lista = [];
  for (const sez of elenchi.sezioni) for (const g of sez.giorni) for (const s of g.principali) {
    // «Prossimi scioperi a Catanzaro»: quello dell'aeroporto di Napoli non lo è, e le righe sono poche.
    if (visti.has(s.id) || inAltroAeroporto(s, zona)) continue;
    visti.add(s.id); lista.push(s);
  }
  // Più scioperi uguali nello stesso giorno (i sette dei controllori di volo del 15 gennaio) sono una riga sola.
  const voci = insieme(lista, (s) => [s.inizio, s.fine, s.titolo, s.stato].join('|')).slice(0, 6).map((uguali) => {
    const [s] = uguali;
    const m = schedaModello(s, ctx.oggi);
    if (uguali.length > 1) Object.assign(m, { url: urlDelGiorno(uguali, s.inizio), orario: `${uguali.length} scioperi`, sindacati: null });
    const stato = statoMostrato(s, ctx.oggi);
    const quando = s.inizio === s.fine ? dataMedia(s.inizio) : `${dataMedia(s.inizio)} - ${dataMedia(s.fine)}`;
    return `<li class="${{ revocato: 'revocato', rimosso: 'revocato', differito: 'rinviato' }[stato] || ''}"><span class="q">${e(quando[0].toUpperCase() + quando.slice(1))}</span><br>
<a href="${e(`${ctx.sito.urlBase}${m.url}`)}" target="_blank" rel="noopener">${e(m.titolo)}</a><br><span class="s">${e([m.orario, m.etichette[0].testo, m.sindacati ? `sindacati: ${m.sindacati}` : null].filter(Boolean).join(' · '))}</span></li>`;
  }).join('\n');
  const aggiornato = ctx.stato.ultima_verifica_riuscita ? dataOraRoma(ctx.stato.ultima_verifica_riuscita) : dataLunga(ctx.oggi);
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Prossimi scioperi ${e(aCitta(c.nome))}</title>
<link rel="icon" href="/icona.svg" type="image/svg+xml">
<link rel="stylesheet" href="/widget/stile.css?v=${e(ctx.versione)}">
</head>
<body>
<h1>Prossimi scioperi ${e(aCitta(c.nome))}</h1>
${voci ? `<ul>${voci}</ul>` : `<p class="ok">Nessuno sciopero ${e(aCitta(c.nome))} per chi viaggia nei prossimi 30 giorni (fino a ${e(dataMedia(fine))}).</p>`}
<p class="pie">Dati ufficiali del Ministero dei Trasporti, controllati il ${e(aggiornato)}. <a href="${e(`${ctx.sito.urlBase}/citta/${c.slug}/`)}" target="_blank" rel="noopener">Dettagli e fasce garantite su ${e(ctx.sito.dominio)}</a></p>
</body>
</html>
`;
}

function paginaTesto(ctx, { percorso, titolo, descrizione, corpo, noindex = false, robots = null }) {
  return pagina({ sito: ctx.sito, versione: ctx.versione, percorso, tipoPagina: 'testo', titolo, descrizione, noindex, robots, corpo: `${htmlBriciole([['Home', '/'], [titolo, null]])}\n<article class="testo">\n<h1>${e(titolo)}</h1>\n${corpo}\n</article>` });
}

export function paginaComeFunziona(ctx) {
  return paginaTesto(ctx, {
    percorso: '/come-funziona/', titolo: 'Come funziona',
    descrizione: `Come ${ctx.sito.nome} raccoglie gli scioperi dal calendario ufficiale del Ministero, cosa vogliono dire confermato, revocato e rinviato, e quali sono i limiti.`,
    corpo: `<p>${e(ctx.sito.nome)} risponde a una domanda: <strong>lo sciopero tocca me, e quando?</strong></p>
<h2>Da dove vengono i dati</h2>
<p>Ogni 30 minuti leggiamo il <a href="${MIT_PAGINA}" rel="noopener">calendario ufficiale degli scioperi</a> pubblicato dall'Osservatorio sui conflitti sindacali del Ministero delle Infrastrutture e dei Trasporti. È la fonte che raccoglie gli scioperi proclamati nei trasporti in tutta Italia. Non inventiamo e non aggiungiamo scioperi.</p>
<p>La seconda fonte è il <a href="${CGSSE_PAGINA}" rel="noopener">calendario degli scioperi della Commissione di garanzia</a>, l'autorità a cui per legge arrivano le proclamazioni degli scioperi nei servizi pubblici essenziali. Lo leggiamo quando quello del Ministero non risponde, e quando uno sciopero sparisce dal calendario del Ministero: così sappiamo se è stato davvero revocato. Nella pagina di ogni sciopero trovi da quale calendario viene.</p>
<p>Se nessuna delle due fonti risponde, o se mandano dati strani, non pubblichiamo nulla di nuovo: teniamo gli ultimi dati controllati e lo scriviamo in alto nelle pagine. Lo stato dei controlli è sulla pagina <a href="/stato/">Stato degli aggiornamenti</a>.</p>
<p>I calendari ufficiali mostrano com'è la situazione adesso. Noi teniamo nota anche di quello che cambia: uno sciopero che compare, viene revocato, slitta o cambia orari finisce nella pagina delle <a href="/novita/">novità</a>, con il giorno in cui è successo.</p>
<h2>Cosa vogliono dire le etichette</h2>
<ul>
<li><strong>${e(STATI.confermato.testo)}</strong>: ${e(STATI.confermato.spiegazione)}</li>
<li><strong>${e(STATI.revocato.testo)}</strong>: lo scrive il Ministero, che con la stessa parola indica anche gli scioperi sospesi o rinviati, oppure la Commissione di garanzia. Se uno sciopero sparisce dal calendario senza spiegazioni, aspettiamo un giorno prima di chiamarlo revocato.</li>
<li><strong>${e(STATI.differito.testo)}</strong>: la data è cambiata, oppure il Ministero ha tolto lo sciopero e ne ha pubblicato uno identico in un altro giorno.</li>
<li><strong>${e(STATI.rimosso.testo)}</strong>: ${e(STATI.rimosso.spiegazione)}</li>
<li><strong>${e(STATI.concluso.testo)}</strong>: ${e(STATI.concluso.spiegazione)}</li>
</ul>
<p>I testi ufficiali del Ministero sono scritti in maiuscolo: li rendiamo più leggibili, e in ogni pagina di sciopero trovi anche il testo originale.</p>
<h2>Fasce garantite</h2>
<p>Per legge (legge 146 del 1990) durante gli scioperi dei trasporti alcuni servizi restano garantiti in certe fasce orarie. Le fasce cambiano da azienda ad azienda e a volte da sciopero a sciopero. Mostriamo solo quelle che abbiamo letto sui siti ufficiali delle aziende, con il link e la data in cui le abbiamo controllate. Se non abbiamo trovato una fonte ufficiale, non scriviamo orari: mettiamo il link agli avvisi dell'azienda.</p>
<h2>Posso partire? e Ora per ora</h2>
<p>Il controllo «Posso partire?» e le barre «Ora per ora» incrociano tre cose: gli orari dello sciopero scritti nel calendario ufficiale (negli scioperi generali spesso diversi per treni, aerei e bus), le fasce garantite pubblicate dalle aziende e le regole ufficiali del settore. Ti dicono se a quell'ora c'è sciopero, se sei in una fascia garantita e quando riprende il servizio.</p>
<ul>
<li>Se il calendario non indica gli orari di un mezzo (per esempio «modalità territoriali»), lo diciamo: non li ricaviamo noi.</li>
<li>Le fasce lette nell'avviso di un'azienda valgono solo per lo sciopero di quell'avviso. Se in una città ci sono più aziende con fasce diverse, consideriamo garantito solo l'orario comune a tutte.</li>
<li>Se per un giorno non c'è nessuno sciopero, ti diciamo se ne possono ancora arrivare: per legge uno sciopero dei trasporti va annunciato almeno 10 giorni prima, e in alcuni periodi dell'anno (per treni e aerei, per esempio dal 18 dicembre al 7 gennaio) le regole del settore non permettono scioperi. Le fonti sono nella pagina <a href="/fonti/">Fonti</a>.</li>
</ul>
<p>«Garantito» vuol dire che il servizio deve esserci per legge o per le regole dell'azienda: non è una promessa sulle singole corse. Controlla sempre l'avviso dell'azienda.</p>
${ctx.storico ? `<h2>Lo storico</h2>
<p>Molti scioperi annunciati poi non si fanno. Per dirti quanti, abbiamo contato quelli del calendario del Ministero dal ${ctx.storico.primoAnno} a oggi, uno per uno, con l'esito scritto dal Ministero. Trovi i numeri per anno, città e azienda nella pagina <a href="/storico/">Quanti scioperi si fanno davvero</a>, e quelli che ti riguardano in ogni città, regione e pagina di sciopero.</p>
<ul>
<li><strong>Fatto</strong>: il Ministero lo segna come effettuato. Non dice quante persone hanno scioperato né quanti mezzi sono passati lo stesso.</li>
<li><strong>Ritirato</strong>: revocato, sospeso o rinviato. Il Ministero usa una parola sola per tutti e tre.</li>
<li>Sotto i 20 scioperi non diamo percentuali, perché basterebbe uno sciopero in più per cambiarle.</li>
</ul>
<p>Sono conti sul passato, non previsioni: finché nessuno lo revoca, uno sciopero è confermato.</p>
` : ''}<h2>Calendario sul telefono</h2>
<p>Dalla pagina <a href="/calendario/">Calendario</a> puoi iscriverti agli scioperi della tua città, della tua regione o di un settore. Il calendario si aggiorna da solo, anche con le revoche, ma con i tempi del tuo telefono: Google Calendar può metterci più di 12 ore. Per questo, il giorno prima di partire, controlla il sito.</p>
<h2>Assistente</h2>
<p>L'<a href="/assistente/">assistente</a> non usa intelligenza artificiale: riconosce date, città e settori e cerca negli stessi dati del sito. Funziona tutto sul tuo dispositivo e non manda la tua domanda a nessuno.</p>
<h2>Cosa non trovi qui</h2>
<p>Solo scioperi dei trasporti. Per scuola, sanità e altri uffici pubblici consulta il <a href="${CRUSCOTTO_PA}" rel="noopener">cruscotto degli scioperi della Funzione Pubblica</a>.</p>
<h2>I limiti</h2>
<p>Possono esserci ritardi o errori, nostri o della fonte. Le adesioni allo sciopero non sono prevedibili: anche durante uno sciopero molti mezzi possono circolare. Prima di partire, verifica sempre con la tua azienda di trasporto.</p>`,
  });
}

export function paginaFonti(ctx) {
  // Gli avvisi dei singoli scioperi spariscono presto: per quelli si linka la pagina stabile degli avvisi (linkFonte).
  const fonte = (v) => {
    if (v.origine === 'avviso' && v.avviso_del && v.pagina_scioperi_url) return `avviso per lo sciopero di ${e(dataLunga(v.avviso_del))} (<a href="${urlSicuro(linkFonte(v))}" rel="noopener">pagina degli avvisi dell'azienda</a>)`;
    if (v.fonte_url) return `<a href="${urlSicuro(v.fonte_url)}" rel="noopener">${e(v.fonte_titolo || 'fonte')}</a>`;
    return v.pagina_scioperi_url ? `<a href="${urlSicuro(v.pagina_scioperi_url)}" rel="noopener">avvisi dell'azienda</a>` : '';
  };
  const righe = TUTTE_FASCE.filter((v) => v.mostra !== false).map((v) => `<tr><td>${e(v.azienda)}${v.citta ? ` (${e(v.citta)})` : ''}</td><td>${v.fasce_testo ? e(testoFasce(v) || 'vedi citazione') : 'non trovate'}</td><td>${fonte(v)}</td><td>${e(v.verificato_il)}</td></tr>`).join('');
  return paginaTesto(ctx, {
    percorso: '/fonti/', titolo: 'Fonti dei dati',
    descrizione: 'Le fonti ufficiali usate dal sito: il calendario degli scioperi del Ministero dei Trasporti e le pagine delle aziende di trasporto per le fasce garantite.',
    corpo: `<h2>Scioperi</h2>
<p>Calendario degli scioperi del Ministero delle Infrastrutture e dei Trasporti, Osservatorio sui conflitti sindacali: <a href="${MIT_PAGINA}" rel="noopener">pagina del calendario</a>, letta ogni 30 minuti.</p>
<p>Seconda fonte, usata quando il calendario del Ministero non risponde o quando uno sciopero ne sparisce: <a href="${CGSSE_PAGINA}" rel="noopener">calendario degli scioperi della Commissione di garanzia</a> per l'attuazione della legge sullo sciopero nei servizi pubblici essenziali, letto con le stesse regole. Da lì prendiamo gli scioperi dei trasporti che il Ministero non ha e le revoche; nella pagina di ogni sciopero c'è il link alla sua scheda sul sito della Commissione.</p>
<p>Salvo diversa indicazione, i contenuti del sito del Ministero sono pubblicati con licenza Creative Commons Attribuzione 3.0 Italia (<a href="${MIT_NOTE_LEGALI}" rel="noopener">note legali del Ministero</a>). Il sito della Commissione non indica una licenza: per il Codice dell'amministrazione digitale (articolo 52, comma 2) i dati che le amministrazioni e le autorità indipendenti pubblicano senza una licenza espressa sono dati di tipo aperto. Citiamo sempre la fonte. Abbiamo rielaborato i dati: testo reso più leggibile, orari riconosciuti quando sono scritti in modo chiaro, stato dedotto quando nessuno lo scrive (per esempio «revocato» se uno sciopero sparisce dal calendario prima di iniziare e non torna entro un giorno). Non usiamo loghi o stemmi istituzionali.</p>
${ctx.storico ? `<h2>Scioperi passati</h2>
<p>I numeri dello <a href="/storico/">storico</a> vengono dagli stessi due calendari. Quello del Ministero dice com'è finito ogni sciopero dal ${ctx.storico.primoAnno}. Quello della Commissione di garanzia dice in che giorno è arrivata la revoca, e lo usiamo dal ${ctx.storico.revocheDal.slice(0, 4)}. Li rileggiamo ogni giorno; i due file che ne ricaviamo si scaricano dalla pagina dello storico.</p>
` : ''}<h2>Fasce garantite</h2>
<p>Lette sui siti ufficiali delle aziende e della Commissione di garanzia. Le citazioni sono testuali.</p>
<div class="tabella-scorre"><table class="tabella"><thead><tr><th scope="col">Azienda</th><th scope="col">Fasce</th><th scope="col">Fonte</th><th scope="col">Verificato il</th></tr></thead><tbody>${righe}</tbody></table></div>
<h2>Preavviso e periodi senza scioperi</h2>
<p>Preavviso di almeno 10 giorni per gli scioperi nei servizi pubblici essenziali: <a href="${LINK_LEGGE_146}" rel="noopener">legge 12 giugno 1990, n. 146</a>, articolo 2, comma 5 (con le eccezioni del comma 7).</p>
<ul>${FRANCHIGIE.map((f) => `<li>${e(f.settori.map((x) => ({ treni: 'Treni', aerei: 'Aerei' })[x] || x).join(', '))}: <a href="${urlSicuro(f.fonte_url)}" rel="noopener">${e(f.fonte_titolo)}</a>, verificato il ${e(dataLunga(f.verificato_il).replace(/^\S+ /, ''))}. <span class="fonte">«${e(f.citazione)}».</span></li>`).join('')}</ul>
<p>Per bus, tram e metro non abbiamo trovato il testo ufficiale dei periodi senza scioperi: per questi mezzi vale solo il preavviso.</p>
<h2>Diritti dei passeggeri</h2>
<p><a href="${LINK_UE_DIRITTI_AEREI}" rel="noopener">Diritti dei passeggeri aerei sul sito dell'Unione europea</a>.</p>`,
  });
}

export function paginaPrivacy(ctx) {
  const t = ctx.sito.titolare;
  return paginaTesto(ctx, {
    // Fuori da Google, dalla sitemap e dagli archivi del web: è l'unica pagina con il nome del titolare, in fondo e in piccolo.
    percorso: '/privacy/', titolo: 'Privacy', robots: 'noindex, noarchive',
    descrizione: `Come ${ctx.sito.nome} tratta i dati: nessun cookie, nessun tracciamento, nessun dato personale raccolto.`,
    corpo: `<p class="avviso avviso-ok"><strong>In breve:</strong> non usiamo cookie, non tracciamo chi visita il sito e non raccogliamo dati personali. Non ci sono moduli, iscrizioni o account.</p>
<h2>Se ci scrivi</h2>
<p>Se ci mandi un'email, usiamo il tuo indirizzo e il messaggio solo per risponderti.${t.email.toLowerCase().endsWith('@' + ctx.sito.dominio) ? ' Le email per questo indirizzo passano dal servizio di inoltro di Cloudflare (Email Routing), che le consegna alla casella del titolare.' : ''}</p>
<h2>Cosa resta sul tuo dispositivo</h2>
<p>Se scegli una città, un mezzo di trasporto o il tema chiaro o scuro, la scelta viene salvata solo nella memoria del tuo browser (localStorage). Non la riceviamo e puoi cancellarla in qualsiasi momento dalle impostazioni del browser. Anche le domande all'assistente e il controllo «Posso partire?» restano sul tuo dispositivo: giorno, ora e mezzo non ci vengono inviati.</p>
<h2>Hosting</h2>
<p>Il sito è ospitato da Cloudflare, che per consegnare le pagine e proteggerle dagli attacchi tratta dati tecnici come l'indirizzo IP, in qualità di responsabile del trattamento. Noi non usiamo questi dati per profilare nessuno.${ctx.sito.statisticheCloudflare ? ' Usiamo Cloudflare Web Analytics per contare le visite in forma aggregata, senza cookie e senza identificare le persone.' : ' Non usiamo statistiche di visita.'}</p>
<h2>Link esterni</h2>
<p>Quando apri un link verso altri siti (per esempio WhatsApp, Google Calendar, le aziende di trasporto o i siti partner), valgono le regole di privacy di quei siti. I link di affiliazione sono segnalati: se li usi, il sito partner può usare i suoi cookie per riconoscere che arrivi da qui.</p>
<h2>I tuoi diritti</h2>
<p>Per qualsiasi domanda sui dati personali scrivi a ${e(t.email)}. Puoi anche rivolgerti al Garante per la protezione dei dati personali.</p>
<section class="gestione" id="gestione" aria-labelledby="gestione-titolo">
<h2 id="gestione-titolo">Gestione del sito</h2>
<p>Titolare del trattamento e gestore del sito: ${e(t.nome)}${t.partitaIva ? `, partita IVA ${e(t.partitaIva)}` : ''}${t.indirizzo ? `, ${e(t.indirizzo)}` : ''}. Contatto: ${e(t.email)}.</p>
</section>
<p class="nota">Ultimo aggiornamento di questa pagina: ${e(dataLunga(ctx.oggi).replace(/^\S+ /, ''))}.</p>`,
  });
}

export function paginaNoteLegali(ctx) {
  const t = ctx.sito.titolare;
  return paginaTesto(ctx, {
    percorso: '/note-legali/', titolo: 'Note legali',
    descrizione: `Note legali di ${ctx.sito.nome}: fonti dei dati, limiti di responsabilità e link di affiliazione.`,
    corpo: `<h2>Chi gestisce il sito</h2>
<p>${e(ctx.sito.nome)} è gestito dal titolare indicato in fondo alla pagina <a href="/privacy/#gestione">Privacy</a>${t.partitaIva ? `, partita IVA ${e(t.partitaIva)}` : ''}${t.indirizzo ? `, ${e(t.indirizzo)}` : ''}. Contatto: ${e(t.email)}.</p>
<h2>Non siamo un sito ufficiale</h2>
<p>Il sito è indipendente: non è affiliato né collegato al Ministero delle Infrastrutture e dei Trasporti, alla Commissione di garanzia per l'attuazione della legge sullo sciopero nei servizi pubblici essenziali, né alle aziende di trasporto. Usiamo le informazioni che questi enti e queste aziende pubblicano per tutti, ma nessuno di loro gestisce il sito, lo approva o ne controlla i contenuti.</p>
<h2>Da dove vengono i dati</h2>
<p>Gli scioperi vengono dal <a href="${MIT_PAGINA}" rel="noopener">calendario ufficiale degli scioperi del Ministero delle Infrastrutture e dei Trasporti</a>, pubblicato con licenza Creative Commons Attribuzione 3.0 Italia, e, quando quello non risponde, dal <a href="${CGSSE_PAGINA}" rel="noopener">calendario degli scioperi della Commissione di garanzia</a>. Le fasce garantite vengono dai siti ufficiali delle aziende, indicati nella pagina <a href="/fonti/">Fonti</a>.</p>
<h2>Le informazioni possono cambiare</h2>
<p>Gli scioperi possono essere revocati, rinviati o modificati fino all'ultimo momento, e i dati possono contenere errori o arrivare in ritardo. Le informazioni del sito sono fornite così come sono, a solo scopo informativo. <strong>Prima di partire verifica sempre con la tua azienda di trasporto.</strong> Nei limiti di legge, il gestore non risponde di danni derivanti dall'uso delle informazioni del sito.</p>
<h2>Link di affiliazione</h2>
<p>Alcuni link verso servizi di terzi (per esempio per verificare un rimborso aereo o per viaggiare con altri mezzi) sono link di affiliazione: se li usi, il sito può ricevere una commissione, senza costi in più per te. Sono sempre segnalati come tali e non cambiano le informazioni sugli scioperi. Nessuno può garantirti un rimborso: dipende dal tuo caso.</p>
<h2>Contenuti del sito</h2>
<p>I testi originali del sito sono del titolare. Se riprendi i dati degli scioperi, cita la fonte ufficiale: il Ministero delle Infrastrutture e dei Trasporti.</p>`,
  });
}

export function paginaContatti(ctx) {
  return paginaTesto(ctx, {
    percorso: '/contatti/', titolo: 'Contatti',
    descrizione: `Come contattare ${ctx.sito.nome} per segnalare un errore o fare una domanda.`,
    corpo: `<p>Hai trovato un errore o hai un suggerimento? Scrivici: <strong>${e(ctx.sito.titolare.email)}</strong>.</p>
<p>Non siamo l'azienda di trasporto e non possiamo rispondere su biglietti, rimborsi o orari dei mezzi: per questo contatta direttamente la tua azienda.</p>
<p>Per segnalazioni di sicurezza: <a href="/.well-known/security.txt">security.txt</a>.</p>`,
  });
}

export function paginaStato(ctx) {
  const st = ctx.stato;
  const riga = (k, v, attr = '') => `<tr><th scope="row">${e(k)}</th><td${attr}>${v}</td></tr>`;
  const tempo = (iso, extra = '') => (iso ? `<time datetime="${e(iso)}" data-relativo${extra}>${e(dataOraRoma(iso))}</time>` : 'mai');
  const fonte = st.fonte_guasta_dal
    ? `<p class="avviso avviso-errore">La fonte ufficiale non risponde, o manda dati anomali, dal ${tempo(st.fonte_guasta_dal)}. Il sito mostra i dati dell'ultima verifica riuscita e li aggiornerà appena la fonte tornerà a funzionare.</p>`
    : (st.fonte_attiva === 'cgsse'
      ? `<p class="avviso avviso-attenzione">Il calendario del Ministero non risponde${st.fonte_principale_guasta_dal ? ` dal ${tempo(st.fonte_principale_guasta_dal)}` : ''}. Nel frattempo leggiamo il <a href="${CGSSE_PAGINA}" rel="noopener">calendario degli scioperi della Commissione di garanzia</a>, che funziona: gli scioperi già noti restano, quelli nuovi e le revoche arrivano da lì.</p>`
      : '<p class="avviso avviso-ok">La fonte ufficiale funziona regolarmente.</p>');
  // Pagina tecnica, collegata da ogni pagina e diversa a ogni controllo: fuori dagli indici dei motori (Bing chiede di
  // togliere le pagine di poco valore, che consumano la scansione). Chi la cerca la trova dal piè di pagina.
  return paginaTesto(ctx, {
    noindex: true,
    percorso: '/stato/', titolo: 'Stato degli aggiornamenti',
    descrizione: 'Quando abbiamo controllato per l\'ultima volta il calendario ufficiale degli scioperi e se la fonte funziona.',
    corpo: `<div id="stato-fonte">${fonte}</div>
<table class="tabella tabella-pila" id="tabella-stato"><tbody>
${riga('Ultimo controllo riuscito della fonte', tempo(st.ultima_verifica_riuscita, ' data-controllo'), ' data-campo="ultima_verifica_riuscita"')}
${riga('Ultima modifica dei dati', tempo(st.ultima_modifica_dati), ' data-campo="ultima_modifica_dati"')}
${riga('Ultima pubblicazione del sito', tempo(st.ultima_pubblicazione), ' data-campo="ultima_pubblicazione"')}
${riga('Fonte letta all\'ultimo controllo', st.fonte_attiva === 'cgsse' ? 'calendario della Commissione di garanzia (il Ministero non risponde)' : 'calendario del Ministero')}
${riga('Data di aggiornamento indicata dal Ministero', e(st.fonte_aggiornata_al || 'non indicata'))}
${riga(st.fonte_attiva === 'cgsse' ? 'Scioperi dei trasporti in programma nel calendario della Commissione' : 'Scioperi in programma nel calendario ufficiale', e(st.scioperi_nel_feed ?? 'non disponibile'))}
${st.ultimo_errore ? riga('Ultimo problema', `${tempo(st.ultimo_errore.quando)}: ${e(st.ultimo_errore.messaggio)}.${st.ultimo_errore.risolto_il ? ` Risolto: ${tempo(st.ultimo_errore.risolto_il)}.` : ''}`) : ''}
</tbody></table>
<h2>Come lavoriamo</h2>
<p>Il calendario ufficiale viene controllato ogni 30 minuti e l'ora dell'ultimo controllo si aggiorna a ogni giro. Se il calendario del Ministero non risponde, si legge quello della Commissione di garanzia. Il sito viene ripubblicato quando i dati cambiano, ogni giorno dopo la mezzanotte e comunque almeno ogni 6 ore. Se la fonte si guasta, non pubblichiamo dati nuovi finché non torna a funzionare, e il gestore riceve un avviso.</p>
<p>Se il controllo è fermo da più di ${e(ctx.sito.oreAvvisoDatiVecchi)} ore, in alto nelle pagine compare un avviso.</p>`,
  });
}

export function pagina404(ctx) {
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso: '/404.html', tipoPagina: '404', noindex: true,
    // La 404 può essere servita sotto /widget/, dove le intestazioni non portano la CSP: questa la sostituisce.
    cspMeta: "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    titolo: 'Pagina non trovata', descrizione: 'La pagina che cerchi non esiste o è stata tolta: torna agli scioperi di oggi e domani oppure cerca la tua città.',
    corpo: `<h1>Pagina non trovata</h1>
<p>La pagina che cerchi non esiste o è stata tolta. Gli scioperi conclusi da più di due mesi vengono rimossi.</p>
<p><a class="btn" href="/">Vai agli scioperi di oggi e domani</a></p>
<p><a href="/citta/">Cerca la tua città</a> · <a href="/assistente/">Chiedi all'assistente</a></p>`,
  });
}

// ---------- Scioperi mese per mese (vedi scripts/lib/mesi.mjs) ----------

const mesiPerContesto = new WeakMap();
/** I mesi con una pagina per questo contesto (calcolati una volta sola). */
function mesiDi(ctx) {
  if (!mesiPerContesto.has(ctx)) mesiPerContesto.set(ctx, mesiDelSito(ctx.compatti, ctx.oggi));
  return mesiPerContesto.get(ctx);
}

/** Il riassunto del mese, con le fonti ufficiali delle franchigie se ce ne sono. */
function htmlRiassuntoMese(frasi, franchigie) {
  const fonti = [...new Map(franchigie.flatMap((f) => f.fonti).map((x) => [x.url, x])).values()];
  return `<section class="riquadro mese-breve" aria-labelledby="breve-titolo">
<h2 id="breve-titolo">Il mese in breve</h2>
<ul>${frasi.map((f) => `<li>${e(f)}</li>`).join('')}</ul>${fonti.length ? `
<p class="nota">Periodi di franchigia: ${fonti.map((x) => `<a href="${urlSicuro(x.url)}" rel="noopener">${e(x.titolo)}</a>`).join(', ')}.</p>` : ''}
</section>`;
}

/**
 * La pagina di un mese: il riassunto scritto dai dati e tutti gli scioperi giorno per giorno, con le righe uguali raccolte
 * (gruppiBrevi). mesi: { indicizzati, passato } di mesiDelSito, per i link al mese prima e dopo.
 */
export function paginaMese(ctx, mese, mesi) {
  const nome = nomeMese(mese);
  const lista = scioperiDelMese(ctx.compatti, mese);
  const franchigie = franchigieDelMese(FRANCHIGIE, mese);
  const frasi = riassuntoMese(lista, mese, ctx.oggi, franchigie);
  const perGiorno = new Map();
  for (const s of lista) {
    const g = giornoNelMese(s, mese);
    if (!perGiorno.has(g)) perGiorno.set(g, []);
    perGiorno.get(g).push(s);
  }
  const giorni = [...perGiorno.keys()].sort().map((g) => {
    // Lo stesso sciopero proclamato più volte (sindacati diversi) è una riga sola, come nelle schede.
    const voci = gruppiBrevi(raggruppa(perGiorno.get(g)).map((s) => voceBreveModello(s, ctx.oggi, { giorno: g })));
    return `<h3 class="mese-giorno" id="${e(ancoraGiorno(g))}">${e(maiuscolaIniziale(dataMedia(g)))}</h3>
<ul class="elenco-brevi">${voci.map((x) => (x.voce ? htmlVoceBreve(x.voce) : htmlGruppoBrevi(x.gruppo))).join('')}</ul>`;
  }).join('\n');
  const tutti = [mesi.passato, ...mesi.indicizzati];
  const i = tutti.indexOf(mese);
  const prima = i > 0 ? tutti[i - 1] : null;
  const dopo = i >= 0 && i < tutti.length - 1 ? tutti[i + 1] : null;
  const vicini = prima || dopo ? `<ul class="link-sotto mesi-vicini">${prima ? `<li><a href="/scioperi/${e(slugMese(prima))}/">Scioperi di ${e(nomeMese(prima))}</a></li>` : ''}${dopo ? `<li><a href="/scioperi/${e(slugMese(dopo))}/">Scioperi di ${e(nomeMese(dopo))}</a></li>` : ''}<li><a href="/scioperi/">Tutti i mesi</a></li></ul>` : '';
  const briciole = [['Home', '/'], ['Scioperi per mese', '/scioperi/'], [maiuscolaIniziale(nome), null]];
  const corpo = `${htmlBriciole(briciole)}
<h1>Scioperi di ${e(nome)}</h1>
<p class="sotto">Treni, aerei, bus e metro: tutti gli scioperi dei trasporti del mese, giorno per giorno, dal calendario ufficiale del Ministero. Revoche e rinvii compresi.</p>
${aggiornatoTesto(ctx) ? `<p class="aggiornato">${aggiornatoTesto(ctx)}</p>` : ''}
${htmlRiassuntoMese(frasi, franchigie)}
<section class="mese-giorni" aria-labelledby="giorni-titolo">
<h2 id="giorni-titolo">Giorno per giorno</h2>
${giorni || `<p class="nessuno">Per ora nessuno sciopero in calendario a ${e(nome)}.</p>`}
</section>
${vicini}
${htmlIscrizioneBreve(ctx, 'italia', 'Tutti gli scioperi dei trasporti nel tuo calendario: compaiono da soli e si aggiornano se vengono revocati. Puoi anche scegliere solo la tua città.')}
${htmlPubblicita(ctx.aff)}`;
  const percorso = `/scioperi/${slugMese(mese)}/`;
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso, tipoPagina: 'mese', corpo,
    titolo: `Scioperi ${nome}: treni, aerei, bus e metro`,
    titoliBrevi: [`Scioperi ${nome}: treni, aerei e bus`, `Scioperi di ${nome}`],
    descrizione: descrizioneMese(lista, mese),
    noindex: !mesi.indicizzati.includes(mese),
    jsonLd: { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: briciole.map(([n, url], k) => ({ '@type': 'ListItem', position: k + 1, name: n, item: `${ctx.sito.urlBase}${url || percorso}` })) },
  });
}

/** L'elenco dei mesi: un pulsante per mese, con il numero di scioperi attivi. */
export function paginaMesi(ctx, mesi) {
  const voci = mesi.indicizzati.map((m) => {
    const n = scioperiDelMese(ctx.compatti, m).filter((s) => s.stato === 'confermato' || (s.stato === 'differito' && !s.differito_a)).length;
    return `<li><a href="/scioperi/${e(slugMese(m))}/">${e(maiuscolaIniziale(nomeMese(m)))} <span class="conta">${e(n === 0 ? 'nessuno sciopero' : (n === 1 ? '1 sciopero' : `${n} scioperi`))}</span></a></li>`;
  }).join('');
  const briciole = [['Home', '/'], ['Scioperi per mese', null]];
  const corpo = `${htmlBriciole(briciole)}
<h1>Scioperi dei trasporti mese per mese</h1>
<p class="sotto">Per ogni mese, tutti gli scioperi di treni, aerei, bus e metro in Italia, giorno per giorno, con le revoche e i periodi senza scioperi. Dai dati ufficiali del Ministero, controllati ogni 30 minuti.</p>
<ul class="griglia-link mesi">${voci}</ul>
<p><a href="/scioperi/${e(slugMese(mesi.passato))}/">Il mese scorso: ${e(nomeMese(mesi.passato))}</a></p>
${htmlIscrizioneBreve(ctx, 'italia', 'Tutti gli scioperi dei trasporti nel tuo calendario: compaiono da soli e si aggiornano se vengono revocati.')}`;
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso: '/scioperi/', tipoPagina: 'elenco', corpo,
    titolo: 'Scioperi dei trasporti mese per mese',
    descrizione: `Scioperi di treni, aerei, bus e metro mese per mese: ${mesi.indicizzati.map(nomeMese).join(', ')}. Giorno per giorno, dai dati ufficiali del Ministero.`,
    jsonLd: { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: briciole.map(([n, url], k) => ({ '@type': 'ListItem', position: k + 1, name: n, item: `${ctx.sito.urlBase}${url || '/scioperi/'}` })) },
  });
}
