// I grafici dello storico: colonne e barre disegnate in SVG con le misure scritte negli attributi, perché la politica di
// sicurezza del sito non ammette stili dentro l'HTML. Le scritte sono HTML e non testo dentro l'SVG: così sul telefono
// restano grandi come il resto della pagina. Ogni grafico ha i suoi numeri in chiaro: nel testo di ogni colonna (letto dai
// lettori di schermo e mostrato toccandola, vedi src/js/ui-storico.mjs) e nella tabella che si apre sotto.
// Colori: rosso = scioperi fatti, grigio = ritirati. Regole provate in test/storico.test.mjs.
import { e } from './html.mjs';

/** Migliaia con il punto, come si scrive in italiano: 8517 -> «8.517» (toLocaleString lo fa solo da cinque cifre in su). */
export function num(n) {
  return String(n).replace(/\B(?=(\d{3})+$)/g, '.');
}

const perc = (x) => `${Math.round(Math.min(100, Math.max(0, x)) * 100) / 100}%`;

/**
 * Una colonna: gli scioperi fatti in basso, i ritirati sopra, 2 punti di distacco. I pezzi stanno in SVG annidati, che
 * tagliano il rettangolo: così gli angoli tondi restano solo in cima e non si deformano con la larghezza dello schermo.
 */
function colonna(sotto, sopra, massimo) {
  const alto = 100 - (100 * (sotto + sopra)) / massimo;
  const meta = 100 - (100 * sotto) / massimo;
  const pezzo = (classe, y, altezza, { distacco = 0, tondo = true } = {}) => `<svg y="${perc(y)}" height="${perc(altezza)}"><rect class="${classe}" y="${distacco}" width="100%" height="600"${tondo ? ' rx="4"' : ''}/></svg>`;
  return `<svg class="col" aria-hidden="true" focusable="false">${sopra ? pezzo('g-ritirati', alto, meta - alto) : ''}${sotto ? pezzo('g-fatti', meta, 100 - meta, { distacco: sopra ? 2 : 0, tondo: !sopra }) : ''}</svg>`;
}

/** La legenda dei due colori. */
export const LEGENDA = '<ul class="graf-legenda" aria-hidden="true"><li class="g-fatti">fatti</li><li class="g-ritirati">ritirati prima</li></ul>';

/**
 * Grafico a colonne. voci: [{ sotto, sopra (facoltativo), nome (sotto la colonna), etichetta (il numero in cima, solo dove
 * serve), testo (la frase completa) }]. scelta: la colonna descritta all'inizio nella riga di lettura.
 */
export function colonne(voci, { nome, scelta = voci.length - 1, legenda = false, classe = '' }) {
  const massimo = Math.max(...voci.map((v) => v.sotto + (v.sopra || 0)), 1);
  return `<figure class="graf${classe ? ` ${e(classe)}` : ''}">
${legenda ? LEGENDA : ''}
<ol class="colonne colonne-${voci.length}" data-colonne aria-label="${e(nome)}">${voci.map((v, i) => `<li${i === scelta ? ' class="scelta"' : ''}><span class="col-num" aria-hidden="true">${e(v.etichetta ?? '')}</span>${colonna(v.sotto, v.sopra || 0, massimo)}<span class="col-nome" aria-hidden="true">${e(v.nome)}</span><span class="nascosto">${e(v.testo)}</span></li>`).join('')}</ol>
<figcaption class="graf-lettura">${e(voci[scelta].testo)}</figcaption>
</figure>`;
}

/**
 * Cento cartelli del logo, uno per ogni cento scioperi annunciati: accesi quelli fatti, spenti quelli ritirati. Venti per
 * riga. «66 su 100» si capisce contando le cose, non leggendo una percentuale. Il disegno è un motivo ripetuto (pattern),
 * così pesa quanto due cartelli e non cento.
 */
export function centoCartelli(fatti) {
  const cartello = (id, classe) => `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect class="${classe}" x=".7" y=".7" width="8.6" height="8.6" rx="1.9"/><rect class="g-sfondo" x="2.6" y="4.2" width="4.8" height="1.6" rx=".4"/></pattern>`;
  const righe = Math.floor(fatti / 20), resto = fatti % 20;
  const accesi = `M0 0h200v${righe * 10}h-${200 - resto * 10}v${resto ? 10 : 0}h-${resto * 10}z`;
  return `<svg class="cento" viewBox=".7 .7 198.6 48.6" aria-hidden="true" focusable="false"><defs>${cartello('c-acceso', 'g-fatti')}${cartello('c-spento', 'g-ritirati')}</defs><path fill="url(#c-spento)" d="M0 0h200v50h-200z"/><path class="g-sfondo" d="${accesi}"/><path fill="url(#c-acceso)" d="${accesi}"/></svg>`;
}

/**
 * Barra di una riga di tabella: lunga quanto gli scioperi annunciati (rispetto alla riga più lunga), rossa per quelli fatti
 * e grigia per i ritirati. Così si vedono insieme quanti sono e quanti se ne fanno.
 */
export function barraQuota(fatti, ritirati, massimo) {
  const tot = fatti + ritirati;
  if (!tot) return '';
  const f = (100 * fatti) / massimo, r = (100 * ritirati) / massimo;
  const pezzo = (classe, x, largo, distacco = 0) => `<svg x="${perc(x)}" width="${perc(largo)}"><rect class="${classe}" x="${distacco}" width="100%" height="100%"/></svg>`;
  return `<svg class="barra-quota" aria-hidden="true" focusable="false">${fatti ? pezzo('g-fatti', 0, f) : ''}${ritirati ? pezzo('g-ritirati', f, r, fatti ? 2 : 0) : ''}</svg>`;
}
