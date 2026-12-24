// Gli aeroporti nominati nel testo ufficiale di uno sciopero aereo. Il Ministero segna come «di tutta Italia» anche lo sciopero
// di un aeroporto solo («PERSONALE SOC. ENAV APT NAPOLI», «APPALTO PULIZIE PRESSO AEROPORTO DI BOLOGNA»): dal 2014, 36 scioperi
// aerei «nazionali» su 100 riguardavano uno o due aeroporti. Scrivere «Aerei in tutta Italia» allarma chi non c'entra. Qui si
// leggono solo i nomi scritti nel testo, da un elenco chiuso: se non ce n'è uno, lo sciopero resta com'è.

/**
 * nome: come si scrive dopo «aeroporto di». province: quella dove sta l'aeroporto e quella della città che serve (per prima),
 * per sapere in quali pagine lo sciopero è di casa. sempre: il nome proprio dell'aeroporto, che nel settore aereo non vuol dire
 * altro. dopo: il nome della città, che vale solo dopo una parola che parla di aeroporti (CONTESTO).
 */
export const AEROPORTI = [
  { nome: 'Milano Linate', province: ['Milano'], regione: 'Lombardia', sempre: /\bLINATE\b/ },
  { nome: 'Milano Malpensa', province: ['Milano', 'Varese'], regione: 'Lombardia', sempre: /\bMA(?:LP|PL)ENSA\b/ },
  { nome: 'Bergamo Orio al Serio', province: ['Bergamo'], regione: 'Lombardia', sempre: /\bORIO AL SERIO\b/, dopo: /\bBERGAMO\b/ },
  { nome: 'Brescia Montichiari', province: ['Brescia'], regione: 'Lombardia', sempre: /\bMONTICHIARI\b/, dopo: /\bBRESCIA\b/ },
  { nome: 'Roma Fiumicino', province: ['Roma'], regione: 'Lazio', sempre: /\bFIUMICINO\b/ },
  { nome: 'Roma Ciampino', province: ['Roma'], regione: 'Lazio', sempre: /\bCIAMPINO\b/ },
  { nome: 'Venezia', province: ['Venezia'], regione: 'Veneto', sempre: /\b(?:MARCO POLO|TESSERA)\b/, dopo: /\bVENEZIA\b(?![- ]GIULIA)/ },
  { nome: 'Treviso', province: ['Treviso'], regione: 'Veneto', dopo: /\bTREVISO\b/ },
  { nome: 'Verona', province: ['Verona'], regione: 'Veneto', sempre: /\b(?:CATULLO|VILLAFRANCA)\b/, dopo: /\bVERONA\b/ },
  { nome: 'Bolzano', province: ['Bolzano'], regione: 'Trentino-Alto Adige', dopo: /\bBOLZANO\b/ },
  { nome: 'Trieste', province: ['Trieste', 'Gorizia'], regione: 'Friuli-Venezia Giulia', sempre: /\bRONCHI DEI LEGIONARI\b/, dopo: /\bTRIESTE\b/ },
  { nome: 'Torino', province: ['Torino'], regione: 'Piemonte', sempre: /\bCASELLE\b/, dopo: /\bTORINO\b/ },
  { nome: 'Cuneo', province: ['Cuneo'], regione: 'Piemonte', dopo: /\b(?:CUNEO|LEVALDIGI)\b/ },
  { nome: 'Genova', province: ['Genova'], regione: 'Liguria', dopo: /\bGENOVA\b/ },
  { nome: 'Bologna', province: ['Bologna'], regione: 'Emilia-Romagna', dopo: /\bBOLOGNA\b/ },
  { nome: 'Parma', province: ['Parma'], regione: 'Emilia-Romagna', dopo: /\bPARMA\b/ },
  { nome: 'Rimini', province: ['Rimini'], regione: 'Emilia-Romagna', dopo: /\bRIMINI\b/ },
  { nome: 'Firenze', province: ['Firenze'], regione: 'Toscana', sempre: /\bPERETOLA\b/, dopo: /\bFIRENZE\b/ },
  { nome: 'Pisa', province: ['Pisa'], regione: 'Toscana', dopo: /\bPISA\b/ },
  { nome: 'Perugia', province: ['Perugia'], regione: 'Umbria', dopo: /\bPERUGIA\b/ },
  { nome: 'Ancona', province: ['Ancona'], regione: 'Marche', dopo: /\b(?:ANCONA|FALCONARA)\b/ },
  { nome: 'Pescara', province: ['Pescara'], regione: 'Abruzzo', dopo: /\bPESCARA\b/ },
  { nome: 'Napoli', province: ['Napoli'], regione: 'Campania', sempre: /\bCAPODICHINO\b/, dopo: /\bNAPOLI\b/ },
  { nome: 'Salerno', province: ['Salerno'], regione: 'Campania', dopo: /\bSALERNO\b/ },
  { nome: 'Bari', province: ['Bari'], regione: 'Puglia', dopo: /\bBARI\b/ },
  { nome: 'Brindisi', province: ['Brindisi'], regione: 'Puglia', dopo: /\bBRINDISI\b/ },
  { nome: 'Foggia', province: ['Foggia'], regione: 'Puglia', dopo: /\bFOGGIA\b/ },
  { nome: 'Taranto Grottaglie', province: ['Taranto'], regione: 'Puglia', dopo: /\bGROTTAGLIE\b/ },
  { nome: 'Lamezia Terme', province: ['Catanzaro'], regione: 'Calabria', dopo: /\bLAMEZIA\b/ },
  { nome: 'Reggio Calabria', province: ['Reggio Calabria'], regione: 'Calabria', dopo: /\bREGGIO CAL(?:ABRIA)?\b/ },
  { nome: 'Crotone', province: ['Crotone'], regione: 'Calabria', dopo: /\bCROTONE\b/ },
  { nome: 'Palermo', province: ['Palermo'], regione: 'Sicilia', sempre: /\bPUNTA RAISI\b|\bFALCONE\W{1,3}(?:E )?BORSELLINO\b/, dopo: /\bPALERMO\b/ },
  { nome: 'Catania', province: ['Catania'], regione: 'Sicilia', sempre: /\bFONTANAROSSA\b/, dopo: /\bCATANIA\b/ },
  { nome: 'Trapani', province: ['Trapani'], regione: 'Sicilia', dopo: /\b(?:TRAPANI|BIRGI)\b/ },
  { nome: 'Comiso', province: ['Ragusa'], regione: 'Sicilia', dopo: /\bCOMISO\b/ },
  { nome: 'Lampedusa', province: ['Agrigento'], regione: 'Sicilia', dopo: /\bLAMPEDUSA\b/ },
  { nome: 'Cagliari', province: ['Cagliari'], regione: 'Sardegna', sempre: /\bELMAS\b/, dopo: /\bCAGLIARI\b/ },
  { nome: 'Olbia', province: ['Olbia-Tempio', 'Sassari'], regione: 'Sardegna', dopo: /\bOLBIA\b/ },
  { nome: 'Alghero', province: ['Sassari'], regione: 'Sardegna', dopo: /\bALGHERO\b/ },
];

