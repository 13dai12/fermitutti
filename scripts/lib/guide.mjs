// Le guide (/guide/): testi scritti per chi deve partire, con le regole ufficiali e il link a ciascuna, più le parti che
// vengono dai dati e si aggiornano da sole (i prossimi scioperi del settore, i prossimi periodi senza scioperi, le fasce
// città per città). Regola di sempre: solo fatti letti nelle fonti già verificate dal progetto (data/fasce_garanzia.json,
// data/franchigie.json, le fonti dei rimborsi in scripts/lib/rimborsi.mjs, le regole del settore ferroviario). Niente
// previsioni sulle adesioni. Testi controllati il 4 dicembre 2026 (TESTI_CONTROLLATI_IL).
import { readFileSync } from 'node:fs';
import { e, urlSicuro, pagina } from './html.mjs';
import { aggiungiGiorni, dataBreve, dataMedia, dataLunga, pasqua } from './date.mjs';
import { attivo, toccaSettore, soloDiNome, neiGiorniDi, ordinaScioperi } from '../../src/js/filtri.mjs';
import { raggruppa } from '../../src/js/elenchi.mjs';
import { voceBreveModello, gruppiBrevi } from '../../src/js/schede.mjs';
import { LINK_LEGGE_146, LINK_REGOLE_TRENI, LINK_TRENI_GARANTITI, LINK_ITALO } from '../../src/js/viaggio.mjs';
import { ferroviariePer, aeree, tplTutte, testoFasce, linkFonte } from './fasce.mjs';
import { FONTI_RIMBORSI } from './rimborsi.mjs';
import { htmlVoceBreve, htmlGruppoBrevi, htmlIscrizioneBreve, maiuscolaIniziale } from './pagine.mjs';
import { CITTA } from './luoghi.mjs';

const FRANCHIGIE = JSON.parse(readFileSync(new URL('../../data/franchigie.json', import.meta.url), 'utf8')).franchigie;
export const TESTI_CONTROLLATI_IL = '2026-12-04';

const a = (url, testo) => `<a href="${urlSicuro(url)}" rel="noopener">${e(testo)}</a>`;
const fonte = (f) => a(f.url, f.titolo);

/** Le guide, in ordine: indirizzo, titolo, titoli più corti per i motori, descrizione, a chi serve. */
export const GUIDE = [
  { slug: 'scioperi-feste', titolo: 'Scioperi a Natale e nelle feste: quando treni e aerei non scioperano', brevi: ['Scioperi a Natale e nelle feste: i periodi senza scioperi', 'Scioperi nelle feste: i periodi senza scioperi'], h1: 'Scioperi durante le feste: i periodi senza scioperi', sotto: 'Natale, Pasqua, i ponti di primavera, l\'estate: quando treni e aerei non possono scioperare, e cosa resta possibile.', descrizione: 'Dal 18 dicembre al 7 gennaio niente scioperi di treni e aerei, e così a Pasqua, in estate e agli altri ponti: le date dalle regole ufficiali, con le prossime.' },
  { slug: 'sciopero-treni', titolo: 'Sciopero dei treni: fasce garantite, treni garantiti e rimborsi', brevi: ['Sciopero dei treni: fasce garantite e rimborsi'], h1: 'Sciopero dei treni: cosa sapere', sotto: 'Treni regionali, Frecce, Intercity e Italo: cosa resta garantito, cosa succede al treno già partito e cosa ti spetta.', descrizione: 'Treni regionali garantiti dalle 6 alle 9 e dalle 18 alle 21 nei feriali, elenchi dei treni garantiti per Frecce, Intercity e Italo, rimborsi: le regole ufficiali.' },
  { slug: 'sciopero-aerei', titolo: 'Sciopero degli aerei: voli garantiti, fasce orarie e rimborsi', brevi: ['Sciopero degli aerei: voli garantiti e rimborsi'], h1: 'Sciopero degli aerei: cosa sapere', sotto: 'Quali voli partono comunque, perché conta chi sciopera e cosa ti spetta se il volo è cancellato.', descrizione: 'Voli in partenza dalle 7 alle 10 e dalle 18 alle 21 garantiti, elenco ENAC dei voli garantiti, rimborso e compensazione: le regole ufficiali e i prossimi scioperi.' },
  { slug: 'sciopero-bus-metro', titolo: 'Sciopero di bus, tram e metro: le fasce garantite città per città', brevi: ['Sciopero di bus e metro: fasce garantite città per città', 'Sciopero bus e metro: fasce garantite per città'], h1: 'Sciopero di bus, tram e metro: le fasce garantite città per città', sotto: 'Ogni azienda ha le sue fasce: qui le trovi tutte, con la fonte, e capisci cosa vuol dire «modalità territoriali».', descrizione: 'Le fasce garantite di bus, tram e metro in ogni città, con la fonte ufficiale di ogni azienda: ATAC, ATM, GTT, AMT e le altre. E i prossimi scioperi.' },
];

