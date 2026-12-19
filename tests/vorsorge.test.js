// Prüffälle für die Altersvorsorge-Rechnung (vorsorge.js). Aufruf: node tests/vorsorge.test.js
// Nur allgemeine Regeln aus PVW-Satzung und Rentenrecht, keine persönlichen Daten.
'use strict';
var V = require('../vorsorge.js'), S = require('../steuer.js');
var fehler = 0, n = 0;
function gleich(name, ist, soll, tol) {
  n++; tol = tol === undefined ? 0.005 : tol;
  if (Math.abs(ist - soll) > tol) { fehler++; console.log('✗ ' + name + ': ' + ist + ' statt ' + soll); } else console.log('✓ ' + name);
}
function wahr(name, b) { n++; if (!b) { fehler++; console.log('✗ ' + name); } else console.log('✓ ' + name); }

// Rentenbeginn: Erster des Monats nach Vollendung des Lebensjahres
var b = V.rentenbeginn('1980-06-10', 67);
wahr('Rentenbeginn 67 bei Geburt 10.6.1980 = 1.7.2047', b.getFullYear() === 2047 && b.getMonth() === 6 && b.getDate() === 1);
var b1 = V.rentenbeginn('1980-06-01', 62);
wahr('Geburt am 1.: Beginn am 1. des Geburtsmonats', b1.getFullYear() === 2042 && b1.getMonth() === 5);

// PVW-Generationenfaktor (Satzung § 29 Abs. 3)
gleich('GF Eintritt 2022', V.pvwGF(2022), 1);
gleich('GF Eintritt 2023', V.pvwGF(2023), 0.9975, 1e-9);
gleich('GF Eintritt 2051', V.pvwGF(2051), 0.9275, 1e-9);
gleich('GF Mindestwert 0,85', V.pvwGF(2100), 0.85, 1e-9);
// Tabellen
gleich('Tabelle 4: Alter 36', V.PVW_BF[36], 1170.46);
gleich('Tabelle 4: Alter 67', V.PVW_BF[67], 569.83);
gleich('Tabelle 3a: 60 Monate', V.pvwZuschlag(60), 0.2449, 1e-9);
gleich('Tabelle 3a: 96 Monate', V.pvwZuschlag(96), 0.4068, 1e-9);
wahr('Tabelle 3a vollständig und steigend', V.PVW_ZUSCHLAG.length === 97 && V.PVW_ZUSCHLAG.every(function (x, i, a) { return !i || x > a[i - 1]; }));

// PVW-Rente: ein einziger Baustein, Rente mit 62 ohne Überschuss
var p = { geburt: '1980-06-10', heute: 2026, bisher62: 0, standJahr: 2025, quote: 0.1, uef1: 1, ueberschuss: 0, nach62: false };
var r62 = V.pvw(p, 62), roh = 0;
for (var y = 2026; y <= 2041; y++) roh += 0.1 * V.PVW_BF[y - 1980];
roh += 0.05 * V.PVW_BF[62];   // Januar–Juni 2042 bis zum Monat vor Rentenbeginn (1.7.2042)
gleich('PVW mit 62 = Bausteine × GF / 12', r62.monat, roh * V.pvwGF(2042) / 12, 0.01);
var r67 = V.pvw(p, 67);
gleich('PVW mit 67 ohne Weiterzahlung: nur Zuschlag + GF', r67.monat, roh * V.pvwGF(2047) * 1.2449 / 12, 0.01);
wahr('Weiterzahlen nach 62 erhöht die Rente', V.pvw(Object.assign({}, p, { nach62: true }), 67).monat > r67.monat);
gleich('Überschuss 0,5 % p. a. bis Rentenbeginn', V.pvw(Object.assign({}, p, { ueberschuss: 0.005 }), 62).monat, r62.monat * Math.pow(1.005, 2042 - 2026), 0.01);

