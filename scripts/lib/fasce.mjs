// Fasce di garanzia ufficiali (data/fasce_garanzia.json): solo dati con fonte e data di verifica.
import { readFileSync } from 'node:fs';
import { e, urlSicuro } from './html.mjs';
import { dataLunga, festivo, dataMedia } from './date.mjs';
import { chiaveLuogo } from '../../src/js/filtri.mjs';
import { cittaDaProvincia, CITTA } from './luoghi.mjs';
import { giornoDelMezzo } from './finestre.mjs';

const dati = JSON.parse(readFileSync(new URL('../../data/fasce_garanzia.json', import.meta.url), 'utf8'));

/** Controlla il file delle fasce: link solo https, orari ben formati, città esistenti. Lancia un errore leggibile. */
export function validaFasce(voci = dati.fasce) {
  const errori = [];
  const citta = new Set(CITTA.map((c) => c.nome));
  for (const v of voci) {
    for (const k of ['fonte_url', 'pagina_scioperi_url']) {
      if (v[k] == null) continue;
      let u;
      try { u = new URL(v[k]); } catch { errori.push(`${v.id}: ${k} non è un indirizzo valido`); continue; }
      if (u.protocol !== 'https:' || u.username || u.password || u.port) errori.push(`${v.id}: ${k} deve essere un indirizzo https semplice`);
    }
    if (!v.pagina_scioperi_url && !v.fonte_url) errori.push(`${v.id}: serve almeno un link ufficiale`);
    for (const f of v.fasce || []) {
      for (const k of ['dalle', 'alle']) {
        if (!/^(\d\d:\d\d|inizio servizio|fine servizio)$/.test(f[k])) errori.push(`${v.id}: orario non valido "${f[k]}"`);
      }
      if (!['feriali', 'festivi', 'tutti', 'sabato'].includes(f.giorni)) errori.push(`${v.id}: giorni non validi "${f.giorni}"`);
    }
    if ((v.fasce || []).length && !v.fasce_testo) errori.push(`${v.id}: ci sono orari ma manca la citazione della fonte`);
    // Orari dello sciopero scritti dall'azienda nell'avviso di uno sciopero («le linee potrebbero non essere garantite dalle
    // 8:45 alle 15»): solo per gli avvisi, con la citazione. Non diventano mai fasce garantite (niente orari per differenza).
    if (v.sciopero_orari !== undefined) {
      if (!Array.isArray(v.sciopero_orari) || !v.sciopero_orari.length) errori.push(`${v.id}: sciopero_orari deve essere un elenco di orari`);
      else for (const o of v.sciopero_orari) {
        if (!/^\d\d:\d\d$/.test(o.dalle) || !/^(\d\d:\d\d|fine servizio)$/.test(o.alle)) errori.push(`${v.id}: orario di sciopero non valido ${JSON.stringify(o)}`);
      }
      if (v.origine !== 'avviso' || !v.fasce_testo) errori.push(`${v.id}: sciopero_orari solo per un avviso, con la citazione`);
    }
    // L'avviso di un singolo sciopero sparisce presto dal sito dell'azienda: serve anche la pagina stabile con tutti gli avvisi.
    if (v.origine === 'avviso') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.avviso_del || '')) errori.push(`${v.id}: manca la data dello sciopero dell'avviso (avviso_del)`);
      if (!v.pagina_scioperi_url || v.pagina_scioperi_url === v.fonte_url) errori.push(`${v.id}: per un avviso serve in pagina_scioperi_url la pagina stabile con tutti gli avvisi dell'azienda`);
    }
    if (v.tipo === 'tpl' && !citta.has(v.citta)) errori.push(`${v.id}: città "${v.citta}" non presente in data/luoghi.json`);
    if (v.fasce_testo && v.fasce_testo.length > 500) errori.push(`${v.id}: citazione troppo lunga`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.verificato_il || '')) errori.push(`${v.id}: manca la data di verifica`);
  }
  if (errori.length) throw new Error(`data/fasce_garanzia.json non valido:\n- ${errori.join('\n- ')}`);
  return true;
}

/**
 * Il nome dell'azienda che compare nei titoli delle città (azienda_bus in data/luoghi.json) deve essere quello di
 * un'azienda di bus e tram della stessa città raccolta in data/fasce_garanzia.json, con la sua fonte ufficiale:
 * nessun nome inventato. Lancia un errore leggibile.
 */
