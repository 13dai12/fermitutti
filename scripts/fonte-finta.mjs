#!/usr/bin/env node
// Un finto Ministero per i test: serve il calendario salvato oppure versioni guaste.
// Uso: node scripts/fonte-finta.mjs [porta]   poi FONTE_URL=http://127.0.0.1:PORTA/scioperi?scenario=NOME
// Scenari: ok, vuoto, html, errore500, lentissimo, campi-mancanti, date-rotte, script, script-provincia, crlf, unicode,
// redirect (verso un altro sito), enorme, meta (solo un terzo degli scioperi), con-genova, con-revocati, riga-rotta.
// Su /calendario-scioperi c'è anche una finta Commissione di garanzia (fonte di riserva): elenco con i filtri e i dettagli,
// con lo stesso HTML delle pagine vere (cgsse.it, 18 dicembre 2026). I dati si cambiano da fuori con l'oggetto "riserva".
// Con dataInizio e dataFine nell'indirizzo il finto Ministero dà gli scioperi passati (oggetto "passati"), per lo storico.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const paginaOk = readFileSync(new URL('../test/fixtures/calendario-mit.html', import.meta.url), 'utf8');
const RIGHE = /<tr style=[\s\S]*<\/tr>/;
export const REVOCATO = 'Revocato (include le azioni di revoca, sospensione e differimento)';
const STATI = [['PERSONALE SOC. ATVO DI VENEZIA', REVOCATO]];

/** Una riga del calendario come la scrive il Ministero. codice: solo per i test, nella pagina vera non c'è. */
export function rigaMit({ codice = null, inizio, fine = inizio, sindacati, settore, categoria, modalita, rilevanza, proclamazione = '01/11/2026', ricezione = '01/11/2026 09:00', note = '', stato = 'In Programma', regione, provincia }) {
  const v = (x) => String(x).replaceAll('"', '&quot;');
  return `<tr style="cursor: pointer;" data-bs-toggle="modal" data-bs-target="#dettaglioScioperoModal"${codice === null ? '' : ` data-codice="${codice}"`}
  data-inizio="${inizio}" data-fine="${fine}" data-sindacato="${v(sindacati)}" data-settore="${v(settore)}"
  data-categoria="${v(categoria)}"
  data-modalita="${v(modalita)}"
  data-rilevanza="${v(rilevanza)}" data-proclamazione="${proclamazione}" data-ricezione="${ricezione}"
  data-note="${v(note)}" data-stato="${stato}" data-regione="${v(regione)}" data-provincia="${v(provincia)}"
><td>${inizio}</td></tr>`;
}

/** La pagina con delle righe in più in fondo alla tabella. */
export const conRighe = (pagina, ...righe) => pagina.replace('</tbody>', () => `${righe.join('\n')}\n</tbody>`);

/** La pagina con uno sciopero segnato come revocato (si cerca per categoria). */
export function conStato(pagina, categoria, stato) {
  const i = pagina.indexOf(`data-categoria="${categoria}"`);
  if (i < 0) throw new Error(`categoria non trovata: ${categoria}`);
  return pagina.slice(0, i) + pagina.slice(i).replace(/data-stato="[^"]*"/, `data-stato="${stato}"`);
}

