// Testi leggibili a partire dai dati ufficiali (che il Ministero scrive in maiuscolo) e oggetti compatti per il browser.
import { readFileSync } from 'node:fs';
import { dataMedia, dataLunga, dataBreve, NOMI_GIORNI, NOMI_MESI, giornoSettimana, differenzaGiorni } from './date.mjs';
import { infoSettore } from './normalizza.mjs';
import { cittaDaProvincia } from './luoghi.mjs';
import { fasceInBreve } from './fasce.mjs';
import { finestreSciopero } from './finestre.mjs';
import { aeroportoDi, alAeroporto, fermaTuttiGliAerei, nomeAeroporto, soloMerci } from './aeroporti.mjs';
import { chiaveLuogo } from '../../src/js/filtri.mjs';
import { aCitta } from '../../src/js/risposta.mjs';

const settori = JSON.parse(readFileSync(new URL('../../data/settori.json', import.meta.url), 'utf8'));
const nomeBreve = Object.fromEntries(Object.values(settori).map((s) => [s.slug, s.breve]));

// Sigle che restano in maiuscolo.
const SIGLE = new Set(('ANM ATM ATAC GTT AMT ATB ATV ACTV AVM SASA SETA TEP TPER AMTAB AMAT AMTS CTM EAV ENAV RFI FSI FS NTV TPL CGIL CISL UIL UILT UGL ' +
  'USB CUB SGB ORSA FAISA CISAL CONFAIL FILT FIT FNA FAST CONFSAL SBB BLS LTE EVM TX ATVO DOIT ACC PDM PDB PV NCC ITA IVRI SBM SGC USI CAT CLAP SIAL CIB ' +
  'ADL LMO OSR OST OSP RSA RSU TUA SGM ATP CSC AMACO ATAM ATAF NET SAD TFT ARST CTP ANAV COBAS UGLTA UNICOBAS CONFIAL FILCAMS FISASCAT FIOM FLAI SLC ' +
  'UILTRASPORTI FAISA-CISAL OOSS SPA SRL GSE ADR SEA SAVE GESAP SAC GESAC AVIAPARTNER SAGAT TAV ATI CCNL DPCM UE EU UGL-FNA FNA ATR ATI RAI AMIU APAM ' +
  'KLM SAS TAP LOT CSA UILPA FP FLP CONFEDERAZIONE AMC FASA CSP GOA MNS GSA FSE').split(' ').filter((x) => x.length <= 12));
// Parole comuni che vanno in minuscolo.
const MINUSCOLE = new Set(('di da del dello della dei degli delle e ed il lo la i gli le in per con su al allo alla ai agli alle a nel nello nella nei nelle ' +
  'sul sulla tra fra dal dalla dalle dai alle ore che non o un una uno anche presso come tutti tutte tutto tutta ' +
  'personale sciopero scioperi generale settore settori pubblici privati pubbliche private categoria categorie esclusione escluso esclusa ' +
  'appalto appalti strumentali comparti comparto tempo determinato indeterminato contratti precari atipici imprese impresa svolgono attività ' +
  'ferroviaria ferroviario ferroviari ferroviarie addetti addetto servizio servizi lavoratori dipendenti dipendente società gruppo macchina bordo ' +
  'manutenzione ingegneria unità territoriale bacino tecnici tecnico polifunzionali treno treni aeroporto aeroporti aereo aerei aerea pulizie ' +
  'trasporto trasporti pubblico locale merci rotaia logistica marittimo marittimi porti porto taxi circolazione sicurezza stradale autostrade ' +
  'autostradale intera intero giornata turno lavoro prestazione modalità varie vario comunicate territoriali territoriale regionale regionali ' +
  'nazionale nazionali aziende azienda adesione navigante navigazione terra viaggiante operai impiegati assistenza volo voli controllo traffico ' +
  'handling scalo scali amministrativo amministrativi rete linee linea urbano urbane extraurbano extraurbane soc socc pers ' +
  'conducenti autisti autoferrotranvieri metropolitana tram bus autobus funicolare funivia traghetto traghetti nave navi pilota piloti assistenti ' +
  'cabina hostess steward terminal biglietterie biglietteria stazione stazioni officina officine deposito depositi notturno diurno festivo festivi ' +
  'feriale feriali mattina pomeriggio sera prima seconda fascia fasce garantiti garantite garantito esclusi escluse precettazione ordinanza ' +
  'previsto prevista previsti previste no si sono è solo salvo salvi eccetto compresi compreso inclusi incluso ogni tranne durante fino entro dopo oltre').split(' '));
