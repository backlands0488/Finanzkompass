// Prüffälle für den Rechenkern (steuer.js). Aufruf: node tests/steuer.test.js
// Enthält nur allgemeine Referenzwerte, keine persönlichen Daten.
'use strict';
var S = require('../steuer.js');
var fehler = 0, n = 0;
function gleich(name, ist, soll, tol) {
  n++; tol = tol === undefined ? 0.005 : tol;
  if (Math.abs(ist - soll) > tol) { fehler++; console.log('✗ ' + name + ': ' + ist + ' statt ' + soll); }
  else console.log('✓ ' + name);
}

// 1. Tarif 2026 nach § 32a Abs. 1 EStG, unabhängig abgeschrieben
function gesetz2026(zvE) {
  var x = Math.floor(zvE), est;
  if (x <= 12348) est = 0;
  else if (x <= 17799) { var y = (x - 12348) / 10000; est = (914.51 * y + 1400) * y; }
  else if (x <= 69878) { var z = (x - 17799) / 10000; est = (173.10 * z + 2397) * z + 1034.87; }
  else if (x <= 277825) est = 0.42 * x - 11135.63;
  else est = 0.45 * x - 19470.38;
  return Math.floor(est);
}
[0, 12348, 12349, 15000, 17799, 17800, 30000, 52500, 69878, 69879, 95085, 150000, 277825, 277826, 400000].forEach(function (z) {
  gleich('Tarif 2026 bei ' + z + ' €', S.tarif2026(z), gesetz2026(z), 0);
});
// Stetigkeit an den Zonengrenzen (Sprung höchstens 1 €)
[[12348, 12349], [17799, 17800], [69878, 69879], [277825, 277826]].forEach(function (g) {
  n++; var d = S.tarif2026(g[1]) - S.tarif2026(g[0]);
  if (d < 0 || d > 1) { fehler++; console.log('✗ Sprung bei ' + g[0] + ': ' + d); } else console.log('✓ stetig bei ' + g[0]);
});

// 2. Solidaritätszuschlag: Milderungszone 11,9 % über der Freigrenze 20.350 €
var p26 = S.parameter(2026, 0);
gleich('Soli unter Freigrenze', S.soli(20000, false, p26), 0);
// Referenz aus einem Vorauszahlungsbescheid 2026: ESt 28.467 € → Soli 966 €
gleich('Soli Milderungszone (Bescheid)', Math.round(S.soli(28467, false, p26)), 966, 0);
gleich('Soli voll 5,5 %', S.soli(60000, false, p26), 3300);
gleich('Soli Zusammenveranlagung doppelte Freigrenze', S.soli(40000, true, p26), 0);

// 3. Abgeltungsteuer mit 9 % Kirchensteuer: 25 % / 1,0225 × (1 + 5,5 % + 9 %)
gleich('Abgeltung inkl. Soli + 9 % KiSt', S.abgeltungSatz(0.09), 0.279951, 0.000001);
gleich('… mit 30 % Teilfreistellung', S.abgeltungSatz(0.09) * 0.7, 0.195966, 0.000001);
gleich('Abgeltung ohne KiSt', S.abgeltungSatz(0), 0.26375, 0.000001);

// 4. Parameter
gleich('Höchstbetrag Altersvorsorge 2026', p26.hoechstbetragAV, 30826, 0);
gleich('Höchstbetrag Altersvorsorge 2027', S.parameter(2027, 0.02).hoechstbetragAV, 32308, 0);
gleich('Grundfreibetrag 2026', p26.grundfreibetrag, 12348, 0);

// 5. Ohne Fortschreibung entspricht tarif() dem Tarif 2026
gleich('Tarif 2026 ohne Fortschreibung', S.tarif(100000, 2026, 0), S.tarif2026(100000), 0);

// 6. 2027 gilt der Tarif 2026 weiter (Steuerreform am 23.12.2026 nicht beschlossen), ab 2028 fortgeschrieben
gleich('Tarif 2027 = geltender Tarif', S.tarif(100000, 2027, 0.02), S.tarif2026(100000), 0);
gleich('Tarif 2028 um ein Jahr fortgeschrieben', S.tarif(102000, 2028, 0.02), Math.floor(1.02 * S.tarif2026(100000)), 1);
gleich('Höchstbetrag Altersvorsorge 2028', S.parameter(2028, 0.02).hoechstbetragAV, Math.round(32308 * 1.02), 0);

console.log('\n' + (n - fehler) + ' von ' + n + ' Prüffällen bestanden');
process.exit(fehler ? 1 : 0);
