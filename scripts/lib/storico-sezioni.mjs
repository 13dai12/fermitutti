// Le parti dello storico dentro le altre pagine: «Si farà davvero?» in ogni sciopero in programma, «Gli scioperi a Napoli
// dal 2014» in fondo a città, regioni e settori, i tre numeri della home. I numeri vengono da scripts/lib/storico.mjs.
// Regole dei testi:
// - si dice cosa è successo agli scioperi passati, mai cosa succederà a questo: non è una previsione;
// - «ritirati» vuol dire revocati, sospesi o rinviati, e la pagina lo spiega una volta;
// - sotto MINIMO_QUOTA casi si danno i numeri, non le percentuali;
// - «fatto» non dice quante persone hanno scioperato: nessuna di queste fonti lo sa.
// Se lo storico non c'è (ctx.storico vuoto) ogni funzione restituisce una stringa vuota e la pagina resta com'era.
import { e } from './html.mjs';
import { num, colonne, barraQuota, centoCartelli } from './grafici.mjs';
import {
  conta, contoAllaRovescia, revochePrimaDi, perAnno, perGiorno, perDurata, perAzienda, conAnticipo, aziendeDi, quota, MINIMO_QUOTA, MINIMO_CURVA, ANTICIPI_CORTI,
} from './storico.mjs';
import { leggibile } from './presenta.mjs';
import { infoSettore } from './normalizza.mjs';
import { cittaDaProvincia } from './luoghi.mjs';
import { AEROPORTI, aeroportiNominati, aeroportoDi } from './aeroporti.mjs';
import { aggiungiGiorni, differenzaGiorni, dataBreve, dataMedia, NOMI_GIORNI, NOMI_MESI } from './date.mjs';
import { aCitta } from '../../src/js/risposta.mjs';

/** Le tappe mostrate nella pagina di uno sciopero: poche, quelle che servono per decidere quando ricontrollare. */
export const TAPPE_SCIOPERO = [null, 10, 5, 1];
/** Quanti scioperi passati si elencano in fondo a una zona. */
const ULTIMI = 6;

// ---------- parole ----------

const conAnno = (iso) => `${dataBreve(iso)} ${iso.slice(0, 4)}`;
/** «5 gen»: la data corta per le fermate della linea. */
export const dataCorta = (iso) => `${+iso.slice(8)} ${NOMI_MESI[+iso.slice(5, 7) - 1].slice(0, 3)}`;
const uno = (n, singolare, plurale) => (n === 1 ? singolare : plurale);

/** «297 si sono fatti e 133 sono stati ritirati prima», anche con uno o nessuno. */
export function fraseEsiti({ fatti, ritirati }) {
  if (!ritirati) return fatti === 1 ? 'si è fatto' : 'si sono fatti tutti';
  if (!fatti) return ritirati === 1 ? 'è stato ritirato prima' : 'sono stati ritirati tutti prima del giorno';
  return `${num(fatti)} si ${uno(fatti, 'è fatto', 'sono fatti')} e ${num(ritirati)} ${uno(ritirati, 'è stato ritirato', 'sono stati ritirati')} prima`;
}

/** Il confronto con tutta Italia, a parole: chi legge non deve fare i conti. */
export function fraseConfronto(quotaZona, quotaItalia) {
  const d = quotaZona - quotaItalia;
  const come = Math.abs(d) <= 2 ? 'più o meno come' : (d <= -10 ? 'molti meno che' : (d < 0 ? 'meno che' : (d >= 10 ? 'molti più che' : 'più che')));
  return `${come} in tutta Italia, dove sono ${quotaItalia}`;
}

// ---------- la linea verso lo sciopero ----------

const NOME_TAPPA = (g) => (g === null ? 'annuncio' : (g === 1 ? 'il giorno prima' : `${g} giorni prima`));

/**
 * La linea verso il giorno dello sciopero: a ogni fermata, quanti scioperi su 100 si sono poi fatti tra quelli che a quel
 * punto erano ancora confermati. Con le date (sciopero) o senza (settore, storico). La fermata dove siamo oggi ha l'anello
 * di «voi siete qui», come nella linea dei giorni; il browser la sposta con la data del telefono (src/js/ui-storico.mjs).
 */