/** Dopo queste parole il nome di una città è quello del suo aeroporto. «C.A.» e «CAAV»: centro aeroportuale di ENAV; «GH»: servizi a terra. */
const CONTESTO = /\b(?:APT|AEROPORT[OI]|AEROPORTUAL[EI]|SCAL[OI]|HANDLING|GH|CAAV|C\.?A\.?)(?=[\s,(])/;
/** I centri che guidano gli aerei in quota (ACC) e i loro radar servono un pezzo d'Italia, non l'aeroporto della loro città. */
const CENTRI_DI_AREA = /\b(?:ACC|CTA|CRT|SETTEPANI)\b/;
/**
 * Lo sciopero è più largo dell'aeroporto nominato: «aeroporti di Napoli e altri», «vigilanza della Calabria, compresi gli addetti
 * agli aeroporti di …», «aziende associate ad Assaeroporti, … e vettori dell'aeroporto di Fiumicino».
 */
const PIU_LARGO = /\b(?:ALTR[IE]|TUTT[IE]|VARI|DIVERSI|COMPRES[IEAO]|INCLUS[IEAO]|ECC|ETC|ASSAEROPORTI|ASSOHANDLERS)\b/;

/**
 * Gli aeroporti nominati nella categoria ufficiale, nell'ordine dell'elenco. Vuoto se non è uno sciopero del settore aereo, se
 * il testo non ne nomina o se riguarda un centro di controllo d'area.
 */
export function aeroportiNominati(categoria, settore) {
  if (settore !== 'aerei') return [];
  const t = String(categoria ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (CENTRI_DI_AREA.test(t)) return [];
  const m = CONTESTO.exec(t);
  const coda = m ? t.slice(m.index + m[0].length) : '';
  return AEROPORTI.filter((a) => (a.sempre && a.sempre.test(t)) || (a.dopo && a.dopo.test(coda)));
}

/** Tutto il settore («LAVORATORI COMPARTO AEREO, AEROPORTUALE E INDOTTO», «PERSONALE AZIENDE TRASPORTO AEREO»), non una parte. */
const TUTTO_IL_SETTORE = /\b(?:COMPARTO|TRASPORTO) AEREO\b/;
const UNA_PARTE = /\bSOCC?\b|HANDL|\bREGION[EI]\b|\bGRUPPO\b|\bCOMPAGNI[AE]\b|\bPILOTI\b|\bASSISTENTI DI VOLO\b|\bNAVIGANT[EI]\b/;
/** ENAV intera guida gli aerei in tutti gli aeroporti; con un centro o una funzione accanto è solo una parte. */
const TUTTA_ENAV = /^PERSONALE (?:NON DIRIGENTE )?SOC\.? ?ENAV$/;

/**
 * Uno sciopero aereo di tutta Italia ferma davvero tutti gli aerei? Il Ministero scrive «Italia» anche per una compagnia sola
 * («PILOTI SOC. EASYJET»), per i servizi a terra, per un centro di controllo («ENAV ACC PADOVA») o per qualche aeroporto
 * («AEROPORTI DI ROMA FIUMICINO E MILANO LINATE»). Vale solo quello che il testo dice chiaramente: nel dubbio, no.
 */
export function fermaTuttiGliAerei(categoria) {
  const t = String(categoria ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  return TUTTA_ENAV.test(t) || (TUTTO_IL_SETTORE.test(t) && !UNA_PARTE.test(t) && !aeroportiNominati(t, 'aerei').length);
}

/** Chi negli aeroporti lavora con le merci: parole e società scritte così nei testi veri, da un elenco chiuso. */
const LAVORO_MERCI = /\b(?:CARICO E SCARICO|SCARICO E CARICO|MAGAZZINO) MERCI\b|\bSOC\.? (?:POSTE AIR|SAVE) CARGO\b/;
/** Accanto alle merci c'è anche altro: allora lo sciopero può toccare chi vola. */
const NON_SOLO_MERCI = /\b(?:BAGAGLI|PASSEGGERI|VIAGGIATORI|COMPAGNI[AE]|SOCC|ESCLUS[IEAO]|RAMPA|SCALO|VOLO)\b/;

/**
 * Lo sciopero aereo è solo di chi lavora con le merci («ADDETTO ALLO SCARICO E CARICO MERCI SOC. GDA HANDLING»)? Di norma non
 * ferma i passeggeri: si mostra come quelli del settore merci. Nel dubbio, no: resta uno sciopero degli aerei.
 */
export function soloMerci(categoria, settore) {
  const t = String(categoria ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  return settore === 'aerei' && LAVORO_MERCI.test(t) && !NON_SOLO_MERCI.test(t);
}

/** «Napoli», «Milano Linate e Malpensa», «Bari e Brindisi». */
function unisciNomi([a, b]) {
  if (!b) return a.nome;
  const citta = a.nome.split(' ')[0];
  return `${a.nome} e ${b.nome.startsWith(`${citta} `) ? b.nome.slice(citta.length + 1) : b.nome}`;
}

/**
 * L'aeroporto di uno sciopero aereo, se il testo ufficiale ne nomina uno, o due della stessa regione. Con tre o più, in
 * regioni diverse («personale di cabina con base a Fiumicino, Linate e Malpensa») o con parole che allargano lo sciopero, vale
 * la zona scritta dal Ministero.
 * citta: la provincia della città che servono, se è la stessa («Milano Linate e Malpensa»); null per «Bari e Brindisi».
 * @returns {{ nome: string, nomi: string[], citta: string|null, province: string[], regione: string } | null}
 */
export function aeroportoDi(categoria, settore) {
  const nominati = aeroportiNominati(categoria, settore);
  if (!nominati.length || nominati.length > 2 || PIU_LARGO.test(String(categoria).toUpperCase()) || nominati.some((a) => a.regione !== nominati[0].regione)) return null;
  const [citta] = nominati[0].province;
  return { nome: unisciNomi(nominati), nomi: nominati.map((a) => a.nome), citta: nominati.every((a) => a.province[0] === citta) ? citta : null, province: [...new Set(nominati.flatMap((a) => a.province))], regione: nominati[0].regione };
}

/** «all'aeroporto di Napoli», «agli aeroporti di Milano Linate e Malpensa». */
export const alAeroporto = (a) => `${a.nomi.length === 1 ? "all'aeroporto" : 'agli aeroporti'} di ${a.nome}`;
/** «aeroporto di Napoli», «aeroporti di Milano Linate e Malpensa». */
export const nomeAeroporto = (a) => `${a.nomi.length === 1 ? 'aeroporto' : 'aeroporti'} di ${a.nome}`;
