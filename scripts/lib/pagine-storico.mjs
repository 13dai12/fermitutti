// La pagina «Quanti scioperi si fanno davvero?» (/storico/): tredici anni di scioperi dei trasporti contati uno per uno, con
// il metodo e i dati da scaricare. I numeri vengono da scripts/lib/storico.mjs e cambiano da soli quando arrivano righe nuove,
// quindi nessuna frase dà per scontato chi è primo o ultimo: lo calcola. Le frasi fisse sulla legge e sui periodi senza
// scioperi vengono dalle fonti già controllate dal progetto (legge 146 del 1990, data/franchigie.json).
import { e, pagina } from './html.mjs';
import { num, colonne } from './grafici.mjs';
import {
  conta, contoAllaRovescia, revochePrimaDi, perAnno, perGiorno, perMese, perDurata, perAzienda, anticipoAnnuncio, conAnticipo,
  giorniConSciopero, seguitiDaUnoUguale, scriviCsv, COLONNE_STORICO, COLONNE_REVOCHE, TAPPE, ANTICIPI_CORTI, MINIMO_QUOTA,
} from './storico.mjs';
import { tabellaQuote, graficoAnni, lineaTappe, htmlCento } from './storico-sezioni.mjs';
import { htmlSchede, htmlBriciole } from './pagine.mjs';
import { cittaDaProvincia } from './luoghi.mjs';
import { elencoSettori } from './normalizza.mjs';
import { dataBreve, NOMI_GIORNI, NOMI_MESI } from './date.mjs';
import { LINK_LEGGE_146, CALENDARIO_MIT } from '../../src/js/viaggio.mjs';

const CALENDARIO_COMMISSIONE = 'https://cgsse.it/calendario-scioperi';
const LICENZA_MIT = 'https://creativecommons.org/licenses/by/3.0/it/';
export const FILE_STORICO = '/dati/scioperi-trasporti-dal-2014.csv';
export const FILE_REVOCHE = '/dati/revoche-dal-2025.csv';

const conAnno = (iso) => `${dataBreve(iso)} ${iso.slice(0, 4)}`;
const maiuscola = (t) => t[0].toUpperCase() + t.slice(1);
const piuGrande = (voci, valore) => voci.reduce((a, b) => (valore(b) > valore(a) ? b : a));

/** Le colonne della tabella «Più è vicino, più è sicuro»: nome breve in testa e settore. Le merci stanno nel testo: non toccano chi viaggia. */
const COLONNE_FIDUCIA = [['Bus<span class="solo-largo"> e metro</span>', 'bus-metro'], ['Aerei', 'aerei'], ['Treni', 'treni'], ['Navi', 'traghetti']];
const NOME_RIGA = (g) => (g === null ? 'Appena annunciato' : (g === 1 ? 'Il giorno prima' : `${g} giorni prima`));

