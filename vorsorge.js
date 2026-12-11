/* Finanzkompass – Altersvorsorge: Psychotherapeutenversorgungswerk (PVW), Deutsche Rentenversicherung (DRV), VBL.
 * Reine Rechenfunktionen ohne Oberfläche. Orientierungsrechnung – ersetzt keine Beratung.
 * PVW: Satzung ab 01.01.2026, § 29 (Rentenbausteine, Generationenfaktor, ÜF1), Leistungstabellen 4 und 3a.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Vorsorge = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // PVW-Leistungstabelle 4: Bemessungsfaktor in € je Beitragsquotient 1,000 nach Lebensalter am 31.12. des Beitragsjahres
  var PVW_BF = {
    25: 1524.68, 26: 1478.48, 27: 1447.68, 28: 1416.87, 29: 1386.07, 30: 1339.87, 31: 1309.07, 32: 1278.27, 33: 1247.46, 34: 1216.66,
    35: 1201.26, 36: 1170.46, 37: 1139.66, 38: 1108.86, 39: 1078.06, 40: 1062.66, 41: 1031.85, 42: 1016.45, 43: 985.65, 44: 970.25,
    45: 939.45, 46: 924.05, 47: 893.25, 48: 877.85, 49: 862.44, 50: 831.64, 51: 816.24, 52: 800.84, 53: 785.44, 54: 754.64,
    55: 739.24, 56: 723.84, 57: 723.84, 58: 708.44, 59: 693.04, 60: 677.64, 61: 662.23, 62: 646.83, 63: 631.43, 64: 616.03,
    65: 600.63, 66: 585.23, 67: 569.83, 68: 569.83, 69: 508.23, 70: 446.62
  };
  // PVW-Leistungstabelle 3a: Zuschlag in % je Monat Aufschub über das 62. Lebensjahr hinaus (Index = Monate)
  var PVW_ZUSCHLAG = [0, 0.39, 0.78, 1.17, 1.56, 1.96, 2.35, 2.74, 3.13, 3.52, 3.91, 4.3, 4.69, 5.09, 5.49, 5.89, 6.28, 6.68, 7.08, 7.48, 7.88,
    8.28, 8.68, 9.08, 9.47, 9.88, 10.29, 10.69, 11.1, 11.51, 11.92, 12.32, 12.73, 13.14, 13.55, 13.95, 14.36, 14.78, 15.19, 15.61, 16.03,
    16.45, 16.86, 17.28, 17.7, 18.11, 18.53, 18.95, 19.36, 19.79, 20.21, 20.64, 21.07, 21.5, 21.92, 22.35, 22.78, 23.2, 23.63, 24.06, 24.49,
    24.93, 25.37, 25.8, 26.24, 26.68, 27.12, 27.56, 27.99, 28.43, 28.87, 29.31, 29.75, 30.2, 30.65, 31.1, 31.55, 32, 32.45, 32.9, 33.35,
    33.8, 34.25, 34.7, 35.14, 35.6, 36.06, 36.53, 36.99, 37.45, 37.91, 38.37, 38.84, 39.3, 39.76, 40.22, 40.68];

  // GRV-Höchstbeitrag (Jahr) = BBG RV × 18,6 %; spätere Jahre wie das letzte bekannte
  var BBG_RV = { 2025: 96600, 2026: 101400, 2027: 106200 };
  function hoechstbeitrag(jahr) {
    var ks = Object.keys(BBG_RV).map(Number), y = Math.min(Math.max(jahr, ks[0]), ks[ks.length - 1]);
    return BBG_RV[y] * 0.186;
  }

  function datum(iso) { var p = String(iso || '').split('-'); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }
  // Beginn einer Altersrente: Erster des Monats nach Vollendung des Lebensjahres A (Vollendung = Tag vor dem Geburtstag)
  function rentenbeginn(geburt, A) {
    var g = datum(geburt), voll = new Date(g.getFullYear() + A, g.getMonth(), g.getDate() - 1);
    return new Date(voll.getFullYear(), voll.getMonth() + 1, 1);
  }
  function monateZwischen(a, b) { return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); }

  // Generationenfaktor: 1 − 0,0025 je ab 2023 angefangenem Kalenderjahr bis zum Renteneintritt, mindestens 0,85
  function pvwGF(jahr) { return jahr <= 2022 ? 1 : Math.max(0.85, 1 - 0.0025 * (jahr - 2022)); }
  function pvwZuschlag(monate) { return monate <= 0 ? 0 : PVW_ZUSCHLAG[Math.min(96, monate)] / 100; }

  /* PVW-Altersrente (Monat, nominal) bei Rentenbeginn mit A Jahren.
   * p: geburt, bisher62 (mtl. Anwartschaft zum 62. laut Bescheinigung), standJahr (letztes Beitragsjahr darin),
   *    quote (Beitragsquotient je Jahr, z. B. 0,1), mehrQuote (zusätzlich), uef1, ueberschuss (p. a. bis Rentenbeginn),
   *    nach62 (Beiträge bis zum Rentenbeginn weiterzahlen), heute (Jahr) */
  function pvw(p, A) {
    var gj = datum(p.geburt).getFullYear();
    var b62 = rentenbeginn(p.geburt, 62), bA = rentenbeginn(p.geburt, Math.max(62, A));
    var uef1 = p.uef1 || 1;
    // bisherige Anwartschaft in Rohbausteine zurückrechnen (Bescheinigung enthält GF und ÜF1 bei Rentenbeginn mit 62)
    var roh = p.bisher62 ? p.bisher62 * 12 / (pvwGF(b62.getFullYear()) * uef1) : 0;
    var ende = gj + Math.max(62, A) - 1;            // letztes Beitragsjahr: Lebensalter A−1 am 31.12.
    if (p.nach62 === false) ende = Math.min(ende, gj + 61);
    var q = Math.round(((p.quote || 0) + (p.mehrQuote || 0)) * 1000) / 1000;
    for (var y = (p.standJahr || p.heute - 1) + 1; y <= ende; y++) {
      var alter = Math.max(25, Math.min(70, y - gj));
      roh += q * PVW_BF[alter];
    }
    var gf = pvwGF(bA.getFullYear()), z = pvwZuschlag(monateZwischen(b62, bA));
    var ueb = Math.pow(1 + (p.ueberschuss || 0), Math.max(0, bA.getFullYear() - p.heute));
    return { monat: roh * gf * uef1 * ueb * (1 + z) / 12, beginn: bA, gf: gf, zuschlag: z };
  }

  /* DRV-Regelaltersrente (Monat, nominal). Frühestens mit 67 (vorzeitige Rente setzt 35 Jahre voraus),
   * bei späterem Beginn 0,5 % Zuschlag je Monat. Anpassung jeweils zum 1. Juli ab 2027. */
  function drv(p, A) {
    var regel = rentenbeginn(p.geburt, 67), start = A > 67 ? rentenbeginn(p.geburt, A) : regel;
    var zuschlag = 0.005 * Math.max(0, monateZwischen(regel, start));
    var n = Math.max(0, start.getFullYear() - 2026 - (start.getMonth() < 6 ? 1 : 0));
    var monat = (p.ep || 0) * (p.rentenwert || 42.52) * Math.pow(1 + (p.anpassung || 0), n) * (1 + zuschlag);
    return { monat: monat, beginn: start, zuschlag: zuschlag };
  }

  /* VBL-Betriebsrente: Versorgungspunkte × 4 € Messbetrag; beginnt mit der gesetzlichen Altersrente.
   * Ohne erfüllte Wartezeit (60 Umlagemonate) keine Rente. */
  function vbl(p, A, drvBeginn) {
    var monat = p.wartezeit === 'nein' ? 0 : (p.vp || 0) * 4;
    return { monat: monat, beginn: drvBeginn };
  }

  // Besteuerungsanteil für Basisrenten (DRV, PVW) nach Jahr des Rentenbeginns (§ 22 EStG, Wachstumschancengesetz)
  function besteuerungsanteil(jahr) { return Math.min(1, jahr < 2023 ? 0.825 : 0.825 + 0.005 * (jahr - 2023)); }

  /* Abzüge im Alter (Monat). Beträge real oder nominal – Sätze sind Prozentwerte.
   * kv: status 'kvdr' | 'freiwillig' | 'pkv', kv (allg. Satz, z. B. 14,6), zb (Zusatzbeitrag), pv (Pflege), pkv (Prämie/Monat),
   *     freibetrag (Versorgungsbezüge, Monat). */
  function kvpv(r, kv) {
    var sKV = (kv.kv || 0) / 100, sZB = (kv.zb || 0) / 100, sPV = (kv.pv || 0) / 100;
    var vers = r.pvw + r.vbl, kvBetrag = 0, pvBetrag = 0, zuschuss = 0;
    if (kv.status === 'pkv') {
      zuschuss = Math.min(r.drv * (sKV + sZB) / 2, (kv.pkv || 0) / 2);
      return { kv: kv.pkv || 0, pv: 0, zuschuss: zuschuss, gesamt: (kv.pkv || 0) - zuschuss };
    }
    // DRV-Rente: halber allgemeiner Satz + halber Zusatzbeitrag (Rest trägt die DRV), Pflege voll
    kvBetrag += r.drv * (sKV + sZB) / 2; pvBetrag += r.drv * sPV;
    // Versorgungsbezüge (PVW, VBL): voller Satz; in der KVdR Freigrenze für alle und Freibetrag (nur KV) für die VBL
    var fb = kv.freibetrag || 0;
    var frei = false;
    if (kv.status === 'kvdr' && vers > 0 && vers <= fb) frei = true; // unter der Freigrenze: beitragsfrei
    else {
      var kvBasis = kv.status === 'kvdr' ? r.pvw + Math.max(0, r.vbl - fb) : vers;
      kvBetrag += kvBasis * (sKV + sZB); pvBetrag += vers * sPV;
    }
    return { kv: kvBetrag, pv: pvBetrag, zuschuss: 0, gesamt: kvBetrag + pvBetrag, freigrenze: frei };
  }

  /* Einkommensteuer im Alter (Monat), in heutigem Geld mit dem Tarif 2026 (der Tarif wird mit der Inflation fortgeschrieben).
   * r: Renten/Monat; beginn: {drv, pvw} Jahre; abzug: KV/PV/Monat; S: Steuer-Modul; kist: Satz */
  function steuer(r, jahre, abzug, S, kist) {
    if (!S) return { est: 0, soli: 0, kist: 0, gesamt: 0 };
    var einkuenfte = 12 * (r.drv * besteuerungsanteil(jahre.drv) + r.pvw * besteuerungsanteil(jahre.pvw) + r.vbl);
    var zvE = Math.max(0, einkuenfte - (einkuenfte > 0 ? 102 : 0) - 36 - 12 * abzug);
    var est = S.tarif2026(zvE), soli = S.soli(est, false, S.parameter(2026, 0)), ks = est * (kist || 0);
    return { zvE: zvE, est: est / 12, soli: soli / 12, kist: ks / 12, gesamt: (est + soli + ks) / 12 };
  }

  /* Gesamtrechnung für Rentenbeginn mit A Jahren (PVW). DRV und VBL beginnen mit max(A, 67).
   * e: { geburt, heute (Date), inflation, pvw:{…}, drv:{…}, vbl:{…}, kv:{…}, kist, S }. Ergebnisse in heutiger Kaufkraft. */
  function rechne(e, A) {
    var heute = e.heute || new Date(), hj = heute.getFullYear();
    var P = pvw(Object.assign({ geburt: e.geburt, heute: hj }, e.pvw), A);
    var R = drv(Object.assign({ geburt: e.geburt }, e.drv), A);
    var V = vbl(e.vbl || {}, A, R.beginn);
    // Alles in heutiger Kaufkraft rechnen (Steuer mit dem Tarif 2026, der mit der Inflation fortgeschrieben wird);
    // für die nominale Anzeige liefert jede Phase ihren Umrechnungsfaktor.
    var defl = function (d) { var j = (d - heute) / (365.25 * 864e5); return 1 / Math.pow(1 + (e.inflation || 0), Math.max(0, j)); };
    var brutto = { pvw: P.monat * defl(P.beginn), drv: R.monat * defl(R.beginn), vbl: V.monat * defl(V.beginn) };
    var phase = function (mitGesetzlich) {
      var ab = mitGesetzlich ? R.beginn : P.beginn;
      var r = { pvw: brutto.pvw, drv: mitGesetzlich ? brutto.drv : 0, vbl: mitGesetzlich ? brutto.vbl : 0 };
      var k = kvpv(r, e.kv || {}), st = steuer(r, { drv: R.beginn.getFullYear(), pvw: P.beginn.getFullYear() }, k.gesamt, e.S, e.kist);
      var b = r.pvw + r.drv + r.vbl;
      return { ab: ab, renten: r, brutto: b, kvpv: k.gesamt, freigrenze: !!k.freigrenze, steuer: st.gesamt, netto: b - k.gesamt - st.gesamt, faktorNominal: 1 / defl(ab) };
    };
    var voll = phase(true), frueh = P.beginn < R.beginn ? phase(false) : null;
    return { A: A, pvw: P, drv: R, vbl: V, brutto: brutto, voll: voll, frueh: frueh };
  }

  return {
    PVW_BF: PVW_BF, PVW_ZUSCHLAG: PVW_ZUSCHLAG, hoechstbeitrag: hoechstbeitrag, rentenbeginn: rentenbeginn,
    pvwGF: pvwGF, pvwZuschlag: pvwZuschlag, pvw: pvw, drv: drv, vbl: vbl, kvpv: kvpv, steuer: steuer,
    besteuerungsanteil: besteuerungsanteil, rechne: rechne
  };
});
