// Il campo «Ora» di «Posso partire?»: un elenco a quarti d'ora al posto dell'orologio del telefono.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { vociOra, oraDaScegliere } from '../src/js/ui-viaggio.mjs';

test('per un altro giorno: tutta la giornata, un quarto d\'ora alla volta', () => {
  const v = vociOra({ perOggi: false });
  assert.equal(v.length, 96);
  assert.equal(v[0], '00:00');
  assert.equal(v[33], '08:15');
  assert.equal(v.at(-1), '23:45');
  assert.ok(!v.includes('adesso'));
});

test('per oggi: «Adesso» in cima, poi solo gli orari che devono ancora venire', () => {
  const v = vociOra({ perOggi: true, adesso: 10 * 60 + 37 });
  assert.deepEqual(v.slice(0, 3), ['adesso', '10:45', '11:00']);
  assert.equal(v.at(-1), '23:45');
  assert.deepEqual(vociOra({ perOggi: true, adesso: 10 * 60 + 45 }).slice(0, 2), ['adesso', '11:00'], 'alle 10:45 «Adesso» è già 10:45');
  assert.deepEqual(vociOra({ perOggi: true, adesso: 23 * 60 + 50 }), ['adesso'], 'a fine giornata resta solo «Adesso»');
});

test('un orario da un link condiviso entra al suo posto; quelli non validi no', () => {
  const v = vociOra({ perOggi: false, extra: '10:37' });
  assert.equal(v.length, 97);
  assert.deepEqual(v.slice(v.indexOf('10:30'), v.indexOf('10:30') + 3), ['10:30', '10:37', '10:45']);
  assert.deepEqual(vociOra({ perOggi: true, adesso: 600, extra: '08:00' }).slice(0, 3), ['adesso', '08:00', '10:15'], 'oggi: anche un orario già passato, se lo si era scelto');
  assert.equal(vociOra({ perOggi: false, extra: '25:00' }).length, 96);
  assert.equal(vociOra({ perOggi: false, extra: '8:00' }).length, 96);
});

test('cambiando giorno: l\'orario scelto resta, «Adesso» diventa il quarto d\'ora successivo', () => {
  const tutto = vociOra({ perOggi: false });
  assert.equal(oraDaScegliere(tutto, '18:30', 600), '18:30');
  assert.equal(oraDaScegliere(tutto, 'adesso', 10 * 60 + 37), '10:45');
  assert.equal(oraDaScegliere(tutto, 'adesso', 10 * 60 + 45), '10:45');
  assert.equal(oraDaScegliere(tutto, 'adesso', 23 * 60 + 50), '23:45');
  assert.equal(oraDaScegliere(tutto, 'qualcosa', 600), '08:00');
  const oggi = vociOra({ perOggi: true, adesso: 600 });
  assert.equal(oraDaScegliere(oggi, '08:00', 600), 'adesso', 'un orario passato di oggi non c\'è: si torna ad «Adesso»');
  assert.equal(oraDaScegliere(oggi, '18:00', 600), '18:00');
});

test('niente replaceChildren diretto: null e false finirebbero sulla pagina come testo («null» sotto l\'esito)', () => {
  const cartella = new URL('../src/js/', import.meta.url);
  for (const f of readdirSync(cartella)) {
    if (!f.endsWith('.mjs') || f === 'dom.mjs') continue;
    const t = readFileSync(new URL(f, cartella), 'utf8');
    assert.ok(!t.includes('.replaceChildren('), `${f}: usare sostituisci() di dom.mjs`);
  }
});