export function lineaTappe(tappe, { inizio = null, annuncio = null, oggi = null } = {}) {
  const date = tappe.map((t) => (inizio ? (t.giorni === null ? annuncio : aggiungiGiorni(inizio, -t.giorni)) : null));
  const qui = oggi ? date.reduce((i, d, k) => ((d === null && k === 0) || (d && d <= oggi) ? k : i), 0) : -1;
  const fermate = tappe.map((t, i) => {
    const quando = date[i];
    const frase = t.giorni === null ? 'Appena annunciato' : `Ancora confermato ${quando ? `il ${dataBreve(quando)}, ` : ''}${NOME_TAPPA(t.giorni)}`;
    return `<li class="rv${i === qui ? ' qui' : ''}"${quando ? ` data-dal="${e(quando)}"` : ''}><span aria-hidden="true" class="rv-num">${t.quota === 100 ? 'tutti' : t.quota}</span><span aria-hidden="true" class="rv-segno"></span><span aria-hidden="true" class="rv-testo">${quando ? `<strong>${e(dataCorta(quando))}</strong> ` : ''}${e(NOME_TAPPA(t.giorni))}</span><span class="nascosto">${e(`${frase}: si ${t.quota === 100 ? 'sono fatti tutti' : `sono fatti ${t.quota} su 100`}.`)}</span></li>`;
  }).join('');
  const arrivo = `<li class="rv rv-arrivo"><span aria-hidden="true" class="rv-num"></span><span aria-hidden="true" class="rv-segno"></span><span class="rv-testo">${inizio ? `<strong>${e(dataCorta(inizio))}</strong> ` : ''}sciopero</span></li>`;
  return `<ol class="rovescia rovescia-${tappe.length + 1}">${fermate}${arrivo}</ol>`;
}

/** Il conto alla rovescia del settore, o di tutti i settori se i casi sono troppo pochi per fidarsi. */
export function rovesciaPer(storico, settore, tappe) {
  const suo = settore ? contoAllaRovescia(storico.revoche, settore, tappe) : null;
  if (suo && suo.casi >= MINIMO_CURVA) return { ...suo, settore, pochi: null };
  return { ...contoAllaRovescia(storico.revoche, null, tappe), settore: null, pochi: suo && settore ? suo.casi : null };
}

/** Come chiamare gli scioperi di un settore: «di bus, tram e metro», «dei treni», «generali». */
const diSettore = (slug, infoPerSlug) => (slug === 'generale' ? 'generali' : infoPerSlug.di);

// ---------- la pagina di uno sciopero ----------

/** Una riga con i precedenti: «EAV: 175 scioperi annunciati dal 2014. 114 si sono fatti e 61 sono stati ritirati prima.» */
function rigaPrecedenti(titolo, righe, primoAnno, { link = null, ultimo = false } = {}) {
  const k = conta(righe);
  if (k.annunciati < 3) return '';
  const u = ultimo ? righe[righe.length - 1] : null;
  const coda = k.annunciati >= MINIMO_QUOTA ? ` (${k.quotaRitirati} su 100)` : '';
  return `<li><strong>${e(titolo)}</strong>: ${num(k.annunciati)} scioperi annunciati dal ${primoAnno}; ${e(fraseEsiti(k))}${k.ritirati && k.fatti ? coda : ''}.${u ? ` L'ultimo, il ${e(conAnno(u.inizio))}, ${u.esito === 'fatto' ? 'si è fatto' : 'è stato ritirato'}.` : ''}${link ? ` <a href="${link.url}">${e(link.testo)}</a>` : ''}</li>`;
}

/** Gli scioperi in cui il testo ufficiale nomina un aeroporto, locali o segnati di tutta Italia. */
const dellAeroporto = (st, nome) => st.conEsito.filter((r) => r.aeroporti.includes(nome));
const TUTTI_GLI_AEROPORTI = { url: '/settore/aerei/#aeroporti', testo: 'Tutti gli aeroporti' };

