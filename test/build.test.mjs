// Build completa: pagine, link interni, metadati, dati strutturati, file statici.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildDiProva as costruisci } from './costruisci.mjs';
import { archivioDiProva } from './aiuto.mjs';
import { BASE, letterale, CI_SONO_SEGNAPOSTI } from './dominio.mjs';
import configAffiliati from '../config/affiliati.mjs';
import { descrizioneBreve, MAX_DESCRIZIONE, titoloBreve, MAX_TITOLO } from '../scripts/lib/html.mjs';

const B = letterale(BASE);
/** Qui si controllano anche le immagini di anteprima. */
const buildDiProva = () => costruisci({ immagini: true });

function tuttiIFile(dir) {
  const out = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...tuttiIFile(p)); else out.push(p);
  }
  return out;
}

test('AdSense: codice di verifica nelle pagine e ads.txt giusto, ma nessuno script pubblicitario', async () => {
  const { uscita } = await buildDiProva();
  const id = String(configAffiliati.pubblicita?.idEditore ?? '').trim();
  if (!id) {
    assert.ok(!existsSync(join(uscita, 'ads.txt')));
    assert.doesNotMatch(readFileSync(join(uscita, 'index.html'), 'utf8'), /google-adsense-account/);
    return;
  }
  const meta = `<meta name="google-adsense-account" content="${id}">`;
  for (const p of ['index.html', 'citta/milano/index.html', 'privacy/index.html', '404.html']) {
    const t = readFileSync(join(uscita, p), 'utf8');
    assert.equal(t.slice(0, t.indexOf('</head>')).split(meta).length - 1, 1, `${p}: codice di verifica una volta, nella testata`);
  }
  // Il widget va dentro altri siti: lì il codice non serve.
  assert.doesNotMatch(readFileSync(join(uscita, 'widget', 'milano', 'index.html'), 'utf8'), /google-adsense-account/);
  assert.equal(readFileSync(join(uscita, 'ads.txt'), 'utf8'), `google.com, ${id.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
  if (!configAffiliati.pubblicita?.attiva) {
    for (const f of tuttiIFile(uscita).filter((x) => /\.(html|js)$/.test(x))) {
      assert.doesNotMatch(readFileSync(f, 'utf8'), /adsbygoogle|googlesyndication|doubleclick/, `${relative(uscita, f)}: nessuno script pubblicitario finché la pubblicità è spenta`);
    }
  }
});

test('la build produce tutte le pagine e i file attesi', async () => {
  const { uscita, messaggi } = await buildDiProva();
  const a = archivioDiProva();
  for (const s of a.scioperi) {
    assert.ok(existsSync(join(uscita, 'sciopero', s.slug, 'index.html')), s.slug);
    assert.ok(existsSync(join(uscita, 'og', `${s.slug}.png`)), `anteprima ${s.slug}`);
  }
  for (const p of ['index.html', '404.html', 'citta/index.html', 'citta/milano/index.html', 'regione/lombardia/index.html', 'settore/treni/index.html',
    'calendario/index.html', 'assistente/index.html', 'incorpora/index.html', 'widget/milano/index.html', 'come-funziona/index.html', 'fonti/index.html',
    'privacy/index.html', 'note-legali/index.html', 'contatti/index.html', 'stato/index.html', 'sitemap.xml', 'robots.txt', '_headers',
    '.well-known/security.txt', 'dati/scioperi.json', 'dati/base.json', 'dati/stato.json', 'stile.css', 'tema.js', 'js/app.js', 'js/assistente.js',
    'icona.svg', 'icona-180.png', 'og/predefinita.png', 'ics/italia.ics', 'ics/citta-roma.ics', 'ics/regione-sicilia.ics', 'ics/settore-aerei.ics']) {
    assert.ok(existsSync(join(uscita, p)), p);
  }
  if (CI_SONO_SEGNAPOSTI) assert.ok(messaggi.some((m) => /segnaposto ancora da compilare/.test(m)), 'avviso sui segnaposto');
  // La funzione dell'ora del controllo gira solo sul suo indirizzo: il resto del sito resta fatto di file statici.
  assert.deepEqual(JSON.parse(readFileSync(join(uscita, '_routes.json'), 'utf8')), { version: 1, include: ['/api/stato'], exclude: [] });
  assert.ok(existsSync(join(uscita, 'js', 'stato.js')));
  for (const p of ['index.html', 'citta/milano/index.html', 'stato/index.html']) {
    assert.match(readFileSync(join(uscita, p), 'utf8'), /<time datetime="[^"]+"[^>]* data-controllo>/, `ora del controllo aggiornabile in ${p}`);
  }
  const png = readFileSync(join(uscita, 'og', 'predefinita.png'));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test('ogni link interno porta a un file esistente; niente script o stili in linea', async () => {
  const { uscita } = await buildDiProva();
  const html = tuttiIFile(uscita).filter((f) => f.endsWith('.html'));
  assert.ok(html.length > 150, `pagine: ${html.length}`);
  const rotti = [];
  for (const f of html) {
    const t = readFileSync(f, 'utf8');
    for (const m of t.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
      let p = m[1];
      if (p.endsWith('/')) p += 'index.html';
      if (!existsSync(join(uscita, p))) rotti.push(`${relative(uscita, f)} -> ${m[1]}`);
    }
    for (const s of t.matchAll(/<script\b([^>]*)>/g)) {
      assert.ok(/\bsrc="\//.test(s[1]) || /type="application\/ld\+json"/.test(s[1]), `${relative(uscita, f)}: script in linea ${s[0]}`);
    }
    assert.ok(!/\sstyle="/.test(t), `${relative(uscita, f)}: attributo style in linea`);
    assert.ok(!/\son[a-z]+="/i.test(t), `${relative(uscita, f)}: gestore di eventi in linea`);
    assert.ok(!/href="(javascript|data|vbscript):/i.test(t), `${relative(uscita, f)}: link pericoloso`);
  }
  assert.deepEqual(rotti, []);
});

test('gli avvisi dei singoli scioperi non si linkano: si linka la pagina stabile con gli avvisi dell\'azienda', async () => {
  // Il 20 novembre 2026 tre avvisi usati come fonte non c'erano più (errore 404): i visitatori trovavano link rotti.
  const { uscita } = await buildDiProva();
  const avvisi = JSON.parse(readFileSync(new URL('../data/fasce_garanzia.json', import.meta.url), 'utf8')).fasce
    .filter((v) => v.origine === 'avviso' && v.mostra !== false);
  assert.ok(avvisi.length > 5);
  const testi = tuttiIFile(uscita).filter((f) => f.endsWith('.html') || f.endsWith('.json')).map((f) => [relative(uscita, f), readFileSync(f, 'utf8')]);
  for (const v of avvisi) {
    for (const [nome, t] of testi) assert.ok(!t.includes(v.fonte_url), `${nome}: link all'avviso di ${v.id}, che sparirà`);
  }
  const bergamo = readFileSync(join(uscita, 'citta', 'bergamo', 'index.html'), 'utf8');
  assert.match(bergamo, /href="https:[/][/]www[.]atb[.]bergamo[.]it[/]avvisi"/);
  assert.match(bergamo, /avviso dell'azienda «VENERDÌ 20 NOVEMBRE PROCLAMATO SCIOPERO NAZIONALE DA CGIL» per lo sciopero di venerdì 20 novembre 2026/);
});

test('ogni pagina ha titolo, descrizione, canonical, lingua e un solo h1', async () => {
  const { uscita } = await buildDiProva();
  const pagine = tuttiIFile(uscita).filter((f) => f.endsWith('.html') && !f.includes('/widget/'));
  const titoli = new Set();
  for (const f of pagine) {
    const t = readFileSync(f, 'utf8');
    const nome = relative(uscita, f);
    assert.match(t, /^<!doctype html>\n<html lang="it">/, nome);
    const titolo = /<title>([^<]{10,})<\/title>/.exec(t);
    assert.ok(titolo, `${nome}: titolo`);
    const titoloLeggibile = titolo[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    assert.ok(titoloLeggibile.length <= MAX_TITOLO, `${nome}: titolo di ${titoloLeggibile.length} caratteri, oltre ${MAX_TITOLO} (Bing: «Title too long»)`);
    assert.ok(!titoloLeggibile.endsWith('…'), `${nome}: titolo tagliato, manca una versione breve`);
    titoli.add(titolo[1]);
    assert.match(t, /<meta name="description" content="[^"]{50,}">/, `${nome}: descrizione`);
    // Bing segnala come errore SEO le descrizioni fuori da 25-160 caratteri (contati dopo aver tolto gli escape HTML).
    const descrizione = /<meta name="description" content="([^"]*)">/.exec(t)[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    assert.ok(descrizione.length <= MAX_DESCRIZIONE, `${nome}: descrizione di ${descrizione.length} caratteri, oltre ${MAX_DESCRIZIONE}`);
    assert.match(t, new RegExp(`<meta property="og:description" content="${letterale(/<meta name="description" content="([^"]*)">/.exec(t)[1])}">`), `${nome}: og:description uguale`);
    assert.match(t, new RegExp('<link rel="canonical" href="' + B + '/[^"]*">'), `${nome}: canonical`);
    assert.equal((t.match(/<h1[\s>]/g) || []).length, 1, `${nome}: un solo h1`);
    assert.match(t, new RegExp('<meta property="og:image" content="' + B + '/og/[a-z0-9-]+[.]png">'), `${nome}: anteprima`);
  }
  assert.ok(titoli.size > pagine.length * 0.6, 'titoli in gran parte diversi');
});

