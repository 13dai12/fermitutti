// «Cosa ti spetta»: rimborsi e indennizzi quando lo sciopero fa saltare un treno o un volo. Solo regole lette nelle
// fonti ufficiali (verificate il 2 dicembre 2026), con il link a ciascuna; il sito non promette soldi a nessuno.
// La pagina è /rimborsi/; il modulo che prepara il testo della richiesta gira nel browser (src/js/ui-rimborsi.mjs).
import { e, urlSicuro } from './html.mjs';

export const FONTI_RIMBORSI = {
  ueTreni: { titolo: 'Regolamento (UE) 2021/782 sui diritti dei passeggeri nel trasporto ferroviario', url: 'https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:32021R0782' },
  ueAerei: { titolo: 'Regolamento (CE) n. 261/2004 sui diritti dei passeggeri aerei', url: 'https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:32004R0261' },
  corte: { titolo: 'Corte di giustizia dell\'Unione europea, sentenza del 23 marzo 2021, causa C-28/20', url: 'https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:62020CJ0028' },
  ueGuida: { titolo: 'diritti dei passeggeri aerei sul sito dell\'Unione europea', url: 'https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_it.htm' },
  trenitaliaRimborsi: { titolo: 'Trenitalia, I rimborsi', url: 'https://www.trenitalia.com/it/informazioni/la-guida-del-viaggiatore/i-rimborsi.html' },
  trenitaliaRegionale: { titolo: 'Trenitalia, condizioni generali di trasporto del Regionale, 8. Rimborsi e indennizzi (PDF)', url: 'https://www.trenitalia.com/content/dam/trenitalia/allegati/info/condizioni-generali-di-trasporto/parte-iii-trasporto-regionale/8-Rimborsi_e_indennizzi.pdf' },
  trenitaliaRichiesta: { titolo: 'Trenitalia, Come chiedere un rimborso', url: 'https://www.trenitalia.com/it/informazioni/richiesta-di-rimborso.html' },
  trenitaliaSciopero: { titolo: 'Trenitalia, In caso di sciopero', url: 'https://www.trenitalia.com/it/informazioni/sciopero.html' },
  italo: { titolo: 'Italo, Termini e condizioni', url: 'https://www.italotreno.com/it/termini-condizioni' },
};

const link = (f) => `<a href="${urlSicuro(f.url)}" rel="noopener">${e(f.titolo)}</a>`;

