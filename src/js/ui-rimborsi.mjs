// «Prepara la richiesta» nella pagina /rimborsi/: dice cosa chiedere e prepara il testo da copiare. Tutto nel browser,
// nessun dato inviato. Le regole sono le stesse della pagina (scripts/lib/rimborsi.mjs), con le stesse fonti ufficiali.
import { el } from './dom.mjs';
import { dataBreve, isoValida } from './date.mjs';

const LINK = {
  trenitalia: { testo: 'Trenitalia: come chiedere un rimborso', url: 'https://www.trenitalia.com/it/informazioni/richiesta-di-rimborso.html' },
  italo: { testo: 'Italo: termini e condizioni', url: 'https://www.italotreno.com/it/termini-condizioni' },
  ue: { testo: 'Diritti dei passeggeri aerei (Unione europea)', url: 'https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_it.htm' },
};

const FATTI = {
  treno: [
    ['rinuncia', 'Non parto per lo sciopero (prima della partenza)'],
    ['cancellato', 'Il treno è stato cancellato'],
    ['ritardo60', 'Il treno è arrivato con 60-119 minuti di ritardo'],
    ['ritardo120', 'Il treno è arrivato con 120 minuti di ritardo o più'],
  ],
  aereo: [['cancellato', 'Il volo è stato cancellato']],
};

/** Cosa spetta e il testo della richiesta, per il caso scelto. Solo regole verificate nelle fonti della pagina. */
export function richiesta({ mezzo, fatto, chi = 'non-so', distanza = '250', data = '', numero = '' }) {
  const quando = data && isoValida(data) ? `del ${dataBreve(data)} ${data.slice(0, 4)}` : 'del [data]';
  const n = numero ? String(numero).replace(/[^A-Za-z0-9 ]/g, '').slice(0, 12) : '[numero]';
  const pnr = 'Codice del biglietto (PNR): [inserisci il codice].';
  const fine = 'Chiedo il rimborso sullo stesso mezzo di pagamento. Grazie.';
  const ue782 = 'regolamento (UE) 2021/782';
  if (mezzo === 'aereo') {
    const euro = { 250: '250', 400: '400', 600: '600' }[distanza] || '250';
    const base = [`Rimborso del biglietto entro 7 giorni, oppure un volo alternativo (regolamento (CE) n. 261/2004, articolo 8).`, 'Nell\'attesa, pasti, bevande e, se serve, l\'albergo (articolo 9).'];
    const compensa = `Compensazione di ${euro} euro (articolo 7), che può essere dimezzata se ti offrono un volo alternativo che arriva poco dopo il tuo. Non spetta se ti hanno avvisato almeno due settimane prima.`;
    if (chi === 'compagnia') {
      return { spetta: [...base, compensa], dove: LINK.ue, testo: `Buongiorno, il volo ${n} ${quando} è stato cancellato a causa dello sciopero del vostro personale. Ai sensi degli articoli 5, 7 e 8 del regolamento (CE) n. 261/2004 chiedo il rimborso del biglietto e la compensazione pecuniaria di ${euro} euro. La Corte di giustizia dell'Unione europea, con la sentenza del 23 marzo 2021 nella causa C-28/20, ha stabilito che lo sciopero del personale del vettore indetto da un sindacato non è una circostanza eccezionale. Codice di prenotazione: [inserisci il codice]. Grazie.` };
    }
    if (chi === 'esterni') {
      return { spetta: [...base, 'Di solito niente compensazione: lo sciopero di controllori di volo o personale dell\'aeroporto è un evento esterno alla compagnia.'], dove: LINK.ue, testo: `Buongiorno, il volo ${n} ${quando} è stato cancellato a causa di uno sciopero. Ai sensi degli articoli 5 e 8 del regolamento (CE) n. 261/2004 chiedo il rimborso del biglietto entro sette giorni. Codice di prenotazione: [inserisci il codice]. Grazie.` };
    }
    return { spetta: [...base, `Se scioperava il personale della compagnia: ${compensa.charAt(0).toLowerCase()}${compensa.slice(1)}`], dove: LINK.ue, testo: `Buongiorno, il volo ${n} ${quando} è stato cancellato a causa di uno sciopero. Ai sensi degli articoli 5 e 8 del regolamento (CE) n. 261/2004 chiedo il rimborso del biglietto entro sette giorni. Se la cancellazione è dovuta allo sciopero del vostro personale, chiedo anche la compensazione pecuniaria di ${euro} euro prevista dall'articolo 7: la Corte di giustizia dell'Unione europea, con la sentenza del 23 marzo 2021 nella causa C-28/20, ha stabilito che quello sciopero non è una circostanza eccezionale. Codice di prenotazione: [inserisci il codice]. Grazie.` };
  }
  const nomeTreno = `il treno ${n} ${quando}`;
  const dove = mezzo === 'italo' ? LINK.italo : LINK.trenitalia;
  if (fatto === 'rinuncia') {
    if (mezzo === 'frecce') return { spetta: ['Rimborso integrale, senza trattenute, del biglietto non usato: puoi chiederlo dalla proclamazione dello sciopero fino alla partenza del treno.'], dove, testo: `Buongiorno, non userò il biglietto per ${nomeTreno} a causa dello sciopero proclamato per quel giorno. Come prevedono le vostre condizioni («I rimborsi»: rimborso integrale in caso di sciopero, dalla dichiarazione dello sciopero fino alla partenza del treno prenotato), chiedo il rimborso integrale, senza trattenute. ${pnr} ${fine}` };
    if (mezzo === 'regionale') return { spetta: ['Rimborso integrale del biglietto, se lo chiedi entro le 23:59 del giorno prima dello sciopero.'], dove, testo: `Buongiorno, rinuncio al viaggio con ${nomeTreno} a causa dello sciopero. Come prevedono le condizioni generali di trasporto del Regionale (punto 8.1), chiedo il rimborso integrale del biglietto. ${pnr} ${fine}` };
    return { spetta: ['Per la rinuncia valgono le condizioni del tuo biglietto Italo: leggi i termini e condizioni di Italo. Se il treno viene cancellato, valgono le regole europee (cancellazione o ritardo).'], dove, testo: `Buongiorno, ho un biglietto per ${nomeTreno}, nel giorno dello sciopero. Vi chiedo se posso avere il rimborso o il cambio gratuito del biglietto, e con quali modalità. ${pnr} Grazie.` };
  }
  if (fatto === 'cancellato') {
    if (mezzo === 'regionale') return { spetta: ['Rimborso integrale del biglietto (condizioni del Regionale, punto 8.1).'], dove, testo: `Buongiorno, ${nomeTreno} è stato soppresso a causa dello sciopero. Come prevedono le condizioni generali di trasporto del Regionale (punto 8.1), chiedo il rimborso integrale del biglietto. ${pnr} ${fine}` };
    return { spetta: [`A scelta: rimborso integrale, proseguire appena possibile o partire un altro giorno senza costi in più (${ue782}, articolo 18).`, 'Nell\'attesa, pasti e bevande e, se serve, una notte in albergo (articolo 20).'], dove, testo: `Buongiorno, ${nomeTreno} è stato cancellato a causa dello sciopero. Ai sensi dell'articolo 18 del ${ue782} chiedo il rimborso integrale del biglietto. ${pnr} ${fine}` };
  }
  const quota = fatto === 'ritardo120' ? '50' : '25';
  const ritardo = fatto === 'ritardo120' ? 'con 120 minuti di ritardo o più' : 'con un ritardo tra 60 e 119 minuti';
  const regola = mezzo === 'regionale' ? `le condizioni generali di trasporto del Regionale (punto 8.7.1) e l'articolo 19 del ${ue782}` : `l'articolo 19 del ${ue782}`;
  return {
    spetta: [`Indennizzo del ${quota}% del prezzo del biglietto (${ue782}, articolo 19). Lo sciopero del personale dell'impresa ferroviaria non lo esclude (articolo 19, paragrafo 10). Non spetta se sapevi del ritardo prima di comprare il biglietto.`],
    dove,
    testo: `Buongiorno, il treno ${n} ${quando} è arrivato a destinazione ${ritardo}, a causa dello sciopero. Secondo ${regola} chiedo l'indennizzo del ${quota}% del prezzo del biglietto; come prevede il paragrafo 10 dell'articolo 19, lo sciopero del personale dell'impresa ferroviaria non esclude l'indennizzo. ${pnr} Chiedo il pagamento in denaro. Grazie.`,
  };
}