/** I precedenti di chi sciopera (l'azienda, se il testo ufficiale la nomina) e del posto. Al massimo tre righe. */
function precedenti(ctx, s) {
  const st = ctx.storico;
  const voci = [];
  const settore = infoSettore(s.settore);
  const aeroporti = aeroportiNominati(s.categoria, s.settore_slug);
  const pochi = aeroporti.length > 0 && aeroporti.length <= 2;
  for (const nome of aziendeDi({ categoria: s.categoria, settore: s.settore_slug, regione: s.regione }, st.aziende).slice(0, pochi ? 1 : 2)) {
    const tutte = st.conEsito.filter((r) => r.aziende.includes(nome));
    // Un'azienda nazionale in uno sciopero locale: prima i precedenti della stessa regione, se bastano.
    const qui = s.zona_tipo === 'nazionale' ? [] : tutte.filter((r) => r.regione === s.regione);
    const usaQui = qui.length >= MINIMO_QUOTA && qui.length < tutte.length;
    voci.push(rigaPrecedenti(usaQui ? `${nome} in ${s.regione}` : nome, usaQui ? qui : tutte, st.primoAnno, { ultimo: true }));
  }
  const citta = s.zona_tipo === 'provincia' ? cittaDaProvincia(s.provincia) : null;
  if (pochi) aeroporti.forEach((a, i) => voci.push(rigaPrecedenti(`Aeroporto di ${a.nome}`, dellAeroporto(st, a.nome), st.primoAnno, { ultimo: true, link: i === aeroporti.length - 1 ? TUTTI_GLI_AEROPORTI : null })));
  else if (citta) voci.push(rigaPrecedenti(`Scioperi locali ${aCitta(citta.nome)}`, st.conEsito.filter((r) => r.citta === citta.slug), st.primoAnno, { link: { url: `/citta/${citta.slug}/#storico`, testo: 'Tutti i numeri' } }));
  else if (s.zona_tipo === 'nazionale') voci.push(rigaPrecedenti(s.settore_slug === 'generale' ? 'Scioperi generali nazionali' : `Scioperi nazionali ${settore.di}`, st.conEsito.filter((r) => r.zona === 'nazionale' && r.settore === s.settore_slug), st.primoAnno, { link: { url: `/settore/${settore.slug}/#storico`, testo: 'Tutti i numeri' } }));
  else {
    const slug = (ctx.REGIONI.find((r) => r.nome === s.regione) || {}).slug;
    voci.push(rigaPrecedenti(`${settore.titolo} in ${s.regione}`, st.conEsito.filter((r) => r.regione === s.regione && r.settore === s.settore_slug), st.primoAnno, { link: slug ? { url: `/regione/${slug}/#storico`, testo: 'Tutti i numeri' } : null }));
  }
  return voci.filter(Boolean);
}

/**
 * Uno sciopero annunciato con meno dei 10 giorni di legge: la linea parla di quelli annunciati per tempo, qui servono i numeri
 * di quelli come lui. null se l'anticipo è regolare, se non si sa o se i casi sono troppo pochi.
 */
function annuncioCorto(st, annuncio, inizio) {
  const giorni = annuncio ? differenzaGiorni(annuncio, inizio) : -1;
  const fascia = ANTICIPI_CORTI.find(([da, a]) => giorni >= da && giorni <= a);
  const k = fascia && conta(conAnticipo(st.conEsito, ...fascia));
  if (!k || k.annunciati < MINIMO_QUOTA) return null;
  const quando = ['il giorno stesso', 'il giorno prima'][giorni] ?? `${giorni} giorni prima`;
  const come = fascia[0] === 0 ? `al massimo ${fascia[1]} giorni prima` : `da ${fascia[0]} a ${fascia[1]} giorni prima`;
  return { frase: `È stato annunciato ${quando}. Per legge servono almeno 10 giorni, tranne in casi particolari come la protesta dopo un fatto grave. Su 100 scioperi annunciati ${come}, <strong>${k.quotaFatti} poi si sono fatti</strong>; gli altri sono stati ritirati prima (${num(k.annunciati)} casi dal ${st.primoAnno}). ${giorni > 1 ? 'Ricontrolla il giorno prima.' : 'Ricontrolla prima di uscire.'}` };
}

/**
 * «Si farà davvero?» nella pagina di uno sciopero ancora in programma: quanti scioperi come questo si sono poi fatti, quando
 * conviene ricontrollare e i precedenti dell'azienda e del posto. Vuoto se lo sciopero è revocato, rinviato, già cominciato
 * o se per il Ministero non riguarda i trasporti.
 */