/** Il contenuto della pagina /rimborsi/ (senza testata e piè di pagina). */
export function htmlRimborsi() {
  const F = FONTI_RIMBORSI;
  return `<p class="sotto">Se lo sciopero ti fa perdere il treno o il volo, spesso hai diritto almeno al rimborso del biglietto, e a volte a qualcosa in più. Qui trovi le regole ufficiali, con il link a ciascuna, e il testo della richiesta pronto da copiare.</p>
<section class="viaggio solo-js" id="richiesta" aria-labelledby="richiesta-titolo">
<h2 id="richiesta-titolo">Prepara la richiesta</h2>
<p class="viaggio-sotto">Rispondi a due o tre domande: ti diciamo cosa chiedere e ti diamo il testo da incollare nel modulo dell'azienda.</p>
<form class="viaggio-form richiesta-form" id="richiesta-form" action="#" autocomplete="off">
<div class="v-campo v-dove"><label for="r-mezzo">Con cosa viaggiavi?</label><select id="r-mezzo" class="campo">
<option value="frecce">Treno Trenitalia: Frecce o Intercity</option>
<option value="regionale">Treno regionale Trenitalia</option>
<option value="italo">Italo</option>
<option value="aereo">Aereo</option>
</select></div>
<div class="v-campo v-dove"><label for="r-fatto">Cosa è successo?</label><select id="r-fatto" class="campo"></select></div>
<div class="v-campo v-dove" id="r-chi-box" hidden><label for="r-chi">Chi scioperava?</label><select id="r-chi" class="campo">
<option value="compagnia">Il personale della compagnia aerea</option>
<option value="esterni">Controllori di volo o personale dell'aeroporto</option>
<option value="non-so">Non lo so</option>
</select></div>
<div class="v-campo v-dove" id="r-distanza-box" hidden><label for="r-distanza">Quanto è lungo il volo?</label><select id="r-distanza" class="campo">
<option value="250">Fino a 1.500 km</option>
<option value="400">Da 1.500 a 3.500 km, oppure qualsiasi volo oltre 1.500 km dentro l'Unione europea</option>
<option value="600">Oltre 3.500 km, fuori dall'Unione europea</option>
</select></div>
<div class="v-campo v-mezza"><label for="r-data">Data del viaggio</label><input id="r-data" class="campo" type="date"></div>
<div class="v-campo v-mezza"><label for="r-numero">Numero del treno o del volo</label><input id="r-numero" class="campo" type="text" maxlength="12" placeholder="Es. 9512"></div>
</form>
<div class="esito" id="richiesta-esito" aria-live="polite"><p class="esito-attesa">Scegli il mezzo e cosa è successo.</p></div>
<p class="nota viaggio-nota">Niente di quello che scrivi esce dal tuo dispositivo: il testo si prepara qui e lo copi tu.</p>
</section>
<section aria-labelledby="treni-titolo">
<h2 id="treni-titolo">Treni Trenitalia: Frecce e Intercity</h2>
<ul>
<li><strong>Se rinunci al viaggio per lo sciopero:</strong> rimborso integrale, cioè senza trattenute, del biglietto non usato, «in caso di sciopero, a partire dalla dichiarazione dello sciopero e fino alla partenza del treno prenotato». Fonte: ${link(F.trenitaliaRimborsi)}.</li>
<li><strong>Se il treno è cancellato, o arriverai con 60 minuti o più di ritardo:</strong> puoi scegliere tra il rimborso integrale del biglietto, proseguire il viaggio appena possibile o partire un altro giorno, senza costi in più. Fonte: ${link(F.ueTreni)}, articolo 18.</li>
<li><strong>Se arrivi in ritardo:</strong> indennizzo del 25% del prezzo del biglietto con un ritardo tra 60 e 119 minuti, del 50% da 120 minuti in su. Lo sciopero del personale dell'impresa ferroviaria non toglie questo diritto: il regolamento dice che gli scioperi del personale non rientrano nelle eccezioni. Non spetta se sapevi del ritardo prima di comprare il biglietto. Fonte: ${link(F.ueTreni)}, articolo 19, paragrafi 1, 9 e 10.</li>
<li><strong>Durante l'attesa:</strong> con 60 minuti di ritardo o un treno cancellato hai diritto a informazioni, pasti e bevande in quantità ragionevole e, se serve, a una notte in albergo. Fonte: ${link(F.ueTreni)}, articolo 20.</li>
</ul>
<p>La richiesta si fa dall'area riservata, con il modulo online o in biglietteria: ${link(F.trenitaliaRichiesta)}. Trenitalia consiglia di non rinunciare subito se il treno non è tra quelli garantiti: se viene cancellato, ti avvisa e ti indica come proseguire, cambiare il biglietto o chiedere il rimborso (${link(F.trenitaliaSciopero)}).</p>
</section>
<section aria-labelledby="regionali-titolo">
<h2 id="regionali-titolo">Treni regionali Trenitalia</h2>
<ul>
<li><strong>Se rinunci al viaggio per lo sciopero:</strong> rimborso integrale. La domanda si presenta «a partire dalla dichiarazione di sciopero e fino alle ore 23:59 del giorno antecedente lo sciopero stesso».</li>
<li><strong>Se il treno è soppresso o arriverai con più di 60 minuti di ritardo:</strong> rimborso integrale del biglietto.</li>
<li><strong>Se arrivi in ritardo:</strong> indennizzo del 25% del prezzo con un ritardo tra 60 e 119 minuti, del 50% da 120 minuti in su.</li>
</ul>
<p>Fonte: ${link(F.trenitaliaRegionale)}, punti 8.1 e 8.7.1. Le altre aziende dei treni regionali, per esempio Trenord, hanno condizioni proprie: leggi quelle della tua.</p>
</section>
<section aria-labelledby="italo-titolo">
<h2 id="italo-titolo">Italo</h2>
<p>Il ${link(F.ueTreni)} vale per i servizi ferroviari nazionali e internazionali: per cancellazioni e ritardi le regole degli articoli 18, 19 e 20 descritte sopra. Le condizioni di Italo, compresi rimborsi e cambi, sono nei suoi ${link(F.italo)}. Per ogni sciopero Italo pubblica l'elenco dei suoi treni garantiti.</p>
</section>
<section aria-labelledby="aerei-titolo">
<h2 id="aerei-titolo">Aerei</h2>
<ul>
<li><strong>Se il volo è cancellato:</strong> la compagnia deve offrirti il rimborso del biglietto, entro sette giorni, oppure un volo alternativo; nell'attesa, pasti e bevande e, se serve, l'albergo. Fonte: ${link(F.ueAerei)}, articoli 5, 8 e 9.</li>
<li><strong>Compensazione da 250 a 600 euro</strong>, secondo la distanza, quando sciopera il personale della compagnia aerea: la Corte di giustizia dell'Unione europea ha deciso che lo sciopero indetto da un sindacato del personale del vettore, con il preavviso previsto dalla legge, non è una «circostanza eccezionale». Fonte: ${link(F.corte)}; importi all'articolo 7 del regolamento.</li>
<li>La compensazione non spetta se la compagnia ti ha avvisato della cancellazione almeno due settimane prima, o più tardi offrendoti un volo alternativo con orari vicini a quelli del tuo (articolo 5).</li>
<li><strong>Se scioperano i controllori di volo o il personale dell'aeroporto</strong>, di solito la compensazione non spetta, perché è un evento esterno alla compagnia (considerando 14 del regolamento). Rimborso o volo alternativo e assistenza restano dovuti.</li>
</ul>
<p>Leggi anche i ${link(F.ueGuida)}. La richiesta si fa alla compagnia aerea, con il suo modulo per rimborsi e reclami.</p>
</section>
<section aria-labelledby="bus-titolo">
<h2 id="bus-titolo">Bus, tram e metro</h2>
<p>Per bus, tram e metro delle città non c'è una regola europea sui rimborsi per sciopero: valgono la carta dei servizi e le condizioni della tua azienda di trasporto.</p>
</section>
<p class="nota">Queste informazioni riassumono le regole ufficiali e non sono una consulenza legale: il diritto dipende dal tuo caso e dalle condizioni del tuo biglietto. Ultimo controllo delle fonti: 2 dicembre 2026.</p>`;
}
