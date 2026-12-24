#!/usr/bin/env node
// Tiene in pari lo storico degli scioperi: data/storico.csv (dal Ministero) e data/revoche.csv (dalla Commissione di garanzia).
// Lo chiama scripts/aggiorna-italia.sh una volta al giorno, quando c'è già qualcosa da pubblicare. Lo storico è un di più: se
// una fonte non risponde restano i suoi numeri di prima, e l'aggiornamento degli scioperi in calendario va avanti lo stesso.
// Non usa dipendenze esterne: solo Node.js.
//
// Uso:  node scripts/aggiorna-storico.mjs
// Variabili d'ambiente (facoltative), le stesse di aggiorna.mjs: DATA_DIR, FONTE_URL, RISERVA_URL, TIMEOUT_MS, ADESSO.
//
// Codici di uscita: 0 = i file sono validi (cambiati o no), 1 = nessuna delle due fonti si è letta, o i dati non tornano: i file
// non sono stati toccati.
import { readFileSync, writeFileSync, renameSync, existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scarica as scaricaPagina, senzaIndirizzi } from './aggiorna.mjs';
import { leggiCsv, scriviCsv, creaStorico, COLONNE_STORICO, COLONNE_REVOCHE } from './lib/storico.mjs';
import { storicoDalMinistero, revocheDallaCommissione } from './lib/storico-fonti.mjs';
import { oggiRoma } from './lib/date.mjs';

const LIMITE_PAGINA = 3_000_000;
/** Oltre questo tempo si smette: gli scioperi in calendario aspettano questo script per essere pubblicati. */
const SCADENZA_MS = 180_000;

function scriviIntero(percorso, testo) {
  writeFileSync(`${percorso}.nuovo`, testo);
  renameSync(`${percorso}.nuovo`, percorso);
}

/**
 * Aggiorna i due file. Ogni fonte per conto suo: se una non si legge, resta il file di prima.
 * @param {object} o - { dataDir, oggi, scarica: (url) => Promise<string>, fonteUrl, riservaUrl, minimi, log }: gli indirizzi null
 *   sono quelli ufficiali
 * @returns {Promise<{ cambiati: string[], errori: string[] }>}
 */
export async function aggiornaStorico({ dataDir, oggi, scarica, fonteUrl = null, riservaUrl = null, minimi = undefined, log = console.error }) {
  const file = { storico: join(dataDir, 'storico.csv'), revoche: join(dataDir, 'revoche.csv') };
  if (!existsSync(file.storico) || !existsSync(file.revoche)) { log('Storico: in questa cartella non c\'è, niente da aggiornare.'); return { cambiati: [], errori: [] }; }
  const prima = { storico: readFileSync(file.storico, 'utf8'), revoche: readFileSync(file.revoche, 'utf8') };
  const dopo = { ...prima };
  const errori = [];
  const prova = async (nome, chi, fn) => {
    try { dopo[nome] = await fn(leggiCsv(prima[nome])); } catch (e) {
      errori.push(nome);
      log(`Storico, ${chi}: non aggiornato (${senzaIndirizzi(e.message)}). Restano i numeri di prima.`);
    }
  };
  await prova('storico', 'Ministero', async (righe) => scriviCsv(COLONNE_STORICO, await storicoDalMinistero(righe, { oggi, scarica, base: fonteUrl })));
  // Un indirizzo vuoto spegne la seconda fonte, come in aggiorna.mjs (le prove con una fonte finta).
  if (riservaUrl !== '') await prova('revoche', 'Commissione di garanzia', async (righe) => scriviCsv(COLONNE_REVOCHE, await revocheDallaCommissione(righe, { oggi, scarica, base: riservaUrl })));
  // Prima di scrivere: con questi due file il sito deve poter fare i suoi conti. Se no, non si tocca niente.
  const aziende = JSON.parse(readFileSync(new URL('../data/aziende_storico.json', import.meta.url), 'utf8')).aziende;
  const st = creaStorico({ storicoCsv: dopo.storico, revocheCsv: dopo.revoche, aziende, oggi, ...(minimi ? { minimi } : {}) });
  const cambiati = Object.keys(file).filter((k) => dopo[k] !== prima[k]);
  for (const k of cambiati) scriviIntero(file[k], dopo[k]);
  log(`Storico: ${st.righe.length} scioperi del Ministero fino al ${st.al}, ${st.revoche.length} della Commissione fino al ${st.revocheAl}; ${cambiati.length ? `cambiati ${cambiati.join(' e ')}` : 'nessun cambiamento'}.`);
  return { cambiati, errori };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  setTimeout(() => { console.error('Storico: le fonti sono troppo lente, smetto. Restano i numeri di prima.'); process.exit(1); }, SCADENZA_MS).unref();
  const timeoutMs = Number(process.env.TIMEOUT_MS) || 20000;
  aggiornaStorico({
    dataDir: process.env.DATA_DIR || 'data',
    oggi: oggiRoma(process.env.ADESSO ? new Date(process.env.ADESSO) : new Date()),
    fonteUrl: process.env.FONTE_URL || null,
    riservaUrl: process.env.RISERVA_URL ?? (process.env.FONTE_URL ? '' : null),
    scarica: async (url) => (await scaricaPagina(url, { timeoutMs, accept: 'text/html', limite: LIMITE_PAGINA })).testo,
  }).then(({ errori }) => { process.exitCode = errori.length === 2 ? 1 : 0; }, (e) => {
    console.error(`Storico non aggiornato: ${senzaIndirizzi(e.message)}. Restano i numeri di prima.`);
    process.exitCode = 1;
  });
}