export function htmlSiFara(ctx, s, stato) {
  const st = ctx.storico;
  const inizio = s.giorno_da && s.giorno_da < s.inizio ? s.giorno_da : s.inizio;
  if (!st || stato !== 'confermato' || inizio <= ctx.oggi || s.esclude_trasporti) return '';
  const annuncio = s.proclamazione && s.proclamazione <= ctx.oggi ? s.proclamazione : null;
  const corto = annuncioCorto(st, annuncio, s.inizio);
  const voci = precedenti(ctx, s);
  const elenco = voci.length ? `<h3>I precedenti</h3>\n<ul class="fara-precedenti">${voci.join('')}</ul>` : '';
  const testa = `<section class="riquadro fara" id="si-fara" data-inizio="${e(inizio)}" aria-labelledby="fara-titolo">\n<h2 id="fara-titolo">Si farà davvero?</h2>`;
  const avvertenza = 'È la storia degli scioperi passati, non una previsione su questo. «Ritirato» vuol dire revocato, sospeso o rinviato.';
  if (corto) {
    return `${testa}
<p>${corto.frase}</p>
${elenco}
<p class="nota">${avvertenza} I numeri vengono dal Ministero. <a href="/storico/">Quanti scioperi si fanno davvero</a></p>
</section>`;
  }
  // Le fermate prima dell'annuncio non esistono: uno sciopero annunciato 10 giorni prima parte dai 5.
  const tappe = TAPPE_SCIOPERO.filter((g) => g === null || !annuncio || aggiungiGiorni(inizio, -g) > annuncio);
  const c = rovesciaPer(st, s.settore_slug, tappe);
  const settore = infoSettore(s.settore);
  const chi = c.settore ? ` ${diSettore(c.settore, settore)}` : ' dei trasporti';
  const ricontrolla = aggiungiGiorni(inizio, -5);
  const giaArrivati = revochePrimaDi(st.revoche, 5, c.settore);
  const consiglio = ricontrolla > ctx.oggi && c.tappe.some((t) => t.giorni === 5)
    ? `<p class="fara-consiglio"><strong>Quando ricontrollare?</strong> ${e(dataMedia(ricontrolla)[0].toUpperCase() + dataMedia(ricontrolla).slice(1))}, cinque giorni prima: ${giaArrivati === 100 ? 'finora a quel punto i ritiri erano già arrivati tutti' : `di solito ${giaArrivati} ritiri su 100 a quel punto sono già arrivati`}.</p>` : '';
  return `${testa}
<p>Su 100 scioperi${e(chi)} annunciati, <strong>${c.tappe[0].quota} poi si sono fatti</strong>; gli altri sono stati ritirati prima. Più il giorno si avvicina, più è sicuro. Sulla linea: quanti si sono fatti, su 100, tra quelli ancora confermati a ogni data.</p>
${lineaTappe(c.tappe, { inizio, annuncio, oggi: ctx.oggi })}
${consiglio}
${elenco}
<p class="nota">${avvertenza} La linea viene dalla Commissione di garanzia: ${num(c.casi)} scioperi${c.settore ? '' : ' di tutti i trasporti'} dal ${st.revocheDal.slice(0, 4)}${c.pochi !== null ? ` (quelli ${e(settore.di)} sono solo ${c.pochi}, troppo pochi per una linea a parte)` : ''}. I precedenti vengono dal Ministero. <a href="/storico/">Quanti scioperi si fanno davvero</a></p>
</section>`;
}

// ---------- città, regioni e settori ----------

/** Le colonne anno per anno: fatti e ritirati. */
export function graficoAnni(ctx, righe, nome) {
  const st = ctx.storico;
  const anni = perAnno(righe, st.primoAnno, st.ultimoAnno);
  const massimo = Math.max(...anni.map((a) => a.annunciati));
  const primoMassimo = anni.findIndex((a) => a.annunciati === massimo);
  const incompleto = (a) => !st.anniInteri.includes(a.anno);
  return colonne(anni.map((a, i) => ({
    sotto: a.fatti, sopra: a.ritirati, nome: `’${String(a.anno).slice(2)}`,
    etichetta: i === primoMassimo || i === anni.length - 1 ? num(a.annunciati) : '',
    testo: `${a.anno}${incompleto(a) ? ' (finora)' : ''}: ${a.annunciati === 0 ? 'nessuno sciopero annunciato' : `${num(a.annunciati)} ${uno(a.annunciati, 'annunciato', 'annunciati')}, ${num(a.fatti)} ${uno(a.fatti, 'fatto', 'fatti')} e ${num(a.ritirati)} ${uno(a.ritirati, 'ritirato', 'ritirati')}`}.`,
  })), { nome, legenda: true });
}

