#!/usr/bin/env node
// Avvisa Bing e gli altri motori che usano IndexNow (Yandex, Seznam, Naver, Yep...) quando le pagine del sito cambiano.
// Google non usa IndexNow: a Google basta la sitemap. Lo avvia GitHub a ogni invio su main (.github/workflows/indexnow.yml).
//   - Codice cambiato (o fasce, luoghi, settori): si costruiscono le due versioni del sito con lo stesso giorno e si
//     mandano solo le pagine in cui cambia quello che leggono i motori (testo, titolo, descrizione, link...), più quelle
//     entrate o uscite dalla sitemap. Un cambio del solo aspetto non manda niente. Se il confronto non riesce: tutte.
//   - Solo dati: le pagine il cui contenuto è cambiato davvero (scripts/lib/indexnow.mjs).
//   - Nessun file del sito cambiato: niente.
// Prima di mandare aspetta che Cloudflare abbia pubblicato quel commit (impronta_commit in /dati/stato.json).
// Uso: PRIMA=<commit> DOPO=<commit> node scripts/indexnow.mjs [--prova]
//   senza PRIMA (avvio a mano): tutte le pagine della sitemap; --prova: mostra le pagine senza aspettare e senza mandare.
// Nessuna dipendenza npm e nessun segreto: la chiave IndexNow è pubblica per definizione (vedi config/sito.mjs).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import configSito from '../config/sito.mjs';
import { oggiRoma } from './lib/date.mjs';
import { improntaCommit, pagineCambiate, tipoDiCambio, indirizziSitemap, pagineConTestoCambiato } from './lib/indexnow.mjs';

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

/**
 * Costruisce il sito di un commit in una cartella temporanea, da una copia di lavoro separata (git worktree), senza le
 * immagini di anteprima: non servono al confronto e così non serve nessuna dipendenza npm.
 */
function costruisci(commit, cartella, oggi) {
  const sorgente = join(cartella, 'sorgente');
  const uscita = join(cartella, 'sito');
  git('worktree', 'add', '--detach', '--quiet', sorgente, commit);
  const ambiente = { ...process.env, USCITA: uscita, OGGI: oggi, SALTA_IMMAGINI: '1' };
  for (const k of ['CF_PAGES', 'WORKERS_CI', 'DATA_DIR', 'URL_BASE']) delete ambiente[k];
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: sorgente, env: ambiente, stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  return {
    sitemap: indirizziSitemap(readFileSync(join(uscita, 'sitemap.xml'), 'utf8'), base).map((u) => u.slice(base.length)),
    pagina: (p) => { try { return readFileSync(join(uscita, p, 'index.html'), 'utf8'); } catch { return null; } },
  };
}

/** Pagine da segnalare per un cambio di codice; null se il confronto non riesce (allora si mandano tutte). */
function pagineDelCodice(prima, dopo) {
  const cartella = mkdtempSync(join(tmpdir(), 'indexnow-'));
  const oggi = oggiRoma();
  try {
    return pagineConTestoCambiato(costruisci(prima, join(cartella, 'prima'), oggi), costruisci(dopo, join(cartella, 'dopo'), oggi));
  } catch (e) {
    const motivo = String((e.stderr && e.stderr.toString()) || e.message).trim().split('\n').pop();
    avviso(`Confronto delle due versioni non riuscito (${motivo}): segnalo tutte le pagine della sitemap.`);
    return null;
  } finally {
    for (const d of ['prima', 'dopo']) { try { git('worktree', 'remove', '--force', join(cartella, d, 'sorgente')); } catch { /* mai creata */ } }
    try { git('worktree', 'prune'); } catch { /* niente da togliere */ }
    rmSync(cartella, { recursive: true, force: true });
  }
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
    if (tipo === 'codice') {
      percorsi = pagineDelCodice(prima, dopo);
      if (percorsi && !percorsi.length) { log('Il codice è cambiato, ma i motori leggerebbero le stesse pagine (cambia solo l\'aspetto o il funzionamento nel browser): niente da segnalare.'); return 0; }
    }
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
