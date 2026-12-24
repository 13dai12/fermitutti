// Lo storico dentro l'aggiornamento da un computer in Italia: lo script del timer, dall'inizio alla fine, contro una fonte
// finta e un «GitHub» locale. Sta in un file a parte da italia.test.mjs perché le due prove durano qualche secondo: così girano insieme.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { avviaFonteFinta } from '../scripts/fonte-finta.mjs';
import { leggiCsv, scriviCsv, COLONNE_STORICO } from '../scripts/lib/storico.mjs';
import { inOrdine, GIORNI_MIT } from '../scripts/lib/storico-fonti.mjs';
import { aggiungiGiorni } from '../scripts/lib/date.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(RADICE, 'scripts', 'aggiorna-italia.sh');
let fonte;
let cartella;
before(async () => { fonte = await avviaFonteFinta(0); cartella = mkdtempSync(join(tmpdir(), 'fermitutti-italia-storico-')); });
after(() => { fonte.server.close(); rmSync(cartella, { recursive: true, force: true }); });

const git = (...argomenti) => execFileSync('git', argomenti, { encoding: 'utf8' }).trim();
// Lo script va avviato senza bloccare questo processo: qui gira anche la fonte finta, che deve poter rispondere.
const esegui = promisify(execFile);

test('aggiorna-italia.sh: lo storico si aggiorna una volta al giorno, e non ferma mai gli scioperi in calendario', async () => {
  // Lo storico vero com'era l'11 novembre 2026, senza le righe doppie (il finto Ministero non le distingue).
  const OGGI = '2026-11-11';
  const vere = leggiCsv(readFileSync(join(RADICE, 'data', 'storico.csv'), 'utf8')).filter((r) => r.fine < OGGI);
  const storico = inOrdine([...new Map(vere.map((r) => [JSON.stringify(r), r])).values()]);
  const it = (iso) => iso.split('-').reverse().join('/');
  const stato = { fatto: 'Effettuato', ritirato: 'Revocato (include le azioni di revoca, sospensione e differimento)', 'in attesa': 'In Programma' };
  const comeIlMinistero = (r) => ({ ...r, inizio: it(r.inizio), fine: it(r.fine), proclamazione: it(r.proclamazione), stato: stato[r.esito] });
  const recenti = storico.filter((r) => r.inizio >= aggiungiGiorni(OGGI, -GIORNI_MIT));
  const nuova = { ...recenti.at(-1), inizio: '2026-11-10', fine: '2026-11-10', categoria: 'PERSONALE SOC. NUOVA' };

  // Un codice come quello vero, ma con una build di prova che rifiuta lo storico con la riga «GUASTA».
  const codiceFinto = join(cartella, 'codice-storico');
  mkdirSync(join(codiceFinto, 'scripts'), { recursive: true });
  for (const f of readdirSync(join(RADICE, 'scripts'))) if (f !== 'build.mjs') symlinkSync(join(RADICE, 'scripts', f), join(codiceFinto, 'scripts', f));
  writeFileSync(join(codiceFinto, 'scripts', 'build.mjs'), `import { readFileSync } from 'node:fs';
export async function build({ dataDir }) { if (readFileSync(dataDir + '/storico.csv', 'utf8').includes('GUASTA')) throw new Error('build di prova: storico rifiutato'); }
`);

  let giro = 0;
  /** Un «GitHub» e un computer nuovi, con lo storico inviato in un certo giorno; poi un aggiornamento. */
  const prepara = (inviatoIl) => {
    const qui = join(cartella, `storico-${++giro}`);
    const lavoro = join(qui, 'lavoro'), nudo = join(qui, 'github.git'), base = join(qui, 'base');
    mkdirSync(join(lavoro, 'data'), { recursive: true });
    mkdirSync(base);
    git('init', '--quiet', '--bare', '--initial-branch=main', nudo);
    git('init', '--quiet', '--initial-branch=main', lavoro);
    writeFileSync(join(lavoro, 'data', 'storico.csv'), scriviCsv(COLONNE_STORICO, storico));
    writeFileSync(join(lavoro, 'data', 'revoche.csv'), readFileSync(join(RADICE, 'data', 'revoche.csv')));
    git('-C', lavoro, 'add', 'data');
    execFileSync('git', ['-C', lavoro, '-c', 'user.name=Prova', '-c', 'user.email=prova@esempio.it', 'commit', '--quiet', '-m', 'inizio'], { env: { ...process.env, GIT_COMMITTER_DATE: inviatoIl, GIT_AUTHOR_DATE: inviatoIl } });
    git('-C', lavoro, 'push', '--quiet', nudo, 'main');
    symlinkSync(codiceFinto, join(base, 'codice'));
    git('clone', '--quiet', nudo, join(base, 'repo'));
    return {
      avvia: async (scenario = 'ok', adesso = `${OGGI}T10:00:00Z`, altro = {}) => {
        const r = await esegui('sh', [SCRIPT], { encoding: 'utf8', env: { ...process.env, ...altro, FERMITUTTI_BASE: base, FONTE_URL: `${fonte.url}/scioperi?scenario=${scenario}`, TENTATIVI: '1', ATTESA_MS: '1', TIMEOUT_MS: '2000', ADESSO: adesso } });
        return r.stdout + r.stderr;
      },
      cambiati: () => git('-C', nudo, 'show', '--format=', '--name-only', 'main').split('\n').sort(),
      storico: () => leggiCsv(execFileSync('git', ['-C', nudo, 'show', 'main:data/storico.csv'], { encoding: 'utf8', maxBuffer: 1e8 })),
      pulito: () => git('-C', join(base, 'repo'), 'status', '--porcelain') === '',
    };
  };

  // 1. Lo sciopero di ieri entra nello storico insieme agli scioperi in calendario, in un solo invio.
  fonte.passati.righe = [...recenti, nuova].map(comeIlMinistero);
  const a = prepara('2026-11-01T10:00:00Z');
  const prima = await a.avvia();
  assert.match(prima, /Storico, Ministero: [0-9]+ scioperi fino al [0-9-]+, aggiornato/);
  assert.match(prima, /Pubblicato/);
  assert.deepEqual(a.cambiati(), ['data/scioperi.json', 'data/stato.json', 'data/storico.csv']);
  assert.equal(a.storico().length, storico.length + 1);
  // 2. Nello stesso giorno non si rilegge, anche se c'è altro da pubblicare.
  fonte.passati.righe = recenti.map(comeIlMinistero);
  const poi = await a.avvia('con-genova', `${OGGI}T12:00:00Z`);
  assert.match(poi, /Pubblicato/);
  assert.doesNotMatch(poi, /Storico/);
  assert.ok(!a.cambiati().includes('data/storico.csv'));

  // 3. Il Ministero dà un elenco a metà: gli scioperi in calendario partono, lo storico resta quello di prima.
  fonte.passati.righe = recenti.slice(0, 5).map(comeIlMinistero);
  const b = prepara('2026-11-01T10:00:00Z');
  const aMeta = await b.avvia();
  assert.match(aMeta, /non aggiornato \(lette 5 righe/);
  assert.match(aMeta, /Pubblicato/);
  assert.deepEqual(b.cambiati(), ['data/scioperi.json', 'data/stato.json']);
  assert.ok(b.pulito());

  // 4. Lo storico nuovo rompe la costruzione del sito: si rimette quello di prima e si pubblica lo stesso.
  fonte.passati.righe = [...recenti, { ...nuova, categoria: 'PERSONALE GUASTA' }].map(comeIlMinistero);
  const c = prepara('2026-11-01T10:00:00Z');
  const rotto = await c.avvia();
  assert.match(rotto, /rimetto quello di prima/);
  assert.match(rotto, /Pubblicato/);
  assert.deepEqual(c.cambiati(), ['data/scioperi.json', 'data/stato.json']);
  assert.ok(c.pulito());

  // 5. Fonte guasta: si pubblica lo stato e lo storico non si prova nemmeno a leggerlo.
  const d = prepara('2026-11-01T10:00:00Z');
  const guasta = await d.avvia('errore500');
  assert.match(guasta, /Pubblicato: fonte guasta/);
  assert.doesNotMatch(guasta, /Storico/);

  // 6. Il giro dura già da troppo: gli scioperi in calendario partono, lo storico aspetta.
  fonte.passati.righe = [...recenti, nuova].map(comeIlMinistero);
  const f = prepara('2026-11-01T10:00:00Z');
  const lungo = await f.avvia('ok', undefined, { FERMITUTTI_LIMITE_STORICO: '0' });
  assert.match(lungo, /giro è già lungo/);
  assert.doesNotMatch(lungo, /Storico, /);
  assert.match(lungo, /Pubblicato/);
  assert.deepEqual(f.cambiati(), ['data/scioperi.json', 'data/stato.json']);
  fonte.passati.righe = [];
});

test('i tempi di un giro stanno in quello del timer, con sei minuti per costruire e inviare', () => {
  const leggi = (p) => readFileSync(join(RADICE, 'scripts', p), 'utf8');
  const timer = 60 * Number(/^TimeoutStartSec=(\d+)min$/m.exec(leggi('installa-aggiornamento-italia.sh'))[1]);
  const inizio = Number(/FERMITUTTI_LIMITE_STORICO:-(\d+)/.exec(leggi('aggiorna-italia.sh'))[1]);
  const storico = Number(/SCADENZA_MS = ([\d_]+)/.exec(leggi('aggiorna-storico.mjs'))[1].replaceAll('_', '')) / 1000;
  const fonti = /TEMPI_MS = \{ storico: ([\d_]+), revoche: ([\d_]+) \}/.exec(leggi('aggiorna-storico.mjs')).slice(1).reduce((s, x) => s + Number(x.replaceAll('_', '')) / 1000, 0);
  assert.deepEqual([timer, inizio, storico], [900, 360, 180]);
  assert.ok(fonti < storico && timer - inizio - storico >= 360);
});
