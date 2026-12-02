// «Cosa ti spetta»: la pagina /rimborsi/ e il testo della richiesta, solo con le regole delle fonti ufficiali.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDiProva } from './costruisci.mjs';
import { archivioDiProva } from './aiuto.mjs';
import { richiesta } from '../src/js/ui-rimborsi.mjs';

test('pagina dei rimborsi: titolo e descrizione nei limiti, fonti ufficiali, nella sitemap e nel piè di pagina', async () => {
  const { uscita } = await buildDiProva();
  const t = readFileSync(join(uscita, 'rimborsi', 'index.html'), 'utf8');
  const titolo = /<title>(.*?)<\/title>/.exec(t)[1];
  const descrizione = /<meta name="description" content="(.*?)">/.exec(t)[1];
  assert.ok(titolo.length <= 65, titolo);
  assert.ok(descrizione.length <= 160, descrizione);
  for (const u of ['eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:32021R0782', 'CELEX:32004R0261', 'CELEX:62020CJ0028', 'trenitalia.com/it/informazioni/la-guida-del-viaggiatore/i-rimborsi.html', '8-Rimborsi_e_indennizzi.pdf']) assert.ok(t.includes(u), u);
  assert.match(t, /id="richiesta-form"/);
  assert.ok(readFileSync(join(uscita, 'sitemap.xml'), 'utf8').includes('/rimborsi/</loc>'));
  assert.match(readFileSync(join(uscita, 'index.html'), 'utf8'), /<a href="\/rimborsi\/">Rimborsi<\/a>/);
  const treno = archivioDiProva().scioperi.find((s) => s.settore_slug === 'treni' && s.stato === 'confermato');
  assert.match(readFileSync(join(uscita, 'sciopero', treno.slug, 'index.html'), 'utf8'), /<a href="\/rimborsi\/">Cosa ti spetta/);
});

test('testo della richiesta: treni Trenitalia, regionali, Italo e voli, con le regole giuste', () => {
  const frecce = richiesta({ mezzo: 'frecce', fatto: 'rinuncia', data: '2026-12-04', numero: '9512' });
  assert.match(frecce.testo, /il treno 9512 del 4 dicembre 2026/);
  assert.match(frecce.testo, /rimborso integrale, senza trattenute/);
  const regionale = richiesta({ mezzo: 'regionale', fatto: 'rinuncia' });
  assert.match(regionale.spetta[0], /entro le 23:59 del giorno prima/);
  assert.match(regionale.testo, /punto 8\.1/);
  const ritardo = richiesta({ mezzo: 'frecce', fatto: 'ritardo120' });
  assert.match(ritardo.testo, /indennizzo del 50%/);
  assert.match(ritardo.testo, /paragrafo 10 dell'articolo 19/);
  assert.match(richiesta({ mezzo: 'regionale', fatto: 'ritardo60' }).testo, /punto 8\.7\.1.*indennizzo del 25%/s);
  assert.match(richiesta({ mezzo: 'italo', fatto: 'rinuncia' }).spetta[0], /condizioni del tuo biglietto Italo/);
  const volo = richiesta({ mezzo: 'aereo', fatto: 'cancellato', chi: 'compagnia', distanza: '400' });
  assert.match(volo.testo, /compensazione pecuniaria di 400 euro/);
  assert.match(volo.testo, /C-28\/20/);
  const esterni = richiesta({ mezzo: 'aereo', fatto: 'cancellato', chi: 'esterni' });
  assert.ok(!/compensazione pecuniaria/.test(esterni.testo), 'niente compensazione chiesta per lo sciopero dei controllori');
  assert.match(richiesta({ mezzo: 'aereo', fatto: 'cancellato', chi: 'non-so' }).testo, /Se la cancellazione è dovuta allo sciopero del vostro personale/);
  assert.match(richiesta({ mezzo: 'frecce', fatto: 'cancellato', numero: '<script>9' }).testo, /il treno script9 /, 'il numero perde i caratteri strani');
});