export function validaAziendeCitta(voci = dati.fasce, citta = CITTA) {
  const parole = (t) => ` ${String(t).replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  const errori = [];
  for (const c of citta) {
    if (c.azienda_bus === undefined) continue;
    const ok = typeof c.azienda_bus === 'string' && /^[\p{L}\d ]{2,30}$/u.test(c.azienda_bus)
      && voci.some((v) => v.tipo === 'tpl' && v.citta === c.nome && v.mostra !== false && parole(v.azienda).includes(parole(c.azienda_bus)));
    if (!ok) errori.push(`${c.nome}: azienda_bus non corrisponde a un'azienda di bus della città in data/fasce_garanzia.json`);
  }
  if (errori.length) throw new Error(`data/luoghi.json non valido:\n- ${errori.join('\n- ')}`);
  return true;
}

export const TUTTE = dati.fasce;

function oraLeggibile(o) {
  if (o === 'inizio servizio' || o === 'fine servizio') return o;
  return o.replace(/^0(\d)/, '$1');
}

function intervallo(f) {
  if (f.dalle === 'inizio servizio') return `da inizio servizio alle ${oraLeggibile(f.alle)}`;
  if (f.alle === 'fine servizio') return `dalle ${oraLeggibile(f.dalle)} a fine servizio`;
  return `dalle ${oraLeggibile(f.dalle)} alle ${oraLeggibile(f.alle)}`;
}

/** "nei giorni feriali dalle 6:00 alle 9:00 e dalle 18:00 alle 21:00; nei giorni festivi …" */
export function testoFasce(voce) {
  if (!voce.fasce || voce.fasce.length === 0) return null;
  const gruppi = new Map();
  for (const f of voce.fasce) {
    if (!gruppi.has(f.giorni)) gruppi.set(f.giorni, []);
    gruppi.get(f.giorni).push(intervallo(f));
  }
  const prefissi = { feriali: 'nei giorni feriali ', festivi: 'nei giorni festivi ', sabato: 'il sabato ', tutti: '' };
  return [...gruppi.entries()].map(([g, v]) => prefissi[g] + v.join(' e ')).join('; ');
}

const visibili = () => TUTTE.filter((v) => v.mostra !== false);

export function ferroviariePer(regione) {
  return visibili().filter((v) => v.tipo === 'ferroviario' && (v.ambito === 'nazionale' || (regione && chiaveLuogo(v.ambito) === chiaveLuogo(regione))));
}
export function aeree() { return visibili().filter((v) => v.tipo === 'aereo'); }
export function tplPerCitta(nomeCitta) { return visibili().filter((v) => v.tipo === 'tpl' && v.citta === nomeCitta); }
export function tplPerRegione(regione) { return visibili().filter((v) => v.tipo === 'tpl' && chiaveLuogo(v.regione) === chiaveLuogo(regione)); }
export function tplTutte() { return visibili().filter((v) => v.tipo === 'tpl'); }

/** Gruppi di fasce pertinenti per uno sciopero: [{ titolo, voci, aperto }]. */
export function fascePerSciopero(s) {
  const gruppi = [];
  const coinvolge = (x) => s.settore_slug === x || ((s.settore_slug === 'generale' || s.settore_slug === 'piu-settori') && !s.esclude_trasporti
    && !(s.esclusi || []).includes(x) && (s.coinvolti == null || s.coinvolti.includes(x)));
  const regione = s.zona_tipo === 'nazionale' ? null : s.regione;
  if (coinvolge('treni') || s.settore_slug === 'servizi-ferroviari') gruppi.push({ titolo: 'Treni', voci: ferroviariePer(regione), aperto: true });
  if (coinvolge('aerei')) gruppi.push({ titolo: 'Aerei', voci: aeree(), aperto: true });
  if (coinvolge('bus-metro')) {
    if (s.zona_tipo === 'provincia') {
      const c = cittaDaProvincia(s.provincia);
      gruppi.push({ titolo: 'Bus, tram e metro', voci: c ? tplPerCitta(c.nome) : [], aperto: true });
    } else if (s.zona_tipo === 'regione') {
      gruppi.push({ titolo: `Bus, tram e metro in ${s.regione}`, voci: tplPerRegione(s.regione), aperto: true });
    } else {
      gruppi.push({ titolo: 'Bus, tram e metro: città per città', voci: tplTutte(), aperto: false });
    }
  }
  return gruppi.filter((g) => g.voci.length);
}

function oraBreve(o) {
  if (o === 'inizio servizio' || o === 'fine servizio') return o;
  const [h, m] = o.split(':');
  return m === '00' ? String(+h) : `${+h}:${m}`;
}

