/* Finanzkompass – Altersvorsorge: Psychotherapeutenversorgungswerk (PVW), Deutsche Rentenversicherung (DRV), VBL.
 * Reine Rechenfunktionen ohne Oberfläche. Orientierungsrechnung – ersetzt keine Beratung.
 * PVW: Satzung ab 01.01.2027 – § 36 (Rentenbausteine, Generationenfaktor, ÜF1), Leistungstabellen 4 und 3a;
 *      Beiträge nach §§ 21, 24, 25, 29: ermäßigt (1/10–4/10) nur in den ersten drei Jahren der Selbstständigkeit
 *      (Übergangsregel § 25 Abs. 5: auf Antrag zwei weitere Jahre), danach mindestens 5/10 (Regelpflichtbeitrag);
 *      ab der Regelaltersgrenze bis zum Rentenbeginn: weiterzahlen, ermäßigt (§ 25 Abs. 1 Nr. 10) oder ruhen (§ 29 Abs. 1 Nr. 4).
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

  // Monatsindex (Jahr × 12 + Monat 0–11) aus "JJJJ-MM" oder Date
  function midx(x) {
    if (x instanceof Date) return x.getFullYear() * 12 + x.getMonth();
    var m = String(x || '').match(/^(\d{4})-(\d{1,2})/);
    return m ? +m[1] * 12 + (+m[2] - 1) : null;
  }
  function nach62Modus(v) { return v === false || v === 'nein' || v === 'ruhen' ? 'ruhen' : v === 'ermaessigt' ? 'ermaessigt' : 'weiter'; }
  /* Beitragsplan: letzter Monat mit ermäßigtem Beitrag (§ 25 Abs. 1 Nr. 1, ggf. + 2 Jahre nach § 25 Abs. 5).
   * Ohne Beginn der Selbstständigkeit gilt der eingetragene Faktor durchgehend (wie bis Version 1.16). */
  function pvwErmEnde(p) {
    var s0 = midx(p.selbststaendigSeit);
    return s0 === null ? null : s0 + 36 + (p.verlaengerung ? 24 : 0) - 1;
  }
  // Faktor (Zehntel des Höchstbeitrags) im Monat i; Rentenbeginn mit A Jahren
  function pvwFaktorMonat(p, i, A) {
    var b62 = midx(rentenbeginn(p.geburt, 62)), bA = midx(rentenbeginn(p.geburt, Math.max(62, A)));
    if (i >= bA) return 0;
    var ende = pvwErmEnde(p), erm = p.quote || 0, danach = Math.max(0.5, p.quoteDanach || 0.5);
    var normal = ende === null || i <= ende ? erm : danach;
    if (i >= b62) {
      var mod = nach62Modus(p.nach62);
      if (mod === 'ruhen') return 0;
      if (mod === 'ermaessigt') return Math.min(normal, erm || 0.1);
    }
    return normal;
  }
  // Summe der Monatsfaktoren eines Kalenderjahres / 12 = Beitragsquotient ohne Mehrzahlung
  function pvwQuotientJahr(p, jahr, A) {
    var q = 0;
    for (var m = 0; m < 12; m++) q += pvwFaktorMonat(p, jahr * 12 + m, A);
    return q / 12;
  }
  // Pflichtbeitrag in € (nominal, Höchstbeitrag des Jahres; nach 2027 wie das letzte bekannte Jahr)
  function pvwBeitragMonat(p, jahr, monat, A) { return pvwFaktorMonat(p, jahr * 12 + monat, A) * hoechstbeitrag(jahr) / 12; }

  /* PVW-Altersrente (Monat, nominal) bei Rentenbeginn mit A Jahren.
   * p: geburt, bisher62 (mtl. Anwartschaft zum 62. laut Bescheinigung), standJahr (letztes Beitragsjahr darin),
   *    quote (Faktor des ermäßigten bzw. aktuellen Beitrags, z. B. 0,1), selbststaendigSeit ("JJJJ-MM"), verlaengerung (bool),
   *    quoteDanach (Faktor ab Ende der Ermäßigung, mind. 0,5), mehrQuote (zusätzlich je Jahr), uef1, ueberschuss (p. a.
   *    bis Rentenbeginn), nach62 ('weiter' | 'ermaessigt' | 'ruhen'; alt: true/false), heute (Jahr) */
  function pvw(p, A) {
    var gj = datum(p.geburt).getFullYear();
    var b62 = rentenbeginn(p.geburt, 62), bA = rentenbeginn(p.geburt, Math.max(62, A));
    var uef1 = p.uef1 || 1;
    // bisherige Anwartschaft in Rohbausteine zurückrechnen (Bescheinigung enthält GF und ÜF1 bei Rentenbeginn mit 62)
    var roh = p.bisher62 ? p.bisher62 * 12 / (pvwGF(b62.getFullYear()) * uef1) : 0;
    var letzt = midx(bA) - 1;                       // letzter Beitragsmonat
    var mehrBis = nach62Modus(p.nach62) === 'ruhen' ? Math.min(letzt, midx(b62) - 1) : letzt;
    var beitraege = [];
    for (var y = (p.standJahr || p.heute - 1) + 1; y * 12 <= letzt; y++) {
      var alter = y - gj;
      if (alter > 70) break;
      var qj = pvwQuotientJahr(p, y, A) + (y * 12 <= mehrBis ? (p.mehrQuote || 0) : 0);
      qj = Math.round(qj * 1000) / 1000;
      roh += qj * PVW_BF[Math.max(25, Math.min(70, alter))];
      beitraege.push({ jahr: y, quote: qj });
    }
    var gf = pvwGF(bA.getFullYear()), z = pvwZuschlag(monateZwischen(b62, bA));
    var ueb = Math.pow(1 + (p.ueberschuss || 0), Math.max(0, bA.getFullYear() - p.heute));
    var ende = pvwErmEnde(p);
    return { monat: roh * gf * uef1 * ueb * (1 + z) / 12, beginn: bA, gf: gf, zuschlag: z, beitraege: beitraege,
      ermEnde: ende === null ? null : new Date(Math.floor(ende / 12), ende % 12, 1) };
  }

  /* Überschussfaktor ÜF1 aus der Hochrechnung der Anwartschaftsbescheinigung zurückrechnen.
   * Die Bescheinigung rechnet mit dem aktuellen Beitragsquotienten bis zum 62. und ohne künftige Überschüsse:
   * wert62 = bisher62 + (Summe neue Bausteine) × GF × ÜF1 / 12  →  ÜF1 linear lösbar. */
  function pvwUef1AusHochrechnung(p, wert62) {
    var q = Object.assign({}, p, { uef1: 1, ueberschuss: 0, mehrQuote: 0, selbststaendigSeit: '', nach62: 'weiter' });
    var neu = pvw(q, 62).monat - (p.bisher62 || 0);
    return neu > 0 && wert62 > (p.bisher62 || 0) ? (wert62 - (p.bisher62 || 0)) / neu : null;
  }
  // Freiwillige Mehrzahlungen: höchstens das 1,5-fache des jährlichen Höchstbeitrags (§ 26 Abs. 2)
  function pvwMehrMax(jahr) { return 1.5 * hoechstbeitrag(jahr); }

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
    if (kv.status === 'freiwillig') {
      var kap = (r.av || 0) + (r.freiGewinn || 0);   // Altersvorsorgedepot voll, freies Depot nur der Gewinnanteil
      kvBetrag += kap * (Math.max(0, sKV - 0.006) + sZB); pvBetrag += kap * sPV;
    }
    return { kv: kvBetrag, pv: pvBetrag, zuschuss: 0, gesamt: kvBetrag + pvBetrag, freigrenze: frei };
  }

  /* Einkommensteuer im Alter (Monat), in heutigem Geld mit dem Tarif 2026 (der Tarif wird mit der Inflation fortgeschrieben).
   * r: Renten/Monat; beginn: {drv, pvw} Jahre; abzug: KV/PV/Monat; S: Steuer-Modul; kist: Satz */
  function steuer(r, jahre, abzug, S, kist) {
    if (!S) return { est: 0, soli: 0, kist: 0, gesamt: 0 };
    var einkuenfte = 12 * (r.drv * besteuerungsanteil(jahre.drv) + r.pvw * besteuerungsanteil(jahre.pvw) + r.vbl + (r.av || 0));
    var zvE = Math.max(0, einkuenfte - (einkuenfte > 0 ? 102 : 0) - 36 - 12 * abzug);
    var est = S.tarif2026(zvE), soli = S.soli(est, false, S.parameter(2026, 0)), ks = est * (kist || 0);
    return { zvE: zvE, est: est / 12, soli: soli / 12, kist: ks / 12, gesamt: (est + soli + ks) / 12 };
  }

  // ---------------------------------------------------------------- Depots: Altersvorsorgedepot und freies Aktien-ETF-Depot
  // Zulage zum Altersvorsorgedepot (Altersvorsorgereformgesetz, ab 2027): 50 % bis 360 €, 25 % bis 1.800 €, Mindesteigenbeitrag 120 €
  function avZulage(eigen) {
    if (eigen < 120) return 0;
    return 0.5 * Math.min(eigen, 360) + 0.25 * Math.max(0, Math.min(eigen, 1800) - 360);
  }
  /* Zusätzliche Steuererstattung über den Sonderausgabenabzug (Günstigerprüfung): Abzug bis 1.800 € + Zulage.
   * ESt-Ersparnis über der Zulage plus Ersparnis bei Soli und Kirchensteuer (dort wirkt der Abzug immer). */
  function avErstattung(zvE, eigen, S, kist) {
    if (!S || !zvE || eigen < 120) return 0;
    var z = avZulage(eigen), sa = Math.min(eigen, 1800) + z, p = S.parameter(2026, 0);
    var e1 = S.tarif2026(zvE), e2 = S.tarif2026(Math.max(0, zvE - sa));
    var dEst = e1 - e2, dSoli = S.soli(e1, false, p) - S.soli(e2, false, p), dKist = dEst * (kist || 0);
    return Math.max(0, dEst - z) + dSoli + dKist;
  }
  // Wachsende Rente (Inflation g) aus Kapital C über n Jahre bei Rendite r: erste Jahreszahlung
  function entnahme(C, r, g, n) {
    if (C <= 0 || n <= 0) return 0;
    if (Math.abs(r - g) < 1e-9) return C * (1 + r) / n;
    return C * (r - g) / (1 - Math.pow((1 + g) / (1 + r), n));
  }
  /* Simulation Jahr für Jahr (nominal), Ergebnis in heutiger Kaufkraft.
   * d: { start (Jahr), rendite, inflation, endalter, basiszins, kist,
   *      frei: { kapital, sparrate (Monat), dynamik, kosten }, av: { aktiv, eigen (Jahr), kosten, reinvest },
   *      zvE (heute, für die Erstattung), S } */
  function depots(e, A) {
    var d = e.etf, S = e.S, heute = e.heute || new Date(), hj = heute.getFullYear();
    var gj = datum(e.geburt).getFullYear(), Y0 = Math.max(d.start || hj, hj);
    var infl = e.inflation || 0, rend = d.rendite || 0, endalter = Math.max(85, d.endalter || 90);
    var abg = S ? S.abgeltungSatz(e.kist || 0) : 0.26375;
    var freiStart = gj + Math.max(62, A), avAlter = Math.min(70, Math.max(65, A)), avStart = gj + avAlter;
    var F = d.frei || {}, AV = d.av || {};
    var V = F.kapital || 0, einstand = V, vpSumme = 0, W = 0;
    var avAktiv = AV.aktiv !== false && AV.aktiv !== 'nein', eigen = avAktiv ? Math.min(AV.eigen || 0, 6840) : 0;
    var zulage = avAktiv ? avZulage(Math.min(eigen, 1800)) : 0, erst = avAktiv ? avErstattung(e.zvE, Math.min(eigen, 1800), S, e.kist) : 0;
    var nachzahlung = 0, steuerVP = 0, verlauf = [];
    for (var y = Y0; y < Math.max(freiStart, avStart); y++) {
      var alter = y - gj;
      if (y < freiStart) {
        var rate = 12 * (F.sparrate || 0) * Math.pow(1 + (F.dynamik || 0), y - Y0) + nachzahlung;
        var v0 = V + rate; einstand += rate;
        var v1 = v0 * (1 + rend - (F.kosten || 0));
        // Vorabpauschale (§ 18 InvStG): 70 % des Basiszinses, höchstens der Wertzuwachs; Teilfreistellung 30 %, Sparerpauschbetrag 1.000 €
        var vp = Math.min(v0 * (d.basiszins || 0) * 0.7, Math.max(0, v1 - v0));
        var spb = (d.spbBis && y < d.spbBis) ? (d.spbVor || 0) : 1000;   // vor dem Kauf nutzt der Geldmarkt-ETF den Pauschbetrag zuerst
        var st = Math.max(0, vp * 0.7 - spb) * abg;
        V = v1 - st; vpSumme += vp; steuerVP += st;
      }
      nachzahlung = 0;
      if (avAktiv && y < avStart && alter < 67) {
        W = (W + eigen + zulage) * (1 + rend - (AV.kosten || 0));
        if (AV.reinvest !== 'nein' && AV.reinvest !== false) nachzahlung = erst; // Erstattung kommt im Folgejahr, geht ins freie Depot
      } else if (W > 0 && y < avStart) W = W * (1 + rend - (AV.kosten || 0));
      var df = Math.pow(1 + infl, y + 1 - hj);
      verlauf.push({ jahr: y + 1, frei: (y < freiStart ? V : 0) / df, av: W / df });
    }
    var real = function (betrag, jahr) { return betrag / Math.pow(1 + infl, Math.max(0, jahr - hj)); };
    // Freies Depot: wachsende Entnahme bis zum Endalter, versteuert wird der Gewinnanteil (Teilfreistellung 30 %)
    var rF = rend - (F.kosten || 0), nF = endalter - Math.max(62, A);
    var wF = entnahme(V, rF, infl, nF), gewinnAnteil = V > 0 ? Math.max(0, V - einstand - vpSumme) / V : 0;
    var stF = Math.max(0, wF * gewinnAnteil * 0.7 - 1000) * abg;
    // Altersvorsorgedepot: Auszahlplan bis zum Endalter (mindestens 85), voll steuerpflichtig (in der Gesamtrechnung)
    var rA = rend - (AV.kosten || 0), wA = entnahme(W, rA, infl, endalter - avAlter);
    return {
      frei: { kapital: real(V, freiStart), beginnJahr: freiStart, monatBrutto: real(wF, freiStart) / 12, monatSteuer: real(stF, freiStart) / 12,
        monatGewinn: real(wF * gewinnAnteil, freiStart) / 12, einstand: real(einstand, freiStart), vorabSteuer: steuerVP },
      av: { kapital: real(W, avStart), beginnJahr: avStart, alter: avAlter, monatBrutto: real(wA, avStart) / 12, zulage: zulage, erstattung: erst, eigen: eigen },
      endalter: endalter, verlauf: verlauf
    };
  }

  // ---------------------------------------------------------------- Eigenkapital: Geldmarkt-ETF für den Immobilienkauf
  /* k: { kaufjahr, kaufpreis (heute), preissteigerung, grest, notar, makler (in % als Anteil), ekQuote (Anteil am Kaufpreis zusätzlich zu den Nebenkosten),
   *      kapital, notgroschen (heute, bleibt liegen), sparrate (Monat), dynamik, rendite (nach Kosten), spb, weiteres (heute), zins, tilgung,
   *      raten (optional: Monatsindex Jahr×12+Monat → Rate in €, z. B. der Monatsrest aus dem Lebensplan; ersetzt sparrate/dynamik),
   *      ratenSonst (Rate für Monate ohne Eintrag), einmal (optional: [{ m: Monatsindex, betrag }] Einmalzahlungen, nominal) }
   * o: { heute (Date), inflation, kist, S }  →  Beträge nominal im Kaufjahr und real (heutige Kaufkraft) */
  function eigenkapital(k, o) {
    var heute = o.heute || new Date(), hj = heute.getFullYear(), infl = o.inflation || 0;
    var Y0 = hj + 1, KJ = Math.max(Y0, k.kaufjahr || Y0 + 5), n = KJ - hj;
    var abg = o.S ? o.S.abgeltungSatz(o.kist || 0) : 0.26375;
    var V = k.kapital || 0, eingezahlt = V, ertrag = 0, steuer = 0, verlauf = [];
    var einmal = (k.einmal || []).filter(function (e) { return e && isFinite(e.m) && e.betrag; });
    for (var y = Y0; y < KJ; y++) {
      var rate = 0, gewinn = V * (k.rendite || 0);
      for (var mo = 0; mo < 12; mo++) {
        var i = y * 12 + mo, rm;
        if (k.raten) rm = k.raten[i] != null ? k.raten[i] : (k.ratenSonst || 0);
        else rm = (k.sparrate || 0) * Math.pow(1 + (k.dynamik || 0), y - Y0);
        einmal.forEach(function (e) { if (e.m === i) rm += e.betrag; });
        rate += rm; gewinn += rm * (k.rendite || 0) * (11.5 - mo) / 12;      // Einzahlung zur Monatsmitte
      }
      var st = Math.max(0, gewinn - (k.spb == null ? 1000 : k.spb)) * abg;   // keine Teilfreistellung; Vorabpauschale/Verkauf vereinfacht jährlich
      V += rate + gewinn - st; eingezahlt += rate; ertrag += gewinn; steuer += st;
      verlauf.push({ jahr: y + 1, wert: V });
    }
    var fI = Math.pow(1 + infl, n), fP = Math.pow(1 + (k.preissteigerung || 0), n);
    var preis = (k.kaufpreis || 0) * fP;
    var nk = { grest: preis * (k.grest || 0), notar: preis * (k.notar || 0), makler: preis * (k.makler || 0) };
    nk.summe = nk.grest + nk.notar + nk.makler;
    var ziel = nk.summe + preis * (k.ekQuote || 0);
    var ek = Math.max(0, V - (k.notgroschen || 0) * fI) + (k.weiteres || 0) * fI;
    var darlehen = Math.max(0, preis + nk.summe - ek);
    var rateMonat = darlehen * ((k.zins || 0) + (k.tilgung || 0)) / 12;
    // Sparrate, die das Ziel genau erreicht (lineare Suche über die Rate)
    var noetig = null;
    if (!o._intern && !k.raten && ek < ziel && n > 1) {
      var lo = 0, hi = 50000;
      for (var i = 0; i < 40; i++) {
        var mid = (lo + hi) / 2, t = eigenkapital(Object.assign({}, k, { sparrate: mid }), Object.assign({}, o, { _intern: true }));
        if (t.ekNominal >= ziel) hi = mid; else lo = mid;
      }
      noetig = hi;
    }
    // Jahr, in dem das Ziel erreicht wäre (bei gleicher Sparrate), höchstens 25 Jahre
    var zielJahr = null;
    if (!o._intern) {
      for (var j = Y0 + 1; j <= hj + 25; j++) {
        var t2 = eigenkapital(Object.assign({}, k, { kaufjahr: j }), Object.assign({}, o, { _intern: true }));
        if (t2.ekNominal >= t2.zielNominal && t2.zielNominal > 0) { zielJahr = j; break; }
      }
    }
    var real = function (x) { return x / fI; };
    return {
      kaufjahr: KJ, jahre: n, faktorNominal: fI,
      depotNominal: V, ekNominal: ek, zielNominal: ziel, preisNominal: preis, nkNominal: nk, darlehenNominal: darlehen,
      depot: real(V), ek: real(ek), ziel: real(ziel), preis: real(preis), nk: { grest: real(nk.grest), notar: real(nk.notar), makler: real(nk.makler), summe: real(nk.summe) },
      darlehen: real(darlehen), rateMonatNominal: rateMonat, rateMonat: real(rateMonat), anteil: ziel > 0 ? ek / ziel : 0,
      beleihung: preis > 0 ? darlehen / preis : 0, eingezahlt: real(eingezahlt), ertrag: real(ertrag), steuer: real(steuer),
      noetigeSparrate: noetig, zielJahr: zielJahr, verlauf: verlauf
    };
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
    var dep = e.etf ? depots(e, A) : null;
    var phase = function (mitGesetzlich) {
      var ab = mitGesetzlich ? R.beginn : P.beginn;
      var r = { pvw: brutto.pvw, drv: mitGesetzlich ? brutto.drv : 0, vbl: mitGesetzlich ? brutto.vbl : 0, frei: 0, av: 0, freiGewinn: 0 };
      if (dep) {
        r.frei = dep.frei.monatBrutto; r.freiGewinn = dep.frei.monatGewinn;
        if (ab.getFullYear() >= dep.av.beginnJahr) r.av = dep.av.monatBrutto;
      }
      var k = kvpv(r, e.kv || {}), st = steuer(r, { drv: R.beginn.getFullYear(), pvw: P.beginn.getFullYear() }, k.gesamt, e.S, e.kist);
      if (dep) st.gesamt += dep.frei.monatSteuer;   // Abgeltungsteuer auf Entnahmen aus dem freien Depot
      var b = r.pvw + r.drv + r.vbl + r.frei + r.av;
      return { ab: ab, renten: r, brutto: b, kvpv: k.gesamt, freigrenze: !!k.freigrenze, steuer: st.gesamt, netto: b - k.gesamt - st.gesamt, faktorNominal: 1 / defl(ab) };
    };
    var voll = phase(true), frueh = P.beginn < R.beginn ? phase(false) : null;
    return { A: A, pvw: P, drv: R, vbl: V, brutto: brutto, depots: dep, voll: voll, frueh: frueh };
  }

  return {
    PVW_BF: PVW_BF, PVW_ZUSCHLAG: PVW_ZUSCHLAG, hoechstbeitrag: hoechstbeitrag, rentenbeginn: rentenbeginn,
    pvwGF: pvwGF, pvwZuschlag: pvwZuschlag, pvw: pvw, pvwFaktorMonat: pvwFaktorMonat, pvwQuotientJahr: pvwQuotientJahr, pvwBeitragMonat: pvwBeitragMonat, pvwUef1AusHochrechnung: pvwUef1AusHochrechnung, pvwMehrMax: pvwMehrMax, drv: drv, vbl: vbl, kvpv: kvpv, steuer: steuer,
    besteuerungsanteil: besteuerungsanteil, avZulage: avZulage, avErstattung: avErstattung, entnahme: entnahme, depots: depots, eigenkapital: eigenkapital, rechne: rechne
  };
});