function htmlBriciole(voci) {
  return `<nav class="percorso" aria-label="Sei qui"><ol>${voci.map(([testo, url]) => (url ? `<li><a href="${urlSicuro(url)}">${e(testo)}</a></li>` : `<li aria-current="page">${e(testo)}</li>`)).join('')}</ol></nav>`;
}

function jsonLdBriciole(ctx, briciole, percorso) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: briciole.map(([n, url], k) => ({ '@type': 'ListItem', position: k + 1, name: n, item: `${ctx.sito.urlBase}${url || percorso}` })) };
}

// ---------- parti che vengono dai dati ----------

/**
 * I prossimi scioperi di alcuni settori (anche quelli generali e di più settori che li toccano), giorno per giorno, per
 * i prossimi 60 giorni: righe brevi con il link, le copie unite e le righe uguali in un gruppo, come nelle altre pagine.
 */
export function htmlProssimiDelSettore(ctx, settori, { giorni = 60, maxGiorni = 8, vuoto }) {
  const fine = aggiungiGiorni(ctx.oggi, giorni);
  const lista = ordinaScioperi(ctx.compatti.filter((s) => attivo(s) && toccaSettore(s, settori) && !soloDiNome(s)).map((s) => neiGiorniDi(s, settori)).filter((s) => s.a >= ctx.oggi && s.da <= fine));
  const perGiorno = new Map();
  for (const s of lista) {
    const g = s.inizio > ctx.oggi ? s.inizio : ctx.oggi;
    if (!perGiorno.has(g)) perGiorno.set(g, []);
    perGiorno.get(g).push(s);
  }
  const giorniOrdinati = [...perGiorno.keys()].sort().slice(0, maxGiorni);
  if (!giorniOrdinati.length) return `<p class="nessuno">${e(vuoto)}</p>`;
  return giorniOrdinati.map((g) => {
    const voci = gruppiBrevi(raggruppa(perGiorno.get(g)).map((s) => voceBreveModello(s, ctx.oggi, { giorno: g })));
    return `<h3 class="mese-giorno">${e(maiuscolaIniziale(g === ctx.oggi ? `oggi, ${dataMedia(g)}` : dataMedia(g)))}</h3>
<ul class="elenco-brevi">${voci.map((x) => (x.voce ? htmlVoceBreve(x.voce) : htmlGruppoBrevi(x.gruppo))).join('')}</ul>`;
  }).join('\n');
}

const NOMI_SETTORE = { treni: 'treni', aerei: 'aerei' };

/** L'occorrenza di un periodo che finisce oggi o dopo, la prima: { dal, al } in ISO. */
function prossimaOccorrenza(p, oggi) {
  const anno = Number(oggi.slice(0, 4));
  const candidati = [];
  for (const y of [anno - 1, anno, anno + 1]) {
    if (p.dal) candidati.push({ dal: `${y}-${p.dal}`, al: `${p.al < p.dal ? y + 1 : y}-${p.al}` });
    else { const pq = pasqua(y); candidati.push({ dal: aggiungiGiorni(pq, p.pasqua_dal), al: aggiungiGiorni(pq, p.pasqua_al), pasqua: true }); }
  }
  return candidati.filter((c) => c.al >= oggi).sort((x, y) => x.dal.localeCompare(y.dal))[0];
}