/** Fasce valide nel giorno indicato: festive di domenica e nei festivi, altrimenti feriali (il sabato è feriale). Senza giorno, feriali. */
function fasceDelGiorno(v, giorno) {
  const tipo = giorno && festivo(giorno) ? 'festivi' : 'feriali';
  const scelte = v.fasce.filter((f) => f.giorni === tipo || f.giorni === 'tutti');
  return scelte.length ? scelte : null;
}

function intervalloBreve(f) {
  if (f.dalle === 'inizio servizio') return `fino alle ${oraBreve(f.alle)}`;
  if (f.alle === 'fine servizio') return `dalle ${oraBreve(f.dalle)} a fine servizio`;
  return `${oraBreve(f.dalle)}-${oraBreve(f.alle)}`;
}

/** Prima parola significativa del nome dell'azienda (per riconoscerla nella categoria ufficiale). */
function siglaAzienda(v) {
  return String(v.azienda).replace(/\(.*\)/, '').trim().split(/\s+/)[0].toUpperCase();
}

/** Le fasce lette nell'avviso di uno sciopero valgono solo per quello sciopero (stessa regola di src/js/viaggio.mjs). */
const valePer = (v, s) => v.origine !== 'avviso' || Boolean(v.avviso_del && s.giorno_da <= v.avviso_del && v.avviso_del <= s.giorno_a);

/**
 * Riassunto breve per le schede, per esempio «Garantiti: treni regionali 6-9 e 18-21; aerei 7-10 e 18-21».
 * Per bus e metro si usa una fonte solo se la sua azienda compare nella categoria ufficiale dello sciopero
 * (mai attribuire a un'azienda le fasce di un'altra). Restituisce null se non c'è nulla di certo da dire.
 */
export function fasceInBreve(s) {
  const parti = [];
  const categoria = ` ${String(s.categoria || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ')} `;
  for (const g of fascePerSciopero(s)) {
    if (!g.aperto) continue;
    let voce = null;
    if (g.titolo === 'Treni') voce = g.voci.find((v) => v.fasce && v.fasce.length && v.ambito !== 'nazionale') || g.voci.find((v) => v.fasce && v.fasce.length);
    else if (g.titolo === 'Aerei') voce = g.voci.find((v) => v.fasce && v.fasce.length);
    else voce = g.voci.find((v) => v.fasce && v.fasce.length && valePer(v, s) && categoria.includes(` ${siglaAzienda(v)} `));
    if (!voce) continue;
    // Dalle 21 di sabato alle 21 di domenica: le fasce dei giorni feriali non valgono.
    const fasce = fasceDelGiorno(voce, giornoDelMezzo(s, g.titolo === 'Treni' ? 'treni' : (g.titolo === 'Aerei' ? 'aerei' : 'bus-metro')));
    if (!fasce) continue;
    const etichetta = g.titolo === 'Treni' ? 'treni regionali' : (g.titolo === 'Aerei' ? 'voli' : `bus e metro ${siglaAzienda(voce)}`);
    parti.push(`${etichetta} ${fasce.map(intervalloBreve).join(' e ')}`);
  }
  return parti.length ? `Garantiti: ${parti.join('; ')}` : null;
}

/** Una riga di testo per i calendari: solo voci con orari espliciti. */
export function fasceInUnaRiga(s) {
  const voci = fascePerSciopero(s).filter((g) => g.aperto).flatMap((g) => g.voci).filter((v) => v.fasce && v.fasce.length && valePer(v, s));
  if (!voci.length) return null;
  return voci.slice(0, 3).map((v) => `${v.azienda}: ${testoFasce(v)}`).join(' | ') + ". Verifica sempre l'avviso dell'azienda.";
}

/**
 * Il link da mostrare come fonte. Gli avvisi dei singoli scioperi spariscono dai siti delle aziende dopo pochi giorni
 * (il 20 novembre 2026 tre avvisi su tre usati dal sito non c'erano più), quindi per le voci nate da un avviso si linka
 * la pagina stabile con tutti gli avvisi dell'azienda e l'avviso si nomina nel testo. Il link preciso resta in
 * data/fasce_garanzia.json per chi ricontrolla le citazioni.
 */
export function linkFonte(v) {
  if (v.origine === 'avviso') return v.pagina_scioperi_url || null;
  return v.fonte_url || v.pagina_scioperi_url || null;
}

