// Le novità: che cosa è cambiato negli scioperi negli ultimi 30 giorni. I calendari ufficiali mostrano com'è adesso, non
// com'era ieri: la differenza è solo nel nostro archivio (scripts/lib/archivio.mjs), che segna quando uno sciopero compare,
// viene revocato, cambia data o cambia orari. Funzioni senza file e senza rete, provate in test/novita.test.mjs.
import { oggiRoma, aggiungiGiorni } from './date.mjs';

/** Per quanti giorni una novità resta nella pagina. Meno di GIORNI_CONSERVAZIONE dell'archivio, così non ne manca nessuna. */
export const GIORNI_NOVITA = 30;

/** I tipi di novità, nell'ordine in cui si leggono in un giorno: prima quello che libera o sposta un viaggio. */
export const TIPI_NOVITA = {
  revocato: { testo: 'Revocato', classe: 'revocato' },
  tolto: { testo: 'Tolto dal calendario', classe: 'rimosso' },
  rinviato: { testo: 'Rinviato', classe: 'differito' },
  ripristinato: { testo: 'Di nuovo in programma', classe: 'confermato' },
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
 * Di un giorno conta com'è finita: uno sciopero segnato come revocato alle 14 e di nuovo in programma alle 15 non è una
 * novità, uno comparso e subito revocato è solo revocato. Un rinvio conta sempre, anche quando arriva insieme al ritorno in
 * calendario: la data è cambiata. eventi: quelli di uno sciopero in un giorno, in ordine di tempo.
 */
function nettoDelGiorno(eventi) {
  const stati = eventi.filter((x) => ESCE.has(x.tipo) || x.tipo === 'ripristinato');
  const nuovo = eventi.find((x) => x.tipo === 'nuovo');
  const primo = stati[0], ultimo = stati[stati.length - 1];
  if (ultimo?.tipo === 'rinviato' || (stati.length && ESCE.has(ultimo.tipo) && (nuovo || ESCE.has(primo.tipo)))) return ultimo;
  if (nuovo) return nuovo;
  if (stati.length && !ESCE.has(ultimo.tipo) && !ESCE.has(primo.tipo)) return ultimo;
  return eventi.filter((x) => x.tipo === 'orari').pop() ?? null;
}

/**
 * Le novità degli ultimi giorni, dalla più recente.
 * Il giorno in cui l'archivio è nato non conta: quegli scioperi c'erano già, li abbiamo solo letti per la prima volta.
 * Non è «nuovo» nemmeno lo sciopero che ne sostituisce uno rinviato: la novità è il rinvio, sull'altro.
 * @returns {Array<{ giorno, quando, tipo, sciopero }>} giorno nel fuso di Roma, quando istante ISO, sciopero dell'archivio
 */
export function novitaDi(archivio, oggi, giorni = GIORNI_NOVITA) {
  const dal = aggiungiGiorni(oggi, -giorni);
  const primoVisto = archivio.scioperi.map((s) => s.visto_prima).filter(Boolean).sort()[0];
  const nascita = primoVisto ? giornoDi(primoVisto) : null;
  const uscita = [];
  for (const s of archivio.scioperi) {
    const eventi = [];
    if (s.visto_prima && giornoDi(s.visto_prima) !== nascita && !s.differito_da) eventi.push({ giorno: giornoDi(s.visto_prima), quando: s.visto_prima, tipo: 'nuovo' });
    for (const voce of s.storia || []) {
      const tipo = tipoDaStoria(voce);
      if (tipo) eventi.push({ giorno: giornoDi(voce.quando), quando: voce.quando, tipo });
    }
    for (const delGiorno of Map.groupBy(eventi, (x) => x.giorno).values()) {
      const x = nettoDelGiorno(delGiorno);
      if (x && x.giorno >= dal && x.giorno <= oggi) uscita.push({ ...x, sciopero: s });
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

/** C'è almeno una novità che nella versione di prima non c'era? Quelle che escono per vecchiaia non contano. */
export function novitaNuove(prima, dopo) {
  const gia = new Set(novitaDi(prima.archivio, prima.oggi).map(chiaveNovita));
  return novitaDi(dopo.archivio, dopo.oggi).some((n) => !gia.has(chiaveNovita(n)));
}