/**
 * I prossimi periodi di franchigia (data/franchigie.json) dei prossimi 12 mesi, con i settori che hanno lo stesso
 * periodo insieme: [{ dal, al, settori: ['treni', 'aerei'], pasqua }]. Le date dell'estate per treni e aerei sono
 * diverse (3 e 5 settembre) e restano due righe.
 */
export function prossimeFranchigie(oggi, franchigie = FRANCHIGIE) {
  const limite = aggiungiGiorni(oggi, 366);
  const perPeriodo = new Map();
  for (const f of franchigie) {
    for (const p of f.periodi) {
      const o = prossimaOccorrenza(p, oggi);
      if (!o || o.dal > limite) continue;
      const k = `${o.dal}|${o.al}`;
      if (!perPeriodo.has(k)) perPeriodo.set(k, { ...o, settori: [] });
      for (const s of f.settori) if (!perPeriodo.get(k).settori.includes(s)) perPeriodo.get(k).settori.push(s);
    }
  }
  const ordine = ['treni', 'aerei'];
  for (const p of perPeriodo.values()) p.settori.sort((x, y) => ordine.indexOf(x) - ordine.indexOf(y));
  return [...perPeriodo.values()].sort((x, y) => x.dal.localeCompare(y.dal) || x.al.localeCompare(y.al));
}

const conAnno = (iso) => `${dataBreve(iso)} ${iso.slice(0, 4)}`;

function nomePeriodo(p) {
  if (p.pasqua) return 'Pasqua';
  const m = p.dal.slice(5);
  if (m === '12-18') return 'Natale e Capodanno';
  if (m === '04-24') return '25 aprile e 1° maggio';
  if (m === '07-27') return 'Estate';
  if (m === '10-30') return 'Ognissanti';
  return 'Fine giugno e inizio luglio';
}

// ---------- le guide ----------

function guidaFeste(ctx) {
  const periodi = prossimeFranchigie(ctx.oggi);
  const righe = periodi.map((p) => `<tr><th scope="row">${e(nomePeriodo(p))}</th><td>dal ${e(conAnno(p.dal))} al ${e(conAnno(p.al))}</td><td>${e(p.settori.map((s) => NOMI_SETTORE[s] || s).join(' e '))}</td></tr>`).join('');
  // Il prossimo periodo e cosa c'è in calendario in quei giorni (di solito scioperi di altri settori, per esempio le merci).
  const primo = periodi[0];
  let calendario = '';
  if (primo) {
    const dentro = ordinaScioperi(ctx.compatti.filter((s) => attivo(s) && s.da <= primo.al && s.a >= primo.dal));
    const voci = gruppiBrevi(raggruppa(dentro).map((s) => voceBreveModello(s, ctx.oggi)));
    calendario = `<section aria-labelledby="dentro-titolo">
<h2 id="dentro-titolo">Cosa c'è in calendario dal ${e(dataBreve(primo.dal))} al ${e(dataBreve(primo.al))}</h2>
<p>La franchigia vale per ${e(primo.settori.map((s) => NOMI_SETTORE[s] || s).join(' e '))}: altri settori, per esempio il trasporto merci, possono avere scioperi anche in quei giorni. Ecco cosa c'è oggi nel calendario ufficiale:</p>
${voci.length ? `<ul class="elenco-brevi">${voci.map((x) => (x.voce ? htmlVoceBreve(x.voce) : htmlGruppoBrevi(x.gruppo))).join('')}</ul>` : '<p class="nessuno">Nessuno sciopero in calendario in quei giorni.</p>'}
</section>`;
  }
  const citazioni = FRANCHIGIE.map((f) => `<li><strong>${e(f.settori.map((s) => maiuscolaIniziale(NOMI_SETTORE[s] || s)).join(', '))}</strong>: «${e(f.citazione)}». Fonte: ${a(f.fonte_url, f.fonte_titolo)}, verificato il ${e(dataLunga(f.verificato_il).replace(/^\S+ /, ''))}.</li>`).join('');
  return `<section aria-labelledby="cosa-titolo">
<h2 id="cosa-titolo">Che cos'è una franchigia</h2>
<p>Nei servizi pubblici essenziali, come i trasporti, gli scioperi seguono regole scritte per ogni settore. Per treni e aerei le regole fissano alcuni periodi dell'anno in cui <strong>non si possono fare scioperi</strong>: si chiamano periodi di franchigia, e cadono nei giorni delle feste e delle vacanze.</p>
<p>Fuori da questi periodi uno sciopero dei trasporti deve comunque essere annunciato <strong>almeno 10 giorni prima</strong> (${a(LINK_LEGGE_146, 'legge 146 del 1990, articolo 2, comma 5')}). Per questo, a meno di 10 giorni da una data, se nel calendario non c'è uno sciopero è molto difficile che ne arrivi uno nuovo.</p>
</section>
<section aria-labelledby="prossimi-titolo">
<h2 id="prossimi-titolo">I prossimi periodi senza scioperi</h2>
<div class="tabella-scorre"><table class="tabella tabella-pila">
<thead><tr><th scope="col">Periodo</th><th scope="col">Date</th><th scope="col">Niente scioperi di</th></tr></thead>
<tbody>${righe}</tbody>
</table></div>
<p class="nota">Le date vengono dalle regole ufficiali citate qui sotto e si aggiornano da sole ogni anno, Pasqua compresa.</p>
</section>
${calendario}
<section aria-labelledby="bus-titolo">
<h2 id="bus-titolo">E bus, tram e metro?</h2>
<p>Per bus, tram e metro delle città non abbiamo trovato il testo ufficiale dei periodi senza scioperi, quindi il sito non ne indica. Per questi mezzi vale il preavviso: uno sciopero va annunciato almeno 10 giorni prima. Per sapere come va nella tua città guarda la <a href="/citta/">pagina della tua città</a>.</p>
</section>
<section aria-labelledby="regole-titolo">
<h2 id="regole-titolo">Le regole ufficiali</h2>
<ul class="citazioni">${citazioni}</ul>
</section>`;
}

