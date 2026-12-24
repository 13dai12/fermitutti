// Dalle due fonti ufficiali alle righe dello storico (data/storico.csv e data/revoche.csv; i conti sono in storico.mjs).
// Si rilegge solo il periodo recente: il resto del passato non cambia più. Tutto ciò che arriva è NON fidato: le pulizie sono
// quelle di mit.mjs e cgsse.mjs, e una riga con del markup blocca tutta la lettura. Provate in test/storico.test.mjs.
import { leggiCalendarioMit, statoMit, ErroreMit } from './mit.mjs';
import { leggiPeriodo, analizzaDettaglio, ErroreCgsse } from './cgsse.mjs';
import { COLONNE_STORICO } from './storico.mjs';
import { daItaliana, aggiungiGiorni, differenzaGiorni } from './date.mjs';

/** Giorni da rileggere. Il Ministero scrive l'esito da uno a dieci giorni dopo lo sciopero, e ogni tanto corregge una riga. */
export const GIORNI_MIT = 90;
export const GIORNI_COMMISSIONE = 45;
/** Uno sciopero più lungo è un errore di battitura nella data di fine (uno del 2017 «finisce» nel 2107): vale il primo giorno. */
const DURATA_MASSIMA = 60;
/** Se del periodo riletto torna meno di questa parte delle righe, la lettura non è completa: si tengono quelle di prima. */
const QUOTA_MINIMA = 0.8;
/** Date di revoca lette al massimo in un giorno, una pagina ciascuna. Le altre si leggono il giorno dopo. */
const MASSIMO_DETTAGLI = 40;
/** Qualche pagina può non leggersi (si riprova il giorno dopo); se sono di più, è la Commissione che non risponde. */
const DETTAGLI_ILLEGGIBILI = 2;

/** L'esito scritto dal Ministero. Uno stato mai visto resta «in attesa»: non entra nei conti finché non lo si capisce. */
export function esitoDi(stato) {
  if (/^\s*effettuat/i.test(String(stato ?? ''))) return 'fatto';
  return statoMit(stato) === 'revocato' ? 'ritirato' : 'in attesa';
}

/** Una riga del calendario del Ministero nel formato di data/storico.csv, o null se la data di inizio non si legge. */
export function rigaStorico(c) {
  const inizio = daItaliana(c.inizio);
  if (!inizio) return null;
  let fine = daItaliana(c.fine);
  if (!fine || fine < inizio || differenzaGiorni(inizio, fine) > DURATA_MASSIMA) fine = inizio;
  return {
    inizio, fine, esito: esitoDi(c.stato), settore: c.settore, rilevanza: c.rilevanza, regione: c.regione, provincia: c.provincia,
    sindacati: c.sindacati, categoria: c.categoria, modalita: c.modalita, proclamazione: daItaliana(c.proclamazione) ?? '',
  };
}

const chiave = (r) => COLONNE_STORICO.map((k) => r[k]).join('\u0001');
/** Sempre lo stesso ordine, per data e poi per tutto il resto: così da un giorno all'altro cambiano solo le righe nuove. */
export const inOrdine = (righe) => righe.map((r) => [chiave(r), r]).sort(([a], [b]) => (a < b ? -1 : (a > b ? 1 : 0))).map(([, r]) => r);

/** Le righe vecchie prima del giorno `dal`, più quelle appena lette. Errore se ne mancano troppe: la lettura non è completa. */
export function sostituisciPeriodo(vecchie, nuove, dal) {
  const prima = vecchie.filter((r) => r.inizio < dal);
  const attese = vecchie.length - prima.length;
  if (nuove.length < attese * QUOTA_MINIMA) throw new ErroreMit('incompleto', `lette ${nuove.length} righe dal ${dal}, prima erano ${attese}`);
  return inOrdine([...prima, ...nuove]);
}

/** data/storico.csv aggiornato: rilegge dal Ministero gli scioperi degli ultimi GIORNI_MIT giorni, fino a ieri. */
export async function storicoDalMinistero(vecchie, { oggi, scarica, base }) {
  const dal = aggiungiGiorni(oggi, -GIORNI_MIT), al = aggiungiGiorni(oggi, -1);
  const { righe } = await leggiCalendarioMit({ ...(base ? { base } : {}), scarica, periodo: { dal, al } });
  if (righe.some((r) => r.sospetti.length)) throw new ErroreMit('markup', 'markup o link non attesi in una riga del Ministero');
  // Le copie esatte (stessi dati in ogni campo) sono errori di chi le ha inserite: ne vale una.
  const uniche = [...new Map(righe.map((r) => [JSON.stringify(r.campi), r.campi])).values()];
  const nuove = uniche.map(rigaStorico).filter((r) => r && r.inizio >= dal && r.fine < oggi);
  return sostituisciPeriodo(vecchie, nuove, dal);
}

/**
 * data/revoche.csv aggiornato: rilegge dalla Commissione gli ultimi GIORNI_COMMISSIONE giorni. Qui ogni sciopero ha un numero,
 * quindi le righe lette si aggiungono o prendono il posto delle vecchie, e nessuna sparisce. Il giorno della revoca è solo
 * nella pagina dello sciopero: si legge quella dei ritirati che non ce l'hanno ancora. Se il tempo finisce lì (errore con
 * `scaduto`) l'elenco è già buono: le date che mancano si leggono il giorno dopo.
 */
export async function revocheDallaCommissione(vecchie, { oggi, scarica, base, avvisi = [] }) {
  const dal = aggiungiGiorni(oggi, -GIORNI_COMMISSIONE), al = aggiungiGiorni(oggi, -1);
  const letti = (await leggiPeriodo({ dal, al, scarica, avvisi, ...(base ? { base } : {}) })).filter((r) => r.data.da >= dal && r.data.da <= al);
  const attese = vecchie.filter((r) => r.inizio >= dal && r.inizio <= al).length;
  if (letti.length < attese * QUOTA_MINIMA) throw new ErroreCgsse(`letti ${letti.length} scioperi dal ${dal}, prima erano ${attese}`);
  const perCodice = new Map(vecchie.map((r) => [r.codice, r]));
  let dettagli = 0, illeggibili = 0;
  for (const r of letti) {
    const vecchia = perCodice.get(r.nodo);
    let revoca = r.revocato && vecchia?.esito === 'ritirato' ? vecchia.revoca : '';
    if (r.revocato && !revoca && dettagli < MASSIMO_DETTAGLI) {
      dettagli += 1;
      try { revoca = analizzaDettaglio(await scarica(r.pagina)).revoca ?? ''; } catch (e) {
        if (e.scaduto) dettagli = MASSIMO_DETTAGLI;
        else if (++illeggibili > DETTAGLI_ILLEGGIBILI) throw e;
      }
    }
    perCodice.set(r.nodo, { codice: r.nodo, inizio: r.data.da, settore: r.settore, generale: r.generale ? '1' : '', esito: r.revocato ? 'ritirato' : 'fatto', revoca });
  }
  return [...perCodice.values()].sort((a, b) => a.inizio.localeCompare(b.inizio) || a.codice - b.codice);
}