/**
 * Tabella con una barra per riga. voci: [{ nome, url (facoltativo), annunciati, fatti, ritirati, quotaRitirati }]. L'ultima
 * colonna è vuota dove i casi sono troppo pochi per dire «su 100».
 */
export function tabellaQuote(voci, { prima, cerca = false, massimo = Math.max(...voci.map((v) => v.annunciati), 1) }) {
  const riga = (v) => `<tr${cerca ? ` data-nome="${e(v.nome)}"` : ''}><th scope="row"><span class="tq-nome">${v.url ? `<a href="${e(v.url)}">${e(v.nome)}</a>` : e(v.nome)}</span>${barraQuota(v.fatti, v.ritirati, massimo)}</th><td>${num(v.annunciati)}</td><td>${num(v.fatti)}</td><td>${v.annunciati >= MINIMO_QUOTA ? v.quotaRitirati : '<span class="pochi">pochi</span>'}</td></tr>`;
  return `<table class="tabella tabella-quote"${cerca ? ' id="tabella-aziende"' : ''}>
<thead><tr><th scope="col">${e(prima)}</th><th scope="col">Annunciati</th><th scope="col">Fatti</th><th scope="col">Ritirati su 100</th></tr></thead>
<tbody>${voci.map(riga).join('')}</tbody>
</table>`;
}

/** I cento cartelli con le due cifre sotto: è la risposta alla domanda della pagina, prima di ogni tabella. */
export function htmlCento(st) {
  const f = st.totale.quotaFatti, r = 100 - f;
  return `<figure class="cento-fig">
${centoCartelli(f)}
<figcaption><span class="ce-voce ce-fatti"><strong>${f}</strong> si sono fatti</span> <span class="ce-voce ce-ritirati"><strong>${r}</strong> ritirati prima del giorno</span></figcaption>
</figure>`;
}

/** «Personale EAV, linee vesuviane» in poche parole, tagliato a una parola intera. */
function chiPassato(r, massimo = 90) {
  const t = leggibile(r.categoria).replace(/^Personale (?=[A-Z0-9])/, '');
  return t.length <= massimo ? t : `${t.slice(0, massimo).replace(/\s+\S*$/, '').replace(/[\s,;:(–-]+$/, '')}…`;
}

/** Gli scioperi passati, dal più recente: chi, quando, com'è finita. Le proclamazioni uguali dello stesso giorno sono una riga. */
export function elencoPassati(righe, massimo) {
  const gruppi = new Map();
  for (const r of [...righe].reverse()) {
    const k = `${r.inizio}|${r.settore}|${r.aziende.length ? r.aziende.join('+') : r.categoria.replace(/\s+/g, ' ')}`;
    if (!gruppi.has(k)) { if (gruppi.size === massimo) break; gruppi.set(k, []); }
    gruppi.get(k).push(r);
  }
  return `<ul class="elenco-esiti">${[...gruppi.values()].map((g) => {
    const fatto = g.find((r) => r.esito === 'fatto');
    const r = fatto || g[0];
    const ore = r.ore ? `, ${r.ore === 1 ? '1 ora' : `${r.ore} ore`}` : '';
    return `<li><span class="es-data">${e(conAnno(r.inizio))}</span><span class="es-chi">${e(chiPassato(r))} <small>${e(infoSettore(r.nomeSettore).breve)}${e(ore)}${g.length > 1 ? `, ${g.length} proclamazioni` : ''}</small></span><span class="pill pill-stato ${fatto ? 'concluso' : 'revocato'}">${fatto ? 'Fatto' : 'Ritirato'}</span></li>`;
  }).join('')}</ul>`;
}