function guidaTreni(ctx) {
  const regionali = ferroviariePer(null).concat(ferroviariePer('Lombardia'), ferroviariePer('Emilia-Romagna'))
    .filter((v, i, x) => x.indexOf(v) === i && v.fasce_testo && v.tipo === 'ferroviario');
  const fasce = regionali.map((v) => `<li><strong>${e(v.azienda)}</strong>: ${e(testoFasce(v))}. Fonte: ${linkFonte(v) ? a(linkFonte(v), v.fonte_titolo) : e(v.fonte_titolo)}.</li>`).join('');
  const F = FONTI_RIMBORSI;
  return `<section aria-labelledby="breve-titolo" class="riquadro mese-breve">
<h2 id="breve-titolo">In breve</h2>
<ul>
<li><strong>Treni regionali:</strong> durante lo sciopero viaggiano i treni delle fasce garantite, di solito dalle 6 alle 9 e dalle 18 alle 21 nei giorni feriali, dalle 7 alle 10 e dalle 18 alle 21 nei festivi.</li>
<li><strong>Frecce e Intercity:</strong> niente fasce orarie, ma un elenco fisso di treni garantiti. <strong>Italo</strong> pubblica il suo elenco per ogni sciopero.</li>
<li><strong>Il treno è già in viaggio quando comincia lo sciopero?</strong> Arriva a destinazione se ci arriva entro un'ora dall'inizio.</li>
<li><strong>Se rinunci al viaggio per lo sciopero</strong>, Trenitalia rimborsa il biglietto per intero.</li>
</ul>
</section>
<section aria-labelledby="regionali-titolo">
<h2 id="regionali-titolo">Treni regionali: le fasce garantite</h2>
<p>Le fasce garantite sono gli orari in cui i treni regionali devono viaggiare anche durante lo sciopero. Sono quasi uguali in tutta Italia, ma ogni azienda le scrive nelle sue regole:</p>
<ul>${fasce}</ul>
<p>Le aziende delle ferrovie locali hanno regole e avvisi propri: controlla quelli della tua. «Garantito» vuol dire che il servizio deve esserci per le regole: non è una promessa sulla singola corsa, quindi controlla sempre l'avviso dell'azienda.</p>
</section>
<section aria-labelledby="lunga-titolo">
<h2 id="lunga-titolo">Frecce, Intercity e Italo</h2>
<p>I treni a lunga percorrenza non hanno fasce orarie. Trenitalia pubblica l'elenco fisso dei treni garantiti in caso di sciopero (${a(LINK_TRENI_GARANTITI, 'Trenitalia, treni garantiti')}); Italo pubblica a ogni sciopero, sul suo sito, l'elenco dei suoi treni garantiti, che cambia ogni volta (${a(LINK_ITALO, 'Italo')}). Se il tuo treno non è negli elenchi può essere cancellato.</p>
<p>Uno sciopero del solo personale di Italo non ferma i treni regionali, e uno sciopero di un'azienda regionale come Trenord non ferma le Frecce: il sito tiene conto di chi sciopera.</p>
</section>
<section aria-labelledby="partito-titolo">
<h2 id="partito-titolo">Il treno è già partito quando comincia lo sciopero</h2>
<p>Le regole del settore ferroviario dicono che i treni in viaggio all'inizio dello sciopero arrivano a destinazione se la raggiungono entro un'ora dall'inizio. Se lo sciopero comincia alle 21, un treno partito prima che arriva entro le 22 è garantito; uno che arriva più tardi può fermarsi prima. Fonte: ${a(LINK_REGOLE_TRENI, 'Commissione di garanzia, regole del settore ferroviario (punto 4.2.2.a)')}.</p>
<p>Attenzione alla sera prima: negli scioperi generali i treni a volte cominciano alle 21 del giorno precedente. Il 4 dicembre 2026, per esempio, i treni scioperavano dalle 21 di giovedì 3 alle 21 di venerdì 4. Il sito lo scrive nella scheda dello sciopero e nelle barre «Ora per ora».</p>
</section>
<section aria-labelledby="prossimi-titolo">
<h2 id="prossimi-titolo">I prossimi scioperi dei treni</h2>
${htmlProssimiDelSettore(ctx, ['treni'], { vuoto: 'Nei prossimi 60 giorni nessuno sciopero dei treni nel calendario ufficiale.' })}
<p class="link-sotto-testo"><a href="/settore/treni/">Tutti gli scioperi dei treni, con «Ora per ora» e «Posso partire?»</a></p>
</section>
<section aria-labelledby="rimborsi-titolo">
<h2 id="rimborsi-titolo">Rimborsi</h2>
<ul>
<li><strong>Se rinunci al viaggio per lo sciopero:</strong> Trenitalia rimborsa per intero il biglietto non usato, dall'annuncio dello sciopero fino alla partenza del treno (${fonte(F.trenitaliaRimborsi)}). Per i regionali la domanda si fa entro le 23:59 del giorno prima dello sciopero (${fonte(F.trenitaliaRegionale)}, punto 8.1).</li>
<li><strong>Se il treno è cancellato o arriverai con 60 minuti o più di ritardo:</strong> rimborso integrale, oppure prosegui il viaggio o parti un altro giorno senza costi in più; con un ritardo all'arrivo, indennizzo del 25% (da 60 a 119 minuti) o del 50% (da 120 minuti). Lo sciopero del personale dell'impresa ferroviaria non toglie questi diritti (${fonte(F.ueTreni)}, articoli 18 e 19).</li>
</ul>
<p>Tutto, con il testo della richiesta pronto da copiare: <a href="/rimborsi/">cosa ti spetta</a>.</p>
</section>
<section aria-labelledby="quando-titolo">
<h2 id="quando-titolo">Quando i treni non scioperano</h2>
<p>Uno sciopero dei treni va annunciato almeno 10 giorni prima, e in alcuni periodi dell'anno non si può fare: dal 18 dicembre al 7 gennaio, a Pasqua, intorno al 25 aprile e al 1° maggio, a cavallo tra giugno e luglio, in estate e intorno a Ognissanti. Le date esatte: <a href="/guide/scioperi-feste/">scioperi durante le feste</a>.</p>
</section>`;
}

