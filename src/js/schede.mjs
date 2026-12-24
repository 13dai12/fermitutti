// Modello delle schede degli scioperi, condiviso tra la build (HTML statico) e il browser (DOM).
// Riceve oggetti "compatti" (vedi scripts/lib/presenta.mjs) con i testi già pronti.
import { differenzaGiorni, dataMedia, dataBreve, NOMI_GIORNI, giornoSettimana, slugMese } from './date.mjs';
import { attivo, ultimoGiornoDa, finestreDelGiorno, aeroportiInParole } from './filtri.mjs';
import { ancoraGiorno } from './elenchi.mjs';
import { orariMezzi, orariPerMezzo, mezziDelGiorno } from './orari.mjs';

export const STATI = {
  confermato: { testo: 'Confermato', classe: 'confermato', spiegazione: 'È nel calendario ufficiale del Ministero e non risulta revocato.' },
  differito: { testo: 'Rinviato', classe: 'differito', spiegazione: 'La data è cambiata rispetto a quella annunciata.' },
  revocato: { testo: 'Revocato', classe: 'revocato', spiegazione: 'Non è più nel calendario ufficiale del Ministero: di solito vuol dire che è stato revocato. Verifica con la tua azienda di trasporto.' },
  rimosso: { testo: 'Tolto dal calendario', classe: 'rimosso', spiegazione: 'Il Ministero lo ha tolto dal calendario durante i giorni dello sciopero: può essere una revoca dell\'ultimo minuto. Verifica con la tua azienda di trasporto.' },
  concluso: { testo: 'Concluso', classe: 'concluso', spiegazione: 'Lo sciopero è terminato.' },
};

/**
 * Spiegazione dello stato con la fonte giusta. s.revoca_esplicita dice chi ha scritto la revoca: 'mit' il Ministero, true la
 * Commissione di garanzia; se manca, lo sciopero è soltanto sparito. s.fonte vale 'cgsse' per gli scioperi presi dalla Commissione.
 */
export function spiegazioneStato(s, stato) {
  if (stato === 'revocato' && s.revoca_esplicita === 'mit') return 'Il Ministero lo segna come revocato nel suo calendario; con la stessa parola indica anche gli scioperi sospesi o rinviati. Verifica con la tua azienda di trasporto.';
  if (stato === 'revocato' && s.revoca_esplicita) return 'La Commissione di garanzia lo segna come revocato nel suo calendario degli scioperi. Verifica con la tua azienda di trasporto.';
  if (stato === 'revocato' && s.fonte === 'cgsse') return 'Non è più nel calendario della Commissione di garanzia: di solito vuol dire che è stato revocato. Verifica con la tua azienda di trasporto.';
  if (stato === 'rimosso' && s.fonte === 'cgsse') return 'La Commissione di garanzia lo ha tolto dal calendario durante i giorni dello sciopero: può essere una revoca dell\'ultimo minuto. Verifica con la tua azienda di trasporto.';
  return STATI[stato] ? STATI[stato].spiegazione : '';
}

/** Titolo dell'elenco apribile di una scheda che raggruppa più scioperi identici. */
export function testoProclamazioni(n) {
  return `Proclamato ${n} volte da sindacati diversi`;
}

/** Gli scioperi di un gruppo, uno solo per gli stessi sindacati: a volte il Ministero scrive due volte la stessa riga. */
const conSindacatiDiversi = (gruppo) => gruppo.filter((x, i) => gruppo.findIndex((y) => y.sindacati === x.sindacati) === i);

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
 * Modello di una scheda: { id, classe, url, titolo, quando, orario (breve), orari (mezzo per mezzo: [{ mezzi, testo }]) o
 * modalita (testo lungo), chi, garantite, etichette: [{testo, classe}],
 * note: [testo], link: {testo, url}|null, proclamazioni: [{testo, url}]|null }. I sindacati non compaiono nella scheda: sono
 * nella pagina di ogni sciopero. Se `s.gruppo` contiene più scioperi identici per chi viaggia, la scheda li elenca, uno
 * per ogni gruppo di sindacati.
 */
