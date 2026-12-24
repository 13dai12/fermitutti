// Le novità: che cosa è cambiato negli scioperi negli ultimi 30 giorni. I calendari ufficiali mostrano com'è adesso, non
// com'era ieri: la differenza è solo nel nostro archivio (scripts/lib/archivio.mjs), che segna quando uno sciopero compare,
// viene revocato, cambia data o cambia orari. Funzioni senza file e senza rete, provate in test/novita.test.mjs.
import { oggiRoma, aggiungiGiorni } from './date.mjs';
import { perPasseggeri } from '../../src/js/filtri.mjs';

/** Per quanti giorni una novità resta nella pagina. Meno di GIORNI_CONSERVAZIONE dell'archivio, così non ne manca nessuna. */
export const GIORNI_NOVITA = 30;
/** Quante novità nel riquadro della home. */
const IN_HOME = 4;

/** I tipi di novità, nell'ordine in cui si leggono in un giorno: prima quello che libera o sposta un viaggio. */
export const TIPI_NOVITA = {
  revocato: { testo: 'Revocato', classe: 'revocato' },
  tolto: { testo: 'Tolto dal calendario', classe: 'rimosso' },
  rinviato: { testo: 'Rinviato', classe: 'differito' },
  ripristinato: { testo: 'Di nuovo in programma', classe: 'confermato' },
  corretto: { testo: 'Non è revocato', classe: 'confermato' },
  nuovo: { testo: 'Nuovo', classe: 'confermato' },
  orari: { testo: 'Orari cambiati', classe: 'differito' },
};
const ORDINE = Object.keys(TIPI_NOVITA);
/** Le novità che tolgono lo sciopero da quel giorno. */
const ESCE = new Set(['revocato', 'tolto', 'rinviato']);

const giornoDi = (istante) => oggiRoma(new Date(istante));

/** Da una voce della storia al tipo di novità. null se per chi viaggia non cambia niente: note, sindacati, nome del settore. */
function tipoDaStoria(voce) {
  if (voce.tipo === 'modificato') return /\b(modalita|inizio|fine)\b/.test(voce.testo) ? 'orari' : null;
  return { revocato: 'revocato', rimosso: 'tolto', differito: 'rinviato', ripristinato: 'ripristinato' }[voce.tipo] ?? null;
}

/**
 * Le revoche che non c'erano. Uno sciopero sparito dal calendario del Ministero lo diamo per revocato; se poi la Commissione di
 * garanzia scrive che è ancora in programma, non è «tornato»: era un nostro errore. Successo dal 23 novembre al 24 dicembre 2026
 * con gli scioperi del 2 e 3 febbraio 2027, che il Ministero aveva riunito in uno solo. Vale solo per una revoca dedotta: quella scritta da una fonte
 * ufficiale c'è stata davvero. Restituisce le voci della storia da non raccontare e quelle che le correggono. Se la revoca
 * sbagliata è durata meno di un giorno non si racconta niente, come per quelle vere (nettoDelGiorno).
 */
function revocheSmentite(storia) {
  const maiAvvenute = new Set(), correzioni = new Set();
  let uscita = null;
  for (const voce of storia) {
    if (voce.tipo === 'revocato' || voce.tipo === 'rimosso') uscita = voce;
    else if (voce.tipo === 'ripristinato') {
      if (uscita && /^Non è più presente nel calendario ufficiale/.test(uscita.testo) && /non è revocato/.test(voce.testo)) { maiAvvenute.add(uscita); (giornoDi(uscita.quando) === giornoDi(voce.quando) ? maiAvvenute : correzioni).add(voce); }
      uscita = null;
    }
  }
  return { maiAvvenute, correzioni };
}

/**
 * Di un giorno conta com'è finita: uno sciopero segnato come revocato alle 14 e di nuovo in programma alle 15 non è una
 * novità, uno comparso e subito revocato è solo revocato. Un rinvio conta sempre, anche quando arriva insieme al ritorno in
 * calendario: la data è cambiata. E conta la revoca arrivata lo stesso giorno di una nostra correzione: quella di prima non c'era
 * mai stata, questa sì. eventi: quelli di uno sciopero in un giorno, in ordine di tempo.
 */
function nettoDelGiorno(eventi) {
  const stati = eventi.filter((x) => ESCE.has(x.tipo) || x.tipo === 'ripristinato' || x.tipo === 'corretto');
  const nuovo = eventi.find((x) => x.tipo === 'nuovo');
  const primo = stati[0], ultimo = stati[stati.length - 1];
  if (ultimo?.tipo === 'rinviato' || (stati.length && ESCE.has(ultimo.tipo) && (nuovo || ESCE.has(primo.tipo) || primo.tipo === 'corretto'))) return ultimo;
  if (nuovo) return nuovo;
  if (stati.length && !ESCE.has(ultimo.tipo) && !ESCE.has(primo.tipo)) return ultimo;
  return eventi.filter((x) => x.tipo === 'orari').pop() ?? null;
}