/** Le fasce come le riceve l'assistente nel browser (public/dati/base.json). */
/** Vero se la voce è dell'azienda dei bus della sua città (azienda_bus in data/luoghi.json, stessa prima parola). */
function aziendaPrincipale(v) {
  const c = CITTA.find((x) => x.nome === v.citta);
  if (!c || !c.azienda_bus) return false;
  const prima = (t) => chiaveLuogo(String(t).replace(/\(.*\)/, '')).split(' ')[0];
  return prima(v.azienda) === prima(c.azienda_bus);
}

export function perAssistente(voci = TUTTE) {
  return voci.filter((v) => v.mostra !== false).map((v) => ({
    id: v.id, tipo: v.tipo, citta: v.citta || null, regione: v.regione || (v.ambito !== 'nazionale' ? v.ambito : null), azienda: v.azienda,
    // L'azienda dei bus della città (azienda_bus in data/luoghi.json): il controllo del viaggio parte da lei.
    principale: v.tipo === 'tpl' && aziendaPrincipale(v),
    fasce: v.fasce, sciopero_orari: v.sciopero_orari || null, citazione: v.fasce_testo, fonte: linkFonte(v), avvisi: v.pagina_scioperi_url, origine: v.origine, avviso_del: v.avviso_del, verificato_il: v.verificato_il, nota: v.note || null,
  }));
}

/**
 * Una voce delle fasce garantite. Intera: orari, testo ufficiale citato e fonte. Breve ({ breve: true }): orari, link alla
 * fonte ufficiale e, se c'è, a una pagina del sito con il testo intero (dettagli: { url, testo }). La forma breve serve
 * dove la stessa voce comparirebbe identica in molte pagine (Trenitalia e Italo in ogni città e regione). Le voci prese
 * da un avviso o senza orari letti restano sempre intere.
 */
function htmlVoce(v, { breve = false, dettagli = null } = {}) {
  const nome = v.tipo === 'tpl' ? `${v.azienda} (${v.citta})` : v.azienda;
  const t = testoFasce(v);
  // Solo per le regole fisse con orari già letti: un avviso vale per un solo sciopero e senza la sua spiegazione
  // (forma intera) i suoi orari sembrerebbero una regola.
  if (breve && v.fasce_testo && v.origine !== 'avviso' && t) {
    const fonte = linkFonte(v);
    const link = fonte ? `Fonte: <a href="${urlSicuro(fonte)}" rel="noopener">${e(v.fonte_titolo || 'fonte ufficiale')}</a>` : '';
    const altro = dettagli ? `${link ? '; ' : ''}testo ufficiale e dettagli: <a href="${urlSicuro(dettagli.url)}">${e(dettagli.testo)}</a>` : '';
    return `<li><strong>${e(nome)}</strong>: ${e(t)}.${link || altro ? ` <span class="fonte-breve">${link}${altro}.</span>` : ''}</li>`;
  }
  const verificato = `verificato il ${dataLunga(v.verificato_il).replace(/^\S+ /, '')}`;
  const linkAvvisi = v.pagina_scioperi_url ? `<a href="${urlSicuro(v.pagina_scioperi_url)}" rel="noopener">avvisi ufficiali${v.tipo === 'tpl' ? ` di ${e(v.azienda.replace(/ \(.*\)$/, ''))}` : ' sugli scioperi'}</a>` : '';
  if (!v.fasce_testo) {
    return `<li><strong>${e(nome)}</strong>: ${v.note ? e(v.note) : 'non abbiamo trovato una pagina ufficiale con le fasce garantite.'} Controlla gli ${linkAvvisi || 'avvisi dell\'azienda'}.</li>`;
  }
  let fonte;
  if (v.origine === 'avviso' && v.avviso_del) {
    const titolo = v.fonte_titolo ? ` «${e(v.fonte_titolo)}»` : '';
    fonte = `Fonte: avviso dell'azienda${titolo} per lo sciopero di ${e(dataLunga(v.avviso_del))}; ${e(verificato)}.${v.note ? ` ${e(v.note)}` : ''} Le aziende tolgono gli avvisi dopo pochi giorni: per i prossimi scioperi guarda gli ${linkAvvisi || 'avvisi dell\'azienda'}.`;
  } else {
    const link = v.fonte_url ? `<a href="${urlSicuro(v.fonte_url)}" rel="noopener">${e(v.fonte_titolo || 'fonte ufficiale')}</a>` : e(v.fonte_titolo || '');
    const origine = v.origine === 'regola' ? ', regole pubblicate dall\'azienda' : '';
    fonte = `Fonte: ${link}${e(origine)}; ${e(verificato)}.${linkAvvisi ? ` Controlla anche gli ${linkAvvisi}.` : ''}${v.note ? ` ${e(v.note)}` : ''}`;
  }
  const orari = t ? `${e(t)}.` : 'orari nel testo qui sotto.';
  return `<li><strong>${e(nome)}</strong>: ${orari}
<details class="fonte-fasce"><summary>Testo ufficiale e fonte</summary>
<blockquote class="citazione">«${e(v.fasce_testo)}»</blockquote>
<p class="fonte">${fonte}</p>
</details></li>`;
}

