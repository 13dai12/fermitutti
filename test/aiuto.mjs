// Dati di prova costruiti con la pipeline vera: gli scioperi del Ministero del 10/11/2026 (nel formato della pagina nuova)
// più scioperi inventati per provare revoca (9001) e rinvio con nuovo codice (9002 -> 9003).
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analizzaPaginaMit } from '../scripts/lib/mit.mjs';
import { validaElementi } from '../scripts/lib/valida.mjs';
import { normalizza } from '../scripts/lib/normalizza.mjs';
import { unisci, archivioVuoto } from '../scripts/lib/archivio.mjs';
import { compatto } from '../scripts/lib/presenta.mjs';
import { perAssistente } from '../scripts/lib/fasce.mjs';
import { rigaMit, conRighe } from '../scripts/fonte-finta.mjs';

const daCancellare = [];
process.on('exit', () => { for (const c of daCancellare) rmSync(c, { recursive: true, force: true }); });
/** Una cartella temporanea che sparisce alla fine del file di prova: una build pesa 12 MB, e su molti computer /tmp è in memoria. */
export function cartellaDiProva(nome) {
  const c = mkdtempSync(join(tmpdir(), `fermitutti-${nome}-`));
  daCancellare.push(c);
  return c;
}

export const PAGINA_MIT = readFileSync(new URL('./fixtures/calendario-mit.html', import.meta.url), 'utf8');

const PROVA = { rilevanza: 'Locale', regione: 'Lazio', provincia: 'Roma', settore: 'Trasporto pubblico locale', modalita: '4 ORE: DALLE 08.30 ALLE 12.30', sindacati: 'OSR PROVA ROMA', categoria: 'PERSONALE SOC. ATAC DI ROMA' };
export const FINTI = {
  9001: rigaMit({ codice: 9001, inizio: '18/11/2026', settore: 'Ferroviario', rilevanza: 'Regionale', regione: 'Lombardia', provincia: 'Tutte', modalita: '8 ORE: DALLE 09.00 ALLE 17.00', sindacati: 'OSR PROVA', categoria: 'PERSONALE SOC. TRENORD' }),
  9002: rigaMit({ codice: 9002, inizio: '19/11/2026', ...PROVA }),
  9003: rigaMit({ codice: 9003, inizio: '26/11/2026', ...PROVA }),
};

/** La pagina di prova con delle righe in più. */
export const paginaCon = (...righe) => conRighe(PAGINA_MIT, ...righe);
/** La pagina senza la riga che nel vecchio feed aveva quel codice. */
export function paginaSenza(codice, pagina = PAGINA_MIT) {
  const righe = pagina.match(/<tr style=[\s\S]*?<\/tr>/g);
  const tolta = righe.find((r) => r.includes(`data-codice="${codice}"`));
  if (!tolta) throw new Error(`nessuna riga con codice ${codice}`);
  return pagina.replace(tolta, '');
}

/** Le righe lette dalla pagina, con il codice scritto apposta per i test. */
export function elementiDi(pagina) {
  const codici = [...pagina.matchAll(/<tr style=[^>]*? data-codice="([^"]+)"/g)].map((m) => m[1]);
  const { righe } = analizzaPaginaMit(pagina);
  if (codici.length !== righe.length) throw new Error('ogni riga di prova deve avere data-codice');
  return righe.map((r, i) => ({ ...r, id: codici[i] }));
}

export function elabora(pagina, precedente, adesso) {
  const oggi = adesso.slice(0, 10);
  const v = validaElementi(elementiDi(pagina), { oggi });
  if (!v.ok) throw new Error(v.errori.join('; '));
  return unisci(precedente, v.record.map(normalizza), { adesso, oggi, fonte: { url: 'prova', aggiornato_al: analizzaPaginaMit(pagina).aggiornatoAl } });
}

let cache = null;
/** Archivio dopo due aggiornamenti: il 10/11 sera e l'11/11 mattina. */
export function archivioDiProva() {
  if (cache) return structuredClone(cache);
  const primo = elabora(paginaCon(FINTI[9001], FINTI[9002]), archivioVuoto(), '2026-11-10T22:00:00.000Z');
  const secondo = elabora(paginaCon(FINTI[9003]), primo.archivio, '2026-11-11T07:00:00.000Z');
  cache = secondo.archivio;
  return structuredClone(cache);
}

export function compattiDiProva() {
  const a = archivioDiProva();
  const perSlug = new Map(a.scioperi.map((s) => [s.slug, s]));
  return a.scioperi.map((s) => compatto(s, perSlug));
}

export function baseDiProva() {
  const leggi = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
  const luoghi = leggi('../data/luoghi.json');
  const settori = Object.entries(leggi('../data/settori.json')).filter(([k]) => !k.startsWith('_')).map(([, s]) => ({ slug: s.slug, nome: s.nome, breve: s.breve }));
  // Le stesse fasce che la build scrive in public/dati/base.json.
  const fasce = perAssistente();
  return { luoghi: { regioni: luoghi.regioni, citta: luoghi.citta }, settori, assistente: leggi('../data/assistente.json'), fasce };
}
