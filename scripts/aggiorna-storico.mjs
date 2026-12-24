#!/usr/bin/env node
// Tiene in pari lo storico degli scioperi: data/storico.csv (dal Ministero) e data/revoche.csv (dalla Commissione di garanzia).
// Lo chiama scripts/aggiorna-italia.sh una volta al giorno, quando c'è già qualcosa da pubblicare. Lo storico è un di più: se
// una fonte non risponde restano i suoi numeri di prima, e l'aggiornamento degli scioperi in calendario va avanti lo stesso.
// Non usa dipendenze esterne: solo Node.js.
//
// Uso:  node scripts/aggiorna-storico.mjs
// Variabili d'ambiente (facoltative), le stesse di aggiorna.mjs: DATA_DIR, FONTE_URL, RISERVA_URL, TIMEOUT_MS, ADESSO.
//
// Codici di uscita: 0 = almeno una fonte si è letta (i file sono sempre validi, cambiati o no), 1 = nessuna: i file sono quelli
// di prima.
import { readFileSync, writeFileSync, renameSync, existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scarica as scaricaPagina, senzaIndirizzi } from './aggiorna.mjs';
import { leggiCsv, scriviCsv, creaStorico, COLONNE_STORICO, COLONNE_REVOCHE } from './lib/storico.mjs';
import { storicoDalMinistero, revocheDallaCommissione } from './lib/storico-fonti.mjs';
import { oggiRoma } from './lib/date.mjs';

const LIMITE_PAGINA = 3_000_000;
/** Quanto può durare la lettura di ogni fonte: gli scioperi in calendario aspettano questo script per essere pubblicati. */
const TEMPI_MS = { storico: 60_000, revoche: 100_000 };
/** Se nonostante questo qualcosa resta appeso, si chiude tutto. È il tempo contato da LIMITE_STORICO in aggiorna-italia.sh. */
const SCADENZA_MS = 180_000;

function scriviIntero(percorso, testo) {
  writeFileSync(`${percorso}.nuovo`, testo);
  renameSync(`${percorso}.nuovo`, percorso);
}

/** La stessa lettura, ma con un tempo totale: quando è finito, la pagina dopo è un errore come gli altri. */
function conTempo(scarica, ms) {
  const fine = Date.now() + ms;
  return async (url) => {
    const resta = fine - Date.now();
    if (resta <= 0) throw Object.assign(new Error(`troppo lenta, non ha finito in ${Math.round(ms / 1000)} secondi`), { scaduto: true });
    return scarica(url, resta);
  };
}

/**
 * Aggiorna i due file. Ogni fonte per conto suo, con il suo tempo, e il suo file si scrive appena è letto e controllato: se
 * l'altra non risponde o è lenta, questo resta.
 * @param {object} o - { dataDir, oggi, scarica: (url, massimoMs) => Promise<string>, fonteUrl, riservaUrl, minimi, tempi, log }: gli
 *   indirizzi null sono quelli ufficiali
 * @returns {Promise<{ cambiati: string[], errori: string[] }>}
 */
export async function aggiornaStorico({ dataDir, oggi, scarica, fonteUrl = null, riservaUrl = null, minimi = undefined, tempi = TEMPI_MS, log = console.error }) {
  const file = { storico: join(dataDir, 'storico.csv'), revoche: join(dataDir, 'revoche.csv') };
  if (!existsSync(file.storico) || !existsSync(file.revoche)) { log('Storico: in questa cartella non c\'è, niente da aggiornare.'); return { cambiati: [], errori: [] }; }
  const testi = { storico: readFileSync(file.storico, 'utf8'), revoche: readFileSync(file.revoche, 'utf8') };
  const aziende = JSON.parse(readFileSync(new URL('../data/aziende_storico.json', import.meta.url), 'utf8')).aziende;
  const cambiati = [], errori = [];
  const aggiorna = async (nome, chi, leggi) => {
    try {
      const nuovi = { ...testi, [nome]: await leggi(leggiCsv(testi[nome]), conTempo(scarica, tempi[nome])) };
      // Prima di scrivere: con questi due file il sito deve poter fare i suoi conti.
      const st = creaStorico({ storicoCsv: nuovi.storico, revocheCsv: nuovi.revoche, aziende, oggi, ...(minimi ? { minimi } : {}) });
      const cambiato = nuovi[nome] !== testi[nome];
      if (cambiato) { scriviIntero(file[nome], nuovi[nome]); testi[nome] = nuovi[nome]; cambiati.push(nome); }
      const [quanti, al] = nome === 'storico' ? [st.righe.length, st.al] : [st.revoche.length, st.revocheAl];
      log(`Storico, ${chi}: ${quanti} scioperi fino al ${al}, ${cambiato ? 'aggiornato' : 'nessun cambiamento'}.`);
    } catch (e) {
      errori.push(nome);
      log(`Storico, ${chi}: non aggiornato (${senzaIndirizzi(e.message)}). Restano i numeri di prima.`);
    }
  };
  await aggiorna('storico', 'Ministero', async (righe, scaricaPagina) => scriviCsv(COLONNE_STORICO, await storicoDalMinistero(righe, { oggi, scarica: scaricaPagina, base: fonteUrl })));
  // Un indirizzo vuoto spegne la seconda fonte, come in aggiorna.mjs (le prove con una fonte finta).
  if (riservaUrl !== '') {
    await aggiorna('revoche', 'Commissione di garanzia', async (righe, scaricaPagina) => {
      const avvisi = [];
      const nuove = await revocheDallaCommissione(righe, { oggi, scarica: scaricaPagina, base: riservaUrl, avvisi });
      for (const a of new Set(avvisi)) log(`Storico, Commissione di garanzia: ${a}.`);
      return scriviCsv(COLONNE_REVOCHE, nuove);
    });
  }
  return { cambiati, errori };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  // Quello che è già scritto è controllato e resta: si esce senza errore.
  setTimeout(() => { console.error('Storico: una fonte non risponde, smetto.'); process.exit(0); }, SCADENZA_MS).unref();
  const timeoutMs = Number(process.env.TIMEOUT_MS) || 20000;
  const riservaUrl = process.env.RISERVA_URL ?? (process.env.FONTE_URL ? '' : null);
  aggiornaStorico({
    dataDir: process.env.DATA_DIR || 'data',
    oggi: oggiRoma(process.env.ADESSO ? new Date(process.env.ADESSO) : new Date()),
    fonteUrl: process.env.FONTE_URL || null,
    riservaUrl,
    scarica: async (url, massimoMs) => (await scaricaPagina(url, { timeoutMs: Math.min(timeoutMs, massimoMs), accept: 'text/html', limite: LIMITE_PAGINA })).testo,
  }).then(({ errori }) => { process.exitCode = errori.length === (riservaUrl === '' ? 1 : 2) ? 1 : 0; }, (e) => {
    console.error(`Storico non aggiornato: ${senzaIndirizzi(e.message)}. Restano i numeri di prima.`);
    process.exitCode = 1;
  });
}