function guidaAerei(ctx) {
  const voce = aeree().find((v) => v.fasce_testo);
  const F = FONTI_RIMBORSI;
  return `<section aria-labelledby="breve-titolo" class="riquadro mese-breve">
<h2 id="breve-titolo">In breve</h2>
<ul>
<li><strong>Voli garantiti:</strong> devono partire i voli in programma dalle 7 alle 10 e dalle 18 alle 21, e arrivare i voli internazionali attesi entro mezz'ora dalla fine di queste fasce.</li>
<li><strong>Fuori da queste fasce</strong> ENAC pubblica a ogni sciopero l'elenco degli altri voli garantiti.</li>
<li><strong>Conta chi sciopera:</strong> se sciopera il personale della compagnia aerea, oltre al rimborso può spettarti una compensazione; se scioperano i controllori di volo o il personale dell'aeroporto, di solito no.</li>
</ul>
</section>
<section aria-labelledby="fasce-titolo">
<h2 id="fasce-titolo">Le fasce garantite</h2>
${voce ? `<p>Le regole del trasporto aereo, pubblicate da ENAC, dicono che durante gli scioperi va garantita «${e(voce.fasce_testo.replace(/^garantiscono\s+/i, '').replace(/\.$/, ''))}». Fonte: ${linkFonte(voce) ? a(linkFonte(voce), voce.fonte_titolo) : e(voce.fonte_titolo)}.</p>` : ''}
<p>Per ogni sciopero ENAC pubblica anche l'elenco dei voli garantiti fuori da queste fasce, nella pagina dei voli garantiti in caso di sciopero. Se il tuo volo non è garantito, la compagnia può cancellarlo.</p>
</section>
<section aria-labelledby="chi-titolo">
<h2 id="chi-titolo">Chi sciopera conta</h2>
<p>Nel trasporto aereo scioperano persone diverse: il personale dell'assistenza al volo (ENAV, Techno Sky), quello delle compagnie aeree, dei servizi a terra, della sicurezza o delle pulizie negli aeroporti. Il calendario ufficiale lo scrive nella «categoria interessata», e il sito lo riporta in ogni scheda. Alcuni scioperi riguardano il personale di un solo aeroporto o di un solo centro di controllo: anche questo è scritto nel calendario.</p>
<ul>
<li><strong>Se il volo è cancellato:</strong> la compagnia deve offrirti il rimborso del biglietto entro sette giorni oppure un volo alternativo, e nell'attesa pasti, bevande e, se serve, l'albergo (${fonte(F.ueAerei)}, articoli 5, 8 e 9).</li>
<li><strong>Compensazione da 250 a 600 euro</strong> se sciopera il personale della compagnia aerea: per la Corte di giustizia dell'Unione europea non è una «circostanza eccezionale» (${fonte(F.corte)}). Non spetta se la compagnia ti ha avvisato almeno due settimane prima, o più tardi con un volo alternativo dagli orari vicini (articolo 5).</li>
<li><strong>Se scioperano controllori di volo o personale dell'aeroporto</strong>, di solito la compensazione non spetta, perché è un evento esterno alla compagnia; rimborso o volo alternativo e assistenza restano dovuti.</li>
</ul>
<p>Il testo della richiesta pronto da copiare: <a href="/rimborsi/">cosa ti spetta</a>.</p>
</section>
<section aria-labelledby="prossimi-titolo">
<h2 id="prossimi-titolo">I prossimi scioperi degli aerei</h2>
${htmlProssimiDelSettore(ctx, ['aerei'], { vuoto: 'Nei prossimi 60 giorni nessuno sciopero degli aerei nel calendario ufficiale.' })}
<p class="link-sotto-testo"><a href="/settore/aerei/">Tutti gli scioperi degli aerei, con «Ora per ora» e «Posso partire?»</a></p>
</section>
<section aria-labelledby="quando-titolo">
<h2 id="quando-titolo">Quando gli aerei non scioperano</h2>
<p>Come per i treni, uno sciopero degli aerei va annunciato almeno 10 giorni prima e non si può fare in alcuni periodi dell'anno: dal 18 dicembre al 7 gennaio, a Pasqua, intorno al 25 aprile e al 1° maggio, a cavallo tra giugno e luglio, in estate e intorno a Ognissanti. Le date esatte: <a href="/guide/scioperi-feste/">scioperi durante le feste</a>.</p>
</section>`;
}

