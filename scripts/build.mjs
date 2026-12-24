#!/usr/bin/env node
// Genera il sito statico in public/ a partire da data/ e config/.
// Uso: node scripts/build.mjs
// Variabili d'ambiente facoltative (per prove in locale):
//   URL_BASE=http://localhost:8080   indirizzo del sito al posto di quello in config/sito.mjs
//   OGGI=2026-11-11                  data di riferimento (fuso di Roma) al posto di oggi
//   DATA_DIR=...                     cartella dei dati
//   SALTA_IMMAGINI=1                 non genera le immagini di anteprima (più veloce)
//   USCITA=...                       cartella di uscita (predefinita: public)
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, copyFileSync, existsSync, realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import configSito from '../config/sito.mjs';
import configAffiliati from '../config/affiliati.mjs';
import { oggiRoma, dataLunga, aggiungiGiorni, istanteRoma } from './lib/date.mjs';
import { CITTA, REGIONI } from './lib/luoghi.mjs';
import { titoloScheda } from './lib/presenta.mjs';
import { validaFasce, validaAziendeCitta, perAssistente, TUTTE as FASCE } from './lib/fasce.mjs';
import { preparaAffiliati } from './lib/affiliati.mjs';
import { evento, calendario } from './lib/ics.mjs';
import { toccaZona, toccaSettore, perPasseggeri, soloDiNome, inAltroAeroporto } from '../src/js/filtri.mjs';
import { validaArchivio } from './lib/valida-archivio.mjs';
import { creaContesto, testiEvento, datiAnteprima } from './lib/contesto.mjs';
import * as P from './lib/pagine.mjs';
import { jsSenzaCommenti, cssSenzaCommenti } from './lib/compatta.mjs';
import { improntaCommit, pagineDiZona } from './lib/indexnow.mjs';
import { ultimaModificaZona, lastmodSitemap } from './lib/lastmod.mjs';
import { mesiDelSito, scioperiDelMese, slugMese } from './lib/mesi.mjs';
import { GUIDE, paginaGuida, paginaGuide } from './lib/guide.mjs';
import { validaFranchigie } from '../src/js/viaggio.mjs';
import { creaStorico } from './lib/storico.mjs';
import { paginaStorico, fileStorico } from './lib/pagine-storico.mjs';
import { paginaNovita, feedNovita, novitaDelContesto, FEED_NOVITA } from './lib/pagine-novita.mjs';
import { ultimaNovita } from './lib/novita.mjs';
import { aCitta } from '../src/js/risposta.mjs';

export { validaArchivio };

const RADICE = fileURLToPath(new URL('..', import.meta.url));
function leggiJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }
function scrivi(percorso, contenuto) {
  mkdirSync(dirname(percorso), { recursive: true });
  writeFileSync(percorso, contenuto);
}

function segnaposti(sito) {
  const trovati = [];
  const controlla = (nome, v) => { if (typeof v === 'string' && /\[[A-ZÀ-Ý -]+\]/.test(v)) trovati.push(`${nome}: ${v}`); };
  controlla('titolare.nome', sito.titolare.nome);
  controlla('titolare.email', sito.titolare.email);
  controlla('emailSicurezza', sito.emailSicurezza);
  return trovati;
}

/**
 * Nome ed email del titolare possono arrivare dalle variabili d'ambiente di Cloudflare Pages, TITOLARE_NOME e TITOLARE_EMAIL.
 * Così il nome non finisce nel repository pubblico né nella sua storia. I valori finiscono nelle pagine e in security.txt,
 * quindi quelli non validi fermano la build invece di essere pubblicati.
 */