/**
 * Le novità degli ultimi giorni, dalla più recente.
 * Il giorno in cui l'archivio è nato non conta: quegli scioperi c'erano già, li abbiamo solo letti per la prima volta.
 * Non è «nuovo» nemmeno lo sciopero che ne sostituisce uno rinviato: la novità è il rinvio, sull'altro.
 * @returns {Array<{ giorno, quando, tipo, tornato: boolean, sciopero }>} giorno nel fuso di Roma, quando istante ISO, sciopero
 *   dell'archivio; tornato: revocato o rinviato quel giorno, ma poi è rientrato nel calendario
 */
export function novitaDi(archivio, oggi, giorni = GIORNI_NOVITA) {
  const dal = aggiungiGiorni(oggi, -giorni);
  const primoVisto = archivio.scioperi.map((s) => s.visto_prima).filter(Boolean).sort()[0];
  const nascita = primoVisto ? giornoDi(primoVisto) : null;
  const uscita = [];
  for (const s of archivio.scioperi) {
    const eventi = [];
    if (s.visto_prima && giornoDi(s.visto_prima) !== nascita && !s.differito_da) eventi.push({ giorno: giornoDi(s.visto_prima), quando: s.visto_prima, tipo: 'nuovo' });
    const { maiAvvenute, correzioni } = revocheSmentite(s.storia || []);
    for (const voce of s.storia || []) {
      if (maiAvvenute.has(voce)) continue;
      const tipo = correzioni.has(voce) ? 'corretto' : tipoDaStoria(voce);
      if (tipo) eventi.push({ giorno: giornoDi(voce.quando), quando: voce.quando, tipo });
    }
    const ritorni = eventi.filter((x) => x.tipo === 'ripristinato').map((x) => x.quando);
    for (const delGiorno of Map.groupBy(eventi, (x) => x.giorno).values()) {
      const x = nettoDelGiorno(delGiorno);
      if (x && x.giorno >= dal && x.giorno <= oggi) uscita.push({ ...x, tornato: ESCE.has(x.tipo) && ritorni.some((quando) => quando > x.quando), sciopero: s });
    }
  }
  return uscita.sort((a, b) => b.giorno.localeCompare(a.giorno) || ORDINE.indexOf(a.tipo) - ORDINE.indexOf(b.tipo)
    || a.sciopero.inizio.localeCompare(b.sciopero.inizio) || a.sciopero.slug.localeCompare(b.sciopero.slug));
}

/** Ciò che distingue una novità da un'altra: serve al feed e a chi confronta due versioni dei dati (scripts/lib/indexnow.mjs). */
export const chiaveNovita = (n) => `${n.sciopero.slug}/${n.tipo}/${n.giorno}`;

/** L'istante dell'ultima novità, per il lastmod della sitemap; null se non ce ne sono. */
export function ultimaNovita(novita) {
  return novita.map((n) => n.quando).sort().pop() ?? null;
}

/** Le novità da mostrare in /novita/, ognuna con il suo sciopero compatto (campo c). compatti: Map per codice. */
export function novitaVisibili(archivio, oggi, compatti) {
  return novitaDi(archivio, oggi).filter((n) => !n.sciopero.esclude_trasporti).map((n) => ({ ...n, c: compatti.get(n.sciopero.id) }));
}

/** Quelle nel riquadro della home: le ultime, sugli scioperi che devono ancora finire e toccano chi viaggia. */
export const novitaInHome = (visibili, oggi) => visibili.filter((n) => n.c.a >= oggi && perPasseggeri(n.c)).slice(0, IN_HOME);

/**
 * Le pagine che mostrano una novità che nella versione di prima non mostravano: '/novita/' e '/'. Quelle che escono per
 * vecchiaia non contano. prima e dopo: { archivio, oggi, compatti: Map per codice }.
 */
export function pagineConNovita(prima, dopo) {
  const di = ({ archivio, oggi, compatti }) => { const tutte = novitaVisibili(archivio, oggi, compatti); return { '/novita/': tutte, '/': novitaInHome(tutte, oggi) }; };
  const vecchie = di(prima);
  return Object.entries(di(dopo)).filter(([p, novita]) => {
    const gia = new Set(vecchie[p].map(chiaveNovita));
    return novita.some((n) => !gia.has(chiaveNovita(n)));
  }).map(([p]) => p);
}
