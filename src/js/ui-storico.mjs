// Lo storico nel browser: toccando una colonna si leggono i suoi numeri, la casella filtra le aziende e, nella pagina di uno
// sciopero, l'anello di «voi siete qui» segue la data di oggi anche se la pagina è rimasta aperta o in memoria da ieri.
// Senza JavaScript restano la frase della colonna scelta, la tabella intera e l'anello del giorno di costruzione.
import { oggiRoma } from './date.mjs';

/** Le colonne di un grafico: puntare o toccare ne sceglie una, e la riga sotto dice i suoi numeri. */
export function avviaColonne(radice = document) {
  for (const lista of radice.querySelectorAll('[data-colonne]')) {
    const lettura = lista.parentElement.querySelector('.graf-lettura');
    if (!lettura) continue;
    const scegli = (ev) => {
      const li = ev.target.closest('li');
      if (!li || li.classList.contains('scelta')) return;
      lista.querySelector('.scelta')?.classList.remove('scelta');
      li.classList.add('scelta');
      lettura.textContent = li.querySelector('.nascosto').textContent;
    };
    lista.addEventListener('pointerover', scegli);
    lista.addEventListener('click', scegli);
  }
}

const chiave = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** «Cerca la tua azienda»: restano visibili le righe con quel nome. */
export function avviaCercaAziende() {
  const campo = document.getElementById('cerca-azienda');
  const tabella = document.getElementById('tabella-aziende');
  if (!campo || !tabella) return;
  const righe = [...tabella.querySelectorAll('tr[data-nome]')];
  const nomi = righe.map((r) => chiave(r.dataset.nome));
  const esito = document.getElementById('cerca-azienda-esito');
  const filtra = () => {
    const q = chiave(campo.value);
    let trovate = 0;
    righe.forEach((r, i) => { const si = !q || nomi[i].includes(q); r.hidden = !si; if (si) trovate += 1; });
    esito.textContent = q && !trovate ? 'Nessuna azienda con questo nome tra quelle con almeno 5 scioperi. Prova con la sigla, o guarda la pagina della tua città.' : '';
  };
  campo.addEventListener('input', filtra);
  if (campo.value) filtra();
}

/** L'anello sulla fermata di oggi, nella linea verso il giorno dello sciopero. */
export function avviaLineaVerso(oggi = oggiRoma()) {
  const sezione = document.getElementById('si-fara');
  if (!sezione) return;
  // Il giorno è arrivato e la pagina è vecchia: «si farà davvero?» non ha più senso.
  if (sezione.dataset.inizio <= oggi) { sezione.hidden = true; return; }
  const fermate = [...sezione.querySelectorAll('.rv:not(.rv-arrivo)')];
  let qui = 0;
  fermate.forEach((f, i) => { if (f.dataset.dal && f.dataset.dal <= oggi) qui = i; });
  fermate.forEach((f, i) => f.classList.toggle('qui', i === qui));
}

avviaColonne();
avviaCercaAziende();
avviaLineaVerso();
// La scheda lasciata aperta e ripresa un altro giorno (vedi tieniInPari in app.mjs).
document.addEventListener('dati-nuovi', () => avviaLineaVerso());
