/* Tests für heute.js – ausschließlich erfundene Daten. Aufruf: node tests/heute.test.js */
var H = require('../heute.js'), ok = 0, fehler = 0;
function ist(name, a, b) { var A = JSON.stringify(a), B = JSON.stringify(b); if (A === B) ok++; else { fehler++; console.log('FEHLER', name, A, 'statt', B); } }
function nahe(name, a, b, t) { if (Math.abs(a - b) <= (t || 0.01)) ok++; else { fehler++; console.log('FEHLER', name, a, 'statt', b); } }

ist('Quartal', H.quartal('2027-03-31'), '2027-Q1'); ist('Quartal+', H.quartalPlus('2026-Q4', 1), '2027-Q1'); ist('Quartal-', H.quartalPlus('2027-Q1', -2), '2026-Q3');
ist('von', H.quartalVon('2027-Q2'), '2027-04-01'); ist('bis', H.quartalBis('2027-Q1'), '2027-03-31'); ist('bis Q4', H.quartalBis('2026-Q4'), '2026-12-31');

// Steuer: 12 Raten zu 1.000, vier Termine zu 2.500, Nachzahlung 1.000 → bleibt 1.000
var T = ['03', '06', '09', '12'].map(function (m) { return { am: '2027-' + m + '-10', betrag: 2500 }; });
var s = H.steuerVorschau({ stand: 0, standAm: '2026-12-20', rate: 1000, termine: T, ohneTermin: [{ betrag: 1000 }], heute: '2026-12-22' });
ist('Raten', s.raten, 12); nahe('Ende', s.ende, 1000); ist('reicht', s.reicht, true); nahe('nächster vorhanden', s.naechster.vorhanden, 3000); nahe('fällig', s.faellig, 11000);
s = H.steuerVorschau({ stand: 0, standAm: '2026-12-20', rate: 800, termine: T, ohneTermin: [{ betrag: 1000 }], heute: '2026-12-22' });
ist('reicht nicht', s.reicht, false); nahe('fehlt je Monat (Ende: 11000−9600=1400/12)', s.fehltMonat, 116.67, 0.01);
s = H.steuerVorschau({ stand: 0, standAm: '2026-12-20', rate: 700, termine: T, ohneTermin: [], heute: '2026-12-22' });
ist('Engpass beim ersten Termin', s.fehltAm, '2027-03-10');
s = H.steuerVorschau({ stand: 5000, standAm: '2027-01-02', rate: 1000, termine: T, ohneTermin: [], heute: '2027-03-20' });
nahe('fortgeschriebener Stand (5000+3×1000−2500)', s.jetzt, 5500);

// Abweichungen
function strom(kat, gr, name, betraege, o) { return Object.assign({ kat: kat, gruppe: gr, name: name, art: '', schritt: 1, erwartet: null, letzterBetrag: betraege[betraege.length - 1], ereignisse: betraege.map(function (b, i) { return { datum: H.plusTage('2026-01-05', i * 30), betrag: b }; }) }, o || {}); }
function lauf(o) {
  return H.abweichungen(Object.assign({ buchungen: [], stroeme: [], ref: '2026-07-10', von: '2026-06-01', prozent: 0.25, euro: 50, gross: 200, monate: [],
    gruppe: function (k) { return { strom: 'praxis_aus', privat: 'praxis_ein', st: 'steuer', miete: 'praxis_aus' }[k] || null; }, partner: function (b) { return b.gegenpartei; }, schluessel: function (n) { return n.toLowerCase(); },
    passt: function (a, b) { return a === b; }, eigeneRechnung: function (b) { return /rechnung/i.test(b.text || ''); } }, o));
}
ist('ruhig', lauf({ stroeme: [strom('strom', 'praxis_aus', 'A', [-40, -40, -40, -40, -40, -40])] }).length, 0);
var a = lauf({ stroeme: [strom('strom', 'praxis_aus', 'A', [-40, -40, -40, -40, -40, -180])] });
ist('Betrag höher', [a.length, a[0].art, a[0].sonst, a[0].gut], [1, 'betrag', -40, false]);
ist('klein bleibt still', lauf({ stroeme: [strom('strom', 'praxis_aus', 'A', [-40, -40, -40, -40, -40, -60])] }).length, 0);
ist('unter 25 % bleibt still', lauf({ stroeme: [strom('miete', 'praxis_aus', 'A', [-1000, -1000, -1000, -1000, -1000, -1200])] }).length, 0);
ist('schwankende Reihe bleibt still', lauf({ stroeme: [strom('strom', 'praxis_aus', 'A', [-40, -300, -90, -500, -20, -900])] }).length, 0);
a = lauf({ stroeme: [strom('miete', 'praxis_ein', 'B', [500, 500, 500, 500, 500], { erwartet: '2026-07-01' })] });
ist('Zahlung fehlt', [a.length, a[0].art, a[0].wirkung], [1, 'fehlt', 500]);
ist('noch in der Frist', lauf({ stroeme: [strom('miete', 'praxis_ein', 'B', [500, 500, 500, 500, 500], { erwartet: '2026-07-05' })] }).length, 0);
var alt = [{ datum: '2026-01-02', betrag: -10, gegenpartei: 'Alt', kat: 'strom' }];
a = lauf({ buchungen: alt.concat([{ datum: '2026-06-10', betrag: -250, gegenpartei: 'Neu', kat: '' }, { datum: '2026-06-11', betrag: -90, gegenpartei: 'Klein', kat: '' }, { datum: '2026-06-12', betrag: 75, gegenpartei: 'Fremd', kat: '' }, { datum: '2026-06-12', betrag: 80, gegenpartei: 'Kunde', text: 'Rechnung 1', kat: '' }, { datum: '2026-06-12', betrag: -900, gegenpartei: 'Amt', kat: 'st' }, { datum: '2026-06-13', betrag: -900, gegenpartei: 'Alt', kat: 'strom' }]) });
ist('unbekannt', a.map(function (x) { return x.art + ':' + x.name; }), ['ausgabe:Neu', 'einzahlung:Fremd']);
var M = function (n, w) { return { monat: '2026-0' + n, praxis: w, vorsorge: 0, kats: { strom: w } }; };
a = lauf({ monate: [M(1, 1000), M(2, 1000), M(3, 1000), M(4, 1400)] }); ist('Monat teurer', [a.length, a[0].art, a[0].wirkung], [1, 'monat', 400]);
ist('Monat normal', lauf({ monate: [M(1, 1000), M(2, 1000), M(3, 1000), M(4, 1200)] }).length, 0);