/**
 * Bus, tram e metro di tutta Italia, una riga per città: gli orari di quel giorno e il link alla pagina della città, che ha
 * il testo ufficiale e la fonte. Serve agli scioperi nazionali e alla pagina del settore, che prima ripetevano per intero i
 * testi di 52 aziende: 4.700 parole uguali in ognuna. Gli orari letti nell'avviso di un altro sciopero non sono una promessa:
 * stanno dopo «l'ultima volta» e non in grassetto. giorno: YYYY-MM-DD, o null per i giorni feriali.
 */
export function htmlRigheCitta(voci, giorno = null) {
  const azienda = (v) => {
    const nome = e(v.azienda.replace(/ \(.*\)$/, ''));
    const fasce = v.fasce && v.fasce.length ? fasceDelGiorno(v, giorno) : null;
    if (!fasce) return `<small>${nome}, ${v.fasce_testo ? 'orari nella pagina della città' : 'orari non trovati'}</small>`;
    // «6-9» non si spezza a fine riga; «dalle 17:30 a fine servizio» sì, se no esce dallo schermo di un telefono.
    const orari = fasce.map(intervalloBreve).map((t) => (/^[\d:]+-[\d:]+$/.test(t) ? `<span class="fascia-breve">${t}</span>` : e(t))).join(' e ');
    return v.origine === 'avviso' && v.avviso_del !== giorno ? `<span>l'ultima volta ${orari}</span><small>${nome}</small>` : `<strong>${orari}</strong><small>${nome}</small>`;
  };
  const citta = [...Map.groupBy(voci, (v) => v.citta)].sort(([a], [b]) => a.localeCompare(b, 'it'));
  return `<ul class="fasce-citta">${citta.map(([nome, l]) => {
    const c = CITTA.find((x) => x.nome === nome);
    return `<li>${c ? `<a href="/citta/${e(c.slug)}/">${e(nome)}</a>` : `<span>${e(nome)}</span>`}<span>${l.map(azienda).join('')}</span></li>`;
  }).join('')}</ul>`;
}

/**
 * Sezione delle fasce garantite. gruppi: [{ titolo, voci, aperto, breve?: (voce) => boolean, dettagli?: (voce) => { url, testo } | null,
 * righe?: { giorno } }]: breve e dettagli scelgono, voce per voce, la forma breve con il link alla pagina che ha il testo
 * intero (vedi htmlVoce); righe mette una riga per città (vedi htmlRigheCitta).
 */
export function htmlFasce(gruppi, { titolo = 'Cosa resta garantito', intro = '' } = {}) {
  if (!gruppi.length) return '';
  const corpo = gruppi.map((g) => {
    if (g.righe) {
      const righe = `<p>Quando sono garantiti bus, tram e metro ${g.righe.giorno ? e(dataMedia(g.righe.giorno)) : 'nei giorni feriali'}. Tocca la città per il testo ufficiale. «L'ultima volta»: lì l'azienda decide gli orari sciopero per sciopero, quindi possono cambiare.</p>\n${htmlRigheCitta(g.voci, g.righe.giorno)}`;
      return gruppi.length === 1 ? `<h3>${e(g.titolo)}</h3>${righe}` : `<details><summary>${e(g.titolo)}</summary>${righe}</details>`;
    }
    const lista = `<ul class="elenco-fasce">${g.voci.map((v) => htmlVoce(v, { breve: Boolean(g.breve && g.breve(v)), dettagli: g.dettagli ? g.dettagli(v) : null })).join('')}</ul>`;
    if (g.aperto) return `<h3>${e(g.titolo)}</h3>${lista}`;
    return `<details><summary>${e(g.titolo)}</summary>${lista}</details>`;
  }).join('');
  return `<section class="riquadro fasce" aria-labelledby="fasce-titolo">
<h2 id="fasce-titolo">${e(titolo)}</h2>
${intro ? `<p>${intro}</p>` : ''}
${corpo}
<p class="nota">Le fasce garantite possono cambiare da sciopero a sciopero: fanno fede gli avvisi ufficiali dell'azienda di trasporto. I treni e le corse partiti prima dell'inizio dello sciopero di solito arrivano a destinazione.</p>
</section>`;
}