test('le pagine indicizzabili hanno titoli e descrizioni unici; un canonical verso un\'altra pagina porta a una pagina della sitemap', async () => {
  const { uscita } = await buildDiProva();
  const sitemap = readFileSync(join(uscita, 'sitemap.xml'), 'utf8');
  const titoli = new Map();
  const descrizioni = new Map();
  for (const f of tuttiIFile(uscita).filter((x) => x.endsWith('.html') && !x.includes('/widget/'))) {
    const t = readFileSync(f, 'utf8');
    if (/<meta name="robots" content="noindex/.test(t)) continue;
    const nome = relative(uscita, f);
    const titolo = /<title>([^<]+)<\/title>/.exec(t)[1];
    const descrizione = /<meta name="description" content="([^"]*)">/.exec(t)[1];
    assert.ok(!titoli.has(titolo), `${nome}: stesso titolo di ${titoli.get(titolo)}`);
    assert.ok(!descrizioni.has(descrizione), `${nome}: stessa descrizione di ${descrizioni.get(descrizione)}`);
    titoli.set(titolo, nome);
    descrizioni.set(descrizione, nome);
    const canonical = /<link rel="canonical" href="([^"]+)">/.exec(t)[1];
    const proprio = `${BASE}/${nome.replace(/index\.html$/, '').replace(/^404\.html$/, '404.html')}`;
    if (canonical !== proprio && !nome.endsWith('404.html')) {
      assert.ok(sitemap.includes(`<loc>${canonical}</loc>`), `${nome}: il canonical ${canonical} è nella sitemap`);
      assert.ok(!sitemap.includes(`<loc>${proprio}</loc>`), `${nome}: una copia non va nella sitemap`);
    }
  }
});