function schedaFatti(ctx) {
  const st = ctx.storico;
  const tutti = contoAllaRovescia(st.revoche);
  const curve = COLONNE_FIDUCIA.map(([nome, slug]) => ({ nome, slug, ...contoAllaRovescia(st.revoche, slug) }));
  const cella = (t) => (t.quota === null ? '' : (t.quota === 100 ? 'tutti' : t.quota));
  const righe = TAPPE.map((g, i) => `<tr${g === 5 ? ' class="riga-chiave"' : ''}><th scope="row">${NOME_RIGA(g)}</th>${curve.map((c) => `<td>${cella(c.tappe[i])}</td>`).join('')}</tr>`).join('');
  const generali = contoAllaRovescia(st.revoche, 'generale');
  const generaliSicuri = generali.tappe.find((t) => t.giorni !== null && t.quota === 100);
  const incerto = curve.reduce((a, b) => (b.tappe[0].quota < a.tappe[0].quota ? b : a));
  const nomeDi = { 'bus-metro': 'di bus e metro', aerei: 'degli aerei', treni: 'dei treni', traghetti: 'delle navi' };
  const seguiti = seguitiDaUnoUguale(st, 30);
  const anni = perAnno(st.conEsito, st.primoAnno, st.ultimoAnno);
  const primi = conta(st.conEsito.filter((r) => r.anno <= 2020)), ultimi = conta(st.conEsito.filter((r) => r.anno > 2020));
  const ventesimo = anni.find((a) => a.anno === 2020);
  return `<section aria-labelledby="fiducia-titolo">
<h2 id="fiducia-titolo">Più è vicino, più è sicuro</h2>
<p>A ogni fermata: quanti scioperi si sono poi fatti, su 100, tra quelli che a quel punto erano ancora confermati. Sono ${num(st.revoche.length)} scioperi dal ${st.revocheDal.slice(0, 4)}, dal calendario della Commissione di garanzia, che scrive il giorno di ogni revoca.</p>
${lineaTappe(tutti.tappe)}
<p>E mezzo per mezzo:</p>
<table class="tabella tabella-fiducia">
<thead><tr><th scope="col">Ancora confermato</th>${curve.map((c) => `<th scope="col">${c.nome}</th>`).join('')}</tr></thead>
<tbody>${righe}</tbody>
</table>
<ul class="storico-fatti">
<li><strong>Il momento di ricontrollare è 5 giorni prima:</strong> ${revochePrimaDi(st.revoche, 5)} ritiri su 100 a quel punto sono già arrivati.</li>
<li><strong>I meno sicuri all'annuncio sono gli scioperi ${nomeDi[incerto.slug]}:</strong> se ne sono fatti ${incerto.tappe[0].quota} su 100. Ma se a 5 giorni sono ancora confermati, diventano ${incerto.tappe[TAPPE.indexOf(5)].quota}.</li>
<li><strong>Gli scioperi generali si ritirano di rado:</strong> ${generali.tappe[0].quota} su 100 si sono fatti${generaliSicuri ? `, e ${generaliSicuri.giorni} giorni prima chi era ancora confermato poi si è fatto sempre (${num(generaliSicuri.confermati)} casi)` : ''}.</li>
</ul>
<h3>Perché proprio 5 giorni?</h3>
<p>La legge sugli scioperi nei servizi pubblici va nella stessa direzione. Almeno 5 giorni prima l'azienda deve dire ai passeggeri quali servizi ci saranno. Dopo quell'avviso, ritirare lo sciopero di propria iniziativa, senza un accordo e senza una richiesta della Commissione di garanzia o dell'autorità, per la legge è una «forma sleale di azione sindacale» (<a href="${e(LINK_LEGGE_146)}" rel="noopener">legge 146 del 1990</a>, articolo 2, comma 6).</p>
<h3>Ritirato non vuol dire finito</h3>
<p>Dopo un ritiro, ${seguiti.ritirati} volte su 100 nel giro di un mese ne arriva un altro uguale: stesso personale, stessa zona. Dopo uno sciopero fatto succede ${seguiti.fatti} volte su 100. Spesso, insomma, un ritiro è un rinvio: se viaggi in quelle settimane, tieni d'occhio la pagina della tua città.</p>
</section>
<section aria-labelledby="anni-titolo">
<h2 id="anni-titolo">Anno per anno</h2>
${graficoAnni(ctx, st.conEsito, 'Scioperi dei trasporti annunciati in Italia, anno per anno')}
<ul class="storico-fatti">
<li>Dal 2021 se ne ritirano ${ultimi.quotaRitirati < primi.quotaRitirati ? 'meno' : 'di più'}: ${ultimi.quotaRitirati} su 100, contro ${primi.quotaRitirati} tra il ${st.primoAnno} e il 2020.</li>
${ventesimo?.quotaRitirati ? `<li>Il 2020, l'anno della pandemia, è un caso a parte: ${num(ventesimo.annunciati)} annunciati, ${ventesimo.quotaRitirati} su 100 ritirati.</li>\n` : ''}<li>Nel ${st.anniInteri[st.anniInteri.length - 1]} c'è stato almeno uno sciopero dei trasporti, da qualche parte in Italia, in ${giorniConSciopero(st.conEsito, st.anniInteri[st.anniInteri.length - 1])} giorni diversi.</li>
</ul>
<details class="graf-tabella"><summary>I numeri di ogni anno</summary>
<table class="tabella tabella-numeri"><thead><tr><th scope="col">Anno</th><th scope="col">Annunciati</th><th scope="col">Fatti</th><th scope="col">Ritirati</th><th scope="col">Ritirati su 100</th></tr></thead>
<tbody>${anni.map((a) => `<tr><th scope="row">${a.anno}${st.anniInteri.includes(a.anno) ? '' : ' (finora)'}</th><td>${num(a.annunciati)}</td><td>${num(a.fatti)}</td><td>${num(a.ritirati)}</td><td>${a.quotaRitirati ?? ''}</td></tr>`).join('')}</tbody></table></details>
</section>`;
}

function schedaQuando(ctx) {
  const st = ctx.storico;
  const giorni = perGiorno(st.conEsito);
  const ordinati = [...giorni].sort((a, b) => b.fatti - a.fatti);
  const primo = ordinati[0], secondo = ordinati[1];
  const totale = giorni.reduce((a, g) => a + g.fatti, 0);
  const fine = Math.round((100 * (giorni[5].fatti + giorni[6].fatti)) / totale);
  const mesi = perMese(st.conEsito, st.anniInteri);
  const maxMese = piuGrande(mesi, (m) => m.media), minMese = piuGrande(mesi, (m) => -m.media);
  const durate = perDurata(st.conEsito);
  const anticipo = (da, a) => conta(conAnticipo(st.conEsito, da, a));
  const vicini = anticipo(10, 14), lontani = anticipo(31, 200);
  const [ultimi, tardi] = ANTICIPI_CORTI.map(([da, a]) => ({ da, a, ...anticipo(da, a) }));
  const art = (g) => (g === 0 ? 'la domenica' : `il ${NOMI_GIORNI[g]}`);
  return `<section aria-labelledby="giorno-titolo">
<h2 id="giorno-titolo">Il giorno della settimana</h2>
<p>Il giorno con più scioperi è ${art(primo.giorno)}: ${primo.quota} su 100 di quelli fatti. Poi viene ${art(secondo.giorno)}, con ${secondo.quota}. Sabato e domenica insieme fanno ${fine}.</p>
${colonne(giorni.map((g) => ({ sotto: g.fatti, nome: NOMI_GIORNI[g.giorno].slice(0, 3), etichetta: g.quota, testo: `${maiuscola(NOMI_GIORNI[g.giorno])}: ${num(g.fatti)} scioperi fatti, ${g.quota} su 100.` })), { nome: 'Scioperi fatti per giorno della settimana, su 100', scelta: giorni.indexOf(primo), classe: 'graf-largo' })}
</section>
<section aria-labelledby="mese-titolo">
<h2 id="mese-titolo">Il mese</h2>
<p>${maiuscola(NOMI_MESI[maxMese.mese])} è il mese con più scioperi, ${NOMI_MESI[minMese.mese]} quello con meno: in media ${Math.round(maxMese.media)} contro ${Math.round(minMese.media)}. D'estate c'è anche una regola: dal 27 luglio ai primi di settembre treni e aerei non possono scioperare. Le date precise sono nella guida ai <a href="/guide/scioperi-feste/">periodi senza scioperi</a>.</p>
${colonne(mesi.map((m) => ({ sotto: m.media, nome: NOMI_MESI[m.mese].slice(0, 3), etichetta: Math.round(m.media), testo: `${maiuscola(NOMI_MESI[m.mese])}: in media ${m.media.toFixed(1).replace('.', ',')} scioperi fatti.` })), { nome: 'Scioperi fatti in media ogni mese', scelta: mesi.indexOf(maxMese), classe: 'graf-largo' })}
<p class="nota">Media degli anni interi, dal ${st.anniInteri[0]} al ${st.anniInteri[st.anniInteri.length - 1]}. Si conta il giorno di inizio.</p>
</section>
<section aria-labelledby="durata-titolo">
<h2 id="durata-titolo">Quanto durano</h2>
<p>Gli scioperi dei trasporti sono di due tipi: brevi, al massimo 4 ore (${durate[0].quota} su 100), oppure lunghi, tutta la giornata o di più (${durate[3].quota} su 100). Le vie di mezzo sono poche: ${durate[1].quota} su 100 da 5 a 8 ore, ${durate[2].quota} su 100 da 9 a 23.</p>
</section>
<section aria-labelledby="anticipo-titolo">
<h2 id="anticipo-titolo">Con quanto anticipo si sa</h2>
<p>Per legge uno sciopero dei trasporti va annunciato almeno 10 giorni prima. Metà degli scioperi viene annunciata almeno ${Math.round(anticipoAnnuncio(st.conEsito))} giorni prima. L'anticipo conta: tra quelli annunciati più di un mese prima se ne ritirano ${lontani.quotaRitirati} su 100, tra quelli annunciati da 10 a 14 giorni prima ${vicini.quotaRitirati}.</p>
<p>Con meno di 10 giorni si può solo in casi particolari, come la protesta dopo un fatto grave. Tra quelli annunciati negli ultimi ${ultimi.a} giorni se ne sono fatti ${ultimi.quotaFatti} su 100 (${num(ultimi.annunciati)} casi). Tra quelli annunciati da ${tardi.da} a ${tardi.a} giorni prima solo ${tardi.quotaFatti} su 100 (${num(tardi.annunciati)} casi).</p>
</section>`;
}

function schedaDove(ctx) {
  const st = ctx.storico;
  const settori = elencoSettori().map((s) => ({ nome: s.nome, url: `/settore/${s.slug}/#storico`, ...conta(st.conEsito.filter((r) => r.settore === s.slug)) }))
    .filter((v) => v.annunciati).sort((a, b) => b.annunciati - a.annunciati);
  const regioni = ctx.REGIONI.map((r) => ({ nome: r.nome, url: `/regione/${r.slug}/#storico`, ...conta(st.conEsito.filter((x) => x.regione === r.nome)) }))
    .sort((a, b) => b.annunciati - a.annunciati || a.nome.localeCompare(b.nome, 'it'));
  const province = [...Map.groupBy(st.conEsito.filter((r) => r.provincia), (r) => r.provincia)].map(([p, l]) => ({ c: cittaDaProvincia(p), ...conta(l) }))
    .filter((v) => v.c).map((v) => ({ ...v, nome: v.c.nome, url: `/citta/${v.c.slug}/#storico` }))
    .sort((a, b) => b.annunciati - a.annunciati || a.nome.localeCompare(b.nome, 'it')).slice(0, 12);
  const grandi = province.filter((p) => p.annunciati >= 100);
  const meno = piuGrande(grandi, (p) => -p.quotaRitirati), piu = piuGrande(grandi, (p) => p.quotaRitirati);
  const nazionali = conta(st.conEsito.filter((r) => r.zona === 'nazionale'));
  return `<section aria-labelledby="citta-titolo">
<h2 id="citta-titolo">Le città con più scioperi locali</h2>
<p>Non è uguale dappertutto. Tra le città con almeno 100 scioperi locali, ${e(meno.nome)} è quella dove se ne ritirano meno (${meno.quotaRitirati} su 100) e ${e(piu.nome)} quella dove se ne ritirano di più (${piu.quotaRitirati}). Tocca una città per vedere anni, aziende e ultimi scioperi.</p>
${tabellaQuote(province, { prima: 'Città' })}
</section>
<section aria-labelledby="regioni-titolo">
<h2 id="regioni-titolo">Regione per regione</h2>
${tabellaQuote(regioni, { prima: 'Regione' })}
<p class="nota">Scioperi di una regione o di una sua provincia. I ${num(nazionali.annunciati)} scioperi nazionali non sono di nessuna regione e qui non ci sono.</p>
</section>
<section aria-labelledby="settori-titolo">
<h2 id="settori-titolo">Settore per settore</h2>
${tabellaQuote(settori, { prima: 'Settore' })}
</section>`;
}