// Satzung 2027: ermäßigter Beitrag nur in den ersten drei Jahren der Selbstständigkeit (+2 Jahre Übergang), danach mind. 5/10
var ps = Object.assign({}, p, { selbststaendigSeit: '2026-04', verlaengerung: false, quoteDanach: 0.5, nach62: 'weiter' });
gleich('Ermäßigt bis März 2029: Faktor im März 2029', V.pvwFaktorMonat(ps, 2029 * 12 + 2, 67), 0.1, 1e-12);
gleich('Ab April 2029 Regelpflichtbeitrag 5/10', V.pvwFaktorMonat(ps, 2029 * 12 + 3, 67), 0.5, 1e-12);
gleich('Beitragsquotient 2029 gemischt (3 × 1/10 + 9 × 5/10) / 12', V.pvwQuotientJahr(ps, 2029, 67), (0.3 + 4.5) / 12, 1e-12);
var pv = Object.assign({}, ps, { verlaengerung: true });
gleich('Mit Übergangsregel (§ 25 Abs. 5) ermäßigt bis März 2031', V.pvwFaktorMonat(pv, 2031 * 12 + 2, 67), 0.1, 1e-12);
gleich('… und 5/10 ab April 2031', V.pvwFaktorMonat(pv, 2031 * 12 + 3, 67), 0.5, 1e-12);
gleich('Faktor danach mindestens 5/10', V.pvwFaktorMonat(Object.assign({}, ps, { quoteDanach: 0.2 }), 2035 * 12, 67), 0.5, 1e-12);
wahr('Regelpflichtbeitrag erhöht die Rente gegenüber dauerhaft 1/10', V.pvw(ps, 62).monat > V.pvw(Object.assign({}, ps, { selbststaendigSeit: '' }), 62).monat * 2);
gleich('Ohne Beginn der Selbstständigkeit: Faktor durchgehend', V.pvwFaktorMonat(p, 2040 * 12, 67), 0.1, 1e-12);
gleich('Nach 62 ruhen: kein Beitrag', V.pvwFaktorMonat(Object.assign({}, ps, { nach62: 'ruhen' }), 2043 * 12, 67), 0, 1e-12);
gleich('Nach 62 ermäßigt: 1/10', V.pvwFaktorMonat(Object.assign({}, ps, { nach62: 'ermaessigt' }), 2043 * 12, 67), 0.1, 1e-12);
gleich('Nach 62 weiter: 5/10', V.pvwFaktorMonat(ps, 2043 * 12, 67), 0.5, 1e-12);
gleich('Ab Rentenbeginn kein Beitrag', V.pvwFaktorMonat(ps, 2042 * 12 + 6, 62), 0, 1e-12);
gleich('Beitrag 2027 in €: 5/10 × 106.200 × 18,6 % / 12', V.pvwBeitragMonat(Object.assign({}, ps, { selbststaendigSeit: '2020-01' }), 2027, 0, 67), 823.05, 0.01);

// ÜF1 aus der Hochrechnung der Anwartschaftsbescheinigung (synthetisch: Wert mit bekanntem ÜF1 erzeugen und zurückrechnen)
var pk = { geburt: '1985-03-20', heute: 2026, bisher62: 12.5, standJahr: 2025, quote: 0.2, uef1: 1.137, ueberschuss: 0, nach62: 'weiter' };
gleich('ÜF1 aus Hochrechnung zum 62. zurückgerechnet', V.pvwUef1AusHochrechnung(pk, V.pvw(pk, 62).monat), 1.137, 1e-9);
gleich('Mehrzahlung höchstens 1,5 × Jahres-Höchstbeitrag 2027', V.pvwMehrMax(2027), 1.5 * 106200 * 0.186, 0.01);

// DRV: Entgeltpunkte × Rentenwert, Zuschlag 0,5 %/Monat nach 67, Anpassung zum 1.7.
gleich('DRV ohne Anpassung', V.drv({ geburt: '1980-06-10', ep: 10, anpassung: 0 }, 67).monat, 425.2, 0.001);
gleich('DRV Aufschub 12 Monate +6 %', V.drv({ geburt: '1980-06-10', ep: 10, anpassung: 0 }, 68).monat, 425.2 * 1.06, 0.001);
gleich('DRV Beginn 1.7.2047: 21 Anpassungen', V.drv({ geburt: '1980-06-10', ep: 10, anpassung: 0.01 }, 67).monat, 425.2 * Math.pow(1.01, 21), 0.001);

// Besteuerungsanteil
gleich('Besteuerungsanteil 2023', V.besteuerungsanteil(2023), 0.825, 1e-9);
gleich('Besteuerungsanteil 2056', V.besteuerungsanteil(2056), 0.99, 1e-9);
gleich('Besteuerungsanteil 2058', V.besteuerungsanteil(2058), 1, 1e-9);