test('dati strutturati schema.org Event sulle pagine degli scioperi', async () => {
  const { uscita } = await buildDiProva();
  const a = archivioDiProva();
  const htmlDi = (slug) => readFileSync(join(uscita, 'sciopero', slug, 'index.html'), 'utf8');
  const leggiLd = (slug) => JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(htmlDi(slug))[1]);
  const per = (id) => a.scioperi.find((s) => s.id === id);
  const treni = leggiLd(per('8635').slug);
  assert.equal(treni['@type'], 'Event');
  assert.equal(treni.eventStatus, 'https://schema.org/EventScheduled');
  assert.equal(treni.startDate, '2026-11-20T21:00:00');
  assert.equal(treni.location.address.addressCountry, 'IT');
  assert.equal(leggiLd(per('9001').slug).eventStatus, 'https://schema.org/EventCancelled');
  // Rinvio con nuovo codice (9002 -> 9003): la nuova pagina è l'evento rinviato, con la data di prima.
  const rinviato = leggiLd(per('9003').slug);
  assert.equal(rinviato.eventStatus, 'https://schema.org/EventRescheduled');
  assert.equal(rinviato.startDate, '2026-11-26T08:30:00');
  assert.equal(rinviato.previousStartDate, '2026-11-19');
  // La vecchia pagina non descrive più un evento: niente Event doppione.
  assert.doesNotMatch(htmlDi(per('9002').slug), /application\/ld\+json/);
  assert.equal(treni.previousStartDate, undefined);
  assert.equal(leggiLd(per('8603').slug).location.address.addressLocality, 'Napoli');
});

