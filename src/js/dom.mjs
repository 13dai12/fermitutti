// Costruzione del DOM nel browser senza innerHTML (la CSP vieta le stringhe HTML: Trusted Types 'none').
import { hrefSicuro } from './filtri.mjs';

const ATTRIBUTI = /^(class|id|role|type|title|hidden|rel|lang|for|value|selected|min|max|step|aria-[a-z-]+|data-[a-z-]+|datetime)$/;

/** el('p', { class: 'x' }, 'testo', figlio): gli attributi passano da setAttribute (solo quelli ammessi), il testo da createTextNode. */
export function el(tag, attributi, ...figli) {
  const nodo = document.createElement(tag);
  for (const [k, v] of Object.entries(attributi || {})) {
    if (v == null || v === false) continue;
    if (k === 'href') { const h = hrefSicuro(v); if (h) nodo.setAttribute('href', h); continue; }
    if (!ATTRIBUTI.test(k)) continue;
    nodo.setAttribute(k, v === true ? '' : String(v));
  }
  for (const f of figli.flat()) {
    if (f == null || f === false) continue;
    nodo.append(typeof f === 'string' || typeof f === 'number' ? document.createTextNode(String(f)) : f);
  }
  return nodo;
}

/** Mette `figli` al posto dei figli di `nodo` saltando null e false, come el(): replaceChildren li scriverebbe come testo («null»). */
export function sostituisci(nodo, ...figli) {
  nodo.replaceChildren(...figli.flat().filter((f) => f != null && f !== false));
}

const SVG = 'http://www.w3.org/2000/svg';
/** Elemento SVG con attributi numerici o di classe (mai href né eventi). */
export function svg(tag, attributi, ...figli) {
  const nodo = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributi || {})) {
    if (v == null || !/^(class|viewBox|preserveAspectRatio|x|y|x1|x2|y1|y2|width|height|aria-hidden|focusable)$/.test(k)) continue;
    nodo.setAttribute(k, String(v));
  }
  for (const f of figli.flat()) if (f) nodo.append(f);
  return nodo;
}
