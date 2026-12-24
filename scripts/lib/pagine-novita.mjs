// La pagina /novita/ (scioperi revocati, rinviati e nuovi degli ultimi 30 giorni), il riquadro in home e il feed Atom
// (/novita.xml) per chi usa un lettore di notizie. I conti sono in novita.mjs.
import { novitaVisibili, novitaInHome, chiaveNovita, ultimaNovita, TIPI_NOVITA, GIORNI_NOVITA } from './novita.mjs';
import { pagina, e } from './html.mjs';
import { htmlSchede, htmlBriciole, maiuscolaIniziale } from './pagine.mjs';
import { quandoBreve } from './presenta.mjs';
import { dataMedia, dataBreve, aggiungiGiorni } from './date.mjs';
import { accorcia, statoMostrato, STATI } from '../../src/js/schede.mjs';

export const FEED_NOVITA = '/novita.xml';
/** Quante novità nel feed. */
const NEL_FEED = 60;

const novitaPerContesto = new WeakMap();

/**
 * Le novità di questa build, con lo sciopero compatto. Le copie identiche per chi viaggia (stesso sciopero proclamato da
 * sindacati diversi) sono una riga sola, quella della pagina principale, se la novità è la stessa nello stesso giorno.
 */
export function novitaDelContesto(ctx) {
  if (!novitaPerContesto.has(ctx)) {
    const tutte = novitaVisibili(ctx.archivio, ctx.oggi, ctx.compattiPerId);
    const presenti = new Set(tutte.map(chiaveNovita));
    novitaPerContesto.set(ctx, tutte.filter((n) => { const altro = ctx.canonici.get(n.sciopero.slug); return !altro || !presenti.has(chiaveNovita({ ...n, sciopero: { slug: altro } })); }));
  }
  return novitaPerContesto.get(ctx);
}

/** La data dello sciopero. Il numero resta attaccato al mese anche quando la riga va a capo («martedì / 2 febbraio»). */
const quandoSciopero = (s) => (s.inizio === s.fine ? dataMedia(s.inizio) : quandoBreve(s, false)).replace(/(\d) (?=[a-z])/g, `$1${String.fromCharCode(160)}`);

/** La riga sotto il titolo: chi sciopera, e per una revoca o un rinvio da dove lo sappiamo o la nuova data. */
function dettagliNovita(n) {
  const { sciopero: s, c } = n;
  const pezzi = [accorcia(c.chi, 70)];
  if (n.tipo === 'nuovo' || n.tipo === 'orari' || n.tipo === 'ripristinato' || n.tipo === 'corretto') pezzi.push(c.orario);
  if (n.tipo === 'corretto') pezzi.push('da noi risultava revocato per errore');
  if (n.tipo === 'rinviato') pezzi.push(c.differito_a_data ? `nuova data ${dataMedia(c.differito_a_data)}` : (s.inizio_precedente ? `prima era ${dataMedia(s.inizio_precedente)}` : null));
  // La fonte scritta nello sciopero è quella della revoca di adesso: se poi è tornato in programma non si sa più quale fosse.
  if (n.tipo === 'revocato' && !n.tornato) pezzi.push(s.revoca_esplicita === 'mit' ? 'lo scrive il Ministero' : (s.revoca_esplicita ? 'lo scrive la Commissione di garanzia' : 'non è più nel calendario ufficiale'));
  return pezzi.filter(Boolean).join(', ').replace('…, ', '… ');
}

/** Una novità. etichetta: 'tipo' (che cosa è successo) o 'stato' (com'è adesso, solo se non è più confermato). */
function rigaNovita(ctx, n, etichetta) {
  const stato = statoMostrato(n.c, ctx.oggi);
  const pill = etichetta === 'tipo' ? TIPI_NOVITA[n.tipo] : (stato === 'confermato' ? null : STATI[stato]);
  // Revocato quel giorno, ma poi tornato in programma: senza questa parola la riga direbbe il falso.
  const poi = etichetta === 'tipo' && n.tornato ? ' <strong>Poi è tornato in programma.</strong>' : '';
  return `<li><span class="es-data">${e(quandoSciopero(n.sciopero))}</span><span class="es-chi"><a href="/sciopero/${e(n.sciopero.slug)}/">${e(n.c.titolo)}</a> <small>${e(dettagliNovita(n))}${poi ? `.${poi}` : ''}</small></span>${pill ? `<span class="pill pill-stato ${e(pill.classe)}">${e(pill.testo)}</span>` : ''}</li>`;
}