export function titolareDaAmbiente(sito, ambiente = process.env) {
  const leggi = (nome) => (typeof ambiente[nome] === 'string' && ambiente[nome].trim() ? ambiente[nome].trim() : null);
  const nome = leggi('TITOLARE_NOME');
  const email = leggi('TITOLARE_EMAIL');
  if (nome !== null) {
    const controllo = (c) => { const n = c.codePointAt(0); return n < 32 || (n >= 127 && n < 160) || n === 8232 || n === 8233; };
    if (nome.length > 100 || [...nome].some(controllo)) throw new Error('TITOLARE_NOME non valido: scrivi solo nome e cognome, su una riga.');
    sito.titolare.nome = nome;
  }
  if (email !== null) {
    if (email.length > 254 || !/^[^\s@<>"'()]+@[a-z0-9-]+([.][a-z0-9-]+)*[.][a-z]{2,}$/i.test(email)) throw new Error('TITOLARE_EMAIL non valida: scrivi un solo indirizzo, per esempio contatti@fermitutti.com.');
    if (/\[[A-ZÀ-Ý -]+\]/.test(sito.emailSicurezza) || sito.emailSicurezza === sito.titolare.email) sito.emailSicurezza = email;
    sito.titolare.email = email;
  }
  return sito;
}

/** La chiave IndexNow ha da 8 a 128 caratteri tra lettere, cifre e trattini (regole del protocollo): diventa un nome di file. */
export function chiaveIndexNow(chiave) {
  if (typeof chiave !== 'string' || !/^[a-zA-Z0-9-]{8,128}$/.test(chiave)) throw new Error('indexNow in config/sito.mjs non valida: da 8 a 128 lettere, cifre o trattini.');
  return chiave;
}

/**
 * Gli scioperi passati (scripts/lib/storico.mjs). Sono un di più: se i file mancano o non sono validi il sito si costruisce
 * lo stesso, senza quelle parti, perché chi deve partire ha bisogno prima di tutto del calendario.
 */
function leggiStorico(dataDir, oggi, log) {
  const cartella = existsSync(join(dataDir, 'storico.csv')) ? dataDir : join(RADICE, 'data');
  try {
    return creaStorico({
      storicoCsv: readFileSync(join(cartella, 'storico.csv'), 'utf8'), revocheCsv: readFileSync(join(cartella, 'revoche.csv'), 'utf8'),
      aziende: leggiJson(join(RADICE, 'data', 'aziende_storico.json')).aziende, oggi,
    });
  } catch (e) {
    log(`ATTENZIONE: sito costruito senza lo storico degli scioperi (${e.message}).`);
    return null;
  }
}

function hash(testo) { return createHash('sha256').update(testo).digest('hex').slice(0, 10); }

/**
 * Le statistiche di Cloudflare (spente di default) caricano uno script esterno: se si accendono, la politica di sicurezza
 * deve permettere solo quei due indirizzi. Trusted Types si toglie perché lo script di Cloudflare non lo supporta.
 */
export function intestazioniPerConfigurazione(testo, sito) {
  if (!sito.statisticheCloudflare) return testo;
  return testo
    .replace("script-src 'self';", "script-src 'self' https://static.cloudflareinsights.com;")
    .replace("connect-src 'self';", "connect-src 'self' https://cloudflareinsights.com;")
    .replace("; require-trusted-types-for 'script'; trusted-types 'none'", '');
}

export async function build({ dataDir = join(RADICE, 'data'), uscita = join(RADICE, 'public'), oggi = oggiRoma(), urlBase = null, immagini = true, log = console.log, pubblicazione = process.env.CF_PAGES === '1' || process.env.WORKERS_CI === '1', ambiente = process.env } = {}) {
  const sito = titolareDaAmbiente({ ...configSito, titolare: { ...configSito.titolare } }, ambiente);
  // Su Cloudflare (Pages imposta CF_PAGES=1, Workers Builds imposta WORKERS_CI=1) non si pubblica un sito con i segnaposto: email e nome del titolare devono essere veri.
  const mancanti = segnaposti(sito);
  if (pubblicazione && mancanti.length) {
    throw new Error(`segnaposto ancora da compilare. Su Cloudflare Pages aggiungi le variabili TITOLARE_NOME e TITOLARE_EMAIL, oppure compila config/sito.mjs (vedi DEPLOY.md, passo 5):\n  - ${mancanti.join('\n  - ')}`);
  }
  if (urlBase) sito.urlBase = urlBase.replace(/\/+$/, '');
  if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(sito.urlBase)) throw new Error(`urlBase non valido: ${sito.urlBase}`);
  if (!sito.urlBase.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(sito.urlBase)) throw new Error('urlBase deve iniziare con https://');
  const aff = preparaAffiliati(configAffiliati);
  // Il codice AdSense va nella testata di ogni pagina (meta tag di verifica), che riceve solo l'oggetto del sito.
  sito.adsense = aff.adsense;
  validaFasce();
  validaAziendeCitta();
  const archivio = leggiJson(join(dataDir, 'scioperi.json'));
  validaArchivio(archivio);
  const stato = existsSync(join(dataDir, 'stato.json')) ? leggiJson(join(dataDir, 'stato.json')) : {};
  const kb = leggiJson(join(RADICE, 'data', 'assistente.json'));
  const luoghi = leggiJson(join(RADICE, 'data', 'luoghi.json'));
  const franchigie = leggiJson(join(RADICE, 'data', 'franchigie.json'));
  validaFranchigie(franchigie);

  // File statici e versione (per evitare che il browser usi CSS o JS vecchi dopo un aggiornamento).
  const fileJs = readdirSync(join(RADICE, 'src', 'js')).filter((f) => f.endsWith('.mjs'));
  const sorgenti = [readFileSync(join(RADICE, 'src', 'stile.css'), 'utf8'), readFileSync(join(RADICE, 'src', 'tema.js'), 'utf8'), readFileSync(join(RADICE, 'src', 'widget.css'), 'utf8'),
    ...fileJs.map((f) => readFileSync(join(RADICE, 'src', 'js', f), 'utf8'))];
  // FORMATO_RISORSE cambia quando cambia il modo in cui la build riscrive questi file (per esempio gli import): la versione
  // nel percorso (/r/<versione>/) deve cambiare con il contenuto, perché quei file restano in cache per un anno.
  const FORMATO_RISORSE = 'r1';
  const versione = hash([FORMATO_RISORSE, ...sorgenti].join('\n'));

  const storico = leggiStorico(dataDir, oggi, log);
  // La testata e il piè di pagina, che ricevono solo l'oggetto del sito, mettono i link allo storico soltanto se c'è.
  sito.storico = storico !== null;
  const ctx = creaContesto({ archivio, stato, oggi, sito, aff, versione, storico });
  const { compatti, compattiPerId, settori } = ctx;

  rmSync(uscita, { recursive: true, force: true });
  mkdirSync(uscita, { recursive: true });
  const pagine = [];
  const scriviPagina = (percorso, html, { sitemap = true, lastmod = null } = {}) => {
    const file = percorso.endsWith('/') ? join(uscita, percorso, 'index.html') : join(uscita, percorso);
    scrivi(file, html);
    if (sitemap) pagine.push({ percorso, lastmod });
  };

  // Data dell'ultima modifica vera di ogni pagina di zona (vedi scripts/lib/lastmod.mjs): Bing ignora i lastmod che
  // cambiano tutti insieme. Fino alla fine del giorno di costruzione, così la build è ripetibile con OGGI.
  const modificati = new Map(archivio.scioperi.map((s) => [s.id, s.modificato_il]));
  const fineOggi = istanteRoma(aggiungiGiorni(oggi, 1));
  const opzioniZona = new Map(pagineDiZona().map((p) => [p.percorso, p]));
  const lastmodZona = (percorso) => ultimaModificaZona(compatti, modificati, oggi, fineOggi, opzioniZona.get(percorso)) || stato.ultima_modifica_dati;

  // Pagine
  const lastmodNovita = ultimaNovita(novitaDelContesto(ctx)) || stato.ultima_modifica_dati;
  scriviPagina('/', P.paginaHome(ctx), { lastmod: [lastmodZona('/'), lastmodNovita].filter(Boolean).sort().pop() });
  // Che cosa è cambiato negli ultimi 30 giorni, anche come feed.
  scriviPagina('/novita/', paginaNovita(ctx), { lastmod: lastmodNovita });
  scrivi(join(uscita, FEED_NOVITA), feedNovita(ctx));
  for (const s of archivio.scioperi) {
    const c = compattiPerId.get(s.id);
    const vecchio = s.giorno_a < oggi;
    // Le copie identiche (canonical verso il rappresentante) restano fuori dalla sitemap: lì vanno solo le pagine principali.
    scriviPagina(`/sciopero/${s.slug}/`, P.paginaSciopero(ctx, s), { sitemap: !vecchio && c.stato !== 'rimosso' && !ctx.canonici.has(s.slug), lastmod: s.modificato_il });
  }
  for (const c of CITTA) scriviPagina(`/citta/${c.slug}/`, P.paginaCitta(ctx, c), { lastmod: lastmodZona(`/citta/${c.slug}/`) });
  for (const r of REGIONI) scriviPagina(`/regione/${r.slug}/`, P.paginaRegione(ctx, r), { lastmod: lastmodZona(`/regione/${r.slug}/`) });
  for (const st of settori) scriviPagina(`/settore/${st.slug}/`, P.paginaSettore(ctx, st), { lastmod: lastmodZona(`/settore/${st.slug}/`) });
  // Scioperi mese per mese: il mese in corso e i successivi nella sitemap, il mese scorso solo raggiungibile (noindex).
  const mesi = mesiDelSito(compatti, oggi);
  const lastmodMese = (m) => scioperiDelMese(compatti, m).map((s) => modificati.get(s.id)).filter(Boolean).sort().pop() || stato.ultima_modifica_dati;
  for (const m of mesi.indicizzati) scriviPagina(`/scioperi/${slugMese(m)}/`, P.paginaMese(ctx, m, mesi), { lastmod: lastmodMese(m) });
  scriviPagina(`/scioperi/${slugMese(mesi.passato)}/`, P.paginaMese(ctx, mesi.passato, mesi), { sitemap: false });
  scriviPagina('/scioperi/', P.paginaMesi(ctx, mesi), { lastmod: mesi.indicizzati.map(lastmodMese).filter(Boolean).sort().pop() });
  // Le guide: testi con le regole ufficiali e le parti che vengono dai dati (scripts/lib/guide.mjs).
  scriviPagina('/guide/', paginaGuide(ctx));
  for (const g of GUIDE) scriviPagina(`/guide/${g.slug}/`, paginaGuida(ctx, g));
  // Quanti scioperi si fanno davvero, con i dati da scaricare.
  if (storico) {
    scriviPagina('/storico/', paginaStorico(ctx), { lastmod: istanteRoma(storico.al, 12).toISOString() });
    for (const [percorso, testo] of Object.entries(fileStorico(storico))) scrivi(join(uscita, percorso), testo);
  }
  scriviPagina('/citta/', P.paginaElencoCitta(ctx));
  scriviPagina('/settore/', P.paginaElencoSettori(ctx));
  scriviPagina('/calendario/', P.paginaCalendario(ctx));
  scriviPagina('/assistente/', P.paginaAssistente(ctx));
  scriviPagina('/incorpora/', P.paginaIncorpora(ctx));
  scriviPagina('/rimborsi/', P.paginaRimborsi(ctx));
  scriviPagina('/come-funziona/', P.paginaComeFunziona(ctx));
  scriviPagina('/fonti/', P.paginaFonti(ctx));
  scriviPagina('/privacy/', P.paginaPrivacy(ctx), { sitemap: false });
  scriviPagina('/note-legali/', P.paginaNoteLegali(ctx));
  scriviPagina('/contatti/', P.paginaContatti(ctx));
  scriviPagina('/stato/', P.paginaStato(ctx), { sitemap: false });
  scriviPagina('/404.html', P.pagina404(ctx), { sitemap: false });
  for (const c of CITTA) scriviPagina(`/widget/${c.slug}/`, P.paginaWidget(ctx, c), { sitemap: false });

  // CSS e JavaScript
  // Al browser arrivano i file senza commenti: meno byte e nessuna nota interna in chiaro.
  scrivi(join(uscita, 'stile.css'), cssSenzaCommenti(readFileSync(join(RADICE, 'src', 'stile.css'), 'utf8')));
  scrivi(join(uscita, 'tema.js'), jsSenzaCommenti(readFileSync(join(RADICE, 'src', 'tema.js'), 'utf8')));
  scrivi(join(uscita, 'widget', 'stile.css'), cssSenzaCommenti(readFileSync(join(RADICE, 'src', 'widget.css'), 'utf8')));
  for (const f of fileJs) {
    const js = jsSenzaCommenti(readFileSync(join(RADICE, 'src', 'js', f), 'utf8'))
      .replace(/from '\.\/([a-z0-9-]+)\.mjs'/g, `from './$1.js?v=${versione}'`)
      .replace(/import\('\.\/([a-z0-9-]+)\.mjs'\)/g, `import('./$1.js?v=${versione}')`);
    scrivi(join(uscita, 'js', f.replace(/\.mjs$/, '.js')), js);
  }
  // Le stesse risorse nella cartella con la versione nel percorso, quella usata dalle pagine (vedi pagina() in scripts/lib/html.mjs).
  // Le copie qui sopra, senza versione nel percorso, restano per le pagine vecchie ancora aperte o in memoria.
  const risorse = join(uscita, 'r', versione);
  scrivi(join(risorse, 'stile.css'), cssSenzaCommenti(readFileSync(join(RADICE, 'src', 'stile.css'), 'utf8')));
  scrivi(join(risorse, 'tema.js'), jsSenzaCommenti(readFileSync(join(RADICE, 'src', 'tema.js'), 'utf8')));
  for (const f of fileJs) {
    const js = jsSenzaCommenti(readFileSync(join(RADICE, 'src', 'js', f), 'utf8'))
      .replace(/from '\.\/([a-z0-9-]+)\.mjs'/g, "from './$1.js'")
      .replace(/import\('\.\/([a-z0-9-]+)\.mjs'\)/g, "import('./$1.js')");
    scrivi(join(risorse, 'js', f.replace(/\.mjs$/, '.js')), js);
  }
  scrivi(join(uscita, 'icona.svg'), readFileSync(join(RADICE, 'src', 'icona.svg')));
  // Carattere del marchio (Atkinson Hyperlegible, licenza OFL), ridotto ai caratteri latini: niente font da servizi esterni.
  for (const f of readdirSync(join(RADICE, 'src', 'caratteri'))) scrivi(join(uscita, 'caratteri', f), readFileSync(join(RADICE, 'src', 'caratteri', f)));
  scrivi(join(uscita, 'caratteri', 'OFL.txt'), readFileSync(join(RADICE, 'assets', 'fonts', 'OFL.txt')));
  scrivi(join(uscita, '_headers'), intestazioniPerConfigurazione(readFileSync(join(RADICE, 'src', '_headers'), 'utf8'), sito));
  // L'unica funzione (functions/api/stato.js) gira solo sul suo indirizzo: tutte le altre richieste restano file statici
  // e non contano nel limite giornaliero delle funzioni.
  scrivi(join(uscita, '_routes.json'), `${JSON.stringify({ version: 1, include: ['/api/stato'], exclude: [] })}\n`);
  // Gli archivi del web non copiano la pagina Privacy, che contiene il nome del titolare. Google invece deve poterla
  // leggere per vedere il noindex, quindi il gruppo «*» non la blocca.
  // Scaricare in anticipo le pagine dei link (vedi src/_headers, Speculation-Rules): solo pagine del sito, mai calendari,
  // dati, widget o la funzione; «moderate» vuol dire al passaggio del mouse o all'inizio del tocco, non tutto subito.
  const nonAnticipare = ['/ics/*', '/dati/*', '/api/*', '/widget/*', '/r/*', '/og/*', '/*.ics', '/*.json', '/*.txt', '/*.xml'];
  scrivi(join(uscita, 'regole-anticipo.json'), `${JSON.stringify({
    prefetch: [{ where: { and: [{ href_matches: '/*' }, ...nonAnticipare.map((x) => ({ not: { href_matches: x } }))] }, eagerness: 'moderate' }],
  })}\n`);
  scrivi(join(uscita, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /widget/\n\nUser-agent: ia_archiver\nUser-agent: archive.org_bot\nDisallow: /widget/\nDisallow: /privacy/\n\nSitemap: ${sito.urlBase}/sitemap.xml\n`);
  // Chiave IndexNow (vedi config/sito.mjs e scripts/indexnow.mjs): i motori leggono questo file per verificare gli avvisi.
  if (sito.indexNow) scrivi(join(uscita, `${chiaveIndexNow(sito.indexNow)}.txt`), sito.indexNow);
  // ads.txt dice chi può vendere gli spazi del sito: solo l'account AdSense del titolare, nel formato indicato da Google.
  if (aff.adsense) scrivi(join(uscita, 'ads.txt'), `google.com, ${aff.adsense.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
  const scadenza = new Date(Date.parse(`${oggi}T00:00:00Z`) + 180 * 86400000).toISOString().replace(/\.\d{3}Z$/, '.000Z');
  scrivi(join(uscita, '.well-known', 'security.txt'), `# Segnalazioni di sicurezza per ${sito.dominio} (RFC 9116).\nContact: mailto:${sito.emailSicurezza}\nExpires: ${scadenza}\nPreferred-Languages: it, en\nCanonical: ${sito.urlBase}/.well-known/security.txt\nPolicy: ${sito.urlBase}/note-legali/\n`);

  // Dati per il browser
  const statoPubblico = {
    ultima_verifica_riuscita: stato.ultima_verifica_riuscita ?? null,
    ultima_modifica_dati: stato.ultima_modifica_dati ?? null,
    ultima_pubblicazione: stato.ultima_pubblicazione ?? null,
    ultimo_tentativo: stato.ultimo_tentativo ?? null,
    fonte_guasta_dal: stato.fonte_guasta_dal ?? null,
    fonte_aggiornata_al: stato.fonte_aggiornata_al ?? null,
    impronta_commit: improntaCommit(ambiente.CF_PAGES_COMMIT_SHA),
    ore_avviso: sito.oreAvvisoDatiVecchi,
    costruito_il: new Date().toISOString(),
    oggi_build: oggi,
  };
  scrivi(join(uscita, 'dati', 'scioperi.json'), JSON.stringify({ stato: statoPubblico, scioperi: compatti }));
  scrivi(join(uscita, 'dati', 'stato.json'), JSON.stringify(statoPubblico));
  const fascePerAssistente = perAssistente(FASCE);
  scrivi(join(uscita, 'dati', 'base.json'), JSON.stringify({
    luoghi: { regioni: luoghi.regioni, citta: luoghi.citta },
    settori: settori.map((s) => ({ slug: s.slug, nome: s.nome, breve: s.breve })),
    assistente: kb,
    fasce: fascePerAssistente,
    franchigie: franchigie.franchigie,
  }));

  // Calendari
  const eventiCache = new Map(archivio.scioperi.map((s) => [s.id, evento(s, testiEvento(ctx, s))]));
  const prodid = `-//${sito.nome}//Scioperi trasporti//IT`;
  const scriviIcs = (nome, titolo, descrizione, scelti) => {
    scrivi(join(uscita, 'ics', `${nome}.ics`), calendario({ nome: `${titolo} (${sito.nome})`, descrizione, prodid, eventi: scelti.map((s) => eventiCache.get(s.id)) }));
  };
  const nelCalendario = archivio.scioperi; // anche revocati e conclusi recenti: i calendari devono ricevere la revoca
  const daCompatto = (s) => compattiPerId.get(s.id);
  // Nel calendario di una città niente scioperi degli aeroporti di altre città: sono in quello degli aerei.
  const diQui = (zona) => (s) => { const c = daCompatto(s); return toccaZona(c, zona) && !inAltroAeroporto(c, zona) && perPasseggeri(c); };
  scriviIcs('italia', 'Tutti gli scioperi in Italia', 'Scioperi dei trasporti in tutta Italia dal calendario ufficiale del Ministero.', nelCalendario);
  for (const c of CITTA) {
    const zona = { tipo: 'citta', provincia: c.provincia, regione: c.regione };
    scriviIcs(`citta-${c.slug}`, `Scioperi ${aCitta(c.nome)}`, `Scioperi locali, della regione ${c.regione} e nazionali che toccano ${c.nome} (senza il solo trasporto merci).`,
      nelCalendario.filter(diQui(zona)));
  }
  for (const r of REGIONI) {
    const zona = { tipo: 'regione', regione: r.nome };
    scriviIcs(`regione-${r.slug}`, `Scioperi in ${r.nome}`, `Scioperi locali, regionali e nazionali che toccano la regione ${r.nome} (senza il solo trasporto merci).`,
      nelCalendario.filter(diQui(zona)));
  }
  for (const st of settori) {
    scriviIcs(`settore-${st.slug}`, `Scioperi: ${st.nome.toLowerCase()}`, `Scioperi del settore ${st.nome.toLowerCase()} in tutta Italia, compresi gli scioperi generali che lo riguardano.`,
      nelCalendario.filter((s) => toccaSettore(daCompatto(s), [st.slug]) && !soloDiNome(daCompatto(s))));
  }
  for (const s of archivio.scioperi) {
    scrivi(join(uscita, 'ics', 'sciopero', `${s.slug}.ics`), calendario({ nome: titoloScheda(s), descrizione: `Sciopero del ${dataLunga(s.inizio)}`, prodid, eventi: [eventiCache.get(s.id)] }));
  }

  // Sitemap
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pagine.map((p) => `<url><loc>${sito.urlBase}${p.percorso}</loc>${p.lastmod && lastmodSitemap(p.lastmod) ? `<lastmod>${lastmodSitemap(p.lastmod)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`;
  scrivi(join(uscita, 'sitemap.xml'), sitemap);

  // Immagini di anteprima
  if (immagini) {
    const og = await import('./lib/og.mjs');
    await og.preparaRenderer();
    scrivi(join(uscita, 'og', 'predefinita.png'), og.pngDaSvg(og.svgPredefinita(sito)));
    scrivi(join(uscita, 'icona-180.png'), og.pngDaSvg(og.svgIcona(180)));
    const predefinita = readFileSync(join(uscita, 'og', 'predefinita.png'));
    for (const s of archivio.scioperi) {
      try {
        scrivi(join(uscita, 'og', `${s.slug}.png`), og.pngDaSvg(og.svgAnteprima(datiAnteprima(ctx, s))));
      } catch (e) {
        // Un'immagine che non si riesce a disegnare non deve fermare il sito: si usa quella generica.
        log(`ATTENZIONE: anteprima di ${s.id} non generata (${e.message}): uso quella generica.`);
        scrivi(join(uscita, 'og', `${s.slug}.png`), predefinita);
      }
    }
  }

  const avvisi = segnaposti(sito);
  if (avvisi.length) log(`ATTENZIONE: segnaposto ancora da compilare. Su Cloudflare servono le variabili TITOLARE_NOME e TITOLARE_EMAIL, oppure i dati in config/sito.mjs:\n  - ${avvisi.join('\n  - ')}`);
  if (aff.pubblicita) log('ATTENZIONE: pubblicita.attiva è true. Prima di mostrare pubblicità serve una piattaforma di consenso certificata da Google (vedi DEPLOY.md).');
  log(`Build completata: ${pagine.length} pagine nella sitemap, ${archivio.scioperi.length} scioperi, data di riferimento ${oggi}, versione ${versione}.`);
  return { pagine: pagine.length, versione, uscita };
}

/** Vero solo se questo file è stato avviato come programma (non importato). Percorsi reali, così vale anche da un collegamento. */
function eProgrammaPrincipale() {
  try { return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}

// Avviato come programma: si confrontano i percorsi reali, così funziona anche passando da un collegamento simbolico.
if (eProgrammaPrincipale()) {
  try {
    await build({
      dataDir: process.env.DATA_DIR || undefined,
      uscita: process.env.USCITA || undefined,
      oggi: process.env.OGGI || undefined,
      urlBase: process.env.URL_BASE || null,
      immagini: process.env.SALTA_IMMAGINI !== '1',
    });
  } catch (e) {
    console.error(`\nBUILD FALLITA: ${e.message}\n`);
    process.exit(1);
  }
}