/** Avvia il modulo della pagina /rimborsi/. */
export function avviaRimborsi(sezione) {
  const selMezzo = sezione.querySelector('#r-mezzo');
  const selFatto = sezione.querySelector('#r-fatto');
  const selChi = sezione.querySelector('#r-chi');
  const selDist = sezione.querySelector('#r-distanza');
  const inData = sezione.querySelector('#r-data');
  const inNumero = sezione.querySelector('#r-numero');
  const esito = sezione.querySelector('#richiesta-esito');
  const boxChi = sezione.querySelector('#r-chi-box');
  const boxDist = sezione.querySelector('#r-distanza-box');
  const form = sezione.querySelector('#richiesta-form');
  if (!selMezzo || !selFatto || !esito) return;
  const riempiFatti = () => {
    const aereo = selMezzo.value === 'aereo';
    const scelto = selFatto.value;
    selFatto.replaceChildren(...FATTI[aereo ? 'aereo' : 'treno'].map(([v, t]) => el('option', { value: v, selected: v === scelto }, t)));
    if (boxChi) boxChi.hidden = !aereo;
    if (boxDist) boxDist.hidden = !aereo;
  };
  const disegna = () => {
    const r = richiesta({ mezzo: selMezzo.value, fatto: selFatto.value, chi: selChi && selChi.value, distanza: selDist && selDist.value, data: inData && inData.value, numero: inNumero && inNumero.value });
    const area = el('textarea', { class: 'testo-richiesta', id: 'richiesta-testo' });
    area.readOnly = true;
    area.value = r.testo;
    const copia = el('button', { type: 'button', class: 'btn btn-piccolo' }, 'Copia il testo');
    copia.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(area.value); copia.textContent = 'Testo copiato'; } catch { area.select(); copia.textContent = 'Seleziona e copia'; }
    });
    esito.className = 'esito';
    esito.replaceChildren(
      el('h3', null, 'Cosa ti spetta'),
      el('ul', { class: 'esito-frasi' }, r.spetta.map((x) => el('li', null, x))),
      el('h3', null, 'Testo da copiare'),
      el('p', { class: 'nota' }, 'Sostituisci le parti tra parentesi quadre, poi incollalo nel modulo dell\'azienda.'),
      area,
      el('div', { class: 'esito-azioni' }, copia, el('a', { class: 'btn btn-secondario btn-piccolo', href: r.dove.url, rel: 'noopener' }, r.dove.testo)));
  };
  selMezzo.addEventListener('change', () => { riempiFatti(); disegna(); });
  for (const x of [selFatto, selChi, selDist, inData, inNumero]) if (x) x.addEventListener(x.tagName === 'INPUT' && x.type === 'text' ? 'input' : 'change', disegna);
  if (form) form.addEventListener('submit', (ev) => { ev.preventDefault(); disegna(); });
  riempiFatti();
  disegna();
}
