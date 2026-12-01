#!/usr/bin/env node
// Avvisa Bing e gli altri motori che usano IndexNow (Yandex, Seznam, Naver, Yep...) quando le pagine del sito cambiano.
// Google non usa IndexNow: a Google basta la sitemap. Lo avvia GitHub a ogni invio su main (.github/workflows/indexnow.yml).
//   - Codice cambiato (o fasce, luoghi, settori): tutte le pagine della sitemap.
//   - Solo dati: le pagine il cui contenuto è cambiato davvero (scripts/lib/indexnow.mjs).
//   - Nessun file del sito cambiato: niente.
// Prima di mandare aspetta che Cloudflare abbia pubblicato quel commit (impronta_commit in /dati/stato.json).
// Uso: PRIMA=<commit> DOPO=<commit> node scripts/indexnow.mjs [--prova]
//   senza PRIMA (avvio a mano): tutte le pagine della sitemap; --prova: mostra le pagine senza aspettare e senza mandare.
// Nessuna dipendenza npm e nessun segreto: la chiave IndexNow è pubblica per definizione (vedi config/sito.mjs).
import { execFileSync } from 'node:child_process';
import configSito from '../config/sito.mjs';
import { oggiRoma } from './lib/date.mjs';
import { improntaCommit, pagineCambiate, tipoDiCambio, indirizziSitemap } from './lib/indexnow.mjs';

const ENDPOINT = 'https://api.indexnow.org/indexnow';
const prova = process.argv.includes('--prova');
const base = configSito.urlBase;
const log = (m) => console.log(m);
const avviso = (m) => console.log(`::warning::${m}`);

function git(...argomenti) {
  return execFileSync('git', argomenti, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
const commitValido = (c) => /^[0-9a-f]{40}$/.test(c || '') && !/^0+$/.test(c);
function esiste(commit) {
  try { git('cat-file', '-e', `${commit}^{commit}`); return true; } catch { return false; }
}

/** Dati e giorno di costruzione (fuso di Roma, dall'ora del commit) di una versione del sito. */
function versione(commit) {
  return {
    archivio: JSON.parse(git('show', `${commit}:data/scioperi.json`)),
    oggi: oggiRoma(new Date(git('log', '-1', '--format=%cI', commit))),
  };
}

async function leggi(url, tipo = 'json') {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'fermitutti-indexnow' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return tipo === 'json' ? r.json() : r.text();
}

/** Impronte dei commit arrivati su main dopo il nostro: se è online uno di quelli, il nostro è già pubblicato con lui. */
function improntePiuNuove(commit) {
  try {
    git('fetch', '--quiet', 'origin', 'main');
    return new Set(git('rev-list', `${commit}..FETCH_HEAD`).split('\n').filter(Boolean).map(improntaCommit));
  } catch { return new Set(); }
}

async function aspettaPubblicazione(commit, minuti = 12) {
  const attesa = improntaCommit(commit);
  const fine = Date.now() + minuti * 60000;
  let piuNuove = new Set();
  let ultimoFetch = 0;
  while (Date.now() < fine) {
    try {
      const online = (await leggi(`${base}/dati/stato.json`)).impronta_commit;
      if (online === attesa) return true;
      if (online && Date.now() - ultimoFetch > 60000) { piuNuove = improntePiuNuove(commit); ultimoFetch = Date.now(); }
      if (online && piuNuove.has(online)) return true;
    } catch { /* il sito può rispondere male per qualche secondo durante la pubblicazione */ }
    await new Promise((r) => setTimeout(r, 15000));
  }
  return false;
}

async function manda(indirizzi) {
  const chiave = configSito.indexNow;
  const corpo = { host: new URL(base).host, key: chiave, keyLocation: `${base}/${chiave}.txt`, urlList: indirizzi.slice(0, 10000) };
  let r;
  try {
    r = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(30000) });
  } catch (e) {
    avviso(`IndexNow non risponde (${e.message}): i motori troveranno comunque le pagine con la sitemap.`);
    return 0;
  }
  if (r.status === 200 || r.status === 202) { log(`IndexNow ha ricevuto ${corpo.urlList.length} indirizzi (HTTP ${r.status}).`); return 0; }
  if (r.status === 429 || r.status >= 500) { avviso(`IndexNow ha risposto HTTP ${r.status}: riproverà il prossimo invio.`); return 0; }
  // 400, 403, 422: formato, chiave o indirizzi sbagliati. Va corretto, quindi il lavoro risulta fallito.
  console.error(`IndexNow ha rifiutato la richiesta: HTTP ${r.status}. 403 = la chiave in ${corpo.keyLocation} non corrisponde; 422 = indirizzi di un altro sito.`);
  return 1;
}

async function main() {
  if (!configSito.indexNow) { log('Nessuna chiave IndexNow in config/sito.mjs: niente da fare.'); return 0; }
  const dopo = process.env.DOPO || git('rev-parse', 'HEAD');
  if (!commitValido(dopo)) throw new Error('DOPO non è un commit valido');
  const prima = process.env.PRIMA;
  let percorsi = null; // null = tutte le pagine della sitemap
  if (commitValido(prima) && esiste(prima)) {
    const file = git('diff', '--name-only', prima, dopo).split('\n').filter(Boolean);
    const tipo = tipoDiCambio(file);
    log(`File cambiati: ${file.length} (${tipo}).`);
    if (tipo === 'niente') { log('Nessun file del sito è cambiato: niente da segnalare.'); return 0; }
    if (tipo === 'dati') percorsi = pagineCambiate(versione(prima), versione(dopo));
  } else {
    log('Nessun commit precedente: si segnalano tutte le pagine della sitemap.');
  }
  if (percorsi && !percorsi.length) { log('I dati sono cambiati, ma nessuna pagina mostra niente di diverso: niente da segnalare.'); return 0; }
  if (prova) {
    log(percorsi ? `Pagine da segnalare (${percorsi.length}):\n${percorsi.map((p) => `  ${base}${p}`).join('\n')}` : 'Da segnalare: tutte le pagine della sitemap.');
    return 0;
  }
  log('Aspetto che Cloudflare pubblichi questo commit...');
  if (!(await aspettaPubblicazione(dopo))) avviso('Non ho visto online questo commit in tempo: segnalo lo stesso, i motori passeranno più tardi.');
  const indirizzi = percorsi ? percorsi.map((p) => `${base}${p}`) : indirizziSitemap(await leggi(`${base}/sitemap.xml`, 'testo'), base);
  log(`Pagine segnalate (${indirizzi.length}):\n${indirizzi.map((u) => `  ${u}`).join('\n')}`);
  return manda(indirizzi);
}

try {
  process.exitCode = await main();
} catch (e) {
  console.error(`Errore: ${e.message}`);
  process.exitCode = 1;
}
