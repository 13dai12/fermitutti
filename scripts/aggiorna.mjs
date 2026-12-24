#!/usr/bin/env node
// Scarica il calendario ufficiale degli scioperi, lo valida e aggiorna data/scioperi.json e data/stato.json.
// Non usa dipendenze esterne: solo Node.js. Così il lavoro con permessi di scrittura non esegue codice di terzi.
//
// Uso:  node scripts/aggiorna.mjs [--forza]
//   --forza        pubblica anche se nulla è cambiato
// Variabili d'ambiente (facoltative):
//   FONTE_URL      indirizzo del calendario (predefinito: quello ufficiale del Ministero, scripts/lib/mit.mjs)
//   RISERVA_URL    elenco degli scioperi della Commissione di garanzia, usato se il Ministero non risponde
//                  (predefinito: quello ufficiale; con FONTE_URL impostata, nessuna riserva se non la si indica)
//   DATA_DIR       cartella dei dati (predefinita: ./data)
//   TIMEOUT_MS     timeout per ogni richiesta (predefinito 20000)
//   TENTATIVI      tentativi per il calendario (predefinito 4)
//   ATTESA_MS      attesa base tra i tentativi (predefinita 30000)
//   ACCETTA_VARIAZIONE "1" per accettare un calo o un aumento improvviso del numero di scioperi (dopo un controllo a mano)
//
// Codici di uscita: 0 = tutto bene (dati cambiati o no), 3 = fonte guasta o dati anomali: i dati NON sono stati toccati.
// Il risultato viene anche scritto in $GITHUB_OUTPUT (esito, pubblica, motivo, riassunto) per il workflow.
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { leggiCalendarioMit, assegnaCodici, statoMit, MIT_CALENDARIO, ErroreMit } from './lib/mit.mjs';
import { validaElementi } from './lib/valida.mjs';
import { normalizza } from './lib/normalizza.mjs';
import { unisciMinistero, unisciRiserva, comeNuovo, archivioVuoto, attesiNelFeed, guidaDi } from './lib/archivio.mjs';
import {
  leggiCalendario, cercaScioperi, analizzaDettaglio, recordDaCgsse, erroriRecord, profiloRiga, profiloSciopero, abbina, stessoSciopero, improntaRiga,
  CGSSE_ELENCO, MASSIMO_DETTAGLI, ErroreCgsse,
} from './lib/cgsse.mjs';
import { oggiRoma } from './lib/date.mjs';
import { provaCostruzione } from './lib/prova-costruzione.mjs';

export const FONTE_URL_UFFICIALE = MIT_CALENDARIO;
// Fonte di riserva: il calendario della Commissione di garanzia (scripts/lib/cgsse.mjs).
export const RISERVA_UFFICIALE = CGSSE_ELENCO;
const LIMITE_PAGINA_RISERVA = 3_000_000;
// Ogni quante ore pubblicare comunque (così il sito mostra che il controllo è vivo).
export const ORE_BATTITO = 6;
// Limite di dimensione: la pagina vera del Ministero pesa circa 80 KB.
const LIMITE_PAGINA = 2_000_000;
/** Quanti scioperi al massimo si controllano sul sito della Commissione mentre il Ministero funziona (chiediAllaCommissione). */
const MASSIMO_CONTROLLI_RISERVA = 12;
const REVOCA_MIT = 'Il Ministero lo segna come revocato (la voce comprende anche sospensioni e rinvii).';
const REVOCA_CGSSE = 'La Commissione di garanzia lo segna come revocato.';
// Difese contro una fonte che "inonda" il sito: in un aggiornamento normale arrivano pochi scioperi nuovi,
// e con 60 giorni di conservazione l'archivio resta sotto i 300.
export const MASSIMO_NUOVI = 100;
export const MASSIMO_ARCHIVIO = 1500;
const UA = 'FermiTutti/1.0 (sito statico di avvisi sugli scioperi; aggiornamento automatico)';

class ErroreDati extends Error {
  constructor(errori, avvisi = []) { super(errori.join('; ')); this.name = 'ErroreDati'; this.errori = errori; this.avvisi = avvisi; }
}

/**
 * Toglie indirizzi web ed email dai messaggi: possono contenere testo della fonte e finiscono nelle segnalazioni
 * via email e nei registri pubblici (un link ingannevole lì sembrerebbe arrivare dal tuo repository).
 */
export function senzaIndirizzi(testo) {
  return String(testo ?? '')
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S*/gi, '[indirizzo tolto]')
    .replace(/\bwww\.\S+/gi, '[indirizzo tolto]')
    .replace(/\S+@\S+\.\S+/g, '[indirizzo tolto]');
}

/** Un reindirizzamento è ammesso solo verso lo stesso host (e in https, salvo i test in locale). */
function reindirizzamentoAmmesso(destinazione, origine) {
  const d = new URL(destinazione), o = new URL(origine);
  if (o.hostname === '127.0.0.1' || o.hostname === 'localhost') return d.hostname === o.hostname && d.protocol === o.protocol;
  return d.protocol === 'https:' && d.hostname === o.hostname;
}