function guidaBus(ctx) {
  const voci = tplTutte().slice().sort((x, y) => x.citta.localeCompare(y.citta, 'it') || x.azienda.localeCompare(y.azienda, 'it'));
  const urlCitta = (nome) => { const c = CITTA.find((x) => x.nome === nome); return c ? `/citta/${c.slug}/` : null; };
  const righe = voci.map((v) => {
    const t = testoFasce(v);
    const orari = t || ((v.sciopero_orari || []).length ? 'orari dello sciopero nell\'avviso dell\'azienda' : 'non trovate');
    const da = v.origine === 'avviso' && v.avviso_del ? `avviso per lo sciopero del ${dataBreve(v.avviso_del)} ${v.avviso_del.slice(0, 4)}` : (v.fasce_testo ? 'regole dell\'azienda' : 'avvisi dell\'azienda');
    const link = linkFonte(v) || v.pagina_scioperi_url;
    const url = urlCitta(v.citta);
    return `<tr><th scope="row">${url ? `<a href="${urlSicuro(url)}">${e(v.citta)}</a>` : e(v.citta)}</th><td>${e(v.azienda)}</td><td>${e(orari)}</td><td>${link ? a(link, da) : e(da)}</td></tr>`;
  }).join('');
  return `<section aria-labelledby="breve-titolo" class="riquadro mese-breve">
<h2 id="breve-titolo">In breve</h2>
<ul>
<li><strong>Ogni azienda ha le sue fasce garantite:</strong> a Roma ATAC, a Milano ATM, a Torino GTT, e così via. Di solito sono due, una al mattino e una tra il pomeriggio e la sera.</li>
<li><strong>Negli scioperi nazionali</strong> il calendario scrive spesso «modalità territoriali»: lo sciopero vale in tutte le città, ma orari e fasce li stabilisce ogni azienda.</li>
<li><strong>Lo sciopero di una sola azienda</strong> riguarda solo quell'azienda: lo sciopero dei bus CSP di Civitavecchia non ferma ATAC a Roma.</li>
</ul>
</section>
<section aria-labelledby="territoriali-titolo">
<h2 id="territoriali-titolo">«Modalità territoriali»: cosa vuol dire</h2>
<p>Negli scioperi generali il Ministero scrive gli orari settore per settore, per esempio «aereo: dalle 00.00 alle 23.59; ferroviario dalle 21.00 del 3/12 alle 21.00 del 4/12; TPL: modalità territoriali». Per il trasporto pubblico locale (TPL) vuol dire che lo sciopero c'è, ma le ore le decide ogni azienda: quando lo sciopero è di tutta la giornata, fuori dalle fasce garantite le corse possono saltare. Il 4 dicembre 2026, per esempio, ATM a Milano ha scritto che le linee potevano non essere garantite dalle 8:45 alle 15 e dopo le 18.</p>
<p>Il sito usa le fasce che ogni azienda pubblica: dove le conosce, dice ora per ora quando c'è sciopero e quando il servizio è garantito; dove non le conosce, lo dice e mette il link agli avvisi dell'azienda.</p>
</section>
<section aria-labelledby="aziende-titolo">
<h2 id="aziende-titolo">Più aziende nella stessa città</h2>
<p>In alcune città bus, tram e metro sono di aziende diverse, con fasce diverse: a Napoli ANM e EAV (Circumvesuviana), a Roma ATAC e Cotral. Il sito le mostra una per una, con una barra per ogni azienda, e non usa mai le fasce di un'azienda per un'altra.</p>
</section>
<section aria-labelledby="tabella-titolo">
<h2 id="tabella-titolo">Le fasce garantite città per città</h2>
<p>Orari letti sulle pagine ufficiali delle aziende. Quelli presi da un avviso valgono per lo sciopero di quell'avviso: per gli altri scioperi l'azienda può cambiarli, quindi fa fede il suo avviso.</p>
<div class="tabella-scorre"><table class="tabella tabella-pila">
<thead><tr><th scope="col">Città</th><th scope="col">Azienda</th><th scope="col">Fasce garantite</th><th scope="col">Da dove</th></tr></thead>
<tbody>${righe}</tbody>
</table></div>
</section>
<section aria-labelledby="prossimi-titolo">
<h2 id="prossimi-titolo">I prossimi scioperi di bus, tram e metro</h2>
${htmlProssimiDelSettore(ctx, ['bus-metro'], { vuoto: 'Nei prossimi 60 giorni nessuno sciopero di bus, tram e metro nel calendario ufficiale.' })}
<p class="link-sotto-testo"><a href="/settore/bus-metro/">Tutti gli scioperi di bus, tram e metro</a></p>
</section>
<section aria-labelledby="rimborsi-titolo">
<h2 id="rimborsi-titolo">Rimborsi</h2>
<p>Per bus, tram e metro delle città non c'è una regola europea sui rimborsi per sciopero: valgono la carta dei servizi e le condizioni della tua azienda. Per treni e aerei le regole sono in <a href="/rimborsi/">cosa ti spetta</a>.</p>
</section>`;
}

