// Modello delle schede degli scioperi, condiviso tra la build (HTML statico) e il browser (DOM).
// Riceve oggetti "compatti" (vedi scripts/lib/presenta.mjs) con i testi già pronti.
import { differenzaGiorni, dataMedia, dataBreve, NOMI_GIORNI, giornoSettimana } from './date.mjs';

export const STATI = {
  confermato: { testo: 'Confermato', classe: 'confermato', spiegazione: 'È nel calendario ufficiale del Ministero e non risulta revocato.' },
  differito: { testo: 'Rinviato', classe: 'differito', spiegazione: 'La data è cambiata rispetto a quella annunciata.' },
  revocato: { testo: 'Revocato', classe: 'revocato', spiegazione: 'Non è più nel calendario ufficiale del Ministero: di solito vuol dire che è stato revocato. Verifica con la tua azienda di trasporto.' },
  rimosso: { testo: 'Tolto dal calendario', classe: 'rimosso', spiegazione: 'Il Ministero lo ha tolto dal calendario durante i giorni dello sciopero: può essere una revoca dell\'ultimo minuto. Verifica con la tua azienda di trasporto.' },
  concluso: { testo: 'Concluso', classe: 'concluso', spiegazione: 'Lo sciopero è terminato.' },
};

/** Titolo dell'elenco apribile di una scheda che raggruppa più scioperi identici. */
export function testoProclamazioni(n) {
  return `Proclamato ${n} volte da sindacati diversi`;
}

/** Testo lungo accorciato a una parola intera, per le schede: il testo completo resta nella pagina dello sciopero. */
export function accorcia(t, max = 110) {
  if (!t || t.length <= max) return t;
  const taglio = t.slice(0, max);
  const spazio = taglio.lastIndexOf(' ');
  // A una parola intera se lo spazio non è troppo indietro (con max 110, come sempre, dopo il 60° carattere).
  return `${taglio.slice(0, spazio > max * 0.55 ? spazio : max).replace(/[\s,;:.-]+$/, '')}…`;
}

export function statoMostrato(s, oggi) {
  if ((s.stato === 'confermato' || (s.stato === 'differito' && !s.differito_a)) && s.a < oggi) return 'concluso';
  return s.stato;
}

/** "oggi", "domani", "dopodomani" oppure null. */
export function relativo(giorno, oggi) {
  const d = differenzaGiorni(oggi, giorno);
  if (d === 0) return 'oggi';
  if (d === 1) return 'domani';
  if (d === 2) return 'dopodomani';
  if (d === -1) return 'ieri';
  return null;
}

function maiuscola(t) { return t ? t[0].toUpperCase() + t.slice(1) : t; }

/** "Oggi, mercoledì 11 novembre" / "Venerdì 20 novembre" / "Da venerdì 20 a sabato 21 novembre". */
export function quandoTesto(s, oggi) {
  if (s.inizio === s.fine) {
    const r = relativo(s.inizio, oggi);
    return r ? `${maiuscola(r)}, ${dataMedia(s.inizio)}` : maiuscola(dataMedia(s.inizio));
  }
  const ri = relativo(s.inizio, oggi);
  const stessoMese = s.inizio.slice(0, 7) === s.fine.slice(0, 7);
  const primo = stessoMese ? `${NOMI_GIORNI[giornoSettimana(s.inizio)]} ${+s.inizio.slice(8)}` : dataMedia(s.inizio);
  return `${ri ? maiuscola(ri) + ', d' : 'D'}a ${primo} a ${dataMedia(s.fine)}`;
}

/**
 * Modello di una scheda: { id, classe, url, titolo, quando, orario (breve) o modalita (testo lungo), chi, garantite, etichette: [{testo, classe}],
 * note: [testo], link: {testo, url}|null, proclamazioni: [{testo, url}]|null }. I sindacati non compaiono nella scheda: sono
 * nella pagina di ogni sciopero. Se `s.gruppo` contiene più scioperi identici per chi viaggia, la scheda li elenca tutti.
 */
export function schedaModello(s, oggi, { giorno = null } = {}) {
  const stato = statoMostrato(s, oggi);
  const info = STATI[stato] || STATI.confermato;
  const etichette = [{ testo: info.testo, classe: `pill-stato ${info.classe}` }];
  const note = [];
  let link = null;
  if (s.esclude_trasporti) etichette.push({ testo: 'Non riguarda i trasporti', classe: 'pill-info' });
  else if (s.settore === 'merci') etichette.push({ testo: 'Merci: di norma non ferma i passeggeri', classe: 'pill-info' });
  else if (s.settore === 'servizi-ferroviari') etichette.push({ testo: 'Servizi in appalto: i treni di solito circolano', classe: 'pill-info' });
  if (stato === 'differito' && s.inizio_precedente && giorno === s.inizio_precedente && s.inizio !== s.inizio_precedente) {
    note.push(`Rinviato a ${dataMedia(s.inizio)}.`);
  } else if (stato === 'differito' && s.differito_a_data) {
    note.push(`Rinviato a ${dataMedia(s.differito_a_data)}.`);
    link = { testo: 'Vai al nuovo sciopero', url: `/sciopero/${s.differito_a}/` };
  } else if (s.inizio_precedente && s.inizio_precedente !== s.inizio) {
    note.push(`Prima era previsto per ${dataBreve(s.inizio_precedente)}.`);
  }
  if (stato === 'revocato' || stato === 'rimosso') note.push(info.spiegazione);
  if (s.nota_anticipo) note.push(s.nota_anticipo);
  if (s.esclusi_testo && !s.esclude_trasporti) note.push(s.esclusi_testo);
  return {
    id: s.id,
    classe: `scheda stato-${info.classe}`,
    url: `/sciopero/${s.slug}/`,
    titolo: s.titolo,
    quando: quandoTesto(s, oggi),
    orario: s.orario || null,
    modalita: s.orario ? null : (accorcia(s.modalita) || null),
    chi: s.chi,
    proclamazioni: s.gruppo && s.gruppo.length > 1 ? s.gruppo.map((x) => ({ testo: x.sindacati || 'Sindacati non indicati', url: `/sciopero/${x.slug}/` })) : null,
    garantite: stato === 'revocato' || stato === 'rimosso' || stato === 'concluso' ? null : (s.garantite || null),
    etichette,
    note,
    link,
  };
}

/**
 * Modello di una riga breve (scioperi nazionali lontani nelle pagine di città, regioni e settori): { id, classe, url,
 * titolo, dettagli, stato }. Stessi testi della scheda (schedaModello), in una riga sola: il dettaglio è nella pagina
 * dello sciopero, a un clic. stato è l'etichetta { testo, classe } solo se lo sciopero non è confermato (Revocato, Rinviato...).
 */
export function voceBreveModello(s, oggi, { giorno = null } = {}) {
  const m = schedaModello(s, oggi, { giorno });
  const stato = statoMostrato(s, oggi);
  // Solo l'orario già letto (non il testo grezzo della modalità) e chi sciopera in breve: il resto è nella pagina.
  const dettagli = [m.orario, accorcia(m.chi, 60)].filter(Boolean).join(' · ');
  return { id: m.id, classe: `breve stato-${(STATI[stato] || STATI.confermato).classe}`, url: m.url, titolo: m.titolo, dettagli, stato: stato === 'confermato' ? null : m.etichette[0] };
}

/** Il sommario dell'elenco apribile degli scioperi che di norma non toccano chi viaggia. */
export function testoAltri(n) {
  return n === 1 ? 'Un altro sciopero che di norma non tocca chi viaggia' : `Altri ${n} scioperi che di norma non toccano chi viaggia`;
}