function perGiorno(ctx, novita, etichetta) {
  return [...Map.groupBy(novita, (n) => n.giorno)].map(([giorno, righe]) => `<section class="giorno-novita">
<h3><time datetime="${e(giorno)}">${e(maiuscolaIniziale(dataMedia(giorno)))}</time></h3>
<ul class="elenco-esiti tocca">${righe.map((n) => rigaNovita(ctx, n, etichetta)).join('')}</ul>
</section>`).join('\n');
}

const quanti = (n, uno, molti) => (n === 1 ? `1 ${uno}` : `${n} ${molti}`);

/** «In 30 giorni: 41 scioperi nuovi, 9 revocati, 3 rinviati e 2 con gli orari cambiati.» Solo le voci che ci sono. */
export function riassuntoNovita(novita) {
  const n = (...tipi) => novita.filter((x) => tipi.includes(x.tipo)).length;
  const voci = [[n('nuovo'), 'sciopero nuovo', 'scioperi nuovi'], [n('revocato', 'tolto'), 'revocato', 'revocati'], [n('rinviato'), 'rinviato', 'rinviati'], [n('ripristinato'), 'tornato in programma', 'tornati in programma'], [n('corretto'), 'nostra correzione', 'nostre correzioni'], [n('orari'), 'con gli orari cambiati', 'con gli orari cambiati']]
    .filter(([k]) => k).map(([k, uno, molti]) => quanti(k, uno, molti));
  if (!voci.length) return '';
  return voci.length === 1 ? voci[0] : `${voci.slice(0, -1).join(', ')} e ${voci[voci.length - 1]}`;
}

export function paginaNovita(ctx) {
  const novita = novitaDelContesto(ctx);
  const ancora = (n) => n.c.a >= ctx.oggi;
  const usciti = novita.filter((n) => ['revocato', 'tolto', 'rinviato', 'ripristinato', 'corretto'].includes(n.tipo));
  const tuttiNuovi = novita.filter((n) => n.tipo === 'nuovo'), nuovi = tuttiNuovi.filter(ancora);
  const orari = novita.filter((n) => n.tipo === 'orari' && ancora(n));
  const riassunto = riassuntoNovita([...usciti, ...tuttiNuovi, ...orari]);
  const dal = aggiungiGiorni(ctx.oggi, -GIORNI_NOVITA);
  const schede = [
    ['revocati', 'Revocati', usciti.length && `<h2>Revocati e rinviati</h2>\n<p>In grande il giorno in cui lo abbiamo saputo; in ogni riga, in piccolo, la data dello sciopero.</p>\n${perGiorno(ctx, usciti, 'tipo')}`],
    ['nuovi', 'Nuovi', nuovi.length && `<h2>Annunciati da poco</h2>\n<p>${tuttiNuovi.length === nuovi.length ? 'Gli scioperi comparsi nei calendari ufficiali.' : `Dei ${tuttiNuovi.length} comparsi nei calendari ufficiali, i ${nuovi.length} che devono ancora finire.`}</p>\n${perGiorno(ctx, nuovi, 'stato')}`],
    ['orari', 'Orari', orari.length && `<h2>Orari cambiati</h2>\n<p>È cambiato il testo ufficiale che dice quando si sciopera. Tocca una riga per gli orari di adesso.</p>\n${perGiorno(ctx, orari, 'stato')}`],
  ];
  const briciole = [['Home', '/'], ['Novità', null]];
  const corpo = `${htmlBriciole(briciole)}
<h1>Scioperi revocati, rinviati e nuovi</h1>
<p class="sotto">I calendari ufficiali dicono com'è adesso, non che cosa è cambiato. Noi li leggiamo ogni 30 minuti e ne teniamo nota.</p>
<p>${riassunto ? `<strong>Dal ${e(dataBreve(dal))} a oggi: ${e(riassunto)}.</strong>` : `Dal ${e(dataBreve(dal))} a oggi non è cambiato niente.`}</p>
${htmlSchede(schede)}
<section class="riquadro" aria-labelledby="ricevi-titolo">
<h2 id="ricevi-titolo">Ricevi le novità</h2>
<p>Con il calendario della tua città gli scioperi nuovi compaiono da soli sul telefono, e quelli revocati spariscono o cambiano titolo. Se usi un lettore di notizie, c'è anche il feed.</p>
<div class="bottoni">
<a class="btn" href="/calendario/">Scegli il calendario</a>
<a class="btn btn-secondario" href="${FEED_NOVITA}" type="application/atom+xml">Feed delle novità</a>
</div>
</section>
<p class="nota">«Revocato» vuol dire che una fonte ufficiale lo segna così, o che lo sciopero è sparito dal calendario prima del suo giorno: nella pagina di ogni sciopero c'è scritto quale dei due. Prima di partire verifica con la tua azienda di trasporto.</p>
${ctx.storico ? '<ul class="link-sotto"><li><a href="/storico/">Quanti scioperi si fanno davvero, dal 2014</a></li></ul>' : ''}`;
  const descrizione = `Gli scioperi dei trasporti revocati, rinviati e annunciati negli ultimi ${GIORNI_NOVITA} giorni, giorno per giorno, dai calendari ufficiali${riassunto ? `: ${riassunto}` : ''}.`;
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso: '/novita/', tipoPagina: 'novita', corpo, feed: FEED_NOVITA,
    titolo: 'Scioperi revocati, rinviati e nuovi: le novità',
    titoliBrevi: ['Scioperi revocati e nuovi'],
    descrizione,
    jsonLd: { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: briciole.map(([n, url], k) => ({ '@type': 'ListItem', position: k + 1, name: n, item: `${ctx.sito.urlBase}${url || '/novita/'}` })) },
  });
}