const CORPI = { 'scioperi-feste': guidaFeste, 'sciopero-treni': guidaTreni, 'sciopero-aerei': guidaAerei, 'sciopero-bus-metro': guidaBus };

/** La pagina di una guida. */
export function paginaGuida(ctx, g) {
  const percorso = `/guide/${g.slug}/`;
  const briciole = [['Home', '/'], ['Guide', '/guide/'], [g.h1.replace(/:.*$/, ''), null]];
  const altre = GUIDE.filter((x) => x.slug !== g.slug);
  const corpo = `${htmlBriciole(briciole)}
<article class="guida">
<h1>${e(g.h1)}</h1>
<p class="sotto">${e(g.sotto)}</p>
${CORPI[g.slug](ctx)}
<p class="nota">Testo controllato il ${e(dataLunga(TESTI_CONTROLLATI_IL).replace(/^\S+ /, ''))} sulle fonti ufficiali indicate; gli scioperi in calendario si aggiornano da soli ogni 30 minuti. Queste informazioni non sono una consulenza legale: prima di partire verifica con la tua azienda di trasporto.</p>
</article>
<section aria-labelledby="altre-titolo">
<h2 id="altre-titolo">Altre guide</h2>
<ul class="griglia-link">${altre.map((x) => `<li><a href="/guide/${e(x.slug)}/">${e(x.h1.replace(/:.*$/, ''))}</a></li>`).join('')}<li><a href="/rimborsi/">Rimborsi: cosa ti spetta</a></li><li><a href="/come-funziona/">Come funziona il sito</a></li></ul>
</section>
${htmlIscrizioneBreve(ctx, 'italia', 'Tutti gli scioperi dei trasporti nel tuo calendario: compaiono da soli e si aggiornano se vengono revocati. Puoi anche scegliere solo la tua città.')}`;
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso, tipoPagina: 'guida', corpo,
    titolo: g.titolo, titoliBrevi: g.brevi, descrizione: g.descrizione,
    jsonLd: jsonLdBriciole(ctx, briciole, percorso),
  });
}