export function schedaModello(s, oggi, { giorno = null } = {}) {
  const stato = statoMostrato(s, oggi);
  const info = STATI[stato] || STATI.confermato;
  const etichette = [{ testo: info.testo, classe: `pill-stato ${info.classe}` }];
  const note = [];
  const diversi = conSindacatiDiversi(s.gruppo || []);
  let link = null;
  if (s.esclude_trasporti) etichette.push({ testo: 'Non riguarda i trasporti', classe: 'pill-info' });
  else if (s.settore === 'merci' || s.solo_merci) etichette.push({ testo: 'Merci: di norma non ferma i passeggeri', classe: 'pill-info' });
  else if (s.settore === 'servizi-ferroviari') etichette.push({ testo: 'Servizi in appalto: i treni di solito circolano', classe: 'pill-info' });
  if (stato === 'differito' && s.inizio_precedente && giorno === s.inizio_precedente && s.inizio !== s.inizio_precedente) {
    note.push(`Rinviato a ${dataMedia(s.inizio)}.`);
  } else if (stato === 'differito' && s.differito_a_data) {
    note.push(`Rinviato a ${dataMedia(s.differito_a_data)}.`);
    link = { testo: 'Vai al nuovo sciopero', url: `/sciopero/${s.differito_a}/` };
  } else if (s.inizio_precedente && s.inizio_precedente !== s.inizio) {
    note.push(`Prima era previsto per ${dataBreve(s.inizio_precedente)}.`);
  }
  if (stato === 'revocato' || stato === 'rimosso') note.push(spiegazioneStato(s, stato));
  if (s.nota_anticipo) note.push(s.nota_anticipo);
  if (s.esclusi_testo && !s.esclude_trasporti) note.push(s.esclusi_testo);
  return {
    id: s.id,
    classe: `scheda stato-${info.classe}`,
    url: `/sciopero/${s.slug}/`,
    titolo: s.titolo,
    quando: quandoTesto(s, oggi),
    orario: s.orario || null,
    // Scioperi generali e di più settori: gli orari mezzo per mezzo al posto del testo ufficiale, che è nella pagina.
    orari: orariPerMezzo(s) ? orariMezzi(s.finestre) : null,
    modalita: s.orario || orariPerMezzo(s) ? null : (accorcia(s.modalita) || null),
    chi: s.chi,
    proclamazioni: diversi.length > 1 ? diversi.map((x) => ({ testo: x.sindacati || 'Sindacati non indicati', url: `/sciopero/${x.slug}/` })) : null,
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
 * soloGiorno: lo stesso sciopero ha una riga in ogni suo giorno, e qui si dicono solo i mezzi fermi in questo.
 */
export function voceBreveModello(s, oggi, { giorno = null, soloGiorno = false } = {}) {
  const m = schedaModello(s, oggi, { giorno });
  const stato = statoMostrato(s, oggi);
  // Solo l'orario già letto (non il testo grezzo della modalità) e chi sciopera in breve: il resto è nella pagina. Negli
  // scioperi generali e di più settori, al loro posto, i mezzi con i loro orari: è quello che serve a chi viaggia.
  const mezzi = (soloGiorno && m.orari ? orariMezzi(Object.fromEntries(finestreDelGiorno(s, giorno))) : m.orari) || [];
  const dettagli = mezzi.map((o, i) => `${i ? o.mezzi.toLowerCase() : o.mezzi} ${o.testo}`).join('; ')
    || [m.orario, accorcia(m.chi, 60)].filter(Boolean).join(' · ');
  return { id: m.id, classe: `breve stato-${(STATI[stato] || STATI.confermato).classe}`, url: m.url, titolo: m.titolo, dettagli, orario: m.orario, chi: accorcia(m.chi, 60), stato: stato === 'confermato' ? null : m.etichette[0] };
}

/** Da quante righe uguali in un giorno si fa un gruppo apribile («Aerei in tutta Italia · 7 scioperi»). */
export const MIN_GRUPPO_BREVI = 3;

/**
 * Le righe brevi di un giorno, con quelle che hanno lo stesso titolo e lo stesso stato raccolte in un gruppo apribile:
 * sette righe «Aerei in tutta Italia» (gli scioperi ENAV del 15 gennaio) diventano una riga sola, con il numero e gli
 * orari, che si apre sull'elenco completo. Ogni sciopero resta raggiungibile con il suo link.
 * @param {Array} modelli - righe di voceBreveModello, nell'ordine della pagina
 * @returns {Array<{ voce } | { gruppo: { titolo, stato, sommario, voci } }>} nell'ordine della prima riga di ogni gruppo
 */
export function gruppiBrevi(modelli) {
  const chiave = (m) => `${m.titolo}|${m.stato ? m.stato.testo : ''}`;
  const conta = new Map();
  for (const m of modelli) conta.set(chiave(m), (conta.get(chiave(m)) || 0) + 1);
  const fatti = new Map();
  const out = [];
  for (const m of modelli) {
    const k = chiave(m);
    if (conta.get(k) < MIN_GRUPPO_BREVI) { out.push({ voce: m }); continue; }
    // Dentro il gruppo il titolo sarebbe sempre lo stesso: ogni riga dice chi sciopera, con l'orario sotto.
    const dentro = { ...m, titolo: m.chi || m.titolo, dettagli: m.orario || '' };
    if (fatti.has(k)) { fatti.get(k).voci.push(dentro); continue; }
    const g = { titolo: m.titolo, stato: m.stato, voci: [dentro] };
    fatti.set(k, g);
    out.push({ gruppo: g });
  }
  for (const { gruppo: g } of out) {
    if (!g) continue;
    const orari = [...new Set(g.voci.map((m) => m.orario).filter(Boolean))];
    g.sommario = `${g.voci.length} scioperi${orari.length ? ` · ${orari.join(', ')}` : ''}`;
  }
  return out;
}

/**
 * Dove si leggono insieme più scioperi di un giorno: quel giorno nella pagina del mese. Lì ogni sciopero sta sotto il suo
 * inizio ufficiale: se nessuno comincia proprio quel giorno, il link porta al primo inizio, così il giorno c'è sempre.
 */
export function urlDelGiorno(scioperi, giorno) {
  const inizi = scioperi.map((s) => s.inizio).sort();
  const g = inizi.includes(giorno) ? giorno : inizi[0];
  return `/scioperi/${slugMese(g)}/#${ancoraGiorno(g)}`;
}

/** Le voci con la stessa chiave raccolte insieme, nell'ordine della prima di ogni gruppo. */
export function insieme(voci, chiave) {
  const gruppi = new Map();
  for (const v of voci) {
    const k = chiave(v);
    if (gruppi.has(k)) gruppi.get(k).push(v); else gruppi.set(k, [v]);
  }
  return [...gruppi.values()];
}

/**
 * Gli scioperi nazionali di un giorno lontano nelle pagine di città e regioni, in una riga sola: «Traghetti, bus e metro in
 * tutta Italia · 3 scioperi, fino a sabato 21 novembre», con il link a quel giorno nella pagina del mese, dove ci sono
 * tutti. Se lo sciopero è uno, la riga è la sua (voceBreveModello). Quelli di un aeroporto solo stanno in una riga loro: «in
 * tutta Italia» non sarebbe vero. Revocati e rinviati restano righe a parte, con la loro etichetta.
 * @returns {Array<{ voce }>} come gruppiBrevi
 */
export function righeNazionali(lista, oggi, giorno) {
  const righe = (l) => l.map((s) => ({ voce: voceBreveModello(s, oggi, { giorno, soloGiorno: true }) }));
  const una = (l, id, titolo) => {
    if (l.length < 2) return righe(l);
    const fine = l.map((s) => ultimoGiornoDa(s, giorno)).sort().pop();
    return [{
      voce: {
        id: `${id}-${giorno}`, classe: 'breve stato-confermato', url: urlDelGiorno(l, giorno),
        titolo: titolo(l), dettagli: `${l.length} scioperi${fine > giorno ? `, fino a ${dataMedia(fine)}` : ''}`, orario: null, chi: '', stato: null,
      },
    }];
  };
  const attivi = lista.filter(attivo);
  return [
    ...una(attivi.filter((s) => !s.aeroporto), 'nazionali', (l) => {
      const cosa = l.some((s) => s.settore === 'generale') ? 'sciopero generale' : mezziDelGiorno(l, giorno);
      return `${cosa[0].toUpperCase()}${cosa.slice(1)} in tutta Italia`;
    }),
    ...una(attivi.filter((s) => s.aeroporto), 'aeroporti', (l) => `Aerei ${aeroportiInParole(l)}`),
    ...righe(lista.filter((s) => !attivo(s))),
  ];
}

/** Le righe brevi di un giorno: in una riga sola i nazionali dei giorni lontani (g.riassunto), se no con i gruppi. */
export function righeDelGiorno(g, oggi) {
  return g.riassunto ? righeNazionali(g.brevi, oggi, g.giorno) : gruppiBrevi(g.brevi.map((s) => voceBreveModello(s, oggi, { giorno: g.giorno })));
}

/** «Anche in questo giorno»: gli scioperi cominciati prima, con quello che succede in questo giorno. */
export function righeContinuano(g, oggi) {
  return gruppiBrevi(g.continuano.map((s) => voceBreveModello(s, oggi, { giorno: g.giorno, soloGiorno: true })));
}

/**
 * Il sommario dell'elenco apribile degli scioperi che di norma non toccano chi viaggia. soli: quel giorno non c'è nient'altro
 * («Nessuno sciopero per chi viaggia» è scritto subito sopra), quindi non sono «altri».
 */
export function testoAltri(n, soli = false) {
  if (soli) return n === 1 ? 'C\'è uno sciopero che di norma non tocca chi viaggia' : `Ci sono ${n} scioperi che di norma non toccano chi viaggia`;
  return n === 1 ? 'Un altro sciopero che di norma non tocca chi viaggia' : `Altri ${n} scioperi che di norma non toccano chi viaggia`;
}
