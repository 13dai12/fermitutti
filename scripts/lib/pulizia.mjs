// Pulizia dei testi letti dalle pagine del Ministero (mit.mjs) e della Commissione di garanzia (cgsse.mjs).
// Tutto ciò che arriva è considerato NON fidato: il testo viene ripulito da tag, entità e caratteri invisibili,
// e ogni campo che conteneva markup inatteso viene segnalato, così la validazione può rifiutare l'aggiornamento.

const ENTITA = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  agrave: 'à', egrave: 'è', eacute: 'é', igrave: 'ì', ograve: 'ò', ugrave: 'ù', deg: '°', euro: '€',
  rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '-', mdash: '-',
};

/** Decodifica le entità XML/HTML più comuni e quelle numeriche. */
export function decodificaEntita(testo) {
  return testo.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (intero, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return '';
      return String.fromCodePoint(n);
    }
    const k = e.toLowerCase();
    return k in ENTITA ? ENTITA[k] : intero;
  });
}

// Caratteri di controllo, separatori di riga Unicode, caratteri invisibili e di direzione del testo
// (usati negli attacchi "bidi"). Costruiti con codici numerici per non dipendere dalla codifica del sorgente.
const INVISIBILI = [
  [0x00, 0x08], [0x0b, 0x0c], [0x0e, 0x1f], [0x7f, 0x9f], [0xad, 0xad],
  [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2064], [0x2066, 0x206f], [0xfdd0, 0xfdef], [0xfeff, 0xfeff], [0xfff9, 0xfffb],
  [0xfffe, 0xffff],
];
const RE_INVISIBILI = new RegExp('[' + INVISIBILI.map(([a, b]) => {
  const h = (n) => '\\u' + n.toString(16).padStart(4, '0');
  return a === b ? h(a) : h(a) + '-' + h(b);
}).join('') + ']', 'g');

/** Toglie i tag, decodifica le entità, elimina i caratteri invisibili e normalizza gli spazi.
 * La forma /<[^<>]*>/ ha tempo lineare anche con migliaia di '<' non chiusi. */
export function pulisciTesto(testo) {
  let t = String(testo ?? '').replace(/<[^<>]*>/g, ' ');
  t = decodificaEntita(t);
  // Seconda passata: entità che nascondevano tag (es. &lt;script&gt;).
  t = t.replace(/<[^<>]*>/g, ' ');
  t = t.normalize('NFC').replace(RE_INVISIBILI, '');
  return t.replace(/\s+/g, ' ').trim();
}

/** Vero se il testo (prima della pulizia) contiene markup o schemi che il Ministero non usa mai nei valori. */
export function contieneMarkup(grezzo) {
  const decodificato = decodificaEntita(String(grezzo ?? ''));
  return /[<>]/.test(decodificato) || /javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i.test(decodificato);
}