// To-dos
ist('Datum', H.todoLesen('31.03. Antrag abschicken', '2026-12-22'), { text: 'Antrag abschicken', faellig: '2027-03-31' });
ist('Datum mit Jahr', H.todoLesen('- bis 7.1.27: Auftrag ändern', '2026-12-22'), { text: 'Auftrag ändern', faellig: '2027-01-07' });
ist('ohne Datum', H.todoLesen('3.000 € prüfen', '2026-12-22'), { text: '3.000 € prüfen', faellig: '' });
ist('kein echtes Datum', H.todoLesen('31.02. xyz', '2026-12-22').faellig, '');
// Daueraufträge (erfunden)
var G = { id: 'g', name: 'Gehalt', betrag: 1000, ab: '2027-01-07', monate: 1, kat: 'entnahme', folgeAb: '2027-02-07', folgeBetrag: 1500 };
var MI = { id: 'm', name: 'Miete', betrag: 800, ab: '2026-12-31', monate: 1, kat: 'miete' };
ist('Termine mit Änderung', H.dauerTermine(G, '2027-01-01', '2027-03-31').map(function (x) { return x.am + ':' + x.betrag; }), ['2027-01-07:1000', '2027-02-07:1500', '2027-03-07:1500']);
ist('Monatsende', H.dauerTermine(MI, '2027-01-01', '2027-03-31').map(function (x) { return x.am; }), ['2027-01-31', '2027-02-28', '2027-03-31']);
ist('vierteljährlich', H.dauerTermine(Object.assign({}, MI, { monate: 3 }), '2027-01-01', '2027-07-31').length, 2);
ist('Änderung', H.dauerAenderung(G), { nach: '2027-01-07', ab: '2027-02-07', faellig: '2027-01-31', betrag: 1500 });
var bu = function (id, d, b, k) { return { id: id, datum: d, betrag: b, kat: k }; };
var pr = function (l, ref) { return H.dauerPruefen({ auftraege: [G, MI], buchungen: l, von: '2026-12-01', ref: ref }).map(function (x) { return x.art + ':' + x.name + ':' + x.wirkung; }); };
ist('ausgeführt, durch Feiertag verschoben', pr([bu(1, '2027-01-04', -800, 'miete'), bu(2, '2027-01-07', -1000, 'entnahme')], '2027-01-20'), []);
ist('fehlt', pr([bu(2, '2027-01-07', -1000, 'entnahme')], '2027-01-20'), ['dauer-fehlt:Miete:800']);
ist('Frist läuft noch', pr([bu(1, '2027-01-04', -800, 'miete')], '2027-01-10'), []);
ist('alter Betrag nach Änderung', pr([bu(1, '2027-01-04', -800, 'miete'), bu(2, '2027-01-07', -1000, 'entnahme'), bu(3, '2027-01-29', -800, 'miete'), bu(4, '2027-02-08', -1000, 'entnahme')], '2027-02-20'), ['dauer-betrag:Gehalt:500']);
ist('Kategorie aus Auftrag', [H.dauerKat([G, MI], bu(1, '2027-01-08', -1000)), H.dauerKat([G, MI], bu(1, '2027-01-20', -1000)), H.dauerKat([G, MI], bu(1, '2027-01-08', 1000))], ['entnahme', '', '']);
var kv = H.kontoVorschau({ stand: 2000, standAm: '2026-12-20', heute: '2026-12-22', bis: '2027-01-31', posten: [{ am: '2026-12-21', betrag: -100 }, { am: '2026-12-31', betrag: -800 }, { am: '2027-01-02', betrag: 3000 }, { am: '2027-01-07', betrag: -1000 }, { am: '2026-12-19', betrag: -999 }, { am: '2027-02-05', betrag: -999 }] });
ist('Vorschau', [kv.jetzt, kv.tief, kv.ende], [1900, { am: '2026-12-31', saldo: 1100 }, 3100]);
ist('Zeile lesen', H.dauerLesen('07.01. Gehalt 1.100 €, ab 07.02. 1.300 €', '2026-12-23'), { folgeAb: '2027-02-07', folgeBetrag: 1300, betrag: 1100, name: 'Gehalt', ab: '2027-01-07' });
ist('Zeile mit Cent', H.dauerLesen('28.12. Praxis Miete 1.234,56', '2026-12-23'), { folgeAb: '', folgeBetrag: 0, betrag: 1234.56, name: 'Praxis Miete', ab: '2026-12-28' });
ist('ohne Betrag', H.dauerLesen('28.12. Miete', '2026-12-23'), null);
ist('ohne Datum', H.dauerLesen('Miete 500 €', '2026-12-23'), null);
console.log(ok + ' Prüfungen bestanden' + (fehler ? ', ' + fehler + ' Fehler' : ''));
process.exit(fehler ? 1 : 0);
