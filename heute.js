/* Finanzkompass – Rechenkern der Seite „Heute“
 * Reine Funktionen ohne Zugriff auf Oberfläche oder Speicher: Quartale, Steuer-Vorschau, Abweichungen, To-dos.
 * Beträge in Euro, Daten als ISO-Text (JJJJ-MM-TT). */
(function (root) {
  'use strict';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function datum(s) { return new Date(s + 'T12:00:00'); }
  function plusTage(s, n) { var d = datum(s); d.setDate(d.getDate() + n); return iso(d); }
  function tageZwischen(a, b) { return Math.round((datum(b) - datum(a)) / 864e5); }
  function median(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  // ---------------------------------------------------------------- Quartale
  function quartal(s) { var y = +s.slice(0, 4), q = Math.floor((+s.slice(5, 7) - 1) / 3) + 1; return y + '-Q' + q; }
  function quartalPlus(q, n) { var i = +q.slice(0, 4) * 4 + (+q.slice(6) - 1) + n; return Math.floor(i / 4) + '-Q' + (i % 4 + 1); }
  function quartalVon(q) { return q.slice(0, 4) + '-' + pad((+q.slice(6) - 1) * 3 + 1) + '-01'; }
  function quartalBis(q) { return plusTage(quartalVon(quartalPlus(q, 1)), -1); }

  // ---------------------------------------------------------------- Steuer: Reicht, was ich zurücklege?
  /* p = { stand, standAm, rate, ratenTag, termine: [{ am, betrag, name }], ohneTermin: [{ betrag, name }], heute }
   * Ab dem eingetippten Kontostand laufen die Raten weiter; an jedem Termin geht die Vorauszahlung ab.
   * Beträge ohne festen Termin (Nachzahlung) müssen am Ende der zwölf Monate da sein. */
  function steuerVorschau(p) {
    var ende = (function () { var d = datum(p.heute); d.setFullYear(d.getFullYear() + 1); return iso(d); })();
    var tag = p.ratenTag || 7, ev = [], d = datum(p.standAm);
    var m = d.getFullYear() * 12 + d.getMonth();
    for (var i = 0; i < 40; i++) {
      var am = Math.floor((m + i) / 12) + '-' + pad((m + i) % 12 + 1) + '-' + pad(tag);
      if (am > ende) break;
      if (am > p.standAm && p.rate > 0) ev.push({ am: am, w: p.rate, rate: true });
    }
    (p.termine || []).forEach(function (t) { if (t.am > p.standAm && t.am <= ende) ev.push({ am: t.am, w: -t.betrag, t: t }); });
    ev.sort(function (a, b) { return a.am < b.am ? -1 : a.am > b.am ? 1 : b.w - a.w; });
    var saldo = p.stand, jetzt = p.stand, raten = 0, fehltMonat = 0, naechster = null, fehltAm = null, faellig = 0, eingezahlt = 0;
    var pruefe = function (am) {
      if (saldo < -0.5) { var x = -saldo / Math.max(1, raten); if (x > fehltMonat) fehltMonat = x; if (!fehltAm && am) fehltAm = am; }
    };
    ev.forEach(function (e) {
      if (e.am <= p.heute) { saldo += e.w; jetzt = saldo; return; }
      saldo += e.w;
      if (e.rate) { raten++; eingezahlt += e.w; return; }
      faellig += e.t.betrag;
      if (!naechster) naechster = { am: e.t.am, betrag: e.t.betrag, name: e.t.name, vorhanden: Math.max(0, saldo + e.t.betrag) };
      pruefe(e.am);
    });
    (p.ohneTermin || []).forEach(function (t) { saldo -= t.betrag; faellig += t.betrag; });
    pruefe(null);
    return { jetzt: jetzt, ende: saldo, raten: raten, faellig: faellig, eingezahlt: eingezahlt, reicht: fehltMonat < 0.5, fehltMonat: fehltMonat, fehltAm: fehltAm, naechster: naechster };
  }

  // ---------------------------------------------------------------- Abweichungen
  /* p = { buchungen, stroeme, ref, von, prozent, euro, gross, gruppe(kat), partner(b), schluessel(name), passt(a,b), eigeneRechnung(b) }
   * stroeme: regelmäßige Zahlungen mit { kat, gruppe, name, art, schritt, erwartet, letzterBetrag, ereignisse: [{ datum, betrag, norm }] } */
  function gleichmaessig(w) {
    var m = median(w); if (!m) return false;
    return median(w.map(function (x) { return Math.abs(x - m); })) / Math.abs(m) <= 0.15;
  }
  function abweichungen(p) {
    var liste = [], E = p.euro, P = p.prozent;
    var gruppen = { praxis_ein: 1, praxis_aus: 1, vorsorge: 1 };
    (p.stroeme || []).forEach(function (s) {
      if (!gruppen[s.gruppe] || s.kat === 'ausfall' || s.kat === 'privat') return; // Honorare einzelner Personen schwanken
      var w = s.ereignisse.map(function (e) { return Math.abs(e.betrag) / (e.norm || 1); });
      var ruhig = s.kat === 'kvn' ? s.art !== 'x' : s.ereignisse.length >= 4 && gleichmaessig(w.slice(-8));
      if (!ruhig) return;
      // Betrag weicht ab (Restzahlungen der KV schwanken von Natur aus und werden hier nicht geprüft)
      if (s.art !== 'rest') s.ereignisse.forEach(function (e, i) {
        if (e.datum < p.von || i < 3) return;
        var vor = w.slice(Math.max(0, i - 6), i), m = median(vor), x = w[i], d = x - m;
        if (Math.abs(d) < E || Math.abs(d) / m < P) return;
        if (Math.abs(x - w[i - 1]) / w[i - 1] < 0.1) return; // neuer Normalwert, schon einmal gemeldet
        var n = e.norm || 1;
        liste.push({ art: 'betrag', key: 'b|' + s.kat + '|' + s.name + '|' + e.datum, datum: e.datum, name: s.name, kat: s.kat, ist: e.betrag, sonst: m * n * (e.betrag < 0 ? -1 : 1), wirkung: Math.abs(d * n), gut: (e.betrag > 0) === (d > 0) });
      });
      // Erwartete Zahlung fehlt: eine Woche Spielraum
      if (s.erwartet && plusTage(s.erwartet, 7) <= p.ref && Math.abs(s.letzterBetrag) >= E)
        liste.push({ art: 'fehlt', key: 'f|' + s.kat + '|' + (s.art || '') + '|' + s.name + '|' + s.erwartet.slice(0, 7), datum: s.erwartet, name: s.name, kat: s.kat, ist: 0, sonst: s.letzterBetrag, wirkung: Math.abs(s.letzterBetrag), gut: s.letzterBetrag < 0 });
    });
    // Unbekannte Zahlungspartner: erst sinnvoll, wenn mindestens 90 Tage Verlauf da sind
    var erste = null; p.buchungen.forEach(function (b) { if (!erste || b.datum < erste) erste = b.datum; });
    if (erste && tageZwischen(erste, p.von) >= 90) {
      var alt = [], neu = {};
      p.buchungen.forEach(function (b) { if (b.datum < p.von) alt.push(p.schluessel(p.partner(b))); });
      p.buchungen.forEach(function (b) {
        if (b.datum < p.von || !b.betrag) return;
        var g = p.gruppe(b.kat);
        if (g === 'steuer' || g === 'neutral' || b.kat === 'entnahme' || b.kat === 'sparen' || b.kat === 'lohn') return;
        if (b.betrag > 0 && p.eigeneRechnung(b)) return;
        var n = p.partner(b), k = p.schluessel(n);
        if (alt.some(function (a) { return p.passt(a, k); })) return;
        var id = k + (b.betrag > 0 ? '+' : '-');
        if (!neu[id]) neu[id] = { name: n, k: k, w: 0, datum: b.datum, kat: b.kat };
        neu[id].w += b.betrag; if (b.datum < neu[id].datum) neu[id].datum = b.datum;
      });
      Object.keys(neu).forEach(function (id) {
        var x = neu[id];
        if (x.w > 0 ? x.w < E : -x.w < p.gross) return;
        liste.push({ art: x.w > 0 ? 'einzahlung' : 'ausgabe', key: 'n|' + id + '|' + x.datum, datum: x.datum, name: x.name, kat: x.kat, ist: x.w, sonst: 0, wirkung: Math.abs(x.w), gut: x.w > 0 });
      });
    }
    // Monat insgesamt teurer (Praxis und Vorsorge; Steuern laufen vierteljährlich und zählen nicht mit)
    var mo = p.monate || [];
    if (mo.length >= 4) {
      var a = mo[mo.length - 1], vor = mo.slice(0, -1).slice(-12), kosten = function (x) { return x.praxis + x.vorsorge; };
      var mittel = vor.reduce(function (s, x) { return s + kosten(x); }, 0) / vor.length, plus = kosten(a) - mittel;
      if (plus >= E && plus / mittel >= P) {
        var top = Object.keys(a.kats).map(function (k) { return { k: k, d: a.kats[k] - vor.reduce(function (s, x) { return s + (x.kats[k] || 0); }, 0) / vor.length }; }).sort(function (x, y) { return y.d - x.d; })[0];
        liste.push({ art: 'monat', key: 'm|' + a.monat, datum: a.monat + '-01', name: a.monat, kat: top ? top.k : '', ist: kosten(a), sonst: mittel, wirkung: plus, gut: false });
      }
    }
    return liste.sort(function (x, y) { return (x.gut ? 1 : 0) - (y.gut ? 1 : 0) || y.wirkung - x.wirkung; });
  }

  // ---------------------------------------------------------------- To-dos: „31.03. Antrag abschicken“ → Datum + Text
  function todoLesen(zeile, heute) {
    var t = String(zeile || '').replace(/^[\s\-•*]+/, '').trim(), m = /^(?:bis\s+|ab\s+|am\s+)?(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}|\d{2})(?!\d))?\s*[:–-]?\s*/i.exec(t);
    if (!t) return null;
    if (!m || +m[1] > 31 || +m[2] > 12 || !+m[1] || !+m[2]) return { text: t, faellig: '' };
    var rest = t.slice(m[0].length).trim(); if (!rest) return { text: t, faellig: '' };
    var y = m[3] ? +m[3] + (m[3].length === 2 ? 2000 : 0) : +heute.slice(0, 4);
    var f = y + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    // ohne Jahr: liegt das Datum mehr als 60 Tage zurück, ist das nächste Jahr gemeint
    if (!m[3] && f < plusTage(heute, -60)) f = (y + 1) + f.slice(4);
    if (iso(datum(f)) !== f) return { text: t, faellig: '' };
    return { text: rest, faellig: f };
  }

  // ---------------------------------------------------------------- Daueraufträge
  /* Auftrag: { id, name, betrag (positiv = geht ab), ab (erste Ausführung, JJJJ-MM-TT), monate (Abstand), kat, folgeAb, folgeBetrag } */
  function plusMonate(s, n) {
    var i = +s.slice(0, 4) * 12 + (+s.slice(5, 7) - 1) + n, y = Math.floor(i / 12), m = i % 12;
    return y + '-' + pad(m + 1) + '-' + pad(Math.min(+s.slice(8, 10), new Date(y, m + 1, 0).getDate()));
  }
  function dauerBetrag(a, am) { return a.folgeAb && a.folgeBetrag > 0 && am >= a.folgeAb ? +a.folgeBetrag : +a.betrag; }
  function dauerTermine(a, von, bis) {
    var l = [], n = Math.max(1, +a.monate || 1);
    if (!a.ab || !(+a.betrag > 0)) return l;
    for (var i = 0; i < 1200; i += n) { var am = plusMonate(a.ab, i); if (am > bis) break; if (am >= von) l.push({ am: am, betrag: dauerBetrag(a, am) }); }
    return l;
  }
  // Letzte Ausführung mit altem Betrag – danach lässt sich der Auftrag gefahrlos ändern
  function dauerAenderung(a) {
    if (!a.folgeAb || !(a.folgeBetrag > 0)) return null;
    var vor = dauerTermine(a, a.ab, plusTage(a.folgeAb, -1)).pop(), neu = dauerTermine(a, a.folgeAb, plusTage(a.folgeAb, 370))[0];
    if (!neu) return null;
    var f = plusTage(neu.am, -7); if (vor && f <= vor.am) f = plusTage(vor.am, 1);
    return { nach: vor ? vor.am : '', ab: neu.am, faellig: f, betrag: +a.folgeBetrag };
  }
  function imFenster(am, d) { return d >= plusTage(am, -2) && d <= plusTage(am, 6); } // Wochenenden und Feiertage verschieben die Buchung
  /* Abgleich mit den Buchungen: zuerst genaue Beträge, danach gleiche Kategorie mit anderem Betrag */
  function dauerPruefen(p) {
    var faellig = [], benutzt = {}, liste = [];
    p.auftraege.forEach(function (a) { dauerTermine(a, p.von, plusTage(p.ref, -6)).forEach(function (t) { faellig.push({ a: a, t: t }); }); });
    var suche = function (x, passt) {
      return p.buchungen.filter(function (b) { return b.betrag < 0 && !benutzt[b.id] && imFenster(x.t.am, b.datum) && passt(b); })
        .sort(function (b, c) { return (b.kat === x.a.kat ? 0 : 1) - (c.kat === x.a.kat ? 0 : 1); })[0];
    };
    faellig.forEach(function (x) { x.b = suche(x, function (b) { return Math.abs(b.betrag + x.t.betrag) < 0.01; }); if (x.b) benutzt[x.b.id] = 1; });
    faellig.forEach(function (x) {
      if (x.b) return;
      var b = suche(x, function (c) { return c.kat && c.kat === x.a.kat && Math.abs(-c.betrag - x.t.betrag) <= x.t.betrag * 0.6; });
      if (b) benutzt[b.id] = 1;
      liste.push({ art: b ? 'dauer-betrag' : 'dauer-fehlt', key: 'd|' + x.a.id + '|' + x.t.am, datum: b ? b.datum : x.t.am, name: x.a.name, kat: x.a.kat, ist: b ? b.betrag : 0, sonst: -x.t.betrag, wirkung: b ? Math.abs(b.betrag + x.t.betrag) : x.t.betrag, gut: false });
    });
    return liste;
  }
  // Kategorie für eine neue Buchung, wenn Betrag und Termin genau zu einem Dauerauftrag passen
  function dauerKat(auftraege, b) {
    if (!(b.betrag < 0)) return '';
    var t = auftraege.filter(function (a) { return a.kat && dauerTermine(a, plusTage(b.datum, -6), plusTage(b.datum, 2)).some(function (x) { return Math.abs(x.betrag + b.betrag) < 0.01; }); });
    return t.length === 1 ? t[0].kat : '';
  }
  /* Kontostand vorausrechnen: posten = [{ am, betrag, name }], nur Bewegungen nach dem eingetippten Stand */
  function kontoVorschau(p) {
    var l = p.posten.filter(function (x) { return x.am > p.standAm && x.am <= p.bis; }).sort(function (a, b) { return a.am < b.am ? -1 : a.am > b.am ? 1 : a.betrag - b.betrag; });
    var saldo = p.stand, jetzt = p.stand, tief = null, v = [];
    l.forEach(function (x) {
      saldo = Math.round((saldo + x.betrag) * 100) / 100;
      if (x.am <= p.heute) { jetzt = saldo; return; }
      v.push({ am: x.am, betrag: x.betrag, name: x.name, saldo: saldo, fest: x.fest });
      if (!tief || saldo < tief.saldo) tief = { am: x.am, saldo: saldo };
    });
    if (!tief || jetzt < tief.saldo) tief = { am: p.heute, saldo: jetzt };
    return { jetzt: jetzt, ende: saldo, tief: tief, verlauf: v };
  }
  var ZAHL = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:,\\d{1,2})?)\\s*(?:€|EUR|Euro)?';
  function zahl(t) { return parseFloat(t.replace(/\./g, '').replace(',', '.')); }
  // „07.01. Gehalt 1.100 €, ab 07.02. 1.300 €“ → erste Ausführung, Name, Betrag und geplante Änderung
  function dauerLesen(zeile, heute) {
    var t = String(zeile || '').trim(), o = { folgeAb: '', folgeBetrag: 0 }, m;
    if ((m = new RegExp('[,;]?\\s*ab\\s+(\\d{1,2}\\.\\s?\\d{1,2}\\.(?:\\s?\\d{2,4})?)\\s*:?\\s*(?:auf\\s+)?' + ZAHL + '\\s*$', 'i').exec(t)) && m.index > 0) {
      var f = todoLesen(m[1] + ' x', heute); if (!f.faellig) return null;
      o.folgeAb = f.faellig; o.folgeBetrag = zahl(m[2]); t = t.slice(0, m.index).trim();
    }
    if (!(m = new RegExp('\\s' + ZAHL + '\\s*$', 'i').exec(t))) return null;
    o.betrag = zahl(m[1]);
    var k = todoLesen(t.slice(0, m.index).replace(/[\s:–-]+$/, ''), heute);
    if (!k || !k.faellig || !(o.betrag > 0)) return null;
    o.name = k.text; o.ab = k.faellig;
    if (o.folgeAb && o.folgeAb <= o.ab) { o.folgeAb = ''; o.folgeBetrag = 0; }
    return o;
  }

  var api = { iso: iso, plusMonate: plusMonate, dauerTermine: dauerTermine, dauerBetrag: dauerBetrag, dauerAenderung: dauerAenderung, dauerPruefen: dauerPruefen, dauerKat: dauerKat, dauerLesen: dauerLesen, kontoVorschau: kontoVorschau, plusTage: plusTage, tageZwischen: tageZwischen, median: median, quartal: quartal, quartalPlus: quartalPlus, quartalVon: quartalVon, quartalBis: quartalBis,
    steuerVorschau: steuerVorschau, abweichungen: abweichungen, todoLesen: todoLesen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Heute = api;
})(typeof window !== 'undefined' ? window : this);