function schedaAziende(ctx) {
  const st = ctx.storico;
  const voci = perAzienda(st.conEsito, { minimo: 5 });
  const grandi = voci.filter((v) => v.annunciati >= 100);
  const meno = piuGrande(grandi, (v) => -v.quotaRitirati), piu = piuGrande(grandi, (v) => v.quotaRitirati);
  return `<section aria-labelledby="aziende-titolo">
<h2 id="aziende-titolo">Azienda per azienda</h2>
<p>Le aziende nominate nei testi ufficiali degli scioperi, dalla più citata. Tra quelle con almeno 100 scioperi annunciati, se ne ritirano meno in ${e(meno.nome)} (${meno.quotaRitirati} su 100) e di più in ${e(piu.nome)} (${piu.quotaRitirati}).</p>
<div class="cerca solo-js">
<label for="cerca-azienda">Cerca la tua azienda</label>
<input id="cerca-azienda" class="campo" type="search" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" placeholder="Es.: ATM">
<p class="nota" id="cerca-azienda-esito" aria-live="polite"></p>
</div>
${tabellaQuote(voci, { prima: 'Azienda', cerca: true })}
<p class="nota">${voci.length} aziende con almeno 5 scioperi annunciati. Uno sciopero che nomina due aziende conta per tutte e due. Gli scioperi di tutto un settore, senza nomi di aziende, qui non ci sono. Ci sono anche aziende che nel frattempo hanno chiuso o cambiato nome.</p>
</section>`;
}