/** L'elenco delle guide. */
export function paginaGuide(ctx) {
  const briciole = [['Home', '/'], ['Guide', null]];
  const corpo = `${htmlBriciole(briciole)}
<h1>Guide agli scioperi dei trasporti</h1>
<p class="sotto">Le regole che servono a chi deve partire, scritte in modo semplice e con il link alle fonti ufficiali: cosa resta garantito, quando non si sciopera, cosa ti spetta.</p>
<ul class="elenco-settori">${GUIDE.map((g) => `<li><h2><a href="/guide/${e(g.slug)}/">${e(g.h1)}</a></h2><p>${e(g.sotto)}</p></li>`).join('')}
<li><h2><a href="/rimborsi/">Rimborsi: cosa ti spetta</a></h2><p>Treni e aerei: rimborsi e indennizzi quando lo sciopero fa saltare il viaggio, con il testo della richiesta pronto da copiare.</p></li>
<li><h2><a href="/scioperi/">Scioperi mese per mese</a></h2><p>Tutti gli scioperi del mese, giorno per giorno, con le revoche e i periodi senza scioperi.</p></li></ul>`;
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso: '/guide/', tipoPagina: 'elenco', corpo,
    titolo: 'Guide agli scioperi dei trasporti',
    descrizione: 'Scioperi di treni, aerei, bus e metro: fasce garantite, periodi senza scioperi, treni e voli garantiti, rimborsi. Le regole ufficiali spiegate in modo semplice.',
    jsonLd: jsonLdBriciole(ctx, briciole, '/guide/'),
  });
}