/** In home: le ultime novità sugli scioperi che devono ancora finire e toccano chi viaggia. */
export function htmlNovitaHome(ctx) {
  const ultime = novitaInHome(novitaDelContesto(ctx), ctx.oggi);
  if (!ultime.length) return '';
  return `<section class="riquadro novita-home" aria-labelledby="novita-titolo">
<h2 id="novita-titolo">Ultime novità</h2>
<ul class="elenco-esiti tocca">${ultime.map((n) => rigaNovita(ctx, n, 'tipo')).join('')}</ul>
<ul class="link-sotto"><li><a href="/novita/">Tutte le novità del mese</a></li></ul>
</section>`;
}

// ---------- feed Atom ----------

const xml = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Feed Atom (RFC 4287). Il codice di ogni voce non cambia mai: chi l'ha già letta non la rivede. */
export function feedNovita(ctx) {
  const base = ctx.sito.urlBase;
  const novita = novitaDelContesto(ctx);
  const recenti = [...novita].sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, NEL_FEED);
  const voce = (n) => `<entry>
<title>${xml(`${TIPI_NOVITA[n.tipo].testo}: ${n.c.titolo}, ${quandoBreve(n.sciopero)}`)}</title>
<id>tag:${xml(ctx.sito.dominio)},2026:novita/${xml(chiaveNovita(n))}</id>
<link rel="alternate" type="text/html" href="${xml(`${base}/sciopero/${n.sciopero.slug}/`)}"/>
<updated>${xml(n.quando)}</updated>
<summary>${xml(maiuscolaIniziale(`${dettagliNovita(n)}.${n.tornato ? ' Poi è tornato in programma.' : ''}`))}</summary>
</entry>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="it">
<title>${xml(`${ctx.sito.nome}: novità sugli scioperi dei trasporti`)}</title>
<subtitle>Scioperi revocati, rinviati e nuovi, dai calendari ufficiali</subtitle>
<id>${xml(`${base}/novita/`)}</id>
<link rel="alternate" type="text/html" href="${xml(`${base}/novita/`)}"/>
<link rel="self" type="application/atom+xml" href="${xml(`${base}${FEED_NOVITA}`)}"/>
<updated>${xml(ultimaNovita(novita) ?? `${ctx.oggi}T00:00:00Z`)}</updated>
<author><name>${xml(ctx.sito.nome)}</name></author>
${recenti.map(voce).join('\n')}
</feed>
`;
}