/** Quanto sono d'accordo le due fonti, anno per anno: la prova che i conti tornano. */
function accordoFonti(st) {
  const anni = [...new Set(st.revoche.map((r) => +r.inizio.slice(0, 4)))].filter((a) => st.revoche.filter((r) => r.inizio.startsWith(`${a}`)).length >= 100);
  return anni.map((a) => `nel ${a} ${conta(st.conEsito.filter((r) => r.anno === a)).quotaRitirati} su 100 per il Ministero e ${conta(st.revoche.filter((r) => r.inizio.startsWith(`${a}`))).quotaRitirati} per la Commissione`).join(', ');
}

function htmlMetodo(ctx) {
  const st = ctx.storico;
  return `<section class="riquadro" aria-labelledby="metodo-titolo">
<h2 id="metodo-titolo">Come abbiamo contato</h2>
<ul class="storico-fatti">
<li><strong>Da dove.</strong> Gli scioperi vengono dal <a href="${e(CALENDARIO_MIT)}" rel="noopener">calendario del Ministero delle Infrastrutture e dei Trasporti</a>, che li conserva dal ${st.primoAnno}: ${num(st.totale.annunciati)} con l'esito, dal ${e(conAnno(st.dal))} al ${e(conAnno(st.al))}.${st.inAttesa ? ` Altri ${st.inAttesa}, degli ultimi giorni, non hanno ancora l'esito e non contano.` : ''}</li>
<li><strong>Fatti.</strong> Sono quelli che il Ministero segna come «effettuati». Non dice quante persone hanno scioperato né quanti mezzi si sono fermati: nessuna fonte pubblica lo raccoglie per tutti.</li>
<li><strong>Ritirati.</strong> Sono quelli che il Ministero segna come «revocati», una parola che per lui comprende anche le sospensioni e i rinvii.</li>
<li><strong>Uno per uno.</strong> Contiamo le proclamazioni: se due sindacati annunciano ognuno per conto suo lo stesso sciopero, sono due.</li>
<li><strong>Il giorno del ritiro.</strong> Il Ministero non lo scrive. La parte «Più è vicino, più è sicuro» usa il <a href="${CALENDARIO_COMMISSIONE}" rel="noopener">calendario della Commissione di garanzia</a>: ${num(st.revoche.length)} scioperi dal ${e(conAnno(st.revocheDal))}. Lì uno sciopero di treni e merci insieme conta per tutti e due.</li>
<li><strong>Le due fonti concordano.</strong> I ritirati sono quasi gli stessi: ${accordoFonti(st)}.</li>
<li><strong>Quando non diamo percentuali.</strong> Con meno di ${MINIMO_QUOTA} scioperi un «su 100» direbbe poco: scriviamo solo quanti sono.</li>
</ul>
<p>Questi numeri raccontano il passato. Non sono una previsione su uno sciopero in particolare, e non dicono chi ha ragione.</p>
</section>
<section class="riquadro" aria-labelledby="dati-titolo">
<h2 id="dati-titolo">Scarica i dati</h2>
<p>Tutte le righe che abbiamo contato, da aprire con Excel, LibreOffice o Fogli Google. Per giornalisti, studenti e per chi vuole rifare i conti.</p>
<div class="bottoni">
<a class="btn" href="${FILE_STORICO}" download>Scioperi dal ${st.primoAnno} (CSV)</a>
<a class="btn btn-secondario" href="${FILE_REVOCHE}" download>Giorno delle revoche (CSV)</a>
</div>
<p class="nota">Dati del Ministero delle Infrastrutture e dei Trasporti, con licenza <a href="${LICENZA_MIT}" rel="noopener license">Creative Commons Attribuzione 3.0 Italia</a>, e della Commissione di garanzia. Li abbiamo rielaborati: tolti i doppioni esatti e corrette le date di fine impossibili. Se usi questi numeri cita il Ministero come fonte e ${e(ctx.sito.nome)} per i conti.</p>
</section>`;
}

function jsonLd(ctx, briciole, descrizione) {
  const base = ctx.sito.urlBase, st = ctx.storico;
  const file = (percorso, nome) => ({ '@type': 'DataDownload', name: nome, encodingFormat: 'text/csv', contentUrl: `${base}${percorso}` });
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BreadcrumbList', itemListElement: briciole.map(([n, url], k) => ({ '@type': 'ListItem', position: k + 1, name: n, item: `${base}${url || '/storico/'}` })) },
      {
        '@type': 'Dataset', name: `Scioperi dei trasporti in Italia dal ${st.primoAnno}, con l'esito`, description: descrizione, url: `${base}/storico/`, inLanguage: 'it', isAccessibleForFree: true,
        license: LICENZA_MIT, temporalCoverage: `${st.dal}/${st.al}`, spatialCoverage: 'Italia',
        creator: { '@type': 'Organization', name: ctx.sito.nome, url: `${base}/` }, isBasedOn: [CALENDARIO_MIT, CALENDARIO_COMMISSIONE],
        keywords: ['scioperi', 'trasporti', 'treni', 'aerei', 'bus', 'metro', 'revoche'],
        distribution: [file(FILE_STORICO, `Scioperi dal ${st.primoAnno}`), file(FILE_REVOCHE, 'Giorno delle revoche')],
      },
    ],
  };
}