/** Due o tre cose che i numeri della zona dicono: l'anno con più scioperi, il giorno, la durata. */
function fattiDellaZona(ctx, righe) {
  const st = ctx.storico;
  const k = conta(righe);
  const anni = perAnno(righe, st.primoAnno, st.ultimoAnno);
  const max = Math.max(...anni.map((a) => a.fatti));
  const record = anni.filter((a) => a.fatti === max).map((a) => a.anno);
  const voci = [];
  const ora = anni[anni.length - 1];
  if (max > 0 && record.length <= 2) voci.push(`${record.length === 1 ? `L'anno con più scioperi fatti è il ${record[0]}: ${max}` : `Gli anni con più scioperi fatti sono il ${record.join(' e il ')}: ${max} ciascuno`}.${record.includes(ora.anno) || ora.annunciati === 0 ? '' : ` Nel ${ora.anno}, finora, ${ora.fatti === 0 ? 'nessuno' : num(ora.fatti)} su ${num(ora.annunciati)} ${uno(ora.annunciati, 'annunciato', 'annunciati')}.`}`);
  if (k.fatti >= MINIMO_QUOTA) {
    const g = perGiorno(righe).reduce((a, b) => (b.fatti > a.fatti ? b : a));
    voci.push(`Il giorno più frequente è ${g.giorno === 0 ? 'la' : 'il'} ${NOMI_GIORNI[g.giorno]}: ${g.quota} scioperi su 100.`);
    const [prima, seconda] = perDurata(righe).filter((d) => d.quota).sort((a, b) => b.fatti - a.fatti);
    if (prima) voci.push(`Quanto durano: ${prima.quota} su 100 ${prima.nome}${seconda ? `, ${seconda.quota} su 100 ${seconda.nome}` : ''}.`);
  }
  return voci.length ? `<ul class="storico-fatti">${voci.map((v) => `<li>${e(v)}</li>`).join('')}</ul>` : '';
}

/** La parte «dal 2014» in fondo a una pagina di zona. dove: «a Napoli», «in Campania», «dei treni». */
function sezioneZona(ctx, righe, { titolo, quali, dove, aziende = 8, dopo = '', ultimi = ULTIMI, vuoto, spiegazione, altro = '' }) {
  const st = ctx.storico;
  const k = conta(righe);
  const testa = `<section class="riquadro storico" id="storico" aria-labelledby="storico-titolo">\n<h2 id="storico-titolo">${e(titolo)}</h2>`;
  const link = '<a href="/storico/">Quanti scioperi si fanno davvero, in tutta Italia</a>';
  if (!k.annunciati) return `${testa}\n<p>${e(vuoto)} ${link}</p>\n</section>`;
  if (k.annunciati < MINIMO_QUOTA) {
    return `${testa}
<p>${uno(k.annunciati, `Dal ${st.primoAnno} il Ministero ha registrato un solo ${quali[0]}`, `Dal ${st.primoAnno} il Ministero ha registrato solo ${k.annunciati} ${quali[1]}`)} ${e(dove)}: ${e(fraseEsiti(k))}${k.annunciati > 1 ? '. Dal più recente' : ''}.</p>
${elencoPassati(righe, MINIMO_QUOTA)}
${dopo}
<p class="nota">${spiegazione} ${link}</p>
</section>`;
  }
  const nomi = perAzienda(righe, { massimo: aziende });
  return `${testa}
<p><strong>${num(k.annunciati)} ${quali[1]} annunciati: ${e(fraseEsiti(k))}.</strong> Vuol dire ${k.quotaRitirati} ritirati su 100, ${e(fraseConfronto(k.quotaRitirati, st.totale.quotaRitirati))}.${altro}</p>
${graficoAnni(ctx, righe, `${titolo}: anno per anno`)}
${fattiDellaZona(ctx, righe)}
${nomi.length > 1 ? `<h3>Le aziende</h3>\n${tabellaQuote(nomi, { prima: 'Azienda' })}` : ''}
${dopo}
<h3>Gli ultimi scioperi</h3>
${elencoPassati(righe, ultimi)}
<p class="nota">${spiegazione} ${link}</p>
</section>`;
}

const SPIEGAZIONE = 'Una riga per ogni proclamazione nel calendario del Ministero. «Ritirati»: revocati, sospesi o rinviati prima del giorno. «Fatti» non dice quanti hanno aderito.';

/** Gli aeroporti di una città: gli scioperi che li nominano, anche quelli segnati di tutta Italia (che nella parte sopra non ci sono). */
function aeroportiDellaCitta(st, c) {
  const righe = AEROPORTI.filter((a) => a.province[0] === c.provincia).map((a) => rigaPrecedenti(`Aeroporto di ${a.nome}`, dellAeroporto(st, a.nome), st.primoAnno, { ultimo: true })).filter(Boolean);
  if (!righe.length) return '';
  return `<h3>${righe.length === 1 ? "All'aeroporto" : 'Agli aeroporti'}</h3>\n<ul class="fara-precedenti">${righe.join('')}</ul>\n<p class="nota">Sono gli scioperi in cui il testo del Ministero nomina l'aeroporto, anche quando li segna di tutta Italia. <a href="${TUTTI_GLI_AEROPORTI.url}">${TUTTI_GLI_AEROPORTI.testo}</a></p>`;
}

export function htmlStoricoCitta(ctx, c) {
  if (!ctx.storico) return '';
  return sezioneZona(ctx, ctx.storico.conEsito.filter((r) => r.citta === c.slug), {
    dopo: aeroportiDellaCitta(ctx.storico, c),
    titolo: `Gli scioperi ${aCitta(c.nome)} dal ${ctx.storico.primoAnno}`, quali: ['sciopero locale', 'scioperi locali'], dove: aCitta(c.nome),
    vuoto: `Dal ${ctx.storico.primoAnno} il Ministero non ha registrato nessuno sciopero locale dei trasporti ${aCitta(c.nome)}: quelli che toccano la città sono regionali o nazionali.`,
    spiegazione: `Contiamo gli scioperi della sola provincia di ${e(c.nome)}: quelli di tutta la regione sono nella <a href="/regione/${e(regioneDi(ctx, c).slug)}/#storico">pagina ${e(c.regione)}</a>. ${SPIEGAZIONE}`,
  });
}
const regioneDi = (ctx, c) => ctx.REGIONI.find((r) => r.nome === c.regione);

/** «Forli'-Cesena» -> «Forlì-Cesena»: il Ministero scrive gli accenti con l'apostrofo. */
const nomeProvincia = (p) => p.replace(/i'(?=-|$)/, 'ì');

export function htmlStoricoRegione(ctx, r) {
  if (!ctx.storico) return '';
  const righe = ctx.storico.conEsito.filter((x) => x.regione === r.nome);
  const province = [...Map.groupBy(righe.filter((x) => x.provincia), (x) => x.provincia)].map(([p, l]) => {
    const c = cittaDaProvincia(p);
    return { nome: c ? c.nome : nomeProvincia(p), url: c ? `/citta/${c.slug}/#storico` : null, ...conta(l) };
  }).sort((a, b) => b.annunciati - a.annunciati || a.nome.localeCompare(b.nome, 'it'));
  const regionali = righe.filter((x) => !x.provincia).length;
  return sezioneZona(ctx, righe, {
    titolo: `Gli scioperi in ${r.nome} dal ${ctx.storico.primoAnno}`, quali: ['sciopero locale o regionale', 'scioperi locali e regionali'], dove: `in ${r.nome}`,
    dopo: province.length > 1 ? `<h3>Provincia per provincia</h3>\n${tabellaQuote(province, { prima: 'Provincia' })}${regionali ? `\n<p class="nota">Altri ${num(regionali)} riguardavano tutta la regione.</p>` : ''}` : '',
    vuoto: `Dal ${ctx.storico.primoAnno} il Ministero non ha registrato nessuno sciopero locale o regionale dei trasporti in ${r.nome}.`,
    spiegazione: SPIEGAZIONE,
  });
}

/** Per un settore: gli scioperi nazionali, regionali e locali si ritirano in misura diversa. */
function perAmpiezza(righe) {
  const nomi = { nazionale: 'nazionali', regione: 'di una regione', provincia: 'di una sola provincia' };
  const voci = Object.entries(nomi).map(([z, nome]) => ({ nome, ...conta(righe.filter((r) => r.zona === z)) })).filter((v) => v.annunciati >= MINIMO_QUOTA);
  return voci.length > 1 ? ` Cambia con l'ampiezza: ${voci.map((v) => `${v.quotaRitirati} tra quelli ${v.nome}`).join(', ')}.` : '';
}

const AEROPORTI_IN_VISTA = 8;
/** Nella pagina degli aerei: aeroporto per aeroporto, e quanti scioperi «di tutta Italia» in realtà ne riguardano uno solo. */
function aeroportoPerAeroporto(st, righe) {
  const voci = perAzienda(righe, { minimo: 5, campo: 'aeroporti' }).map((v) => { const c = cittaDaProvincia(AEROPORTI.find((a) => a.nome === v.nome).province[0]); return { ...v, url: c ? `/citta/${c.slug}/#storico` : null }; });
  if (voci.length < 2) return '';
  // Uno solo in più si mostra insieme agli altri.
  const altri = voci.length > AEROPORTI_IN_VISTA + 1 ? voci.slice(AEROPORTI_IN_VISTA) : [];
  const nazionali = righe.filter((r) => r.zona === 'nazionale');
  const solo = nazionali.filter((r) => aeroportoDi(r.categoria, r.settore));
  return `<h3 id="aeroporti">Aeroporto per aeroporto</h3>
<p>Il calendario del Ministero segna «Italia» anche quando lo sciopero riguarda solo uno o due aeroporti: è successo a <strong>${quota(solo.length, nazionali.length)} scioperi aerei nazionali su 100</strong> (${num(solo.length)} su ${num(nazionali.length)}). Noi scriviamo quali. Qui sotto contiamo gli scioperi in cui il testo ufficiale nomina l'aeroporto; quelli di tutti gli aerei non ci sono.</p>
${tabellaQuote(altri.length ? voci.slice(0, AEROPORTI_IN_VISTA) : voci, { prima: 'Aeroporto' })}${altri.length ? `\n<details class="graf-tabella"><summary>Altri ${altri.length} aeroporti</summary>\n${tabellaQuote(altri, { prima: 'Aeroporto', massimo: voci[0].annunciati })}\n</details>` : ''}`;
}

export function htmlStoricoSettore(ctx, settore) {
  if (!ctx.storico) return '';
  const st = ctx.storico;
  const righe = st.conEsito.filter((r) => r.settore === settore.slug);
  const c = contoAllaRovescia(st.revoche, settore.slug);
  const linea = c.casi >= MINIMO_CURVA ? `<h3>Più il giorno si avvicina, più è sicuro</h3>
<p>Su 100 scioperi ancora confermati a ogni fermata, ecco quanti poi si sono fatti. Sono ${num(c.casi)} scioperi dal ${st.revocheDal.slice(0, 4)}, dal calendario della Commissione di garanzia, che scrive anche il giorno della revoca.</p>
${lineaTappe(c.tappe)}` : '';
  return sezioneZona(ctx, righe, {
    titolo: `${settore.titolo} dal ${st.primoAnno}`, quali: ['sciopero', 'scioperi'], dove: settore.di,
    altro: e(perAmpiezza(righe)), dopo: `${settore.slug === 'aerei' ? `${aeroportoPerAeroporto(st, righe)}\n` : ''}${linea}`, aziende: 12,
    vuoto: `Dal ${st.primoAnno} il Ministero non ha registrato nessuno sciopero ${settore.di}.`,
    spiegazione: SPIEGAZIONE,
  });
}

// ---------- la home ----------

/** I cento cartelli, una frase e il link: la cosa che il calendario ufficiale non dice. */
export function htmlStoricoHome(ctx) {
  const st = ctx.storico;
  if (!st) return '';
  const c = contoAllaRovescia(st.revoche, null, [5]);
  return `<section class="riquadro storico-home" aria-labelledby="storico-titolo">
<h2 id="storico-titolo">Lo sciopero si farà davvero?</h2>
<p>Su 100 scioperi annunciati, ecco com'è andata: li abbiamo contati uno per uno nel calendario del Ministero, dal ${st.primoAnno}.</p>
${htmlCento(st)}
<p>Il momento di ricontrollare è <strong>5 giorni prima</strong>: quelli ancora confermati a quel punto poi si sono fatti ${c.tappe[0].quota} volte su 100.</p>
<ul class="link-sotto"><li><a href="/storico/">I numeri per città e azienda</a></li></ul>
</section>`;
}