export async function scarica(url, { timeoutMs = 20000, accept = '*/*', limite = LIMITE_PAGINA } = {}) {
  const controllo = new AbortController();
  const timer = setTimeout(() => controllo.abort(), timeoutMs);
  try {
    let indirizzo = url;
    let risposta;
    // I reindirizzamenti si seguono a mano (al massimo 3) per non finire mai su un altro sito.
    for (let salti = 0; ; salti++) {
      risposta = await fetch(indirizzo, { signal: controllo.signal, redirect: 'manual', headers: { 'user-agent': UA, accept } });
      if (risposta.status < 300 || risposta.status > 399) break;
      const dove = risposta.headers.get('location');
      if (!dove || salti >= 3) throw new Error(`troppi reindirizzamenti o reindirizzamento senza destinazione (HTTP ${risposta.status})`);
      const prossimo = new URL(dove, indirizzo).href;
      if (!reindirizzamentoAmmesso(prossimo, url)) throw new Error('reindirizzamento verso un altro sito: ignorato');
      indirizzo = prossimo;
    }
    if (!risposta.ok) throw Object.assign(new Error(`HTTP ${risposta.status}`), { stato: risposta.status });
    const dichiarata = Number(risposta.headers.get('content-length') || 0);
    if (dichiarata > limite) throw new Error(`risposta troppo grande (${dichiarata} byte)`);
    // Lettura a pezzi, interrotta se supera il limite (anche senza content-length).
    const pezzi = [];
    let totale = 0;
    for await (const pezzo of risposta.body) {
      totale += pezzo.length;
      if (totale > limite) { controllo.abort(); throw new Error(`risposta troppo grande (oltre ${limite} byte)`); }
      pezzi.push(pezzo);
    }
    return { testo: Buffer.concat(pezzi).toString('utf8'), tipo: risposta.headers.get('content-type') || '' };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`nessuna risposta entro ${timeoutMs / 1000} secondi`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function conTentativi(fn, tentativi, attesaMs, log) {
  let ultimo;
  for (let i = 1; i <= tentativi; i++) {
    try { return await fn(); } catch (e) {
      ultimo = e;
      log(`tentativo ${i} di ${tentativi} fallito: ${e.message}`);
      if (i < tentativi) await new Promise((r) => setTimeout(r, attesaMs * i));
    }
  }
  throw ultimo;
}

function leggiJson(percorso, predefinito) {
  if (!existsSync(percorso)) return predefinito;
  return JSON.parse(readFileSync(percorso, 'utf8'));
}

function scriviJson(percorso, dati) {
  writeFileSync(percorso, JSON.stringify(dati, null, 1) + '\n');
}

/** Testo sicuro per gli output del workflow: una riga, niente caratteri speciali, lunghezza limitata. */
function perOutput(v) {
  return senzaIndirizzi(String(v)).replace(/[\r\n]+/g, ' ').replace(/[^\p{L}\p{N} .,;:()'"/%+=_\[\]-]/gu, '').slice(0, 900);
}

function emettiOutput(valori) {
  const righe = Object.entries(valori).map(([k, v]) => `${k}=${perOutput(v)}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, righe.join('\n') + '\n');
  console.log('RISULTATO ' + righe.join(' | '));
}

/** Decide se pubblicare e perché. */
export function decidiPubblicazione({ cambiato, eraGuasta, guasta, forza, statoPrecedente, adesso }) {
  const ultima = statoPrecedente.ultima_pubblicazione ? new Date(statoPrecedente.ultima_pubblicazione) : null;
  const giornoCambiato = !ultima || oggiRoma(ultima) !== oggiRoma(adesso);
  const battito = !ultima || (adesso - ultima) / 3600000 >= ORE_BATTITO;
  if (guasta) {
    if (!eraGuasta) return { pubblica: true, motivo: 'fonte guasta' };
    if (giornoCambiato) return { pubblica: true, motivo: 'nuovo giorno' };
    if (battito) return { pubblica: true, motivo: 'controllo periodico' };
    return { pubblica: false, motivo: 'fonte ancora guasta' };
  }
  if (cambiato) return { pubblica: true, motivo: 'dati cambiati' };
  if (eraGuasta) return { pubblica: true, motivo: 'fonte di nuovo funzionante' };
  if (forza) return { pubblica: true, motivo: 'richiesta manuale' };
  if (giornoCambiato) return { pubblica: true, motivo: 'nuovo giorno' };
  if (battito) return { pubblica: true, motivo: 'controllo periodico' };
  return { pubblica: false, motivo: 'nessuna novità' };
}

/**
 * Chiede alla Commissione di garanzia lo stato degli scioperi che il Ministero oggi non elenca (di solito pochi). Serve a due
 * cose: vedere la revoca di quelli che pubblica solo lei, e non chiamare «revocato» uno sciopero che il Ministero ha tolto per
 * un altro motivo. È successo il 23 novembre 2026: gli scioperi USB di bus, traghetti e aerei del 2 e 3 febbraio erano stati
 * uniti a quello dei treni del 1° febbraio, e il sito li dava per revocati.
 * Non blocca mai l'aggiornamento: una scheda che non si legge si salta, e dopo tre di fila il sito non risponde e si riprova al
 * prossimo giro. Chi non ha avuto risposta non c'è nel risultato.
 * @param {object[]} o.conNumero - scioperi di cui si sa già il numero della Commissione, dal più importante
 * @param {object[]} o.senzaNumero - quelli da cercare per nome; o.altri - gli altri dell'archivio, che hanno la precedenza
 * @returns {Promise<Map<string, { stato: 'attivo'|'revocato'|'sparito', nodo: string, modalita: string, scheda: object|null }>>}
 *   per codice dell'archivio; «sparito»: la scheda della Commissione non c'è più, o ora parla di un altro giorno
 */
async function chiediAllaCommissione({ conNumero, senzaNumero, altri, massimo, riservaUrl, timeoutMs, avvisi }) {
  const risposte = new Map();
  const scaricaPagina = async (url) => (await scarica(url, { timeoutMs: Math.min(timeoutMs, 10000), accept: 'text/html', limite: LIMITE_PAGINA_RISERVA })).testo;
  const daLeggere = conNumero.map((s) => ({ s, nodo: s.fonte === 'cgsse' ? String(s.id).slice(1) : s.cgsse.nodo }));
  const errori = [];
  if (senzaNumero.length) {
    try {
      const trovati = await cercaScioperi(senzaNumero.slice(0, MASSIMO_CONTROLLI_RISERVA), { altri, scarica: scaricaPagina, base: riservaUrl });
      for (const s of senzaNumero) if (trovati.has(s.id)) daLeggere.unshift({ s, nodo: trovati.get(s.id), cercato: true });
    } catch (e) { errori.push(e.message); }
  }
  let difila = 0, lette = 0;
  const vuote = [];
  for (const { s, nodo, cercato } of daLeggere.slice(0, massimo)) {
    if (difila === 3) break;
    let d = null;
    try {
      d = analizzaDettaglio(await scaricaPagina(`${riservaUrl.replace(/\/+$/, '')}/dettaglio-sciopero/${nodo}`));
    } catch (e) {
      if (e.stato !== 404 && e.stato !== 410) { errori.push(e.message); difila++; continue; }
    }
    difila = 0;
    // Un numero che non esiste più risponde lo stesso, con una scheda vuota (visto il 23 dicembre 2026).
    if (!d || (!d.stato && !d.data && !d.azienda)) { vuote.push([s.id, { stato: 'sparito', nodo, modalita: '', scheda: null }]); continue; }
    if (d.sospetti.length || !d.stato) continue;
    lette++;
    // Trovato per nome, ma proclamato in un'altra data: è un altro sciopero.
    if (cercato && s.proclamazione && d.proclamazione && s.proclamazione !== d.proclamazione) continue;
    const altroGiorno = s.fonte !== 'cgsse' && d.data && d.data.da !== s.inizio; // la fine può essere scritta diversa per quelli a cavallo di due giorni
    risposte.set(s.id, { stato: altroGiorno && d.stato === 'attivo' ? 'sparito' : d.stato, nodo, modalita: d.modalita.slice(0, 700), scheda: d });
  }
  // Una scheda ogni tanto può sparire. Se quelle vuote sono di più, la pagina è cambiata o è in manutenzione: non vuol dire niente.
  if (vuote.length <= lette) for (const [id, r] of vuote) risposte.set(id, r);
  else errori.push(`${vuote.length} schede vuote su ${vuote.length + lette}`);
  if (errori.length) avvisi.push(`calendario della Commissione non letto per ${errori.length === 1 ? 'uno sciopero' : 'alcuni scioperi'} che il Ministero non ha: ${errori[0]}`);
  return risposte;
}

/** Uno sciopero che ha solo la Commissione, riletto dalla sua scheda. Null se la scheda non basta: allora resta com'era. */
function dallaScheda(s, d, oggi) {
  // Un campo che manca nella scheda tiene quello che avevamo: l'elenco a volte scrive di più.
  const { record } = recordDaCgsse({ ...d, nodo: String(s.id).slice(1), modalita: s.modalita, azienda: s.categoria, sindacato: s.sindacati }, d);
  if (!record || erroriRecord(record, oggi).length) return null;
  return { ...normalizza(record), cgsse_riga: s.cgsse_riga };
}

export async function aggiorna({ fonteUrl, riservaUrl = '', dataDir, forza = false, accettaVariazione = false, timeoutMs = 20000, tentativi = 4, attesaMs = 30000, adesso = new Date(), log = console.error } = {}) {
  mkdirSync(dataDir, { recursive: true });
  const fileArchivio = join(dataDir, 'scioperi.json');
  const fileStato = join(dataDir, 'stato.json');
  const precedente = leggiJson(fileArchivio, archivioVuoto());
  const statoPrecedente = leggiJson(fileStato, {});
  const istante = adesso.toISOString();
  const oggi = oggiRoma(adesso);
  const eraGuasta = statoPrecedente.fonte_guasta_dal != null;
  // Con il Ministero già guasto e la riserva in uso basta un tentativo: le attese tra i tentativi durerebbero minuti.
  const inRiserva = statoPrecedente.fonte_attiva === 'cgsse';
  const tentativiMit = inRiserva && riservaUrl ? 1 : tentativi;

  try {
    const scaricaPagina = async (url) => (await scarica(url, { timeoutMs, accept: 'text/html' })).testo;
    const calendario = await conTentativi(() => leggiCalendarioMit({ base: fonteUrl, scarica: scaricaPagina }), tentativiMit, attesaMs, log);
    const inProgramma = (r) => statoMit(r.stato) !== 'revocato';
    const esito = validaElementi(calendario.righe, { oggi, attesiMinimi: attesiNelFeed(precedente, oggi), inProgramma, accettaVariazione });
    if (!esito.ok) throw new ErroreDati(esito.errori, esito.avvisi);
    const avvisi = [...esito.avvisi];
    const { record, noti, tenuti } = assegnaCodici(esito.record, esito.scartate, precedente, oggi);

    // Lo stato scritto dal Ministero. Uno stato mai visto non fa sparire lo sciopero: resta in calendario, con un avviso.
    const attivi = [], revocatiNuovi = [];
    const revocati = new Map();
    for (const r of record) {
      const stato = statoMit(r.stato);
      if (stato === null) avvisi.push(`sciopero ${r.id}: stato non riconosciuto, lo teniamo in calendario`);
      const n = normalizza(r);
      // Uno sciopero mai visto e già finito non serve più a nessuno.
      if (!noti.has(r.id) && (n.giorno_a ?? n.fine) < oggi) continue;
      if (stato !== 'revocato') attivi.push(n);
      else if (noti.has(r.id)) revocati.set(r.id, { testo: REVOCA_MIT, da: 'mit' });
      else revocatiNuovi.push(n);
    }
    // Quelli presi dalla Commissione che il Ministero elenca come revocati: vale quello che scrive il Ministero, se è senza
    // dubbio lo stesso sciopero. Nel dubbio lo dice la scheda della Commissione, che si legge qui sotto.
    const nonFiniti = (precedente.scioperi || []).filter((s) => (s.giorno_a ?? s.fine) >= oggi);
    const daCommissione = nonFiniti.filter((s) => s.fonte === 'cgsse' && s.rimosso_il == null);
    const conMinistero = abbina(daCommissione.map(profiloSciopero), attivi.filter((n) => !noti.has(n.id)).map(profiloSciopero));
    const soloCommissione = daCommissione.filter((_, i) => !conMinistero.has(i));
    const loro = soloCommissione.map(profiloSciopero), delMinistero = revocatiNuovi.map(profiloSciopero);
    for (const [i, j] of abbina(loro, delMinistero)) {
      if (stessoSciopero(loro[i], delMinistero[j])) revocati.set(soloCommissione[i].id, { testo: REVOCA_MIT, da: 'mit' });
    }

    // Quelli che il Ministero non elenca: si chiede alla Commissione. Revoche e rinvii che avevamo soltanto dedotto, anche dei
    // suoi, si ricontrollano una volta al giorno (e quando il Ministero torna a funzionare).
    const commissione = { confermati: new Map(), schede: new Map(), orari: new Map(), cancellati: new Set(), senzaRisposta: new Set() };
    if (riservaUrl) {
      const primoDelGiorno = inRiserva || !statoPrecedente.ultima_verifica_riuscita || oggiRoma(new Date(statoPrecedente.ultima_verifica_riuscita)) !== oggi;
      const dedotto = (s) => primoDelGiorno && s.rimosso_il != null && !s.revoca_esplicita && ['revocato', 'differito', 'rimosso'].includes(s.stato);
      // Uno sciopero che il Ministero ha scritto due volte è uno solo: si chiede di quello che decide, e la copia lo segue.
      const inCalendario = new Set(attivi.map((x) => x.id));
      const guida = new Map(nonFiniti.map((s) => [s, guidaDi(s, nonFiniti, inCalendario, tenuti, revocati)]));
      const spariti = nonFiniti.filter((s) => s.fonte !== 'cgsse' && s.fine >= oggi && !noti.has(s.id) && !tenuti.has(s.id) && (s.rimosso_il == null || dedotto(s)) && guida.get(s) === s);
      const daChiedere = [...soloCommissione.filter((s) => !revocati.has(s.id)), ...nonFiniti.filter((s) => s.fonte === 'cgsse' && dedotto(s)), ...spariti];
      const altri = nonFiniti.filter((s) => !spariti.includes(guida.get(s)) && (guida.get(s) === s || s.cgsse));
      const conNumero = daChiedere.filter((s) => s.fonte === 'cgsse' || s.cgsse).sort((a, b) => a.inizio.localeCompare(b.inizio));
      // Di quelli che hanno tutti e due, una volta al giorno si rileggono gli orari scritti dalla Commissione.
      const conDueFonti = primoDelGiorno ? nonFiniti.filter((s) => s.fonte !== 'cgsse' && s.cgsse && s.rimosso_il == null && noti.has(s.id)) : [];
      const risposte = await chiediAllaCommissione({
        conNumero: [...conNumero, ...conDueFonti], senzaNumero: spariti.filter((s) => !s.cgsse), altri,
        massimo: (primoDelGiorno ? 5 : 2) * MASSIMO_CONTROLLI_RISERVA, riservaUrl, timeoutMs, avvisi,
      });
      for (const s of conDueFonti) if (risposte.get(s.id)?.stato === 'attivo') commissione.orari.set(s.id, risposte.get(s.id).modalita);
      for (const s of daChiedere) {
        const r = risposte.get(s.id);
        const sua = s.fonte === 'cgsse';
        if (r?.stato === 'revocato') { if (s.rimosso_il == null) revocati.set(s.id, { testo: REVOCA_CGSSE, da: 'cgsse' }); }
        else if (r?.stato === 'attivo' && !sua) commissione.confermati.set(s.id, { nodo: r.nodo, modalita: r.modalita });
        else if (r?.stato === 'attivo') { const letto = dallaScheda(s, r.scheda, oggi); if (letto) commissione.schede.set(s.id, letto); }
        else if (r?.stato === 'sparito') { if (sua) commissione.cancellati.add(s.id); }
        // Nessuna risposta: chi ha il numero della Commissione resta com'era.
        else if (s.cgsse && s.rimosso_il == null) commissione.senzaRisposta.add(s.id);
      }
    }

    const { archivio, diff, urgente, cambiato } = unisciMinistero(precedente, attivi, revocati, {
      adesso: istante, oggi, tenuti, commissione, fonte: { url: fonteUrl, aggiornato_al: calendario.aggiornatoAl },
    });
    if (!accettaVariazione && diff.aggiunti.length > MASSIMO_NUOVI) throw new ErroreDati([`troppi scioperi nuovi in un solo aggiornamento: ${diff.aggiunti.length}`]);
    if (archivio.scioperi.length > MASSIMO_ARCHIVIO) throw new ErroreDati([`archivio troppo grande: ${archivio.scioperi.length} scioperi`]);
    // Prima di salvare: i dati nuovi devono poter diventare pagine, calendari e anteprime. Se no, non si salva nulla.
    try {
      provaCostruzione(archivio, { oggi });
    } catch (e) {
      throw new ErroreDati([`i dati nuovi non si possono pubblicare (${e.message.split('\n').slice(0, 3).join('; ')})`]);
    }
    let decisione = decidiPubblicazione({ cambiato, eraGuasta, guasta: false, forza, statoPrecedente, adesso });
    if (inRiserva) decisione = { pubblica: true, motivo: 'il calendario del Ministero funziona di nuovo' };
    const stato = {
      ultima_verifica_riuscita: istante,
      ultimo_tentativo: istante,
      ultima_modifica_dati: cambiato ? istante : (statoPrecedente.ultima_modifica_dati ?? istante),
      ultima_pubblicazione: decisione.pubblica ? istante : (statoPrecedente.ultima_pubblicazione ?? null),
      fonte_guasta_dal: null,
      ultimo_errore: statoPrecedente.ultimo_errore ? { ...statoPrecedente.ultimo_errore, risolto_il: statoPrecedente.ultimo_errore.risolto_il ?? istante } : null,
      fonte_aggiornata_al: calendario.aggiornatoAl,
      scioperi_in_archivio: archivio.scioperi.length,
      scioperi_nel_feed: attivi.length,
      fonte_attiva: 'mit',
      avvisi: avvisi.slice(0, 30).map(senzaIndirizzi),
    };
    if (cambiato) scriviJson(fileArchivio, archivio);
    scriviJson(fileStato, stato);
    const riassunto = `Ministero: ${attivi.length} scioperi in calendario, ${record.length - attivi.length} revocati, ${calendario.pagine} pagine lette; nuovi ${diff.aggiunti.length}, modificati ${diff.modificati.length}, revocati o tolti ${diff.rimossi.length}, rinviati ${diff.rinviati.length}, ripristinati ${diff.ripristinati.length}, conclusi ${diff.conclusi.length}${avvisi.length ? `; avvisi: ${avvisi.length}` : ''}${eraGuasta || inRiserva ? '; il calendario del Ministero funziona di nuovo' : ''}`;
    for (const a of avvisi) log(`avviso: ${senzaIndirizzi(a)}`);
    log(riassunto);
    emettiOutput({ esito: 'ok', pubblica: decisione.pubblica, motivo: decisione.motivo, dati_cambiati: cambiato, urgente, fonte_ripristinata: eraGuasta, riassunto });
    return { ok: true, ...decisione, cambiato, urgente, diff, avvisi, archivio, stato };
  } catch (e) {
    const causa = e?.cause?.code ? ` (${String(e.cause.code).replace(/[^A-Z0-9_]/gi, '').slice(0, 40)})` : '';
    let messaggio = senzaIndirizzi(e instanceof ErroreDati ? `dati anomali: ${e.message}` : (e instanceof ErroreMit ? `pagina non valida: ${e.message}` : `fonte non raggiungibile: ${e.message}${causa}`));
    if (riservaUrl) {
      log(`Il calendario del Ministero non va (${messaggio}): leggo quello della Commissione di garanzia.`);
      try {
        return await aggiornaDaRiserva({ precedente, statoPrecedente, riservaUrl, oggi, istante, adesso, timeoutMs, attesaMs, forza, accettaVariazione, eraGuasta, erroreMit: messaggio, fileArchivio, fileStato, log });
      } catch (e2) {
        const causa2 = e2?.cause?.code ? ` (${String(e2.cause.code).replace(/[^A-Z0-9_]/gi, '').slice(0, 40)})` : '';
        const tipo = e2 instanceof ErroreDati ? `dati anomali: ${e2.message}` : (e2 instanceof ErroreCgsse ? `pagina non valida: ${e2.message}` : `non raggiungibile: ${e2.message}${causa2}`);
        messaggio = senzaIndirizzi(`${messaggio}; anche il calendario della Commissione di garanzia non va (${tipo})`);
      }
    }
    const decisione = decidiPubblicazione({ cambiato: false, eraGuasta, guasta: true, forza, statoPrecedente, adesso });
    const stato = {
      ...statoPrecedente,
      ultimo_tentativo: istante,
      ultima_pubblicazione: decisione.pubblica ? istante : (statoPrecedente.ultima_pubblicazione ?? null),
      fonte_guasta_dal: statoPrecedente.fonte_guasta_dal ?? istante,
      ultimo_errore: { quando: istante, messaggio: messaggio.slice(0, 500) },
    };
    scriviJson(fileStato, stato);
    log(`ERRORE: ${messaggio}`);
    log('I dati degli scioperi restano quelli dell\'ultima verifica riuscita.');
    emettiOutput({ esito: 'guasta', pubblica: decisione.pubblica, motivo: decisione.motivo, dati_cambiati: false, urgente: false, prima_segnalazione: !eraGuasta, riassunto: messaggio });
    return { ok: false, ...decisione, messaggio, stato };
  }
}

/**
 * Aggiornamento dal calendario della Commissione di garanzia, quando il Ministero non risponde.
 * Gli scioperi già presi dal Ministero restano; dalla Commissione si prendono quelli che mancano e le revoche scritte in chiaro.
 * Lancia un errore (e allora non si tocca niente) se il calendario non si legge per intero o i dati sono anomali.
 */
async function aggiornaDaRiserva({ precedente, statoPrecedente, riservaUrl, oggi, istante, adesso, timeoutMs, attesaMs, forza, accettaVariazione, eraGuasta, erroreMit, fileArchivio, fileStato, log }) {
  const dettaglioBase = `${riservaUrl.replace(/\/+$/, '')}/dettaglio-sciopero/`;
  const scaricaPagina = async (url) => (await conTentativi(() => scarica(url, { timeoutMs, accept: 'text/html', limite: LIMITE_PAGINA_RISERVA }), 2, Math.min(attesaMs, 5000), log)).testo;
  const cal = await leggiCalendario({ oggi, scarica: scaricaPagina, base: riservaUrl, log });
  const avvisi = [...cal.avvisi];
  const scioperi = precedente.scioperi || [];
  const perNodo = new Map(scioperi.filter((s) => s.fonte === 'cgsse').map((s) => [String(s.id).slice(1), s]));

  // Protezione: se mancano quasi tutti gli scioperi della Commissione già noti, la lettura non è completa o il formato è cambiato.
  const attesiCgsse = scioperi.filter((s) => s.fonte === 'cgsse' && s.rimosso_il == null && (s.giorno_a ?? s.fine) >= oggi);
  const visti = new Set([...cal.attive, ...cal.revocate].map((r) => r.nodo));
  const ritrovati = attesiCgsse.filter((s) => visti.has(String(s.id).slice(1))).length;
  if (!accettaVariazione && attesiCgsse.length >= 6 && ritrovati < attesiCgsse.length * 0.5) {
    throw new ErroreDati([`nel calendario della Commissione ci sono solo ${ritrovati} dei ${attesiCgsse.length} scioperi già letti`]);
  }
  if (!accettaVariazione && cal.attive.length === 0 && attesiNelFeed(precedente, oggi) >= 6) {
    throw new ErroreDati(['il calendario della Commissione non contiene nessuno sciopero dei trasporti']);
  }

  // Abbinamento con gli scioperi presi dal Ministero: quelli già noti non si aggiungono una seconda volta.
  const daMit = scioperi.filter((s) => s.fonte !== 'cgsse' && (s.giorno_a ?? s.fine) >= oggi);
  const profiliMit = daMit.map((s) => ({ ...profiloSciopero(s), copia: guidaDi(s, daMit, new Set()) !== s }));
  // Quelli che erano arrivati dalla Commissione (campo cgsse) hanno il suo numero: per loro l'abbinamento è certo.
  const perNumero = new Map(daMit.flatMap((s, j) => (s.cgsse ? [[s.cgsse.nodo, j]] : [])));
  const conNumero = daMit.flatMap((s, j) => (s.cgsse ? [j] : []));
  const attiveNuove = cal.attive.filter((r) => !perNodo.has(r.nodo) && !perNumero.has(r.nodo));
  const coppie = abbina(attiveNuove.map(profiloRiga), profiliMit, new Set(conNumero));
  const revocateNuove = cal.revocate.filter((r) => !perNodo.has(r.nodo) && !perNumero.has(r.nodo));
  const coppieRevocate = abbina(revocateNuove.map(profiloRiga), profiliMit, new Set([...conNumero, ...coppie.values()]));
  const revocati = new Map();
  for (const r of cal.revocate) if (perNumero.has(r.nodo) && daMit[perNumero.get(r.nodo)].rimosso_il == null) revocati.set(daMit[perNumero.get(r.nodo)].id, REVOCA_CGSSE);
  for (const [, j] of coppieRevocate) {
    if (daMit[j].rimosso_il == null) revocati.set(daMit[j].id, 'La Commissione di garanzia lo segna come revocato (il calendario del Ministero in quei giorni non rispondeva).');
  }
  for (const r of cal.revocate) if (perNodo.has(r.nodo)) revocati.set(`c${r.nodo}`, REVOCA_CGSSE);
  // Uno sciopero che il Ministero ha scritto due volte di solito la Commissione lo ha una volta sola: vale per tutte e due le copie.
  const inProgramma = new Set([...coppie.values(), ...cal.attive.filter((r) => perNumero.has(r.nodo)).map((r) => perNumero.get(r.nodo))].map((j) => daMit[j].id));
  for (const s of daMit) {
    const guida = guidaDi(s, daMit, inProgramma, revocati);
    if (inProgramma.has(guida.id)) revocati.delete(s.id);
    else if (revocati.has(guida.id) && s.rimosso_il == null) revocati.set(s.id, revocati.get(guida.id));
  }

  // Scioperi della Commissione: si rilegge il dettaglio solo se la riga dell'elenco è cambiata.
  const daLeggere = [...cal.attive.filter((r) => perNodo.has(r.nodo)), ...attiveNuove.filter((_, i) => !coppie.has(i))];
  const record = [];
  let dettagli = 0;
  for (const riga of daLeggere) {
    const esistente = perNodo.get(riga.nodo);
    if (esistente && esistente.rimosso_il == null && esistente.cgsse_riga === improntaRiga(riga)) { record.push(comeNuovo(esistente)); continue; }
    if (dettagli >= MASSIMO_DETTAGLI) {
      if (esistente && esistente.rimosso_il == null) record.push(comeNuovo(esistente));
      avvisi.push(`troppi dettagli da leggere: lo sciopero della Commissione ${riga.nodo} si legge al prossimo giro`);
      continue;
    }
    dettagli++;
    const dettaglio = analizzaDettaglio(await scaricaPagina(`${dettaglioBase}${riga.nodo}`));
    if (dettaglio.sospetti.length) throw new ErroreDati([`sciopero della Commissione ${riga.nodo}: markup o link non attesi nei campi ${[...new Set(dettaglio.sospetti)].join(', ')}`]);
    if (dettaglio.stato === 'revocato') {
      if (esistente && esistente.rimosso_il == null) revocati.set(esistente.id, REVOCA_CGSSE);
      continue;
    }
    const esito = recordDaCgsse(riga, dettaglio);
    if (esito.scarta) { avvisi.push(`sciopero della Commissione ${riga.nodo} non usato: ${esito.scarta}`); continue; }
    const errori = erroriRecord(esito.record, oggi);
    if (errori.length) throw new ErroreDati(errori);
    record.push(normalizza(esito.record));
  }

  // Uno sciopero cominciato prima del periodo letto non può comparire nell'elenco, anche se è ancora in corso: resta com'è.
  const letti = new Set(record.map((r) => r.id));
  for (const s of attesiCgsse) if (s.inizio < cal.dal && !letti.has(s.id) && !revocati.has(s.id)) record.push(comeNuovo(s));

  const { archivio, diff, urgente, cambiato } = unisciRiserva(precedente, record, revocati, {
    adesso: istante, oggi, fonte: { url: precedente.fonte?.url ?? null, aggiornato_al: precedente.fonte?.aggiornato_al ?? null },
  });
  if (!accettaVariazione && diff.aggiunti.length > MASSIMO_NUOVI) throw new ErroreDati([`troppi scioperi nuovi in un solo aggiornamento: ${diff.aggiunti.length}`]);
  if (archivio.scioperi.length > MASSIMO_ARCHIVIO) throw new ErroreDati([`archivio troppo grande: ${archivio.scioperi.length} scioperi`]);
  try {
    provaCostruzione(archivio, { oggi });
  } catch (e) {
    throw new ErroreDati([`i dati nuovi non si possono pubblicare (${e.message.split('\n').slice(0, 3).join('; ')})`]);
  }
  let decisione = decidiPubblicazione({ cambiato, eraGuasta, guasta: false, forza, statoPrecedente, adesso });
  if (statoPrecedente.fonte_attiva !== 'cgsse') decisione = { pubblica: true, motivo: 'dati dalla Commissione di garanzia' };
  const stato = {
    ultima_verifica_riuscita: istante,
    ultimo_tentativo: istante,
    ultima_modifica_dati: cambiato ? istante : (statoPrecedente.ultima_modifica_dati ?? istante),
    ultima_pubblicazione: decisione.pubblica ? istante : (statoPrecedente.ultima_pubblicazione ?? null),
    fonte_guasta_dal: null,
    ultimo_errore: statoPrecedente.ultimo_errore ? { ...statoPrecedente.ultimo_errore, risolto_il: statoPrecedente.ultimo_errore.risolto_il ?? istante } : null,
    fonte_aggiornata_al: statoPrecedente.fonte_aggiornata_al ?? null,
    scioperi_in_archivio: archivio.scioperi.length,
    scioperi_nel_feed: cal.attive.length,
    fonte_attiva: 'cgsse',
    fonte_principale_guasta_dal: statoPrecedente.fonte_principale_guasta_dal ?? statoPrecedente.fonte_guasta_dal ?? istante,
    fonte_principale_errore: erroreMit.slice(0, 300),
    avvisi: avvisi.slice(0, 30).map(senzaIndirizzi),
  };
  if (cambiato) scriviJson(fileArchivio, archivio);
  scriviJson(fileStato, stato);
  const riassunto = `Commissione di garanzia (il Ministero non risponde): ${cal.attive.length} scioperi dei trasporti, ${cal.revocate.length} revocati, ${cal.richieste + dettagli} pagine lette; nuovi ${diff.aggiunti.length}, modificati ${diff.modificati.length}, revocati o tolti ${diff.rimossi.length}, rinviati ${diff.rinviati.length}, ripristinati ${diff.ripristinati.length}, conclusi ${diff.conclusi.length}${avvisi.length ? `; avvisi: ${avvisi.length}` : ''}`;
  for (const a of avvisi) log(`avviso: ${senzaIndirizzi(a)}`);
  log(riassunto);
  emettiOutput({ esito: 'ok', pubblica: decisione.pubblica, motivo: decisione.motivo, dati_cambiati: cambiato, urgente, fonte_ripristinata: eraGuasta, riassunto });
  return { ok: true, riserva: true, ...decisione, cambiato, urgente, diff, avvisi, archivio, stato };
}

/** Ore senza una verifica riuscita dopo le quali la sorveglianza considera fermo l'aggiornamento: più delle 6 del battito. */
export const ORE_SORVEGLIANZA = 9;

/**
 * Sorveglianza da GitHub, senza scaricare niente. Il server del Ministero accetta solo connessioni dall'Italia (verificato
 * l'11 novembre 2026), quindi l'aggiornamento vero gira su un computer in Italia (scripts/aggiorna-italia.sh), che pubblica
 * data/stato.json. Qui si legge quello stato. Se è recente e la fonte funziona non si tocca nulla. Se il computer in Italia
 * vede la fonte guasta si avvisa il proprietario. Se da troppe ore non arriva una verifica riuscita si segna la fonte
 * come guasta: il sito mostra l'avviso ai visitatori e il proprietario riceve una segnalazione.
 */
export function sorveglia({ dataDir, adesso = new Date(), oreMassime = ORE_SORVEGLIANZA, log = console.error } = {}) {
  const fileStato = join(dataDir, 'stato.json');
  const statoPrecedente = leggiJson(fileStato, {});
  const istante = adesso.toISOString();
  const eraGuasta = statoPrecedente.fonte_guasta_dal != null;
  const ultima = statoPrecedente.ultima_verifica_riuscita ? new Date(statoPrecedente.ultima_verifica_riuscita) : null;
  const ore = ultima ? (adesso - ultima) / 3600000 : Infinity;
  if (ore <= oreMassime) {
    if (eraGuasta) {
      const messaggio = statoPrecedente.ultimo_errore?.messaggio ?? 'fonte guasta';
      log(`Il computer in Italia vede la fonte guasta: ${messaggio}`);
      emettiOutput({ esito: 'guasta', pubblica: false, motivo: 'fonte guasta vista dal computer in Italia', dati_cambiati: false, urgente: false, prima_segnalazione: false, riassunto: messaggio });
      return { ok: false, pubblica: false, motivo: 'fonte guasta vista dal computer in Italia' };
    }
    const riassunto = `ultima verifica riuscita ${Math.floor(ore * 10) / 10} ore fa`;
    log(`Aggiornamento regolare: ${riassunto}.`);
    // A ogni controllo regolare parte anche il lavoro che chiude le segnalazioni rimaste aperte. Prima partiva solo nelle
    // 6 ore dopo un ripristino e alle 00 UTC, ma GitHub esegue solo 2 o 3 dei 12 controlli programmati al giorno (misurato
    // dal 12 al 20 novembre 2026), quindi una segnalazione già risolta poteva restare aperta per giorni.
    emettiOutput({ esito: 'ok', pubblica: false, motivo: 'aggiornamento regolare', dati_cambiati: false, urgente: false, fonte_ripristinata: true, riassunto });
    return { ok: true, pubblica: false, motivo: 'aggiornamento regolare' };
  }
  const quando = Number.isFinite(ore) ? `l'ultima verifica riuscita della fonte è di ${Math.floor(ore)} ore fa` : 'non risulta nessuna verifica riuscita della fonte';
  const messaggio = `${quando}: il computer in Italia che aggiorna i dati è spento o bloccato, oppure il calendario del Ministero non risponde`;
  const decisione = decidiPubblicazione({ cambiato: false, eraGuasta, guasta: true, forza: false, statoPrecedente, adesso });
  const stato = {
    ...statoPrecedente,
    ultima_pubblicazione: decisione.pubblica ? istante : (statoPrecedente.ultima_pubblicazione ?? null),
    fonte_guasta_dal: statoPrecedente.fonte_guasta_dal ?? istante,
    ultimo_errore: { quando: istante, messaggio },
  };
  scriviJson(fileStato, stato);
  log(`ERRORE: ${messaggio}`);
  emettiOutput({ esito: 'guasta', pubblica: decisione.pubblica, motivo: decisione.motivo, dati_cambiati: false, urgente: false, prima_segnalazione: !eraGuasta, riassunto: messaggio });
  return { ok: false, ...decisione, messaggio, stato };
}

/** Vero solo se questo file è stato avviato come programma (non importato). Percorsi reali, così vale anche da un collegamento. */
function eProgrammaPrincipale() {
  try { return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}

// Avviato come programma: si confrontano i percorsi reali, così funziona anche passando da un collegamento simbolico.
if (eProgrammaPrincipale()) {
  const dataDir = process.env.DATA_DIR || new URL('../data', import.meta.url).pathname;
  // ADESSO serve solo alle prove: fissa l'ora di riferimento.
  const adesso = process.env.ADESSO ? new Date(process.env.ADESSO) : new Date();
  if (Number.isNaN(adesso.getTime())) throw new Error('ADESSO non è una data valida');
  if (process.argv.includes('--sorveglia')) {
    const s = sorveglia({ dataDir, adesso });
    process.exit(s.ok ? 0 : 3);
  }
  const usaFonteDiProva = Boolean(process.env.FONTE_URL);
  const riserva = process.env.RISERVA_URL !== undefined ? process.env.RISERVA_URL : (usaFonteDiProva ? '' : RISERVA_UFFICIALE);
  const r = await aggiorna({
    fonteUrl: process.env.FONTE_URL || FONTE_URL_UFFICIALE,
    riservaUrl: riserva,
    dataDir,
    adesso,
    forza: process.argv.includes('--forza'),
    accettaVariazione: process.env.ACCETTA_VARIAZIONE === '1',
    timeoutMs: Number(process.env.TIMEOUT_MS || 20000),
    tentativi: Number(process.env.TENTATIVI || 4),
    attesaMs: Number(process.env.ATTESA_MS || 30000),
  });
  process.exit(r.ok ? 0 : 3);
}
