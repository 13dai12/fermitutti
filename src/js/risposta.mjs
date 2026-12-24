// Risposta diretta a «c'è sciopero domani?» e prossimi scioperi, per una città, una regione, un settore o tutta Italia.
// Condivisa tra la build (HTML statico, titoli, descrizioni, dati strutturati) e il browser, che la rifà quando il giorno
// è cambiato o quando si sceglie un'altra città. Solo dati del calendario ufficiale: nessuna previsione, nessun orario.
// Ogni frase porta la data esatta: un testo rimasto per qualche giorno nei risultati di ricerca non inganna nessuno.
//
// Giorni pieni e giorni «in parte»: alcuni scioperi per qualche settore cominciano prima del giorno ufficiale o finiscono
// dopo (per esempio i treni dalle 21 della sera prima). Il Ministero dà un solo giorno di inizio per tutto lo sciopero,
// senza dire quale settore anticipa, quindi quei giorni non si presentano mai come giorni di sciopero pieni: la risposta
// dice «in parte» e rimanda agli orari, e i titoli non li nominano.
import { aggiungiGiorni, dataMedia, dataBreve } from './date.mjs';
import { toccaZona, toccaSettore, neiGiorniDi, ordinaScioperi, attivo, attivoTra, giornoPieno as pieno, giornoParziale as parziale, inAltroAeroporto, daNominare, aeroportiInParole } from './filtri.mjs';
import { raggruppa, principaleDi, inAltroComune } from './elenchi.mjs';

const minuscola = (t) => (t ? t[0].toLowerCase() + t.slice(1) : '');
const maiuscola = (t) => (t ? t[0].toUpperCase() + t.slice(1) : '');

/** Gli scioperi che contano per la pagina: zona e settore giusti, e principali come negli elenchi (principaleDi). */
function pertinenti(scioperi, zona, settori) {
  const principale = principaleDi(settori);
  return scioperi.filter((s) => toccaZona(s, zona) && toccaSettore(s, settori) && principale(s)).map((s) => neiGiorniDi(s, settori));
}

/** Scioperi del giorno secondo la prova indicata, già raggruppati come le schede. */
function nelGiorno(lista, giorno, prova) {
  return raggruppa(ordinaScioperi(lista.filter((s) => prova(s, giorno))));
}

/** Elenco breve, senza ripetere lo stesso testo: i titoli contengono virgole, quindi si separano con il punto e virgola. */
function elencoTesti(testi, max = 3) {
  const unici = [...new Set(testi)];
  const primi = unici.slice(0, max).join('; ');
  const resto = unici.length - max;
  if (resto <= 0) return primi;
  return `${primi} (più ${resto === 1 ? 'un altro' : `altri ${resto}`})`;
}

/** I titoli di più scioperi; quelli di singoli aeroporti sono una voce sola: «aerei agli aeroporti di Napoli e Bari». */
function elenco(lista) {
  const aeroporti = lista.filter((s) => s.aeroporto);
  return elencoTesti(lista.map((s) => (s.aeroporto ? `aerei ${aeroportiInParole(aeroporti)}` : minuscola(s.titolo))));
}

/** "comincia già lo sciopero del 4 dicembre (sciopero generale in tutta Italia)" oppure "continua lo sciopero del 3 dicembre (…)". */
function inParte(lista, giorno) {
  return elencoTesti(lista.map((s) => `${giorno < s.inizio ? 'comincia già' : 'continua'} lo sciopero del ${dataBreve(s.inizio)} (${minuscola(s.titolo)})`));
}

/** Per gli scioperi che in alcuni settori cominciano prima del giorno ufficiale (per esempio i treni la sera prima). */
function giaDal(s) {
  return s.da < s.inizio ? `, per alcuni settori già dal ${dataBreve(s.da)}` : '';
}

/** "a Verona", "ad Ancona". */
export function aCitta(nome) {
  return /^[aA]/.test(nome) ? `ad ${nome}` : `a ${nome}`;
}

/** "C'è sciopero domani a Verona?" (dove: "a Verona", "in Veneto", "" per tutta Italia). */
export function domandaPerLuogo(dove = '') {
  return `C'è sciopero domani${dove ? ` ${dove}` : ''}?`;
}

