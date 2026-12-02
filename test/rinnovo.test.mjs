// Le novità del 2 dicembre 2026 nelle pagine generate: «Posso partire?», «Ora per ora», dati per il browser, nessuno stile in linea.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildDiProva } from './costruisci.mjs';
import { archivioDiProva } from './aiuto.mjs';

const file = (uscita, p) => (p.endsWith('/') ? join(uscita, p, 'index.html') : join(uscita, p));
function tutteLePagine(cartella) {
  const out = [];
  for (const n of readdirSync(cartella)) {
    const p = join(cartella, n);
    if (statSync(p).isDirectory()) out.push(...tutteLePagine(p)); else if (n.endsWith('.html')) out.push(p);
  }
  return out;
}

test('il controllo del viaggio è in home, città, regioni, settori e scioperi in programma', async () => {
  const { uscita } = await buildDiProva();
  for (const p of ['/', '/citta/roma/', '/regione/lombardia/', '/settore/treni/', '/settore/aerei/']) {
    const t = readFileSync(file(uscita, p), 'utf8');
    assert.match(t, /<section class="viaggio solo-js" id="viaggio"/, p);
    for (const id of ['v-giorno', 'v-ora', 'v-mezzo', 'v-luogo', 'viaggio-esito']) assert.ok(t.includes(`id="${id}"`), `${p}: ${id}`);
    assert.match(t, /<select id="v-ora" class="campo">/, `${p}: l'ora è un elenco`);
    assert.ok(!t.includes('type="time"'), `${p}: niente orologio del telefono`);
  }
  assert.match(readFileSync(file(uscita, '/citta/roma/'), 'utf8'), /<option value="c:roma"[^>]* selected>Roma<\/option>/, 'la città della pagina è già scelta');
  const futuro = archivioDiProva().scioperi.find((s) => s.giorno_da > '2026-11-11' && s.stato === 'confermato');
  assert.match(readFileSync(file(uscita, `/sciopero/${futuro.slug}/`), 'utf8'), /id="viaggio"/);
  const passato = archivioDiProva().scioperi.find((s) => (s.giorno_a || s.fine) < '2026-11-11');
  if (passato) assert.ok(!readFileSync(file(uscita, `/sciopero/${passato.slug}/`), 'utf8').includes('id="viaggio"'), 'non negli scioperi passati');
});

test('ora per ora: barre con i loro tratti scritti anche in parole, solo con uno sciopero', async () => {
  const { uscita } = await buildDiProva();
  const conBarre = archivioDiProva().scioperi.filter((s) => s.giorno_a >= '2026-11-11' && s.stato === 'confermato' && s.settore_slug === 'treni');
  assert.ok(conBarre.length);
  const t = readFileSync(file(uscita, `/sciopero/${conBarre[0].slug}/`), 'utf8');
  const sezione = /<section class="ora-per-ora".*?<\/section>/s.exec(t);
  assert.ok(sezione, 'sezione presente');
  for (const f of sezione[0].matchAll(/<figure class="giornata" data-giorno="(\d{4}-\d{2}-\d{2})" data-mezzo="([a-z-]+)">(.*?)<\/figure>/gs)) {
    const rett = [...f[3].matchAll(/<rect x="(\d+)" y="0" width="(\d+)" height="12" class="b-(normale|sciopero|incerto|garantito)"\/>/g)];
    assert.ok(rett.length, `${f[2]}: barra`);
    assert.equal(rett.reduce((n, r) => n + Number(r[2]), 0), 1440, `${f[2]}: la barra copre le 24 ore`);
    assert.equal([...f[3].matchAll(/<li class="f-/g)].length, rett.length, `${f[2]}: un tratto scritto per ogni pezzo di barra`);
  }
});

test('nessuno stile in linea nelle pagine (la CSP lo vieta): le barre usano attributi SVG', async () => {
  const { uscita } = await buildDiProva();
  for (const p of tutteLePagine(uscita)) {
    const t = readFileSync(p, 'utf8');
    assert.ok(!/<[a-z][^>]*\sstyle=/i.test(t), `${p}: attributo style`);
    assert.ok(!/<script(?![^>]*\b(src|type="application\/ld\+json")=?)[^>]*>/i.test(t), `${p}: script in linea`);
  }
});

test('dati per il browser: orari per mezzo negli scioperi, fasce con il loro codice e franchigie ufficiali', async () => {
  const { uscita } = await buildDiProva();
  const dati = JSON.parse(readFileSync(join(uscita, 'dati', 'scioperi.json'), 'utf8'));
  assert.ok(dati.scioperi.every((s) => s.finestre && typeof s.finestre === 'object'));
  assert.ok(dati.scioperi.some((s) => s.finestre.treni));
  const base = JSON.parse(readFileSync(join(uscita, 'dati', 'base.json'), 'utf8'));
  assert.ok(base.fasce.every((v) => v.id));
  assert.deepEqual(base.franchigie.map((f) => f.id), ['aerei-enac', 'treni-cgsse']);
});

test('CSS e JavaScript nella cartella con la versione nel percorso, con import senza parametri', async () => {
  const { uscita, esito } = await buildDiProva();
  const t = readFileSync(join(uscita, 'index.html'), 'utf8');
  const r = `/r/${esito.versione}`;
  for (const x of [`${r}/stile.css`, `${r}/tema.js`, `${r}/js/app.js`]) {
    assert.ok(t.includes(`"${x}"`), `la pagina usa ${x}`);
    assert.ok(readFileSync(join(uscita, x)).length > 0, `${x} esiste`);
  }
  assert.ok(!/\?v=/.test(t.replace(/<link rel="stylesheet" href="\/widget[^>]*>/g, '')), 'nessun ?v= nelle pagine');
  for (const f of readdirSync(join(uscita, 'r', esito.versione, 'js'))) {
    const js = readFileSync(join(uscita, 'r', esito.versione, 'js', f), 'utf8');
    for (const m of js.matchAll(/(?:from |import\()'([^']+)'/g)) assert.match(m[1], /^\.\/[a-z0-9-]+\.js$/, `${f}: ${m[1]}`);
  }
  assert.match(readFileSync(join(uscita, '_headers'), 'utf8'), /\n\/r\/\*\n {2}Cache-Control: public, max-age=31536000, immutable\n/);
});

test('orari dello sciopero dell\'azienda: solo negli avvisi, con la citazione e orari ben scritti', async () => {
  const { validaFasce } = await import('../scripts/lib/fasce.mjs');
  const base = { id: 'prova', tipo: 'tpl', citta: 'Milano', regione: 'Lombardia', azienda: 'ATM', fasce: [], fasce_testo: 'testo', origine: 'avviso', avviso_del: '2026-12-04', fonte_url: 'https://www.atm.it/a', pagina_scioperi_url: 'https://www.atm.it/b', verificato_il: '2026-12-02' };
  assert.equal(validaFasce([{ ...base, sciopero_orari: [{ dalle: '08:45', alle: '15:00' }, { dalle: '18:00', alle: 'fine servizio' }] }]), true);
  assert.throws(() => validaFasce([{ ...base, origine: 'regola', avviso_del: null, sciopero_orari: [{ dalle: '08:45', alle: '15:00' }] }]), /solo per un avviso/);
  assert.throws(() => validaFasce([{ ...base, sciopero_orari: [{ dalle: '8:45', alle: '15:00' }] }]), /orario di sciopero non valido/);
  assert.throws(() => validaFasce([{ ...base, sciopero_orari: [] }]), /elenco di orari/);
});
