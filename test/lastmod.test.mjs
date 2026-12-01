// Data dell'ultima modifica vera delle pagine di zona (sitemap): cambia con gli scioperi che le riguardano e nei giorni
// in cui il loro contenuto cambia, mai tutte insieme quando cambiano dati che non le toccano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ultimaModificaZona, lastmodSitemap } from '../scripts/lib/lastmod.mjs';
import { pagineDiZona, firmaZona } from '../scripts/lib/indexnow.mjs';
import { compattiDiProva, archivioDiProva } from './aiuto.mjs';
import { istanteRoma, aggiungiGiorni } from '../scripts/lib/date.mjs';

const pagina = (percorso) => pagineDiZona().find((p) => p.percorso === percorso);
const modificati = () => new Map(archivioDiProva().scioperi.map((s) => [s.id, s.modificato_il]));
const fine = (oggi) => istanteRoma(aggiungiGiorni(oggi, 1));
const lm = (percorso, oggi) => ultimaModificaZona(compattiDiProva(), modificati(), oggi, fine(oggi), pagina(percorso));

test('lastmod: mai nel futuro, e diverso tra pagine che cambiano in giorni diversi', () => {
  for (const oggi of ['2026-11-11', '2026-11-24', '2026-12-10']) {
    for (const p of pagineDiZona()) {
      const x = ultimaModificaZona(compattiDiProva(), modificati(), oggi, fine(oggi), p);
      assert.ok(!x || new Date(x) <= fine(oggi), `${p.percorso} il ${oggi}: ${x}`);
    }
  }
  const tutte = new Set(pagineDiZona().map((p) => ultimaModificaZona(compattiDiProva(), modificati(), '2026-12-10', fine('2026-12-10'), p)));
  assert.ok(tutte.size > 3, `date diverse tra le pagine: ${tutte.size}`);
});

test('lastmod: un giorno in cui la pagina non cambia non sposta la data; il giorno in cui cambia sì', () => {
  // Dal 23 al 24/11 nessuna pagina cambia (vedi test/indexnow.test.mjs): la data di Aosta resta la stessa.
  assert.equal(lm('/citta/aosta/', '2026-11-24'), lm('/citta/aosta/', '2026-11-23'));
  // Il 25/11 il bus di Roma del 26 diventa «domani»: Roma cambia, Aosta no.
  assert.equal(lm('/citta/roma/', '2026-11-25'), istanteRoma('2026-11-25').toISOString());
  assert.equal(lm('/citta/aosta/', '2026-11-25'), lm('/citta/aosta/', '2026-11-23'));
  // Coerenza con IndexNow: quando la data di una pagina non cambia, non cambia neanche la sua firma.
  const aosta = pagina('/citta/aosta/');
  assert.equal(firmaZona(compattiDiProva(), '2026-11-23', aosta), firmaZona(compattiDiProva(), '2026-11-25', aosta));
});

test('lastmodSitemap: data e ora nel formato W3C, niente per date non valide', () => {
  assert.equal(lastmodSitemap('2026-12-01T09:38:53.303Z'), '2026-12-01T09:38:53+00:00');
  assert.equal(lastmodSitemap('non una data'), null);
});