/**
 * Risposta a «c'è sciopero domani?».
 * @param {Array} scioperi - oggetti compatti
 * @param {string} oggi - YYYY-MM-DD (fuso di Roma)
 * @param {object} p - { zona, settori, dove }: dove è "a Verona", "in Veneto", "dei treni" oppure "" (tutta Italia)
 * @returns {{ oggi: boolean, domani: boolean, parziale: boolean, testo: string, link: { testo: string, url: string } | null }}
 *   oggi e domani: c'è almeno uno sciopero attivo in un suo giorno ufficiale; parziale: oggi o domani sono toccati solo
 *   in parte; link: il prossimo sciopero, quando domani non ce n'è.
 */
export function rispostaDomani(scioperi, oggi, { zona = null, settori = null, dove = '' } = {}) {
  const domani = aggiungiGiorni(oggi, 1);
  // Nella pagina di una città gli scioperi di altri comuni della provincia non fanno dire «sciopero a Roma»: si citano a parte.
  const tutti = pertinenti(scioperi, zona, settori);
  // Lo stesso per lo sciopero di un aeroporto di un'altra città.
  const lista = tutti.filter((s) => !inAltroComune(s, zona) && !(zona && inAltroAeroporto(s, zona)));
  // L'aeroporto di casa si nomina sempre. Per tutta Italia no, se è già compreso in uno sciopero di tutti gli aerei: ma se è
  // stato revocato o rinviato lo si dice lo stesso (qui sotto, dalla lista intera).
  const daDire = zona ? lista : daNominare(lista);
  const altriAeroporti = zona ? daNominare(tutti.filter((s) => inAltroAeroporto(s, zona)), lista) : [];
  const altrove = tutti.filter((s) => inAltroComune(s, zona));
  // Merci, servizi in appalto, «esclusi i trasporti»: non fermano chi viaggia, ma nel calendario ufficiale ci sono. In quei
  // giorni non si scrive che il calendario è vuoto: «non c'è sciopero per chi viaggia», come nell'elenco.
  const lasciati = scioperi.filter((s) => attivo(s) && toccaZona(s, zona) && toccaSettore(s, settori) && !principaleDi(settori)(s));
  const perChi = (prova) => (lasciati.some(prova) ? ' per chi viaggia' : '');
  const oggiPieni = nelGiorno(daDire, oggi, pieno);
  const oggiParziali = nelGiorno(daDire, oggi, parziale);
  const domaniPieni = nelGiorno(daDire, domani, pieno);
  const domaniParziali = nelGiorno(daDire, domani, parziale);
  const qui = dove ? ` ${dove}` : '';
  const frasi = [];
  let link = null;
  if (domaniPieni.length) frasi.push(`Sì. Domani, ${dataMedia(domani)}, c'è sciopero${qui}: ${elenco(domaniPieni)}.`);
  else if (domaniParziali.length) frasi.push(`In parte. Domani, ${dataMedia(domani)}, per alcuni settori ${inParte(domaniParziali, domani)}: guarda gli orari qui sotto.`);
  else frasi.push(`No. Domani, ${dataMedia(domani)}, non c'è sciopero${qui}${perChi((s) => attivoTra(s, domani))} nel calendario ufficiale.`);
  const domaniAltrove = nelGiorno(altrove, domani, (s, g) => attivoTra(s, g));
  if (domaniAltrove.length) frasi.push(`In provincia: ${elenco(domaniAltrove)}.`);
  // «Se voli: domani c'è sciopero all'aeroporto di Bologna.»
  const seVoli = (giorno, quando) => {
    const aeroporti = nelGiorno(altriAeroporti, giorno, (s, g) => attivoTra(s, g));
    if (aeroporti.length) frasi.push(`Se voli: ${quando} c'è sciopero ${aeroportiInParole(aeroporti)}.`);
  };
  seVoli(domani, 'domani');
  // Subito dopo la frase su domani, perché parlano di domani.
  if (!domaniPieni.length) {
    // Chi cerca «sciopero domani» spesso ha sentito parlare di uno sciopero poi revocato o spostato: lo si dice.
    const revocati = lista.filter((s) => (s.stato === 'revocato' || s.stato === 'rimosso') && s.da <= domani && s.a >= domani);
    if (revocati.length) frasi.push(`${new Set(revocati.map((s) => s.titolo)).size === 1 ? 'Risulta revocato' : 'Risultano revocati'}: ${elenco(revocati)}.`);
    const rinvii = new Set();
    for (const s of ordinaScioperi(lista.filter((x) => x.stato === 'differito' && !attivoTra(x, domani)
      && (x.differito_a ? x.da <= domani && x.a >= domani : x.inizio_precedente === domani)))) {
      const nuova = s.differito_a ? s.differito_a_data : s.inizio;
      rinvii.add(`${nuova ? `Rinviato a ${dataMedia(nuova)}` : 'Rinviato'}: ${minuscola(s.titolo)}.`);
    }
    frasi.push(...rinvii);
  }
  if (oggiPieni.length) frasi.push(domaniPieni.length ? `Anche oggi, ${dataMedia(oggi)}: ${elenco(oggiPieni)}.` : `Oggi invece sì: ${elenco(oggiPieni)}.`);
  else if (oggiParziali.length) {
    frasi.push(oggiParziali.every((s) => s.inizio === domani)
      ? `Per alcuni settori comincia già oggi, ${dataMedia(oggi)}: guarda gli orari qui sotto.`
      : `Oggi, ${dataMedia(oggi)}, per alcuni settori ${inParte(oggiParziali, oggi)}.`);
  }
  seVoli(oggi, 'oggi');
  if (!domaniPieni.length && !domaniParziali.length) {
    // A parità di giorno, prima gli scioperi più grandi: nazionali, poi regionali, poi locali (in home il prossimo
    // sciopero di tutta Italia non è quello dei bus di un piccolo comune, o di un aeroporto solo, se lo stesso giorno c'è uno
    // sciopero nazionale).
    const ampiezza = (s) => (s.aeroporto ? 2 : ({ nazionale: 0, regione: 1 })[s.zona] ?? 2);
    const dopo = ordinaScioperi(daDire.filter((s) => attivo(s) && s.da > domani))
      .sort((a, b) => a.da.localeCompare(b.da) || ampiezza(a) - ampiezza(b))[0];
    if (dopo) {
      frasi.push(`Il prossimo è ${dataMedia(dopo.inizio)}: ${minuscola(dopo.titolo)}${giaDal(dopo)}.`);
      link = { testo: `Vai allo sciopero di ${dataMedia(dopo.inizio)}`, url: `/sciopero/${dopo.slug}/` };
    } else {
      frasi.push(`Per ora non c'è nessun altro sciopero${qui}${perChi((s) => s.a > domani)} in calendario.`);
    }
  }
  return {
    oggi: oggiPieni.length > 0,
    domani: domaniPieni.length > 0,
    parziale: oggiParziali.length > 0 || domaniParziali.length > 0,
    testo: frasi.join(' '),
    link,
  };
}