const ELISIONI = new Set(['l', 'dell', 'nell', 'all', 'dall', 'sull', 'un', 'd', 'quell']);

const ACCENTI = { A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' };


function parolaLeggibile(p, primaDellaFrase) {
  // p è una parola senza spazi; può contenere trattini, barre, punti, apostrofi.
  if (/[a-z]/.test(p)) return p; // già in minuscolo/misto: la lasciamo stare
  const pezzi = p.split(/([-/])/);
  return pezzi.map((pezzo, i) => {
    if (pezzo === '-' || pezzo === '/') return pezzo;
    const m = /^([^A-Z0-9À-Ý]*)([A-Z0-9À-Ý.'’]+?)([^A-Z0-9À-Ý]*)$/.exec(pezzo);
    if (!m) return pezzo;
    const [, pre, nucleo, post] = m;
    const pulito = nucleo.replace(/[.'’]+$/, '');
    let risultato;
    if (/^\d/.test(nucleo) || /^[A-Z](\.[A-Z])+\.?$/.test(nucleo)) risultato = nucleo; // numeri, sigle puntate (B.U.)
    else if (pre.endsWith('(') && post.startsWith(')') && /^[A-Z]{2}$/.test(nucleo)) risultato = nucleo; // sigla della provincia: (AL), (NA)
    else if (SIGLE.has(pulito)) risultato = nucleo;
    else if (/^[B-DF-HJ-NP-TV-XZ]{2,5}$/.test(pulito)) risultato = nucleo; // sigla senza vocali
    else {
      let parola = nucleo.toLowerCase();
      let prefisso = '';
      const el = /^([a-z]+)(['’])(.+)$/.exec(parola);
      if (el && ELISIONI.has(el[1])) { prefisso = el[1] + el[2]; parola = el[3]; }
      const base = parola.replace(/[.'’]+$/, '');
      const inizioFrase = primaDellaFrase && i === 0 && !prefisso;
      if (!(MINUSCOLE.has(base) && !inizioFrase)) parola = parola[0].toUpperCase() + parola.slice(1);
      if (prefisso && primaDellaFrase && i === 0) prefisso = prefisso[0].toUpperCase() + prefisso.slice(1);
      risultato = prefisso + parola;
    }
    return pre + risultato + post;
  }).join('');
}

/** "PERSONALE SOC. ANM DI NAPOLI" -> "Personale ANM di Napoli". Se il testo non è tutto maiuscolo, lo lascia com'è. */
export function leggibile(testo) {
  let t = String(testo ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (/[a-zà-ÿ]/.test(t)) return t;
  t = t.replace(/\bSOCC?(?:\.\s*|\s+)/g, '').replace(/\bPERS\.\s*/g, 'PERSONALE ').replace(/\bAPT\b/g, 'AEROPORTO').replace(/\bOO\.\s?SS\.?/g, 'SINDACATI');
  // Accento finale scritto con l'apostrofo (MODALITA' -> MODALITÀ, PERCHE' -> PERCHÉ); l'elisione (DELL'AEROPORTO) resta.
  t = t.replace(/CHE['’](?=$|[\s,.;:)])/g, 'CHÉ').replace(/([AEIOU])['’](?=$|[\s,.;:)])/g, (_, v) => ACCENTI[v]);
  // «( CONSORZIO IMPERO )» -> «(CONSORZIO IMPERO)»
  t = t.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
  const parole = t.split(' ');
  const out = parole.map((p, i) => parolaLeggibile(p, i === 0));
  const frase = out.join(' ');
  return frase[0].toUpperCase() + frase.slice(1);
}

function ora(hhmm) { return hhmm; }

/** Orario leggibile oppure null se non è stato riconosciuto con certezza. */
export function orarioTesto(s) {
  const o = s.orario;
  if (!o) return null;
  if (o.tipo === 'giornata') return s.inizio === s.fine ? 'tutto il giorno' : 'tutti i giorni indicati';
  if (o.giornoFine === s.inizio) return `dalle ${ora(o.dalle)} alle ${ora(o.alle)}`;
  const gf = differenzaGiorni(s.inizio, o.giornoFine) === 1 ? `di ${NOMI_GIORNI[giornoSettimana(o.giornoFine)]}` : `del ${dataBreve(o.giornoFine)}`;
  return `dalle ${ora(o.dalle)} di ${NOMI_GIORNI[giornoSettimana(s.inizio)]} alle ${ora(o.alle)} ${gf}`;
}

/** La città della provincia dello sciopero locale («Roma» per la provincia di Roma). */
function cittaDi(s) {
  const c = cittaDaProvincia(s.provincia);
  return c ? c.nome : leggibile(s.provincia);
}

/**
 * Il comune scritto in fondo alla categoria ufficiale, se non è la città della provincia: «PERSONALE SOC. CSP DI
 * CIVITAVECCHIA (RM)» in provincia di Roma -> «Civitavecchia». Così lo sciopero dei bus di Civitavecchia non diventa
 * «bus a Roma». Solo per gli scioperi locali e solo nella forma «DI <COMUNE> (<SIGLA>)», che il Ministero usa per i comuni.
 */
export function comuneDi(s) {
  if (s.zona_tipo === 'nazionale' || s.zona_tipo === 'regione') return null;
  // La Commissione di garanzia scrive il comune nell'«ambito geografico»: lo si conserva nel campo comune.
  if (s.fonte === 'cgsse') return s.comune && chiaveLuogo(s.comune) !== chiaveLuogo(cittaDi(s)) ? leggibile(s.comune) : null;
  const m = /\bDI ([A-ZÀ-Ý][A-ZÀ-Ý' ]{1,40}?) \(([A-Z]{2})\)$/.exec(String(s.categoria ?? '').toUpperCase().replace(/\s+/g, ' ').trim());
  if (!m || chiaveLuogo(m[1]) === chiaveLuogo(cittaDi(s))) return null;
  return leggibile(m[1]);
}

/**
 * Il nome dell'azienda scritto nella categoria ufficiale dopo «SOC.»: «PERSONALE SOC. CSP DI CIVITAVECCHIA (RM)» -> «CSP»,
 * «PERSONALE SOC. AIR CAMPANIA DI NAPOLI» -> «Air Campania». null se il testo non nomina una società.
 */
export function aziendaDi(s) {
  const t = String(s.categoria ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  // La Commissione di garanzia scrive solo il nome dell'azienda («ATAC», «GRUPPO FSI, RFI»), o «AZIENDE DEL SETTORE».
  if (s.fonte === 'cgsse') return t && !/^(AZIENDE|TUTTE|IMPRESE|ISTITUTI|LAVORATORI)\b/.test(t) && t.length <= 60 ? accorciaEtichetta(leggibile(t), 45) || null : null;
  const m = /\bSOCC?(?:\.\s*|\s+)(.+)$/.exec(t);
  if (!m) return null;
  const nome = m[1].split(/\s+(?:DI|DEL|DELLA|DELLE|DEI|DEGLI|OPERANTE|OPERANTI|ADDETT[OAIE]|PRESSO|BACINO|UNITA'|APPALTO|SETTORE|IN|PER)(?=\s|$)|[,(;:]/)[0].trim();
  if (!nome || nome.length > 60) return null;
  return accorciaEtichetta(leggibile(nome), 45) || null;
}

/** L'aeroporto a cui si limita uno sciopero aereo, se il testo ufficiale lo nomina (scripts/lib/aeroporti.mjs). */
export const aeroportoDello = (s) => (s.esclude_trasporti ? null : aeroportoDi(s.categoria, s.settore_slug));

/** "a Napoli", "a Civitavecchia (Roma)", "in Lombardia", "in tutta Italia", "all'aeroporto di Bologna". */
export function doveTesto(s) {
  const aeroporto = aeroportoDello(s);
  if (aeroporto) return alAeroporto(aeroporto);
  if (s.zona_tipo === 'nazionale') return 'in tutta Italia';
  if (s.zona_tipo === 'regione') return `in ${s.zona_nome}`;
  const comune = comuneDi(s);
  return comune ? `${aCitta(comune)} (${cittaDi(s)})` : aCitta(cittaDi(s));
}

export function luogoTesto(s) {
  const aeroporto = aeroportoDello(s);
  if (aeroporto) return `${nomeAeroporto(aeroporto).replace(/^a/, 'A')}${s.zona_tipo === 'nazionale' ? '' : ` (${aeroporto.regione})`}`;
  if (s.zona_tipo === 'nazionale') return 'Tutta Italia';
  if (s.zona_tipo === 'regione') return s.zona_nome;
  const comune = comuneDi(s);
  return comune ? `${comune}, provincia di ${cittaDi(s)} (${s.regione})` : `${cittaDi(s)} (${s.regione})`;
}

/**
 * Il tratto di autostrada scritto nella categoria, per gli scioperi di un servizio che sta solo lì: «ADDETTO ALLA
 * SORVEGLIANZA ANTINCENDIO AUTOSTRADA A1 TRATTA INCISA-SASSO MARCONI» -> { strada: 'A1', tratto: 'Incisa-Sasso Marconi' }.
 */
export function trattaDi(s) {
  if (s.settore_slug !== 'autostrade') return null;
  const m = /\bAUTOSTRADA (A\d{1,2}) TRATT[AO] ([A-ZÀ-Ý][A-ZÀ-Ý' -]{3,50})$/.exec(String(s.categoria ?? '').toUpperCase().replace(/\s+/g, ' ').trim());
  return m ? { strada: m[1], tratto: leggibile(m[2]) } : null;
}

/** Titolo breve per schede e calendari: "Bus, tram e metro a Napoli". */
export function titoloScheda(s) {
  const inf = infoSettore(s.settore);
  const tratta = trattaDi(s);
  if (tratta) return `Autostrada ${tratta.strada}, tratto ${tratta.tratto}`;
  // Uno sciopero del settore aereo che esclude chi lavora negli aeroporti (vedi analizzaCoinvolgimento).
  if (s.settore_slug === 'aerei' && s.esclude_trasporti) return `Settore aereo ${doveTesto(s)} (esclusi gli aeroporti)`;
  if (s.settore_slug === 'generale') return s.esclude_trasporti ? `Sciopero generale ${doveTesto(s)} (esclusi i trasporti)` : `Sciopero generale ${doveTesto(s)}`;
  if (s.settore_slug === 'piu-settori') return `Più settori dei trasporti ${doveTesto(s)}`;
  return `${inf.nome} ${doveTesto(s)}`;
}

/** Inizio del titolo: "Sciopero generale", "Sciopero di più settori dei trasporti" (corta: "di più settori"), "Sciopero bus e metro". */
function testaTitolo(s, corta = false) {
  if (s.settore_slug === 'generale') return 'Sciopero generale';
  if (s.settore_slug === 'piu-settori') return corta ? 'Sciopero di più settori' : 'Sciopero di più settori dei trasporti';
  return `Sciopero ${infoSettore(s.settore).breve}`;
}

/** Il luogo nei titoli: come doveTesto, ma il tratto di autostrada al posto di «in tutta Italia». */
function doveTitolo(s) {
  const tratta = trattaDi(s);
  if (tratta) return `${tratta.strada} ${tratta.tratto}`;
  return s.settore_slug === 'aerei' && s.esclude_trasporti ? `${doveTesto(s)}, aeroporti esclusi` : doveTesto(s);
}

/** Titolo della pagina: "Sciopero bus e metro a Napoli, lunedì 16 novembre 2026". */
export function titoloPagina(s) {
  const quando = s.inizio === s.fine ? dataLunga(s.inizio)
    : (s.inizio.slice(0, 7) === s.fine.slice(0, 7) ? `da ${NOMI_GIORNI[giornoSettimana(s.inizio)]} ${+s.inizio.slice(8)} a ${dataLunga(s.fine)}` : `da ${dataLunga(s.inizio)} a ${dataLunga(s.fine)}`);
  return `${testaTitolo(s)} ${doveTitolo(s)}, ${quando}`;
}

/** Le date per i titoli corti, senza il giorno della settimana: "4 dicembre 2026", "16-17 dicembre 2026", "30 novembre - 1 dicembre". */
export function quandoBreve(s, anno = true) {
  const [a1, m1, g1] = s.inizio.split('-').map(Number);
  const [a2, m2, g2] = s.fine.split('-').map(Number);
  const y = (a) => (anno ? ` ${a}` : '');
  if (s.inizio === s.fine) return `${g1} ${NOMI_MESI[m1 - 1]}${y(a1)}`;
  if (a1 === a2 && m1 === m2) return `${g1}-${g2} ${NOMI_MESI[m1 - 1]}${y(a1)}`;
  if (a1 === a2) return `${g1} ${NOMI_MESI[m1 - 1]} - ${g2} ${NOMI_MESI[m2 - 1]}${y(a1)}`;
  return `${g1} ${NOMI_MESI[m1 - 1]}${y(a1)} - ${g2} ${NOMI_MESI[m2 - 1]}${y(a2)}`;
}

/**
 * Il titolo della pagina di uno sciopero e le sue versioni più corte, in ordine, per stare nel limite dei motori di ricerca
 * (MAX_TITOLO in scripts/lib/html.mjs): senza il giorno della settimana, poi senza «in tutta Italia», poi senza l'anno,
 * infine con l'inizio corto («Sciopero di più settori»).
 * L'etichetta che distingue le pagine con lo stesso titolo resta sempre, così i titoli restano unici.
 */
export function titoliPagina(s, etichetta = null) {
  const fine = etichetta ? ` (${etichetta})` : '';
  const testa = testaTitolo(s);
  const aeroporto = aeroportoDello(s);
  const dove = s.zona_tipo === 'nazionale' && !trattaDi(s) && !aeroporto ? '' : ` ${doveTitolo(s)}`;
  // Uno sciopero di un comune della provincia: nelle versioni corte resta il comune («a Casale Monferrato»), senza la città.
  // Quello di due aeroporti: «a Linate e Malpensa».
  const comune = comuneDi(s);
  const doveCorto = aeroporto ? ` ${aCitta(aeroporto.nome.replace(/^(?:Milano|Roma) /, ''))}` : (comune ? ` ${aCitta(comune)}` : dove);
  return [...new Set([
    `${titoloPagina(s)}${fine}`,
    `${testa} ${doveTitolo(s)}, ${quandoBreve(s)}${fine}`,
    `${testa}${dove}, ${quandoBreve(s)}${fine}`,
    `${testa}${dove}, ${quandoBreve(s, false)}${fine}`,
    `${testaTitolo(s, true)}${dove}, ${quandoBreve(s, false)}${fine}`,
    `${testa}${doveCorto}, ${quandoBreve(s)}${fine}`,
    `${testa}${doveCorto}, ${quandoBreve(s, false)}${fine}`,
    // Ultima versione per bus e metro: «Sciopero bus» (nei comuni piccoli sono solo bus).
    ...(s.settore_slug === 'bus-metro' ? [`Sciopero bus${doveCorto}, ${quandoBreve(s, false)}${fine}`] : []),
    // Più giorni a cavallo di due mesi con un luogo lungo: resta il primo giorno, meglio di una data tagliata a metà.
    ...(s.fine > s.inizio ? [`${testa}${doveCorto}, ${/^(8|11) /.test(dataBreve(s.inizio)) ? "dall'" : 'dal '}${dataBreve(s.inizio)}${fine}`] : []),
  ])];
}

/** Testo accorciato a una parola intera, senza parentesi lasciate aperte né parole vuote in fondo («di», «e»...). */
function accorciaEtichetta(testo, max) {
  let t = String(testo ?? '').replace(/\s+/g, ' ').trim();
  if (t.length > max) t = t.slice(0, max + 1).replace(/\s+\S*$/, '');
  return t.replace(/\s*\([^)]*$/, '').replace(/[\s,;:–-]+$/, '')
    .replace(/\s+(?:di|del|della|dello|dei|degli|delle|e|ed|a|al|alla|ai|in|per|con|da|su)$/i, '').trim();
}

/** Chi sciopera in poche parole, per distinguere due titoli: «Personale ENAV aeroporto Bari» -> «ENAV aeroporto Bari». */
export function chiBreve(s, max = 40) {
  const t = leggibile(s.categoria).replace(/^sciopero generale\s+/i, '')
    .replace(/^personale\s+(?:(?:dipendente|addett[oaie])\s+)?(?:(?:al|alla|allo|ai|agli|alle|del|della|dello|dei|degli|delle|di)\s+|(?:all|dell)['’])?/i, '');
  return accorciaEtichetta(t, max);
}

/** Il primo sindacato, senza le sigle di rappresentanza (OSR, RSA...), con «e altri» se sono di più. */
export function sindacatoBreve(s, max = 40) {
  const parti = String(s.sindacati ?? '').split('/')
    .map((x) => x.replace(/\s+/g, ' ').trim().replace(/^(?:OSR|OSP|OST|RSA|RSU)\s+/i, '')).filter(Boolean);
  if (!parti.length) return '';
  if (parti.length === 1) return accorciaEtichetta(parti[0], max);
  return `${accorciaEtichetta(parti[0], max - ' e altri'.length)} e altri`;
}

/** Lunghezza massima di un'etichetta: corta, perché il titolo con l'etichetta deve stare in 65 caratteri (MAX_TITOLO). */
const MAX_ETICHETTA = 25;

/**
 * Etichette per le pagine di scioperi che altrimenti avrebbero lo stesso titolo (stesso settore, luogo e giorni: per
 * esempio sei scioperi ENAV del 15 gennaio). Bing chiede un titolo diverso per ogni pagina.
 * In ogni gruppo una pagina resta senza etichetta. Si sceglie prima quella che riguarda i trasporti, poi quella che non
 * rimanda a un'altra (canonici), poi la prima per indirizzo. Le altre prendono la prima voce che le distingue:
 * «esclusi i trasporti», chi sciopera in breve (non per gli scioperi generali), il sindacato, altrimenti il codice del vecchio
 * feed del Ministero o, per gli scioperi arrivati dopo, un numero d'ordine («proclamazione 2»).
 * @param {Array} scioperi - scioperi del modello interno
 * @param {(s: object) => string} titolo - il titolo della pagina senza etichetta, con «REVOCATO: » o «RINVIATO: » davanti
 * @param {Map<string, string>} canonici - slug -> slug della pagina principale, per gli scioperi identici
 * @returns {Map<string, string>} slug -> etichetta, solo per le pagine che ne hanno bisogno
 */
export function etichetteDistintive(scioperi, titolo, canonici = new Map()) {
  const gruppi = new Map();
  for (const s of scioperi) {
    const k = titolo(s);
    if (!gruppi.has(k)) gruppi.set(k, []);
    gruppi.get(k).push(s);
  }
  const etichette = new Map();
  for (const membri of gruppi.values()) {
    if (membri.length < 2) continue;
    const [principale, ...altri] = [...membri].sort((a, b) => Number(Boolean(a.esclude_trasporti)) - Number(Boolean(b.esclude_trasporti))
      || Number(canonici.has(a.slug)) - Number(canonici.has(b.slug)) || a.slug.localeCompare(b.slug));
    const usate = new Set();
    for (const s of altri) {
      const generale = s.settore_slug === 'generale' || s.settore_slug === 'piu-settori';
      const candidate = [
        s.esclude_trasporti && !principale.esclude_trasporti ? 'esclusi i trasporti' : '',
        !generale && chiBreve(s, MAX_ETICHETTA) !== chiBreve(principale, MAX_ETICHETTA) ? chiBreve(s, MAX_ETICHETTA) : '',
        sindacatoBreve(s, MAX_ETICHETTA) !== sindacatoBreve(principale, MAX_ETICHETTA) ? sindacatoBreve(s, MAX_ETICHETTA) : '',
      ];
      const scelta = candidate.find((x) => x && !usate.has(x)) || (/^c?\d+$/.test(String(s.id)) ? `codice ${s.id}` : `proclamazione ${usate.size + 2}`);
      usate.add(scelta);
      etichette.set(s.slug, scelta);
    }
  }
  return etichette;
}

export function elencoSettoriTesto(slugs) {
  return slugs.map((x) => nomeBreve[x] || x).join(', ');
}

/** Nota quando alcune modalità iniziano prima della data ufficiale. */
export function notaAnticipo(s) {
  if (!s.giorno_da || s.giorno_da >= s.inizio) return null;
  return `Attenzione: per alcuni settori inizia già ${dataMedia(s.giorno_da)} (vedi gli orari).`;
}

export function esclusiTesto(s) {
  const chi = s.fonte === 'cgsse' ? 'la Commissione di garanzia' : 'il Ministero';
  if (s.esclude_trasporti) return s.settore_slug === 'aerei' ? `Secondo ${chi} chi lavora negli aeroporti non sciopera.` : `Secondo ${chi} questo sciopero esclude il settore dei trasporti.`;
  if (s.esclusi && s.esclusi.length) return `Esclusi: ${elencoSettoriTesto(s.esclusi)}.`;
  return null;
}

/** Sindacati in forma breve per le schede (il testo completo è nella pagina dello sciopero). */
export function sindacatiBrevi(t) {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  return s.length > 70 ? `${s.slice(0, 68).replace(/[ /,-]+[^ /,-]*$/, '')}…` : s;
}

/** Oggetto compatto per il browser (dati/scioperi.json) e per le schede. */
export function compatto(s, perSlug) {
  const nuovo = s.differito_a ? perSlug.get(s.differito_a) : null;
  const aeroporto = aeroportoDello(s);
  return {
    id: s.id,
    slug: s.slug,
    inizio: s.inizio,
    fine: s.fine,
    da: s.giorno_da || s.inizio,
    a: s.giorno_a || s.fine,
    settore: s.settore_slug,
    zona: s.zona_tipo,
    regione: s.regione,
    provincia: s.provincia,
    stato: s.stato,
    titolo: titoloScheda(s),
    // «a Firenze», «in Sicilia»: per dire dov'è a chi guarda tutta Italia (src/js/viaggio.mjs).
    ...(s.zona_tipo === 'nazionale' ? {} : { dove: doveTesto(s) }),
    chi: leggibile(s.categoria),
    // Azienda e comune scritti nel testo ufficiale: bus e metro di una città azienda per azienda (src/js/viaggio.mjs).
    azienda: aziendaDi(s),
    comune: comuneDi(s),
    sindacati: sindacatiBrevi(s.sindacati),
    orario: orarioTesto(s),
    modalita: leggibile(s.modalita),
    coinvolti: s.coinvolti,
    esclusi: s.esclusi,
    esclude_trasporti: s.esclude_trasporti,
    inizio_precedente: s.inizio_precedente || null,
    differito_a: s.differito_a || null,
    differito_a_data: nuovo ? nuovo.inizio : null,
    nota_anticipo: notaAnticipo(s),
    esclusi_testo: esclusiTesto(s),
    garantite: s.esclude_trasporti ? null : fasceInBreve(s),
    // Orari mezzo per mezzo, per il controllo del viaggio e la giornata ora per ora (src/js/viaggio.mjs).
    finestre: finestreSciopero(s),
    ...(s.fonte === 'cgsse' ? { fonte: 'cgsse' } : {}),
    ...(s.revoca_esplicita ? { revoca_esplicita: s.revoca_esplicita } : {}),
    ...(trattaDi(s) ? { tratta: true } : {}),
    // Lo sciopero di un aeroporto solo vale lì, anche se il Ministero lo segna di tutta Italia (inAltroAeroporto in filtri.mjs).
    ...(aeroporto ? { aeroporto: { nomi: aeroporto.nomi, province: aeroporto.province, regione: aeroporto.regione } } : {}),
    // Chi negli aeroporti lavora solo con le merci non ferma chi vola: come il settore merci (perPasseggeri in filtri.mjs).
    ...(soloMerci(s.categoria, s.settore_slug) ? { solo_merci: true } : {}),
    // Quello di tutti gli aerei d'Italia comprende già quello di un aeroporto nelle stesse ore (daNominare in filtri.mjs).
    ...(s.settore_slug === 'aerei' && s.zona_tipo === 'nazionale' && !aeroporto && !s.esclude_trasporti && fermaTuttiGliAerei(s.categoria) ? { tutti_gli_aerei: true } : {}),
  };
}