// KV/PV in der KVdR
var k = V.kvpv({ drv: 1000, pvw: 500, vbl: 300 }, { status: 'kvdr', kv: 14.6, zb: 2.9, pv: 3.6, freibetrag: 200 });
gleich('KVdR: KV', k.kv, 1000 * 0.175 / 2 + (500 + 100) * 0.175, 0.001);
gleich('KVdR: PV', k.pv, 1800 * 0.036, 0.001);
var k2 = V.kvpv({ drv: 1000, pvw: 150, vbl: 40 }, { status: 'kvdr', kv: 14.6, zb: 2.9, pv: 3.6, freibetrag: 200 });
wahr('Versorgungsbezüge unter der Freigrenze beitragsfrei', k2.freigrenze && Math.abs(k2.gesamt - 1000 * (0.0875 + 0.036)) < 0.001);
var k3 = V.kvpv({ drv: 1000, pvw: 0, vbl: 0 }, { status: 'pkv', kv: 14.6, zb: 2.9, pkv: 600 });
gleich('PKV: DRV-Zuschuss halber Satz', k3.gesamt, 600 - 87.5, 0.001);

// Steuer im Alter: kleine Renten bleiben steuerfrei
gleich('Steuerfrei unter dem Grundfreibetrag', V.steuer({ drv: 500, pvw: 300, vbl: 0 }, { drv: 2056, pvw: 2056 }, 80, S, 0.09).gesamt, 0);
wahr('Größere Renten werden besteuert', V.steuer({ drv: 1500, pvw: 1500, vbl: 300 }, { drv: 2056, pvw: 2056 }, 300, S, 0.09).gesamt > 100);

// Altersvorsorgedepot: Zulage 50 % bis 360 €, 25 % bis 1.800 €, Mindesteigenbeitrag 120 €
gleich('Zulage 100 € (unter Mindestbeitrag)', V.avZulage(100), 0);
gleich('Zulage 360 €', V.avZulage(360), 180);
gleich('Zulage 1.800 €', V.avZulage(1800), 540);
gleich('Zulage gedeckelt', V.avZulage(5000), 540);
wahr('Erstattung bei hohem Einkommen > 0', V.avErstattung(95000, 1800, S, 0.09) > 500);
gleich('Keine Erstattung ohne Einkommen', V.avErstattung(0, 1800, S, 0.09), 0);
wahr('Bei niedrigem Einkommen reicht die Zulage (keine Zusatzerstattung)', V.avErstattung(14000, 1800, S, 0) < 1);
// Entnahme: Kapital ist am Ende aufgebraucht
(function () {
  var C = 100000, r = 0.05, g = 0.02, nJ = 20, w = V.entnahme(C, r, g, nJ), k = C;
  for (var i = 0; i < nJ; i++) { k = k * (1 + r) - w * Math.pow(1 + g, i); }
  gleich('Wachsende Entnahme braucht das Kapital genau auf', k, 0, 0.01);
})();
// Depots: mehr Sparrate → mehr Entnahme; ohne Sparen nichts
(function () {
  var basis = { geburt: '1980-06-10', heute: new Date(2026, 11, 1), inflation: 0.02, kist: 0, S: S, zvE: 60000,
    etf: { start: 2027, rendite: 0.06, endalter: 90, basiszins: 0.025, frei: { kapital: 0, sparrate: 0, dynamik: 0, kosten: 0.002 }, av: { aktiv: 'nein' } } };
  var leer = V.depots(basis, 67);
  gleich('Ohne Sparen keine Entnahme', leer.frei.monatBrutto, 0);
  var b2 = JSON.parse(JSON.stringify(basis)); b2.heute = basis.heute; b2.S = S; b2.etf.frei.sparrate = 500;
  var b3 = JSON.parse(JSON.stringify(b2)); b3.heute = basis.heute; b3.S = S; b3.etf.frei.sparrate = 1000;
  var d2 = V.depots(b2, 67), d3 = V.depots(b3, 67);
  wahr('Doppelte Sparrate ≈ doppelte Entnahme', Math.abs(d3.frei.monatBrutto / d2.frei.monatBrutto - 2) < 0.05);
  wahr('Steuer auf Entnahmen kleiner als Entnahme', d2.frei.monatSteuer >= 0 && d2.frei.monatSteuer < d2.frei.monatBrutto * 0.3);
  var b4 = JSON.parse(JSON.stringify(basis)); b4.heute = basis.heute; b4.S = S; b4.etf.av = { aktiv: 'ja', eigen: 1800, kosten: 0.005, reinvest: 'nein' };
  var d4 = V.depots(b4, 67);
  wahr('Altersvorsorgedepot: Auszahlung ab 67, Kapital > Summe der Eigenbeiträge real', d4.av.alter === 67 && d4.av.kapital > 1800 * 20);
  wahr('Altersvorsorgedepot frühestens mit 65', V.depots(b4, 62).av.alter === 65);
})();