test('sitemap, robots e security.txt', async () => {
  const { uscita } = await buildDiProva();
  const sitemap = readFileSync(join(uscita, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, new RegExp('<loc>' + B + '/</loc>'));
  assert.match(sitemap, /sciopero\/2026-11-20-treni-nazionale/);
  assert.doesNotMatch(sitemap, /2026-11-10-/, 'gli scioperi già passati non vanno nella sitemap');
  assert.doesNotMatch(sitemap, /widget|stato\//);
  assert.match(readFileSync(join(uscita, 'robots.txt'), 'utf8'), new RegExp('Sitemap: ' + B + '/sitemap[.]xml'));
  const sec = readFileSync(join(uscita, '.well-known', 'security.txt'), 'utf8');
  assert.match(sec, /^Contact: mailto:/m);
  const scade = /^Expires: (.+)$/m.exec(sec)[1];
  assert.ok(Date.parse(scade) > Date.parse('2026-11-11') && Date.parse(scade) < Date.parse('2027-11-11'));
});

test('la home statica mostra oggi, domani e i prossimi 7 giorni con gli stati giusti', async () => {
  const { uscita } = await buildDiProva();
  const t = readFileSync(join(uscita, 'index.html'), 'utf8');
  assert.match(t, /<section id="oggi"[\s\S]*Nessuno sciopero in calendario per oggi/);
  assert.match(t, /Bus, tram e metro a Venezia/);
  assert.match(t, /Venerdì 13 novembre/);
  assert.match(t, /pill-stato revocato">Revocato/, 'il revocato del 18 resta visibile');
  const dati = JSON.parse(readFileSync(join(uscita, 'dati', 'scioperi.json'), 'utf8'));
  assert.equal(dati.scioperi.length, 35);
  assert.equal(dati.stato.oggi_build, '2026-11-11');
});

test('la pagina di uno sciopero escluso dai trasporti lo dice chiaramente', async () => {
  const { uscita } = await buildDiProva();
  const s = archivioDiProva().scioperi.find((x) => x.id === '8640');
  const t = readFileSync(join(uscita, 'sciopero', s.slug, 'index.html'), 'utf8');
  assert.match(t, /esclude il settore dei trasporti/);
  const rinviato = archivioDiProva().scioperi.find((x) => x.id === '9002');
  const r = readFileSync(join(uscita, 'sciopero', rinviato.slug, 'index.html'), 'utf8');
  assert.match(r, /Vai allo sciopero del giovedì 26 novembre/);
});

test('descrizioneBreve: entro 160 caratteri, finisce a una frase, a un inciso o a una parola intera', () => {
  const corta = 'No. Domani non c\'è sciopero a Roma.';
  assert.equal(descrizioneBreve(corta), corta);
  assert.equal(descrizioneBreve('  spazi   in   più  '), 'spazi in più');
  const alLimite = `${'a'.repeat(100)}. ${'b'.repeat(57)}. ${'c'.repeat(30)}`;
  assert.equal(descrizioneBreve(alLimite), `${'a'.repeat(100)}. ${'b'.repeat(57)}.`, 'una frase che finisce proprio a 160 caratteri resta intera');
  const frase = `${'a'.repeat(100)}. ${'b'.repeat(100)}.`;
  assert.equal(descrizioneBreve(frase), `${'a'.repeat(100)}.`);
  const inciso = `${'a'.repeat(50)}. ${'b'.repeat(90)}, ${'c'.repeat(40)}`;
  assert.equal(descrizioneBreve(inciso), `${'a'.repeat(50)}. ${'b'.repeat(90)}…`);
  const parole = `${'a'.repeat(50)}. ${'parola '.repeat(30)}`;
  const r = descrizioneBreve(parole);
  assert.ok(r.length <= 160 && r.endsWith('parola…'), r);
  for (let n = 150; n < 400; n += 7) {
    const t = Array.from({ length: n }, (_, i) => (i % 9 === 8 ? ', ' : (i % 23 === 22 ? '. ' : 'x'))).join('');
    assert.ok(descrizioneBreve(t).length <= 160, `lunghezza ${n}`);
  }
});

test('titoloBreve: il primo titolo che sta nel limite, altrimenti l\'ultimo tagliato a una parola intera', () => {
  assert.equal(titoloBreve(['Corto | Fermi Tutti', 'Corto']), 'Corto | Fermi Tutti');
  const lungo = `Sciopero ${'x'.repeat(60)}`;
  assert.equal(titoloBreve([`${lungo} | Fermi Tutti`, lungo, 'Sciopero corto']), 'Sciopero corto');
  const r = titoloBreve(['parola '.repeat(20)]);
  assert.ok(r.length <= MAX_TITOLO && r.endsWith('parola…'), r);
  assert.equal(titoloBreve([null, '', 'Uno']), 'Uno');
});