export function paginaStorico(ctx) {
  const st = ctx.storico;
  const briciole = [['Home', '/'], ['Storico', null]];
  const descrizione = `${st.totale.quotaRitirati} scioperi dei trasporti su 100 vengono ritirati prima del giorno. Quanti se ne fanno per anno, settore, città e azienda: dati ufficiali dal ${st.primoAnno}.`;
  const corpo = `${htmlBriciole(briciole)}
<h1>Quanti scioperi si fanno davvero?</h1>
<p class="sotto">Quando leggi «sciopero» non è detto che poi si faccia. Abbiamo contato uno per uno gli scioperi dei trasporti annunciati in Italia dal ${st.primoAnno}, con l'esito scritto dal Ministero: ${num(st.totale.annunciati)} fino al ${e(conAnno(st.al))}. Ogni 100 annunciati, è andata così:</p>
${htmlCento(st)}
${htmlSchede([['quanti', 'Quanti', schedaFatti(ctx)], ['quando', 'Quando', schedaQuando(ctx)], ['dove', 'Dove', schedaDove(ctx)], ['aziende', 'Aziende', schedaAziende(ctx)]])}
${htmlMetodo(ctx)}
<ul class="link-sotto"><li><a href="/">Gli scioperi di oggi e domani</a></li><li><a href="/novita/">Cosa è cambiato negli ultimi giorni</a></li></ul>`;
  return pagina({
    sito: ctx.sito, versione: ctx.versione, percorso: '/storico/', tipoPagina: 'storico', corpo,
    titolo: `Quanti scioperi si fanno davvero? I dati dal ${st.primoAnno}`,
    titoliBrevi: ['Quanti scioperi si fanno davvero?'],
    descrizione, jsonLd: jsonLd(ctx, briciole, descrizione),
  });
}

// ---------- i file da scaricare ----------

/** Excel legge come formula una cella che comincia con = + - @: un apostrofo davanti la lascia testo. */
const senzaFormule = (v) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

/** I due CSV pubblici: punto e virgola e BOM, così un Excel italiano li apre con un doppio clic e gli accenti giusti. */
export function fileStorico(st) {
  const bom = String.fromCharCode(0xfeff);
  const righe = st.righe.map((r) => Object.fromEntries(COLONNE_STORICO.map((k) => [k, senzaFormule(k === 'settore' ? r.nomeSettore : (k === 'regione' || k === 'provincia' ? r.originali[k] : r[k]))])));
  const revoche = st.revoche.map((r) => Object.fromEntries(COLONNE_REVOCHE.map((k) => [k, senzaFormule(r.originali[k])])));
  return { [FILE_STORICO]: bom + scriviCsv(COLONNE_STORICO, righe, ';'), [FILE_REVOCHE]: bom + scriviCsv(COLONNE_REVOCHE, revoche, ';') };
}