/**
 * I prossimi scioperi attivi, da oggi in poi, divisi per giorno ufficiale: [{ giorno, etichetta, voci: [{ testo, url, dopo }] }].
 * Uno sciopero in corso sta sotto «oggi»; uno che per alcuni settori comincia prima sta sotto il suo giorno ufficiale,
 * con l'avvertenza in `dopo`. Quelli dell'aeroporto di un'altra città non sono scioperi di qui (come in rispostaDomani).
 */
export function prossimiScioperi(scioperi, oggi, { zona = null, settori = null, giorni = 4 } = {}) {
  const attivi = pertinenti(scioperi, zona, settori).filter((s) => attivo(s) && s.a >= oggi);
  const lista = raggruppa(ordinaScioperi(zona ? attivi.filter((s) => !inAltroAeroporto(s, zona)) : daNominare(attivi)));
  const perGiorno = new Map();
  for (const s of lista) {
    const g = s.inizio > oggi ? s.inizio : oggi;
    if (!perGiorno.has(g)) perGiorno.set(g, []);
    perGiorno.get(g).push(s);
  }
  const domani = aggiungiGiorni(oggi, 1);
  return [...perGiorno.keys()].sort().slice(0, giorni).map((g) => {
    const relativo = g === oggi ? 'Oggi, ' : (g === domani ? 'Domani, ' : '');
    const visti = new Set();
    const voci = [];
    for (const s of perGiorno.get(g)) {
      const testo = minuscola(s.titolo);
      const dopo = s.inizio > oggi ? giaDal(s) : '';
      if (visti.has(testo + dopo)) continue;
      visti.add(testo + dopo);
      voci.push({ testo, url: `/sciopero/${s.slug}/`, dopo });
    }
    return { giorno: g, etichetta: relativo ? `${relativo}${dataMedia(g)}` : maiuscola(dataMedia(g)), voci };
  });
}

/** I prossimi scioperi come testo semplice (per i dati strutturati), uguale a quello mostrato nella pagina. */
export function testoProssimi(gruppi, dove = '') {
  if (!gruppi.length) return `Per ora non c'è nessuno sciopero${dove ? ` ${dove}` : ''} in calendario.`;
  return gruppi.map((g) => `${g.etichetta}: ${g.voci.map((v) => `${v.testo}${v.dopo}`).join('; ')}.`).join(' ');
}