// Eigenkapital (Geldmarkt-ETF)
(function () {
  var o = { heute: new Date(2026, 11, 1), inflation: 0.02, kist: 0, S: S };
  var k = { kaufjahr: 2032, kaufpreis: 400000, preissteigerung: 0.02, grest: 0.05, notar: 0.015, makler: 0, ekQuote: 0.2,
    kapital: 0, notgroschen: 0, sparrate: 0, dynamik: 0, rendite: 0, spb: 1000, weiteres: 0, zins: 0.04, tilgung: 0.02 };
  var r = V.eigenkapital(k, o);
  gleich('Ziel = Nebenkosten + 20 % (heutiges Geld, Preise wie Inflation)', r.ziel, 400000 * 0.065 + 80000, 0.01);
  gleich('Ohne Sparen kein Eigenkapital', r.ek, 0, 0.01);
  gleich('Darlehen = Kaufpreis + Nebenkosten', r.darlehen, 400000 * 1.065, 0.01);
  gleich('Rate = Darlehen × 6 % / 12 (nominal)', r.rateMonatNominal, r.darlehenNominal * 0.06 / 12, 0.01);
  var r2 = V.eigenkapital(Object.assign({}, k, { sparrate: 1000 }), o);
  gleich('Ohne Zins: 5 Jahre × 12.000 € eingezahlt', r2.ekNominal, 60000, 0.01);
  var r3 = V.eigenkapital(Object.assign({}, k, { sparrate: 1000, rendite: 0.03, spb: 0 }), o);
  wahr('Mit Zins mehr als eingezahlt, Steuer > 0', r3.ekNominal > 60000 && r3.steuer > 0);
  wahr('Nötige Sparrate erreicht das Ziel', (function () { var t = V.eigenkapital(Object.assign({}, k, { sparrate: r2.noetigeSparrate }), o); return Math.abs(t.ekNominal - t.zielNominal) < 5; })());
  wahr('Zieljahr liegt nach dem Kaufjahr, wenn das Geld nicht reicht', r2.zielJahr > 2032);
  var r4 = V.eigenkapital(Object.assign({}, k, { kapital: 50000, notgroschen: 20000 }), o);
  gleich('Notgroschen bleibt liegen', r4.ekNominal, 50000 - 20000 * Math.pow(1.02, 6), 0.01);
})();

// 1.19: Monatsraten und Einmalzahlungen im Eigenkapital-Rechner
(function () {
  var o = { heute: new Date(2026, 11, 1), inflation: 0.02, kist: 0, S: S, _intern: true };
  var k = { kaufjahr: 2032, kaufpreis: 400000, preissteigerung: 0.02, grest: 0.05, notar: 0.015, makler: 0, ekQuote: 0.2,
    kapital: 10000, notgroschen: 0, sparrate: 800, dynamik: 0.01, rendite: 0.023, spb: 1000, weiteres: 0, zins: 0.04, tilgung: 0.02 };
  var raten = {};
  for (var y = 2027; y < 2032; y++) for (var m = 0; m < 12; m++) raten[y * 12 + m] = 800 * Math.pow(1.01, y - 2027);
  var a = V.eigenkapital(k, o), b = V.eigenkapital(Object.assign({}, k, { raten: raten }), o);
  gleich('Monatsraten = feste Sparrate mit Dynamik', b.ekNominal, a.ekNominal, 0.01);
  var c = V.eigenkapital(Object.assign({}, k, { rendite: 0, einmal: [{ m: 2027 * 12 + 3, betrag: 41000 }] }), o);
  var d = V.eigenkapital(Object.assign({}, k, { rendite: 0 }), o);
  gleich('Einmalzahlung ohne Zins kommt voll an', c.ekNominal - d.ekNominal, 41000, 0.01);
  var e = V.eigenkapital(Object.assign({}, k, { einmal: [{ m: 2027 * 12 + 3, betrag: 41000 }] }), o);
  wahr('Einmalzahlung mit Zins bringt mehr als eingezahlt', e.ekNominal - a.ekNominal > 41000);
})();

console.log('\n' + (n - fehler) + ' von ' + n + ' Prüffällen bestanden');
process.exit(fehler ? 1 : 0);