export function paginaPerScenario(scenario) {
  const pagina = (corpo) => ({ stato: 200, tipo: 'text/html; charset=UTF-8', corpo });
  switch (scenario) {
    case 'ok': return pagina(paginaOk);
    case 'vuoto': return pagina(paginaOk.replace(RIGHE, '<tr><td colspan="9" class="text-center py-3">Nessuno sciopero trovato.</td></tr>'));
    case 'html': return pagina('<!doctype html><html><body><h1>Manutenzione in corso</h1></body></html>');
    case 'errore500': return { stato: 500, tipo: 'text/html', corpo: 'Internal Server Error' };
    case 'campi-mancanti': return pagina(paginaOk.replace(/ data-fine="[^"]*"/g, ''));
    case 'date-rotte': return pagina(paginaOk.replace(/data-inizio="[^"]*"/g, 'data-inizio="31/02/2026"'));
    case 'riga-rotta': return pagina(paginaOk.replace(/data-inizio="[^"]*"/, 'data-inizio="31/02/2026"'));
    case 'script': return pagina(paginaOk.replace(/PERSONALE SOC\. ANM DI NAPOLI/g, "<script>alert(1)</script>PERSONALE <img src=x onerror=alert(1)> 'javascript:alert(1)'"));
    case 'script-provincia': return pagina(paginaOk.replace('data-provincia="Cosenza"', 'data-provincia="&lt;img src=x onerror=alert(1)&gt;"'));
    case 'crlf': return pagina(paginaOk.replace('PERSONALE SOC. ATVO DI VENEZIA', 'ATVO\r\nBEGIN:VEVENT\r\nSUMMARY:finto'));
    case 'unicode': return pagina(paginaOk.replace('PERSONALE SOC. ATVO DI VENEZIA', `ATVO ${String.fromCharCode(0x202e)}ozzepep${String.fromCharCode(0x200b, 0x2028)} ${String.fromCodePoint(0x1f68c)}`));
    case 'redirect': return { stato: 302, tipo: 'text/plain', corpo: '', location: 'https://example.com/scioperi' };
    case 'enorme': return pagina(paginaOk.replace('PERSONALE SOC. ANM DI NAPOLI', 'X'.repeat(20000)));
    case 'con-revocati': return pagina(STATI.reduce((p, [categoria, stato]) => conStato(p, categoria, stato), paginaOk));
    // Il Ministero torna e pubblica anche lo sciopero AMT di Genova che nel frattempo era arrivato dalla Commissione.
    case 'con-genova': return pagina(conRighe(paginaOk, rigaMit({
      inizio: '15/11/2026', settore: 'Trasporto pubblico locale', rilevanza: 'Locale', regione: 'Liguria', provincia: 'Genova', modalita: '4 ORE: DALLE 11.30 ALLE 15.30',
      sindacati: 'UGL AUTOFERROTRANVIERI', categoria: 'PERSONALE SOC. AMT DI GENOVA', proclamazione: '02/11/2026', ricezione: '02/11/2026 10:15',
    })));
    case 'meta': {
      const righe = paginaOk.match(/<tr style=[\s\S]*?<\/tr>/g);
      return pagina(paginaOk.replace(RIGHE, () => righe.slice(0, Math.floor(righe.length / 3)).join('\n')));
    }
    default: return { stato: 404, tipo: 'text/plain', corpo: 'scenario sconosciuto' };
  }
}

/** Gli scioperi passati: come nel sito vero, solo quelli che stanno per intero tra i due giorni. righe: come per rigaMit. */
function paginaPassati(righe, da, a) {
  const iso = (d) => d.split('/').reverse().join('-');
  const scelte = righe.filter((r) => iso(r.inizio) >= da && iso(r.fine ?? r.inizio) <= a).map(rigaMit);
  return paginaOk.replace(RIGHE, () => scelte.join('\n') || '<tr><td colspan="9">Nessuno sciopero trovato.</td></tr>');
}

// ---------------------------------------------------------------------------------------------------------------
// Finta Commissione di garanzia. Ogni riga: { nodo, da, a, settore, azienda, sindacato, ambito, modalita, stato,
// rilevanza, proclamazione, note, senzaSpunta }. Le date sono AAAA-MM-GG. I numeri dei settori sono quelli veri. Come nel sito
// vero, il filtro delle date dà solo gli scioperi compresi per intero, e senzaSpunta è un generale che non esce con generale=1.
const SETTORI_FINTI = {
  108: 'Trasporto aereo', 110: 'Trasporto ferroviario', 114: 'Trasporto marittimo', 372: 'Trasporto merci su gomma', 118: 'Trasporto merci su rotaia', 112: 'Trasporto pubblico locale',
  122: 'Taxi', 124: 'Elicotteri', 126: 'Noleggio con conducente', 128: 'Appalti ferroviari', 186: 'Circolazione e sicurezza stradale', 25538: 'PLURISETTORIALE TRASPORTI',
  382: 'Generale nazionale', 384: 'Generale provinciale', 386: 'Generale regionale', 388: 'Generale territoriale', 390: 'Generale trasporti',
};
const it = (iso) => iso.split('-').reverse().join('-');
const itBarre = (iso) => iso.split('-').reverse().join('/');
const dataElenco = (r) => (r.da === r.a ? it(r.da) : `Dal ${it(r.da)} al ${it(r.a)}`);
const cella = (colonna, etichetta, valore) => `    <div class="meta-search views-field col views-field-x" headers="${colonna}" data-label="">
      <div class="d-block d-md-none label-sciopero">${etichetta}</div>
      ${valore}
    </div>`;
function rigaHtml(r) {
  return `<li class="table-row views-row">
  <div class="a-row-settore">
${cella('view-field-data-inizio-table-column', 'Data', dataElenco(r))}
${cella('view-nothing-2-table-column', 'Settore', r.settore)}
${cella('view-nothing-table-column', 'Azienda', r.azienda)}
${cella('view-nothing-5-table-column', 'Sindacato', r.sindacato)}
${cella('view-nothing-1-table-column', 'Ambito geografico', r.ambito || '')}
${cella('view-field-dettagli-table-column', 'Modalità', `<p>${r.modalita}</p>`)}
    <div headers="view-nothing-4-table-column" class="views-field col views-field-nothing-4" data-label="">
      <div class="d-block d-md-none label-sciopero">Dettagli</div>
      <div><a role="button" href="/calendario-scioperi/dettaglio-sciopero/${r.nodo}" class="text-decoration-none a-icon-link" aria-label="vedi il dettaglio"><img src="/x.svg" alt=""></a></div>
    </div>
  </div>
</li>`;
}
function elencoHtml(righe, piuPagine) {
  const corpo = righe.length ? righe.map(rigaHtml).join('\n') : '<li class="table-row views-row"><div class="a-row-settore"><div colspan="7" class="views-empty" data-label="">La ricerca non ha prodotto risultati</div></div></li>';
  return `<!DOCTYPE html><html lang="it"><body><main><ul class="responsive-table">
<li class="table-header"><div id="view-field-data-inizio-table-column">Data</div><div id="view-nothing-2-table-column">Settore</div><div id="view-nothing-table-column">Azienda</div><div id="view-nothing-5-table-column">Sindacato</div><div id="view-nothing-1-table-column">Ambito geografico</div><div id="view-field-dettagli-table-column">Modalità</div><div id="view-nothing-4-table-column">Dettagli</div></li>
${corpo}
</ul>
<!-- Pager -->${piuPagine ? '<nav class="pagination-wrapper"><ul class="pagination"><li><a href="?data_inizio=x&amp;page=1">2</a></li></ul></nav>' : ''}<!-- END Pager -->
</main></body></html>`;
}
const campo = (nome, etichetta, valore) => `<div class="views-field views-field-${nome}"><span class="views-label views-label-${nome}">${etichetta}</span><div class="field-content">${valore}</div></div>`;
function dettaglioHtml(r) {
  const stato = r.stato === 'revocato'
    ? `<span id="data--revoca--sciopero" class="text-danger" data-stato="revocato" data-revoca="10/11/2026">Revocato in data 10/11/2026</span>`
    : 'Attivo';
  const sindacati = r.sindacato.split(', ').map((n) => `<div class="layout layout--onecol"><div class="layout__region layout__region--content"><div class="field field--name-field-sindacato-sciopero field--type-entity-reference field--label-hidden">${n}</div></div></div>`).join('<span class="mb-1"></span>');
  return `<!DOCTYPE html><html lang="it"><body><main><section class="block section p-4 it-page-section" id="dettaglio-section">
<div class="row-as-table views-row">${campo('field-data-inizio', 'Data sciopero', r.da === r.a ? itBarre(r.da) : `Dal ${itBarre(r.da)} al ${itBarre(r.a)}`)}${campo('field-data-proclamazione', 'Data proclamazione', r.proclamazione ? itBarre(r.proclamazione) : '')}${campo('field-data-di-revoca', 'Stato sciopero', stato)}${campo('field-sciopero-generale', 'Sciopero generale', '')}${campo('field-settore', 'Settore', r.settore)}${campo('field-azienda', 'Azienda', r.azienda)}<div class="views-field views-field-field-sindacati-pro sindacati-sciopero"><span class="views-label views-label-field-sindacati-pro">Sindacato proclamante</span><div class="field-content sindacati-proclamanti">${sindacati}</div></div>${campo('field-sindacati-aderenti', 'Sindacato aderente', '')}<div class="views-field views-field-nothing"><span class="views-label views-label-nothing">Ambito geografico</span><span class="field-content">${r.ambito || ''}</span></div>${campo('field-rilevanza', 'Rilevanza', r.rilevanza || '')}${campo('field-dettagli', 'Modalità', r.modalita)}${campo('field-ore', 'Ore sciopero', '')}${campo('body', 'Note', r.note || '')}</div>
</section>
<section class="block section p-4 it-page-section" id="intervento-section"></section></main></body></html>`;
}

/** Risposta della finta Commissione: elenco filtrato (al massimo 15 righe, come il sito vero) o dettaglio. */
export function rispostaRiserva(riserva, url) {
  riserva.richieste.push(url.pathname + url.search);
  if (riserva.guasta) return { stato: 500, tipo: 'text/html', corpo: 'Errore' };
  const det = /^\/calendario-scioperi\/dettaglio-sciopero\/(\d+)$/.exec(url.pathname);
  if (det) {
    if (riserva.rotte?.includes(Number(det[1]))) return { stato: 500, tipo: 'text/html', corpo: 'Errore' };
    // Un numero che non esiste risponde 200 con una scheda vuota, come il sito vero (controllato il 23 dicembre 2026).
    const r = riserva.righe.find((x) => String(x.nodo) === det[1]);
    return { stato: 200, tipo: 'text/html; charset=UTF-8', corpo: r ? dettaglioHtml(r) : '<!DOCTYPE html><html lang="it"><body><main><section id="dettaglio-section"></section></main></body></html>' };
  }
  if (url.pathname !== '/calendario-scioperi') return { stato: 404, tipo: 'text/html', corpo: 'Non trovato' };
  if (riserva.senzaTabella) return { stato: 200, tipo: 'text/html', corpo: '<!DOCTYPE html><html><body><h1>Manutenzione</h1></body></html>' };
  const q = url.searchParams;
  const da = q.get('data_inizio'), a = q.get('data_fine');
  const settori = q.getAll('settore[]').map((n) => SETTORI_FINTI[n]).filter(Boolean);
  const generale = q.get('generale') === '1', revocati = q.get('revocato') === '1', attivi = q.get('attivo') === '1';
  const righe = riserva.righe.filter((r) => r.da >= da && r.a <= a)
    .filter((r) => (generale ? /^Generale/.test(r.settore) && !r.senzaSpunta : r.settore.split(', ').some((x) => settori.includes(x))))
    .filter((r) => (revocati ? r.stato === 'revocato' : true) && (attivi ? r.stato === 'attivo' : true))
    .sort((x, y) => y.da.localeCompare(x.da));
  return { stato: 200, tipo: 'text/html; charset=UTF-8', corpo: elencoHtml(righe.slice(0, 15), righe.length > 15) };
}

export function avviaFonteFinta(porta = 0) {
  return new Promise((risolvi) => {
    const riserva = { righe: [], guasta: false, senzaTabella: false, richieste: [] };
    const passati = { righe: [] };
    const server = createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/calendario-scioperi')) {
        const { stato, tipo, corpo } = rispostaRiserva(riserva, url);
        res.writeHead(stato, { 'content-type': tipo });
        res.end(corpo);
        return;
      }
      const scenario = url.searchParams.get('scenario') || 'ok';
      if (scenario === 'lentissimo') return; // non risponde mai
      const { stato, tipo, corpo: pagina, location } = paginaPerScenario(scenario);
      const q = url.searchParams;
      const corpo = stato === 200 && q.has('dataInizio') ? paginaPassati(passati.righe, q.get('dataInizio'), q.get('dataFine')) : pagina;
      res.writeHead(stato, location ? { 'content-type': tipo, location } : { 'content-type': tipo });
      res.end(corpo);
    });
    server.listen(porta, '127.0.0.1', () => risolvi({ server, riserva, passati, porta: server.address().port, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const { url } = await avviaFonteFinta(Number(process.argv[2] || 8787));
  console.log(`Fonte finta in ascolto su ${url}/scioperi?scenario=ok (gli scenari sono elencati all'inizio di questo file)`);
}
