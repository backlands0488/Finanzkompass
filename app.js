/* Finanzkompass – Ausbaustufe 1: Einnahmen, Ausgaben, Gewinn, Steuer
 * Alle Daten bleiben lokal (Browser-Speicher bzw. verbundene JSON-Datei). Keine persönlichen Daten im Code.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- Grundlagen
  var STORE_KEY = 'finanzkompass.v1';

  // Sozialversicherungs-Rechengrößen je Jahr (Beitragsbemessungsgrenzen KV und RV, Jahreswerte).
  // 2027: Sozialversicherungs-Rechengrößenverordnung 2027 (Bundesrat 20.11.2026).
  var RECHENGROESSEN = { 2025: { bbgKV: 66150, bbgRV: 96600 }, 2026: { bbgKV: 69750, bbgRV: 101400 }, 2027: { bbgKV: 76500, bbgRV: 106200 } };
  var RG_LETZTES = 2027;
  // Jahresbeitrag auf ein späteres Jahr übertragen: PVW-Regelbeitrag hängt am GRV-Höchstbeitrag;
  // KV/PV nur, wenn schon der Höchstbeitrag gezahlt wird (dann wächst er mit der Bemessungsgrenze).
  function beitragFuerJahr(kat, betragJahr, von, nach) {
    var a = RECHENGROESSEN[von], b = RECHENGROESSEN[nach];
    if (!a || !b || von === nach || !betragJahr) return null;
    if (kat === 'pvw') return betragJahr * b.bbgRV / a.bbgRV;
    if (kat === 'kvpv' && Math.abs(betragJahr) >= a.bbgKV * 0.19) return betragJahr * b.bbgKV / a.bbgKV;
    return null;
  }

  // Datenschutz: Zahlungen von Patient·innen verraten eine Behandlung. Name, IBAN und Zweck werden ersetzt.
  var PATIENT = 'Patient·in';
  var RE_RECHNUNG = /rechnung\s*(?:nr\.?\s*)?(\d{4})\s*[-\/]\s*(\d{1,4})/i;
  // Patientenzahlungen und Zahlungen auf eigene Rechnungen (z. B. Supervision, Selbsterfahrung) – nicht KVN, Untermiete
  function istPatientenzahlung(b) {
    if (!(b.betrag > 0) || b.pseudonym) return false;
    if (b.kat === 'ausfall' || b.kat === 'privat') return true;
    return b.kat !== 'kvn' && b.kat !== 'untervermietung' && gruppe(b.kat) !== 'privat' && RE_RECHNUNG.test(b.text || '');
  }
  var APP_VERSION = '2.4.0';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var F0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  var F2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
  function eur(x, d) { return (d ? F2 : F0).format(Math.abs(x) < (d ? 0.005 : 0.5) ? 0 : (x || 0)).replace('-', '−'); }
  function pct(x, d) { return ((x || 0) * 100).toLocaleString('de-DE', { maximumFractionDigits: d == null ? 1 : d }) + ' %'; }
  function nz(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function isoHeute() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function datumDE(iso) { if (!iso) return ''; var p = iso.split('-'); return p[2] + '.' + p[1] + '.' + p[0]; }
  function tagImJahr(d) { return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 864e5) + 1; }
  function tageImJahr(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365; }
  var MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

  // ---------------------------------------------------------------- Kategorien
  var GRUPPEN = [
    { id: 'praxis_ein', name: 'Praxis – Einnahmen' },
    { id: 'praxis_aus', name: 'Praxis – Betriebsausgaben' },
    { id: 'praxis_inv', name: 'Praxis – Anschaffungen' },
    { id: 'vorsorge', name: 'Privat – Vorsorge' },
    { id: 'steuer', name: 'Steuern' },
    { id: 'privat', name: 'Privat – Sonstiges' },
    { id: 'neutral', name: 'Neutral' }
  ];
  var KAT = [
    ['kvn', 'KVN-Honorar', 'praxis_ein'],
    ['privat', 'Privat-/Selbstzahler', 'praxis_ein'],
    ['ausfall', 'Ausfallhonorar', 'praxis_ein'],
    ['untervermietung', 'Untervermietung (inkl. Strom)', 'praxis_ein'],
    ['lehre', 'Lehre/Supervision/Selbsterfahrung', 'praxis_ein'],
    ['sonst_be', 'Sonstige Betriebseinnahmen', 'praxis_ein'],
    ['miete', 'Miete Praxiswohnung', 'praxis_aus'],
    ['nebenkosten', 'Nebenkosten', 'praxis_aus'],
    ['strom', 'Strom', 'praxis_aus'],
    ['software', 'Praxissoftware', 'praxis_aus'],
    ['telefon', 'Telefon/Internet', 'praxis_aus'],
    ['haftpflicht', 'Berufshaftpflicht', 'praxis_aus'],
    ['kammer', 'Kammer/Berufsverband', 'praxis_aus'],
    ['fortbildung', 'Fortbildung, Supervision, Literatur', 'praxis_aus'],
    ['steuerberatung', 'Steuerberatung', 'praxis_aus'],
    ['bank', 'Kontoführung/Bankgebühren', 'praxis_aus'],
    ['buero', 'Büro-/Praxisbedarf, Porto', 'praxis_aus'],
    ['reinigung', 'Reinigung, Instandhaltung, Ausstattung', 'praxis_aus'],
    ['marketing', 'Marketing', 'praxis_aus'],
    ['sonst_ba', 'Sonstige Betriebsausgaben', 'praxis_aus'],
    ['anschaffung', 'Anschaffung (AfA/GWG)', 'praxis_inv'],
    ['kvpv', 'Kranken-/Pflegeversicherung', 'vorsorge'],
    ['pvw', 'Versorgungswerk', 'vorsorge'],
    ['bu', 'Berufsunfähigkeitsversicherung', 'vorsorge'],
    ['ktg', 'Krankentagegeld', 'vorsorge'],
    ['vers_sonst', 'Weitere Versicherungen', 'vorsorge'],
    ['st_est', 'Einkommensteuer', 'steuer'],
    ['st_soli', 'Solidaritätszuschlag', 'steuer'],
    ['st_kist', 'Kirchensteuer', 'steuer'],
    ['lohn', 'Lohn/Gehalt (netto)', 'privat'],
    ['privat_ein', 'Sonstige private Einnahmen', 'privat'],
    ['entnahme', 'Privatentnahme („Gehalt“)', 'privat'],
    ['privat_aus', 'Private Ausgaben', 'privat'],
    ['sparen', 'Übertrag Spar-/Depotkonto', 'privat'],
    ['umbuchung', 'Umbuchung (neutral)', 'neutral']
  ].map(function (k) { return { id: k[0], name: k[1], gruppe: k[2] }; });
  var KATMAP = {}; KAT.forEach(function (k) { KATMAP[k.id] = k; });
  function gruppe(kat) { return kat && KATMAP[kat] ? KATMAP[kat].gruppe : null; }
  function katName(kat) { return kat && KATMAP[kat] ? KATMAP[kat].name : 'Ohne Kategorie'; }
  function katsIn(g) { return KAT.filter(function (k) { return k.gruppe === g; }); }
  // Kategorie aus Freitext (Import): akzeptiert Kürzel (z. B. "kvn") oder Anzeigename (z. B. "KVN-Honorar")
  function katNorm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, ''); }
  var KATTEXT = {}; KAT.forEach(function (k) { KATTEXT[katNorm(k.id)] = k.id; KATTEXT[katNorm(k.name)] = k.id; });
  function katAusText(s) { var n = katNorm(s); return n ? (KATTEXT[n] || null) : ''; }
  function katOptions(sel, mitLeer) {
    var h = mitLeer !== false ? '<option value=""' + (!sel ? ' selected' : '') + '>– ohne Kategorie –</option>' : '';
    GRUPPEN.forEach(function (g) {
      h += '<optgroup label="' + esc(g.name) + '">';
      katsIn(g.id).forEach(function (k) { h += '<option value="' + k.id + '"' + (sel === k.id ? ' selected' : '') + '>' + esc(k.name) + '</option>'; });
      h += '</optgroup>';
    });
    return h;
  }

  // ---------------------------------------------------------------- Daten
  function defaultData() {
    var now = new Date().toISOString();
    return {
      version: 1,
      meta: { erstellt: now, geaendert: now },
      settings: { inflation: 0.02, kistSatz: 0.09 },
      buchungen: [], regeln: [], kvn: {}, anlagen: [], pauschalen: [],
      steuer: {},
      hochrechnung: { methode: 'linear', kvnSitz: 0, kvnHon: 0, privSitz: 0, privHon: 0, urlaubRest: 0, manuell: {} },
      szenarien: [],
      csvMapping: null,
      ziele: {}, ruecklage: {}, meilensteine: {},
      vorsorge: vorsorgeStandard(),
      eigenkapital: ekStandard(),
      gesamt: { konsum: 0, basis: 'planung', verfManuell: 0 },
      lebensplan: { ereignisse: [] },
      heute: heuteStandard()
    };
  }
  // Seite „Heute“: eingetippte Kontostände, Schwellen, To-dos und Umbuchungen
  function heuteStandard() {
    return { start: isoHeute(), konto: { wert: 0, am: '' }, tagesgeld: { wert: 0, am: '' }, puffer: 0, steuerRate: 0, nachzahlung: '',
      schwelleP: 0.25, schwelleE: 50, gross: 200, gesehen: {}, erledigt: {}, todos: [], umbuchungen: [], dauer: [], dauerAus: false, abbuchungAus: {},
      erreicht: [], vorschlagWeg: {}, geldmarktAm: '', aktien: { wert: 0, am: '' }, schaetz: { nr: 0, tipp: null, bis: '' } };
  }
  function ekStandard() {
    return { ansicht: 'real', kaufjahr: new Date().getFullYear() + 6, kaufpreis: 0, preissteigerung: 0.02, grest: 0.05, notar: 0.015, makler: 0.0357, ekQuote: 0.2,
      kapital: 0, notgroschen: 0, sparrate: 0, dynamik: 0, rendite: 0.023, spb: 1000, weiteres: 0, zins: 0.043, tilgung: 0.02,
      sparModus: 'fest', einmal: [] };
  }
  // Altersvorsorge: persönliche Werte bleiben im Browser; im Code stehen nur allgemeine Vorgaben
  function vorsorgeStandard() {
    return {
      geburt: '', alter: 67, ansicht: 'real',
      pvw: { bisher62: 0, standJahr: new Date().getFullYear() - 1, quote: 0.1, seit: '', verlaengerung: 'ja', quoteDanach: 0.5, hochrechnung62: 0, mehr: 0, uef1: 1.178, ueberschuss: 0.005, nach62: 'weiter' },
      drv: { ep: 0, anpassung: 0.02 },
      vbl: { vp: 0, wartezeit: 'offen' },
      kv: { status: 'kvdr', kv: 14.6, zb: 2.9, pv: 4.2, pkv: 0 },
      etf: { start: 2027, rendite: 0.06, endalter: 90, basiszins: 0.025,
        frei: { kapital: 0, sparrate: 0, dynamik: 0.02, kosten: 0.002 },
        av: { aktiv: 'ja', eigen: 1800, kosten: 0.005, reinvest: 'ja' } }
    };
  }
  function migrate(d) {
    var base = defaultData();
    Object.keys(base).forEach(function (k) { if (d[k] == null) d[k] = base[k]; });
    d.settings = Object.assign(base.settings, d.settings);
    d.hochrechnung = Object.assign(base.hochrechnung, d.hochrechnung);
    ['pvw', 'drv', 'vbl', 'kv', 'etf'].forEach(function (k) { d.vorsorge[k] = Object.assign(base.vorsorge[k], d.vorsorge[k]); });
    ['frei', 'av'].forEach(function (k) { d.vorsorge.etf[k] = Object.assign(base.vorsorge.etf[k], d.vorsorge.etf[k]); });
    d.vorsorge = Object.assign(base.vorsorge, d.vorsorge);
    d.eigenkapital = Object.assign(base.eigenkapital, d.eigenkapital);
    d.gesamt = Object.assign(base.gesamt, d.gesamt);
    d.lebensplan = Object.assign(base.lebensplan, d.lebensplan);
    d.heute = Object.assign(base.heute, d.heute); delete d.heute.msStart;
    // Bis 2.2 vergab die App Meilensteine selbst, auch aus Planwerten; seit 2.3 trägt man sie selbst ein
    Object.keys(d.meilensteine || {}).forEach(function (k) { if (/^(ek-|fundament|umb-|steuer-gedeckt-|ziel-)/.test(k)) delete d.meilensteine[k]; });
    if (!Array.isArray(d.lebensplan.ereignisse)) d.lebensplan.ereignisse = [];
    if (!Array.isArray(d.eigenkapital.einmal)) d.eigenkapital.einmal = [];
    // bis 1.16: nach62 ja/nein
    if (d.vorsorge.pvw.nach62 === 'ja') d.vorsorge.pvw.nach62 = 'weiter';
    if (d.vorsorge.pvw.nach62 === 'nein') d.vorsorge.pvw.nach62 = 'ruhen';
    return d;
  }
  function loadLocal() {
    try { var s = localStorage.getItem(STORE_KEY); return s ? migrate(JSON.parse(s)) : null; } catch (e) { return null; }
  }
  var D = loadLocal() || defaultData();

  var LOHN0 = { brutto: 0, werbungskosten: 0, rvAN: 0, rvAG: 0, kvAN: 0, pvAN: 0, avAN: 0, lohnsteuer: 0, soli: 0, kist: 0 };
  function st(y) {
    if (!D.steuer[y]) {
      D.steuer[y] = {
        zusammen: false, kistA: true, kistB: true, kvMitKrankengeld: false, agZuschussKV: 'auto',
        lohn: Object.assign({}, LOHN0),
        partner: { lohn: Object.assign({}, LOHN0), gewinn: 0, sonstigeEinkuenfte: 0, vorsorge: { pvw: 0, kvBasis: 0, pvBasis: 0, sonstige: 0 }, kistGezahlt: 0 },
        vz: { est: 0, soli: 0, kist: 0 },
        extra: { kvpv: 0, pvw: 0, sonstige: 0 }
      };
    }
    var S = D.steuer[y];
    if (!S.lohn) S.lohn = Object.assign({}, LOHN0);
    if (!S.vz) S.vz = { est: 0, soli: 0, kist: 0 };
    if (!S.extra) S.extra = { kvpv: 0, pvw: 0, sonstige: 0 };
    if (!S.partner) S.partner = {};
    if (!S.partner.lohn) S.partner.lohn = Object.assign({}, LOHN0);
    if (!S.partner.vorsorge) S.partner.vorsorge = { pvw: 0, kvBasis: 0, pvBasis: 0, sonstige: 0 };
    return S;
  }

  var speicherTimer = null, speicherStand = 0;   // zählt jedes Speichern, damit Zwischenspeicher verfallen
  function save(ohneRender) {
    datenschutzPass(); speicherStand++;
    D.meta.geaendert = new Date().toISOString();
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(D));
    } catch (e) {
      toast('Speichern im Browser fehlgeschlagen: ' + e.message);
    }
    if (navigator.storage && navigator.storage.persist && !save.persistAngefragt) {
      save.persistAngefragt = true;
      navigator.storage.persist().catch(function () {});
    }
    clearTimeout(speicherTimer);
    speicherTimer = setTimeout(dateiSchreiben, 800);
    statusAnzeigen();
    // Erst rendern, wenn der Fokus (z. B. nach Tab) beim nächsten Feld angekommen ist
    if (!ohneRender) { clearTimeout(save.renderT); save.renderT = setTimeout(function () { if (ui.gedrueckt) ui.nachher = true; else render(); }, 0); }
  }

  // ---------------------------------------------------------------- Datei (File System Access API)
  var fileHandle = null;
  var dateiStatus = 'keine';   // keine | verbunden | erlaubnis | fehler
  var hatFS = 'showSaveFilePicker' in window;
  function idb() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('finanzkompass', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function idbSet(k, v) { return idb().then(function (db) { return new Promise(function (res) { var t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; }); }); }
  function idbGet(k) { return idb().then(function (db) { return new Promise(function (res) { var r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; }); }); }
  function datenschutzPass() {
    if (!D || D.settings.pseudonym === false) return 0;
    var weg = {}, n = 0;
    D.buchungen.forEach(function (b) {
      if (!istPatientenzahlung(b)) return;
      if (!b.importKey) b.importKey = importSchluessel(b); // Duplikaterkennung bleibt beim Rohwert
      var nm = String(b.gegenpartei || '').trim().toLowerCase(), ib = normIBAN(b.iban);
      if (nm && ['patient', 'patient·in', 'klient·in'].indexOf(nm) < 0) weg[nm] = 1;
      if (ib) weg[ib.toLowerCase()] = 1;
      var m = RE_RECHNUNG.exec(b.text || '');
      b.gegenpartei = (!b.kat || b.kat === 'ausfall' || b.kat === 'privat') ? PATIENT : 'Klient·in';
      b.iban = ''; b.text = m ? 'Rechnung ' + m[1] + '-' + m[2] : ''; b.pseudonym = true; n++;
    });
    if (n) D.regeln = D.regeln.filter(function (r) { var m = String(r.muster || '').trim().toLowerCase(); return !weg[m] && !weg[m.replace(/\s/g, '')]; });
    return n;
  }
  // Automatische Zwischenstände (letzte 5) vor jedem Ersetzen der Daten
  function zwischenstandSichern(grund) {
    if (!D || !D.buchungen.length) return Promise.resolve();
    return idbGet('zwischenstaende').then(function (l) {
      l = (l || []).slice(0, 4);
      l.unshift({ t: new Date().toISOString(), grund: grund, n: D.buchungen.length, daten: JSON.stringify(D) });
      return idbSet('zwischenstaende', l);
    }).catch(function () {});
  }
  function idbDel(k) { return idb().then(function (db) { return new Promise(function (res) { var t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; }); }); }

  function dateiSchreiben() {
    if (!fileHandle) return Promise.resolve();
    return fileHandle.queryPermission({ mode: 'readwrite' }).then(function (p) {
      if (p !== 'granted') { dateiStatus = 'erlaubnis'; statusAnzeigen(); return; }
      return fileHandle.createWritable().then(function (w) {
        return w.write(JSON.stringify(D, null, 1)).then(function () { return w.close(); });
      }).then(function () { dateiStatus = 'verbunden'; dateiSchreiben.zuletzt = new Date(); statusAnzeigen(); });
    }).catch(function (e) { dateiStatus = 'fehler'; statusAnzeigen(); console.warn(e); });
  }
  function dateiLesen(handle) {
    return handle.getFile().then(function (f) { return f.text(); }).then(function (t) {
      if (!t.trim()) return null;
      var roh = JSON.parse(t); if (!roh || !Array.isArray(roh.buchungen) || !roh.meta) throw new Error('keine Finanzkompass-Datei');
      return migrate(roh);
    });
  }
  function dateiVerbinden(neu) {
    var typen = [{ description: 'Finanzkompass-Daten', accept: { 'application/json': ['.json'] } }];
    var p = neu
      ? window.showSaveFilePicker({ suggestedName: 'finanzkompass-daten.json', types: typen })
      : window.showOpenFilePicker({ types: typen, multiple: false }).then(function (h) { return h[0]; });
    return p.then(function (h) {
      return h.requestPermission({ mode: 'readwrite' }).then(function (perm) {
        if (perm !== 'granted') throw new Error('Kein Schreibzugriff erteilt');
        fileHandle = h;
        return idbSet('handle', h).then(function () { return neu ? null : dateiLesen(h); });
      });
    }).then(function (inhalt) {
      if (inhalt && inhalt.buchungen) {
        var lokalLeer = !D.buchungen.length;
        if (lokalLeer || confirm('Die Datei enthält Daten vom ' + new Date(inhalt.meta.geaendert).toLocaleString('de-DE') +
          '. Sollen diese die Daten im Browser ersetzen?\n\nAbbrechen = Browser-Daten in die Datei schreiben.')) {
          zwischenstandSichern('vor dem Laden einer Datendatei');
          D = migrate(inhalt);
          localStorage.setItem(STORE_KEY, JSON.stringify(D));
        }
      }
      return dateiSchreiben();
    }).then(function () { toast('Mit Datei „' + fileHandle.name + '“ verbunden'); render(); })
      .catch(function (e) { if (e && e.name !== 'AbortError') toast('Datei: ' + e.message); });
  }
  function dateiErneutErlauben() {
    if (!fileHandle) return;
    fileHandle.requestPermission({ mode: 'readwrite' }).then(function (p) {
      if (p !== 'granted') return;
      return dateiLesen(fileHandle).then(function (inhalt) {
        if (inhalt && inhalt.meta && inhalt.meta.geaendert > D.meta.geaendert) {
          if (confirm('Die Datei ist neuer (' + new Date(inhalt.meta.geaendert).toLocaleString('de-DE') + ') als die Browser-Daten. Datei laden?')) {
            zwischenstandSichern('vor dem Laden einer neueren Datendatei');
            D = migrate(inhalt); localStorage.setItem(STORE_KEY, JSON.stringify(D));
          }
        }
        dateiStatus = 'verbunden';
        return dateiSchreiben();
      });
    }).then(function () { render(); }).catch(function (e) { toast('Datei: ' + e.message); });
  }
  function dateiTrennen() {
    fileHandle = null; dateiStatus = 'keine';
    idbDel('handle').then(function () { render(); });
  }

  function statusAnzeigen() {
    var el = $('#status'); if (!el) return;
    var t, cls = '';
    if (fileHandle && dateiStatus === 'verbunden') t = 'Gespeichert in ' + fileHandle.name;
    else if (fileHandle && dateiStatus === 'erlaubnis') { t = 'Dateizugriff erneut erlauben (Daten)'; cls = 'warn'; }
    else if (fileHandle && dateiStatus === 'fehler') { t = 'Datei konnte nicht geschrieben werden'; cls = 'warn'; }
    else t = 'Gespeichert im Browser · ' + new Date(D.meta.geaendert).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    el.textContent = t; el.title = t; el.className = 'status ' + cls;
  }

  // ---------------------------------------------------------------- Auswertung
  function jahrVon(b) { return nz(b.steuerjahr) || +b.datum.slice(0, 4); }
  function afaFuer(an, Y) {
    var k = nz(an.kosten); if (!an.datum || !k) return 0;
    var y0 = +an.datum.slice(0, 4), m0 = +an.datum.slice(5, 7) - 1;
    if (an.typ === 'keine') return 0;                          // nicht abschreibbar (z. B. Kassensitz ohne Patientenstamm)
    if (an.gwg || an.typ === 'digital') return y0 === Y ? k : 0; // GWG bzw. Computer/Software: im Kaufjahr voll
    var nd = Math.max(1, nz(an.nd) || 1);
    var start = y0 * 12 + m0, ende = start + nd * 12, ys = Y * 12, ye = ys + 12;
    var monate = Math.max(0, Math.min(ye, ende) - Math.max(ys, start));
    return k / nd * monate / 12;
  }

  function letzterMonatsbeitrag(kat, jahr) {
    var m = {}; D.buchungen.forEach(function (b) { if (b.kat === kat && +b.datum.slice(0, 4) === jahr) m[b.datum.slice(0, 7)] = (m[b.datum.slice(0, 7)] || 0) + b.betrag; });
    var k = Object.keys(m).sort().slice(-3); return k.length < 3 ? 0 : Heute.median(k.map(function (x) { return m[x]; }));
  }
  function auswertung(Y) {
    var heute = new Date(), curY = heute.getFullYear();
    var ist = {}, mon = [], stichtag = null, unkat = 0, kistKalender = 0;
    for (var i = 0; i < 12; i++) mon.push({ ein: 0, aus: 0 });
    D.buchungen.forEach(function (b) {
      var cy = +b.datum.slice(0, 4);
      var g = gruppe(b.kat);
      if (cy === Y) {
        if (!stichtag || b.datum > stichtag) stichtag = b.datum;
        if (!b.kat) unkat++;
        var m = +b.datum.slice(5, 7) - 1;
        if (g === 'praxis_ein') mon[m].ein += b.betrag;
        else if (g === 'praxis_aus' || g === 'praxis_inv') mon[m].aus -= b.betrag;
        if (b.kat === 'st_kist') kistKalender -= b.betrag;
      }
      if (b.kat && jahrVon(b) === Y) ist[b.kat] = (ist[b.kat] || 0) + b.betrag;
    });

    // Anteil des Jahres, für den Ist-Daten vorliegen
    var t, ref = null;
    if (Y < curY) t = 1;
    else if (Y > curY) t = 0;
    else { ref = stichtag ? new Date(stichtag + 'T12:00:00') : heute; t = stichtag ? tagImJahr(ref) / tageImJahr(Y) : 0; }
    // Vorjahr als Anhalt: Zu Jahresbeginn sagt die reine Hochrechnung fast nichts (eine Januarmiete wäre das 25-Fache)
    var vj = null, vjBis = {}, vjJahr = Y - 1;
    if (t < 1) { while (vjJahr >= curY && !hatJahr(vjJahr)) vjJahr--; if (hatJahr(vjJahr)) vj = auswertung(vjJahr).prog; }
    if (vj && stichtag) { var grenze = vjJahr + stichtag.slice(4); D.buchungen.forEach(function (b) { if (b.kat && jahrVon(b) === vjJahr && b.datum <= grenze) vjBis[b.kat] = (vjBis[b.kat] || 0) + b.betrag; }); }
    var restWochen = Y === curY ? Math.max(0, (tageImJahr(Y) - tagImJahr(ref || heute)) / 7) : (Y > curY ? 52 : 0);

    var H = D.hochrechnung, man = (H.manuell && H.manuell[Y]) || {};
    var vorz = function (k) { var g = gruppe(k); return g === 'praxis_ein' ? 1 : -1; };
    var restSitzung = function (sitz, hon) { return Math.max(0, restWochen - nz(H.urlaubRest)) * nz(sitz) * nz(hon); };
    function jw(k, nurAuto) {
      var v = ist[k] || 0;
      if (t >= 1 || gruppe(k) === 'praxis_inv') return nurAuto || t >= 1 || H.methode !== 'manuell' ? v : jwManuell(k, v);
      if (!nurAuto) { var m = jwManuell(k, null); if (m !== null) return m; }
      var linear = t < 0.04 ? null : v / t;
      if (vj) {
        var rest = (vj[k] || 0) - (vjBis[k] || 0);
        // Pflichtbeiträge: zuletzt gezahlter Monatsbeitrag statt Vorjahressumme (im Vorjahr lief vielleicht erst später einer)
        if (k === 'kvpv' || k === 'pvw') { var mb = letzterMonatsbeitrag(k, vjJahr); if (mb) rest = mb * 12 * (1 - t); }
        var neu = beitragFuerJahr(k, rest / (1 - t), vjJahr, Y); if (neu !== null) rest = neu * (1 - t);
        if (rest * vorz(k) < 0) rest = 0;
        var w = linear === null ? 0 : t * t; // Gewicht der eigenen Hochrechnung wächst übers Jahr; so bleibt der Quartalsrhythmus der KV erhalten
        return v + (1 - w) * rest + w * ((linear || 0) - v);
      }
      return linear === null ? v : linear;
    }
    function jwManuell(k, sonst) {
      var v = ist[k] || 0;
      if (H.methode === 'manuell' && man[k] !== undefined && man[k] !== '' && man[k] !== null) return nz(man[k]) * vorz(k);
      if (H.methode === 'sitzungen' && k === 'kvn') return v + restSitzung(H.kvnSitz, H.kvnHon);
      if (H.methode === 'sitzungen' && k === 'privat') return v + restSitzung(H.privSitz, H.privHon);
      return sonst;
    }
    var prog = {}, auto = {};
    KAT.forEach(function (k) { prog[k.id] = jw(k.id); auto[k.id] = jw(k.id, true); });

    function summe(obj, g) { return katsIn(g).reduce(function (s, k) { return s + (obj[k.id] || 0); }, 0); }
    var afa = D.anlagen.reduce(function (s, a) { return s + afaFuer(a, Y); }, 0);
    var pausch = D.pauschalen.filter(function (p) { return +p.jahr === Y; }).reduce(function (s, p) { return s + nz(p.betrag); }, 0);

    function block(o, anteil) {
      var ein = summe(o, 'praxis_ein'), aus = -summe(o, 'praxis_aus'), inv = -summe(o, 'praxis_inv');
      var afaA = afa * anteil, pauschA = pausch * anteil;
      return {
        ein: ein, aus: aus, inv: inv, afa: afaA, pausch: pauschA,
        gewinn: ein - aus - afaA - pauschA,
        cashflow: ein - aus - inv,
        vorsorge: {
          kvpv: -(o.kvpv || 0), pvw: -(o.pvw || 0), bu: -(o.bu || 0), ktg: -(o.ktg || 0), vers_sonst: -(o.vers_sonst || 0)
        }
      };
    }
    var I = block(ist, Math.min(1, t));
    var P = block(prog, 1);

    var S = st(Y);
    var ex = S.extra || {};
    var vorsorgeJahr = {
      kvpv: P.vorsorge.kvpv + nz(ex.kvpv),
      pvw: P.vorsorge.pvw + nz(ex.pvw),
      sonstige: P.vorsorge.bu + P.vorsorge.ktg + P.vorsorge.vers_sonst + nz(ex.sonstige)
    };
    vorsorgeJahr.gesamt = vorsorgeJahr.kvpv + vorsorgeJahr.pvw + vorsorgeJahr.sonstige;

    // Steuerzahlungen für das Steuerjahr Y (Vorzeichen: Zahlung positiv)
    var bezahlt = { est: -(ist.st_est || 0), soli: -(ist.st_soli || 0), kist: -(ist.st_kist || 0) };
    var vzPlan = { est: nz(S.vz.est), soli: nz(S.vz.soli), kist: nz(S.vz.kist) };
    var vzOffen = { est: Math.max(0, vzPlan.est - bezahlt.est), soli: Math.max(0, vzPlan.soli - bezahlt.soli), kist: Math.max(0, vzPlan.kist - bezahlt.kist) };
    if (Y < curY) vzOffen = { est: 0, soli: 0, kist: 0 };

    // Im Kalenderjahr gezahlte Kirchensteuer (Sonderausgabe): Ist + noch fällige Vorauszahlung + Lohnabzug
    var kistGezahlt = kistKalender + (Y >= curY ? vzOffen.kist : 0) + nz(S.lohn.kist);

    var zuschuss = S.agZuschussKV === 'auto' ? null : S.agZuschussKV === 'ja';
    var eingabe = {
      jahr: Y, inflation: D.settings.inflation, zusammen: !!S.zusammen, kistSatz: D.settings.kistSatz,
      a: {
        gewinn: P.gewinn,
        lohn: Object.assign({}, S.lohn),
        vorsorge: { pvw: vorsorgeJahr.pvw, kvBasis: vorsorgeJahr.kvpv, pvBasis: 0, kvMitKrankengeld: !!S.kvMitKrankengeld, sonstige: vorsorgeJahr.sonstige },
        kistPflicht: !!S.kistA, kistGezahlt: kistGezahlt, agZuschussKV: zuschuss
      },
      b: {
        gewinn: nz(S.partner.gewinn), sonstigeEinkuenfte: nz(S.partner.sonstigeEinkuenfte),
        lohn: Object.assign({}, S.partner.lohn),
        vorsorge: S.partner.vorsorge,
        kistPflicht: !!S.kistB, kistGezahlt: nz(S.partner.kistGezahlt) + nz(S.partner.lohn.kist)
      },
      vorauszahlungen: { est: bezahlt.est + vzOffen.est, soli: bezahlt.soli + vzOffen.soli, kist: bezahlt.kist + vzOffen.kist }
    };
    var R = Steuer.berechne(eingabe);

    var L = S.lohn;
    var lohnNetto = nz(L.brutto) - nz(L.rvAN) - nz(L.kvAN) - nz(L.pvAN) - nz(L.avAN);
    var partnerNetto = 0;
    if (S.zusammen) {
      var PL = S.partner.lohn, PV = S.partner.vorsorge;
      partnerNetto = nz(PL.brutto) - nz(PL.rvAN) - nz(PL.kvAN) - nz(PL.pvAN) - nz(PL.avAN) + nz(S.partner.gewinn) + nz(S.partner.sonstigeEinkuenfte)
        - nz(PV.pvw) - nz(PV.kvBasis) - nz(PV.pvBasis) - nz(PV.sonstige);
    }
    var verfuegbar = P.cashflow + lohnNetto + partnerNetto - R.gesamt - vorsorgeJahr.gesamt;

    var nochZuZahlen = vzOffen.est + vzOffen.soli + vzOffen.kist + Math.max(0, R.offenGesamt);
    var monateRest = Y === curY ? Math.max(1, 11 - (ref || heute).getMonth()) : (Y > curY ? 12 : 1);

    return {
      Y: Y, t: t, vorjahr: vj ? vjJahr : 0, auto: auto, stichtag: stichtag, unkat: unkat, mon: mon, ist: ist, prog: prog,
      I: I, P: P, afa: afa, pausch: pausch, vorsorgeJahr: vorsorgeJahr,
      bezahlt: bezahlt, vzPlan: vzPlan, vzOffen: vzOffen, kistGezahlt: kistGezahlt,
      R: R, eingabe: eingabe, lohnNetto: lohnNetto, partnerNetto: partnerNetto, verfuegbar: verfuegbar,
      nochZuZahlen: nochZuZahlen, monateRest: monateRest,
      luecke: Math.max(0, nochZuZahlen - (Y === curY ? nz(D.ruecklage.betrag) : 0)),
      ruecklageMonat: Math.max(0, nochZuZahlen - (Y === curY ? nz(D.ruecklage.betrag) : 0)) / monateRest,
      ruecklageQuote: P.gewinn > 0 ? R.gesamt / (P.gewinn + Math.max(0, lohnNetto)) : 0,
      vergangen: Y < curY, zukunft: Y > curY
    };
  }

  // ---------------------------------------------------------------- Szenarien
  var SZ_FELDER = [
    { grp: 'Praxisbetrieb' },
    { k: 'wochen', n: 'Arbeitswochen' },
    { k: 'kvnSitz', n: 'KVN: Sitzungen/Woche' },
    { k: 'kvnHon', n: 'KVN: Honorar je Sitzung (€)', w: 'h' },
    { k: 'kvnBetrag', n: 'KVN: Jahresbetrag (ersetzt Sitzungen)', w: 'h' },
    { k: 'privSitz', n: 'Privat: Sitzungen/Woche' },
    { k: 'privHon', n: 'Privat: Honorar je Sitzung (€)', w: 'h' },
    { k: 'privBetrag', n: 'Privat: Jahresbetrag (ersetzt Sitzungen)', w: 'h' },
    { k: 'ausfall', n: 'Ausfallhonorar (€/Jahr)', w: 'h' },
    { k: 'untervermietung', n: 'Untervermietung (€/Jahr)', w: 'k' },
    { k: 'lehre', n: 'Lehre/Supervision/SE (€/Jahr)', w: 'h' },
    { k: 'sonstEin', n: 'Sonstige Einnahmen (€/Jahr)', w: 'h' },
    { k: 'ausgaben', n: 'Betriebsausgaben (€/Jahr)', w: 'k' },
    { k: 'invest', n: 'Anschaffungen (€/Jahr)', w: 'k' },
    { k: 'afa', n: 'AfA (€/Jahr)', w: 'k' },
    { grp: 'Private Vorsorge' },
    { k: 'kvpv', n: 'Kranken-/Pflegeversicherung (€/Jahr)', w: 'v' },
    { k: 'pvw', n: 'Versorgungswerk (€/Jahr)', w: 'v' },
    { k: 'versich', n: 'BU, KTG, weitere (€/Jahr)', w: 'v' },
    { grp: 'Steuerliche Lage' },
    { k: 'zusammen', n: 'Zusammenveranlagung (1 = ja)' },
    { k: 'partnerEink', n: 'Partnerin: Einkünfte (€/Jahr)' },
    { k: 'partnerVorsorge', n: 'Partnerin: Vorsorgeabzug (€/Jahr)' },
    { k: 'kist', n: 'Kirchensteuer (1 = ja)' }
  ];
  function szJahrLeer() {
    var o = {}; SZ_FELDER.forEach(function (f) { if (f.k) o[f.k] = 0; });
    o.wochen = 42; o.kist = 1; return o;
  }
  function szNeu(name) {
    var cur = new Date().getFullYear(), jahre = {};
    for (var y = cur + 1; y <= cur + 5; y++) jahre[y] = szJahrLeer();
    return { id: uid(), name: name || 'Basis', wachstum: { h: 0.02, k: 0.02, v: 0.03 }, jahre: jahre };
  }
  function szRechne(sz, y) {
    var j = sz.jahre[y], W = nz(j.wochen);
    var kvn = nz(j.kvnBetrag) > 0 ? nz(j.kvnBetrag) : nz(j.kvnSitz) * nz(j.kvnHon) * W;
    var priv = nz(j.privBetrag) > 0 ? nz(j.privBetrag) : nz(j.privSitz) * nz(j.privHon) * W;
    var umsatz = kvn + priv + nz(j.ausfall) + nz(j.untervermietung) + nz(j.lehre) + nz(j.sonstEin);
    var gewinn = umsatz - nz(j.ausgaben) - nz(j.afa);
    var zus = nz(j.zusammen) === 1, kist = nz(j.kist) === 1;
    var eingabe = function (kistGezahlt) {
      return {
        jahr: +y, inflation: D.settings.inflation, zusammen: zus, kistSatz: D.settings.kistSatz,
        a: { gewinn: gewinn, vorsorge: { pvw: nz(j.pvw), kvBasis: nz(j.kvpv), sonstige: nz(j.versich) }, kistPflicht: kist, kistGezahlt: kistGezahlt },
        b: { sonstigeEinkuenfte: nz(j.partnerEink), vorsorge: { kvBasis: nz(j.partnerVorsorge) }, kistPflicht: kist }
      };
    };
    var r = Steuer.berechne(eingabe(0));
    r = Steuer.berechne(eingabe(r.kist));
    var cash = umsatz - nz(j.ausgaben) - nz(j.invest) + (zus ? nz(j.partnerEink) - nz(j.partnerVorsorge) : 0);
    var verf = cash - r.gesamt - nz(j.kvpv) - nz(j.pvw) - nz(j.versich);
    return { umsatz: umsatz, gewinn: gewinn, R: r, verfuegbar: verf };
  }
  function szFortschreiben(sz) {
    var ys = Object.keys(sz.jahre).map(Number).sort();
    if (ys.length < 2) return;
    var basis = sz.jahre[ys[0]];
    ys.slice(1).forEach(function (y, i) {
      var n = i + 1, ziel = {};
      SZ_FELDER.forEach(function (f) {
        if (!f.k) return;
        var v = nz(basis[f.k]);
        if (f.w) v = Math.round(v * Math.pow(1 + nz(sz.wachstum[f.w]), n) * 100) / 100;
        // PVW und KV/PV-Höchstbeitrag: bis zum letzten bekannten Jahr aus den Rechengrößen, danach mit der Steigerungsrate
        if ((f.k === 'pvw' || f.k === 'kvpv') && ys[0] < RG_LETZTES) {
          var bek = Math.min(y, RG_LETZTES), b0 = beitragFuerJahr(f.k, nz(basis[f.k]), ys[0], bek);
          if (b0 !== null) v = Math.round(b0 * Math.pow(1 + nz(sz.wachstum[f.w]), y - bek) * 100) / 100;
        }
        // PVW mit Beitragsplan (Ende der Ermäßigung, Regelpflichtbeitrag)
        if (f.k === 'pvw' && pvwPlanAktiv()) v = Math.round(pvwPlanJahr(y, nz(sz.wachstum[f.w])));
        ziel[f.k] = v;
      });
      sz.jahre[y] = ziel;
    });
  }

  // ---------------------------------------------------------------- CSV
  function erkenneTrenner(zeilen) {
    var kand = [';', ',', '\t'], best = ';', bestN = -1;
    kand.forEach(function (c) {
      var n = zeilen.slice(0, 20).reduce(function (s, z) { return s + splitCSV(z, c).length; }, 0);
      if (n > bestN) { bestN = n; best = c; }
    });
    return best;
  }
  function splitCSV(zeile, t) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < zeile.length; i++) {
      var c = zeile[i];
      if (q) {
        if (c === '"') { if (zeile[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === t) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map(function (s) { return s.trim(); });
  }
  function zeilenAus(text) {
    // Zeilenumbrüche innerhalb von Anführungszeichen erhalten
    var zeilen = [], cur = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (c === '"') q = !q;
      if ((c === '\n' || c === '\r') && !q) {
        if (c === '\r' && text[i + 1] === '\n') i++;
        zeilen.push(cur); cur = '';
      } else cur += c;
    }
    if (cur) zeilen.push(cur);
    return zeilen.filter(function (z) { return z.trim() !== ''; });
  }
  function parseBetrag(s) {
    if (s == null) return NaN;
    s = String(s).replace(/\s|€|EUR/gi, '');
    if (!s) return NaN;
    var neg = false;
    if (/[-−]$/.test(s)) { neg = true; s = s.slice(0, -1); }
    if (/S$/i.test(s)) { neg = true; s = s.slice(0, -1); } else if (/H$/i.test(s)) s = s.slice(0, -1);
    if (/^[-−]/.test(s)) { neg = !neg; s = s.slice(1); }
    if (/^\+/.test(s)) s = s.slice(1);
    var lk = s.lastIndexOf(','), lp = s.lastIndexOf('.');
    if (lk > lp) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
    var n = parseFloat(s);
    return isNaN(n) ? NaN : (neg ? -n : n);
  }
  function parseDatum(s) {
    s = String(s || '').trim();
    var m;
    if ((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/))) {
      var y = +m[3]; if (y < 100) y += 2000;
      return y + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    }
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    return null;
  }
  function normIBAN(s) { return String(s || '').replace(/\s/g, '').toUpperCase(); }
  // § 11 EStG: regelmäßige Zahlung kurz nach/vor dem Jahreswechsel, deren Zweck den Dezember bzw. Januar nennt
  // (z. B. „Abschlag Dezember 2026“ am 4.1.2027) gehört in das Jahr, für das sie gezahlt wird.
  function zehnTageJahr(b) {
    var y = +b.datum.slice(0, 4), m = +b.datum.slice(5, 7), d = +b.datum.slice(8, 10), t = String(b.text || '');
    if (m === 1 && d <= 10 && new RegExp('dezember\\s*' + (y - 1), 'i').test(t)) return y - 1;
    if (m === 12 && d >= 22 && new RegExp('januar\\s*' + (y + 1), 'i').test(t)) return y + 1;
    return 0;
  }
  function zehnTageHinweis(b) {
    if (!b.steuerjahr || gruppe(b.kat) === 'steuer' || +b.steuerjahr === +b.datum.slice(0, 4)) return;
    var m = +b.datum.slice(5, 7), d = +b.datum.slice(8, 10);
    if (!((m === 12 && d >= 22) || (m === 1 && d <= 10)))
      toast('Hinweis: Ein anderes Steuerjahr gilt nur für regelmäßige Zahlungen zwischen 22.12. und 10.1. (§ 11 EStG).');
  }
  function importSchluessel(b) {
    return b.datum + '|' + b.betrag.toFixed(2) + '|' + (normIBAN(b.iban) || '') + '|' + String(b.text || '').replace(/\s+/g, ' ').slice(0, 60).toLowerCase();
  }
  function regelFuer(b) {
    for (var i = 0; i < D.regeln.length; i++) {
      var r = D.regeln[i], m = String(r.muster || '').toLowerCase().trim();
      if (!m) continue;
      if (r.feld === 'iban' && normIBAN(b.iban) && normIBAN(b.iban) === normIBAN(r.muster)) return r;
      if (r.feld === 'name' && String(b.gegenpartei || '').toLowerCase().indexOf(m) >= 0) return r;
      if (r.feld === 'text' && String(b.text || '').toLowerCase().indexOf(m) >= 0) return r;
      if (r.feld === 'art' && String(b.art || '').toLowerCase().indexOf(m) >= 0) return r;
      if (r.feld === 'alle' && (String(b.gegenpartei || '') + ' ' + String(b.text || '') + ' ' + String(b.art || '')).toLowerCase().indexOf(m) >= 0) return r;
    }
    return null;
  }
  function regelnAnwenden(nurLeere) {
    var n = 0;
    D.buchungen.forEach(function (b) {
      if (nurLeere && b.kat) return;
      var r = regelFuer(b);
      if (r && b.kat !== r.kat) { b.kat = r.kat; n++; }
    });
    return n;
  }

  // ---------------------------------------------------------------- UI-Grundgerüst
  var ICON = {
    heute: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>',
    planen: '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M15.5 8.5l-2 5-5 2 2-5z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>',
    gesamt: '<path d="M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0zM8 21h8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    eigenkapital: '<path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    alter: '<path d="M12 3v18M12 3c-4.4 0-8 3.6-8 8h16c0-4.4-3.6-8-8-8zM12 21c-1.7 0-2.5-1-2.5-2.2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    uebersicht: '<path d="M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z"/>',
    buchungen: '<path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    steuer: '<path d="M7 3h10l4 4v14H3V3h4zm2 6h6M9 13h6M9 17h4" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>',
    kvn: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    planung: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    daten: '<path d="M12 3c4.4 0 8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3V6c0-1.7 3.6-3 8-3zm8 3c0 1.7-3.6 3-8 3S4 7.7 4 6m16 6c0 1.7-3.6 3-8 3s-8-1.3-8-3" stroke="currentColor" stroke-width="2" fill="none"/>'
  };
  var ui = {
    tab: (location.hash || '').replace('#', ''),
    jahr: new Date().getFullYear(),
    filter: { monat: '', kat: '', suche: '', limit: 200 },
    auswahl: null, // null = Auswahlmodus aus; sonst { id: true }
    offen: {},     // aufgeklappte Detailbereiche
    wenn: { sitz: 0, urlaub: 0, ausg: 0 },
    szId: null
  };

  // Drei Hauptseiten für den Alltag; alle weiteren Bereiche liegen unter „Planen“ (Reihenfolge und Sichtbarkeit einstellbar)
  var HAUPT = ['heute', 'buchungen', 'planen'];
  var BEREICHE = ['uebersicht', 'steuer', 'kvn', 'gesamt', 'eigenkapital', 'alter', 'planung'];
  if (HAUPT.concat(BEREICHE, ['daten']).indexOf(ui.tab) < 0) ui.tab = 'heute';
  var BEREICH_NAME = { heute: 'Heute', planen: 'Planen', uebersicht: 'Übersicht', buchungen: 'Buchungen', steuer: 'Steuer', kvn: 'KVN', planung: 'Planung', alter: 'Altersvorsorge', eigenkapital: 'Eigenkapital', gesamt: 'Gesamtsicht', daten: 'Einstellungen' };
  function navOrdnung() {
    var s = D.settings.nav;
    if (!s || !s.order) s = D.settings.nav = { order: BEREICHE.slice(), aus: [] };
    BEREICHE.forEach(function (id) { if (s.order.indexOf(id) < 0) s.order.push(id); });
    s.order = s.order.filter(function (id) { return BEREICHE.indexOf(id) >= 0; });
    s.aus = (s.aus || []).filter(function (id) { return BEREICHE.indexOf(id) >= 0; });
    if (s.aus.length >= s.order.length) s.aus = [];   // mindestens ein Bereich bleibt sichtbar
    return s;
  }
  function sichtbareBereiche() { var s = navOrdnung(); return s.order.filter(function (id) { return s.aus.indexOf(id) < 0; }); }
  function navKnopf(id, extra) {
    return '<button data-tab="' + id + '"' + (ui.tab === id ? ' aria-current="page"' : '') + (extra || '') + '><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + ICON[id] + '</svg>' + BEREICH_NAME[id] + '</button>';
  }
  function navRendern() {
    // Handy: drei Hauptseiten; Desktop zusätzlich alle Bereiche und Einstellungen in der Seitenleiste
    var vis = sichtbareBereiche(), haupt = HAUPT.indexOf(ui.tab) >= 0;
    $('#tabs').innerHTML = HAUPT.map(function (id) { return navKnopf(id, id === 'planen' && !haupt && ui.tab !== 'daten' ? ' class="unter"' : ''); }).join('') +
      '<div class="nav-trenner nur-breit"></div>' + vis.map(function (id) { return navKnopf(id, ' class="nur-breit"'); }).join('') +
      '<div class="nav-trenner nur-breit"></div>' + navKnopf('daten', ' class="nur-breit"');
    document.body.dataset.ansicht = ui.tab; document.body.dataset.farbe = BEREICH_FARBE[ui.tab] || 'konto';
  }

  // Anpassen-Listen (Bereiche und Übersichtskarten): verschieben ↑↓, ein-/ausblenden
  function anpassenListe(was) {
    var s = was === 'nav' ? navOrdnung() : kartenOrdnung();
    var name = was === 'nav' ? function (id) { return BEREICH_NAME[id]; } : function (id) { return KARTEMAP[id].n; };
    var fest = [];
    var h = '<ul class="anpassen">';
    s.order.forEach(function (id, i) {
      var an = s.aus.indexOf(id) < 0, istFest = fest.indexOf(id) >= 0;
      h += '<li class="' + (an ? '' : 'aus') + '">' +
        '<label class="schalter"><input type="checkbox" data-anp="' + was + '" data-id="' + id + '"' + (an ? ' checked' : '') + (istFest ? ' disabled' : '') + '><i></i></label>' +
        '<span class="anpname">' + esc(name(id)) + '</span>' +
        '<button class="btn small" data-act="anp-hoch" data-was="' + was + '" data-id="' + id + '"' + (i === 0 || istFest ? ' disabled' : '') + ' aria-label="nach oben">↑</button>' +
        '<button class="btn small" data-act="anp-runter" data-was="' + was + '" data-id="' + id + '"' + (i === s.order.length - 1 || istFest ? ' disabled' : '') + ' aria-label="nach unten">↓</button></li>';
    });
    h += '</ul>';
    if (was === 'nav') h += '<p class="muted small">Reihenfolge und Auswahl auf der Seite „Planen“. Ausgeblendetes bleibt dort unter „Ausgeblendet“ erreichbar.</p>';
    else h += '<p class="muted small">Ausgeblendete Karten kannst du hier jederzeit wieder einschalten.</p>';
    return h;
  }
  function anpassenDialog(was) {
    var dlg = $('#dlg'); dlg.className = 'blatt'; dlg.onclose = null;
    dlg.innerHTML = '<div class="dhead"><h2>' + (was === 'nav' ? 'Bereiche ordnen' : 'Übersicht anpassen') + '</h2><button class="x" data-act="dlg-zu" aria-label="Schließen">×</button></div><div class="dbody" id="anp-body">' + anpassenListe(was) + '</div>';
    dlg.dataset.anp = was;
    if (!dlg.open) dlg.showModal();
  }
  function anpassenAendern(was, id, aktion, wert) {
    var s = was === 'nav' ? navOrdnung() : kartenOrdnung(), i = s.order.indexOf(id);
    if (aktion === 'hoch' && i > 0) { s.order.splice(i, 1); s.order.splice(i - 1, 0, id); }
    if (aktion === 'runter' && i < s.order.length - 1) { s.order.splice(i, 1); s.order.splice(i + 1, 0, id); }
    if (aktion === 'an') {
      if (!wert && was === 'nav' && s.order.filter(function (x) { return s.aus.indexOf(x) < 0; }).length <= 1) { toast('Mindestens ein Bereich bleibt sichtbar'); var body0 = $('#anp-body'); if (body0) body0.innerHTML = anpassenListe(was); render(); return; }
      s.aus = s.aus.filter(function (x) { return x !== id; }); if (!wert) s.aus.push(id);
    }
    save();
    var body = $('#anp-body'); if (body && $('#dlg').open) body.innerHTML = anpassenListe(was);
  }

  // Gemeinsame Bausteine für ruhige, tabellenarme Darstellung
  function wbr(t) { return String(t).replace(/\//g, '/<wbr>'); }
  var INFOS = {};
  function info(text, titel) {
    var k = 'i' + String(text).split('').reduce(function (a, c) { return (a * 31 + c.charCodeAt(0)) | 0; }, 7).toString(36);
    INFOS[k] = { t: text, h: titel || 'Erklärung' };
    return '<button type="button" class="infoknopf" data-act="info" data-k="' + k + '" aria-label="Erklärung" title="Erklärung">i</button>';
  }
  function infoBlatt(k) {
    var e = INFOS[k]; if (!e) return;
    var dlg = $('#dlg'); dlg.className = 'blatt'; dlg.onclose = null; delete dlg.dataset.blatt;
    dlg.innerHTML = '<div class="blattgriff"></div><div class="dhead"><h2>' + esc(e.h) + '</h2><button class="x" data-act="dlg-zu" aria-label="Schließen">×</button></div><div class="dbody infoblatt"><p>' + e.t + '</p></div>';
    if (!dlg.open) dlg.showModal();
  }
  function kopf(titel, infotext, infotitel) { return '<div class="khead"><h2>' + titel + '</h2>' + (infotext ? info(infotext, infotitel || String(titel).replace(/<[^>]+>/g, '')) : '') + '</div>'; }
  function zliste(zeilen) {
    return '<div class="zliste">' + zeilen.filter(Boolean).map(function (z) {
      return '<div class="zrow ' + (z[2] || '') + '"><span>' + z[0] + '</span><b>' + z[1] + '</b></div>';
    }).join('') + '</div>';
  }
  function gruppeKarte(id, titel, zusammenfassung, inhalt, offen) {
    var auf = ui.offen[id] !== undefined ? ui.offen[id] : !!offen;
    return '<details class="mehr card" data-auf="' + id + '"' + (auf ? ' open' : '') + '><summary><span><span class="gt">' + titel + '</span>' + (zusammenfassung ? '<small>' + zusammenfassung + '</small>' : '') + '</span></summary><div class="mehrinhalt">' + inhalt + '</div></details>';
  }
  function feldZeile(pfad, wert, label, hilfe) {
    return '<label class="fz"><span>' + label + (hilfe ? '<small>' + hilfe + '</small>' : '') + '</span><input type="number" step="any" inputmode="decimal" data-bind="' + pfad + '" value="' + (wert === 0 || wert ? wert : '') + '" placeholder="0"></label>';
  }

  function jahreRendern() {
    var cur = new Date().getFullYear(), set = {};
    set[cur] = 1; set[cur - 1] = 1;
    D.buchungen.forEach(function (b) { set[+b.datum.slice(0, 4)] = 1; });
    Object.keys(D.steuer).forEach(function (y) { set[y] = 1; });
    var ys = Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
    $('#jahr').innerHTML = ys.map(function (y) { return '<option' + (y === ui.jahr ? ' selected' : '') + '>' + y + '</option>'; }).join('');
  }

  // Auf dem Handy liegen die Bereiche der Leiste nebeneinander und rasten beim Wischen ein
  // (natives Scroll-Snapping wie in „Dein Leben“: folgt dem Finger, flüssig wie eine native App).
  function seitenModus() { return schmal() && HAUPT.indexOf(ui.tab) >= 0; }
  ui.scroll = {};
  function seitenScrollMerken() {
    $$('#pager .page').forEach(function (p) { ui.scroll[p.dataset.seite] = p.scrollTop; });
  }
  function render() {
    var ae = document.activeElement;
    var fokus = ae && ae.dataset ? (ae.dataset.bind || ae.id || null) : null;
    var m = $('#main');
    darstellungAnwenden(); navRendern(); jahreRendern(); statusAnzeigen();
    if (seitenModus()) {
      seitenScrollMerken();
      var ids = HAUPT;
      document.body.classList.add('paged');
      kopfHoehe();
      m.innerHTML = '<div class="pager" id="pager">' + ids.map(function (k) {
        return '<section class="page" data-seite="' + k + '"><div class="pageinhalt">' + VIEWS[k]() + '</div></section>';
      }).join('') + '</div>';
      var pg = $('#pager');
      ui.springen = true;
      pg.scrollLeft = ids.indexOf(ui.tab) * pg.clientWidth;
      $$('.page', pg).forEach(function (p) { p.scrollTop = ui.scroll[p.dataset.seite] || 0; });
      setTimeout(function () { ui.springen = false; }, 60);
    } else {
      var scroll = window.scrollY;
      document.body.classList.remove('paged');
      var unter = HAUPT.indexOf(ui.tab) < 0;
      m.innerHTML = (unter ? '<button class="zurueck nur-schmal" data-act="zurueck"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Zurück</button>' : '') + (VIEWS[ui.tab] || VIEWS.heute)();
      window.scrollTo(0, scroll);
    }
    if (fokus) {
      var el = $('[data-bind="' + fokus + '"]', m) || document.getElementById(fokus);
      if (el && el !== document.body) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignorieren */ } }
    }
    bindCharts();
    var zw = $('#zw-liste');
    if (zw) idbGet('zwischenstaende').then(function (l) {
      l = l || [];
      zw.innerHTML = l.length ? l.map(function (x, i) {
        return '<div class="zahlung"><span><b>' + new Date(x.t).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '</b><small>' + esc(x.grund) + ' · ' + x.n + ' Buchungen</small></span><button class="btn small" data-act="zw-laden" data-i="' + i + '">Zurückholen</button></div>';
      }).join('') : '<p class="muted small">Noch keine. Die App legt automatisch einen an, bevor Daten ersetzt oder gelöscht werden.</p>';
    }).catch(function () {});
    var ps = $('#persist-status');
    if (ps && navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(function (p) { ps.textContent = p ? 'Speicher dauerhaft ✓' : 'Speicher nicht dauerhaft bestätigt · Sicherungen sind wichtig'; });
    var dlg = $('#dlg');
    if (dlg && dlg.open && dlg.dataset.blatt && $('#blatt-body')) {
      var fb = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.bind : null;
      $('#blatt-body').innerHTML = karteBlattInhalt(dlg.dataset.blatt);
      if (fb) { var e2 = $('#blatt-body [data-bind="' + fb + '"]'); if (e2) e2.focus({ preventScroll: true }); }
    }
  }
  function kopfHoehe() { var t = $('.topbar'); if (t) document.documentElement.style.setProperty('--kopf', t.offsetHeight + 'px'); }
  // Leiste ohne Neuaufbau an die aktuelle Seite anpassen
  function navSync() {
    document.body.dataset.ansicht = ui.tab; document.body.dataset.farbe = BEREICH_FARBE[ui.tab] || 'konto';
    $$('#tabs [data-tab]').forEach(function (b) { if (b.dataset.tab === ui.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  }
  function zuSeite(k) {
    var pg = $('#pager'), ids = HAUPT;
    var vonSeite = ids.indexOf(ui.tab) >= 0, zuUnterseite = ids.indexOf(k) < 0;
    ui.tab = k;
    // Einstellungen und ausgeblendete Bereiche wirken wie Unterseiten: Zurück führt zur vorherigen Seite
    // Kommt der Wechsel aus einem gerade geschlossenen Blatt (z. B. „Mehr“), dessen Verlaufseintrag weiterverwenden
    if (history.state && history.state.fk === 'blatt' && !$('#dlg').open) history.replaceState({ fk: vonSeite && zuUnterseite ? 'unterseite' : 'seite' }, '', '#' + k);
    else if (vonSeite && zuUnterseite) history.pushState({ fk: 'unterseite' }, '', '#' + k);
    else history.replaceState(history.state, '', '#' + k);
    if (pg && seitenModus()) {
      ui.springen = true; clearTimeout(ui.springT); ui.springT = setTimeout(function () { ui.springen = false; }, 700);
      navSync();
      var ziel = ids.indexOf(k) * pg.clientWidth;
      if (Math.abs(pg.scrollLeft - ziel) < 2) { var p = $('.page[data-seite="' + k + '"]'); if (p) p.scrollTo({ top: 0, behavior: 'smooth' }); }
      else pg.scrollTo({ left: ziel, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    if (pg) seitenScrollMerken();
    render(); window.scrollTo(0, 0);
  }
  // Aktive Seite aus der Scrollposition ableiten (ohne Neuaufbau)
  document.addEventListener('scroll', function (e) {
    var pg = e.target; if (!pg || pg.id !== 'pager' || ui.springen) return;
    var k = HAUPT[Math.round(pg.scrollLeft / pg.clientWidth)];
    if (k && k !== ui.tab) { ui.tab = k; history.replaceState(null, '', '#' + k); navSync(); }
  }, true);
  document.addEventListener('scrollend', function (e) { if (e.target && e.target.id === 'pager') ui.springen = false; }, true);
  var warSchmal = schmal();
  window.addEventListener('resize', function () {
    kopfHoehe();
    if (schmal() !== warSchmal) { warSchmal = schmal(); render(); return; }
    var pg = $('#pager'); if (pg && !ui.springen) pg.scrollLeft = HAUPT.indexOf(ui.tab) * pg.clientWidth;
  });

  // ---------------------------------------------------------------- Bausteine
  function tile(label, wert, sub, cls) {
    return '<div class="tile ' + (cls || '') + '"><div class="label">' + label + '</div><div class="value">' + wert + '</div>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div>';
  }
  function zahlFeld(pfad, wert, label, hilfe) {
    return '<label class="f"><span>' + label + '</span><input type="number" step="0.01" inputmode="decimal" data-bind="' + pfad + '" value="' + (wert === 0 || wert ? wert : '') + '">' + (hilfe ? '<span class="muted small">' + hilfe + '</span>' : '') + '</label>';
  }
  function getPath(pfad) {
    return pfad.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, D);
  }
  function setPath(pfad, wert) {
    var teile = pfad.split('.'), o = D;
    if (teile[0] === 'steuer' && /^\d{4}$/.test(teile[1])) st(+teile[1]); // Steuerjahr vollständig anlegen
    for (var i = 0; i < teile.length - 1; i++) { if (o[teile[i]] == null) o[teile[i]] = {}; o = o[teile[i]]; }
    o[teile[teile.length - 1]] = wert;
  }

  // Säulendiagramm: Einnahmen vs. Ausgaben je Monat
  function monatsChart(mon) {
    var W = schmal() ? 380 : 640, H = 220, pl = 46, pr = 8, pt = 10, pb = 26;
    var max = Math.max(1, Math.max.apply(null, mon.map(function (m) { return Math.max(m.ein, m.aus); })));
    var step = schoeneSchritte(max);
    var top = Math.ceil(max / step) * step;
    var bw = (W - pl - pr) / 12, barW = Math.min(14, (bw - 10) / 2);
    var y = function (v) { return pt + (H - pt - pb) * (1 - Math.max(0, v) / top); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Einnahmen und Ausgaben je Monat">';
    for (var v = 0; v <= top + 1e-6; v += step) {
      s += '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
      s += '<g class="axis"><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + kurz(v) + '</text></g>';
    }
    mon.forEach(function (m, i) {
      var x0 = pl + i * bw + bw / 2;
      s += saeule(x0 - barW - 1, barW, y(m.ein), y(0), 'var(--series-1)');
      s += saeule(x0 + 1, barW, y(m.aus), y(0), 'var(--series-2)');
      s += '<g class="axis"><text x="' + x0 + '" y="' + (H - 8) + '" text-anchor="middle">' + MONATE[i] + '</text></g>';
      s += '<rect x="' + (pl + i * bw) + '" y="' + pt + '" width="' + bw + '" height="' + (H - pt - pb) + '" fill="transparent" data-tip="<b>' + MONATE[i] + '</b><br>Einnahmen ' + esc(eur(m.ein)) + '<br>Ausgaben ' + esc(eur(m.aus)) + '<br>Saldo ' + esc(eur(m.ein - m.aus)) + '"/>';
    });
    s += '</svg>';
    return '<div class="legend"><span><i style="background:var(--series-1)"></i>Einnahmen Praxis</span><span><i style="background:var(--series-2)"></i>Ausgaben Praxis (inkl. Anschaffungen)</span></div><div class="chart">' + s + '<div class="tip"></div></div>';
  }
  function saeule(x, w, yTop, yBase, farbe) {
    var h = Math.max(0, yBase - yTop); if (h < 0.5) return '';
    var r = Math.min(4, h, w / 2);
    return '<path fill="' + farbe + '" d="M' + x + ' ' + yBase + 'V' + (yTop + r) + 'Q' + x + ' ' + yTop + ' ' + (x + r) + ' ' + yTop + 'H' + (x + w - r) + 'Q' + (x + w) + ' ' + yTop + ' ' + (x + w) + ' ' + (yTop + r) + 'V' + yBase + 'Z"/>';
  }
  function schmal() { return window.innerWidth < 760; }
  function schoeneSchritte(max) {
    var roh = max / 4, p = Math.pow(10, Math.floor(Math.log10(roh))), n = roh / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }
  function kurz(v) {
    var a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio';
    if (a >= 1e3) return (v / 1e3).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' T';
    return Math.round(v).toLocaleString('de-DE');
  }
  // Liniendiagramm: verfügbarer Betrag je Monat in den Szenarien
  function linienChart(serien, jahre) {
    var W = schmal() ? 380 : 640, H = 220, pl = 52, pr = 16, pt = 12, pb = 26;
    var alle = []; serien.forEach(function (s) { s.werte.forEach(function (v) { alle.push(v); }); });
    if (!alle.length) return '';
    var min = Math.min(0, Math.min.apply(null, alle)), max = Math.max(1, Math.max.apply(null, alle));
    var step = schoeneSchritte(max - min), lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    var x = function (i) { return jahre.length === 1 ? (pl + W - pr) / 2 : pl + (W - pl - pr) * i / (jahre.length - 1); };
    var y = function (v) { return pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo)); };
    var farben = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'];
    farben = serien.map(function (se, n) { return se.f || farben[n]; });
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Verfügbar pro Monat je Szenario">';
    for (var v = lo; v <= hi + 1e-6; v += step) {
      s += '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
      s += '<g class="axis"><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + kurz(v) + '</text></g>';
    }
    jahre.forEach(function (j, i) { s += '<g class="axis"><text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + j + '</text></g>'; });
    serien.forEach(function (se, si) {
      var d = se.werte.map(function (v, i) { return (i ? 'L' : 'M') + x(i) + ' ' + y(v); }).join('');
      s += '<path d="' + d + '" fill="none" stroke="' + farben[si] + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      se.werte.forEach(function (v, i) { s += '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="4" fill="' + farben[si] + '" stroke="var(--surface)" stroke-width="2"/>'; });
    });
    jahre.forEach(function (j, i) {
      var w = (W - pl - pr) / Math.max(1, jahre.length - 1);
      var tip = '<b>' + j + '</b>' + serien.map(function (se) { return '<br>' + esc(se.name) + ': ' + esc(eur(se.werte[i])); }).join('');
      s += '<rect x="' + (x(i) - w / 2) + '" y="' + pt + '" width="' + w + '" height="' + (H - pt - pb) + '" fill="transparent" data-tip="' + tip + '"/>';
    });
    s += '</svg>';
    var leg = serien.length > 1 ? '<div class="legend">' + serien.map(function (se, si) { return '<span><i style="background:' + farben[si] + '"></i>' + esc(se.name) + '</span>'; }).join('') + '</div>' : '';
    return leg + '<div class="chart">' + s + '<div class="tip"></div></div>';
  }
  function bindCharts() {
    $$('.chart').forEach(function (c) {
      var tip = $('.tip', c);
      var zeigen = function (e) {
        var t = e.target.closest('[data-tip]');
        if (!t) { tip.style.display = 'none'; return; }
        tip.innerHTML = t.getAttribute('data-tip');
        tip.style.display = 'block';
        var r = c.getBoundingClientRect(), pt = e.touches ? e.touches[0] : e;
        var xx = pt.clientX - r.left + 12, yy = pt.clientY - r.top - 10;
        if (xx + tip.offsetWidth > r.width) xx = pt.clientX - r.left - tip.offsetWidth - 12;
        tip.style.left = Math.max(0, xx) + 'px'; tip.style.top = Math.max(0, yy) + 'px';
      };
      c.addEventListener('mousemove', zeigen);
      c.addEventListener('touchstart', zeigen, { passive: true });
      c.addEventListener('mouseleave', function () { tip.style.display = 'none'; });
    });
  }

  // ---------------------------------------------------------------- Ansicht: Übersicht
  // Aufbau nach „Progressive Disclosure“: drei Antworten oben, Details zum Aufklappen darunter.
  function aufklapp(id, titel, inhalt, offen) {
    var auf = ui.offen[id] !== undefined ? ui.offen[id] : !!offen;
    return '<details class="mehr card" data-auf="' + id + '"' + (auf ? ' open' : '') + '><summary><span>' + titel + '</span></summary><div class="mehrinhalt">' + inhalt + '</div></details>';
  }
  // Fortschrittsring (SVG); teile = [{ wert: 0..1, farbe }]
  function ring(teile, mitte, unter) {
    var r = 42, U = 2 * Math.PI * r, off = 0;
    var s = '<svg viewBox="0 0 100 100" class="ring" aria-hidden="true"><circle cx="50" cy="50" r="' + r + '" class="ringbahn"/>';
    teile.forEach(function (t) {
      var w = Math.max(0, Math.min(1 - off, t.wert));
      if (w > 0.001) s += '<circle cx="50" cy="50" r="' + r + '" class="ringteil" stroke="' + t.farbe + '" stroke-dasharray="' + (w * U) + ' ' + U + '" stroke-dashoffset="' + (-off * U) + '" transform="rotate(-90 50 50)"/>';
      off += w;
    });
    return '<div class="ringbox">' + s + '</svg><div class="ringtext"><b>' + mitte + '</b>' + (unter ? '<span>' + unter + '</span>' : '') + '</div></div>';
  }
  function hatJahr(y) { return D.buchungen.some(function (b) { return +b.datum.slice(0, 4) === y; }); }
  function zielFuer(Y) {
    var z = D.ziele[Y] && nz(D.ziele[Y].gewinn);
    if (z > 0) return { wert: z, quelle: 'ziel' };
    if (hatJahr(Y - 1)) { var v = auswertung(Y - 1).P.gewinn; if (v > 0) return { wert: v, quelle: 'vorjahr' }; }
    return null;
  }
  function honorar() { return nz(D.settings.honorar) || nz(D.hochrechnung.kvnHon) || 0; }

  // Kleine, ruhige Momente: einmalig vermerken und freundlich melden
  function meilenstein(key, text) {
    if (D.meilensteine[key]) return false;
    D.meilensteine[key] = isoHeute();
    setTimeout(function () { save(true); toast(text); }, 400);
    return true;
  }

  function antwortBleibt(A) {
    var basis = A.P.ein + Math.max(0, A.lohnNetto) + Math.max(0, A.partnerNetto);
    var teile = [
      { n: 'Kosten', w: A.P.aus + A.P.inv, f: 'var(--teil-kosten)' },
      { n: 'Steuern', w: A.R.gesamt, f: 'var(--teil-steuer)' },
      { n: 'Vorsorge', w: A.vorsorgeJahr.gesamt, f: 'var(--teil-vorsorge)' },
      { n: 'Dir', w: Math.max(0, A.verfuegbar), f: 'var(--teil-bleibt)' }
    ];
    var h = '<div class="antwort"><div class="frage">' + (A.vergangen ? 'Was ist ' + A.Y + ' geblieben?' : 'Was bleibt mir?') + '</div>';
    h += '<div class="gross">' + eur(A.verfuegbar / 12) + ' <small>/ Monat</small></div>' +
      '<p class="satz klein">' + (A.verfuegbar < 0 ? 'Nach Steuern und Vorsorge reicht es nicht ganz – die Details zeigen, woran es liegt.' : 'Im Jahr ' + eur(A.verfuegbar) + ' · nach Steuern, Kranken- und Altersvorsorge' + (st(A.Y).zusammen ? ' (Haushalt)' : '')) + '</p>';
    if (basis > 0) {
      h += '<div class="euro" role="img" aria-label="Aufteilung jedes Euros">' + teile.map(function (t) {
        var a = Math.max(0, t.w) / basis; return a > 0.004 ? '<i style="width:' + (a * 100).toFixed(2) + '%;background:' + t.f + '"></i>' : '';
      }).join('') + '</div><div class="euroleg">' + teile.map(function (t) {
        return '<span><small><i style="background:' + t.f + '"></i>' + t.n + '</small><b>' + Math.round(Math.max(0, t.w) / basis * 100) + ' ct</b></span>';
      }).join('') + '</div><p class="muted small euronote">je Euro, der hereinkommt' + (A.lohnNetto > 0 ? ' (Praxis und Anstellung)' : '') + '</p>';
    }
    return h + '</div>';
  }

  // Kompakte Kacheln (Entwurf B); Details öffnen sich als Blatt von unten
  function steuerZahlen(A) {
    var S = st(A.Y), L = S.lohn;
    var bezahlt = A.bezahlt.est + A.bezahlt.soli + A.bezahlt.kist + nz(L.lohnsteuer) + nz(L.soli) + nz(L.kist);
    var offen = A.nochZuZahlen, bedarf = bezahlt + offen;
    var ruecklage = A.Y === new Date().getFullYear() ? nz(D.ruecklage.betrag) : 0, gedecktR = Math.min(ruecklage, offen);
    return { bezahlt: bezahlt, offen: offen, bedarf: bedarf, gedecktR: gedecktR, quote: bedarf > 0 ? (bezahlt + gedecktR) / bedarf : 1 };
  }
  function kachelSteuer(A) {
    var z = steuerZahlen(A), luecke = z.offen - z.gedecktR;
    var h = '<div class="frage">Steuer</div>' +
      ring([{ wert: z.bedarf > 0 ? z.bezahlt / z.bedarf : 0, farbe: 'var(--teil-steuer)' }, { wert: z.bedarf > 0 ? z.gedecktR / z.bedarf : 0, farbe: 'var(--accent)' }],
        Math.round(Math.min(1, z.quote) * 100) + ' %', 'gedeckt');
    if (A.vergangen) h += '<div class="kzeile">' + eur(A.R.gesamt) + ' im Jahr</div>';
    else if (z.quote >= 0.995) { h += '<div class="kzeile"><span class="haken">✓</span> gut vorgesorgt</div>'; }
    else h += '<div class="kzeile">noch <b>' + eur(luecke / A.monateRest) + '</b> / Monat</div>';
    return '<div class="card k-steuer halb tippbar" data-act="karte-blatt" data-k="steuer" role="button" tabindex="0" aria-label="Steuerrücklage im Detail">' + h + '</div>';
  }
  function kachelKurs(A) {
    var z = zielFuer(A.Y), h = '<div class="frage">Kurs</div>';
    if (!z) {
      h += '<div class="kgross">' + eur(A.P.gewinn) + '</div><div class="kzeile">Gewinn hochgerechnet</div><div class="kzeile akzent">Ziel festlegen ›</div>';
    } else {
      var diff = (A.vergangen ? A.I.gewinn : A.P.gewinn) - z.wert, ist = A.I.gewinn;
      var anteil = Math.max(0, Math.min(1, ist / z.wert)), soll = A.vergangen ? 1 : Math.max(0, Math.min(1, A.t));
      h += '<div class="kgross">' + (diff >= 0 ? '+' : '−') + eur(Math.abs(diff)) + '</div><div class="kzeile">' + (diff >= 0 ? 'über' : 'unter') + ' ' + (z.quelle === 'ziel' ? 'Ziel' : 'Vorjahr') + '</div>' +
        '<div class="kursbar"><i style="width:' + (anteil * 100).toFixed(1) + '%"></i>' + (!A.vergangen && A.t < 1 ? '<em style="left:' + (soll * 100).toFixed(1) + '%"></em>' : '') + '</div>' +
        '<div class="kzeile klein">' + (z.quelle === 'ziel' ? 'Ziel ' : 'Vorjahr ') + eur(z.wert) + '</div>';
    }
    return '<div class="card k-kurs halb tippbar" data-act="karte-blatt" data-k="kurs" role="button" tabindex="0" aria-label="Kurs im Detail">' + h + '</div>';
  }
  function karteBlattInhalt(k) {
    var B = { 'h-monat': blattMonat, 'h-abw': blattAbw, 'h-steuer': blattSteuer, 'h-ek': blattEk, 'h-stand': blattStand, 'h-umb': blattUmb, 'h-meilen': blattMeilen, 'h-dauer': blattDauer, 'h-dauer1': blattDauer1, 'h-abb': blattAbbuchung, 'h-ms': blattMs };
    if (B[k]) return B[k]();
    var A = auswertung(ui.jahr);
    return k === 'steuer' ? antwortSteuer(A) : antwortKurs(A);
  }
  function karteBlatt(k) {
    var dlg = $('#dlg'); dlg.className = 'blatt'; dlg.onclose = function () { delete dlg.dataset.blatt; };
    dlg.dataset.blatt = k;
    dlg.dataset.farbe = { steuer: 'steuer', 'h-steuer': 'steuer', 'h-ek': 'haus', 'h-umb': 'haus', 'h-dauer': 'konto', 'h-dauer1': 'konto', 'h-abb': 'konto', 'h-stand': 'konto', 'h-abw': 'abw', 'h-meilen': 'praxis', 'h-ms': 'praxis' }[k] || 'geld';
    dlg.innerHTML = '<div class="blattgriff"></div><div class="dhead"><h2>' + BLATT_TITEL[k] + (k.indexOf('h-') === 0 ? '' : ' ' + ui.jahr) + '</h2><button class="x" data-act="dlg-zu" aria-label="Schließen">×</button></div><div class="dbody" id="blatt-body">' + karteBlattInhalt(k) + '</div>';
    if (!dlg.open) dlg.showModal();
  }

  function antwortSteuer(A) {
    var S = st(A.Y), L = S.lohn;
    var lohnAbzug = nz(L.lohnsteuer) + nz(L.soli) + nz(L.kist);
    var bezahlt = A.bezahlt.est + A.bezahlt.soli + A.bezahlt.kist + lohnAbzug;
    var offen = A.nochZuZahlen;
    var bedarf = bezahlt + offen;
    var aktuell = A.Y === new Date().getFullYear();
    var ruecklage = aktuell ? nz(D.ruecklage.betrag) : 0;
    var gedecktR = Math.min(ruecklage, offen);
    var quote = bedarf > 0 ? (bezahlt + gedecktR) / bedarf : 1;
    var h = '<div class="antwort"><div class="frage">Reicht meine Steuerrücklage?</div><div class="antwortzeile">';
    h += ring([{ wert: bedarf > 0 ? bezahlt / bedarf : 0, farbe: 'var(--teil-steuer)' }, { wert: bedarf > 0 ? gedecktR / bedarf : 0, farbe: 'var(--teil-ruecklage)' }],
      Math.round(Math.min(1, quote) * 100) + ' %', 'gedeckt');
    var kurz = A.vergangen ? 'Steuer ' + A.Y + ': <b>' + eur(A.R.gesamt) + '</b>' :
      'Voraussichtlich <b>' + eur(A.R.gesamt) + '</b> Steuern für ' + A.Y + '.<br><span class="muted">Bezahlt ' + eur(bezahlt) + (ruecklage ? ' · zurückgelegt ' + eur(gedecktR) : '') + '</span>';
    h += '<p class="satz">' + kurz + '</p></div><div>';
    if (A.vergangen) {
      h += '<p class="satz">' + (A.R.offenGesamt > 0 ? 'Laut Rechnung sind noch etwa <b>' + eur(A.R.offenGesamt) + '</b> offen (Nachzahlung mit dem Bescheid).' : A.R.offenGesamt < 0 ? 'Voraussichtlich gibt es <b>' + eur(-A.R.offenGesamt) + '</b> zurück.' : 'Alles bezahlt.') + '</p>';
    } else if (quote >= 0.995) {
      h += '<p class="satz"><span class="haken">✓</span> <b>Gut vorgesorgt.</b> Alles bezahlt oder zurückgelegt.</p>';
    } else {
      var luecke = offen - gedecktR;
      h += '<p class="satz">Es fehlen noch <b>' + eur(luecke) + '</b> – das sind <b>' + eur(luecke / A.monateRest) + ' pro Monat</b> bis Jahresende.</p>';
    }
    if (A.R.offenGesamt < -50 && !A.vergangen) h += '<p class="muted small">Nach heutigem Stand gibt es voraussichtlich etwa ' + eur(-A.R.offenGesamt) + ' Erstattung.</p>';
    if (aktuell) h += '<label class="inline-f">Zurückgelegt für Steuern <input type="number" inputmode="decimal" step="100" data-bind="ruecklage.betrag" value="' + (ruecklage || '') + '" placeholder="0"> €</label>';
    h += '<p class="muted small">Faustregel: von jedem Euro Gewinn etwa ' + Math.round(A.ruecklageQuote * 100) + ' Cent zur Seite legen.</p>';
    return h + '</div></div>';
  }

  function antwortKurs(A) {
    var Y = A.Y, z = zielFuer(Y);
    var h = '<div class="antwort"><div class="frage">Bin ich auf Kurs?</div>';
    var zielFeld = '<label class="inline-f">Mein Gewinnziel ' + Y + ' <input type="number" inputmode="decimal" step="1000" data-bind="ziele.' + Y + '.gewinn" value="' + ((D.ziele[Y] && D.ziele[Y].gewinn) || '') + '" placeholder="' + (z && z.quelle === 'vorjahr' ? Math.round(z.wert) : 'z. B. 60000') + '"> €</label>';
    if (!z) {
      return h + '<p class="satz">Hochrechnung für ' + Y + ': <b>' + eur(A.P.gewinn) + '</b> Gewinn. Leg ein Ziel fest, dann zeige ich dir, ob du im Plan liegst.</p>' + zielFeld + '</div>';
    }
    var soll = A.vergangen ? z.wert : z.wert * Math.min(1, A.t);
    var ist = A.I.gewinn, prog = A.P.gewinn, diff = prog - z.wert;
    var anteil = Math.max(0, Math.min(1.15, ist / z.wert)), sollA = Math.max(0, Math.min(1, soll / z.wert));
    h += '<div class="kursbar" role="img" aria-label="Fortschritt zum Gewinnziel"><i style="width:' + (Math.min(1, anteil) * 100).toFixed(1) + '%"></i>' +
      (!A.vergangen && A.t < 1 ? '<em style="left:' + (sollA * 100).toFixed(1) + '%" title="Heute im Plan"></em>' : '') + '</div>' +
      '<div class="kursleg"><span>Bisher ' + eur(ist) + '</span><span>' + (z.quelle === 'ziel' ? 'Ziel ' : 'Vorjahr ') + eur(z.wert) + '</span></div>';
    var hon = honorar(), sitz = hon > 0 ? Math.round(Math.abs(diff) / hon) : 0;
    if (A.vergangen) {
      h += '<p class="satz">' + (ist >= z.wert ? '<span class="haken">✓</span> Ziel erreicht: ' : 'Ergebnis: ') + '<b>' + eur(ist) + '</b> Gewinn, ' + (ist >= z.wert ? eur(ist - z.wert) + ' mehr als ' : eur(z.wert - ist) + ' weniger als ') + (z.quelle === 'ziel' ? 'geplant' : 'im Vorjahr') + '.</p>';
    } else if (Math.abs(diff) < z.wert * 0.02) {
      h += '<p class="satz"><span class="haken">✓</span> <b>Genau im Plan.</b> Hochrechnung ' + eur(prog) + '.</p>';
    } else if (diff > 0) {
      h += '<p class="satz"><span class="haken">✓</span> Du liegst <b>' + eur(diff) + ' über</b> ' + (z.quelle === 'ziel' ? 'deinem Ziel' : 'dem Vorjahr') + ' (Hochrechnung ' + eur(prog) + ').</p>';
    } else {
      h += '<p class="satz">Hochrechnung ' + eur(prog) + ' – <b>' + eur(-diff) + ' unter</b> ' + (z.quelle === 'ziel' ? 'deinem Ziel' : 'dem Vorjahr') + (sitz ? ', das entspricht etwa ' + sitz + ' Sitzungen' : '') + '.</p>';
    }
    if (!A.vergangen && A.t < 1) h += '<p class="muted small">Der Strich zeigt, wo du heute bei gleichmäßigem Verlauf stündest. KV-Zahlungen kommen quartalsweise, daher schwankt das.</p>';
    return h + zielFeld + '</div>';
  }

  // Was wäre, wenn …: Regler direkt im Satz, Ergebnis nach Steuer sofort
  function wennRechne(A) {
    var w = ui.wenn, hon = honorar(), AW = nz(D.settings.arbeitswochen) || 42;
    var wochenUmsatz = ((A.prog.kvn || 0) + (A.prog.privat || 0)) / AW;
    var dUmsatz = w.sitz * hon * AW - w.urlaub * (wochenUmsatz + w.sitz * hon);
    var dGewinn = dUmsatz - w.ausg * 12;
    var e2 = JSON.parse(JSON.stringify(A.eingabe));
    e2.a.gewinn += dGewinn;
    var R2 = Steuer.berechne(e2);
    var dSteuer = R2.gesamt - A.R.gesamt;
    return { dGewinn: dGewinn, dSteuer: dSteuer, dNetto: dGewinn - dSteuer, hon: hon, AW: AW, wochenUmsatz: wochenUmsatz, grenz: A.R.grenz };
  }
  function wennErgebnis(A) {
    var r = wennRechne(A), w = ui.wenn;
    if (!w.sitz && !w.urlaub && !w.ausg) {
      var e1 = JSON.parse(JSON.stringify(A.eingabe)); e1.a.gewinn += 1000;
      var proEuro = 1 - (Steuer.berechne(e1).gesamt - A.R.gesamt) / 1000;
      return '<p class="wennerg">Schieb an den Reglern. <span class="muted">Zur Orientierung: Von jedem zusätzlichen Euro Gewinn blieben dir derzeit etwa <b>' + Math.round(Math.max(0, Math.min(1, proEuro)) * 100) + ' Cent</b>.</span></p>';
    }
    if (w.sitz && !r.hon) return '<p class="wennerg">Trag unten dein <b>Honorar je Sitzung</b> ein, dann rechne ich die zusätzlichen Sitzungen aus.</p>';
    var plus = r.dGewinn >= 0;
    var cent = r.dGewinn ? Math.round(r.dNetto / r.dGewinn * 100) : 0;
    return '<p class="wennerg">Dann hättest du im Jahr <b class="' + (plus ? 'pos' : 'neg') + '">' + eur(Math.abs(r.dGewinn)) + ' ' + (plus ? 'mehr' : 'weniger') + '</b> Gewinn. ' +
      (plus ? 'Davon gingen ' + eur(r.dSteuer) + ' an Steuern – <b>dir blieben ' + eur(r.dNetto) + '</b>' : 'Die Steuer sänke um ' + eur(-r.dSteuer) + ' – <b>dir blieben ' + eur(-r.dNetto) + ' weniger</b>') +
      ' (≈ ' + eur(Math.abs(r.dNetto) / 12) + ' im Monat).' + (cent && plus ? ' Von jedem zusätzlichen Euro bleiben ' + cent + ' Cent.' : '') + '</p>';
  }
  function kartenWenn(A) {
    var w = ui.wenn, hon = honorar(), AW = nz(D.settings.arbeitswochen) || 42;
    var regler = function (k, min, max, step, text) {
      return '<span class="regler"><input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + w[k] + '" data-wenn="' + k + '" aria-label="' + text + '"><output id="wenn-' + k + '">' + wennLabel(k, w[k]) + '</output></span>';
    };
    var h = '<div class="wenn"><div class="wennzeilen">' +
      '<div class="wennzeile"><span>Sitzungen pro Woche</span>' + regler('sitz', -6, 10, 1, 'Sitzungen pro Woche') + '</div>' +
      '<div class="wennzeile"><span>Urlaub im Jahr</span>' + regler('urlaub', -4, 8, 1, 'Urlaubswochen') + '</div>' +
      '<div class="wennzeile"><span>Praxisausgaben pro Monat</span>' + regler('ausg', -500, 1500, 50, 'Ausgaben pro Monat') + '</div></div>' +
      '<div id="wenn-erg">' + wennErgebnis(A) + '</div>' +
      '<div class="row wennbasis"><label class="f"><span>Honorar je Sitzung (€)</span><input type="number" inputmode="decimal" step="1" data-bind="settings.honorar" value="' + (nz(D.settings.honorar) || hon || '') + '"' + (hon ? '' : ' class="fehlt" placeholder="bitte eintragen"') + '></label>' +
      '<label class="f"><span>Arbeitswochen im Jahr</span><input type="number" inputmode="numeric" step="1" data-bind="settings.arbeitswochen" value="' + AW + '"></label>' +
      (w.sitz || w.urlaub || w.ausg ? '<div><button class="btn small" data-act="wenn-null">Zurücksetzen</button></div>' : '') + '</div>' +
      '<p class="muted small">Gerechnet aufs ganze Jahr ' + A.Y + ' mit deiner Hochrechnung als Basis. Urlaub: je Woche fällt der durchschnittliche Wochenumsatz aus KV und Privat weg (' + eur(wennRechne(A).wochenUmsatz) + '). Beiträge zu Versorgungswerk und Krankenversicherung bleiben unverändert angenommen.</p></div>';
    return h;
  }
  function wennLabel(k, v) {
    v = +v;
    if (k === 'sitz') return v === 0 ? 'gleich viele' : (v > 0 ? v + ' mehr' : -v + ' weniger');
    if (k === 'urlaub') return v === 0 ? 'gleich viel' : (v > 0 ? v + ' Woche' + (v > 1 ? 'n' : '') + ' mehr' : -v + ' Woche' + (v < -1 ? 'n' : '') + ' weniger');
    if (k === 'ausg') return v === 0 ? '0 €' : (v > 0 ? '+' : '−') + eur(Math.abs(v));
    return v;
  }

  function installHinweis() {
    if (istApp() || !schmal()) return '';
    try { if (localStorage.getItem('fk.installHinweis') === 'weg') return ''; } catch (e) { /* ignorieren */ }
    if (installEvt) return '<div class="note install"><div><b>Als App installieren?</b> Dann startet der Finanzkompass ohne Adressleiste – wie eine normale App.</div><div class="btns"><button class="btn primary small" data-act="installieren">Installieren</button><button class="btn small" data-act="install-weg">Später</button></div></div>';
    return '<div class="note install"><div>Du nutzt den Finanzkompass im Browser. <b>Als App:</b> Chrome-Menü ⋮ → „App installieren“. Ist sie schon installiert, öffne sie über ihr App-Symbol.</div><div class="btns"><button class="btn small" data-act="install-weg">Verstanden</button></div></div>';
  }

  // ---------------------------------------------------------------- Übersicht: Karten (verschieb- und ausblendbar)
  function karte(id, inhalt, breit, cls) { return '<div class="card k-' + id + (breit ? ' breit' : '') + (cls ? ' ' + cls : '') + '">' + inhalt + '</div>'; }

  function karteZuordnen(A) {
    var offen = D.buchungen.filter(function (b) { return !b.kat; }).length;
    if (offen) {
      var min = Math.max(1, Math.round(offen * 6 / 60));
      return karte('zuordnen', '<div><div class="frage">' + offen + (offen === 1 ? ' Buchung wartet' : ' Buchungen warten') + ' auf eine Kategorie</div>' +
        '<p class="muted small">Eine nach der anderen, mit Vorschlägen · etwa ' + min + ' Min.</p></div>' +
        '<button class="btn primary" data-act="ritual">Zuordnen</button>', true, 'ritualkarte');
    }
    var letzt = D.meta.letzterImport ? 'Letzter Import ' + new Date(D.meta.letzterImport).toLocaleDateString('de-DE') : 'Neue Umsätze einfach importieren';
    return karte('zuordnen', '<div><div class="frage"><span class="haken">✓</span> Alles zugeordnet</div><p class="muted small">' + letzt + '</p></div>' +
      '<button class="btn" data-act="csv">Importieren</button>', true, 'ritualkarte still');
  }

  // Wiederkehrende Zahlungen erkennen (Abstand und Häufigkeit; ähnlich der Vertragserkennung in Finanz-Apps)
  // ---------------------------------------------------------------- Regelmäßige Zahlungen erkennen
  // Gleicher Zahlungspartner wird auch erkannt, wenn die Bank den Namen anders schreibt
  // (GROSS/klein, Adresse, Rechtsform, PayPal-Händler aus dem Verwendungszweck).
  var PARTNER_STOPP = { deutsche: 1, deutschland: 1, die: 1, der: 1, das: 1, dr: 1, herr: 1, frau: 1, gmbh: 1, ag: 1, se: 1, ev: 1, kg: 1, und: 1, 'für': 1, sa: 1, sarl: 1, et: 1, cie: 1, sca: 1 };
  var MONATSNAMEN = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
  function partnerName(b) {
    var n = String(b.gegenpartei || b.iban || '').split('\n')[0].replace(/\s{2,}/g, ' ').trim();
    if (/^paypal/i.test(n)) { var m = /PP\.\d+\.PP\/\.\s*(.+?)(?:,| - |$)/i.exec(String(b.text || '').replace(/\n/g, ' ')); if (m) n = m[1].trim(); }
    return n;
  }
  function partnerSchluessel(n) {
    var t = n.toLowerCase().replace(/[^a-zäöüß]+/g, ' ').trim().split(' ').filter(function (w) { return w.length > 1 && !PARTNER_STOPP[w]; });
    return t[0] || n.toLowerCase();
  }
  function schluesselPasst(x, y) {
    if (x === y) return true;
    var k = x.length < y.length ? x : y, l = k === x ? y : x;
    return k.length >= 5 && l.indexOf(k) === 0;
  }
  // Lage eines Datums: Bezugsmonat (Zahlungen kurz vor Monatsende zählen zum Folgemonat) und Tagesversatz
  function zahlLage(iso) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1, d = +iso.slice(8, 10), L = new Date(y, m + 1, 0).getDate();
    if (d > L - 4) return { a: y * 12 + m + 1, o: d - L - 1 };
    return { a: y * 12 + m, o: d - 1 };
  }
  function lageDatum(a, o) { return new Date(Math.floor(a / 12), a % 12, 1 + o, 12); }
  function medianOf(a) { var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  function wiederkehrend() { return merke('wieder', wiederkehrendRechnen); }
  function wiederkehrendRechnen() {
    var ref = null;
    D.buchungen.forEach(function (b) { if (!ref || b.datum > ref) ref = b.datum; });
    if (!ref) return [];
    var refT = new Date(ref + 'T12:00:00').getTime(), heute = Date.now();
    var stroeme = [];
    D.buchungen.slice().sort(function (x, y) { return x.datum < y.datum ? -1 : 1; }).forEach(function (b) {
      var g = gruppe(b.kat);
      if (!b.kat || g === 'steuer' || !b.betrag) return;
      if (refT - new Date(b.datum + 'T12:00:00').getTime() > 400 * 864e5) return;
      var name = partnerName(b), key = partnerSchluessel(name), vz = b.betrag > 0 ? 1 : -1;
      // KVN: Abschlag (auch „Abschlag plus“), Restzahlung und TI-Pauschale sind eigene Zahlungsströme
      var art = b.kat !== 'kvn' ? '' : /restzahlung/i.test(b.text) ? 'rest' : /ti-?pauschale/i.test(b.text) ? 'ti' : /abschlag/i.test(b.text) ? 'ab' : 'x';
      var s = stroeme.filter(function (x) { return x.kat === b.kat && x.vz === vz && x.art === art && schluesselPasst(x.key, key); })[0];
      if (!s) { s = { kat: b.kat, vz: vz, art: art, key: key, namen: [], b: [] }; stroeme.push(s); }
      if (key.length > s.key.length) s.key = key;
      s.namen.push(name); s.b.push(b);
    });
    var liste = [];
    stroeme.forEach(function (s) {
      // Buchungen, die innerhalb von 5 Tagen kommen, sind eine Zahlung (z. B. Miete + Strom, mehrere Rechnungen)
      var ev = [];
      s.b.forEach(function (b) {
        var t = new Date(b.datum + 'T12:00:00').getTime(), e = ev[ev.length - 1];
        if (e && t - e.t <= 5 * 864e5) { e.betrag += b.betrag; e.texte.push(b.text || ''); }
        else ev.push({ t: t, datum: b.datum, betrag: b.betrag, texte: [b.text || ''], lage: zahlLage(b.datum) });
      });
      var kvnQuartal = s.art === 'rest' || s.art === 'ti';
      if (ev.length < (kvnQuartal ? 1 : 3)) return;
      // Von der jüngsten Zahlung rückwärts die gleichmäßige Reihe suchen; einzelne Ausreißer werden übersprungen
      var reihe = [ev[ev.length - 1]], schritt = kvnQuartal ? 3 : null, ausreisser = 0;
      for (var i = ev.length - 2; i >= 0 && ausreisser <= reihe.length; i--) {
        var e = ev[i], nach = reihe[0], diff = nach.lage.a - e.lage.a;
        var oMed = medianOf(reihe.map(function (x) { return x.lage.o; }));
        if (Math.abs(e.lage.o - oMed) > 6 || diff <= 0) { ausreisser++; continue; }
        if (!schritt) { schritt = diff === 2 ? 1 : [1, 3, 6, 12].indexOf(diff) >= 0 ? diff : null; if (!schritt) { ausreisser++; continue; } }
        if (diff % schritt) { ausreisser++; continue; } // einzelne ausgefallene Monate sind erlaubt
        reihe.unshift(e);
      }
      if (reihe.length < (kvnQuartal ? 1 : 3) || !schritt) return;
      var letzte = reihe[reihe.length - 1];
      // aktiv: letzte Zahlung nicht länger als 1,5 Rhythmen vor dem letzten Kontostand
      if (zahlLage(ref).a - letzte.lage.a > Math.max(1, Math.round(schritt * 1.5))) return;
      var o = Math.round(medianOf(reihe.slice(-3).map(function (x) { return x.lage.o; })));
      var a = letzte.lage.a + schritt, naechst = lageDatum(a, o).getTime();
      while (naechst < heute - 2 * 864e5) { a += schritt; naechst = lageDatum(a, o).getTime(); }
      var betrag = Math.round(letzte.betrag * 100) / 100, notiz = '', basis = null, name = s.namen.filter(function (n) { return n !== n.toUpperCase(); }).pop() || s.namen[s.namen.length - 1];
      if (s.kat === 'kvn') {
        name = 'KVN';
        if (s.art === 'ab') {
          // Abschlag je Monat; im mittleren Quartalsmonat „Abschlag plus“ (37 % statt 24 %, laut KVN-Zahlungsterminen)
          var monatAus = function (txt) { var m = /abschlag(?: plus)?\s+([a-zäöü]+)/i.exec(txt); return m ? MONATSNAMEN.indexOf(m[1].toLowerCase()) : -1; };
          var istPlus = function (e) { return e.texte.some(function (t) { return /abschlag plus/i.test(t); }); };
          var normal = reihe.filter(function (e) { return !istPlus(e); }), plusMon = {};
          reihe.forEach(function (e) { if (istPlus(e)) { var mm = monatAus(e.texte.join(' ')); if (mm >= 0) plusMon[mm % 3] = 1; } });
          var lm = monatAus(letzte.texte.join(' ')), nm = lm >= 0 ? (lm + (a - letzte.lage.a)) % 12 : -1;
          basis = normal.length ? normal[normal.length - 1].betrag : betrag;
          if (nm >= 0 && plusMon[nm % 3]) { betrag = Math.round(basis * 37 / 24 / 100) * 100; notiz = 'Abschlag plus ' + MONATSNAMEN[nm].replace(/^./, function (c) { return c.toUpperCase(); }) + ' · geschätzt'; }
          else { betrag = basis; notiz = 'Abschlag' + (nm >= 0 ? ' ' + MONATSNAMEN[nm].replace(/^./, function (c) { return c.toUpperCase(); }) : ''); }
        } else if (s.art === 'rest') { notiz = 'Restzahlung · Betrag laut Honorarbescheid'; betrag = null; }
        else if (s.art === 'ti') { notiz = 'TI-Pauschale'; }
        else return;
      }
      // PVW- und KV/PV-Beitrag im Folgejahr: neue Bemessungsgrenzen berücksichtigen
      var nJahr = new Date(naechst).getFullYear(), lJahr = +letzte.datum.slice(0, 4);
      if (betrag !== null && nJahr > lJahr && (s.kat === 'pvw' || s.kat === 'kvpv')) {
        var neuJ = beitragFuerJahr(s.kat, betrag * 12 / schritt, lJahr, nJahr);
        if (neuJ !== null) { betrag = Math.round(neuJ * schritt / 12 * 100) / 100; notiz = katName(s.kat) + ' · Beitrag ' + nJahr + (s.kat === 'kvpv' ? ' (neue Bemessungsgrenze, geschätzt)' : ''); }
      }
      if (betrag !== null && s.kat === 'pvw' && pvwPlanAktiv()) {
        var nd = new Date(naechst), pb = Vorsorge.pvwBeitragMonat(pvwPlanP(), nd.getFullYear(), nd.getMonth(), Math.min(70, Math.max(62, +D.vorsorge.alter || 67)));
        if (pb > 0) { betrag = -Math.round(pb * schritt * 100) / 100; notiz = 'Versorgungswerk · Beitrag laut Beitragsplan'; }
      }
      var rhythmus = schritt === 1 ? 'monatlich' : schritt === 3 ? 'vierteljährlich' : schritt === 6 ? 'halbjährlich' : schritt === 12 ? 'jährlich' : 'alle ' + schritt + ' Monate';
      var mittel = reihe.slice(-3).reduce(function (x, e) { return x + e.betrag; }, 0) / Math.min(3, reihe.length);
      name = name.replace(/\s+(GmbH|AG|SE|KG|Aktiengesellschaft|Limited|Ltd\.?|e\.\s?V\.|S\.a\.r\.l\.)(\s.*)?$/i, '').trim() || name;
      liste.push({ name: name, kat: s.kat, gruppe: gruppe(s.kat), art: s.art, rhythmus: rhythmus, notiz: notiz,
        proMonat: mittel / schritt, typisch: betrag, naechst: naechst, n: reihe.length,
        schritt: schritt, a: letzte.lage.a, o: o, basis: s.kat === 'kvn' && s.art === 'ab' ? basis : betrag, letzterBetrag: letzte.betrag, erwartet: Heute.iso(lageDatum(letzte.lage.a + schritt, o)),
        ereignisse: reihe.map(function (e) { return { datum: e.datum, betrag: e.betrag, norm: s.art === 'ab' && e.texte.some(function (t) { return /abschlag plus/i.test(t); }) ? 37 / 24 : 1 }; }) });
    });
    return liste.sort(function (a, b) { return Math.abs(b.proMonat) - Math.abs(a.proMonat); });
  }

  function karteFixkosten(A) {
    var w = wiederkehrend().filter(function (x) { return x.proMonat < 0 && (x.gruppe === 'praxis_aus' || x.gruppe === 'vorsorge'); });
    if (!w.length) return '';
    var praxis = w.filter(function (x) { return x.gruppe === 'praxis_aus'; }), vors = w.filter(function (x) { return x.gruppe === 'vorsorge'; });
    var sum = function (l) { return -l.reduce(function (s, x) { return s + x.proMonat; }, 0); };
    var gesamt = sum(w), hon = honorar();
    var h = '<div class="frage">Fixkosten</div><div class="gross mittel">' + eur(gesamt) + ' <small>pro Monat</small></div>' +
      '<p class="satz">' + (hon ? 'Dafür brauchst du etwa <b>' + Math.ceil(gesamt / hon) + ' Sitzungen</b> im Monat. ' : '') +
      '<span class="muted">Praxis ' + eur(sum(praxis)) + ' · Vorsorge &amp; Versicherungen ' + eur(sum(vors)) + '</span></p>';
    var zeile = function (x) { return '<div class="fixrow"><span><b>' + esc(kurzName(x.name)) + '</b><small>' + esc(katName(x.kat)) + ' · ' + x.rhythmus + '</small></span><em>' + eur(-x.proMonat) + '</em></div>'; };
    h += '<div class="fixliste">' + w.slice(0, 5).map(zeile).join('') + '</div>';
    if (w.length > 5) h += '<details class="weitere"><summary>' + (w.length - 5) + ' weitere</summary><div class="fixliste">' + w.slice(5).map(zeile).join('') + '</div></details>';
    h += '<p class="muted small">Automatisch erkannt aus wiederkehrenden Zahlungen, auf den Monat umgerechnet. Jährliche Beiträge erkennt die App erst nach zwei Jahren.</p>';
    return karte('fixkosten', h);
  }

  function karteTermine(A) {
    if (A.Y !== new Date().getFullYear()) return '';
    var heute = new Date(), jetzt = isoHeute(), items = [];
    // Steuer-Vorauszahlungen: 10.3., 10.6., 10.9., 10.12. (§ 37 Abs. 1 EStG)
    var termine = [], y = heute.getFullYear();
    [y, y + 1].forEach(function (jj) { ['03', '06', '09', '12'].forEach(function (m) { termine.push(jj + '-' + m + '-10'); }); });
    var nt = termine.filter(function (d) { return d >= jetzt; })[0];
    // Betrag: im laufenden Jahr der laut Buchungen noch offene Rest, verteilt auf die verbleibenden Termine
    // (ein im Jahr geänderter Bescheid verlagert den Rest oft komplett auf den letzten Termin)
    var ny = +nt.slice(0, 4), rest = termine.filter(function (d) { return d >= jetzt && +d.slice(0, 4) === ny; }).length;
    var plan = function (S) { return S && S.vz ? nz(S.vz.est) + nz(S.vz.soli) + nz(S.vz.kist) : 0; };
    var vzB = null, vzS = 'Betrag: Vorauszahlungsbescheid unter Steuer eintragen';
    if (ny === A.Y && plan(D.steuer[ny])) {
      var offen = A.vzOffen.est + A.vzOffen.soli + A.vzOffen.kist;
      if (offen > 0.5) { vzB = -offen / rest; vzS = 'ESt, Soli, KiSt · Rest laut Bescheid'; } else vzS = 'Laut Buchungen schon bezahlt';
    } else if (plan(D.steuer[ny])) { vzB = -plan(D.steuer[ny]) / 4; vzS = 'ESt, Soli, KiSt'; }
    else if (plan(D.steuer[A.Y])) { vzB = -plan(D.steuer[A.Y]) / 4; vzS = 'geschätzt wie ' + A.Y + ' · neuen Bescheid unter Steuer eintragen'; }
    items.push({ d: nt, t: 'Steuer-Vorauszahlung', s: vzS, b: vzB, cls: 'steuer' });
    // Erwartete Zahlungen aus regelmäßigen Buchungen (nächste 35 Tage)
    var grenze = Date.now() + 35 * 864e5, erwartet = {};
    wiederkehrend().forEach(function (x) {
      if (!x.naechst || x.naechst > grenze || dauerDeckt(x) || stromWeg(x)) return;
      var d = new Date(x.naechst), iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      // gleicher Partner am gleichen Tag → eine Zeile (z. B. KVN Restzahlung + TI-Pauschale)
      var k = iso + '|' + x.name, e = erwartet[k];
      if (e) { e.s = e.s.replace(/ · .*$/, '') + ' + ' + (x.notiz || x.rhythmus); if (x.typisch !== null) e.b = (e.b || 0) + x.typisch; return; }
      e = erwartet[k] = { d: iso, t: x.name, s: x.notiz || (katName(x.kat) + ' · ' + x.rhythmus), b: x.typisch, cls: x.typisch > 0 ? 'ein' : '' };
      items.push(e);
    });
    dauerPosten(jetzt, Heute.plusTage(jetzt, 35)).forEach(function (x) { items.push({ d: x.am, t: x.name, s: 'Dauerauftrag', b: x.betrag, cls: '' }); });
    items.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    var tage = function (iso) { var n = Math.round((new Date(iso + 'T12:00:00') - new Date(jetzt + 'T12:00:00')) / 864e5); return n <= 0 ? 'heute' : n === 1 ? 'morgen' : 'in ' + n + ' Tagen'; };
    var zeile = function (i) {
      var p = i.d.split('-');
      return '<div class="termin ' + i.cls + '"><div class="tdatum"><b>' + +p[2] + '</b><span>' + MONATE[+p[1] - 1].toUpperCase() + '</span></div><div class="ttext"><b>' + esc(kurzName(i.t)) + '</b><small>' + tage(i.d) + ' · ' + esc(i.s) + '</small></div>' +
        (i.b !== null ? '<em class="' + (i.b > 0 ? 'pos' : '') + '">' + (i.b > 0 ? '+' : '') + eur(i.b) + '</em>' : '') + '</div>';
    };
    var ein = 0, aus = 0;
    items.forEach(function (i) { if (i.b > 0) ein += i.b; else if (i.b < 0) aus += i.b; });
    // Steuertermin immer sichtbar
    var sichtbar = items.slice(0, 6), steuerT = items.filter(function (i) { return i.cls === 'steuer'; })[0];
    if (steuerT && sichtbar.indexOf(steuerT) < 0) sichtbar = items.slice(0, 5).concat([steuerT]);
    var rest = items.filter(function (i) { return sichtbar.indexOf(i) < 0; });
    var h = '<div class="frage">Demnächst</div><div class="termine">' + sichtbar.map(zeile).join('') + '</div>';
    if (rest.length) h += '<details class="weitere"><summary>' + rest.length + ' weitere</summary><div class="termine">' + rest.map(zeile).join('') + '</div></details>';
    h += '<p class="muted small">Nächste 5 Wochen: <b class="pos">+' + eur(ein) + '</b> · <b>' + eur(aus) + '</b> · erkannt aus deinen regelmäßigen Buchungen</p>';
    return karte('termine', h);
  }

  function karteMonat(A) {
    if (!A.stichtag) return '';
    var st0 = new Date(A.stichtag + 'T12:00:00'), letzterTag = new Date(st0.getFullYear(), st0.getMonth() + 1, 0).getDate();
    var m = st0.getDate() >= letzterTag - 1 ? st0.getMonth() : st0.getMonth() - 1, y = st0.getFullYear();
    if (m < 0) { m = 11; y--; }
    var vm = m - 1, vy = y; if (vm < 0) { vm = 11; vy--; }
    var werte = function (yy, mm) {
      var o = { ein: 0, aus: 0, kats: {} }, pre = yy + '-' + pad(mm + 1);
      D.buchungen.forEach(function (b) {
        if (b.datum.slice(0, 7) !== pre) return;
        var g = gruppe(b.kat);
        if (g === 'praxis_ein') o.ein += b.betrag;
        else if (g === 'praxis_aus' || g === 'praxis_inv' || g === 'vorsorge') { o.aus -= b.betrag; o.kats[b.kat] = (o.kats[b.kat] || 0) - b.betrag; }
      });
      o.saldo = o.ein - o.aus; return o;
    };
    var a = werte(y, m), v = werte(vy, vm);
    if (!a.ein && !a.aus) return '';
    var mName = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    var diff = v.saldo ? (a.saldo - v.saldo) / Math.abs(v.saldo) : 0;
    var top = Object.keys(a.kats).sort(function (x, z) { return a.kats[z] - a.kats[x]; }).slice(0, 3);
    var max = Math.max(a.ein, a.aus, 1);
    var h = '<div class="frage">Rückblick ' + mName[m] + '</div>' +
      '<div class="balkenpaar"><div><span>Eingenommen</span><i style="width:' + (a.ein / max * 100).toFixed(1) + '%;background:var(--teil-bleibt)"></i><b>' + eur(a.ein) + '</b></div>' +
      '<div><span>Ausgegeben</span><i style="width:' + (a.aus / max * 100).toFixed(1) + '%;background:var(--teil-kosten)"></i><b>' + eur(a.aus) + '</b></div></div>' +
      '<p class="satz">Überschuss <b>' + eur(a.saldo) + '</b>' + (v.saldo ? ' <span class="' + (diff >= 0 ? 'pos' : 'muted') + '">' + (diff >= 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(diff * 100)) + ' % zum ' + mName[vm] + '</span>' : '') + '</p>' +
      (top.length ? '<p class="muted small">Größte Posten: ' + top.map(function (k) { return esc(katName(k)) + ' ' + eur(a.kats[k]); }).join(' · ') + '</p>' : '') +
      '<p class="muted small">Praxis plus Vorsorge, ohne Steuern und Privatentnahmen.</p>';
    return karte('monat', h);
  }

  function karteWohin(A) {
    var sicht = ui.wohin || 'wohin';
    var posten = [];
    if (sicht === 'wohin') {
      KAT.forEach(function (k) { if (['praxis_aus', 'praxis_inv', 'vorsorge'].indexOf(k.gruppe) >= 0 && A.ist[k.id] < 0) posten.push({ k: k.id, n: k.name, w: -A.ist[k.id] }); });
      var stz = -((A.ist.st_est || 0) + (A.ist.st_soli || 0) + (A.ist.st_kist || 0)); if (stz > 0) posten.push({ k: 'g:steuer', n: 'Steuern', w: stz });
    } else {
      KAT.forEach(function (k) { if ((k.gruppe === 'praxis_ein' || k.id === 'lohn') && A.ist[k.id] > 0) posten.push({ k: k.id, n: k.name, w: A.ist[k.id] }); });
    }
    posten.sort(function (a, b) { return b.w - a.w; });
    var summe = posten.reduce(function (s, p) { return s + p.w; }, 0);
    if (!summe) return '';
    if (posten.length > 7) { var rest = posten.slice(6); posten = posten.slice(0, 6); posten.push({ k: '', n: 'Weitere (' + rest.length + ')', w: rest.reduce(function (s, p) { return s + p.w; }, 0) }); }
    var max = posten[0].w;
    var h = '<div class="khead"><div class="frage">' + (sicht === 'wohin' ? 'Wohin geht das Geld?' : 'Woher kommt das Geld?') + '</div>' +
      '<div class="seg klein"><button data-act="wohin" data-v="woher" aria-pressed="' + (sicht === 'woher') + '">Woher</button><button data-act="wohin" data-v="wohin" aria-pressed="' + (sicht === 'wohin') + '">Wohin</button></div></div>' +
      '<div class="hbalken">' + posten.map(function (p) {
        return '<button class="hb" ' + (p.k ? 'data-act="zeige-kat" data-k="' + p.k + '"' : 'disabled') + '><span class="hbname">' + esc(p.n) + '</span><span class="hbbar"><i style="width:' + (p.w / max * 100).toFixed(1) + '%;background:var(--c-' + (sicht !== 'wohin' ? 'geld' : p.k === 'g:steuer' ? 'steuer' : !p.k ? 'neutral' : gruppe(p.k) === 'vorsorge' ? 'vorsorge' : 'praxis') + ')"></i></span><b>' + eur(p.w) + '</b><small>' + Math.round(p.w / summe * 100) + ' %</small></button>';
      }).join('') + '</div><p class="muted small">Ist ' + A.Y + (A.t < 1 ? ' bis ' + datumDE(A.stichtag) : '') + ' · Tippen zeigt die Buchungen.</p>';
    return karte('wohin', h);
  }

  function karteDetails(A) {
    var Y = A.Y;
    var tiles = '<div class="tiles">' +
      tile('Steuerlicher Gewinn', eur(A.P.gewinn), A.t < 1 ? 'Ist ' + eur(A.I.gewinn) : 'EÜR') +
      tile('Steuern ' + Y, eur(A.R.gesamt), 'Ø ' + pct(A.R.durchschnitt) + ' · Grenz ' + pct(A.R.grenz, 0)) +
      tile('Noch zu zahlen', eur(A.nochZuZahlen), 'Vorauszahlungen + Nachzahlung') +
      tile('Rücklage pro Monat', eur(A.ruecklageMonat), A.monateRest + ' Monat(e) bis Jahresende') + '</div>';
    var zeilen = [['<b>Betriebseinnahmen</b>', A.I.ein, A.P.ein, 'sum']];
    katsIn('praxis_ein').forEach(function (k) { var i = A.ist[k.id] || 0, p = A.prog[k.id] || 0; if (i || p) zeilen.push([wbr(esc(k.name)), i, p, 'sub']); });
    zeilen.push(['<b>Betriebsausgaben</b>', -A.I.aus, -A.P.aus, 'sum']);
    katsIn('praxis_aus').forEach(function (k) { var i = A.ist[k.id] || 0, p = A.prog[k.id] || 0; if (i || p) zeilen.push([wbr(esc(k.name)), i, p, 'sub']); });
    zeilen.push(['Abschreibungen (AfA/GWG)', -A.I.afa, -A.P.afa, 'sub']);
    if (A.pausch) zeilen.push(['Pauschalen (nicht kontowirksam)', -A.I.pausch, -A.P.pausch, 'sub']);
    zeilen.push(['<b>Steuerlicher Gewinn</b>', A.I.gewinn, A.P.gewinn, 'sum']);
    zeilen.push(['Anschaffungen (Abfluss)', -A.I.inv, -A.P.inv, 'sub']);
    zeilen.push(['<b>Cashflow-Überschuss Praxis</b>', A.I.cashflow, A.P.cashflow, 'sum']);
    var eur2 = '<div class="zliste drei"><div class="zrow kopfz"><span></span><b>Ist</b>' + (A.t < 1 ? '<b>Prognose</b>' : '') + '</div>' + zeilen.map(function (z) {
      return '<div class="zrow ' + z[3] + '"><span>' + z[0] + '</span><b>' + eur(z[1]) + '</b>' + (A.t < 1 ? '<b>' + eur(z[2]) + '</b>' : '') + '</div>';
    }).join('') + '</div>';
    var cf = zliste([
      ['Cashflow-Überschuss Praxis', eur(A.P.cashflow)],
      A.lohnNetto ? ['+ Lohn aus Anstellung (nach Sozialabgaben)', eur(A.lohnNetto)] : null,
      A.partnerNetto ? ['+ Partnerin (nach Abgaben und Vorsorge)', eur(A.partnerNetto)] : null,
      ['− Einkommensteuer, Soli, Kirchensteuer', eur(-A.R.gesamt)],
      ['− Kranken-/Pflegeversicherung', eur(-A.vorsorgeJahr.kvpv)],
      ['− Versorgungswerk', eur(-A.vorsorgeJahr.pvw)],
      ['− BU, Krankentagegeld, weitere', eur(-A.vorsorgeJahr.sonstige)],
      ['Verfügbar im Jahr', eur(A.verfuegbar), 'sum'],
      ['Verfügbar pro Monat', eur(A.verfuegbar / 12)]
    ]);
    var innen = function (id, t, x) { var auf = !!ui.offen[id]; return '<details class="mehr innen" data-auf="' + id + '"' + (auf ? ' open' : '') + '><summary><span>' + t + '</span></summary><div class="mehrinhalt">' + x + '</div></details>'; };
    return '<div class="card k-details breit"><div class="frage">Details</div>' +
      innen('zahlen', 'Kennzahlen', tiles) + innen('monate', 'Einnahmen und Ausgaben je Monat', monatsChart(A.mon)) +
      innen('ergebnis', 'Ergebnis (EÜR)', eur2) + innen('cashflow', 'Vom Cashflow zum verfügbaren Betrag', cf) + '</div>';
  }

  var KARTEN = [
    { id: 'bleibt', n: 'Was bleibt mir?', f: function (A) { return karte('bleibt', antwortBleibt(A), true, 'hero'); } },
    { id: 'steuer', n: 'Steuerrücklage', f: kachelSteuer },
    { id: 'kurs', n: 'Kurs', f: kachelKurs },
    { id: 'termine', n: 'Demnächst (Termine)', f: karteTermine },
    { id: 'zuordnen', n: 'Zuordnen', f: karteZuordnen },
    { id: 'monat', n: 'Monatsrückblick', f: karteMonat },
    { id: 'wohin', n: 'Woher und wohin', f: karteWohin },
    { id: 'fixkosten', n: 'Fixkosten', f: karteFixkosten },
    { id: 'wenn', n: 'Was wäre, wenn …', f: function (A) { return A.vergangen ? '' : aufklapp('wenn', 'Was wäre, wenn …', kartenWenn(A), true).replace('class="mehr card"', 'class="mehr card breit"'); } },
    { id: 'details', n: 'Details (Kennzahlen, Monate, EÜR)', f: karteDetails }
  ];
  var KARTEMAP = {}; KARTEN.forEach(function (k) { KARTEMAP[k.id] = k; });
  function kartenOrdnung() {
    var s = D.settings.karten;
    if (!s || !s.order) s = D.settings.karten = { order: [], aus: [] };
    KARTEN.forEach(function (k) { if (s.order.indexOf(k.id) < 0) s.order.push(k.id); });
    s.order = s.order.filter(function (id) { return !!KARTEMAP[id]; });
    s.aus = s.aus || [];
    return s;
  }

  function viewUebersicht() {
    var A = auswertung(ui.jahr), Y = ui.jahr;
    var h = '';
    if (!D.buchungen.length) {
      return h + '<h1>Übersicht</h1><p class="lead">Noch keine Buchungen. Starte mit dem Import der apoBank-Umsätze (Excel oder CSV).</p>' +
        '<div class="card"><div class="btns"><button class="btn primary" data-act="csv">Kontoumsätze importieren</button><button class="btn" data-act="neu">Buchung anlegen</button>' +
        (hatFS ? '<button class="btn" data-act="datei-oeffnen">Vorhandene Datendatei öffnen</button>' : '<button class="btn" data-act="import-json">Datensicherung einlesen</button>') +
        '</div></div>';
    }
    var stand = A.vergangen ? 'abgeschlossen' : (A.zukunft ? 'Planjahr' : A.stichtag ? 'Stand ' + datumDE(A.stichtag).slice(0, 6) : 'noch keine Umsätze') + (A.vorjahr && A.t < 0.5 ? ' · geschätzt nach ' + A.vorjahr : '');
    h += '<div class="seitenkopf"><h1>Übersicht</h1><span>' + stand + '</span></div>';
    if (fileHandle && dateiStatus === 'erlaubnis') h += '<div class="note warn"><b>Dateizugriff erneut erlauben.</b> <a href="#" data-act="datei-erlauben">Erlauben</a></div>';
    if (A.R.avUeberHB > 0) h += '<div class="note bad"><b>Altersvorsorge über dem Höchstbetrag:</b> ' + eur(A.R.avUeberHB) + ' wirken steuerlich nicht.</div>';
    var s = kartenOrdnung(), inhalt = '';
    s.order.forEach(function (id) { if (s.aus.indexOf(id) < 0) inhalt += KARTEMAP[id].f(A) || ''; });
    h += '<div class="antworten">' + inhalt + '</div>';
    h += '<div class="anpassenlink"><button class="btn small" data-act="anpassen" data-was="karten">Übersicht anpassen</button></div>';
    if (!A.unkat && D.buchungen.length) meilenstein('zugeordnet-' + (D.meta.letzterImport || 'start'), 'Alles zugeordnet. Die Zahlen sind vollständig.');
    return h;
  }

  // ---------------------------------------------------------------- Ansicht: Heute
  // Fünf Antworten für den Alltag. Jede Karte nennt nur das Ergebnis; Einzelheiten öffnen sich beim Antippen.
  var MONAT_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  function monatName(k, mitJahr) { return MONAT_LANG[+k.slice(5, 7) - 1] + (mitJahr ? ' ' + k.slice(0, 4) : ''); }
  function qName(q, mitJahr) { return q.slice(5) + (mitJahr ? ' ' + q.slice(0, 4) : ''); }
  function tagKurz(s) { return +s.slice(8, 10) + '. ' + MONATE[+s.slice(5, 7) - 1]; }
  function ruhig() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }

  // Zwischenspeicher: gilt, bis sich die Daten oder der Tag ändern
  var hCache = { key: '', v: {} };
  function merke(name, fn) {
    var key = speicherStand + '|' + D.meta.geaendert + '|' + D.buchungen.length + '|' + isoHeute();
    if (hCache.key !== key) hCache = { key: key, v: {} };
    if (!(name in hCache.v)) hCache.v[name] = fn();
    return hCache.v[name];
  }
  function letzteBuchung() { return merke('ref', function () { var r = null; D.buchungen.forEach(function (b) { if (!r || b.datum > r) r = b.datum; }); return r; }); }

  // Einnahmen und Ausgaben je Kalendermonat; nur abgeschlossene Monate zählen
  function monatsReihe() {
    return merke('monate', function () {
      var m = {}, ref = letzteBuchung(), leer = function (k) { return { monat: k, ein: 0, praxis: 0, steuer: 0, vorsorge: 0, kats: {}, einKats: {} }; };
      if (!ref) return [];
      D.buchungen.forEach(function (b) {
        var k = b.datum.slice(0, 7), g = gruppe(b.kat), o = m[k] || (m[k] = leer(k));
        if (g === 'praxis_ein' || b.kat === 'lohn') { o.ein += b.betrag; o.einKats[b.kat] = (o.einKats[b.kat] || 0) + b.betrag; return; }
        var t = g === 'praxis_aus' || g === 'praxis_inv' ? 'praxis' : g === 'steuer' ? 'steuer' : g === 'vorsorge' ? 'vorsorge' : null;
        if (!t) return;
        o[t] -= b.betrag; if (t !== 'steuer') o.kats[b.kat] = (o.kats[b.kat] || 0) - b.betrag;
      });
      var y = +ref.slice(0, 4), mm = +ref.slice(5, 7), letzterTag = new Date(y, mm, 0).getDate(), ende = +ref.slice(8, 10) >= letzterTag - 1 ? ref.slice(0, 7) : Heute.plusTage(ref.slice(0, 7) + '-01', -1).slice(0, 7);
      var k = Object.keys(m).sort()[0], liste = [];
      while (k <= ende) { var o = m[k] || leer(k); o.aus = o.praxis + o.steuer + o.vorsorge; o.rest = o.ein - o.aus; liste.push(o); k = Heute.plusTage(k + '-28', 7).slice(0, 7); }
      return liste;
    });
  }
  function ueblich() {
    var l = monatsReihe().slice(-12), n = l.length || 1, o = { n: l.length };
    ['ein', 'aus', 'praxis', 'steuer', 'vorsorge', 'rest'].forEach(function (f) { o[f] = l.reduce(function (s, x) { return s + x[f]; }, 0) / n; });
    return o;
  }

  function abweichungen() {
    return merke('abw', function () {
      var mo = monatsReihe(), ref = letzteBuchung(); if (!mo.length) return [];
      var hinterlegt = Heute.dauerPruefen({ auftraege: D.heute.dauer, buchungen: D.buchungen, von: mo[mo.length - 1].monat + '-01', ref: ref });
      return hinterlegt.concat(Heute.abweichungen({
        buchungen: D.buchungen, stroeme: wiederkehrend().filter(function (s) { return !dauerDeckt(s) && !stromWeg(s); }), monate: mo, ref: ref, von: mo[mo.length - 1].monat + '-01',
        prozent: nz(D.heute.schwelleP) || 0.25, euro: nz(D.heute.schwelleE) || 50, gross: nz(D.heute.gross) || 200,
        gruppe: gruppe, partner: partnerName, schluessel: partnerSchluessel, passt: schluesselPasst,
        eigeneRechnung: function (b) { return RE_RECHNUNG.test(String(b.text || '')) || istPatientenzahlung(b); }
      }));
    });
  }
  function offeneAbweichungen() { return abweichungen().filter(function (a) { return !D.heute.gesehen[a.key]; }); }
  function abwText(a) {
    var n = esc(kurzName(a.name) || 'Ohne Namen');
    if (a.art === 'dauer-fehlt') return { t: n + ' wurde nicht ausgeführt', s: 'Dauerauftrag vom ' + tagKurz(a.datum) + ' · ' + eur(-a.sonst) };
    if (a.art === 'dauer-betrag') return { t: n + ': ' + eur(-a.ist) + ' statt ' + eur(-a.sonst), s: 'Dauerauftrag prüfen · ' + tagKurz(a.datum) };
    if (a.art === 'fehlt') return { t: n + (a.gut ? ' wurde nicht abgebucht' : ' fehlt'), s: 'erwartet um den ' + tagKurz(a.datum) + ' · sonst ' + eur(Math.abs(a.sonst)) };
    if (a.art === 'betrag') return { t: n + ': ' + eur(Math.abs(a.ist)), s: 'sonst etwa ' + eur(Math.abs(a.sonst)) + ' · ' + tagKurz(a.datum) };
    if (a.art === 'ausgabe') return { t: n + ': ' + eur(-a.ist), s: 'zum ersten Mal · ' + tagKurz(a.datum) };
    if (a.art === 'einzahlung') return { t: n + ': +' + eur(a.ist), s: 'unbekannter Absender · ' + tagKurz(a.datum) };
    return { t: monatName(a.name) + ' war teurer: ' + eur(a.ist), s: 'sonst etwa ' + eur(a.sonst) + (a.kat ? ' · vor allem ' + esc(katName(a.kat)) : '') };
  }
  function abwZeile(a) {
    var x = abwText(a);
    return '<div class="abw' + (a.gut ? ' gut' : '') + '"><button class="abwtext" data-act="abw-zeigen" data-k="' + esc(a.key) + '"><b>' + x.t + '</b><small>' + x.s + '</small></button>' +
      '<button class="btn small" data-act="abw-ok" data-k="' + esc(a.key) + '" aria-label="Als geprüft abhaken">Passt</button></div>';
  }

  // Steuer: Vorauszahlungen der nächsten zwölf Monate gegen Tagesgeld und Monatsrate
  function vzBetrag(y) {
    var p = function (S) { return S && S.vz ? nz(S.vz.est) + nz(S.vz.soli) + nz(S.vz.kist) : 0; };
    if (p(D.steuer[y])) return { w: p(D.steuer[y]) / 4, sicher: true };
    for (var i = y - 1; i >= y - 2; i--) if (p(D.steuer[i])) return { w: p(D.steuer[i]) / 4, sicher: false, wie: i };
    return { w: 0, sicher: false };
  }
  function vzTermine(von, bis) {
    var l = [];
    for (var y = +von.slice(0, 4); y <= +bis.slice(0, 4); y++) ['03', '06', '09', '12'].forEach(function (m) {
      var am = y + '-' + m + '-10', v = vzBetrag(y);
      if (am > von && am <= bis && v.w > 0) l.push({ am: am, betrag: v.w, name: 'Vorauszahlung', sicher: v.sicher, wie: v.wie });
    });
    return l;
  }
  function steuerLage() {
    return merke('steuer', function () {
      var H = D.heute, heute = isoHeute(), y = +heute.slice(0, 4), an = !!H.tagesgeld.am, standAm = H.tagesgeld.am || heute;
      var ohne = [], nz1 = H.nachzahlung;
      if (nz1 !== '' && nz1 !== null && nz1 !== undefined) { if (nz(nz1) > 0) ohne.push({ betrag: nz(nz1), name: 'Nachzahlung (dein Wert)', y: null }); }
      else [y - 1, y].forEach(function (j) {
        if (!hatJahr(j) || (j === y && +heute.slice(5, 7) < 10)) return;
        var o = auswertung(j).R.offenGesamt; if (o > 50) ohne.push({ betrag: o, name: 'Nachzahlung ' + j, y: j });
      });
      var t = vzTermine(standAm, Heute.plusTage(heute, 366));
      var v = Heute.steuerVorschau({ stand: nz(H.tagesgeld.wert), standAm: standAm, rate: nz(H.steuerRate), termine: t, ohneTermin: ohne, heute: heute });
      return { an: an, v: v, termine: t.filter(function (x) { return x.am > heute; }).slice(0, 4), ohne: ohne, alt: an ? Heute.tageZwischen(standAm, heute) : null };
    });
  }

  // Eigenkapital: Umbuchung einmal im Quartal nach der Restzahlung der KV (ab dem 15. des ersten Monats)
  function umbuchung(q) { return D.heute.umbuchungen.filter(function (u) { return u.q === q; })[0]; }
  function planRest(q) {
    if (!(nz(D.gesamt.konsum) > 0)) return null;
    var L = lebensplan(), i = +q.slice(0, 4) * 12 + (+q.slice(6) - 1) * 3, s = 0;
    for (var n = 0; n < 3; n++) s += L.teile(i + n).rest;
    return s;
  }
  function ekLage() {
    return merke('ek', function () {
      var H = D.heute, heute = isoHeute(), q = Heute.quartal(heute), ab = q0(q) + '-15', bis = Heute.plusTage(Heute.plusTage(q0(q) + '-28', 7).slice(0, 7) + '-01', -1);
      var u = umbuchung(q), o = { q: q, ab: ab, u: u, fenster: !u && heute >= ab && heute <= bis, frisch: H.konto.am >= ab };
      if (o.fenster && o.frisch) o.moeglich = Math.max(0, nz(H.konto.wert) - nz(H.puffer));
      if (!u && heute > bis) { o.q = Heute.quartalPlus(q, 1); o.ab = q0(o.q) + '-15'; }
      o.plan = planRest(o.q);
      o.haus = hausStand();
      return o;
    });
  }
  function q0(q) { return Heute.quartalVon(q).slice(0, 7); }
  function hausStand() {
    var k = D.eigenkapital, ok = !!D.heute.geldmarktAm, not = nz(k.notgroschen), kap = ok ? nz(k.kapital) : 0, ziel = 0; // ohne eingetragenen Stand bleibt das Haus leer
    if (nz(k.kaufpreis)) ziel = Vorsorge.eigenkapital(ekEingabe(), { heute: new Date(), inflation: D.settings.inflation, kist: D.settings.kistSatz, S: window.Steuer, _intern: true }).ziel;
    return { ok: ok, kapital: kap, not: not, ziel: ziel, fundament: not ? Math.min(1, kap / not) : 1, haus: ziel ? Math.max(0, Math.min(1, (kap - not) / ziel)) : 0 };
  }

  // Bilder, die sich füllen
  function glasBild(a) {
    a = Math.max(0, Math.min(1, a)); var y = 86 - 70 * a, x = 14 * (86 - y) / 80;
    return '<svg class="bild" viewBox="0 0 120 100" role="img" aria-label="Glas zu ' + Math.round(a * 100) + ' Prozent gefüllt">' +
      '<ellipse class="schatten" cx="60" cy="92" rx="34" ry="4"/><path class="glas" d="M28 8L38 88H82L92 8Z"/>' +
      (a > 0.01 ? '<clipPath id="glasform"><path d="M29 8L39 87H81L91 8Z"/></clipPath><g clip-path="url(#glasform)"><g class="wasser"><path d="M' + (38 - x * 0.62).toFixed(1) + ' ' + y.toFixed(1) + 'q11 -5 22 0t' + (22 + x * 1.24).toFixed(1) + ' 0L80 86H40Z"/><path class="welle" d="M' + (40 - x * 0.62).toFixed(1) + ' ' + Math.min(84, y + 7).toFixed(1) + 'q10 -4 20 0t' + (22 + x * 1.24).toFixed(1) + ' 0V88H36Z"/></g></g>' : '') +
      '<path class="kontur" d="M28 8L38 88H82L92 8"/><path class="glanz" d="M36 18L42 66"/>' + (a >= 0.995 ? '<path class="ok" d="M50 50l7 7 14-15"/>' : '') + '</svg>';
  }
  // Haus und Garten: Fundament = Notreserve, Mauern = Eigenkapital; der Baum wächst mit jeder Umbuchung und geht mit den Jahreszeiten
  function hausBild(h) {
    var m = +isoHeute().slice(5, 7), jz = m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'fruehling' : m <= 8 ? 'sommer' : 'herbst', u = Math.min(8, D.heute.umbuchungen.length), g = 7 + u * 1.5;
    var s = '<svg class="bild haus ' + jz + '" viewBox="0 0 140 100" role="img" aria-label="Fundament zu ' + Math.round(h.fundament * 100) + ' Prozent, Haus zu ' + Math.round(h.haus * 100) + ' Prozent gebaut">' +
      '<circle class="sonne" cx="122" cy="15" r="8"/><path class="boden" d="M0 92Q35 82 70 87T140 86V100H0Z"/>' +
      '<path class="stamm" d="M119 90V' + (82 - g * 0.6).toFixed(1) + '"/><circle class="krone" cx="119" cy="' + (80 - g).toFixed(1) + '" r="' + g.toFixed(1) + '"/>' +
      (h.haus * 15 >= 12.5 ? '' : '<path class="plan" d="M56 8L98 38H14Z M22 38V80H90V38"/>') + (h.fundament >= 1 ? '' : '<rect class="plan" x="14" y="82" width="84" height="9" rx="2"/>') +
      (h.fundament > 0.004 ? '<rect class="fund" x="14" y="82" width="' + Math.max(3, 84 * h.fundament).toFixed(1) + '" height="9" rx="2"/>' : '');
    var n = Math.round(h.haus * 15); if (h.haus > 0 && !n) n = 1;
    for (var i = 0; i < 12 && i < n; i++) { var r = Math.floor(i / 3), c = i % 3; s += '<rect class="stein" style="--i:' + i + '" x="' + (24 + c * 21.6) + '" y="' + (70 - r * 10) + '" width="19.6" height="8.4" rx="1.6"/>'; }
    if (n >= 6) s += '<path class="tuer" d="M50 78.6V64a6 6 0 0 1 12 0v14.6Z"/>';
    if (n >= 12) s += '<rect class="fenster" x="29" y="48" width="12" height="11" rx="1.5"/><rect class="fenster" x="71" y="48" width="12" height="11" rx="1.5"/>';
    if (n > 12) s += '<path class="dach" d="M56 9L98 38H14Z"/>';
    if (jz === 'winter') s += '<g class="schnee"><circle cx="12" cy="24" r="1.6"/><circle cx="30" cy="10" r="1.3"/><circle cx="104" cy="30" r="1.5"/><circle cx="88" cy="12" r="1.2"/><circle cx="133" cy="42" r="1.4"/></g>';
    return s + '</svg>';
  }

  // ---------------------------------------------------------------- Kompass: fünf Fragen auf einen Blick
  /* Stand je Bereich: 'ok' | 'los' (Handlung nötig) | 'tipp' (Anregung) | 'offen' (Angabe fehlt) */
  var KICON = {
    konto: '<path d="M3.5 7.5h17v11h-17zM3.5 11h17M7 15h4"/>', abw: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>', steuer: '<path d="M6 4l2 16h8l2-16M7 12h10"/>',
    haus: '<path d="M4 11.5L12 5l8 6.5M6.5 10v9h11v-9"/>', todo: '<path d="M4 7l2 2 3-3.5M4 15.5l2 2 3-3.5M12.5 8H20M12.5 16.5H20"/>'
  };
  function lageBereiche() {
    var H = D.heute, heute = isoHeute(), K = kontoLage(), S = steuerLage(), E = ekLage(), ab = offeneAbweichungen().filter(function (a) { return !a.gut; }).length;
    var td = todosFuer(Heute.quartal(heute)).filter(function (t) { return !t.ab && t.faellig; }), spaet = td.filter(function (t) { return t.faellig < heute; }).length, bald = td.filter(function (t) { return t.faellig >= heute && Heute.tageZwischen(heute, t.faellig) <= 7; });
    return [
      !K.an ? { st: 'offen', t: 'Kontostand fehlt' } : K.alt > 35 ? { st: 'offen', t: 'Kontostand ist ' + K.alt + ' Tage alt' } : K.v.tief.saldo < 0 ? { st: 'los', t: 'Am ' + tagKurz(K.v.tief.am) + ' fehlt Geld auf dem Konto', g: 1 } : { st: 'ok', t: 'Konto reicht' },
      ab ? { st: 'los', t: ab === 1 ? 'Eine Buchung ist auffällig' : ab + ' Buchungen sind auffällig', g: 4 } : { st: 'ok', t: 'nichts Auffälliges' },
      !S.an || !nz(H.steuerRate) ? { st: 'offen', t: 'Stand oder Rate der Rücklage fehlt' } : S.v.reicht ? { st: 'ok', t: 'Rücklage reicht' } : S.v.fehltAm ? { st: 'los', t: 'Die Steuerrücklage reicht noch nicht', g: 2 } : { st: 'tipp', t: 'Für die Nachzahlung fehlt noch etwas', g: 6 },
      E.fenster ? { st: 'tipp', t: E.moeglich ? 'Du kannst jetzt umbuchen' : 'Zeit für die Umbuchung', g: 5 } : !E.haus.ok ? { st: 'offen', t: 'Stand im Geldmarkt-ETF fehlt' } : { st: 'ok', t: 'nächste Umbuchung ab ' + tagKurz(E.ab) },
      spaet ? { st: 'los', t: spaet === 1 ? 'Ein To-do ist überfällig' : spaet + ' To-dos sind überfällig', g: 3 } : bald.length ? { st: 'tipp', t: bald[0].text + (bald[0].faellig === heute ? ' ist heute dran' : ' bis ' + tagKurz(bald[0].faellig)), g: 7 } : { st: 'ok', t: 'nichts Dringendes' }
    ].map(function (x, i) { return Object.assign(x, [{ id: 'konto', n: 'Konto', k: 'dauer' }, { id: 'abw', n: 'Auffälliges', k: 'abw' }, { id: 'steuer', n: 'Steuer', k: 'steuer' }, { id: 'haus', n: 'Haus', k: 'ek' }, { id: 'todo', n: 'To-dos', k: '' }][i], { i: i }); });
  }
  function kompassKarte() {
    var L = lageBereiche(), alt = Heute.tageZwischen(letzteBuchung(), isoHeute()), offen = L.filter(function (x) { return x.g; }).sort(function (a, b) { return a.g - b.g; }), top = offen[0];
    var winkel = top ? 60 + top.i * 60 : 0, R = 62, P = function (w, r) { w = w * Math.PI / 180; return (80 + r * Math.sin(w)).toFixed(1) + ' ' + (80 - r * Math.cos(w)).toFixed(1); };
    var s = '<svg viewBox="0 0 160 160" aria-hidden="true"><circle class="kinnen" cx="80" cy="80" r="50"/>';
    L.forEach(function (x) { var m = 60 + x.i * 60, r = x === top ? R + 5 : R; s += '<path class="ksektor b-' + x.id + ' ' + x.st + '" d="M' + P(m - 27, r) + 'A' + r + ' ' + r + ' 0 0 1 ' + P(m + 27, r) + '"/>'; });
    for (var i = 0; i < 24; i++) s += '<path class="kstrich" d="M' + P(i * 15, 46) + 'L' + P(i * 15, i % 6 ? 43 : 39) + '"/>';
    s += '<path class="kstern' + (top ? '' : ' an') + '" d="M80 7l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/><g class="knadel" style="--w:' + winkel + 'deg"><path class="n1" d="M80 38L88 80H72Z"/><path class="n2" d="M80 122L88 80H72Z"/><circle cx="80" cy="80" r="4"/></g></svg>';
    var titel = top ? top.t : alt > 35 ? 'Zeit für neue Umsätze' : 'Alles im Lot', rest = offen.length - 1;
    var unter = rest > 0 ? 'und noch ' + (rest === 1 ? 'eine Sache' : rest + ' Dinge') : '';
    return '<section class="kompass"><div class="koben"><button class="krose" data-act="kompass" aria-label="Kompass drehen und etwas über deine Zahlen erfahren">' + s + '</button><div class="ktext"><h1>' + esc(titel) + '</h1>' + (unter ? '<p>' + unter + '</p>' : '') +
      '<button class="hstand' + (alt > 35 ? ' alt' : '') + '" data-act="csv">Umsätze bis ' + tagKurz(letzteBuchung()) + '<br><u>aktualisieren</u></button></div></div><p class="kfakt" id="kfakt" aria-live="polite" hidden></p>' +
      '<div class="kleiste">' + L.map(function (x) {
        return '<button class="b-' + x.id + ' ' + x.st + '" data-act="' + (x.k ? 'h-blatt' : 'zu-todos') + '" data-k="' + x.k + '" aria-label="' + esc(x.n + ': ' + x.t) + '"><i><svg viewBox="0 0 24 24" aria-hidden="true">' + KICON[x.id] + '</svg>' + (x.st === 'ok' ? '<em class="kok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></em>' : '<em>' + (x.st === 'offen' ? '?' : '!') + '</em>') + '</i>' + x.n + '</button>';
      }).join('') + '</div></section>';
  }
  // Antippen dreht die Nadel und zeigt der Reihe nach etwas Wissenswertes aus den eigenen Zahlen
  function fakten() {
    return merke('fakten', function () {
      var l = monatsReihe().slice(-12), U = ueblich(), f = [], ein = U.ein, best = l.slice().sort(function (a, b) { return b.ein - a.ein; })[0], y = +isoHeute().slice(0, 4), A, hon = honorar();
      if (l.length < 3 || !(ein > 0)) return ['Mit jedem Import kennt der Kompass deine Zahlen besser.'];
      var ct = function (x) { return Math.round(x / ein * 100) + ' Cent'; };
      f.push('Von jedem Euro gingen zuletzt ' + ct(U.steuer) + ' ans Finanzamt, ' + ct(U.praxis) + ' in die Praxis und ' + ct(U.vorsorge) + ' in die Vorsorge.');
      f.push('Dein stärkster Monat war ' + monatName(best.monat) + ' mit ' + eur(best.ein) + '.');
      f.push('Die Praxis kostet dich etwa ' + eur(U.praxis * 12 / 365) + ' am Tag, auch sonntags.');
      if (hon) f.push('Die ersten ' + Math.ceil(U.praxis / hon) + ' Sitzungen im Monat decken deine Praxiskosten.');
      if (!hatJahr(y)) y--; A = auswertung(y);
      var bez = A.bezahlt.est + A.bezahlt.soli + A.bezahlt.kist; if (bez > 0) f.push('Für ' + y + ' hast du schon ' + eur(bez) + ' Steuern bezahlt.');
      if (A.ist.kvn > 0 && A.I.ein > 0) f.push(Math.round(A.ist.kvn / A.I.ein * 100) + ' % deiner Praxiseinnahmen ' + y + ' kamen von der KV.');
      if (D.heute.umbuchungen.length) f.push('Dein Baum ist mit ' + D.heute.umbuchungen.length + (D.heute.umbuchungen.length === 1 ? ' Umbuchung' : ' Umbuchungen') + ' gewachsen.');
      return f;
    });
  }
  function kompassDrehen() {
    var n = $('.knadel'), k = $('#kfakt'), f = fakten(); if (!n || !k) return;
    ui.dreh = (ui.dreh || 0) + 1; n.style.setProperty('--d', ui.dreh * 360 + 'deg');
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) { /* ignorieren */ } }
    ui.fakt = ui.fakt === undefined ? 0 : (ui.fakt + 1) % f.length; k.textContent = f[ui.fakt]; k.hidden = false; k.classList.remove('neu'); void k.offsetWidth; k.classList.add('neu');
  }

  // ---------------------------------------------------------------- Schätzfrage: erst vermuten, dann nachsehen
  // Wer vorher schätzt, behält Zahlen besser (Kim, Reinecke & Hullman, CHI 2017). Keine Punkte, keine Serien.
  function schaetzFragen() {
    var l = monatsReihe(), M = l[l.length - 1], U = ueblich(), hon = honorar(), f = [], mn, jahr = +isoHeute().slice(0, 4);
    if (l.length < 3) return f;
    mn = monatName(M.monat);
    f.push({ f: 'Wie viel hat dich die Praxis im ' + mn + ' gekostet?', w: M.praxis, b: 'praxis', s: 'Üblich sind ' + eur(U.praxis) + ' im Monat.' });
    if (U.ein > 0) f.push({ f: 'Wie viele Cent von jedem Euro hast du zuletzt ans Finanzamt überwiesen?', w: U.steuer / U.ein * 100, b: 'steuer', e: 'ct', s: 'Durchschnitt aus ' + U.n + ' abgeschlossenen Monaten. Nachzahlungen kommen später dazu.' });
    f.push({ f: 'Wie viel kam im ' + mn + ' herein?', w: M.ein, b: 'geld', s: 'Üblich sind ' + eur(U.ein) + ' im Monat.' });
    if (hon) f.push({ f: 'Wie viele Sitzungen im Monat decken deine Praxiskosten?', w: Math.ceil(U.praxis / hon), b: 'konto', e: 'n', s: 'Gerechnet mit ' + eur(hon) + ' je Sitzung.' });
    f.push({ f: 'Wie viel geht im Monat in deine Vorsorge?', w: U.vorsorge, b: 'vorsorge', s: 'Krankenversicherung, Versorgungswerk und Versicherungen, im Durchschnitt.' });
    var best = l.slice(-12).sort(function (a, b) { return b.ein - a.ein; })[0];
    f.push({ f: 'Wie viel kam in deinem stärksten Monat herein?', w: best.ein, b: 'geld', s: 'Das war ' + monatName(best.monat, true) + '.' });
    if (!hatJahr(jahr)) jahr--;
    var A = auswertung(jahr); if (A.P.gewinn > 0) f.push({ f: 'Wie viel bleibt dir ' + jahr + ' im Monat nach Steuern und Vorsorge?', w: Math.max(0, A.verfuegbar / 12), b: 'todo', s: 'Laut Hochrechnung.' });
    return f.filter(function (x) { return x.w > 0; });
  }
  function schaetzWert(q, w) { return q.e === 'ct' ? Math.round(w) + ' Cent' : q.e === 'n' ? Math.round(w) + '' : eur(w); }
  function karteSchaetz() {
    var Z = D.heute.schaetz, l = merke('schaetz', schaetzFragen); if (!l.length) return '';
    if (Z.tipp !== null && Z.bis && isoHeute() > Z.bis) { Z = { nr: nz(Z.nr) + 1, tipp: null, bis: '' }; }
    var q = l[nz(Z.nr) % l.length], saat = (nz(Z.nr) * 37 + Math.round(q.w)) % 100 / 100, roh = q.w * (1.35 + saat * 1.3), p = Math.pow(10, Math.floor(Math.log10(roh))), max = q.e === 'ct' ? 100 : Math.ceil(roh / p * 2) / 2 * p, step = q.e ? 1 : Math.max(1, Math.pow(10, Math.floor(Math.log10(max / 20))));
    var h = '<div class="card breit h-schaetz b-' + q.b + '"><div class="frage">Schätz mal</div><p class="squest">' + q.f + '</p>';
    if (Z.tipp === null) {
      var v = ui.schaetzTipp === null || ui.schaetzTipp === undefined ? Math.round(max / 2 / step) * step : ui.schaetzTipp;
      return h + '<output id="schaetz-aus">' + schaetzWert(q, v) + '</output><input type="range" id="schaetz" min="0" max="' + max + '" step="' + step + '" value="' + v + '" data-e="' + (q.e || '') + '" aria-label="Deine Schätzung"><div class="btns"><button class="btn primary" data-act="schaetz-ok">Nachsehen</button></div></div>';
    }
    var d = Math.abs(Z.tipp - q.w) / q.w, x = function (w) { return Math.min(100, w / max * 100).toFixed(1) + '%'; };
    return h + '<p class="sloes"><b>' + schaetzWert(q, q.w) + '</b> ' + (d <= 0.1 ? 'Volltreffer!' : d <= 0.25 ? 'Nah dran.' : Z.tipp > q.w ? 'Weniger, als du dachtest.' : 'Mehr, als du dachtest.') + '</p>' +
      '<div class="sbahn" role="img" aria-label="Geschätzt ' + schaetzWert(q, Z.tipp) + ', tatsächlich ' + schaetzWert(q, q.w) + '"><i style="width:' + x(q.w) + '"></i><em style="left:' + x(Z.tipp) + '"></em></div><p class="muted small">Dein Strich lag bei ' + schaetzWert(q, Z.tipp) + '. ' + q.s + '</p><div class="btns"><button class="btn" data-act="schaetz-neu">Nächste Frage</button></div></div>';
  }
  function schaetzAufloesen() {
    var e = $('#schaetz'); if (!e) return; var l = schaetzFragen(), Z = D.heute.schaetz;
    if (Z.tipp !== null && Z.bis && isoHeute() > Z.bis) Z = { nr: nz(Z.nr) + 1 };
    var q = l[nz(Z.nr) % l.length], t = +e.value;
    D.heute.schaetz = { nr: nz(Z.nr), tipp: t, bis: Heute.plusTage(isoHeute(), 6) }; ui.schaetzTipp = null; save();
    if (Math.abs(t - q.w) / q.w <= 0.1) konfetti();
  }

  // ---------------------------------------------------------------- Daueraufträge
  function kurzName(n) { return String(n || '').replace(/Psychotherapeutenversorgungswerk(\s*\(PVW\))?/i, 'Versorgungswerk'); }
  function betragText(x) { return Math.abs(x % 1) < 0.005 ? eur(x) : eur(x, 2); }
  // Erkannte Zahlungsreihen, die ein hinterlegter Dauerauftrag schon abdeckt
  function dauerDeckt(s) { return s.proMonat < 0 && D.heute.dauer.some(function (a) { return a.kat && a.kat === s.kat; }); }
  // Lastschriften, die die App aus mindestens drei gleichmäßigen Buchungen erkennt (z. B. Software, Versorgungswerk, Telefon)
  function abbuchungKey(s) { return s.kat + '|' + partnerSchluessel(s.name) + '|' + s.schritt; }
  function abbuchungenAlle() { return wiederkehrend().filter(function (s) { return s.proMonat < 0 && s.typisch !== null && (s.gruppe === 'praxis_aus' || s.gruppe === 'vorsorge') && !dauerDeckt(s); }); }
  function abbuchungen() { return abbuchungenAlle().filter(function (s) { return !D.heute.abbuchungAus[abbuchungKey(s)]; }); }
  function stromWeg(s) { return s.proMonat < 0 && !!D.heute.abbuchungAus[abbuchungKey(s)]; }
  function stromTermine(s, von, bis) {
    var l = [];
    for (var a = s.a + s.schritt, n = 0; n < 36; a += s.schritt, n++) {
      var d = lageDatum(a, s.o), am = Heute.iso(d); if (am > bis) break;
      if (am >= von) l.push({ am: am, betrag: d.getTime() === s.naechst || s.basis === null ? s.typisch : s.basis, name: s.name, key: abbuchungKey(s) });
    }
    return l;
  }
  function dauerPosten(von, bis) {
    var l = [];
    D.heute.dauer.forEach(function (a) { Heute.dauerTermine(a, von, bis).forEach(function (t) { l.push({ am: t.am, betrag: -t.betrag, name: a.name, fest: true }); }); });
    return l;
  }
  function kontoLage() {
    return merke('konto', function () {
      var H = D.heute, heute = isoHeute(), bis = Heute.plusTage(heute, 40), an = !!H.konto.am, von = an ? H.konto.am : heute, l = dauerPosten(von, bis);
      wiederkehrend().forEach(function (s) {
        if (dauerDeckt(s) || stromWeg(s) || s.typisch === null || s.kat === 'ausfall' || s.kat === 'privat' || ['praxis_ein', 'praxis_aus', 'vorsorge'].indexOf(s.gruppe) < 0) return;
        l = l.concat(stromTermine(s, '', bis));
      });
      return { an: an, bis: bis, alt: an ? Heute.tageZwischen(H.konto.am, heute) : 0, v: Heute.kontoVorschau({ stand: nz(H.konto.wert), standAm: von, heute: heute, bis: bis, posten: l }) };
    });
  }
  // Die nächsten Abgänge: ab 100 € einzeln, Kleineres bis zum letzten gezeigten Termin als Summe
  function dauerNaechste(n) {
    var heute = isoHeute(), bis = Heute.plusTage(heute, 100), l = dauerPosten(heute, bis);
    abbuchungen().forEach(function (s) { l = l.concat(stromTermine(s, heute, bis)); });
    l.sort(function (a, b) { return a.am < b.am ? -1 : a.am > b.am ? 1 : a.betrag - b.betrag; });
    var gross = l.filter(function (x) { return x.betrag <= -100 || x.fest; }).slice(0, n), ende = gross.length ? gross[gross.length - 1].am : bis;
    var klein = l.filter(function (x) { return x.betrag > -100 && !x.fest && x.am <= ende; });
    return { gross: gross, klein: klein.reduce(function (s, x) { return s + x.betrag; }, 0), n: klein.length, ende: ende };
  }
  function dauerZeile(x, cls) { return '<div class="dzeile' + (cls || '') + '"><span class="dtag">' + tagKurz(x.am) + '</span><span>' + esc(kurzName(x.name)) + '</span><b' + (x.betrag > 0 ? ' class="pos"' : '') + '>' + (x.betrag > 0 ? '+' : '−') + eur(Math.abs(x.betrag)) + '</b></div>'; }
  function karteDauer() {
    var H = D.heute;
    if (!H.dauer.length && (H.dauerAus || !abbuchungen().length)) return H.dauerAus ? '' : '<div class="card breit"><div class="frage">Daueraufträge</div><p class="satz">Hinterlege sie einmal, dann siehst du, was als Nächstes abgeht und ob das Geld reicht.</p><div class="btns"><button class="btn" data-act="h-blatt" data-k="dauer">Hinterlegen</button><button class="btn" data-act="dauer-aus">Nicht nötig</button></div></div>';
    var N = dauerNaechste(3), K = kontoLage(), t = K.v.tief, h = '<div class="card breit tippbar h-dauer b-konto" data-act="h-blatt" data-k="dauer" role="button" tabindex="0" aria-label="Daueraufträge und Kontostand im Detail"><div class="frage">Als Nächstes vom Geschäftskonto</div>' + N.gross.map(function (x) { return dauerZeile(x); }).join('') + (N.n ? '<div class="dzeile geschaetzt"><span class="dtag">bis ' + tagKurz(N.ende) + '</span><span>' + N.n + (N.n === 1 ? ' kleinere Abbuchung' : ' kleinere Abbuchungen') + '</span><b>−' + eur(-N.klein) + '</b></div>' : '');
    h += '<p class="dfuss' + (K.an && K.alt <= 35 && t.saldo < 0 ? ' warnt' : '') + '">' + (!K.an ? 'Für die Vorschau fehlt noch der Kontostand.' : K.alt > 35 ? 'Dein Kontostand ist ' + K.alt + ' Tage alt. Tippe ihn neu ein, dann rechnet die App voraus.' : t.saldo < 0 ? 'Am ' + tagKurz(t.am) + ' fehlen voraussichtlich <b>' + eur(-t.saldo) + '</b>.' : '<span class="haken">✓</span> Es reicht: tiefster Stand ≈ <b>' + eur(Math.round(t.saldo / 100) * 100) + '</b> am ' + tagKurz(t.am)) + '</p>' + (H.dauer.length ? '' : '<p class="muted small">Deine Daueraufträge sind noch nicht hinterlegt. Tippe hier, um sie einzutragen.</p>');
    return h + '</div>';
  }
  function kontoKurve(K) {
    var v = K.v, heute = isoHeute(), tage = Math.max(1, Heute.tageZwischen(heute, K.bis)), W = 320, HH = 110, werte = v.verlauf.map(function (x) { return x.saldo; }).concat([v.jetzt]);
    var max = Math.max.apply(null, werte.concat([1])), min = Math.min.apply(null, werte.concat([0])), X = function (am) { return (Heute.tageZwischen(heute, am) / tage * W).toFixed(1); }, Y = function (w) { return (6 + (max - w) / (max - min) * (HH - 12)).toFixed(1); };
    var p = 'M0 ' + Y(v.jetzt); v.verlauf.forEach(function (x) { p += 'H' + X(x.am) + 'V' + Y(x.saldo); }); p += 'H' + W;
    return '<svg class="kkurve" viewBox="0 0 ' + W + ' ' + HH + '" role="img" aria-label="Voraussichtlicher Kontostand: heute ' + eur(v.jetzt) + ', tiefster Stand ' + eur(v.tief.saldo) + ' am ' + tagKurz(v.tief.am) + '"><path class="fl" d="' + p + 'V' + Y(0) + 'H0Z"/><path class="null" d="M0 ' + Y(0) + 'H' + W + '"/><path class="li" d="' + p + '"/><circle cx="' + Math.min(W - 5, Math.max(5, +X(v.tief.am))) + '" cy="' + Y(v.tief.saldo) + '" r="4.5"/></svg><div class="kachse"><span>heute</span><span>' + tagKurz(K.bis) + '</span></div>';
  }
  var DAUER_MONATE = [[1, 'monatlich'], [3, 'vierteljährlich'], [6, 'halbjährlich'], [12, 'jährlich']];
  function dauerListe() {
    var heute = isoHeute();
    return D.heute.dauer.slice().sort(function (a, b) { return a.ab.slice(8) < b.ab.slice(8) ? -1 : 1; }).map(function (a) {
      var n = Heute.dauerTermine(a, heute, Heute.plusTage(heute, 400))[0], x = Heute.dauerAenderung(a);
      return '<button class="planzeile" data-act="dauer-auf" data-k="' + esc(a.id) + '"><span style="flex:1"><b>' + esc(a.name) + '</b><small>' + (n ? 'nächste ' + tagKurz(n.am) : 'keine Ausführung') + (+a.monate > 1 ? ' · ' + (DAUER_MONATE.filter(function (m) { return m[0] === +a.monate; })[0] || ['', ''])[1] : '') + (x && x.ab > heute ? ' · ab ' + tagKurz(x.ab) + ' ' + betragText(x.betrag) : '') + '</small></span><b>' + betragText(n ? n.betrag : +a.betrag) + '</b></button>';
    }).join('');
  }
  function abbuchungListe() {
    var heute = isoHeute(), l = abbuchungen(), weg = abbuchungenAlle().filter(function (s) { return D.heute.abbuchungAus[abbuchungKey(s)]; });
    if (!l.length && !weg.length) return '';
    var h = '<h3>Erkannte Abbuchungen · ' + eur(-l.reduce(function (x, s) { return x + s.typisch / s.schritt; }, 0)) + ' im Monat</h3><div class="dliste">' + l.map(function (s) {
      var n = stromTermine(s, heute, Heute.plusTage(heute, 400))[0];
      return '<button class="planzeile" data-act="abb-auf" data-k="' + esc(abbuchungKey(s)) + '"><span style="flex:1"><b>' + esc(kurzName(s.name)) + '</b><small>' + (n ? 'nächste um den ' + tagKurz(n.am) : '') + (s.schritt > 1 ? ' · ' + s.rhythmus : '') + '</small></span><b>' + betragText(-s.typisch) + '</b></button>';
    }).join('') + '</div>';
    if (weg.length) h += '<details class="mehr innen"><summary><span>Nicht eingeplant (' + weg.length + ')</span></summary><div class="mehrinhalt">' + weg.map(function (s) { return '<div class="abw weg"><div class="abwtext"><b>' + esc(s.name) + '</b><small>' + betragText(-s.typisch) + ' ' + s.rhythmus + '</small></div><button class="btn small" data-act="abb-an" data-k="' + esc(abbuchungKey(s)) + '">Einplanen</button></div>'; }).join('') + '</div></details>';
    return h + '<p class="muted small">Erkannt aus mindestens drei gleichmäßigen Buchungen. Mit jedem Import passt die App sie an.</p>';
  }
  function blattAbbuchung() {
    var s = abbuchungenAlle().filter(function (x) { return abbuchungKey(x) === ui.abbKey; })[0]; if (!s) return blattDauer();
    var n = stromTermine(s, isoHeute(), Heute.plusTage(isoHeute(), 400))[0];
    return '<p class="satz gr"><b>' + esc(kurzName(s.name)) + '</b><br>' + betragText(-s.typisch) + ' ' + s.rhythmus + (n ? ', nächste um den ' + tagKurz(n.am) : '') + '</p><p class="muted small">' + esc(katName(s.kat)) + (s.notiz && /Beitrag/.test(s.notiz) ? ' · ' + esc(s.notiz) : '') + '</p>' +
      '<h3>Bisher abgebucht</h3><div class="zliste">' + s.ereignisse.slice(-6).reverse().map(function (e) { return '<div class="zrow"><span>' + datumDE(e.datum) + '</span><b>' + betragText(-e.betrag) + '</b></div>'; }).join('') + '</div>' +
      '<p class="muted small">' + (-s.typisch >= (nz(D.heute.schwelleE) || 50) ? 'Fehlt eine Abbuchung oder weicht sie deutlich ab, meldet es die App nach dem Import.' : 'Fehlt sie, meldet die App das nicht: Gemeldet wird erst ab ' + eur(nz(D.heute.schwelleE) || 50) + ' (Einstellungen → Heute-Seite).') + '</p>' +
      '<div class="btns"><button class="btn primary" data-act="h-blatt" data-k="dauer">Fertig</button><button class="btn" data-act="abb-weg" data-k="' + esc(ui.abbKey) + '">Gekündigt – nicht mehr einplanen</button></div>';
  }
  function dauerForm() {
    return '<form data-form="dauer"><textarea id="dauer-text" rows="3" placeholder="01.02. Miete 500 €&#10;07.02. Gehalt 1.000 €, ab 07.05. 1.200 €" aria-label="Daueraufträge, je Zeile einer: Datum, Name, Betrag"></textarea><p class="muted small">Je Zeile: nächste Ausführung, Name, Betrag. Eine geplante Änderung kommt hinter „ab“. IBAN und Vertragsnummern gehören nicht hierher.</p><div class="btns"><button class="btn primary" type="submit">Hinzufügen</button></div></form>';
  }
  function blattDauer() {
    var H = D.heute; if (!H.dauer.length && !abbuchungenAlle().length) return dauerForm();
    var K = kontoLage(), t = K.v.tief, h = '';
    if (K.an) {
      h += '<p class="satz gr">' + (t.saldo < 0 ? '<b>Es wird eng.</b> Am ' + tagKurz(t.am) + ' fehlen etwa ' + eur(-t.saldo) + '.' : '<span class="haken">✓</span> <b>Es reicht.</b> Am tiefsten steht das Konto am ' + tagKurz(t.am) + ' mit etwa ' + eur(t.saldo) + '.') + '</p>' + kontoKurve(K);
      if (K.alt > 14) h += '<p class="muted small">Dein Kontostand ist ' + K.alt + ' Tage alt. Mit einem neuen wird die Vorschau genauer.</p>';
    }
    h += '<div class="fzgruppe">' + standFeld('heute.konto.wert', H.konto, 'Geschäftskonto', 'heutiger Stand') + '</div>';
    if (K.an) h += '<details class="mehr innen" data-auf="h-bew"' + (ui.offen['h-bew'] ? ' open' : '') + '><summary><span>Alle Bewegungen bis ' + tagKurz(K.bis) + '</span></summary><div class="mehrinhalt">' + K.v.verlauf.map(function (x) { return dauerZeile(x, x.fest ? '' : ' geschaetzt'); }).join('') + '<p class="muted small">Blasse Zeilen sind aus früheren Buchungen geschätzt. Nicht enthalten: die Restzahlung der KV, Honorare von Patient·innen, die Steuer-Vorauszahlung (kommt vom Tagesgeld) und die Umbuchung ins Eigenkapital.</p></div></details>';
    var m = H.dauer.reduce(function (s, a) { return s + Heute.dauerBetrag(a, isoHeute()) / Math.max(1, +a.monate || 1); }, 0);
    return h + (H.dauer.length ? '<h3>Daueraufträge · ' + eur(m) + ' im Monat</h3><div class="dliste">' + dauerListe() + '</div>' : '') + abbuchungListe() +
      '<details class="mehr innen" data-auf="h-dneu"' + (ui.offen['h-dneu'] || !H.dauer.length ? ' open' : '') + '><summary><span>Dauerauftrag hinzufügen</span></summary><div class="mehrinhalt">' + dauerForm() + '</div></details>';
  }
  function blattDauer1() {
    var i = D.heute.dauer.map(function (a) { return a.id; }).indexOf(ui.dauerId), a = D.heute.dauer[i]; if (!a) return blattDauer();
    var p = 'heute.dauer.' + i;
    return '<label class="f"><span>Name</span><input type="text" data-bindtext="' + p + '.name" value="' + esc(a.name) + '"></label><div class="fzgruppe">' + feldZeile(p + '.betrag', a.betrag, 'Betrag') + '</div>' +
      '<label class="f"><span>Erste oder nächste Ausführung</span><input type="date" data-bindtext="' + p + '.ab" value="' + esc(a.ab) + '"></label>' +
      '<label class="f"><span>Rhythmus</span><select data-bindtext="' + p + '.monate">' + DAUER_MONATE.map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === +a.monate ? ' selected' : '') + '>' + m[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="f"><span>Kategorie der Buchung</span><select data-bindtext="' + p + '.kat">' + katOptions(a.kat) + '</select></label>' +
      '<h3>Geplante Änderung</h3><label class="f"><span>gilt ab</span><input type="date" data-bindtext="' + p + '.folgeAb" value="' + esc(a.folgeAb || '') + '"></label><div class="fzgruppe">' + feldZeile(p + '.folgeBetrag', a.folgeBetrag || '', 'Neuer Betrag', 'die App erinnert dich rechtzeitig') + '</div>' +
      '<div class="btns"><button class="btn primary" data-act="h-blatt" data-k="dauer">Fertig</button><button class="btn danger" data-act="dauer-weg" data-k="' + esc(a.id) + '">Löschen</button></div>';
  }
  function dauerKatRaten(n) {
    var t = n.toLowerCase();
    return /finanzamt|steuer|rücklage|sparen|depot|etf/.test(t) ? 'sparen' : /gehalt|entnahme|lohn an mich/.test(t) ? 'entnahme' : /kranken/.test(t) ? 'kvpv' : /miete/.test(t) ? 'miete' : /versorgungswerk/.test(t) ? 'pvw' : /strom/.test(t) ? 'strom' : /telefon|internet/.test(t) ? 'telefon' : '';
  }
  function dauerNeu(text) {
    var heute = isoHeute(), n = 0, falsch = [];
    String(text || '').split('\n').forEach(function (z) {
      if (!z.trim()) return;
      var a = Heute.dauerLesen(z, heute); if (!a) { falsch.push(z.trim()); return; }
      if (D.heute.dauer.some(function (x) { return x.name.toLowerCase() === a.name.toLowerCase() && +x.betrag === a.betrag; })) return;
      D.heute.dauer.push({ id: 'd' + uid(), name: a.name, betrag: a.betrag, ab: a.ab, monate: 1, kat: dauerKatRaten(a.name), folgeAb: a.folgeAb, folgeBetrag: a.folgeBetrag }); n++;
    });
    if (n) save();
    toast(falsch.length ? (n ? n + ' hinterlegt. ' : '') + 'Nicht erkannt: ' + falsch[0].slice(0, 40) + ' – bitte Datum, Name, Betrag' : n ? n + (n === 1 ? ' Dauerauftrag' : ' Daueraufträge') + ' hinterlegt' : 'Schon hinterlegt');
  }

  // ---------------------------------------------------------------- To-dos fürs Quartal
  function autoTodos(q) {
    var H = D.heute, l = [], y = +q.slice(0, 4), n = +q.slice(6), m1 = q0(q), letzter = Heute.plusTage(Heute.plusTage(m1 + '-28', 7).slice(0, 7) + '-01', -1);
    var add = function (k, text, faellig, extra) { if (faellig >= H.start) l.push(Object.assign({ id: 'a|' + q + '|' + k, text: text, faellig: faellig, auto: true, ab: H.erledigt['a|' + q + '|' + k] || '' }, extra || {})); };
    // Umbuchung ins Eigenkapital
    var u = umbuchung(q), pl = planRest(q);
    add('umb', 'Überschuss umbuchen', m1 + '-20', { act: 'umb', s: u ? eur(u.betrag) + ' umgebucht' : pl > 0 ? 'Plan ≈ ' + eur(Math.round(pl / 100) * 100) : 'alles über dem Puffer', ab: u ? u.am : '' });
    // Vorauszahlung: 10.3., 10.6., 10.9., 10.12. (§ 37 Abs. 1 EStG)
    var am = y + '-' + pad(n * 3) + '-10', v = vzBetrag(y);
    if (v.w > 0) {
      var gebucht = D.buchungen.filter(function (b) { return gruppe(b.kat) === 'steuer' && b.betrag < 0 && jahrVon(b) === y && b.datum >= Heute.plusTage(am, -14) && b.datum <= Heute.plusTage(am, 12); }).map(function (b) { return b.datum; }).sort()[0];
      add('vz', 'Steuer-Vorauszahlung ' + eur(v.w), am, { s: v.sicher ? 'vorher vom Tagesgeld holen' : 'geschätzt wie ' + v.wie, ab: gebucht || H.erledigt['a|' + q + '|vz'] || '' });
    }
    if (n === 1 && !v.sicher && v.w > 0) add('bescheid', 'Vorauszahlungen ' + y + ' eintragen', y + '-01-31', { act: 'steuer', s: 'laut Bescheid' });
    // Honorarbescheid der KV: zwei Quartale zurück
    var hq = Heute.quartalPlus(q, -2);
    if (D.kvn[Heute.quartalPlus(hq, -1)] || D.kvn[hq]) add('kvn', 'KV-Bescheid ' + qName(hq) + ' eintragen', letzter, { act: 'kvn', ab: H.erledigt['a|' + q + '|kvn'] || (D.kvn[hq] && nz(D.kvn[hq].brutto) ? m1 + '-15' : '') });
    // Übergangsregel des Versorgungswerks (§ 25 Abs. 5 der Satzung ab 2027)
    if (q === '2027-Q1' && pvwPlanAktiv() && D.vorsorge.pvw.verlaengerung === 'ja') add('pvw', 'Antrag ans Versorgungswerk', '2027-03-31', { s: 'länger ermäßigt, § 25 Abs. 5' });
    // Geplante Änderung eines Dauerauftrags
    H.dauer.forEach(function (a) {
      var x = Heute.dauerAenderung(a); if (!x || Heute.quartal(x.faellig) !== q) return;
      add('da-' + a.id + '-' + x.ab, a.name + ': Dauerauftrag auf ' + betragText(x.betrag) + ' ändern', x.faellig, { dauer: a.id, s: (x.nach ? 'nach dem ' + tagKurz(x.nach) + ' · ' : '') + 'gilt ab ' + tagKurz(x.ab) });
    });
    // Geplante Einmalzahlungen
    (D.eigenkapital.einmal || []).forEach(function (e) {
      if (!e.am || Heute.quartal(e.am + '-01') !== q) return;
      add('ein-' + (e.id || e.name), e.name + ' in den Geldmarkt-ETF', Heute.plusTage(Heute.plusTage(e.am + '-28', 7).slice(0, 7) + '-01', -1), { s: '≈ ' + eur(nz(e.betrag)) });
    });
    return l;
  }
  function todosFuer(q) {
    var cur = Heute.quartal(isoHeute());
    var eigene = D.heute.todos.filter(function (t) { return t.q === q || (q === cur && t.q < q && !t.ab); }).map(function (t) { return Object.assign({ eigen: true, s: t.q < q ? 'noch aus ' + qName(t.q) : '' }, t); });
    return autoTodos(q).concat(eigene).sort(function (a, b) { return (a.ab ? 1 : 0) - (b.ab ? 1 : 0) || ((a.faellig || '9') < (b.faellig || '9') ? -1 : (a.faellig || '9') > (b.faellig || '9') ? 1 : 0); });
  }
  function todoQuartal() {
    var heute = isoHeute(), cur = Heute.quartal(heute), next = Heute.quartalPlus(cur, 1);
    if (ui.todoQ === cur || ui.todoQ === next) return ui.todoQ;
    return Heute.tageZwischen(heute, Heute.quartalBis(cur)) <= 14 && !todosFuer(cur).some(function (t) { return !t.ab; }) ? next : cur;
  }
  function todoZeile(t) {
    var heute = isoHeute(), spaet = !t.ab && t.faellig && t.faellig < heute, bald = !t.ab && t.faellig && !spaet && Heute.tageZwischen(heute, t.faellig) <= 7;
    return '<div class="todo' + (t.ab ? ' fertig' : '') + '" data-todo="' + esc(t.id) + '"><button class="todohaken" data-act="todo-ab" data-k="' + esc(t.id) + '" role="checkbox" aria-checked="' + !!t.ab + '" aria-label="' + esc(t.text) + '"><svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="11.5"/><path d="M8.5 14.5l4 4 7.5-8.5"/></svg></button>' +
      '<button class="todotext" data-act="todo-auf" data-k="' + esc(t.id) + '"><b>' + esc(t.text) + '</b>' + (t.s && !t.ab ? '<small>' + esc(t.s) + '</small>' : '') + '</button>' +
      (t.faellig ? '<span class="todotag' + (spaet ? ' spaet' : bald ? ' bald' : '') + '">' + (spaet ? 'seit ' : '') + tagKurz(t.faellig) + '</span>' : '') + '</div>';
  }
  function todoFinden(id) { var r = null; [0, 1].forEach(function (n) { todosFuer(Heute.quartalPlus(Heute.quartal(isoHeute()), n)).forEach(function (t) { if (t.id === id) r = r || t; }); }); return r; }
  // Weg durchs Quartal: eine Station je To-do, am Ende die Fahne
  function todoWeg(l, n) {
    var k = Math.min(l.length, 9), W = 320, x = function (i) { return 14 + i * (W - 44) / k; }, y = function (i) { return 24 + Math.sin(i * 1.25) * 11; }, da = Math.round(n / l.length * k), i;
    var bahn = function (bis) { var d = 'M' + x(0) + ' ' + y(0).toFixed(1); for (var t = 0.1; t <= bis + 0.001; t += 0.1) d += 'L' + x(t).toFixed(1) + ' ' + y(t).toFixed(1); return d; };
    var s = '<svg class="weg" viewBox="0 0 ' + W + ' 48" role="img" aria-label="' + n + ' von ' + l.length + ' erledigt"><path class="wbahn" d="' + bahn(k) + '"/>' + (da ? '<path class="wda" d="' + bahn(Math.min(k, da)) + '"/>' : '');
    for (i = 0; i < k; i++) s += '<circle class="' + (i < da ? 'wan' : i === da ? 'wjetzt' : 'wzu') + '" cx="' + x(i).toFixed(1) + '" cy="' + y(i).toFixed(1) + '" r="' + (i === da ? 8 : 6.5) + '"/>' + (i < da ? '<path class="whaken" d="M' + (x(i) - 2.8).toFixed(1) + ' ' + y(i).toFixed(1) + 'l2 2.2 3.6-4"/>' : '');
    return s + '<path class="wfahne' + (n === l.length ? ' an' : '') + '" d="M' + x(k).toFixed(1) + ' ' + (y(k) + 9).toFixed(1) + 'v-22h15l-4 5 4 5h-15"/></svg>';
  }
  function karteTodos() {
    var cur = Heute.quartal(isoHeute()), next = Heute.quartalPlus(cur, 1), q = todoQuartal(), l = todosFuer(q), n = l.filter(function (t) { return t.ab; }).length;
    var h = '<div class="card breit h-todos b-todo"><div class="khead"><div class="frage">To-dos im Quartal</div><div class="seg klein">' + [cur, next].map(function (x) { return '<button data-act="todo-q" data-q="' + x + '" aria-pressed="' + (x === q) + '">' + qName(x) + '</button>'; }).join('') + '</div></div>';
    if (l.length) h += todoWeg(l, n);
    h += '<div class="todos">' + (l.length ? l.slice(0, 5).map(todoZeile).join('') : '<p class="muted small">Für ' + qName(q, true) + ' steht nichts an.</p>') + '</div>' +
      (l.length > 5 ? '<details class="weitere" data-auf="h-todos"' + (ui.offen['h-todos'] ? ' open' : '') + '><summary>' + (l.length - 5) + ' weitere</summary><div class="todos">' + l.slice(5).map(todoZeile).join('') + '</div></details>' : '');
    return h + '<form class="todoneu" data-form="todo"><textarea id="todo-text" rows="1" placeholder="z. B. 31.03. Antrag abschicken" aria-label="Neues To-do, gern mit Datum am Anfang"></textarea><button class="btn" type="submit" aria-label="To-do hinzufügen">+</button></form></div>';
  }
  function todoNeu(text) {
    var heute = isoHeute(), q = todoQuartal(), n = 0, ziel = null;
    String(text || '').split('\n').forEach(function (z) {
      var t = Heute.todoLesen(z, heute); if (!t) return;
      var tq = t.faellig ? Heute.quartal(t.faellig) : q; if (tq < Heute.quartal(heute)) tq = Heute.quartal(heute);
      D.heute.todos.push({ id: 't' + uid(), text: t.text, faellig: t.faellig, q: tq, ab: '' }); n++; ziel = ziel || tq;
    });
    if (!n) { toast('Bitte zuerst einen Text eingeben'); return; }
    var cur = Heute.quartal(heute), sichtbar = ziel === cur || ziel === Heute.quartalPlus(cur, 1);
    if (sichtbar) ui.todoQ = ziel;
    save(); toast(n > 1 ? n + ' To-dos hinzugefügt' : sichtbar ? 'Hinzugefügt' : 'Hinzugefügt für ' + qName(ziel, true));
  }
  function todoAbhaken(id, el) {
    var t = todoFinden(id); if (!t) return;
    if (t.act === 'umb' && !t.ab) { hBlatt('umb'); return; }
    if (t.act === 'umb' && t.ab) { umbuchungZurueck(id.split('|')[1]); return; }
    var an = !t.ab, datum = an ? isoHeute() : '';
    if (t.eigen) D.heute.todos.forEach(function (x) { if (x.id === id) x.ab = datum; });
    else if (an) D.heute.erledigt[id] = datum; else delete D.heute.erledigt[id];
    if (!an && !t.eigen && todoAutoFest(id)) { toast('Das hat die App aus deinen Daten erkannt.'); return; }
    if (an && navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* ignorieren */ } }
    var zeile = el && el.closest('.todo'); if (zeile && an) zeile.classList.add('fertig', 'frisch');
    var q = t.eigen ? todoQuartal() : id.split('|')[1];
    setTimeout(function () { save(); if (an) quartalFeiern(q); }, an && !ruhig() ? 520 : 0);
  }
  // Automatisch erledigte To-dos (Buchung oder Bescheid vorhanden) lassen sich nicht zurücknehmen
  function todoAutoFest(id) { var t = todoFinden(id); return !!(t && t.ab); }
  function quartalFeiern(q) {
    var l = todosFuer(q); hCache.key = '';
    if (l.length < 2 || l.some(function (t) { return !t.ab; })) return;
    if (meilenstein('quartal-' + q, qName(q, true) + ' geschafft – alle To-dos erledigt.')) konfetti();
  }
  function konfetti() {
    if (ruhig()) return;
    var b = document.createElement('div'), f = ['var(--accent)', 'var(--teil-steuer)', 'var(--haus)', 'var(--warn)']; b.className = 'konfetti'; b.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 26; i++) b.innerHTML += '<i style="left:' + (4 + i * 3.6) + '%;background:' + f[i % 4] + ';--d:' + (i * 37 % 100 / 100).toFixed(2) + 's;--x:' + (i * 53 % 80 - 40) + 'px;--r:' + (i * 97 % 540 + 180) + 'deg"></i>';
    document.body.appendChild(b); setTimeout(function () { b.remove(); }, 3200);
  }

  // ---------------------------------------------------------------- Meilensteine
  // Die App schlägt nur vor. Erreicht ist ein Meilenstein erst, wenn er mit Datum (und Betrag) eingetragen wurde.
  var MS_GRUPPE = { gm: 'Geldmarkt-ETF', ae: 'Aktien-ETF', qu: 'Quartal', st: 'Steuer', im: 'Immobilie' };
  function msVorschlaege() {
    var not = nz(D.eigenkapital.notgroschen), y = +isoHeute().slice(0, 4), l = [];
    var gm = [5000, 10000, 25000, 50000, 75000, 100000, 150000].filter(function (w) { return w !== not; }).map(function (w) { return { k: 'gm-' + w, g: 'gm', t: eur(w) + ' im Geldmarkt-ETF', ziel: w }; });
    if (not) gm.push({ k: 'gm-not', g: 'gm', t: 'Notreserve voll', ziel: not });
    l = gm.sort(function (a, b) { return a.ziel - b.ziel; });
    l.push({ k: 'ae-start', g: 'ae', t: 'ETF-Sparplan gestartet' });
    [25000, 50000, 100000, 250000].forEach(function (w) { l.push({ k: 'ae-' + w, g: 'ae', t: eur(w) + ' im Aktien-ETF', ziel: w }); });
    l.push({ k: 'qu-1', g: 'qu', t: 'Erste Quartals-Umbuchung' }, { k: 'qu-4', g: 'qu', t: 'Vier Quartale in Folge umgebucht' });
    [y - 1, y].forEach(function (j) { if (hatJahr(j)) l.push({ k: 'st-' + j, g: 'st', t: 'Alle Vorauszahlungen ' + j + ' bezahlt' }); });
    l.push({ k: 'im-ziel', g: 'im', t: 'Eigenkapital fürs Haus beisammen' }, { k: 'im-kauf', g: 'im', t: 'Eigene Immobilie gekauft' });
    return l.filter(function (v) { return !D.heute.vorschlagWeg[v.k] && !D.heute.erreicht.some(function (e) { return e.k === v.k; }); });
  }
  function msStand(g) { var H = D.heute; return g === 'gm' && H.geldmarktAm ? nz(D.eigenkapital.kapital) : g === 'ae' && H.aktien.am ? nz(H.aktien.wert) : null; }
  function msUeber(v) { var st = v.ziel ? msStand(v.g) : null; return st !== null && st >= v.ziel; }
  // Je Gruppe das nächste offene Ziel; was der eingetragene Stand schon übersteigt, steht getrennt zum Eintragen bereit
  function msNaechste() { var da = {}; return msVorschlaege().filter(function (v) { if (da[v.g] || msUeber(v)) return false; da[v.g] = 1; return true; }); }

  // ---------------------------------------------------------------- Seite
  function einrichten() { var H = D.heute; return !H.konto.am || !H.tagesgeld.am || !(nz(H.puffer) > 0) || !(nz(H.steuerRate) > 0); }
  function viewHeute() {
    var h = installHinweis();
    if (!D.buchungen.length) {
      return h + '<h1>Willkommen</h1><p class="lead">Starte mit den Umsätzen deines Kontos (Excel oder CSV). Danach zeigt dir diese Seite, wo du stehst.</p>' +
        '<div class="card"><div class="btns"><button class="btn primary" data-act="csv">Kontoumsätze importieren</button><button class="btn" data-act="neu">Buchung anlegen</button>' +
        (hatFS ? '<button class="btn" data-act="datei-oeffnen">Vorhandene Datendatei öffnen</button>' : '<button class="btn" data-act="import-json">Datensicherung einlesen</button>') + '</div></div>';
    }
    if (fileHandle && dateiStatus === 'erlaubnis') h += '<div class="note warn"><b>Dateizugriff erneut erlauben.</b> <a href="#" data-act="datei-erlauben">Erlauben</a></div>';
    var ab = offeneAbweichungen(), S = steuerLage(), leer = D.buchungen.filter(function (b) { return !b.kat; }).length;
    h += kompassKarte();
    if (leer) h += '<button class="hzeile" data-act="ritual"><span>' + leer + (leer === 1 ? ' Buchung' : ' Buchungen') + ' noch ohne Kategorie</span><b>Zuordnen</b></button>';
    h += '<div class="antworten heute">';
    if (einrichten()) h += '<div class="card hero breit"><div class="frage">Einmal einrichten</div><p class="satz">Vier Zahlen, dann beantwortet die App Steuer und Eigenkapital für dich.</p><div class="btns"><button class="btn primary" data-act="h-blatt" data-k="stand">Los geht’s</button></div></div>';

    // 1. Rein und raus
    var mo = monatsReihe(), M = mo[mo.length - 1], U = ueblich();
    if (M) {
      var max = Math.max(M.ein, M.aus, U.ein, U.aus, 1), br = function (x) { return (Math.max(0, x) / max * 100).toFixed(1) + '%'; };
      h += '<div class="card breit h-geld b-geld tippbar" data-act="h-blatt" data-k="monat" role="button" tabindex="0" aria-label="Einnahmen und Ausgaben im Detail"><div class="khead"><div class="frage">' + monatName(M.monat) + '</div><span class="rest ' + (M.rest < 0 ? 'neg' : '') + '">' + (M.rest < 0 ? '−' : '+') + eur(Math.abs(M.rest)) + '</span></div>' +
        '<div class="gz"><span>Rein</span><div class="gb"><i class="ein" style="width:' + br(M.ein) + '"></i><em style="left:' + br(U.ein) + '"></em></div><b>' + eur(M.ein) + '</b></div>' +
        '<div class="gz"><span>Raus</span><div class="gb"><i class="praxis" style="width:' + br(M.praxis) + '"></i><i class="steuer" style="width:' + br(M.steuer) + '"></i><i class="vorsorge" style="width:' + br(M.vorsorge) + '"></i><em style="left:' + br(U.aus) + '"></em></div><b>' + eur(M.aus) + '</b></div>' +
        '<div class="gleg"><span class="praxis">Praxis</span><span class="steuer">Steuer</span><span class="vorsorge">Vorsorge</span><span class="strich">üblich</span></div></div>';
    }

    // 2. Abweichungen
    if (ab.length) h += '<div class="card breit h-abw b-abw"><div class="frage">' + (ab.length === 1 ? 'Das ist anders als sonst' : ab.length + ' Dinge sind anders als sonst') + '</div>' + ab.slice(0, 2).map(abwZeile).join('') + (ab.length > 2 ? '<button class="mehrlink" data-act="h-blatt" data-k="abw">' + (ab.length - 2) + ' weitere ansehen</button>' : '') + '</div>';

    // 3. Steuer
    var tj = Math.max(0, S.v.jetzt), nt = S.termine[0];
    h += '<div class="card halb h-steuer b-steuer tippbar" data-act="h-blatt" data-k="steuer" role="button" tabindex="0" aria-label="Steuerrücklage im Detail"><div class="frage">Steuer</div>' + glasBild(S.an && nt ? tj / nt.betrag : 0);
    if (!S.an) h += '<div class="kwert">Stand fehlt</div><div class="kzeile">Tagesgeld eintippen</div>';
    else if (!nt) h += '<div class="kwert">' + eur(tj) + '</div><div class="kzeile">keine Vorauszahlung eingetragen</div>';
    else h += '<div class="kwert">' + (!nz(D.heute.steuerRate) ? eur(tj) : S.v.reicht ? '<span class="haken">✓</span> reicht' : '+' + eur(Math.ceil(S.v.fehltMonat / 10) * 10)) + '</div><div class="kzeile">' + (S.v.reicht || !nz(D.heute.steuerRate) ? eur(tj) + ' von ' + eur(nt.betrag) + '<br>für den ' + tagKurz(nt.am) : S.v.fehltAm ? 'im Monat fehlen' : 'im Monat wären<br>auf der sicheren Seite') + '</div>';
    h += '</div>';

    // 4. Eigenkapital
    var E = ekLage();
    h += '<div class="card halb h-ek b-haus tippbar" data-act="h-blatt" data-k="ek" role="button" tabindex="0" aria-label="Eigenkapital im Quartal im Detail"><div class="frage">Eigenkapital</div>' + hausBild(E.haus);
    if (E.u) h += '<div class="kwert"><span class="haken">✓</span> ' + eur(E.u.betrag) + '</div><div class="kzeile">umgebucht in ' + qName(E.q) + '</div>';
    else if (E.moeglich !== undefined) h += '<div class="kwert">' + eur(E.moeglich) + '</div><div class="kzeile">kannst du jetzt umbuchen</div>';
    else if (E.fenster) h += '<div class="kwert">Jetzt prüfen</div><div class="kzeile">Kontostand eintippen</div>';
    else if (E.plan === null) h += '<div class="kwert">ab ' + tagKurz(E.ab) + '</div><div class="kzeile">nächste Umbuchung</div>';
    else h += '<div class="kwert">≈ ' + eur(Math.round(E.plan / 100) * 100) + '</div><div class="kzeile">Plan für ' + qName(E.q) + '<br>ab ' + tagKurz(E.ab) + ' umbuchen</div>';
    h += '</div>';

    h += karteDauer();

    // 5. To-dos, darunter Rückblick und Meilensteine
    h += karteTodos() + karteSchaetz();
    var rq = rueckblickQuartal(), na = msNaechste()[0], naS = na ? msStand(na.g) : null;
    if (rq) h += '<button class="card halb h-klein b-vorsorge" data-act="story" data-q="' + rq + '"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M3.5 6v12M20.5 6v12"/></svg><span><b>Rückblick ' + qName(rq) + '</b><small>fünf Karten</small></span></button>';
    h += '<button class="card ' + (rq ? 'halb' : 'breit') + ' h-klein b-praxis" data-act="h-blatt" data-k="meilen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/></svg><span><b>Meilensteine</b><small>' + (na && na.ziel && naS !== null && naS < na.ziel ? 'noch ' + eur(na.ziel - naS) + ' bis ' + eur(na.ziel) : D.heute.erreicht.length ? D.heute.erreicht.length + ' erreicht' : 'Vorschläge ansehen') + '</small></span></button>';
    h += '</div>';
    return h;
  }

  // ---------------------------------------------------------------- Blätter der Seite „Heute“
  var BLATT_TITEL = { steuer: 'Steuerrücklage', kurs: 'Kurs', 'h-monat': 'Rein und raus', 'h-abw': 'Anders als sonst', 'h-steuer': 'Lege ich genug zurück?', 'h-ek': 'Eigenkapital', 'h-stand': 'Kontostände', 'h-umb': 'Überschuss umbuchen', 'h-meilen': 'Meilensteine', 'h-dauer': 'Geschäftskonto', 'h-dauer1': 'Dauerauftrag', 'h-abb': 'Abbuchung', 'h-ms': 'Meilenstein' };
  function hBlatt(k) { if (k === 'monat') ui.hMonat = null; karteBlatt('h-' + k); }
  function standFeld(pfad, o, label, hilfe) { return '<label class="fz"><span>' + label + '<small>' + (o.am ? 'Stand ' + tagKurz(o.am) : hilfe) + '</small></span><input type="number" step="any" inputmode="decimal" data-bind="' + pfad + '" value="' + (o.am ? o.wert : '') + '" placeholder="€"></label>'; }
  function standFelder() {
    var H = D.heute;
    return '<div class="fzgruppe">' + standFeld('heute.konto.wert', H.konto, 'Geschäftskonto', 'heutiger Stand') + standFeld('heute.tagesgeld.wert', H.tagesgeld, 'Steuer-Tagesgeld', 'heutiger Stand, auch 0') + '</div>';
  }
  function festeFelder() {
    var H = D.heute;
    return '<div class="fzgruppe">' + feldZeile('heute.puffer', nz(H.puffer) || '', 'Puffer auf dem Geschäftskonto', 'bleibt nach der Umbuchung liegen') + feldZeile('heute.steuerRate', nz(H.steuerRate) || '', 'Steuer-Rücklage im Monat', 'dein Dauerauftrag aufs Tagesgeld') + '</div>';
  }
  function blattStand() {
    var H = D.heute, neu = einrichten();
    return (neu ? '<p class="satz">Die ersten beiden tippst du etwa einmal im Monat neu ein, die anderen nur, wenn sich etwas ändert.</p>' : '') + standFelder() +
      (H.konto.am && H.tagesgeld.am && (H.konto.am < isoHeute() || H.tagesgeld.am < isoHeute()) ? '<div class="btns"><button class="btn" data-act="stand-gleich">Beide unverändert</button></div>' : '') + festeFelder() +
      '<div class="btns"><button class="btn primary" data-act="dlg-zu">Fertig</button></div>';
  }
  function blattMonat() {
    var l = monatsReihe(), i = ui.hMonat === null || ui.hMonat === undefined ? l.length - 1 : Math.max(0, Math.min(l.length - 1, ui.hMonat)), M = l[i]; if (!M) return '';
    var U = ueblich(), zeig = l.slice(-12), off = l.length - zeig.length, max = Math.max.apply(null, zeig.map(function (x) { return Math.max(x.ein, x.aus); }).concat([1]));
    var h = '<div class="mstreif">' + zeig.map(function (x, n) { return '<button data-act="h-monat" data-i="' + (off + n) + '" aria-pressed="' + (off + n === i) + '" aria-label="' + monatName(x.monat, true) + ': ' + eur(x.ein) + ' rein, ' + eur(x.aus) + ' raus"><span><i class="ein" style="height:' + (x.ein / max * 100).toFixed(1) + '%"></i><i class="aus" style="height:' + (x.aus / max * 100).toFixed(1) + '%"></i></span>' + MONATE[+x.monat.slice(5, 7) - 1] + '</button>'; }).join('') + '</div>';
    h += '<h3 class="mtitel">' + monatName(M.monat, true) + '</h3>';
    var z = function (n, w, u, cls) { return '<div class="zrow ' + (cls || '') + '"><span>' + n + '</span><b>' + eur(w) + '</b><b>' + eur(u) + '</b></div>'; };
    h += '<div class="zliste drei"><div class="zrow kopfz"><span></span><b>Monat</b><b>üblich</b></div>' + z('Rein', M.ein, U.ein, 'sum') + z('Praxis', M.praxis, U.praxis) + z('Steuer', M.steuer, U.steuer) + z('Vorsorge', M.vorsorge, U.vorsorge) + z('Bleibt', M.rest, U.rest, 'sum') + '</div>';
    var top = Object.keys(M.kats).sort(function (a, b) { return M.kats[b] - M.kats[a]; }).slice(0, 5);
    if (top.length) h += '<h3>Größte Ausgaben</h3><div class="zliste">' + top.map(function (k) { return '<div class="zrow"><span>' + esc(katName(k)) + '</span><b>' + eur(M.kats[k]) + '</b></div>'; }).join('') + '</div>';
    return h + '<p class="muted small">„Üblich“ ist der Durchschnitt aus ' + U.n + ' Monaten. Gehalt an dich und Umbuchungen zählen nicht als Ausgabe. Die KV zahlt mal am Monatsende, mal am Monatsanfang – einzelne Monate schwanken deshalb.</p>' +
      '<div class="btns"><button class="btn" data-act="h-buchungen" data-m="' + M.monat + '">Buchungen ansehen</button></div>';
  }
  function blattAbw() {
    var o = offeneAbweichungen(), g = abweichungen().filter(function (a) { return D.heute.gesehen[a.key]; });
    return (o.length ? o.map(abwZeile).join('') : '<p class="satz"><span class="haken">✓</span> Alles geprüft.</p>') +
      (g.length ? '<h3>Schon geprüft</h3>' + g.map(function (a) { var x = abwText(a); return '<div class="abw weg"><div class="abwtext"><b>' + x.t + '</b><small>' + x.s + '</small></div><button class="btn small" data-act="abw-zurueck" data-k="' + esc(a.key) + '">Zurück</button></div>'; }).join('') : '') +
      '<p class="muted small">Gemeldet wird ab ' + Math.round((nz(D.heute.schwelleP) || 0.25) * 100) + ' % und ' + eur(nz(D.heute.schwelleE) || 50) + ' Unterschied, neue Empfänger ab ' + eur(nz(D.heute.gross) || 200) + '. Ändern unter Einstellungen → Heute-Seite.</p>';
  }
  function blattSteuer() {
    var S = steuerLage(), H = D.heute, v = S.v, y = +isoHeute().slice(0, 4), h = '';
    if (S.an && nz(H.steuerRate)) h += '<p class="satz gr">' + (v.reicht ? '<span class="haken">✓</span> <b>Ja, es reicht.</b> In zwölf Monaten bleiben etwa ' + eur(v.ende) + ' übrig.' : v.fehltAm ? '<b>Noch nicht ganz.</b> Am ' + tagKurz(v.fehltAm) + ' wird es eng. Mit ' + eur(Math.ceil(v.fehltMonat / 10) * 10) + ' mehr im Monat reicht es.' : '<b>Für alle Vorauszahlungen reicht es.</b> Für die Nachzahlung wären ' + eur(Math.ceil(v.fehltMonat / 10) * 10) + ' mehr im Monat nötig.') + '</p>';
    var z = [['Heute auf dem Tagesgeld' + (S.alt > 0 ? ' (fortgeschrieben)' : ''), eur(v.jetzt)], ['+ ' + v.raten + ' × ' + eur(nz(H.steuerRate)), eur(v.eingezahlt)]];
    var gl = S.termine.length > 1 && S.termine.every(function (t) { return t.betrag === S.termine[0].betrag; });
    if (gl) z.push(['− ' + S.termine.length + ' Vorauszahlungen zu ' + eur(S.termine[0].betrag) + (S.termine.every(function (t) { return t.sicher; }) ? '' : ' (geschätzt)'), eur(-S.termine[0].betrag * S.termine.length)]);
    else S.termine.forEach(function (t) { z.push(['− Vorauszahlung ' + tagKurz(t.am) + (t.sicher ? '' : ' (geschätzt)'), eur(-t.betrag)]); });
    S.ohne.forEach(function (t) { z.push(['− ' + t.name + (t.y ? ' (geschätzt)' : ''), eur(-t.betrag)]); });
    z.push(['Bleibt in zwölf Monaten', eur(v.ende), 'sum']);
    h += zliste(z) + standFeldNurSteuer();
    var vj = vzBetrag(y).sicher && +isoHeute().slice(5, 7) >= 11 ? y + 1 : y, p = 'steuer.' + vj + '.vz', vz = st(vj).vz;
    h += '<details class="mehr innen" data-auf="h-vz"' + (ui.offen['h-vz'] || (!vzBetrag(vj).sicher && ui.offen['h-vz'] === undefined) ? ' open' : '') + '><summary><span>Vorauszahlungen ' + vj + '<small>Jahressummen aus dem Bescheid</small></span></summary><div class="mehrinhalt"><div class="fzgruppe">' + feldZeile(p + '.est', nz(vz.est) || '', 'Einkommensteuer im Jahr') + feldZeile(p + '.soli', nz(vz.soli) || '', 'Solidaritätszuschlag im Jahr') + feldZeile(p + '.kist', nz(vz.kist) || '', 'Kirchensteuer im Jahr') + '</div></div></details>';
    h += '<details class="mehr innen" data-auf="h-nz"' + (ui.offen['h-nz'] ? ' open' : '') + '><summary><span>Nachzahlung selbst eintragen<small>' + (H.nachzahlung !== '' && H.nachzahlung !== null ? eur(nz(H.nachzahlung)) : 'die App schätzt aus deinen Buchungen') + '</small></span></summary><div class="mehrinhalt"><label class="fz"><span>Erwartete Nachzahlung<small>leer = Schätzung der App</small></span><input type="number" step="any" inputmode="decimal" data-bindleer="heute.nachzahlung" value="' + (H.nachzahlung === '' || H.nachzahlung === null ? '' : nz(H.nachzahlung)) + '" placeholder="Schätzung"></label></div></details>';
    if (S.ohne.some(function (t) { return t.y; }) && Heute.tageZwischen(letzteBuchung(), isoHeute()) > 14) h += '<p class="muted small">Die Nachzahlung ist aus Umsätzen bis ' + tagKurz(letzteBuchung()) + ' hochgerechnet. Nach dem nächsten Import wird sie genauer.</p>';
    return h + '<div class="btns"><button class="btn" data-tab="steuer">Zur Steuerrechnung</button></div>';
  }
  function standFeldNurSteuer() { var H = D.heute; return '<div class="fzgruppe" style="margin-top:12px">' + standFeld('heute.tagesgeld.wert', H.tagesgeld, 'Steuer-Tagesgeld', 'heutiger Stand, auch 0') + feldZeile('heute.steuerRate', nz(H.steuerRate) || '', 'Rücklage im Monat', 'Dauerauftrag, gerechnet zum 7.') + '</div>'; }
  function blattEk() {
    var E = ekLage(), h = E.haus, H = D.heute, s = '<div class="grossbild">' + hausBild(h) + '</div>';
    if (!h.ok) s += '<p class="satz">Trag unten ein, wie viel <b>heute</b> im Geldmarkt-ETF liegt. Dann wächst hier dein Haus.</p>';
    else if (h.not) s += '<p class="satz"><b>Fundament:</b> ' + eur(Math.min(h.kapital, h.not)) + ' von ' + eur(h.not) + ' Notreserve</p>';
    if (h.ok && h.ziel) s += '<p class="satz"><b>Haus:</b> ' + eur(Math.max(0, h.kapital - h.not)) + ' von ' + eur(h.ziel) + ' Eigenkapital <span class="muted">(in heutigem Geld)</span></p>';
    if (E.u) s += '<p class="satz"><span class="haken">✓</span> Für ' + qName(E.q) + ' hast du ' + eur(E.u.betrag) + ' umgebucht.</p>';
    else if (E.fenster) {
      s += '<h3>Jetzt umbuchen</h3>' + '<div class="fzgruppe">' + standFeld('heute.konto.wert', H.konto, 'Geschäftskonto', 'Stand nach der Restzahlung') + feldZeile('heute.puffer', nz(H.puffer) || '', 'Puffer') + '</div>';
      if (E.moeglich !== undefined) s += '<p class="satz gr">Umbuchen kannst du <b>' + eur(E.moeglich) + '</b>.</p>';
      s += '<div class="btns"><button class="btn primary" data-act="h-blatt" data-k="umb">Umbuchung eintragen</button></div>';
    } else s += '<h3>Nächste Umbuchung</h3><p class="satz">Ab ' + tagKurz(E.ab) + ', sobald die Restzahlung der KV da ist: alles über ' + (nz(H.puffer) ? eur(nz(H.puffer)) : 'deinem Puffer') + '.' + (E.plan !== null ? ' Laut Plan sind es etwa <b>' + eur(Math.round(E.plan / 100) * 100) + '</b> im Quartal; was wirklich geht, zeigt dann dein Kontostand.' : '') + '</p>';
    s += '<h3>Geldmarkt-ETF</h3><div class="fzgruppe">' + geldmarktFeld() + '</div>';
    if (H.umbuchungen.length) s += '<div class="zliste">' + H.umbuchungen.slice().sort(function (a, b) { return a.q < b.q ? 1 : -1; }).slice(0, 8).map(function (u) { return '<div class="zrow"><span>' + qName(u.q, true) + '</span><b>+' + eur(u.betrag) + '</b></div>'; }).join('') + '</div>';
    return s + '<div class="btns"><button class="btn" data-tab="eigenkapital">Zum Eigenkapital-Plan</button></div>';
  }
  function geldmarktFeld() { var am = D.heute.geldmarktAm; return feldZeile('eigenkapital.kapital', am ? D.eigenkapital.kapital : '', 'Geldmarkt-ETF', am ? 'Stand ' + tagKurz(am) + ' · jede Umbuchung kommt dazu' : 'heutiger Wert' + (nz(D.eigenkapital.kapital) ? ', bisher nur Planwert ' + eur(D.eigenkapital.kapital) : '')); }
  function umbQuartal() { var q = Heute.quartal(isoHeute()); return umbuchung(q) ? Heute.quartalPlus(q, 1) : ui.todoQ && ui.todoQ > q ? ui.todoQ : q; }
  function blattUmb() {
    var E = ekLage(), q = umbQuartal();
    return '<p class="satz">Wie viel hast du für ' + qName(q, true) + ' in den Geldmarkt-ETF umgebucht?</p><label class="f"><span>Betrag</span><input type="number" id="umb-betrag" class="grossfeld" step="any" inputmode="decimal" value="' + (E.moeglich ? Math.floor(E.moeglich) : '') + '" placeholder="€"></label>' +
      (D.heute.geldmarktAm ? '' : '<label class="f"><span>So viel lag vorher schon im Geldmarkt-ETF</span><input type="number" id="umb-vorher" step="any" inputmode="decimal" placeholder="€"></label>') +
      '<div class="btns"><button class="btn primary" data-act="umb-ok">Eintragen</button><button class="btn" data-act="dlg-zu">Abbrechen</button></div>';
  }
  function umbuchungEintragen() {
    var b = nz($('#umb-betrag').value), q = umbQuartal(); if (!(b > 0)) { toast('Bitte einen Betrag eingeben'); return; }
    var vor = $('#umb-vorher'); if (vor) { if (vor.value === '') { toast('Bitte auch den Stand vor der Umbuchung eingeben'); return; } D.eigenkapital.kapital = nz(vor.value); }
    D.heute.geldmarktAm = isoHeute();
    D.heute.umbuchungen.push({ q: q, betrag: b, am: isoHeute() }); D.eigenkapital.kapital = Math.round((nz(D.eigenkapital.kapital) + b) * 100) / 100;
    if (D.heute.konto.am) D.heute.konto.wert = Math.round((nz(D.heute.konto.wert) - b) * 100) / 100;
    $('#dlg').close(); if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* ignorieren */ } }
    save(); konfetti(); toast(eur(b) + ' mehr für dein Eigenkapital', 'Rückgängig', function () { umbuchungZurueck(q); });
    setTimeout(function () { quartalFeiern(q); }, 1200);
  }
  function umbuchungZurueck(q) {
    var u = umbuchung(q); if (!u) return;
    D.heute.umbuchungen = D.heute.umbuchungen.filter(function (x) { return x !== u; }); D.eigenkapital.kapital = Math.round((nz(D.eigenkapital.kapital) - u.betrag) * 100) / 100;
    if (D.heute.konto.am) D.heute.konto.wert = Math.round((nz(D.heute.konto.wert) + u.betrag) * 100) / 100;
    save(); toast('Umbuchung ' + qName(q, true) + ' zurückgenommen');
  }
  var MS_BILD = { gm: '<path d="M5 9c0-1.7 3-3 7-3s7 1.3 7 3-3 3-7 3-7-1.3-7-3zm0 0v6c0 1.7 3 3 7 3s7-1.3 7-3V9M5 12c0 1.7 3 3 7 3s7-1.3 7-3"/>', ae: '<path d="M4 17l5-5 4 3 7-8M15 7h5v5"/>', qu: '<path d="M4 9h13l-3-3M20 15H7l3 3"/>', st: '<path d="M6 4l2 16h8l2-16M7 12h10"/>', im: '<path d="M4 11.5L12 5l8 6.5M6.5 10v9h11v-9"/>', ei: '<path d="M12 4l2.3 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.8 2.7 1.1-5.4-4-3.7 5.4-.6z"/>' };
  var MS_FARBE = { gm: 'haus', ae: 'vorsorge', qu: 'konto', st: 'steuer', im: 'geld', ei: 'todo' };
  function msGruppe(k) { var g = String(k || '').split('-')[0]; return MS_BILD[g] ? g : 'ei'; }
  function abzeichen(g, a, an) {
    var U = 2 * Math.PI * 26;
    return '<svg class="abz' + (an ? ' an' : '') + ' b-' + MS_FARBE[g] + '" viewBox="0 0 60 60" aria-hidden="true"><circle class="agrund" cx="30" cy="30" r="22"/><circle class="aring" cx="30" cy="30" r="26"/>' + (!an && a ? '<circle class="afort" cx="30" cy="30" r="26" stroke-dasharray="' + (a * U).toFixed(1) + ' ' + U.toFixed(1) + '" transform="rotate(-90 30 30)"/>' : '') + '<g transform="translate(16 16) scale(1.17)">' + MS_BILD[g] + '</g></svg>';
  }
  function msZeile(v) {
    var st = v.ziel ? msStand(v.g) : null, a = st === null ? null : Math.max(0, Math.min(1, st / v.ziel));
    return '<div class="ms">' + abzeichen(v.g, a, false) + '<span><b>' + esc(v.t) + '</b>' + (a === null ? '' : '<small>' + (st >= v.ziel ? 'dein Stand: ' + eur(st) : eur(st) + ' von ' + eur(v.ziel)) + '</small>') + '</span><button class="btn small" data-act="ms-neu" data-k="' + esc(v.k) + '">Erreicht</button></div>';
  }
  function blattMeilen() {
    var H = D.heute, next = msNaechste(), ueber = msVorschlaege().filter(msUeber), rest = msVorschlaege().filter(function (v) { return next.indexOf(v) < 0 && ueber.indexOf(v) < 0; }), an = H.erreicht.slice().sort(function (a, b) { return a.am < b.am ? 1 : -1; });
    var h = '<div class="fzgruppe">' + geldmarktFeld() + feldZeile('heute.aktien.wert', H.aktien.am ? H.aktien.wert : '', 'Aktien-ETF', H.aktien.am ? 'Stand ' + tagKurz(H.aktien.am) : 'heutiger Wert laut Depot') + '</div>';
    if (an.length) h += '<h3>Deine Sammlung</h3><div class="abzliste">' + an.map(function (e) { return '<button data-act="ms-auf" data-k="' + esc(e.id) + '">' + abzeichen(msGruppe(e.k), 1, true) + '<b>' + esc(e.t) + '</b><small>' + (e.betrag === '' || e.betrag === null ? '' : betragText(+e.betrag) + '<br>') + datumDE(e.am) + '</small></button>'; }).join('') + '</div>';
    if (ueber.length) h += '<h3>Schon geschafft? Dann trag es ein</h3>' + ueber.map(msZeile).join('');
    if (next.length) h += '<h3>Als Nächstes</h3>' + next.map(msZeile).join('');
    if (rest.length) h += '<details class="mehr innen" data-auf="h-ms"' + (ui.offen['h-ms'] ? ' open' : '') + '><summary><span>Weitere Vorschläge (' + rest.length + ')</span></summary><div class="mehrinhalt">' + rest.map(msZeile).join('') + '</div></details>';
    return h + '<div class="btns"><button class="btn" data-act="ms-neu" data-k="">Eigenen Meilenstein eintragen</button></div><p class="muted small">Die App schlägt nur vor. Erreicht ist ein Meilenstein erst, wenn du ihn einträgst.</p>';
  }
  function blattMs() {
    var m = ui.ms || {};
    return '<label class="f"><span>Meilenstein</span><input type="text" id="ms-titel" value="' + esc(m.t || '') + '" placeholder="z. B. Erste Privatpatientin"></label>' +
      '<label class="f"><span>Erreicht am</span><input type="date" id="ms-am" value="' + esc(m.am || '') + '" max="' + isoHeute() + '"></label>' +
      '<label class="f"><span>Betrag (wenn es einen gibt)</span><input type="number" id="ms-betrag" step="any" inputmode="decimal" value="' + (m.betrag === 0 || m.betrag ? m.betrag : '') + '" placeholder="€"></label>' +
      '<div class="btns"><button class="btn primary" data-act="ms-ok">' + (m.id ? 'Speichern' : 'Eintragen') + '</button>' + (m.id ? '<button class="btn danger" data-act="ms-weg">Löschen</button>' : m.k ? '<button class="btn" data-act="ms-aus">Vorschlag ausblenden</button>' : '') + '</div>';
  }
  function msSpeichern() {
    var m = ui.ms || {}, t = $('#ms-titel').value.trim(), am = $('#ms-am').value, b = $('#ms-betrag').value;
    if (!t) { toast('Bitte einen Namen eingeben'); return; }
    if (!am) { toast('Bitte das Datum eingeben'); return; }
    if (am > isoHeute()) { toast('Das Datum liegt in der Zukunft'); return; }
    var neu = !m.id, e = neu ? { id: 'm' + uid(), k: m.k || '' } : D.heute.erreicht.filter(function (x) { return x.id === m.id; })[0];
    e.t = t; e.am = am; e.betrag = b === '' ? '' : nz(b);
    if (neu) D.heute.erreicht.push(e);
    speicherStand++; hBlatt('meilen'); save(); if (neu) { konfetti(); toast('Eingetragen: ' + t); }
  }
  function todoBlatt(id) {
    var t = todoFinden(id); if (!t) return;
    if (t.act === 'umb') { if (t.ab) hBlatt('ek'); else hBlatt('umb'); return; }
    if (t.act === 'steuer') { ui.offen['h-vz'] = true; hBlatt('steuer'); return; }
    if (t.act === 'kvn') { zuSeite('kvn'); return; }
    if (t.dauer) { ui.dauerId = t.dauer; hBlatt('dauer1'); return; }
    if (!t.eigen) { if (/\|vz$/.test(id)) hBlatt('steuer'); return; }
    var dlg = $('#dlg'); dlg.className = 'blatt'; dlg.onclose = null; delete dlg.dataset.blatt;
    var p = 'heute.todos.' + D.heute.todos.map(function (x) { return x.id; }).indexOf(id);
    dlg.innerHTML = '<div class="blattgriff"></div><div class="dhead"><h2>To-do</h2><button class="x" data-act="dlg-zu" aria-label="Schließen">×</button></div><div class="dbody"><label class="f"><span>Text</span><input type="text" data-bindtext="' + p + '.text" value="' + esc(t.text) + '"></label>' +
      '<label class="f"><span>Fällig am</span><input type="date" data-todotag="' + esc(id) + '" value="' + esc(t.faellig || '') + '"></label><div class="btns"><button class="btn primary" data-act="dlg-zu">Fertig</button><button class="btn danger" data-act="todo-weg" data-k="' + esc(id) + '">Löschen</button></div></div>';
    dlg.showModal();
  }

  // ---------------------------------------------------------------- Quartalsrückblick als Karten zum Weitertippen
  function rueckblickQuartal() {
    var l = monatsReihe(); if (!l.length) return null;
    var q = Heute.quartal(l[l.length - 1].monat + '-01'), teil = l.filter(function (x) { return Heute.quartal(x.monat + '-01') === q; });
    if (teil.length < 3) q = Heute.quartalPlus(q, -1);
    return l.filter(function (x) { return Heute.quartal(x.monat + '-01') === q; }).length === 3 ? q : null;
  }
  function quartalSumme(q) {
    var l = monatsReihe().filter(function (x) { return Heute.quartal(x.monat + '-01') === q; }); if (l.length < 3) return null;
    var o = { l: l, kats: {} }; ['ein', 'aus', 'praxis', 'steuer', 'vorsorge', 'rest'].forEach(function (f) { o[f] = l.reduce(function (s, x) { return s + x[f]; }, 0); });
    l.forEach(function (x) { Object.keys(x.kats).forEach(function (k) { o.kats[k] = (o.kats[k] || 0) + x.kats[k]; }); });
    return o;
  }
  function storyKarten(q) {
    var S = quartalSumme(q), V = quartalSumme(Heute.quartalPlus(q, -1)), hon = honorar(), k = [], best = S.l.slice().sort(function (a, b) { return b.ein - a.ein; })[0], max = Math.max.apply(null, S.l.map(function (x) { return x.ein; }).concat([1]));
    var d = V && V.ein > 0 ? Math.round((S.ein / V.ein - 1) * 100) : null;
    k.push('<p class="sfrage">Das kam herein</p><p class="sgross">' + eur(S.ein) + '</p><div class="ssaeulen">' + S.l.map(function (x) { return '<div><i style="height:' + Math.max(4, x.ein / max * 100).toFixed(0) + '%"' + (x === best ? ' class="top"' : '') + '></i><span>' + MONATE[+x.monat.slice(5, 7) - 1] + '</span></div>'; }).join('') + '</div><p>' + (d === null ? 'Stärkster Monat: ' + monatName(best.monat) + '.' : (d >= 0 ? d + ' % mehr' : -d + ' % weniger') + ' als im Quartal davor.') + '</p>');
    var top = Object.keys(S.kats).sort(function (a, b) { return S.kats[b] - S.kats[a]; }).slice(0, 3), t = [['Praxis', S.praxis, 'praxis'], ['Steuer', S.steuer, 'steuer'], ['Vorsorge', S.vorsorge, 'vorsorge']];
    k.push('<p class="sfrage">Das ging hinaus</p><p class="sgross">' + eur(S.aus) + '</p><div class="sbalken">' + t.map(function (x) { return '<div><span>' + x[0] + '</span><div><i class="' + x[2] + '" style="width:' + (Math.max(0, x[1]) / Math.max(1, S.aus) * 100).toFixed(1) + '%"></i></div><b>' + eur(x[1]) + '</b></div>'; }).join('') + '</div><p>Größte Posten: ' + top.map(function (x) { return esc(katName(x)); }).join(', ') + '.' + (hon ? ' Das entspricht dem Honorar von etwa <b>' + Math.round(S.aus / hon) + ' Sitzungen</b>.' : '') + '</p>');
    k.push('<p class="sfrage">Das blieb übrig</p><p class="sgross">' + (S.rest < 0 ? '−' : '') + eur(Math.abs(S.rest)) + '</p><p>nach Praxis, Steuer und Vorsorge – für dein Leben und deine Pläne.</p>');
    var u = umbuchung(q), h = hausStand();
    if (!h.ok) k.push('<p class="sfrage">Dein Haus</p><div class="grossbild">' + hausBild(h) + '</div><p>Trag auf der Seite „Heute“ unter Eigenkapital ein, wie viel im Geldmarkt-ETF liegt. Dann wächst hier dein Haus.</p>');
    else k.push('<p class="sfrage">Dein Haus</p><div class="grossbild">' + hausBild(h) + '</div><p class="sgross klein">' + (u ? '+' + eur(u.betrag) : eur(h.kapital)) + '</p><p>' + (u ? 'umgebucht in ' + qName(q) + '. Im Geldmarkt-ETF liegen jetzt ' + eur(h.kapital) + '.' : 'liegen heute im Geldmarkt-ETF.') + (h.not && h.kapital < h.not ? ' Bis das Fundament steht, fehlen noch ' + eur(h.not - h.kapital) + '.' : '') + '</p>');
    var heute = isoHeute(), nq = Heute.quartal(heute), kommend = todosFuer(nq).concat(todosFuer(Heute.quartalPlus(nq, 1))).filter(function (x) { return !x.ab; }).slice(0, 3), al = todosFuer(q), n = al.filter(function (x) { return x.ab; }).length;
    k.push('<p class="sfrage">Und jetzt?</p>' + (al.length ? '<p class="sgross klein">' + n + ' von ' + al.length + ' To-dos erledigt</p>' : '') + (kommend.length ? '<p>Als Nächstes:</p><ul class="sliste">' + kommend.map(function (x) { return '<li>' + (x.faellig ? '<b>' + tagKurz(x.faellig) + '</b> ' : '') + esc(x.text) + '</li>'; }).join('') + '</ul>' : '<p>Nichts offen. Genieß es.</p>'));
    return k;
  }
  var story = null;
  function storyStart(q) {
    if (!quartalSumme(q)) return;
    story = { q: q, i: 0, k: storyKarten(q) };
    var dlg = $('#dlg'); dlg.className = 'story'; delete dlg.dataset.blatt; dlg.onclose = function () { story = null; };
    storyZeigen(); if (!dlg.open) dlg.showModal();
    var x0 = null; dlg.ontouchstart = function (e) { x0 = e.touches[0].clientX; };
    dlg.ontouchend = function (e) { if (x0 === null || !story) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) storyWeiter(dx < 0 ? 1 : -1); };
  }
  function storyZeigen() {
    var n = story.k.length, i = story.i;
    $('#dlg').dataset.karte = i;
    $('#dlg').innerHTML = '<div class="skopf"><div class="sbar" role="img" aria-label="Karte ' + (i + 1) + ' von ' + n + '">' + story.k.map(function (x, j) { return '<i' + (j <= i ? ' class="an"' : '') + '></i>'; }).join('') + '</div><div class="szeile"><span>Rückblick ' + qName(story.q, true) + '</span><button class="x" data-act="dlg-zu" aria-label="Schließen">×</button></div></div>' +
      '<div class="skarte s' + i + '" aria-live="polite">' + story.k[i] + '</div><div class="sfuss">' + (i ? '<button class="btn" data-act="story-z">Zurück</button>' : '<span></span>') + '<button class="btn primary" data-act="' + (i < n - 1 ? 'story-w' : 'dlg-zu') + '">' + (i < n - 1 ? 'Weiter' : 'Fertig') + '</button></div>';
  }
  function storyWeiter(d) { var i = story.i + d; if (i < 0) return; if (i >= story.k.length) { $('#dlg').close(); return; } story.i = i; storyZeigen(); }

  // ---------------------------------------------------------------- Ansicht: Planen
  var PLAN_GRUPPEN = [['Dieses Jahr', ['uebersicht', 'steuer', 'kvn']], ['Zukunft', ['gesamt', 'eigenkapital', 'alter', 'planung']]];
  function planText(id) {
    var A = auswertung(ui.jahr), v = D.vorsorge, k = D.eigenkapital;
    if (id === 'uebersicht') return 'Gewinn ≈ ' + eur(A.P.gewinn) + ' · Fixkosten, Kennzahlen';
    if (id === 'steuer') return A.Y + ' voraussichtlich ' + eur(A.R.gesamt);
    if (id === 'kvn') { var s = Object.keys(D.kvn).sort().filter(function (x) { return nz(D.kvn[x].brutto); }).pop(); return s ? 'zuletzt ' + qName(s, true) + ': ' + eur(D.kvn[s].brutto) : 'Honorarbescheide eintragen'; }
    if (id === 'gesamt') { var r = nz(D.gesamt.konsum) ? planRest(Heute.quartalPlus(Heute.quartal(isoHeute()), 1)) : null; return r === null ? 'Wohin fließt dein Geld?' : eur(r / 3) + ' im Monat bleiben zum Sparen'; }
    if (id === 'eigenkapital') return nz(k.kaufpreis) ? 'Kauf ' + k.kaufjahr + ' · ' + Math.round(Vorsorge.eigenkapital(ekEingabe(), { heute: new Date(), inflation: D.settings.inflation, kist: D.settings.kistSatz, S: window.Steuer, _intern: true }).anteil * 100) + ' % des Ziels' : 'Ziel für die Immobilie festlegen';
    if (id === 'alter') { if (!v.geburt) return 'Rente aus allen Quellen'; var a = Math.min(70, Math.max(62, +v.alter || 67)); return '≈ ' + eur(Vorsorge.rechne(vorsorgeEingabe(), a).voll.netto) + ' im Monat mit ' + a; }
    return 'Kommende Jahre durchspielen';
  }
  var BEREICH_FARBE = { uebersicht: 'konto', steuer: 'steuer', kvn: 'geld', gesamt: 'todo', eigenkapital: 'haus', alter: 'vorsorge', planung: 'praxis', buchungen: 'konto', daten: 'konto', heute: 'geld', planen: 'konto' };
  function planZeile(id) { return '<button class="planzeile b-' + BEREICH_FARBE[id] + '" data-tab="' + id + '"><i><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + ICON[id] + '</svg></i><span><b>' + BEREICH_NAME[id] + '</b><small>' + merke('plan-' + id + ui.jahr, function () { return planText(id); }) + '</small></span></button>'; }
  function viewPlanen() {
    var s = navOrdnung(), vis = sichtbareBereiche(), h = '<div class="hkopf"><h1>Planen</h1></div>';
    PLAN_GRUPPEN.forEach(function (g) {
      var l = vis.filter(function (id) { return g[1].indexOf(id) >= 0; }); if (!l.length) return;
      h += '<div class="card planliste"><div class="frage">' + g[0] + '</div>' + l.map(planZeile).join('') + '</div>';
    });
    if (s.aus.length) h += '<details class="mehr card"><summary><span>Ausgeblendet</span></summary><div class="mehrinhalt planliste">' + s.aus.map(planZeile).join('') + '</div></details>';
    return h + '<div class="anpassenlink"><button class="btn small" data-act="anpassen" data-was="nav">Bereiche ordnen</button></div>';
  }

  // ---------------------------------------------------------------- Ansicht: Buchungen
  function buchungenGefiltert() {
    var f = ui.filter, Y = ui.jahr, q = f.suche.toLowerCase();
    return D.buchungen.filter(function (b) {
      if (+b.datum.slice(0, 4) !== Y) return false;
      if (f.monat && +b.datum.slice(5, 7) !== +f.monat) return false;
      if (f.kat === '_leer' && b.kat) return false;
      if (f.kat && f.kat !== '_leer') {
        if (f.kat.indexOf('g:') === 0) { if (gruppe(b.kat) !== f.kat.slice(2)) return false; }
        else if (b.kat !== f.kat) return false;
      }
      if (q && (String(b.gegenpartei) + ' ' + String(b.text) + ' ' + String(b.art || '') + ' ' + String(b.notiz || '') + ' ' + b.betrag).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) { return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; });
  }
  function viewBuchungen() {
    var f = ui.filter, liste = buchungenGefiltert();
    var summe = liste.reduce(function (s, b) { return s + b.betrag; }, 0);
    var h = '<h1>Buchungen ' + ui.jahr + '</h1>';
    h += '<div class="btns" style="margin:0 0 14px"><button class="btn primary" data-act="csv">Umsätze importieren</button><button class="btn" data-act="neu">Neue Buchung</button>' + (function () { var n = D.buchungen.filter(function (b) { return !b.kat; }).length; return n ? '<button class="btn" data-act="ritual">Zuordnen (' + n + ')</button><button class="btn" data-act="regeln-anwenden">Regeln anwenden</button>' : ''; })() + '</div>';
    h += '<div class="filters">' +
      '<select id="f-monat" data-filter="monat"><option value="">Alle Monate</option>' + MONATE.map(function (m, i) { return '<option value="' + (i + 1) + '"' + (+f.monat === i + 1 ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select>' +
      '<select id="f-kat" data-filter="kat"><option value="">Alle Kategorien</option><option value="_leer"' + (f.kat === '_leer' ? ' selected' : '') + '>Ohne Kategorie</option>' +
      GRUPPEN.map(function (g) { return '<option value="g:' + g.id + '"' + (f.kat === 'g:' + g.id ? ' selected' : '') + '>Gruppe: ' + esc(g.name) + '</option>'; }).join('') +
      KAT.map(function (k) { return '<option value="' + k.id + '"' + (f.kat === k.id ? ' selected' : '') + '>' + esc(k.name) + '</option>'; }).join('') + '</select>' +
      '<input type="text" id="f-suche" data-filter="suche" placeholder="Suche (Name, Text, Betrag)" value="' + esc(f.suche) + '">' +
      '</div>';
    var aw = ui.auswahl;
    if (!aw) {
      h += '<div class="listkopf"><p class="muted small">' + liste.length + ' Buchungen · Summe ' + eur(summe, 2) + '</p>' +
        (liste.length ? '<div class="btns"><button class="btn small" data-act="auswahl-an">Auswählen</button></div>' : '') + '</div>';
    } else {
      var gew = liste.filter(function (b) { return aw[b.id]; }), gs = gew.reduce(function (s, b) { return s + b.betrag; }, 0);
      h += '<div class="auswahlleiste"><div><b>' + gew.length + ' ausgewählt</b>' + (gew.length ? ' · Summe ' + eur(gs, 2) : '') + '</div><div class="btns">' +
        (gew.length < liste.length ? '<button class="btn small" data-act="auswahl-alle">Alle ' + liste.length + ' auswählen</button>' : '') +
        (gew.length ? '<button class="btn small" data-act="auswahl-keine">Keine</button>' : '') +
        '<select id="auswahl-kat" aria-label="Kategorie für Auswahl setzen"' + (gew.length ? '' : ' disabled') + '><option value="">Kategorie setzen …</option>' + katOptions('', false) + '</select>' +
        '<button class="btn small danger" data-act="auswahl-loeschen"' + (gew.length ? '' : ' disabled') + '>Ausgewählte löschen (' + gew.length + ')</button>' +
        '<button class="btn small primary" data-act="auswahl-aus">Fertig</button></div></div>';
    }
    if (!liste.length) return h + '<div class="card empty">Keine Buchungen für diese Auswahl.</div>';
    h += '<div class="card bkarte"><ul class="blist' + (aw ? ' waehlen' : '') + '">';
    var tag = null, GI = { praxis_ein: ['geld', '<path d="M12 5v13M6.5 12.5L12 18l5.5-5.5"/>'], praxis_aus: ['praxis', '<path d="M5 9h14v10H5zM9 9V6h6v3"/>'], praxis_inv: ['praxis', '<path d="M5 9h14v10H5zM9 9V6h6v3"/>'], vorsorge: ['vorsorge', '<path d="M12 5c-4.4 0-7.5 3-7.5 7h15c0-4-3.1-7-7.5-7zM12 12v6a1.8 1.8 0 0 1-3.6 0"/>'], steuer: ['steuer', '<path d="M6 4l2 16h8l2-16M7 12h10"/>'], privat: ['todo', '<circle cx="12" cy="8.5" r="3.5"/><path d="M5.5 19c.6-3.6 3.2-5.5 6.5-5.5s5.900 1.900 6.500 5.500"/>'], neutral: ['neutral', '<path d="M4 9h13l-3-3M20 15H7l3 3"/>'] };
    liste.slice(0, f.limit).forEach(function (b) {
      if (b.datum !== tag) { tag = b.datum; h += '<li class="btag" role="presentation">' + +tag.slice(8, 10) + '. ' + MONAT_LANG[+tag.slice(5, 7) - 1] + '</li>'; }
      var gi = GI[gruppe(b.kat)] || ['leer', '<path d="M9 9.500a3 3 0 1 1 4 2.800c-.7.300-1 .8-1 1.700M12 17.500v.1"/>'];
      var sj = b.steuerjahr && +b.steuerjahr !== +b.datum.slice(0, 4) ? '<span class="tag">Steuerjahr ' + b.steuerjahr + '</span>' : '';
      var an = aw && aw[b.id];
      h += '<li' + (an ? ' class="gewaehlt"' : '') + '><div class="d"' + (aw ? ' data-act="waehle" data-id="' + b.id + '"' : '') + '>' +
        (aw ? '<input type="checkbox" data-act="waehle" data-id="' + b.id + '"' + (an ? ' checked' : '') + ' aria-label="Buchung auswählen">' : '<span class="bicon b-' + gi[0] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + gi[1] + '</svg></span>') + '</div>' +
        '<div class="t" data-act="' + (aw ? 'waehle' : 'bearbeiten') + '" data-id="' + b.id + '"><div class="who">' + esc(kurzName(b.gegenpartei) || '–') + sj + '</div><div class="what">' + esc(b.text || b.notiz || '') + '</div></div>' +
        '<div class="s"><select data-kat="' + b.id + '" class="' + (b.kat ? '' : 'leer') + '" aria-label="Kategorie">' + katOptions(b.kat) + '</select></div>' +
        '<div class="a ' + (b.betrag < 0 ? '' : 'pos') + '">' + (b.betrag > 0 ? '+' : '') + eur(b.betrag, 2) + '</div></li>';
    });
    h += '</ul>';
    if (liste.length > f.limit) h += '<div class="btns" style="justify-content:center;margin:10px 0"><button class="btn" data-act="mehr">Weitere ' + Math.min(200, liste.length - f.limit) + ' anzeigen</button></div>';
    h += '</div>';
    return h;
  }

  function buchungsDialog(b) {
    var neu = !b;
    b = b || { id: uid(), datum: isoHeute(), betrag: 0, kat: '', gegenpartei: '', iban: '', text: '', steuerjahr: '', notiz: '' };
    var dlg = $('#dlg'); dlg.className = '';
    dlg.innerHTML = '<form method="dialog" id="bform"><div class="dhead"><h2>' + (neu ? 'Buchung anlegen' : 'Buchung bearbeiten') + '</h2><button class="x" value="abbr" aria-label="Schließen">×</button></div><div class="dbody">' +
      '<div class="row"><label class="f"><span>Datum</span><input type="date" name="datum" required value="' + b.datum + '"></label>' +
      '<label class="f"><span>Betrag (Ausgabe negativ)</span><input type="number" step="0.01" inputmode="decimal" name="betrag" required value="' + b.betrag + '"></label></div>' +
      '<label class="f"><span>Kategorie</span><select name="kat">' + katOptions(b.kat) + '</select></label>' +
      '<div class="row"><label class="f"><span>Gegenpartei</span><input type="text" name="gegenpartei" value="' + esc(b.gegenpartei) + '"></label>' +
      '<label class="f"><span>IBAN</span><input type="text" name="iban" value="' + esc(b.iban) + '"></label></div>' +
      '<label class="f"><span>Verwendungszweck</span><input type="text" name="text" value="' + esc(b.text) + '"></label>' +
      '<div class="row"><label class="f"><span>Steuerjahr (nur wenn abweichend)</span><input type="number" name="steuerjahr" placeholder="' + b.datum.slice(0, 4) + '" value="' + esc(b.steuerjahr || '') + '"></label>' +
      '<label class="f"><span>Notiz</span><input type="text" name="notiz" value="' + esc(b.notiz || '') + '"></label></div>' +
      '<p class="muted small">Steuerjahr: für die 10-Tages-Regel (§ 11 EStG) oder wenn eine Steuerzahlung ein anderes Jahr betrifft, z. B. Nachzahlung 2025 im Jahr 2026.</p>' +
      '</div><div class="dfoot">' + (neu ? '' : '<button class="btn danger" value="loeschen" style="margin-right:auto">Löschen</button>') +
      '<button class="btn" value="abbr">Abbrechen</button><button class="btn primary" value="ok">Speichern</button></div></form>';
    dlg.showModal();
    dlg.onclose = function () {
      var v = dlg.returnValue, fm = $('#bform');
      if (v === 'loeschen') {
        if (confirm('Buchung löschen?')) { D.buchungen = D.buchungen.filter(function (x) { return x.id !== b.id; }); save(); }
        return;
      }
      if (v !== 'ok') return;
      var fd = new FormData(fm);
      var altKat = b.kat;
      b.datum = fd.get('datum') || b.datum;
      b.betrag = nz(fd.get('betrag'));
      b.kat = fd.get('kat') || '';
      b.gegenpartei = fd.get('gegenpartei');
      b.iban = fd.get('iban');
      b.text = fd.get('text');
      b.steuerjahr = nz(fd.get('steuerjahr')) || '';
      zehnTageHinweis(b);
      b.notiz = fd.get('notiz');
      if (neu) D.buchungen.push(b);
      save();
      if (b.kat && b.kat !== altKat) regelVorschlag(b);
    };
  }

  function regelVorschlag(b) {
    var r = regelFuer(b);
    if (r && r.kat === b.kat) return;
    var feld = normIBAN(b.iban) ? 'iban' : (b.gegenpartei ? 'name' : null);
    if (!feld) return;
    var muster = feld === 'iban' ? normIBAN(b.iban) : String(b.gegenpartei).trim();
    toast('Künftig „' + (feld === 'iban' ? muster : muster) + '“ automatisch als ' + katName(b.kat) + '?', 'Regel anlegen', function () {
      D.regeln.push({ id: uid(), feld: feld, muster: muster, kat: b.kat });
      var n = regelnAnwenden(true);
      save();
      toast('Regel angelegt' + (n ? ' · ' + n + ' weitere Buchungen zugeordnet' : ''));
    });
  }

  // ---------------------------------------------------------------- Import-Dialog (CSV und Excel)
  var csv = null;
  function zellText(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function csvZeilenNeu() {
    if (csv.typ === 'csv') csv.rows = csv.zeilen.map(function (z) { return splitCSV(z, csv.trenner); });
    else csv.rows = (csv.blaetter[csv.blatt] || { zeilen: [] }).zeilen.map(function (z) { return z.map(zellText); });
    // Kopfzeile: erste Zeile mit maximaler Spaltenzahl, die ein typisches Kopfwort enthält
    var maxSp = 0; csv.rows.slice(0, 40).forEach(function (z) { maxSp = Math.max(maxSp, z.filter(function (x) { return x !== ''; }).length); });
    csv.kopf = 0;
    for (var i = 0; i < Math.min(40, csv.rows.length); i++) {
      var z = csv.rows[i], n = z.filter(function (x) { return x !== ''; }).length;
      if (n === maxSp && /datum|buchung|betrag|umsatz|valuta|verwendung/i.test(z.join(' '))) { csv.kopf = i; break; }
    }
  }
  function csvDialog() {
    var dlg = $('#dlg'); dlg.className = 'wide';
    csv = { typ: 'csv', zeilen: [], rows: [], blaetter: [], blatt: 0, trenner: ';', kopf: 0,
      map: Object.assign({ datum: '', betrag: '', soll: '', haben: '', name: '', iban: '', text: '', art: '', kat: '', sj: '', auf: '', modus: 'betrag' }, D.csvMapping || {}),
      ueberschreiben: false, lernen: true };
    dlg.innerHTML = '<div class="dhead"><h2>Kontoumsätze importieren</h2><button class="x" data-act="dlg-zu" aria-label="Schließen">×</button></div>' +
      '<div class="dbody" id="csvbody"><p>Export der apoBank (oder einer anderen Bank) auswählen: Excel (.xlsx) oder CSV. Die Spalten ordnest du im nächsten Schritt zu; die Zuordnung wird für künftige Importe gespeichert. Enthält die Datei eine Spalte „Kategorie“, „Steuerjahr“ oder „Aufteilung“, wird sie automatisch übernommen. Eine Tabelle mit den Spalten „Quartal“ und „Honorar“ wird als KVN-Bescheid erkannt und unter KVN eingetragen.</p><p class="muted small">App-Version ' + APP_VERSION + '</p>' +
      '<input type="file" id="csvfile" accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div><div class="dfoot" id="csvfoot"><button class="btn" data-act="dlg-zu">Abbrechen</button></div>';
    dlg.showModal();
    $('#csvfile').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      f.arrayBuffer().then(function (buf) {
        if (XLSX.istXlsx(buf)) {
          return XLSX.lesen(buf).then(function (bl) {
            if (vorsorgeImport(bl) || kvnBescheidImport(bl)) return;
            csv.typ = 'xlsx';
            csv.blaetter = bl;
            csv.blatt = Math.max(0, bl.findIndex(function (b) { return b.zeilen.length > 1; }));
            csvZeilenNeu();
            csvMappingZeigen();
          });
        }
        if (/\.xls$/i.test(f.name)) throw new Error('Das alte Excel-Format .xls wird nicht unterstützt. Bitte als .xlsx oder CSV exportieren.');
        var t = new TextDecoder('utf-8').decode(buf);
        if (t.indexOf('�') >= 0) t = new TextDecoder('windows-1252').decode(buf);
        csv.typ = 'csv';
        csv.zeilen = zeilenAus(t.replace(/^﻿/, ''));
        csv.trenner = erkenneTrenner(csv.zeilen);
        csvZeilenNeu();
        csvMappingZeigen();
      }).catch(function (err) {
        $('#csvbody').insertAdjacentHTML('beforeend', '<div class="note bad">Datei konnte nicht gelesen werden: ' + esc(err.message) + '</div>');
      });
    });
  }
  // KVN-Bescheide: Tabelle mit Spalte „Quartal“ und „Honorar …“ → Werte je Quartal unter KVN eintragen
  // Altersvorsorge-Startwerte: Tabelle mit Spalten „Angabe“ und „Wert“
  function vorsorgeImport(blaetter) {
    var bl = blaetter.filter(function (b) { var k = (b.zeilen[0] || []).join('|').toLowerCase(); return /angabe/.test(k) && /wert/.test(k); })[0];
    if (!bl) return false;
    var v = D.vorsorge, n = 0, zahl = function (x) { var s2 = String(x).trim(); var m = s2.match(/^(\d+)\s*\/\s*10$/); if (m) return +m[1] / 10; var z = parseBetrag(s2); return isNaN(z) ? 0 : z; };
    var REGELN = [
      [/geburt/, function (w) { var d = parseDatum(String(w)) || (/^\d{4}-\d{2}-\d{2}/.test(String(w)) ? String(w).slice(0, 10) : null); if (d) { v.geburt = d; return 1; } }],
      [/(pvw|versorgungswerk).*anwartschaft|anwartschaft.*62/, function (w) { v.pvw.bisher62 = zahl(w); return 1; }],
      [/stand|beiträge bis/, function (w) { var j = parseInt(w, 10); if (j > 1990) { v.pvw.standJahr = j; return 1; } }],
      [/hochrechnung/, function (w) { v.pvw.hochrechnung62 = zahl(w); return 1; }],
      [/selbstständig|selbststaendig/, function (w) { var t = String(w).trim(), m = t.match(/^(\d{4})-(\d{1,2})/) || t.match(/^(\d{1,2})[.\/](\d{4})$/); if (m) { v.pvw.seit = m[1].length === 4 ? m[1] + '-' + ('0' + m[2]).slice(-2) : m[2] + '-' + ('0' + m[1]).slice(-2); return 1; } var d = parseDatum(t); if (d) { v.pvw.seit = d.slice(0, 7); return 1; } }],
      [/verlängerung|übergang/, function (w) { v.pvw.verlaengerung = /^n/i.test(String(w)) ? 'nein' : 'ja'; return 1; }],
      [/danach|regelpflicht/, function (w) { v.pvw.quoteDanach = Math.max(0.5, zahl(w)); return 1; }],
      [/beitragsquotient|zehntel/, function (w) { v.pvw.quote = zahl(w); return 1; }],
      [/mehrzahlung/, function (w) { v.pvw.mehr = zahl(w); return 1; }],
      [/entgeltpunkte/, function (w) { v.drv.ep = zahl(w); return 1; }],
      [/versorgungspunkte/, function (w) { v.vbl.vp = zahl(w); return 1; }],
      [/wartezeit/, function (w) { var t = String(w).toLowerCase(); v.vbl.wartezeit = /^j/.test(t) ? 'ja' : /^n/.test(t) ? 'nein' : 'offen'; return 1; }]
    ];
    bl.zeilen.slice(1).forEach(function (z) {
      var a = String(z[0] || '').toLowerCase(), w = z[1];
      if (!a || w == null || w === '') return;
      for (var i = 0; i < REGELN.length; i++) if (REGELN[i][0].test(a)) { if (REGELN[i][1](w)) n++; break; }
    });
    $('#dlg').close();
    save(); location.hash = 'alter';
    toast(n ? n + ' Angaben zur Altersvorsorge übernommen' : 'Keine bekannten Angaben gefunden');
    return true;
  }
  function kvnBescheidImport(blaetter) {
    var bl = blaetter.filter(function (b) { var k = (b.zeilen[0] || []).join('|'); return /quartal/i.test(k) && /honorar/i.test(k); })[0];
    if (!bl) return false;
    var kopf = bl.zeilen[0].map(function (x) { return String(x || '').toLowerCase(); });
    var sp = function (re) { for (var i = 0; i < kopf.length; i++) if (re.test(kopf[i])) return i; return -1; };
    var iQ = sp(/quartal/), iB = sp(/honorar/), iV = sp(/verwaltung/), iS = sp(/sonstig|sicherstellung/), iT = sp(/ti-?pausch/), iA = sp(/ausgezahlt/), iD = sp(/bescheid vom|datum/);
    var zahl = function (z, i) { if (i < 0) return 0; var v = parseBetrag(z[i]); return isNaN(v) ? 0 : Math.abs(v); };
    var ok = [], fehl = [];
    bl.zeilen.slice(1).forEach(function (z, n) {
      var q = String(z[iQ] || '').trim(); if (!q) return;
      var m = q.match(/(\d{4})\s*[-\/ ]?\s*Q\s*([1-4])/i) || q.match(/Q\s*([1-4])\s*[-\/ ]\s*(\d{4})/i) || q.match(/^([1-4])\s*[\/.]\s*(\d{4})$/);
      if (!m) { fehl.push('Zeile ' + (n + 2) + ': Quartal „' + q + '“ unklar'); return; }
      var jahr = +(m[1].length === 4 ? m[1] : m[2]), qu = +(m[1].length === 4 ? m[2] : m[1]), key = jahr + '-Q' + qu;
      var e = D.kvn[key] = D.kvn[key] || {};
      e.brutto = zahl(z, iB); e.vk = zahl(z, iV); e.sonst = zahl(z, iS);
      if (iT >= 0) e.ti = zahl(z, iT);
      if (iD >= 0 && z[iD]) e.bescheid = String(z[iD]);
      var netto = e.brutto - e.vk - e.sonst, soll = zahl(z, iA);
      if (soll && Math.abs(soll - netto) > 0.02) fehl.push(key + ': ausgezahlt ' + eur(soll) + ', berechnet ' + eur(netto));
      ok.push('Q' + qu + '/' + jahr);
    });
    $('#dlg').close();
    if (ok.length) { ui.jahr = +ok[ok.length - 1].slice(-4); save(); location.hash = 'kvn'; }
    toast(ok.length ? 'KVN-Bescheid übernommen: ' + ok.join(', ') + (fehl.length ? ' · ' + fehl.join(' · ') : '') : 'Keine Quartale erkannt' + (fehl.length ? ': ' + fehl.join(' · ') : ''));
    return true;
  }
  function csvSpalten() { return (csv.rows[csv.kopf] || []).map(function (s, i) { return s || ('Spalte ' + (i + 1)); }); }
  function csvMappingZeigen() {
    var sp = csvSpalten(), m = csv.map;
    // Vorschläge, wenn keine gespeicherte Zuordnung passt
    var findeSp = function (re) { for (var i = 0; i < sp.length; i++) if (re.test(sp[i])) return sp[i]; return ''; };
    if (!sp.includes(m.datum)) m.datum = findeSp(/buchungstag|buchungsdatum|^datum/i) || findeSp(/valuta|wertstellung/i);
    if (!sp.includes(m.betrag)) m.betrag = findeSp(/^betrag|umsatz|amount/i);
    if (!sp.includes(m.name)) m.name = findeSp(/beg(ü|ue)nstigt|zahlungspflicht|auftraggeber|empf(ä|ae)nger|name|gegen/i);
    if (!sp.includes(m.iban)) m.iban = findeSp(/iban|kontonummer/i);
    if (!sp.includes(m.text)) m.text = findeSp(/verwendung|zweck|buchungstext|beschreibung/i);
    if (!sp.includes(m.art)) m.art = findeSp(/auftragsart|buchungsart|umsatzart|vorgang/i);
    if (!sp.includes(m.kat)) m.kat = findeSp(/^kategorie/i);
    if (!sp.includes(m.sj)) m.sj = findeSp(/^steuerjahr/i);
    if (!sp.includes(m.auf)) m.auf = findeSp(/^aufteilung/i);
    var opt = function (sel) { return '<option value="">– keine –</option>' + sp.map(function (s) { return '<option' + (s === sel ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join(''); };
    var h = '<div class="row">';
    if (csv.typ === 'csv') {
      h += '<label class="f"><span>Trennzeichen</span><select id="csv-tr"><option value=";"' + (csv.trenner === ';' ? ' selected' : '') + '>Semikolon ;</option><option value=","' + (csv.trenner === ',' ? ' selected' : '') + '>Komma ,</option><option value="\t"' + (csv.trenner === '\t' ? ' selected' : '') + '>Tabulator</option></select></label>';
    } else if (csv.blaetter.length > 1) {
      h += '<label class="f"><span>Tabellenblatt</span><select id="csv-blatt">' + csv.blaetter.map(function (b, i) { return '<option value="' + i + '"' + (i === csv.blatt ? ' selected' : '') + '>' + esc(b.name) + ' (' + b.zeilen.length + ' Zeilen)</option>'; }).join('') + '</select></label>';
    } else {
      h += '<label class="f"><span>Datei</span><input type="text" disabled value="Excel · ' + esc(csv.blaetter[0] ? csv.blaetter[0].name : '') + ' · ' + csv.rows.length + ' Zeilen"></label>';
    }
    h += '<label class="f"><span>Kopfzeile ist Zeile</span><input type="number" id="csv-kopf" min="1" value="' + (csv.kopf + 1) + '"></label></div>';
    h += '<details' + (csv.kopf > 0 ? ' open' : '') + '><summary>Dateianfang anzeigen</summary><pre class="small" style="overflow:auto;max-height:160px;background:var(--surface-2);padding:8px;border-radius:8px">' +
      csv.rows.slice(0, 15).map(function (z, i) { return (i + 1) + ': ' + esc(z.join(' | ')); }).join('\n') + '</pre></details>';
    h += '<h3>Spalten zuordnen</h3><div class="row">' +
      '<label class="f"><span>Datum *</span><select data-map="datum">' + opt(m.datum) + '</select></label>' +
      '<label class="f"><span>Betrag</span><div class="seg" style="margin-bottom:4px"><button type="button" data-act="csv-modus" data-v="betrag" aria-pressed="' + (m.modus === 'betrag') + '">Eine Spalte (±)</button><button type="button" data-act="csv-modus" data-v="sollhaben" aria-pressed="' + (m.modus === 'sollhaben') + '">Soll/Haben</button></div>' +
      (m.modus === 'betrag' ? '<select data-map="betrag">' + opt(m.betrag) + '</select>' :
        '<select data-map="soll">' + opt(m.soll) + '</select><select data-map="haben" style="margin-top:4px">' + opt(m.haben) + '</select>') + '</label></div>' +
      '<div class="row"><label class="f"><span>Gegenpartei (Name)</span><select data-map="name">' + opt(m.name) + '</select></label>' +
      '<label class="f"><span>IBAN</span><select data-map="iban">' + opt(m.iban) + '</select></label>' +
      '<label class="f"><span>Verwendungszweck</span><select data-map="text">' + opt(m.text) + '</select></label>' +
      '<label class="f"><span>Buchungsart</span><select data-map="art">' + opt(m.art) + '</select></label></div>' +
      '<div class="row"><label class="f"><span>Kategorie (optional)</span><select data-map="kat">' + opt(m.kat) + '</select></label>' +
      '<label class="f"><span>Steuerjahr (optional)</span><select data-map="sj">' + opt(m.sj) + '</select></label>' +
      '<label class="f"><span>Aufteilung (optional)</span><select data-map="auf">' + opt(m.auf) + '</select></label></div>';
    var vor = csvParse(8);
    if (m.kat) {
      var alle = csvParse(0), mitKat = alle.liste.filter(function (b) { return b.kat; }).length;
      h += '<div class="note">Kategorien aus der Datei: ' + mitKat + ' von ' + alle.liste.length + ' Zeilen zugeordnet' +
        (alle.unbekannt.length ? '. <b>Unbekannte Kategorie:</b> ' + esc(alle.unbekannt.slice(0, 5).join(', ')) : '') + '</div>' +
        '<label class="chk"><input type="checkbox" id="csv-ueber"' + (csv.ueberschreiben ? ' checked' : '') + '> Bereits importierte Buchungen: auch vorhandene Kategorien überschreiben (sonst nur leere ergänzen)</label>' +
        '<label class="chk"><input type="checkbox" id="csv-lernen"' + (csv.lernen ? ' checked' : '') + '> Regeln lernen: Gegenparteien mit eindeutiger Kategorie künftig automatisch zuordnen</label>';
    }
    h += '<h3>Vorschau</h3>';
    if (vor.fehler.length && !vor.liste.length) h += '<div class="note bad">' + esc(vor.fehler[0]) + '</div>';
    h += '<div class="tablewrap"><table><thead><tr><th>Datum</th><th>Gegenpartei</th><th>Verwendungszweck</th><th class="num">Betrag</th><th>Kategorie</th></tr></thead><tbody>' +
      vor.liste.map(function (b) { var r = regelFuer(b), kn = b.kat ? katName(b.kat) : (r ? katName(r.kat) + ' (Regel)' : '–'); return '<tr><td>' + datumDE(b.datum) + '</td><td>' + esc(b.gegenpartei) + '</td><td class="small">' + esc(String(b.text || b.art || '').slice(0, 70)) + '</td><td class="num">' + eur(b.betrag, 2) + '</td><td class="small">' + esc(kn) + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
    $('#csvbody').innerHTML = h;
    $('#csvfoot').innerHTML = '<button class="btn" data-act="dlg-zu">Abbrechen</button><button class="btn primary" data-act="csv-import">Importieren</button>';
    if ($('#csv-tr')) $('#csv-tr').onchange = function (e) { csv.trenner = e.target.value; csvZeilenNeu(); csvMappingZeigen(); };
    if ($('#csv-blatt')) $('#csv-blatt').onchange = function (e) { csv.blatt = +e.target.value; csvZeilenNeu(); csvMappingZeigen(); };
    $('#csv-kopf').onchange = function (e) { csv.kopf = Math.max(0, nz(e.target.value) - 1); csvMappingZeigen(); };
    if ($('#csv-ueber')) $('#csv-ueber').onchange = function (e) { csv.ueberschreiben = e.target.checked; };
    if ($('#csv-lernen')) $('#csv-lernen').onchange = function (e) { csv.lernen = e.target.checked; };
    $$('[data-map]', $('#csvbody')).forEach(function (s) { s.onchange = function () { csv.map[s.dataset.map] = s.value; csvMappingZeigen(); }; });
  }
  function csvParse(limit) {
    var sp = csvSpalten(), m = csv.map, idx = function (n) { return n ? sp.indexOf(n) : -1; };
    var iD = idx(m.datum), iB = idx(m.betrag), iS = idx(m.soll), iH = idx(m.haben), iN = idx(m.name), iI = idx(m.iban), iT = idx(m.text), iA = idx(m.art);
    var iK = idx(m.kat), iJ = idx(m.sj), iU = idx(m.auf);
    var liste = [], fehler = [], unbekannt = [];
    var katLesen = function (s) {
      var k = katAusText(s);
      if (k === null) { if (unbekannt.indexOf(s) < 0) unbekannt.push(s); return ''; }
      return k;
    };
    if (iD < 0) fehler.push('Bitte die Datumsspalte zuordnen.');
    if (m.modus === 'betrag' ? iB < 0 : (iS < 0 && iH < 0)) fehler.push('Bitte die Betragsspalte(n) zuordnen.');
    if (fehler.length) return { liste: liste, fehler: fehler, unbekannt: unbekannt };
    for (var i = csv.kopf + 1; i < csv.rows.length; i++) {
      var z = csv.rows[i], wert = function (j) { return j >= 0 ? zellText(z[j]) : ''; };
      var datum = parseDatum(wert(iD));
      var betrag;
      if (m.modus === 'betrag') betrag = parseBetrag(wert(iB));
      else {
        var s = iS >= 0 ? parseBetrag(wert(iS)) : 0, hb = iH >= 0 ? parseBetrag(wert(iH)) : 0;
        s = isNaN(s) ? 0 : Math.abs(s); hb = isNaN(hb) ? 0 : Math.abs(hb);
        betrag = hb - s;
      }
      if (!datum || isNaN(betrag)) { if (z.join('').trim()) fehler.push('Zeile ' + (i + 1) + ' übersprungen'); continue; }
      var b = { id: uid(), datum: datum, betrag: Math.round(betrag * 100) / 100, gegenpartei: wert(iN), iban: normIBAN(wert(iI)), text: wert(iT), art: wert(iA), kat: '', steuerjahr: '', notiz: '' };
      if (iK >= 0 && wert(iK)) b.kat = katLesen(wert(iK));
      var sj = parseInt(wert(iJ), 10); if (sj >= 1990 && sj <= 2100) b.steuerjahr = sj;
      else { var zt = zehnTageJahr(b); if (zt) b.steuerjahr = zt; }
      // Aufteilung, z. B. "Kirchensteuer: 520" oder "Kirchensteuer: 520; Solidaritätszuschlag: 30"
      if (iU >= 0 && wert(iU)) {
        b.teile = [];
        wert(iU).split(/[;\n]/).forEach(function (t) {
          var mm = t.trim().match(/^(.*?)\s*[:=]?\s*(-?[\d.,]+)\s*€?$/);
          if (!mm) { if (t.trim()) fehler.push('Zeile ' + (i + 1) + ': Aufteilung „' + t.trim() + '“ nicht lesbar'); return; }
          var tk = katLesen(mm[1]), tb = Math.abs(parseBetrag(mm[2]));
          if (tk && tb > 0) b.teile.push({ kat: tk, betrag: tb });
        });
        var summeTeile = b.teile.reduce(function (s, t) { return s + t.betrag; }, 0);
        if (summeTeile >= Math.abs(b.betrag) - 0.004) { fehler.push('Zeile ' + (i + 1) + ': Aufteilung ist so groß wie der Betrag – ignoriert'); b.teile = []; }
        if (!b.teile.length) delete b.teile;
      }
      liste.push(b);
      if (limit && liste.length >= limit) break;
    }
    return { liste: liste, fehler: fehler, unbekannt: unbekannt };
  }
  // Teilbuchungen aus einer Aufteilung: Hauptbuchung behält den Rest, jeder Teil wird eigene Buchung mit eigenem Schlüssel
  function teileAnlegen(b, teile) {
    var vz = b.betrag < 0 ? -1 : 1, neu = [];
    teile.forEach(function (t, j) {
      b.betrag = Math.round((b.betrag - vz * t.betrag) * 100) / 100;
      neu.push({ id: uid(), datum: b.datum, betrag: vz * t.betrag, gegenpartei: b.gegenpartei, iban: b.iban, text: b.text, art: b.art,
        kat: t.kat, steuerjahr: b.steuerjahr || '', notiz: 'Aufteilung', importKey: b.importKey + '#' + (j + 1) });
    });
    if (neu.length) b.notiz = b.notiz || 'Aufgeteilt';
    return neu;
  }
  // Regeln lernen je Gegenpartei: eindeutige Kategorie, oder bei mind. 4 Buchungen eine klare Mehrheit (≥ 75 %).
  // Steuerzahlungen werden nicht gelernt, da ESt/KiSt je Bescheid wechseln.
  function regelnLernen(liste) {
    var proName = {};
    liste.forEach(function (b) {
      var n = String(b.gegenpartei || '').trim(); if (n.length < 3) return;
      var key = n.toLowerCase();
      var e = (proName[key] = proName[key] || { name: n, n: 0, kats: {}, probe: b });
      e.n++; e.kats[b.kat || '_leer'] = (e.kats[b.kat || '_leer'] || 0) + 1;
    });
    var kandidaten = [];
    Object.keys(proName).forEach(function (key) {
      var e = proName[key], kats = Object.keys(e.kats).sort(function (x, y) { return e.kats[y] - e.kats[x]; }), top = kats[0];
      if (top === '_leer' || gruppe(top) === 'steuer') return;
      if (kats.length > 1 && !(e.n >= 4 && e.kats[top] / e.n >= 0.75)) return;
      if (regelFuer(e.probe)) return; // bestehende Regel hat Vorrang
      kandidaten.push({ id: uid(), feld: 'name', muster: e.name, kat: top });
    });
    // Längere (spezifischere) Namen zuerst, damit z. B. „Techniker Krankenkasse“ vor „Krankenkasse“ greift
    kandidaten.sort(function (x, y) { return y.muster.length - x.muster.length; });
    D.regeln = D.regeln.concat(kandidaten);
    return kandidaten.length;
  }
  function csvImportieren() {
    var r = csvParse(0);
    if (!r.liste.length) { toast('Keine gültigen Buchungen gefunden'); return; }
    // Duplikate erkennen (gleiche Buchung mehrfach am selben Tag zählt über die Reihenfolge)
    var vorhanden = {}, keys = {};
    D.buchungen.forEach(function (b) { var k = b.importKey || importSchluessel(b); (vorhanden[k] = vorhanden[k] || []).push(b); keys[k] = 1; });
    var gesehen = {}, neu = 0, dup = 0, kat = 0, aktual = 0, geteilt = 0, zusatz = [];
    r.liste.forEach(function (b) {
      var k = importSchluessel(b), teile = b.teile; delete b.teile;
      gesehen[k] = (gesehen[k] || 0) + 1;
      var alt = (vorhanden[k] || [])[gesehen[k] - 1];
      if (alt) {
        // Bereits vorhanden: Kategorie, Steuerjahr und Aufteilung aus der Datei ergänzen
        dup++;
        var geaendert = false;
        if (b.kat && (!alt.kat || (csv.ueberschreiben && alt.kat !== b.kat))) { alt.kat = b.kat; geaendert = true; }
        if (b.steuerjahr && (!alt.steuerjahr || csv.ueberschreiben) && alt.steuerjahr !== b.steuerjahr) { alt.steuerjahr = b.steuerjahr; geaendert = true; }
        if (teile && !keys[k + '#1']) {
          if (!alt.importKey) alt.importKey = k;
          zusatz = zusatz.concat(teileAnlegen(alt, teile)); geteilt++; geaendert = true;
        }
        if (geaendert) aktual++;
        return;
      }
      b.importKey = k;
      if (!b.kat) { var dk = Heute.dauerKat(D.heute.dauer, b); if (dk) { b.kat = dk; kat++; } }
      if (!b.kat) { var rg = regelFuer(b); if (rg) { b.kat = rg.kat; kat++; } }
      if (teile) { zusatz = zusatz.concat(teileAnlegen(b, teile)); geteilt++; }
      D.buchungen.push(b); neu++;
    });
    D.buchungen = D.buchungen.concat(zusatz);
    var gelernt = csv.map.kat && csv.lernen ? regelnLernen(r.liste) : 0;
    D.csvMapping = Object.assign({}, csv.map);
    D.meta.letzterImport = new Date().toISOString();
    $('#dlg').close();
    var jahre = r.liste.map(function (b) { return +b.datum.slice(0, 4); });
    if (jahre.length && jahre.indexOf(ui.jahr) < 0) ui.jahr = Math.max.apply(null, jahre);
    save();
    var msg = [neu + ' neu importiert'];
    if (kat) msg.push(kat + ' per Regel zugeordnet');
    if (aktual) msg.push(aktual + ' vorhandene aktualisiert');
    if (dup - aktual > 0) msg.push((dup - aktual) + ' unverändert vorhanden');
    if (geteilt) msg.push(geteilt + ' aufgeteilt');
    if (gelernt) msg.push(gelernt + ' Regeln gelernt');
    if (r.unbekannt.length) msg.push(r.unbekannt.length + ' unbekannte Kategorien');
    if (r.fehler.length) msg.push(r.fehler.length + ' Hinweise');
    toast(msg.join(' · '));
  }

  // ---------------------------------------------------------------- Ansicht: Steuer
  // Ergebnis zuerst, Eingaben in aufklappbaren Gruppen mit Ein-Zeilen-Zusammenfassung, Erklärungen hinter „i“.
  function viewSteuer() {
    var Y = ui.jahr, A = auswertung(Y), R = A.R, S = st(Y), p = 'steuer.' + Y, Pa = R.personen[0];
    var tarifInfo = R.parameter.fortgeschrieben ? 'Geltender Tarif, ab 2028 mit ' + pct(D.settings.inflation) + ' pro Jahr fortgeschrieben.' : Y < 2026 ? 'Tarif 2026 als Näherung.' : Y === 2027 ? 'Tarif 2026: Er gilt 2027 weiter, bis die geplante Steuerreform beschlossen ist (Stand Dezember 2026). Kommt sie, sinkt die Steuer etwas.' : 'Tarif 2026 (§ 32a EStG).';
    var h = '<h1>Steuer ' + Y + '</h1>';
    var lohnAbzug = nz(S.lohn.lohnsteuer) + nz(S.lohn.soli) + nz(S.lohn.kist) + (S.zusammen ? nz(S.partner.lohn.lohnsteuer) + nz(S.partner.lohn.soli) + nz(S.partner.lohn.kist) : 0);
    var bezahlt = A.bezahlt.est + A.bezahlt.soli + A.bezahlt.kist;
    var vzOffen = A.vzOffen.est + A.vzOffen.soli + A.vzOffen.kist;

    // Ergebnis
    h += '<div class="card hero">' + kopf('Voraussichtlich', 'Einkommensteuer, Solidaritätszuschlag und Kirchensteuer auf Basis deiner Hochrechnung. ' + tarifInfo + ' Orientierungsrechnung, keine Steuerberatung; Kapitalerträge sind nicht enthalten.', 'Wie die Steuer berechnet wird') +
      '<div class="gross">' + eur(R.gesamt) + '</div>' +
      '<div class="pills"><span>Ø-Satz <b>' + pct(R.durchschnitt, 0) + '</b></span><span>Grenzsatz <b>' + pct(R.grenz, 0) + '</b></span><span>zvE <b>' + eur(R.zvE) + '</b></span></div>' +
      '<div class="stats">' +
      '<div><small>Bezahlt</small><b>' + eur(bezahlt + lohnAbzug) + '</b></div>' +
      '<div><small>Noch fällig (Bescheid)</small><b>' + eur(vzOffen) + '</b></div>' +
      '<div><small>' + (R.offenGesamt >= 0 ? 'Nachzahlung' : 'Erstattung') + '</small><b class="' + (R.offenGesamt < 0 ? 'pos' : '') + '">' + eur(Math.abs(R.offenGesamt)) + '</b></div></div>' +
      (A.nochZuZahlen > 0 && !A.vergangen ? (A.luecke < 1 ? '<p class="satz"><span class="haken">✓</span> Deine Rücklage von ' + eur(nz(D.ruecklage.betrag)) + ' deckt, was noch offen ist.</p>'
        : '<p class="satz">Nach Abzug deiner Rücklage fehlen noch <b>' + eur(A.luecke) + '</b>' + (A.monateRest > 1 ? ', das sind ' + eur(A.ruecklageMonat) + ' im Monat bis Jahresende' : '') + '.</p>') : '') +
      (R.avUeberHB > 0 ? '<div class="note bad"><b>Höchstbetrag Altersvorsorge überschritten:</b> ' + eur(R.avUeberHB) + ' über ' + eur(R.hbAV) + '.</div>' : '') + '</div>';

    // So entsteht die Steuer
    var rechnung = zliste([
      ['Gewinn aus der Praxis', eur(Pa.einkuenfte18)],
      Pa.einkuenfte19 ? ['+ Einkünfte aus Anstellung', eur(Pa.einkuenfte19)] : null,
      R.zusammen ? ['+ Einkünfte Partnerin', eur(R.personen[1].summe)] : null,
      ['− Altersvorsorge', eur(-R.avAbzug)],
      ['− Kranken-/Pflegeversicherung', eur(-R.basisKVPV)],
      R.sonstigeWirksam ? ['− weitere Vorsorge', eur(-R.sonstigeWirksam)] : null,
      ['− Kirchensteuer, Pauschbetrag', eur(-R.saUebrige)],
      ['Zu versteuerndes Einkommen', eur(R.zvE), 'sum'],
      ['Einkommensteuer' + (R.zusammen ? ' (Splitting)' : ''), eur(R.est)],
      ['Solidaritätszuschlag', eur(R.soli)],
      ['Kirchensteuer (' + pct(D.settings.kistSatz, 0) + ')', eur(R.kist)],
      ['Steuern gesamt', eur(R.gesamt), 'sum']
    ]) + '<p class="muted small">Altersvorsorge ' + eur(R.avGesamt) + ' von ' + eur(R.hbAV) + ' Höchstbetrag genutzt.</p>';
    h += gruppeKarte('st-rechnung', 'So entsteht die Steuer', 'zu versteuern ' + eur(R.zvE), rechnung);

    // Veranlagung
    var ver = '<div class="seg" style="margin-bottom:10px"><button data-act="set" data-path="' + p + '.zusammen" data-v="false" aria-pressed="' + !S.zusammen + '">Einzeln</button><button data-act="set" data-path="' + p + '.zusammen" data-v="true" aria-pressed="' + !!S.zusammen + '">Zusammen</button></div>' +
      '<label class="check"><input type="checkbox" data-bindcheck="' + p + '.kistA"' + (S.kistA ? ' checked' : '') + '> Kirchensteuerpflichtig (ich)</label>' +
      (S.zusammen ? '<label class="check"><input type="checkbox" data-bindcheck="' + p + '.kistB"' + (S.kistB ? ' checked' : '') + '> Kirchensteuerpflichtig (Partnerin)</label>' : '') +
      '<label class="check"><input type="checkbox" data-bindcheck="' + p + '.kvMitKrankengeld"' + (S.kvMitKrankengeld ? ' checked' : '') + '> Eigene GKV mit Krankengeldanspruch</label>' +
      '<label class="f" style="max-width:360px"><span>Höchstbetrag sonstige Vorsorge ' + info('Mit Arbeitgeberzuschuss zur Krankenversicherung gilt 1.900 €, sonst 2.800 €. „Automatisch“ nimmt 1.900 €, sobald Lohn eingetragen ist.') + '</span><select data-bind="' + p + '.agZuschussKV"><option value="auto"' + (S.agZuschussKV === 'auto' ? ' selected' : '') + '>automatisch</option><option value="ja"' + (S.agZuschussKV === 'ja' ? ' selected' : '') + '>1.900 € (mit AG-Zuschuss)</option><option value="nein"' + (S.agZuschussKV === 'nein' ? ' selected' : '') + '>2.800 € (selbst getragen)</option></select></label>';
    h += gruppeKarte('st-veranlagung', 'Veranlagung', (S.zusammen ? 'Zusammen' : 'Einzeln') + ' · Kirchensteuer ' + (S.kistA ? 'ja' : 'nein'), ver);

    // Anstellung
    var lohnFelder = function (pp, LL) {
      return '<div class="fzgruppe">' + feldZeile(pp + '.brutto', LL.brutto, 'Bruttoarbeitslohn') + feldZeile(pp + '.werbungskosten', LL.werbungskosten, 'Werbungskosten', 'leer = 1.230 € Pauschbetrag') +
        feldZeile(pp + '.rvAN', LL.rvAN, 'Rentenversicherung AN') + feldZeile(pp + '.rvAG', LL.rvAG, 'Rentenversicherung AG') + feldZeile(pp + '.avAN', LL.avAN, 'Arbeitslosenversicherung AN') +
        feldZeile(pp + '.kvAN', LL.kvAN, 'Krankenversicherung AN') + feldZeile(pp + '.pvAN', LL.pvAN, 'Pflegeversicherung AN') +
        feldZeile(pp + '.lohnsteuer', LL.lohnsteuer, 'Lohnsteuer (einbehalten)') + feldZeile(pp + '.soli', LL.soli, 'Soli (einbehalten)') + feldZeile(pp + '.kist', LL.kist, 'Kirchensteuer (einbehalten)') + '</div>';
    };
    var L = S.lohn;
    h += gruppeKarte('st-anstellung', 'Anstellung ' + info('Werte aus der Lohnsteuerbescheinigung, z. B. für eine Anstellung im Jahr.'), nz(L.brutto) ? eur(L.brutto) + ' brutto · ' + eur(nz(L.lohnsteuer)) + ' Lohnsteuer' : 'keine Angaben', lohnFelder(p + '.lohn', L));
    if (S.zusammen) {
      var PB = S.partner;
      h += gruppeKarte('st-partner', 'Partnerin', eur(nz(PB.lohn.brutto) + nz(PB.gewinn) + nz(PB.sonstigeEinkuenfte)) + ' Einkünfte', lohnFelder(p + '.partner.lohn', PB.lohn) +
        '<div class="fzgruppe">' + feldZeile(p + '.partner.gewinn', PB.gewinn, 'Gewinn selbständige Arbeit') + feldZeile(p + '.partner.sonstigeEinkuenfte', PB.sonstigeEinkuenfte, 'Sonstige Einkünfte') +
        feldZeile(p + '.partner.vorsorge.pvw', PB.vorsorge.pvw, 'Eigene Altersvorsorge') + feldZeile(p + '.partner.vorsorge.kvBasis', PB.vorsorge.kvBasis, 'Eigene KV (Basis)') + feldZeile(p + '.partner.vorsorge.pvBasis', PB.vorsorge.pvBasis, 'Eigene PV') +
        feldZeile(p + '.partner.vorsorge.sonstige', PB.vorsorge.sonstige, 'Weitere Versicherungen') + feldZeile(p + '.partner.kistGezahlt', PB.kistGezahlt, 'Gezahlte Kirchensteuer') + '</div>');
    }

    // Vorauszahlungsbescheid
    var vzSum = nz(S.vz.est) + nz(S.vz.soli) + nz(S.vz.kist), vzOff = A.vzOffen.est + A.vzOffen.soli + A.vzOffen.kist;
    var NY = Y + 1, SN = D.steuer[NY] && D.steuer[NY].vz ? D.steuer[NY].vz : { est: 0, soli: 0, kist: 0 }, nSum = nz(SN.est) + nz(SN.soli) + nz(SN.kist);
    var aktuellesJahr = Y === new Date().getFullYear();
    var vzZus = !vzSum ? 'noch nicht eingetragen'
      : (aktuellesJahr && vzOff > 0.5 ? 'Noch offen ' + eur(vzOff) : eur(vzSum) + ' im Jahr') + (aktuellesJahr && nSum ? ' · ab ' + NY + ' ' + eur(nSum / 4) + ' je Quartal' : '');
    // Umsatzsteuer: Heilbehandlung (§ 4 Nr. 14) und Raumvermietung (§ 4 Nr. 12) sind frei; Lehre/Supervision und Sonstiges ggf. nicht
    var ustIst = nz(A.ist.lehre) + nz(A.ist.sonst_be), ustProg = Math.max(ustIst, nz(A.prog.lehre) + nz(A.prog.sonst_be));
    if (ustProg > 0) {
      var ustWarn = ustProg >= 20000;
      h += gruppeKarte('st-ust', 'Umsatzsteuer ' + info('Heilbehandlung (§ 4 Nr. 14 UStG) und Vermietung von Räumen (§ 4 Nr. 12) sind steuerfrei, Ausfallhonorare sind Schadensersatz. Lehre, Supervision und Sonstiges können umsatzsteuerpflichtig sein (Befreiung nach § 4 Nr. 21 prüfen). Dann gilt die Kleinunternehmerregelung: höchstens 25.000 € im Vorjahr und 100.000 € im laufenden Jahr: keine Umsatzsteuer; die steuerfreien Umsätze zählen nicht mit.'),
        (ustWarn ? '⚠ ' : '') + 'Lehre und Sonstiges ' + eur(ustProg) + ' von 25.000 €',
        '<p>' + (ustWarn ? '<b>Nahe an der Kleinunternehmergrenze.</b> Bitte mit dem Steuerberater klären, ob diese Einnahmen umsatzsteuerfrei sind.' : 'Deutlich unter der Kleinunternehmergrenze – keine Umsatzsteuer.') + '</p><p class="muted small">Bisher ' + eur(ustIst) + ', Prognose ' + Y + ' ' + eur(ustProg) + '.</p>');
    }
    h += gruppeKarte('st-vz', 'Vorauszahlungsbescheid ' + info('Jahressummen laut Bescheid. Fällig am 10. März, Juni, September und Dezember (§ 37 EStG). Ändert das Finanzamt den Bescheid im Lauf des Jahres, verteilt sich der Rest auf die verbleibenden Termine. Was schon bezahlt ist, liest die App aus den Buchungen.'),
      vzZus,
      '<div class="fzgruppe">' + feldZeile(p + '.vz.est', S.vz.est, 'Einkommensteuer ' + Y) + feldZeile(p + '.vz.soli', S.vz.soli, 'Soli ' + Y) + feldZeile(p + '.vz.kist', S.vz.kist, 'Kirchensteuer ' + Y) + '</div>' +
      (aktuellesJahr ? '<p class="muted small">Steht im Bescheid schon ein Betrag für ' + NY + ' („' + NY + ' und weitere Jahre“), hier die Jahressumme, also das Vierfache:</p><div class="fzgruppe">' +
        feldZeile('steuer.' + NY + '.vz.est', SN.est, 'Einkommensteuer ' + NY) + feldZeile('steuer.' + NY + '.vz.soli', SN.soli, 'Soli ' + NY) + feldZeile('steuer.' + NY + '.vz.kist', SN.kist, 'Kirchensteuer ' + NY) + '</div>' : ''));

    // Steuerzahlungen
    var stb = D.buchungen.filter(function (b) { return gruppe(b.kat) === 'steuer' && (jahrVon(b) === Y || +b.datum.slice(0, 4) === Y); })
      .sort(function (a, b) { return a.datum < b.datum ? -1 : 1; });
    if (stb.length) {
      var zl = '<div class="zahlungen">' + stb.map(function (b) {
        var sj = jahrVon(b), opts = [sj - 1, sj, sj + 1, +b.datum.slice(0, 4) - 1, +b.datum.slice(0, 4)].filter(function (x, i, a) { return a.indexOf(x) === i; }).sort();
        return '<div class="zahlung"><span><b>' + eur(-b.betrag) + '</b><small>' + datumDE(b.datum) + ' · ' + esc(katName(b.kat)) + '</small></span>' +
          '<label>für <select data-sj="' + b.id + '">' + opts.map(function (y) { return '<option' + (y === sj ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label></div>';
      }).join('') + '</div>';
      h += gruppeKarte('st-zahlungen', 'Steuerzahlungen ' + info('Prüfe, für welches Jahr eine Zahlung gilt, z. B. eine Nachzahlung für das Vorjahr.'), stb.length + ' Zahlungen · ' + eur(bezahlt) + ' für ' + Y, zl);
    }

    // Private Vorsorge
    var VK = [['kvpv', 'Kranken-/Pflegeversicherung'], ['pvw', 'Versorgungswerk'], ['bu', 'Berufsunfähigkeit'], ['ktg', 'Krankentagegeld'], ['vers_sonst', 'Weitere Versicherungen']];
    var vors = zliste(VK.filter(function (k) { return A.P.vorsorge[k[0]] || A.ist[k[0]]; }).map(function (k) { return [k[1], eur(A.P.vorsorge[k[0]]) + ' <small>Jahr</small>']; })) +
      '<h3>Zusätzlich, nicht über das Praxiskonto</h3><div class="fzgruppe">' + feldZeile(p + '.extra.kvpv', S.extra.kvpv, 'KV/PV (Jahr)') + feldZeile(p + '.extra.pvw', S.extra.pvw, 'Versorgungswerk (Jahr)') + feldZeile(p + '.extra.sonstige', S.extra.sonstige, 'Weitere Versicherungen (Jahr)') + '</div>';
    h += gruppeKarte('st-vorsorge', 'Vorsorge ' + info('Basis-Kranken- und Pflegeversicherung sind voll abziehbar und schöpfen den Höchstbetrag für sonstige Vorsorge (' + eur(R.hbSonst) + ') meist aus. BU, Krankentagegeld und Haftpflicht wirken dann steuerlich nicht.'),
      eur(A.vorsorgeJahr.gesamt) + ' im Jahr', vors);

    // Anlagegüter
    var afaJ = D.anlagen.reduce(function (s, a) { return s + afaFuer(a, Y); }, 0);
    var an = (D.anlagen.length ? '<div class="zahlungen">' + D.anlagen.map(function (a) {
      return '<div class="zahlung"><span><b>' + esc(a.name) + '</b><small>' + datumDE(a.datum) + ' · ' + eur(a.kosten) + ' · ' + (a.typ === 'keine' ? 'nicht abschreibbar' : a.typ === 'digital' ? 'Computer/Software' : a.gwg ? 'GWG' : a.nd + ' Jahre') + ' · AfA ' + Y + ': ' + eur(afaFuer(a, Y)) + '</small></span><button class="btn small danger" data-act="anlage-weg" data-id="' + a.id + '" aria-label="Entfernen">×</button></div>';
    }).join('') + '</div>' : '') +
      '<div class="row" style="margin-top:10px"><label class="f"><span>Bezeichnung</span><input type="text" id="an-name"></label><label class="f"><span>Datum</span><input type="date" id="an-datum" value="' + isoHeute() + '"></label>' +
      '<label class="f"><span>Kosten brutto</span><input type="number" step="0.01" id="an-kosten"></label><label class="f"><span>Nutzungsdauer (Jahre)</span><input type="number" id="an-nd" value="3"></label>' +
      '<label class="f"><span>Art</span><select id="an-typ"><option value="normal">Über die Nutzungsdauer</option><option value="digital">Computer/Software: sofort</option><option value="keine">Nicht abschreibbar</option></select></label></div>' +
      '<div class="btns"><button class="btn" data-act="anlage-neu">Hinzufügen</button></div>';
    h += gruppeKarte('st-anlagen', 'Anlagegüter ' + info('Über 952 € brutto (800 € netto) wird über die Nutzungsdauer abgeschrieben, darunter sofort als geringwertiges Wirtschaftsgut. Computer und Software dürfen im Kaufjahr voll abgeschrieben werden (Nutzungsdauer 1 Jahr). Ein Praxiswert (Patientenstamm) wird meist über 3–5 Jahre abgeschrieben, ein reiner Kassensitz gar nicht – die Aufteilung des Kaufpreises klärt der Steuerberater. Die Zahlung selbst buchst du in der Kategorie „Anschaffung“.'),
      D.anlagen.length ? D.anlagen.length + ' · AfA ' + Y + ': ' + eur(afaJ) : 'keine', an);

    // Pauschalen
    var pl = D.pauschalen.filter(function (x) { return +x.jahr === Y; });
    var pls = pl.reduce(function (s, x) { return s + nz(x.betrag); }, 0);
    h += gruppeKarte('st-pausch', 'Ausgaben ohne Kontobewegung ' + info('Kosten, die nicht über das Praxiskonto laufen. Wege Wohnung–Praxis: Entfernungspauschale 0,38 € je Kilometer der einfachen Strecke und Arbeitstag (ab 2026 ab dem ersten Kilometer). Dienstreisen mit dem eigenen Auto (z. B. Supervision, Fortbildung): 0,30 € je gefahrenem Kilometer, dazu 14 € Verpflegung bei mehr als 8 Stunden Abwesenheit.'), pl.length ? pl.length + ' · ' + eur(pls) : 'keine',
      (pl.length ? '<div class="zahlungen">' + pl.map(function (x) { return '<div class="zahlung"><span><b>' + eur(x.betrag) + '</b><small>' + esc(x.name) + '</small></span><button class="btn small danger" data-act="pausch-weg" data-id="' + x.id + '" aria-label="Entfernen">×</button></div>'; }).join('') + '</div>' : '') +
      '<h3>Wege zur Praxis</h3><div class="row"><label class="f"><span>Entfernung einfach (km)</span><input type="number" step="0.1" id="fa-km"></label><label class="f"><span>Arbeitstage</span><input type="number" id="fa-tage" value="' + Math.round(nz(D.settings.arbeitswochen) * 5 || 200) + '"></label></div><div class="btns"><button class="btn" data-act="fahrt-neu">Berechnen und hinzufügen</button></div>' +
      '<h3>Dienstreise</h3><div class="row"><label class="f"><span>Anlass</span><input type="text" id="dr-name" placeholder="z. B. Supervision"></label><label class="f"><span>Gefahrene km (hin + zurück)</span><input type="number" step="1" id="dr-km"></label><label class="f"><span>Länger als 8 Std. unterwegs</span><select id="dr-verpfl"><option value="1">ja (+14 €)</option><option value="0">nein</option></select></label></div><div class="btns"><button class="btn" data-act="reise-neu">Berechnen und hinzufügen</button></div>' +
      '<h3>Sonstiges</h3><div class="row"><label class="f"><span>Bezeichnung</span><input type="text" id="pa-name"></label><label class="f"><span>Betrag</span><input type="number" step="0.01" id="pa-betrag"></label></div><div class="btns"><button class="btn" data-act="pausch-neu">Hinzufügen</button></div>');
    return h;
  }

  // ---------------------------------------------------------------- Ansicht: KVN
  function viewKVN() {
    var Y = ui.jahr, zufluss = [0, 0, 0, 0];
    D.buchungen.forEach(function (b) { if (b.kat === 'kvn' && +b.datum.slice(0, 4) === Y) zufluss[Math.floor((+b.datum.slice(5, 7) - 1) / 3)] += b.betrag; });
    var sb = 0, sv = 0, ss = 0, sti = 0, sz = zufluss.reduce(function (s, x) { return s + x; }, 0), q, karten = '';
    var maxZ = Math.max.apply(null, zufluss.concat([1]));
    for (q = 1; q <= 4; q++) {
      var k = Y + '-Q' + q, e = D.kvn[k] || {}, netto = nz(e.brutto) - nz(e.vk) - nz(e.sonst);
      sb += nz(e.brutto); sv += nz(e.vk); ss += nz(e.sonst); sti += nz(e.ti);
      karten += gruppeKarte('kv-' + q, 'Q' + q, (nz(e.brutto) ? 'Bescheid ' + eur(e.brutto) : 'Bescheid noch offen') + ' · aufs Konto ' + eur(zufluss[q - 1]) +
        '<span class="qbar"><i style="width:' + (zufluss[q - 1] / maxZ * 100).toFixed(1) + '%"></i></span>',
        '<div class="fzgruppe">' + feldZeile('kvn.' + k + '.brutto', e.brutto, 'Honorar laut Bescheid') + feldZeile('kvn.' + k + '.vk', e.vk, 'Verwaltungskosten') + feldZeile('kvn.' + k + '.sonst', e.sonst, 'Sonstige Abzüge') + feldZeile('kvn.' + k + '.ti', e.ti, 'TI-Pauschale') + '</div>' +
        (nz(e.brutto) ? '<p class="satz small">Netto aus dem Bescheid: <b>' + eur(netto) + '</b>' + (nz(e.ti) ? ' · mit TI-Pauschale <b>' + eur(netto + nz(e.ti)) + '</b>' : '') + (e.bescheid ? ' · Bescheid vom ' + esc(e.bescheid) : '') + '</p>' : ''));
    }
    var h = '<h1>KVN ' + Y + '</h1>';
    h += '<div class="card hero">' + kopf('Zahlungseingang', 'Für die Steuer zählt, was auf dem Konto ankommt (nach Abzug der Verwaltungskosten). Die Bescheide zeigen, was du je Quartal erarbeitet hast. Abschläge und Restzahlungen eines Quartals kommen oft erst im Folgequartal oder Folgejahr.') +
      '<div class="gross">' + eur(sz) + '</div><div class="pills"><span>Bescheide brutto <b>' + eur(sb) + '</b></span><span>Verwaltungskosten <b>' + eur(sv) + '</b></span>' + (ss ? '<span>Sonstiges <b>' + eur(ss) + '</b></span>' : '') + (sti ? '<span>TI-Pauschalen <b>' + eur(sti) + '</b></span>' : '') + '</div></div>';
    h += '<div class="quartale">' + karten + '</div>';
    h += '<div class="btns"><button class="btn" data-act="csv">Bescheid aus Excel übernehmen</button></div>';
    return h;
  }

  // ---------------------------------------------------------------- Ansicht: Altersvorsorge
  // PVW-Beitragsplan nutzbar? (Geburtsdatum und Beginn der Selbstständigkeit eingetragen)
  function pvwPlanAktiv() { return !!(D.vorsorge.geburt && D.vorsorge.pvw.seit); }
  function pvwPlanP() { var e = vorsorgeEingabe(); return Object.assign({ geburt: e.geburt }, e.pvw); }
  // Pflichtbeitrag eines Jahres in € (ohne Mehrzahlung); nach dem letzten bekannten Jahr mit Wachstumsrate w fortgeschrieben
  function pvwPlanJahr(y, w) {
    var p = pvwPlanP(), A = Math.min(70, Math.max(62, +D.vorsorge.alter || 67)), bek = Math.min(y, RG_LETZTES);
    return Vorsorge.pvwQuotientJahr(p, y, A) * Vorsorge.hoechstbeitrag(bek) * Math.pow(1 + (w || 0), Math.max(0, y - bek));
  }
  // ÜF1: aus der Hochrechnung der Anwartschaftsbescheinigung (zum 62., ohne Überschuss), sonst Eingabe
  function pvwUef1() {
    var v = D.vorsorge, w = nz(v.pvw.hochrechnung62);
    if (w > 0 && v.geburt) {
      var u = Vorsorge.pvwUef1AusHochrechnung({ geburt: v.geburt, heute: new Date().getFullYear(), bisher62: nz(v.pvw.bisher62), standJahr: +v.pvw.standJahr || new Date().getFullYear() - 1, quote: nz(v.pvw.quote) }, w);
      if (u) return u;
    }
    return nz(v.pvw.uef1) || 1;
  }
  function zehntel(q) { return Math.round(q * 10) + '/10'; }
  function vorsorgeEingabe(extraMehr) {
    var v = D.vorsorge, hj = new Date().getFullYear();
    return {
      geburt: v.geburt, heute: new Date(), inflation: D.settings.inflation, kist: D.settings.kistSatz, S: window.Steuer,
      pvw: { bisher62: nz(v.pvw.bisher62), standJahr: +v.pvw.standJahr || hj - 1, quote: nz(v.pvw.quote), mehrQuote: (nz(v.pvw.mehr) + (extraMehr || 0)) / Vorsorge.hoechstbeitrag(hj),
        selbststaendigSeit: v.pvw.seit || '', verlaengerung: v.pvw.verlaengerung === 'ja', quoteDanach: nz(v.pvw.quoteDanach) || 0.5,
        uef1: pvwUef1(), ueberschuss: nz(v.pvw.ueberschuss), nach62: v.pvw.nach62 || 'weiter' },
      drv: { ep: nz(v.drv.ep), anpassung: nz(v.drv.anpassung), rentenwert: 42.52 },
      vbl: { vp: nz(v.vbl.vp), wartezeit: v.vbl.wartezeit },
      kv: { status: v.kv.status, kv: nz(v.kv.kv), zb: nz(v.kv.zb), pv: nz(v.kv.pv), pkv: nz(v.kv.pkv), freibetrag: 197.75 },
      etf: { start: +v.etf.start || 2027, rendite: nz(v.etf.rendite), endalter: nz(v.etf.endalter) || 90, basiszins: nz(v.etf.basiszins),
        frei: { kapital: nz(v.etf.frei.kapital), sparrate: nz(v.etf.frei.sparrate), dynamik: nz(v.etf.frei.dynamik), kosten: nz(v.etf.frei.kosten) },
        av: { aktiv: v.etf.av.aktiv, eigen: nz(v.etf.av.eigen), kosten: nz(v.etf.av.kosten), reinvest: v.etf.av.reinvest },
        // Vor dem Immobilienkauf nutzt der Geldmarkt-ETF den Sparerpauschbetrag zuerst
        spbBis: ekAktiv() ? +D.eigenkapital.kaufjahr : 0, spbVor: Math.max(0, 1000 - nz(D.eigenkapital.spb)) },
      zvE: vorsorgeZvE()
    };
  }
  // zu versteuerndes Einkommen des laufenden Jahres (für die Steuererstattung aus dem Altersvorsorgedepot), je Render einmal
  var zvECache = { t: 0, v: 0 };
  function vorsorgeZvE() {
    var now = Date.now();
    if (now - zvECache.t > 2000) { try { zvECache.v = auswertung(new Date().getFullYear()).R.zvE || 0; } catch (e) { zvECache.v = 0; } zvECache.t = now; }
    return zvECache.v;
  }
  function ekAktiv() { var k = D.eigenkapital; return nz(k.kaufpreis) > 0 || nz(k.kapital) > 0 || nz(k.sparrate) > 0 || k.sparModus === 'rest' || (k.einmal || []).length > 0; }
  function ekEingabe(extra) {
    var k = D.eigenkapital, z = {};
    ['kaufjahr', 'kaufpreis', 'preissteigerung', 'grest', 'notar', 'makler', 'ekQuote', 'kapital', 'notgroschen', 'sparrate', 'dynamik', 'rendite', 'spb', 'weiteres', 'zins', 'tilgung'].forEach(function (f) { z[f] = nz(k[f]); });
    z.einmal = (k.einmal || []).map(function (e) { var m = monatIdx(e.am); return m === null ? null : { m: m, betrag: nz(e.betrag) }; }).filter(Boolean);
    if (k.sparModus === 'rest') { var L = lebensplan(); z.raten = L.raten; z.ratenSonst = L.ratenSonst; }
    return Object.assign(z, extra || {});
  }
  function monatIdx(x) { var m = String(x || '').match(/^(\d{4})-(\d{1,2})/); return m ? +m[1] * 12 + (+m[2] - 1) : null; }
  function monatText(i) { return MONATE[i % 12] + ' ' + Math.floor(i / 12); }

  /* Lebensplan: Was bleibt im Monat für das Eigenkapital, Monat für Monat?
   * Rest = verfügbar − Lebensbedarf − Aktien-ETF (mit jährlicher Steigerung) − Altersvorsorgedepot − Mehrzahlung Versorgungswerk
   *        − Mehrbeitrag Versorgungswerk laut Beitragsplan (netto nach Steuerersparnis) − Mehrkosten aus den Ereignissen.
   * Beträge nominal, ausgehend vom heutigen verfügbaren Betrag (ohne Einkommenssteigerung). */
  var lpCache = { key: '', v: null };
  function lebensplan() {
    var heute = new Date(), key = speicherStand + '|' + (D.meta && D.meta.geaendert) + '|' + heute.getFullYear() + '-' + heute.getMonth();
    if (lpCache.key === key && lpCache.v) return lpCache.v;
    var B = gesamtBasis(), v = D.vorsorge;
    var i0 = heute.getFullYear() * 12 + heute.getMonth() + 1, iEnde = (heute.getFullYear() + 26) * 12;
    var grenz = B.A && B.A.R ? B.A.R.grenz : 0.42, A = Math.min(70, Math.max(62, +v.alter || 67));
    var etfY0 = Math.max(+v.etf.start || heute.getFullYear() + 1, heute.getFullYear() + 1);
    var pP = v.geburt ? pvwPlanP() : null, pvw0 = pP ? Vorsorge.pvwBeitragMonat(pP, heute.getFullYear(), heute.getMonth(), A) : 0;
    var ev = (D.lebensplan.ereignisse || []).map(function (e) { return { name: e.name || 'Ereignis', ab: monatIdx(e.ab), bis: monatIdx(e.bis), betrag: nz(e.betrag) }; }).filter(function (e) { return e.ab !== null && e.betrag; });
    var verf = B.q.monat, konsum = nz(D.gesamt.konsum), av = v.etf.av.aktiv !== 'nein' ? nz(v.etf.av.eigen) / 12 : 0, mehr = nz(v.pvw.mehr) / 12;
    var teile = function (i) {
      var y = Math.floor(i / 12), etf = nz(v.etf.frei.sparrate) * Math.pow(1 + nz(v.etf.frei.dynamik), Math.max(0, y - etfY0));
      var pvwPlus = pP ? Math.max(0, Vorsorge.pvwBeitragMonat(pP, y, i % 12, A) - pvw0) * (1 - grenz) : 0;
      var evSum = 0, evAktiv = [];
      ev.forEach(function (e) { if (i >= e.ab && (e.bis === null || i <= e.bis)) { evSum += e.betrag; evAktiv.push(e.name); } });
      return { verf: verf, konsum: konsum, etf: etf, av: av, mehr: mehr, pvwPlus: pvwPlus, ereignisse: evSum, aktiv: evAktiv, rest: verf - konsum - etf - av - mehr - pvwPlus - evSum };
    };
    var raten = {}, punkte = [], letzt = null;
    for (var i = i0; i < iEnde; i++) {
      var t = teile(i); raten[i] = t.rest;
      var sig = Math.round(t.pvwPlus / 20) + '|' + t.aktiv.join(',');
      if (sig !== letzt) {
        var grund = punkte.length ? [] : ['ab jetzt'];
        if (punkte.length) {
          var vorher = teile(i - 1);
          ev.forEach(function (e) { if (e.ab === i) grund.push(e.name); if (e.bis === i - 1) grund.push(e.name + ' endet'); });
          if (Math.round(t.pvwPlus / 20) !== Math.round(vorher.pvwPlus / 20)) grund.push('Versorgungswerk-Beitrag ' + (t.pvwPlus > vorher.pvwPlus ? 'steigt' : 'sinkt'));
        }
        punkte.push({ i: i, grund: grund.join(' · '), t: t }); letzt = sig;
      }
    }
    lpCache = { key: key, v: { B: B, raten: raten, ratenSonst: raten[iEnde - 1] || 0, punkte: punkte, teile: teile, i0: i0, grenz: grenz } };
    return lpCache.v;
  }
  // ---------------------------------------------------------------- Ansicht: Gesamtsicht
  // Monatlich verfügbar nach Steuern und Pflichtvorsorge: Planung des Folgejahres (Szenario) oder Prognose des laufenden Jahres
  function gesamtBasis() {
    var hj = new Date().getFullYear(), sz = D.szenarien[0], quellen = [];
    if (sz && sz.jahre[hj + 1]) { var e = szRechne(sz, hj + 1); if (e.umsatz > 0) quellen.push({ id: 'planung', name: 'Planung ' + (hj + 1), monat: e.verfuegbar / 12 }); }
    var A = auswertung(hj); quellen.push({ id: 'prognose', name: 'Prognose ' + hj, monat: A.verfuegbar / 12, A: A });
    if (nz(D.gesamt.verfManuell) > 0) quellen.push({ id: 'manuell', name: 'Eigener Wert', monat: nz(D.gesamt.verfManuell) });
    var q = quellen.filter(function (x) { return x.id === D.gesamt.basis; })[0] || quellen[0];
    return { q: q, quellen: quellen, A: A };
  }
  function viewGesamt() {
    var h = '<h1>Gesamtsicht</h1>', v = D.vorsorge, k = D.eigenkapital, hj = new Date().getFullYear();
    var B = gesamtBasis(), verf = B.q.monat, konsum = nz(D.gesamt.konsum);
    var avAn = v.etf.av.aktiv !== 'nein';
    var toepfe = [
      { n: 'Leben', w: konsum, f: 'var(--c-neutral)' },
      { n: 'Aktien-ETF', w: nz(v.etf.frei.sparrate), f: 'var(--c-konto)' },
      { n: 'Altersvorsorgedepot', w: avAn ? nz(v.etf.av.eigen) / 12 : 0, f: 'var(--c-praxis)' },
      { n: 'Geldmarkt-ETF', w: k.sparModus === 'rest' ? Math.max(0, lebensplan().punkte.length ? lebensplan().punkte[0].t.rest : 0) : nz(k.sparrate), f: 'var(--c-haus)' },
      { n: 'Versorgungswerk extra', w: nz(v.pvw.mehr) / 12, f: 'var(--teil-vorsorge)' }
    ];
    var verplant = toepfe.reduce(function (s, t) { return s + t.w; }, 0), rest = verf - verplant;
    var basis = Math.max(verf, verplant);
    var balken = toepfe.concat(rest > 0 ? [{ n: 'noch frei', w: rest, f: 'var(--surface-2)' }] : []).filter(function (t) { return t.w > 0.5; });
    // 1. Wohin fließt das Geld?
    h += '<div class="card hero">' + kopf('Wohin fließt dein Geld?', 'Ausgangspunkt ist, was dir nach Praxiskosten, Steuern, Kranken-/Pflegeversicherung und Pflichtbeitrag zum Versorgungswerk im Monat bleibt – aus der Planung des nächsten Jahres oder der Prognose dieses Jahres. Davon gehen dein Lebensbedarf und die Sparraten aus Altersvorsorge und Eigenkapital ab. Die Steuererstattung aus dem Altersvorsorgedepot und die Steuerersparnis einer Mehrzahlung ins Versorgungswerk kommen zusätzlich zurück.', 'So wird gerechnet') +
      (B.quellen.length > 1 ? '<div class="seg" style="margin-bottom:10px">' + B.quellen.map(function (x) { return '<button data-act="gs-basis" data-v="' + x.id + '" aria-pressed="' + (x.id === B.q.id) + '">' + x.name + '</button>'; }).join('') + '</div>' : '') +
      '<div class="gross">' + eur(verf) + ' <small>im Monat verfügbar · ' + esc(B.q.name) + '</small></div>' +
      (basis > 0 ? '<div class="euro" role="img" aria-label="Aufteilung">' + balken.map(function (t) { return '<i style="width:' + (Math.max(0, t.w) / basis * 100).toFixed(2) + '%;background:' + t.f + '"></i>'; }).join('') + '</div>' +
        '<div class="gsleg">' + balken.map(function (t) { return '<span><i style="background:' + t.f + '"></i>' + t.n + '</span><b>' + eur(t.w) + '</b>'; }).join('') + '</div>' : '') +
      '<p class="satz small">' + (!konsum ? 'Trag unten ein, was du im Monat zum Leben brauchst.' : rest >= 0 ? 'Nach Lebensbedarf und Sparraten bleiben <b>' + eur(rest) + '</b> im Monat frei.' : '<b>Überplant um ' + eur(-rest) + ' im Monat</b> – Sparraten oder Lebensbedarf passen noch nicht zusammen.') + '</p>' +
      '<details class="mehr innen" data-auf="gs-angaben"' + (ui.offen['gs-angaben'] || !konsum ? ' open' : '') + '><summary><span>Beträge ändern</span></summary><div class="mehrinhalt"><div class="fzgruppe">' + feldZeile('gesamt.konsum', D.gesamt.konsum, 'Lebensbedarf im Monat (€)', 'privat, ohne Sparraten') +
      feldZeile('gesamt.verfManuell', D.gesamt.verfManuell, 'Verfügbar im Monat – eigener Wert (€)', 'optional, z. B. aus dem Finanzbericht; dann oben „Eigener Wert“ wählen') + '</div></div></details></div>';

    // 1b. Lebensplan: Monatsrest im Zeitverlauf
    h += lebensplanKarte();

    // 2. Wohin mit dem nächsten Euro?
    if (v.geburt) {
      var A = Math.min(70, Math.max(62, +v.alter || 67)), E0 = vorsorgeEingabe(), basisNetto = Vorsorge.rechne(E0, A).voll.netto;
      var grenz = B.A && B.A.R ? B.A.R.grenz : 0.42;
      var opt = [];
      // Aktien-ETF: 100 € mehr Sparrate
      var E1 = vorsorgeEingabe(); E1.etf.frei.sparrate += 100;
      opt.push({ n: 'Aktien-ETF', d: Vorsorge.rechne(E1, A).voll.netto - basisNetto, tag: 'jederzeit verfügbar · vererbbar · Auszahlung bis ' + E0.etf.endalter });
      // Altersvorsorgedepot: bis 1.800 € Eigenbeitrag; Kosten = Eigenbeitrag − zusätzliche Erstattung
      var eig = avAn ? nz(v.etf.av.eigen) : 0;
      if (eig < 1800) {
        var add = Math.min(1200, 1800 - eig), E2 = vorsorgeEingabe(); E2.etf.av.aktiv = 'ja'; E2.etf.av.eigen = eig + add;
        var kost = (add - (Vorsorge.avErstattung(E0.zvE, eig + add, window.Steuer, D.settings.kistSatz) - Vorsorge.avErstattung(E0.zvE, eig, window.Steuer, D.settings.kistSatz))) / 12;
        var d2 = Vorsorge.rechne(E2, A).voll.netto - basisNetto;
        opt.push({ n: 'Altersvorsorgedepot', d: kost > 0 ? d2 * 100 / kost : 0, tag: 'gefördert · gebunden bis 65 · noch ' + eur(1800 - eig) + ' im Jahr frei' });
      } else opt.push({ n: 'Altersvorsorgedepot', d: null, tag: 'mit ' + eur(eig) + ' im Jahr schon voll genutzt' });
      // Versorgungswerk: brutto so viel, dass es netto (nach Steuerersparnis) 100 € kostet
      var g = 100 / Math.max(0.05, 1 - grenz);
      opt.push({ n: 'Versorgungswerk extra', d: Vorsorge.rechne(vorsorgeEingabe(12 * g), A).voll.netto - basisNetto, tag: 'lebenslang · nicht vererbbar · ' + eur(g) + ' brutto kosten dich 100 €' });
      var ranking = opt.filter(function (o) { return o.d !== null; }).sort(function (a, b) { return b.d - a.d; }).concat(opt.filter(function (o) { return o.d === null; }));
      var ekPlus = '';
      if (ekAktiv() && nz(k.kaufpreis)) {
        var opt0 = { heute: new Date(), inflation: D.settings.inflation, kist: D.settings.kistSatz, S: window.Steuer, _intern: true };
        var z1 = ekEingabe();
        if (z1.raten) { var r100 = {}; Object.keys(z1.raten).forEach(function (i) { r100[i] = z1.raten[i] + 100; }); z1.raten = r100; z1.ratenSonst += 100; } else z1.sparrate += 100;
        var e0 = Vorsorge.eigenkapital(ekEingabe(), opt0), e1 = Vorsorge.eigenkapital(z1, opt0);
        ekPlus = '<div class="zahlung"><span><b>Geldmarkt-ETF</b><small>für die Immobilie · ' + Math.round(e0.anteil * 100) + ' % des Ziels bis ' + e0.kaufjahr + '</small></span><b>+' + eur(e1.ek - e0.ek) + ' Eigenkapital</b></div>';
      }
      h += '<div class="card">' + kopf('Wohin mit dem nächsten Euro?', 'Verglichen wird, was 100 € im Monat, die dich heute nach Steuern kosten, im Alter an zusätzlichem Netto bringen (ab ' + A + ', in heutigem Geld, nach Kranken-/Pflegeversicherung und Steuer). Beim Versorgungswerk zählt die Steuerersparnis heute (Grenzsteuersatz ' + Math.round(grenz * 100) + ' % inkl. Soli und Kirchensteuer), beim Altersvorsorgedepot Zulage und Erstattung. Die Erstattung kommt jeweils erst mit dem Steuerbescheid. Versorgungswerk zahlt lebenslang, die Depots bis zum gewählten Endalter.', 'So wird verglichen') +
        '<p class="muted small" style="margin-top:0">Je 100 € im Monat, die du heute zurücklegst, bekommst du im Alter monatlich:</p><div class="zahlungen">' +
        ranking.map(function (o, i) { return '<div class="zahlung"><span><b>' + (i === 0 && o.d !== null ? '① ' : '') + o.n + '</b><small>' + o.tag + '</small></span><b>' + (o.d === null ? '–' : '+' + eur(o.d)) + '</b></div>'; }).join('') + ekPlus + '</div>' +
        '<p class="muted small">Rendite der Depots: ' + pct(nz(v.etf.rendite)) + ' vor Kosten – Aktien schwanken, das Versorgungswerk nicht. Mischen ist meist klüger als alles in einen Topf.</p></div>';

      // 3. Vermögen über die Zeit (heutiges Geld)
      var R = Vorsorge.rechne(E0, A), dv = R.depots ? R.depots.verlauf : [], ekv = null;
      if (ekAktiv()) ekv = Vorsorge.eigenkapital(ekEingabe(), { heute: new Date(), inflation: D.settings.inflation, kist: D.settings.kistSatz, S: window.Steuer, _intern: true });
      if (dv.length) {
        var ende = dv[dv.length - 1].jahr, jahre = [];
        for (var j = hj + 1; j <= ende; j += 5) jahre.push(j);
        if (jahre[jahre.length - 1] !== ende) jahre.push(ende);
        var wert = function (arr, j, feld) { var x = arr.filter(function (e) { return e.jahr === j; })[0]; return x ? x[feld] : 0; };
        var geld = function (j) {
          if (!ekv) return 0;
          if (j >= ekv.kaufjahr) return nz(k.notgroschen);
          var x = ekv.verlauf.filter(function (e) { return e.jahr === j; })[0];
          return x ? x.wert / Math.pow(1 + D.settings.inflation, j - hj) : nz(k.kapital);
        };
        var serien = [{ name: 'Aktien-ETF', werte: jahre.map(function (j) { return wert(dv, j, 'frei'); }) },
          { name: 'Altersvorsorgedepot', werte: jahre.map(function (j) { return wert(dv, j, 'av'); }) }];
        if (ekv) serien.push({ name: 'Geldmarkt-ETF', f: 'var(--c-haus)', werte: jahre.map(geld) });
        h += '<div class="card">' + kopf('Dein Vermögen bis zur Rente', 'Depotwerte in heutigem Geld, ohne Versorgungswerk, gesetzliche Rente und VBL (das sind Rentenansprüche, kein Vermögen). Der Geldmarkt-ETF wird im Kaufjahr ' + (ekv ? ekv.kaufjahr : '') + ' für die Immobilie aufgebraucht; danach bleibt der Notgroschen.') +
          linienChart(serien, jahre) + '</div>';
      }
    } else {
      h += '<div class="card"><p>Für den Vergleich „Wohin mit dem nächsten Euro?“ fehlen noch die Angaben unter <a href="#alter">Altersvorsorge</a>.</p></div>';
    }
    return h;
  }

  function lebensplanKarte() {
    var L = lebensplan(), k = D.eigenkapital, ev = D.lebensplan.ereignisse || [];
    var liste = ev.length ? '<div class="zahlungen">' + ev.map(function (e, n) {
      var p = 'lebensplan.ereignisse.' + n;
      return '<div class="zahlung lpzeile"><div class="row">' +
        '<label class="f"><span>Was</span><input type="text" data-bindtext="' + p + '.name" value="' + esc(e.name || '') + '"></label>' +
        '<label class="f"><span>ab</span><input type="month" data-bindtext="' + p + '.ab" value="' + esc(e.ab || '') + '"></label>' +
        '<label class="f"><span>Mehrkosten €/Monat</span><input type="number" step="any" inputmode="decimal" data-bind="' + p + '.betrag" value="' + (nz(e.betrag) || '') + '"></label></div>' +
        '<button class="btn small danger" data-act="lp-weg" data-i="' + n + '" aria-label="Entfernen">×</button></div>';
    }).join('') + '</div>' : '<p class="muted small">Noch keine Ereignisse. Beispiele: Kind (Mehrkosten nach Kindergeld), größere Wohnung (Mehrmiete), Ende einer Ausbildung (negativer Betrag = es wird frei).</p>';
    var neu = '<div class="row" style="margin-top:8px"><label class="f"><span>Was</span><input type="text" id="lp-name" placeholder="z. B. 1. Kind"></label>' +
      '<label class="f"><span>ab</span><input type="month" id="lp-ab"></label>' +
      '<label class="f"><span>Mehrkosten €/Monat</span><input type="number" step="any" inputmode="decimal" id="lp-betrag" placeholder="z. B. 400"></label></div>' +
      '<div class="btns"><button class="btn" data-act="lp-neu">Hinzufügen</button></div>';
    var zeit = '<div class="zahlungen">' + L.punkte.slice(0, 12).map(function (pt) {
      var t = pt.t, teile = ['Leben ' + eur(t.konsum), 'Aktien-ETF ' + eur(t.etf)];
      if (t.av) teile.push('Altersvorsorgedepot ' + eur(t.av));
      if (t.pvwPlus >= 20) teile.push('Versorgungswerk +' + eur(t.pvwPlus) + ' netto');
      if (t.ereignisse) teile.push((t.aktiv.join(', ') || 'Ereignisse') + ' ' + eur(t.ereignisse));
      return '<details class="lpstufe"><summary><span><b>ab ' + monatText(pt.i) + '</b><small>' + esc(pt.grund) + '</small></span><b class="' + (t.rest < 0 ? 'neg' : '') + '">' + (t.rest < 0 ? 'überplant ' + eur(-t.rest) : eur(t.rest)) + '</b></summary><p class="muted small">' + teile.join(' · ') + '</p></details>';
    }).join('') + '</div>';
    var negativ = L.punkte.filter(function (pt) { return pt.t.rest < 0; })[0];
    return '<div class="card">' + kopf('Was im Monat bleibt – und wann es sich ändert', 'Ausgangspunkt ist der verfügbare Betrag von oben (' + eur(L.B.q.monat) + ', ' + esc(L.B.q.name) + '). Abgezogen werden Lebensbedarf, Aktien-ETF mit seiner jährlichen Steigerung, Altersvorsorgedepot, Mehrzahlung ins Versorgungswerk, der höhere Pflichtbeitrag laut Beitragsplan (netto nach Steuerersparnis zum Grenzsteuersatz ' + Math.round(L.grenz * 100) + ' %) und die Mehrkosten deiner Ereignisse. Beträge nominal, ohne Einkommenssteigerung.', 'So wird gerechnet') +
      '<p class="muted small" style="margin-top:0">Rest im Monat – das ist, was fürs Eigenkapital bleibt:</p>' + zeit +
      (negativ ? '<p class="note bad small">Ab ' + monatText(negativ.i) + ' reicht das Geld nicht für alle Sparraten. Dann die Aktien-ETF-Rate senken oder vom Eigenkapital zehren.</p>' : '') +
      (k.sparModus !== 'rest' ? '<div class="btns"><button class="btn" data-act="set" data-path="eigenkapital.sparModus" data-v="rest">Als Sparrate fürs Eigenkapital übernehmen</button></div>' : '<p class="muted small">Der Eigenkapital-Rechner spart genau diesen Rest.</p>') +
      '<details class="mehr innen" data-auf="lp-ereignisse"' + (ui.offen['lp-ereignisse'] ? ' open' : '') + '><summary><span>Ereignisse ändern' + (ev.length ? '<small>' + ev.map(function (e) { return esc(e.name); }).join(' · ') + '</small>' : '') + '</span></summary><div class="mehrinhalt">' + liste + neu + '</div></details></div>';
  }

  // ---------------------------------------------------------------- Ansicht: Eigenkapital
  function viewEigenkapital() {
    var k = D.eigenkapital, h = '<h1>Eigenkapital</h1>', hj = new Date().getFullYear();
    var opt = { heute: new Date(), inflation: D.settings.inflation, kist: D.settings.kistSatz, S: window.Steuer };
    var pz = function (pfad, wert, label, step, hilfe) { return '<label class="fz"><span>' + label + (hilfe ? '<small>' + hilfe + '</small>' : '') + '</span><input type="number" step="' + (step || 0.1) + '" data-bindpct="' + pfad + '" value="' + Math.round(nz(wert) * 10000) / 100 + '"></label>'; };
    var zielFelder = '<div class="fzgruppe">' + feldZeile('eigenkapital.kaufpreis', k.kaufpreis, 'Kaufpreis (heute, €)') + feldZeile('eigenkapital.kaufjahr', k.kaufjahr, 'Kaufjahr') +
      pz('eigenkapital.ekQuote', k.ekQuote, 'Eigenkapital zusätzlich zu den Nebenkosten (% vom Kaufpreis)', 1, 'üblich 10–20 %') +
      pz('eigenkapital.preissteigerung', k.preissteigerung, 'Immobilienpreise steigen % p. a.', 0.25) +
      pz('eigenkapital.grest', k.grest, 'Grunderwerbsteuer %', 0.5, 'Niedersachsen 5,0 %') + pz('eigenkapital.notar', k.notar, 'Notar und Grundbuch %', 0.1) + pz('eigenkapital.makler', k.makler, 'Makler (Käuferanteil) %', 0.01, '0, wenn ohne Makler') + '</div>';
    if (!nz(k.kaufpreis)) {
      return h + '<div class="card hero">' + kopf('Wie viel Eigenkapital brauchst du?', 'Die App rechnet aus Kaufpreis, Nebenkosten und gewünschtem Eigenkapital-Anteil dein Ziel und zeigt, wie weit dein Geldmarkt-ETF bis zum Kaufjahr kommt. Deine Werte bleiben auf diesem Gerät.') +
        '<p>Trag einen ungefähren Kaufpreis in heutigem Geld und das geplante Kaufjahr ein.</p>' + zielFelder + '</div>';
    }
    var r = Vorsorge.eigenkapital(ekEingabe(), opt);
    var nom = k.ansicht === 'nominal', f = function (x) { return nom ? x * r.faktorNominal : x; };
    var proz = Math.min(100, Math.round(r.anteil * 100));
    var lage;
    if (r.anteil >= 1) lage = '<b>Ziel erreicht.</b> Darüber hinaus ' + eur(f(r.ek - r.ziel)) + ', die das Darlehen verkleinern.';
    else lage = 'Es fehlen ' + eur(f(r.ziel - r.ek)) + '.' + (r.noetigeSparrate ? ' Mit <b>' + eur(r.noetigeSparrate) + ' im Monat</b> wäre das Ziel ' + r.kaufjahr + ' erreicht.' : '') +
      (r.zielJahr ? ' Mit der jetzigen Sparrate reicht es ' + r.zielJahr + '.' : (nz(k.sparrate) || k.sparModus === 'rest' ? ' Mit der jetzigen Sparrate reicht es in den nächsten 25 Jahren nicht.' : ''));
    h += '<div class="card hero">' + kopf('Eigenkapital für die Immobilie', 'Ziel = Kaufnebenkosten (Grunderwerbsteuer, Notar/Grundbuch, Makler) + ' + Math.round(nz(k.ekQuote) * 100) + ' % des Kaufpreises. Verfügbar = Geldmarkt-ETF im Kaufjahr minus Notgroschen, der liegen bleibt, plus weiteres Eigenkapital. „In heutigem Geld“ heißt: Kaufkraft von heute bei ' + pct(D.settings.inflation) + ' Inflation; der Kaufpreis wächst mit ' + pct(nz(k.preissteigerung)) + ' pro Jahr.', 'So wird gerechnet') +
      '<div class="seg" style="margin-bottom:10px"><button data-act="ek-ansicht" data-v="real" aria-pressed="' + !nom + '">In heutigem Geld</button><button data-act="ek-ansicht" data-v="nominal" aria-pressed="' + nom + '">Nominal</button></div>' +
      '<div class="gross">' + eur(f(r.ek)) + ' <small>von ' + eur(f(r.ziel)) + ' im Jahr ' + r.kaufjahr + '</small></div>' +
      '<div class="qbar"><i style="width:' + proz + '%"></i></div><p class="satz small">' + Math.round(r.anteil * 100) + ' % des Ziels · ' + lage + '</p>' +
      '<p class="muted small" style="margin:12px 0 4px">Kaufjahr</p><div class="jahrchips">' +
      [3, 4, 5, 6, 7, 8, 9, 10].map(function (d) { var j = hj + d, x = Vorsorge.eigenkapital(ekEingabe({ kaufjahr: j }), Object.assign({ _intern: true }, opt)); return '<button data-act="ek-jahr" data-j="' + j + '" aria-pressed="' + (j === r.kaufjahr) + '"><span>' + j + '</span><b>' + Math.min(999, Math.round(x.anteil * 100)) + ' %</b></button>'; }).join('') + '</div></div>';

    var teil = function (titel, betrag, unter, zeilen, infoText) {
      return { wert: '<b class="gw">' + eur(f(betrag)) + '</b> ' + unter, text: '<div class="teiltext"><p class="muted small">' + zeilen + '</p>' + info(infoText, titel) + '</div><h3>Angaben</h3>' };
    };
    var T = {};
    T.ziel = teil('Kaufpreis und Nebenkosten', r.preis + r.nk.summe, 'insgesamt',
      'Kaufpreis ' + eur(f(r.preis)) + '<br>Grunderwerbsteuer ' + eur(f(r.nk.grest)) + ' · Notar und Grundbuch ' + eur(f(r.nk.notar)) + (r.nk.makler ? ' · Makler ' + eur(f(r.nk.makler)) : ''),
      'Die Nebenkosten muss die Bank in der Regel nicht finanzieren – sie sollten aus dem Eigenkapital kommen. Grunderwerbsteuer in Niedersachsen: 5,0 %. Notar und Grundbuch liegen meist bei 1,3–2 %, ein Makler (Käuferanteil) oft bei 3,57 %.');
    T.kredit = teil('Finanzierung', r.rateMonat, 'Rate im Monat',
      'Darlehen ' + eur(f(r.darlehen)) + ' · ' + Math.round(r.beleihung * 100) + ' % des Kaufpreises<br>' + pct(nz(k.zins)) + ' Zins, ' + pct(nz(k.tilgung)) + ' Anfangstilgung' + (nom ? '' : ' · nominal ' + eur(r.rateMonatNominal)),
      'Annuität: Darlehen × (Zins + Anfangstilgung) ÷ 12. Je mehr Eigenkapital, desto niedriger der Beleihungsauslauf – unter 80 % oder 60 % gibt es meist bessere Zinsen. Bauzinsen mit 10 Jahren Zinsbindung lagen Ende 2026 um 4,1–4,5 %.');
    T.sparen = teil('Geldmarkt-ETF', r.depot, 'im Kaufjahr',
      'eingezahlt ' + eur(f(r.eingezahlt)) + ' · Zinserträge ' + eur(f(r.ertrag)) + ' · Steuer ' + eur(f(r.steuer)) + (nz(k.notgroschen) ? '<br>davon bleiben ' + eur(nom ? nz(k.notgroschen) * r.faktorNominal : nz(k.notgroschen)) + ' als Notreserve liegen' : '') + (nz(k.weiteres) ? '<br>plus weiteres Eigenkapital ' + eur(f(nz(k.weiteres))) : ''),
      'Geldmarkt-ETFs folgen dem Tageszins €STR (Ende 2026 rund 2,4 %) abzüglich geringer Kosten – sinkt der EZB-Zins, sinkt auch die Rendite. Erträge sind voll steuerpflichtig (keine Teilfreistellung); vor dem Kauf nutzt der Geldmarkt-ETF deinen Sparerpauschbetrag zuerst, der Rest bleibt dem Aktien-ETF.');

    h += gruppeKarte('ek-ziel', 'Kaufpreis und Nebenkosten', T.ziel.wert, T.ziel.text + zielFelder);
    var restModus = k.sparModus === 'rest', L = restModus ? lebensplan() : null;
    var einm = (k.einmal || []).length ? '<div class="zahlungen">' + k.einmal.map(function (e, n) {
      var p = 'eigenkapital.einmal.' + n;
      return '<div class="zahlung lpzeile"><div class="row"><label class="f"><span>Was</span><input type="text" data-bindtext="' + p + '.name" value="' + esc(e.name || '') + '"></label>' +
        '<label class="f"><span>Monat</span><input type="month" data-bindtext="' + p + '.am" value="' + esc(e.am || '') + '"></label>' +
        '<label class="f"><span>Betrag €</span><input type="number" step="any" inputmode="decimal" data-bind="' + p + '.betrag" value="' + (nz(e.betrag) || '') + '"></label></div>' +
        '<button class="btn small danger" data-act="ek-einmal-weg" data-i="' + n + '" aria-label="Entfernen">×</button></div>';
    }).join('') + '</div>' : '';
    var einmNeu = '<div class="row" style="margin-top:8px"><label class="f"><span>Was</span><input type="text" id="ee-name" placeholder="z. B. Bausparvertrag"></label>' +
      '<label class="f"><span>Monat</span><input type="month" id="ee-am"></label><label class="f"><span>Betrag €</span><input type="number" step="any" inputmode="decimal" id="ee-betrag"></label></div>' +
      '<div class="btns"><button class="btn" data-act="ek-einmal-neu">Einmalzahlung hinzufügen</button></div>';
    var modusFeld = '<label class="fz"><span>Sparrate<small>„Monatsrest“ übernimmt, was laut Gesamtsicht im Monat übrig bleibt – mit Kindern, Umzug und höherem Versorgungswerk-Beitrag</small></span><select data-bind="eigenkapital.sparModus"><option value="fest"' + (!restModus ? ' selected' : '') + '>fester Betrag</option><option value="rest"' + (restModus ? ' selected' : '') + '>Monatsrest aus der Gesamtsicht</option></select></label>';
    var restInfo = restModus ? '<p class="muted small">Monatsrest laut <a href="#gesamt">Gesamtsicht</a>: ' + L.punkte.slice(0, 6).map(function (pt) { return 'ab ' + monatText(pt.i) + ' ' + eur(pt.t.rest); }).join(' · ') + '</p>' : '';
    h += gruppeKarte('ek-sparen', 'Geldmarkt-ETF', T.sparen.wert,
      T.sparen.text + '<p class="muted small">Sparrate: ' + (restModus ? 'Monatsrest, jetzt ' + eur(L.punkte.length ? L.punkte[0].t.rest : 0) : eur(nz(k.sparrate))) + ' im Monat</p>' +
      '<div class="fzgruppe">' + feldZeile('eigenkapital.kapital', k.kapital, 'Geldmarkt-ETF heute (€)') + feldZeile('eigenkapital.notgroschen', k.notgroschen, 'davon Notreserve, bleibt auch nach dem Kauf liegen (€)') + modusFeld +
      (restModus ? '' : feldZeile('eigenkapital.sparrate', k.sparrate, 'Sparrate (€/Monat)') + pz('eigenkapital.dynamik', k.dynamik, 'Sparrate steigt % p. a.')) +
      pz('eigenkapital.rendite', k.rendite, 'Rendite nach Kosten % p. a.', 0.1, '€STR Ende 2026 ≈ 2,4 %') + feldZeile('eigenkapital.spb', k.spb, 'Sparerpauschbetrag dafür (€)', 'insgesamt 1.000 €, Rest für den Aktien-ETF') +
      feldZeile('eigenkapital.weiteres', k.weiteres, 'Weiteres Eigenkapital zum Kauf (heute, €)', 'z. B. Anteil der Partnerin, Bausparguthaben, Schenkung') + '</div>' + restInfo +
      '<h3>Einmalzahlungen in den Geldmarkt-ETF</h3>' + einm + einmNeu +
      '<p class="muted small">Auch das Altersvorsorgedepot kann für eine selbst genutzte Immobilie förderunschädlich entnommen werden; wie das später versteuert wird, ist noch nicht geklärt – deshalb hier nicht eingerechnet.</p>');
    h += gruppeKarte('ek-kredit', 'Finanzierung', T.kredit.wert,
      T.kredit.text + '<div class="fzgruppe">' + pz('eigenkapital.zins', k.zins, 'Sollzins % p. a.', 0.05) + pz('eigenkapital.tilgung', k.tilgung, 'Anfangstilgung % p. a.', 0.25) +
      '<label class="fz"><span>Inflation % p. a.</span><input type="number" step="0.1" data-bindpct="settings.inflation" value="' + D.settings.inflation * 100 + '"></label></div>');
    return h;
  }

  function monatJahr(d) { return MONATE[d.getMonth()] + ' ' + d.getFullYear(); }
  function viewAlter() {
    var v = D.vorsorge, h = '<h1>Altersvorsorge</h1>';
    var geb = '<label class="f"><span>Geburtsdatum</span><input type="date" data-bind="vorsorge.geburt" value="' + esc(v.geburt || '') + '"></label>';
    if (!v.geburt) {
      return h + '<div class="card hero">' + kopf('Was bleibt dir im Alter?', 'Die App rechnet Versorgungswerk, gesetzliche Rente und VBL zusammen – nach Kranken-/Pflegeversicherung und Steuer, in heutiger Kaufkraft. Deine Werte bleiben auf diesem Gerät.') +
        '<p>Trag dein Geburtsdatum und die Werte aus deinen Bescheiden ein – oder übernimm sie aus einer Excel-Datei mit den Spalten „Angabe“ und „Wert“.</p><div class="row">' + geb + '</div>' +
        '<div class="btns"><button class="btn" data-act="csv">Startwerte aus Excel übernehmen</button></div></div>';
    }
    var A = Math.min(70, Math.max(62, +v.alter || 67)), E = vorsorgeEingabe(), r = Vorsorge.rechne(E, A);
    var nom = v.ansicht === 'nominal', f = function (x, faktor) { return nom ? x * faktor : x; };
    var fv = r.voll.faktorNominal;
    // Ergebnis
    h += '<div class="card hero">' + kopf('Was bleibt dir im Alter?', 'Summe aus Versorgungswerk, gesetzlicher Rente, VBL und deinen Depots, abzüglich Kranken- und Pflegeversicherung (als Rentner in der KVdR: auf die gesetzliche Rente die Hälfte, auf Versorgungswerk und VBL der volle Beitrag) und Einkommensteuer. „Heute“ heißt: in heutiger Kaufkraft bei ' + pct(D.settings.inflation) + ' Inflation. Gesetzliche Rente und VBL beginnen frühestens mit 67.', 'So wird gerechnet') +
      '<div class="seg" style="margin-bottom:10px"><button data-act="vs-ansicht" data-v="real" aria-pressed="' + !nom + '">In heutigem Geld</button><button data-act="vs-ansicht" data-v="nominal" aria-pressed="' + nom + '">Nominal</button></div>' +
      '<div class="gross">' + eur(f(r.voll.netto, fv)) + ' <small>im Monat ab ' + monatJahr(r.drv.beginn) + '</small></div>' +
      '<div class="pills"><span>Brutto <b>' + eur(f(r.voll.brutto, fv)) + '</b></span><span>Kranken-/Pflegevers. <b>−' + eur(f(r.voll.kvpv, fv)) + '</b></span><span>Steuer <b>' + (r.voll.steuer >= 0.5 ? '−' : '') + eur(f(r.voll.steuer, fv)) + '</b></span></div>' +
      (r.voll.freigrenze ? '<p class="satz small">Versorgungswerk und VBL liegen zusammen unter der Freigrenze (197,75 € in heutigem Geld) – darauf fallen keine Kranken- und Pflegebeiträge an.</p>' : '') +
      (r.frueh ? '<p class="satz small">Von ' + monatJahr(r.pvw.beginn) + ' bis zur gesetzlichen Rente: Versorgungswerk' + (r.frueh.renten.frei ? ' und freies Depot' : '') + ', ' + eur(f(r.frueh.brutto, r.frueh.faktorNominal)) + ' brutto im Monat.</p>' : '') +
      '<p class="muted small" style="margin:12px 0 4px">Versorgungswerk ab … Jahren</p><div class="jahrchips">' +
      [62, 63, 64, 65, 66, 67, 68, 69, 70].map(function (a) { var x = Vorsorge.rechne(E, a); return '<button data-act="vs-alter" data-a="' + a + '" aria-pressed="' + (a === A) + '"><span>' + a + '</span><b>' + eur(f(x.voll.netto, x.voll.faktorNominal)) + '</b></button>'; }).join('') + '</div></div>';

    // Bausteine
    var plus1000 = Vorsorge.rechne(vorsorgeEingabe(1000), A).brutto.pvw - r.brutto.pvw;
    var teil = function (titel, betrag, faktor, zeile2, infoText) {
      return { wert: '<b class="gw">' + eur(f(betrag, faktor)) + '</b> brutto im Monat', zahl: eur(f(betrag, faktor)), text: '<div class="teiltext"><p class="muted small">' + zeile2 + '</p>' + info(infoText, titel) + '</div>' };
    };
    var T = {};
    T.pvw = teil('Versorgungswerk', r.brutto.pvw, r.frueh ? r.frueh.faktorNominal : fv,
      'ab ' + monatJahr(r.pvw.beginn) + ' · Generationenfaktor ' + r.pvw.gf.toFixed(4).replace('.', ',') + (r.pvw.zuschlag ? ' · Zuschlag +' + (r.pvw.zuschlag * 100).toFixed(2).replace('.', ',') + ' %' : '') +
      '<br>Beitrag: ' + zehntel(nz(v.pvw.quote)) + (r.pvw.ermEnde ? ' bis ' + monatJahr(r.pvw.ermEnde) + ', danach ' + zehntel(Math.max(0.5, nz(v.pvw.quoteDanach))) : (pvwPlanAktiv() ? '' : ' (Beginn der Selbstständigkeit fehlt)')) +
      '<br>Je 1.000 € Mehrzahlung jedes Jahr bis zur Rente: +' + eur(plus1000) + ' Rente im Monat (in heutigem Geld)',
      'Satzung des PVW ab 2027, § 36: Je Beitragsjahr entsteht ein Rentenbaustein (Beitragsquotient × Bemessungsfaktor nach Lebensalter). Die Summe wird mit dem Generationenfaktor (sinkt je Jahr ab 2023 um 0,0025) und dem Überschussfaktor ÜF1 gewichtet; Aufschub nach 62 bringt Zuschläge (Tabelle 3a). Beiträge (§§ 24, 25): ermäßigt mit 1/10 bis 4/10 nur in den ersten drei Jahren der Selbstständigkeit – mit der Übergangsregel des § 25 Abs. 5 zwei Jahre länger –, danach mindestens 5/10 des Höchstbeitrags. Ab 62 kann die Beitragspflicht bis zum Rentenbeginn ruhen oder ermäßigt werden. Die Rentenbausteine sind feste Eurobeträge – ohne Überschüsse verliert die Rente an Kaufkraft.');
    T.drv = teil('Gesetzliche Rente', r.brutto.drv, fv, 'ab ' + monatJahr(r.drv.beginn) + ' · ' + String(nz(v.drv.ep)).replace('.', ',') + ' Entgeltpunkte · Rentenwert 42,52 €' + (r.drv.zuschlag ? ' · Zuschlag +' + Math.round(r.drv.zuschlag * 100) + ' %' : ''),
      'Entgeltpunkte × aktueller Rentenwert (42,52 € seit 1.7.2026), jährlich angepasst mit ' + pct(nz(v.drv.anpassung)) + '. Regelaltersrente mit 67; für jeden Monat späteren Beginn 0,5 % Zuschlag. Eine vorzeitige Rente setzt 35 Versicherungsjahre voraus.');
    T.vbl = teil('VBL', r.brutto.vbl, fv, (v.vbl.wartezeit === 'nein' ? '<b>Kein Anspruch – keine Rente eingerechnet.</b>' : String(nz(v.vbl.vp)).replace('.', ',') + ' Versorgungspunkte × 4 €' + (v.vbl.wartezeit === 'offen' ? ' · <b>Anspruch bei der VBL klären</b>' : '')),
      'Betriebsrente der VBLklassik: Versorgungspunkte × 4 € Messbetrag, Beginn mit der gesetzlichen Rente. Voraussetzung sind 60 Umlage-/Beitragsmonate (§ 34 VBL-Satzung). Weniger Monate reichen, soweit die Anwartschaft nach dem Betriebsrentengesetz unverfallbar ist (in der Regel: Pflichtversicherung mindestens 3 Jahre, Ausscheiden ab 2018 mit mindestens 21 Jahren) – das bestätigt die VBL. Bis zum Rentenbeginn steigt die Rente nicht und verliert daher an Kaufkraft; im Bezug steigt sie jährlich um 1 %.');
    var dp = r.depots, et = v.etf;
    if (dp) {
      var avAn = et.av.aktiv !== 'nein';
      T.av = teil('Altersvorsorgedepot', avAn ? dp.av.monatBrutto : 0, fv,
        avAn ? 'ab ' + dp.av.alter + ' bis ' + dp.endalter + ' · Kapital dann ' + eur(dp.av.kapital) + ' (heute)<br>Du zahlst ' + eur(dp.av.eigen / 12) + ' im Monat, der Staat legt ' + eur(dp.av.zulage / 12) + ' Zulage dazu' +
          (dp.av.erstattung ? ', das Finanzamt erstattet zusätzlich etwa ' + eur(dp.av.erstattung / 12) + (et.av.reinvest !== 'nein' ? ' (fließt ins freie Depot)' : '') : '') : 'nicht eingeplant',
        'Gefördertes Depot ab 2027 (Altersvorsorgereformgesetz). Zulage 50 % auf die ersten 360 € und 25 % bis 1.800 € Eigenbeitrag (höchstens 540 €), dazu Sonderausgabenabzug bis 1.800 € + Zulage; das Finanzamt erstattet, was über die Zulage hinaus Steuer spart. Ansparen bis unter 67, Auszahlung frühestens mit 65 als Auszahlplan (mindestens bis 85), voll steuerpflichtig. Vorzeitige Entnahme kostet die Förderung (außer für eine selbst genutzte Immobilie). Annahme: als Rentner in der KVdR keine Kranken-/Pflegebeiträge darauf (wie bei Riester).');
      T.frei = teil('Freies ETF-Depot', dp.frei.monatBrutto, r.frueh ? r.frueh.faktorNominal : fv,
        nz(et.frei.sparrate) || nz(et.frei.kapital) ? 'ab ' + (dp.frei.beginnJahr - +v.geburt.slice(0, 4)) + ' bis ' + dp.endalter + ' · Kapital dann ' + eur(dp.frei.kapital) + ' (heute)<br>Sparrate ' + eur(nz(et.frei.sparrate)) + ' im Monat · Steuer auf Entnahmen etwa ' + eur(dp.frei.monatSteuer) + ' im Monat'
          : 'Trag unten deine Sparrate ein.',
        'Aktien-ETF ohne Förderung, jederzeit verfügbar. Jährlich Vorabpauschale (70 % des Basiszinses, höchstens der Wertzuwachs; Teilfreistellung 30 %; Sparerpauschbetrag 1.000 €), die Steuer wird aus dem Depot bezahlt. Ab Rentenbeginn eine mit der Inflation steigende Entnahme bis zum Endalter; versteuert wird nur der Gewinnanteil mit Abgeltungsteuer (inkl. Soli und Kirchensteuer).');
    }

    // Eingaben
    var sel2 = function (pfad, wert, opts) { return '<select data-bind="' + pfad + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(wert) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; };
    var hjP = new Date().getFullYear(), hbM = Vorsorge.hoechstbeitrag(hjP) / 12, planAn = pvwPlanAktiv();
    var ermEnde = planAn ? r.pvw.ermEnde : null;
    var pvwZus = eur(nz(v.pvw.quote) * hbM) + ' im Monat' + (ermEnde ? ' bis ' + monatJahr(ermEnde) + ', danach ' + eur(Math.max(0.5, nz(v.pvw.quoteDanach)) * hbM) : '') + (nz(v.pvw.mehr) ? ' · Mehrzahlung ' + eur(nz(v.pvw.mehr)) + '/Jahr' : '');
    h += gruppeKarte('vs-pvw', 'Versorgungswerk', T.pvw.wert,
      T.pvw.text + '<h3>Angaben</h3><p class="muted small">Beitrag ' + pvwZus + '</p>' + (!planAn ? '<p class="satz small"><b>Trag ein, seit wann du selbstständig bist.</b> Der ermäßigte Beitrag gilt nur in den ersten drei Jahren (Satzung 2027, § 25), danach mindestens 5/10. Bis dahin rechnet die App durchgehend mit ' + zehntel(nz(v.pvw.quote)) + '.</p>' : '') +
      '<div class="fzgruppe">' + feldZeile('vorsorge.pvw.bisher62', v.pvw.bisher62, 'Anwartschaft zum 62. laut Bescheinigung (€/Monat)') + feldZeile('vorsorge.pvw.standJahr', v.pvw.standJahr, 'Beiträge darin bis Jahr') +
      feldZeile('vorsorge.pvw.hochrechnung62', v.pvw.hochrechnung62, 'Hochrechnung zum 62. laut Bescheinigung (€/Monat)', 'Spalte „ohne zukünftige Überschussfaktoren“') +
      '<label class="fz"><span>Selbstständig seit<small>laut PVW: Monat der Approbation</small></span><input type="month" data-bind="vorsorge.pvw.seit" value="' + esc(v.pvw.seit || '') + '"></label>' +
      '<label class="fz"><span>Ermäßigter Beitrag</span>' + sel2('vorsorge.pvw.quote', nz(v.pvw.quote), [[0.1, '1/10'], [0.2, '2/10'], [0.3, '3/10'], [0.4, '4/10']]) + '</label>' +
      '<label class="fz"><span>Zwei Jahre länger ermäßigt<small>Übergangsregel § 25 Abs. 5, Antrag bis 31.03.2027</small></span>' + sel2('vorsorge.pvw.verlaengerung', v.pvw.verlaengerung, [['ja', 'ja'], ['nein', 'nein']]) + '</label>' +
      '<label class="fz"><span>Danach (Regelpflichtbeitrag)</span>' + sel2('vorsorge.pvw.quoteDanach', Math.max(0.5, nz(v.pvw.quoteDanach)), [[0.5, '5/10'], [0.6, '6/10'], [0.7, '7/10'], [0.8, '8/10'], [0.9, '9/10'], [1, '10/10']]) + '</label>' +
      '<label class="fz"><span>Ab 62 bis Rentenbeginn<small>nur bei späterem Rentenbeginn</small></span>' + sel2('vorsorge.pvw.nach62', v.pvw.nach62, [['weiter', 'weiter'], ['ermaessigt', 'ermäßigt'], ['ruhen', 'ruhen']]) + '</label>' +
      feldZeile('vorsorge.pvw.mehr', v.pvw.mehr, 'Freiwillige Mehrzahlung (€/Jahr, heute)', 'höchstens ' + eur(Vorsorge.pvwMehrMax(hjP)) + ' im Jahr, Eingang bis 31.12.') +
      (nz(v.pvw.hochrechnung62) > 0 ? '<p class="muted small">Überschussfaktor ÜF1 aus deiner Bescheinigung: <b>' + pvwUef1().toFixed(4).replace('.', ',') + '</b></p>'
        : feldZeile('vorsorge.pvw.uef1', v.pvw.uef1, 'Überschussfaktor ÜF1', 'oder oben die Hochrechnung zum 62. eintragen')) +
      '<label class="fz"><span>Überschuss p. a. bis Rentenbeginn %</span><input type="number" step="0.25" data-bindpct="vorsorge.pvw.ueberschuss" value="' + nz(v.pvw.ueberschuss) * 100 + '"></label></div>');
    h += gruppeKarte('vs-drv', 'Gesetzliche Rente', T.drv.wert,
      T.drv.text + '<h3>Angaben</h3>' + '<div class="fzgruppe">' + feldZeile('vorsorge.drv.ep', v.drv.ep, 'Entgeltpunkte laut Renteninformation') +
      '<label class="fz"><span>Rentenanpassung p. a. %</span><input type="number" step="0.25" data-bindpct="vorsorge.drv.anpassung" value="' + nz(v.drv.anpassung) * 100 + '"></label></div>');
    h += gruppeKarte('vs-vbl', 'VBL', T.vbl.wert + (v.vbl.wartezeit === 'offen' ? ' · Anspruch offen' : ''),
      T.vbl.text + '<h3>Angaben</h3>' + '<div class="fzgruppe">' + feldZeile('vorsorge.vbl.vp', v.vbl.vp, 'Versorgungspunkte') +
      '<label class="fz"><span>Anspruch auf Betriebsrente<small>60 Monate erfüllt oder Anwartschaft unverfallbar</small></span><select data-bind="vorsorge.vbl.wartezeit">' + [['ja', 'ja'], ['nein', 'nein'], ['offen', 'weiß nicht']].map(function (o) { return '<option value="' + o[0] + '"' + (v.vbl.wartezeit === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>');
    if (dp) {
      var sel = function (pfad, wert, opts) { return '<select data-bind="' + pfad + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (wert === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; };
      var pz = function (pfad, wert, label, step) { return '<label class="fz"><span>' + label + '</span><input type="number" step="' + (step || 0.1) + '" data-bindpct="' + pfad + '" value="' + Math.round(nz(wert) * 10000) / 100 + '"></label>'; };
      h += gruppeKarte('vs-depots', 'Depots', '<b class="gw">' + eur(f(dp.frei.monatBrutto, r.frueh ? r.frueh.faktorNominal : fv)) + '</b> freies Depot' + (et.av.aktiv !== 'nein' ? ' · <b class="gw">' + T.av.zahl + '</b> gefördert' : ''),
        '<h3>Freies ETF-Depot</h3>' + T.frei.text + '<h3>Altersvorsorgedepot</h3>' + T.av.text + '<h3>Angaben Altersvorsorgedepot</h3><div class="fzgruppe"><label class="fz"><span>Einplanen</span>' + sel('vorsorge.etf.av.aktiv', et.av.aktiv, [['ja', 'ja'], ['nein', 'nein']]) + '</label>' +
        feldZeile('vorsorge.etf.av.eigen', et.av.eigen, 'Eigenbeitrag (€/Jahr)', 'gefördert bis 1.800 €') + pz('vorsorge.etf.av.kosten', et.av.kosten, 'Kosten % p. a.', 0.05) +
        '<label class="fz"><span>Steuererstattung ins freie Depot</span>' + sel('vorsorge.etf.av.reinvest', et.av.reinvest, [['ja', 'ja'], ['nein', 'nein']]) + '</label></div>' +
        '<h3>Angaben freies Depot</h3><div class="fzgruppe">' + feldZeile('vorsorge.etf.frei.kapital', et.frei.kapital, 'Aktien-ETF heute oder zum Start (€)', D.heute.aktien.am ? 'Stand ' + tagKurz(D.heute.aktien.am) : '') + feldZeile('vorsorge.etf.frei.sparrate', et.frei.sparrate, 'Sparrate (€/Monat)') +
        pz('vorsorge.etf.frei.dynamik', et.frei.dynamik, 'Sparrate steigt % p. a.') + pz('vorsorge.etf.frei.kosten', et.frei.kosten, 'Kosten (TER) % p. a.', 0.05) + '</div>' +
        '<h3>Für beide</h3><div class="fzgruppe">' + pz('vorsorge.etf.rendite', et.rendite, 'Rendite vor Kosten % p. a. (nominal)', 0.25) + pz('vorsorge.etf.basiszins', et.basiszins, 'Basiszins Vorabpauschale %', 0.1) +
        feldZeile('vorsorge.etf.endalter', et.endalter, 'Entnahme bis Alter') + feldZeile('vorsorge.etf.start', et.start, 'Sparbeginn (Jahr)') + '</div>' +
        '<p class="muted small">Die Steuererstattung berechnet die App aus deinem zu versteuernden Einkommen ' + new Date().getFullYear() + ' (' + eur(vorsorgeZvE()) + '), bei ähnlichem Einkommen gleich bleibend.</p>');
    }
    var kvs = { kvdr: 'Rentner in der KVdR', freiwillig: 'freiwillig gesetzlich', pkv: 'privat versichert' };
    h += gruppeKarte('vs-annahmen', 'Annahmen', kvs[v.kv.status] + ' · Inflation ' + pct(D.settings.inflation),
      '<div class="row">' + geb + '</div><div class="fzgruppe">' +
      '<label class="fz"><span>Krankenversicherung im Alter</span><select data-bind="vorsorge.kv.status">' + Object.keys(kvs).map(function (k) { return '<option value="' + k + '"' + (v.kv.status === k ? ' selected' : '') + '>' + kvs[k] + '</option>'; }).join('') + '</select></label>' +
      (v.kv.status === 'pkv' ? feldZeile('vorsorge.kv.pkv', v.kv.pkv, 'PKV-Beitrag im Monat (heute)') :
        feldZeile('vorsorge.kv.kv', v.kv.kv, 'KV allgemeiner Satz %') + feldZeile('vorsorge.kv.zb', v.kv.zb, 'Zusatzbeitrag %') + feldZeile('vorsorge.kv.pv', v.kv.pv, 'Pflegeversicherung %', 'kinderlos 4,2 %, mit Kind 3,6 %')) +
      '<label class="fz"><span>Inflation % p. a.</span><input type="number" step="0.1" data-bindpct="settings.inflation" value="' + D.settings.inflation * 100 + '"></label></div>' +
      '<p class="muted small">Steuer: Einzelveranlagung, Tarif 2026 in heutigem Geld, Besteuerungsanteil nach Rentenbeginn (2051: 96,5 %, 2056: 99 %), VBL voll steuerpflichtig (vereinfacht). Kranken-/Pflegeversicherung als Rentner in der KVdR mit Freibetrag für die VBL (197,75 €).</p>' +
      '<div class="btns"><button class="btn" data-act="csv">Startwerte aus Excel übernehmen</button></div>');
    return h;
  }

  // ---------------------------------------------------------------- Ansicht: Planung
  function viewPlanung() {
    var H = D.hochrechnung, Y = new Date().getFullYear(), A = auswertung(Y);
    var h = '<h1>Planung</h1>';
    // Hochrechnung
    var methodeInfo = { linear: 'Jede Kategorie wird mit ihrem bisherigen Verlauf aufs Jahr hochgerechnet. Gibt es Buchungen vom Vorjahr, fließen sie ein: anfangs stark, dann immer weniger. Anschaffungen gelten als einmalig.', sitzungen: 'KV- und Privathonorare: bisher plus verbleibende Wochen × Sitzungen × Honorar. Alles andere nach bisherigem Verlauf.', manuell: 'Du gibst je Kategorie den erwarteten Jahreswert ein. Leere Felder schätzt die App.' }[H.methode];
    var hr = kopf('Hochrechnung ' + Y, methodeInfo) +
      '<div class="seg" style="margin-bottom:12px"><button data-act="set" data-path="hochrechnung.methode" data-v="linear" aria-pressed="' + (H.methode === 'linear') + '">Verlauf</button><button data-act="set" data-path="hochrechnung.methode" data-v="sitzungen" aria-pressed="' + (H.methode === 'sitzungen') + '">Sitzungen</button><button data-act="set" data-path="hochrechnung.methode" data-v="manuell" aria-pressed="' + (H.methode === 'manuell') + '">Planwerte</button></div>' +
      '<div class="pills"><span>Gewinn <b>' + eur(A.P.gewinn) + '</b></span><span>Steuern <b>' + eur(A.R.gesamt) + '</b></span><span>bleibt <b>' + eur(A.verfuegbar / 12) + '</b>/Monat</span></div>';
    if (H.methode === 'sitzungen') {
      hr += '<div class="fzgruppe">' + feldZeile('hochrechnung.kvnSitz', H.kvnSitz, 'KV: Sitzungen/Woche') + feldZeile('hochrechnung.kvnHon', H.kvnHon, 'KV: Honorar je Sitzung') +
        feldZeile('hochrechnung.privSitz', H.privSitz, 'Privat: Sitzungen/Woche') + feldZeile('hochrechnung.privHon', H.privHon, 'Privat: Honorar je Sitzung') + feldZeile('hochrechnung.urlaubRest', H.urlaubRest, 'Urlaubswochen bis Jahresende') + '</div>';
    }
    if (H.methode === 'manuell') {
      ['praxis_ein', 'praxis_aus', 'praxis_inv', 'vorsorge'].forEach(function (g) {
        var gname = GRUPPEN.filter(function (x) { return x.id === g; })[0].name;
        var felder = katsIn(g).map(function (k) {
          var i = A.ist[k.id] || 0, lin = A.auto[k.id] || 0, mv = (H.manuell[Y] || {})[k.id];
          return '<label class="fz"><span>' + wbr(esc(k.name)) + '<small>bisher ' + eur(Math.abs(i)) + ' · geschätzt ' + eur(Math.abs(lin)) + '</small></span><input type="number" step="1" inputmode="decimal" data-bind="hochrechnung.manuell.' + Y + '.' + k.id + '" value="' + (mv === 0 || mv ? mv : '') + '" placeholder="≈ ' + Math.round(Math.abs(lin)).toLocaleString('de-DE') + '"></label>';
        }).join('');
        hr += '<details class="mehr innen" data-auf="hm-' + g + '"' + (ui.offen['hm-' + g] ? ' open' : '') + '><summary><span>' + esc(gname) + '</span></summary><div class="mehrinhalt"><div class="fzgruppe">' + felder + '</div></div></details>';
      });
    }
    h += '<div class="card">' + hr + '</div>';

    // Szenarien: Diagramm oben, dann ein Jahr nach dem anderen bearbeiten
    if (!D.szenarien.length) { D.szenarien.push(szNeu('Basis')); save(true); }
    if (!ui.szId || !D.szenarien.some(function (s) { return s.id === ui.szId; })) ui.szId = D.szenarien[0].id;
    var sz = D.szenarien.filter(function (s) { return s.id === ui.szId; })[0];
    var ys = Object.keys(sz.jahre).map(Number).sort(), idx = D.szenarien.indexOf(sz), sp = 'szenarien.' + idx;
    if (!ui.szJahr || ys.indexOf(ui.szJahr) < 0) ui.szJahr = ys[0];
    var jy = ui.szJahr, erg = szRechne(sz, jy);
    var alleJahre = {}; D.szenarien.forEach(function (s) { Object.keys(s.jahre).forEach(function (y) { alleJahre[y] = 1; }); });
    var jl = Object.keys(alleJahre).map(Number).sort();
    var serien = D.szenarien.slice(0, 4).map(function (s) { return { name: s.name, werte: jl.map(function (y) { return s.jahre[y] ? szRechne(s, y).verfuegbar / 12 : 0; }) }; });
    var leer = erg.umsatz === 0, allesLeer = D.szenarien.every(function (x) { return Object.keys(x.jahre).every(function (y) { return szRechne(x, +y).umsatz === 0; }); });
    h += '<div class="card">' + kopf('Szenarien', '„Bleibt pro Monat“ = Einnahmen − Betriebsausgaben − Anschaffungen − Steuern − private Vorsorge (bei Zusammenveranlagung mit Partnerin). Für 2027 rechnet die App mit dem geltenden Tarif, ab 2028 mit ' + pct(D.settings.inflation) + ' Anpassung pro Jahr (Einstellungen).') +
      '<div class="row" style="align-items:flex-end"><label class="f" style="max-width:260px"><span>Szenario</span><select id="sz-wahl">' + D.szenarien.map(function (s) { return '<option value="' + s.id + '"' + (s.id === sz.id ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></label></div>' +
      (leer ? '<p class="satz small">Noch leer. Die App füllt die Jahre aus der Hochrechnung ' + Y + ', danach passt du nur noch an.</p><div class="btns"><button class="btn primary" data-act="sz-prognose">Jahre füllen</button></div>' : '') +
      (allesLeer ? '</div>' : '<p class="muted small" style="margin:4px 0 0">Bleibt pro Monat</p>' + linienChart(serien, jl) +
      '<div class="jahrchips">' + ys.map(function (y) { var e2 = szRechne(sz, y); return '<button data-act="sz-jahr" data-y="' + y + '" aria-pressed="' + (y === jy) + '"><span>' + y + '</span><b>' + eur(e2.verfuegbar / 12) + '</b></button>'; }).join('') + '</div></div>');

    // Gewähltes Jahr
    var gruppenF = [], cur = null;
    SZ_FELDER.forEach(function (f) { if (f.grp) { cur = { n: f.grp, f: [] }; gruppenF.push(cur); } else cur.f.push(f); });
    if (!allesLeer) h += '<div class="card hero">' + kopf(sz.name + ' · ' + jy) +
      '<div class="gross mittel">' + eur(erg.verfuegbar / 12) + ' <small>bleiben pro Monat</small></div>' +
      '<div class="pills"><span>Umsatz <b>' + eur(erg.umsatz) + '</b></span><span>Gewinn <b>' + eur(erg.gewinn) + '</b></span><span>Steuern <b>' + eur(erg.R.gesamt) + '</b></span><span>Ø <b>' + pct(erg.R.durchschnitt, 0) + '</b></span></div></div>';
    gruppenF.forEach(function (g, gi) {
      var felder = g.f.map(function (f) { return feldZeile(sp + '.jahre.' + jy + '.' + f.k, nz(sz.jahre[jy][f.k]), f.n); }).join('');
      var zus = gi === 0 ? eur(erg.umsatz) + ' Umsatz' : gi === 1 ? eur(nz(sz.jahre[jy].kvpv) + nz(sz.jahre[jy].pvw) + nz(sz.jahre[jy].versich)) + ' im Jahr' : (nz(sz.jahre[jy].zusammen) === 1 ? 'zusammen' : 'einzeln') + ' · KiSt ' + (nz(sz.jahre[jy].kist) === 1 ? 'ja' : 'nein');
      h += gruppeKarte('sz-g' + gi, g.n, zus, '<div class="fzgruppe">' + felder + '</div>');
    });
    // Verwalten
    h += gruppeKarte('sz-verwalten', 'Szenario verwalten', 'Name, Fortschreibung, Jahre',
      '<label class="f" style="max-width:300px"><span>Name</span><input type="text" data-bindtext="' + sp + '.name" value="' + esc(sz.name) + '"></label>' +
      '<div class="fzgruppe">' + '<label class="fz"><span>Honorare/Einnahmen % p. a.</span><input type="number" step="0.1" data-bindpct="' + sp + '.wachstum.h" value="' + (sz.wachstum.h * 100) + '"></label>' +
      '<label class="fz"><span>Praxiskosten % p. a.</span><input type="number" step="0.1" data-bindpct="' + sp + '.wachstum.k" value="' + (sz.wachstum.k * 100) + '"></label>' +
      '<label class="fz"><span>Vorsorge % p. a.</span><input type="number" step="0.1" data-bindpct="' + sp + '.wachstum.v" value="' + (sz.wachstum.v * 100) + '"></label></div>' +
      '<div class="btns"><button class="btn" data-act="sz-prognose">Aus Hochrechnung ' + Y + ' füllen und fortschreiben</button><button class="btn" data-act="sz-fort">Werte aus ' + ys[0] + ' fortschreiben</button></div>' +
      '<div class="btns"><button class="btn" data-act="sz-neu">Neues Szenario</button><button class="btn" data-act="sz-kopie">Duplizieren</button><button class="btn" data-act="sz-jahr-plus">Jahr anhängen</button><button class="btn" data-act="sz-jahr-minus"' + (ys.length < 2 ? ' disabled' : '') + '>Letztes Jahr entfernen</button><button class="btn danger" data-act="sz-weg">Löschen</button></div>');
    return h;
  }

  // ---------------------------------------------------------------- Ansicht: Einstellungen
  function viewDaten() {
    var h = '<h1>Einstellungen</h1>';
    h += gruppeKarte('e-darstellung', 'Darstellung', SCHEMATA.filter(function (x) { return x[0] === (D.settings.schema || 'auto'); })[0][1] + ' · ' + (AKZENTE[D.settings.akzent] || AKZENTE.petrol)[0], darstellungKarte());
    h += gruppeKarte('e-leiste', 'Bereiche unter „Planen“', sichtbareBereiche().map(function (id) { return BEREICH_NAME[id]; }).join(' · '), anpassenListe('nav'));
    var Hh = D.heute;
    h += gruppeKarte('e-heute', 'Heute-Seite', 'Puffer ' + eur(nz(Hh.puffer)) + ' · Steuer ' + eur(nz(Hh.steuerRate)) + ' im Monat · meldet ab ' + Math.round((nz(Hh.schwelleP) || 0.25) * 100) + ' % und ' + eur(nz(Hh.schwelleE) || 50),
      festeFelder() + '<h3>Was gilt als Abweichung?</h3><div class="fzgruppe"><label class="fz"><span>ab Unterschied in %</span><input type="number" step="5" data-bindpct="heute.schwelleP" value="' + Math.round((nz(Hh.schwelleP) || 0.25) * 100) + '"></label>' + feldZeile('heute.schwelleE', nz(Hh.schwelleE) || 50, 'und zugleich ab €') + feldZeile('heute.gross', nz(Hh.gross) || 200, 'Neuer Empfänger ab €') + '</div><h3>Daueraufträge</h3><p class="muted small">' + (Hh.dauer.length ? Hh.dauer.map(function (a) { return esc(a.name); }).join(' · ') : 'Noch keine hinterlegt.') + '</p><div class="btns"><button class="btn" data-act="h-blatt" data-k="dauer">' + (Hh.dauer.length ? 'Ansehen und ändern' : 'Hinterlegen') + '</button></div>');
    var ks = kartenOrdnung();
    h += gruppeKarte('e-karten', 'Übersicht anpassen', (ks.order.length - ks.aus.length) + ' von ' + ks.order.length + ' Karten sichtbar', anpassenListe('karten'));

    // Daten und Sicherung
    var dat = '';
    if (hatFS) {
      if (fileHandle) {
        dat += '<p>Verbunden mit <b>' + esc(fileHandle.name) + '</b> · ' + (dateiStatus === 'verbunden' ? 'speichert automatisch.' : 'Zugriff erneut erlauben.') + '</p>' +
          '<div class="btns">' + (dateiStatus !== 'verbunden' ? '<button class="btn primary" data-act="datei-erlauben">Zugriff erlauben</button>' : '<button class="btn" data-act="datei-jetzt">Jetzt speichern</button>') +
          '<button class="btn" data-act="datei-oeffnen">Andere Datei öffnen</button><button class="btn" data-act="datei-trennen">Trennen</button></div>';
      } else {
        dat += '<p>Optional: Die App schreibt jede Änderung in eine JSON-Datei, z. B. in einem Sync-Ordner.</p><div class="btns"><button class="btn primary" data-act="datei-neu">Datendatei anlegen</button><button class="btn" data-act="datei-oeffnen">Vorhandene öffnen</button></div>';
      }
    }
    var sich = '<div class="frage">Letzte Sicherung</div><div class="sicherung-wann">' + sicherungAlter() + (D.meta.letzteSicherung ? ' <small>' + new Date(D.meta.letzteSicherung).toLocaleDateString('de-DE') + '</small>' : '') + '</div>' +
      '<div class="btns"><button class="btn primary" data-act="export-json">Jetzt sichern</button>' + (kannTeilen() ? '<button class="btn" data-act="sicherung-teilen">Teilen</button>' : '') + '<button class="btn" data-act="import-json">Wiederherstellen</button></div>' +
      '<div class="frage" style="margin-top:14px">Automatisch alle … Tage</div><div class="seg breit">' + SICHERUNG_TAGE.map(function (t) { return '<button data-act="sicherung-tage" data-v="' + t + '" aria-pressed="' + (t === sicherungTage()) + '">' + t + '</button>'; }).join('') + '</div>' +
      '<p class="muted small">' + (fileHandle && dateiStatus === 'verbunden' ? 'Solange die Datendatei verbunden ist, ist sie deine laufende Sicherung; automatische Downloads ruhen.' : 'Ist eine Sicherung fällig, lädt die App sie beim nächsten Tippen in deine Downloads.') + '</p>' +
      '<p class="muted small" id="persist-status"></p>';
    dat = sich + (dat ? '<div class="frage" style="margin-top:16px">Datendatei</div>' + dat : '') +
      '<div class="btns"><button class="btn" data-act="csv">Kontoumsätze importieren</button></div>' +
      '<p class="muted small">Stand ' + new Date(D.meta.geaendert).toLocaleString('de-DE') + ' · ' + D.buchungen.length + ' Buchungen · Alle Daten bleiben auf diesem Gerät.</p>';
    h += gruppeKarte('e-daten', 'Sicherung und Daten ' + info('Abgleich Handy ↔ Notebook: Sicherung auf dem einen Gerät teilen oder herunterladen und auf dem anderen über „Wiederherstellen“ einlesen. Einlesen ersetzt den Stand vollständig.'), 'zuletzt gesichert ' + sicherungAlter() + (sicherungFaellig() ? ' · fällig' : ''), dat, true);

    var pseudoAn = D.settings.pseudonym !== false;
    var nPseudo = D.buchungen.filter(function (b) { return b.pseudonym; }).length;
    h += gruppeKarte('e-datenschutz', 'Datenschutz ' + info('Eine Zahlung an dich verrät, dass jemand bei dir in Behandlung ist. Ist der Schutz an, ersetzt die App bei Ausfallhonoraren und Privat-/Selbstzahler-Einnahmen den Namen durch „Patient·in“, bei anderen Zahlungen auf deine Rechnungen („Rechnung JJJJ-NNN“, z. B. Supervision) durch „Klient·in“, löscht die IBAN und kürzt den Zweck auf die Rechnungsnummer – beim Import und bei allen schon vorhandenen Buchungen. Regeln mit diesen Namen werden entfernt. Das gilt auch für Sicherungen und die Datendatei.'),
      pseudoAn ? 'Patientennamen werden ersetzt' + (nPseudo ? ' · ' + nPseudo + ' Buchungen' : '') : 'aus',
      '<div class="seg breit"><button data-act="pseudo" data-v="1" aria-pressed="' + pseudoAn + '">Namen ersetzen</button><button data-act="pseudo" data-v="0" aria-pressed="' + !pseudoAn + '">Aus</button></div>' +
      '<p class="muted small">Schickst du Kontoauszüge an andere (auch an KI-Chats), ersetze Patientennamen vorher selbst.</p>');
    h += gruppeKarte('e-zwischen', 'Zwischenstände ' + info('Bevor Daten durch eine Sicherung oder Datendatei ersetzt oder alle Buchungen gelöscht werden, merkt sich die App den bisherigen Stand (die letzten fünf). Zurückholen legt vorher wieder einen Zwischenstand an.'), 'automatisch · letzte 5', '<div class="zahlungen" id="zw-liste"></div>');
    h += gruppeKarte('e-app', 'Als App nutzen', istApp() ? 'installiert ✓' : 'im Browser', installKarte().replace(/^<div class="card"><h2>Als App nutzen<\/h2>/, '').replace(/<\/div>$/, ''));

    // Regeln kompakt mit Suche
    var q = (ui.regelSuche || '').toLowerCase();
    var feldName = { iban: 'IBAN', name: 'Name', text: 'Zweck', art: 'Art', alle: 'Alles' };
    var treffer = D.regeln.map(function (r, i) { return { r: r, i: i }; }).filter(function (x) { return !q || (x.r.muster + ' ' + katName(x.r.kat)).toLowerCase().indexOf(q) >= 0; });
    var zeig = ui.regelAlle ? treffer : treffer.slice(0, 25);
    var rg = '<input type="text" id="rg-suche" placeholder="Regeln durchsuchen" value="' + esc(ui.regelSuche || '') + '">' +
      '<div class="regeln">' + zeig.map(function (x) {
        return '<div class="regel"><span class="rmuster"><small>' + feldName[x.r.feld] + '</small>' + esc(String(x.r.muster).split('\n')[0]) + '</span><span class="rkat">→ ' + esc(katName(x.r.kat)) + '</span>' +
          (x.i ? '<button class="btn small" data-act="regel-hoch" data-i="' + x.i + '" aria-label="nach oben">↑</button>' : '<span></span>') +
          '<button class="btn small danger" data-act="regel-weg" data-i="' + x.i + '" aria-label="Entfernen">×</button></div>';
      }).join('') + '</div>' +
      (treffer.length > zeig.length ? '<button class="btn small" data-act="regeln-zeigen">Alle ' + treffer.length + ' zeigen</button>' : '') +
      '<h3>Neue Regel</h3><div class="row"><label class="f"><span>Feld</span><select id="rg-feld"><option value="name">Name</option><option value="iban">IBAN</option><option value="text">Verwendungszweck</option><option value="art">Buchungsart</option><option value="alle">Name, Zweck oder Art</option></select></label>' +
      '<label class="f"><span>enthält</span><input type="text" id="rg-muster"></label><label class="f"><span>Kategorie</span><select id="rg-kat">' + katOptions('', false) + '</select></label></div>' +
      '<div class="btns"><button class="btn" data-act="regel-neu">Regel hinzufügen</button><button class="btn" data-act="regeln-alle">Auf alle Buchungen anwenden</button></div>';
    h += gruppeKarte('e-regeln', 'Regeln ' + info('Die erste passende Regel gilt. IBAN: exakter Vergleich, sonst „enthält den Text“. Regeln entstehen auch beim Zuordnen und Importieren.'), D.regeln.length + ' Regeln', rg);

    h += gruppeKarte('e-annahmen', 'Annahmen', 'Inflation ' + pct(D.settings.inflation) + ' · KiSt ' + pct(D.settings.kistSatz, 0),
      '<div class="fzgruppe"><label class="fz"><span>Inflation / Tarif-Fortschreibung % p. a.</span><input type="number" step="0.1" data-bindpct="settings.inflation" value="' + D.settings.inflation * 100 + '"></label>' +
      '<label class="fz"><span>Kirchensteuersatz %</span><input type="number" step="1" data-bindpct="settings.kistSatz" value="' + D.settings.kistSatz * 100 + '"></label></div>' +
      '<p class="muted small">Steuerparameter 2026: Grundfreibetrag 12.348 €, Soli-Freigrenze 20.350 €, Höchstbetrag Altersvorsorge 30.826 € (2027: 32.308 €). Für 2027 gilt der Tarif 2026 weiter, solange die Steuerreform nicht beschlossen ist. Beitragsbemessungsgrenzen 2027: KV 76.500 €, RV 106.200 € – damit PVW-Regelbeitrag 1/10 rund 164,61 €/Monat. Version ' + APP_VERSION + '.</p>');

    h += gruppeKarte('e-loeschen', 'Löschen', '',
      '<p class="muted small">„Alle Buchungen löschen“ behält Regeln, Steuerangaben, KVN und Planung – ein neuer Import ordnet dann wieder zu. Einzelne Buchungen löschst du unter Buchungen → Auswählen.</p>' +
      '<div class="btns"><button class="btn danger" data-act="loeschen-alle"' + (D.buchungen.length ? '' : ' disabled') + '>Alle Buchungen löschen (' + D.buchungen.length + ')</button><button class="btn danger" data-act="reset">Alle Daten in diesem Browser löschen</button></div>');
    h += '<p class="versionfuss">Finanzkompass · Version ' + APP_VERSION + '</p>';
    return h;
  }

  var VIEWS = { heute: viewHeute, planen: viewPlanen, uebersicht: viewUebersicht, buchungen: viewBuchungen, steuer: viewSteuer, kvn: viewKVN, planung: viewPlanung, alter: viewAlter, eigenkapital: viewEigenkapital, gesamt: viewGesamt, daten: viewDaten };

  // ---------------------------------------------------------------- Zuordnen: eine Buchung nach der anderen
  var ritual = null;
  function nameKey(b) { return String(b.gegenpartei || '').trim().toLowerCase(); }
  function vorschlaege(b) {
    var zaehl = {}, add = function (k, w) { if (k) zaehl[k] = (zaehl[k] || 0) + w; };
    var nk = nameKey(b), ib = normIBAN(b.iban);
    D.buchungen.forEach(function (x) {
      if (!x.kat || x === b) return;
      if (nk && nameKey(x) === nk) add(x.kat, 100);
      else if (ib && normIBAN(x.iban) === ib) add(x.kat, 80);
      else if ((x.betrag > 0) === (b.betrag > 0)) add(x.kat, 1);
    });
    var liste = Object.keys(zaehl).sort(function (a, c) { return zaehl[c] - zaehl[a]; });
    // Fallback: passende Gruppe nach Vorzeichen
    (b.betrag > 0 ? ['kvn', 'privat', 'sonst_be', 'privat_ein'] : ['sonst_ba', 'buero', 'fortbildung', 'privat_aus']).forEach(function (k) { if (liste.indexOf(k) < 0) liste.push(k); });
    return liste.slice(0, 4);
  }
  function ritualStart() {
    var ids = D.buchungen.filter(function (b) { return !b.kat; })
      .sort(function (a, b) { return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; }).map(function (b) { return b.id; });
    if (!ids.length) { toast('Alles zugeordnet ✓'); return; }
    ritual = { ids: ids, pos: 0, erledigt: 0, regeln: 0, skip: 0, undo: null, start: ids.length };
    var dlg = $('#dlg'); dlg.className = 'ritual';
    ritualZeigen();
    dlg.showModal();
    dlg.onclose = function () { ritual = null; render(); };
  }
  function ritualAktuell() {
    while (ritual.pos < ritual.ids.length) {
      var b = D.buchungen.filter(function (x) { return x.id === ritual.ids[ritual.pos]; })[0];
      if (b && !b.kat) return b;
      ritual.pos++;
    }
    return null;
  }
  function ritualZeigen(richtung) {
    var dlg = $('#dlg'), b = ritualAktuell();
    var fertig = ritual.ids.length, n = Math.min(ritual.pos + 1, fertig);
    var kopf = '<div class="rkopf"><div class="rbar"><i style="width:' + (ritual.pos / Math.max(1, fertig) * 100).toFixed(1) + '%"></i></div>' +
      '<span class="muted small">' + (b ? n + ' von ' + fertig : 'Fertig') + '</span><button class="x" data-act="r-zu" aria-label="Schließen">×</button></div>';
    if (!b) {
      var offen = D.buchungen.filter(function (x) { return !x.kat; }).length;
      dlg.innerHTML = kopf + '<div class="rende"><div class="rhaken">✓</div><h2>' + (offen ? 'Für heute erledigt' : 'Alles erledigt') + '</h2>' +
        '<p>' + ritual.erledigt + ' Buchung' + (ritual.erledigt === 1 ? '' : 'en') + ' zugeordnet' + (ritual.regeln ? ' · ' + ritual.regeln + ' Regel' + (ritual.regeln === 1 ? '' : 'n') + ' gelernt – beim nächsten Import geht es schneller' : '') + '.</p>' +
        (offen ? '<p class="muted small">' + offen + ' übersprungen – die warten auf ein andermal.</p>' : '') +
        '<div class="btns" style="justify-content:center">' + (offen ? '<button class="btn" data-act="r-nochmal">Übersprungene ansehen</button>' : '') + '<button class="btn primary" data-act="r-zu">Fertig</button></div></div>';
      return;
    }
    var vs = vorschlaege(b), nk = nameKey(b);
    var weitere = nk ? D.buchungen.filter(function (x) { return !x.kat && x !== b && nameKey(x) === nk; }).length : 0;
    var hist = nk ? D.buchungen.filter(function (x) { return x.kat && nameKey(x) === nk; }) : [];
    var eindeutig = hist.every(function (x) { return x.kat === (hist[0] || {}).kat; });
    var regelDa = !!regelFuer(b);
    dlg.innerHTML = kopf +
      '<div class="rkarte' + (richtung ? ' rein-' + richtung : '') + '" id="rkarte">' +
      '<div class="rmeta">' + datumDE(b.datum) + (b.art ? ' · ' + esc(b.art) : '') + '</div>' +
      '<div class="rbetrag ' + (b.betrag < 0 ? 'neg' : 'pos') + '">' + eur(b.betrag, 2) + '</div>' +
      '<div class="rname">' + esc(b.gegenpartei || 'Ohne Namen') + '</div>' +
      '<div class="rtext">' + esc(b.text || '') + '</div></div>' +
      '<div class="rfrage">Wohin gehört das?</div>' +
      '<div class="chips">' + vs.map(function (k, i) { return '<button class="chip" data-act="r-kat" data-k="' + k + '"><span class="kbd">' + (i + 1) + '</span>' + esc(katName(k)) + '</button>'; }).join('') + '</div>' +
      '<select id="r-andere" aria-label="Andere Kategorie">' + '<option value="">Andere Kategorie …</option>' + katOptions('', false) + '</select>' +
      (nk && !regelDa ? '<label class="chk"><input type="checkbox" id="r-regel"' + (eindeutig ? ' checked' : '') + '> Künftig „' + esc(b.gegenpartei) + '“ automatisch so zuordnen</label>' : '') +
      (weitere ? '<label class="chk"><input type="checkbox" id="r-alle" checked> Auch die ' + weitere + ' weitere' + (weitere === 1 ? '' : 'n') + ' offene' + (weitere === 1 ? '' : 'n') + ' Buchung' + (weitere === 1 ? '' : 'en') + ' von „' + esc(b.gegenpartei) + '“</label>' : '') +
      '<div class="rfuss">' + (ritual.undo ? '<button class="btn small" data-act="r-undo">↶ Rückgängig</button>' : '<span></span>') +
      '<button class="btn small" data-act="r-skip">Überspringen →</button></div>' +
      '<p class="muted small rtipp">Tipp: Karte nach links wischen = überspringen' + (schmal() ? '' : ' · Tasten 1–4 wählen') + '</p>';
    var karte = $('#rkarte');
    var x0 = null, dx = 0;
    karte.addEventListener('pointerdown', function (e) { x0 = e.clientX; dx = 0; karte.setPointerCapture(e.pointerId); });
    karte.addEventListener('pointermove', function (e) { if (x0 === null) return; dx = e.clientX - x0; if (dx < 0) karte.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx / 40) + 'deg)'; });
    var ende = function () { if (x0 === null) return; x0 = null; if (dx < -90) ritualWeiter('skip'); else karte.style.transform = ''; };
    karte.addEventListener('pointerup', ende); karte.addEventListener('pointercancel', ende);
  }
  function ritualZuordnen(k) {
    var b = ritualAktuell(); if (!b || !k) return;
    var mitAlle = $('#r-alle') && $('#r-alle').checked, mitRegel = $('#r-regel') && $('#r-regel').checked;
    var betroffen = [b];
    if (mitAlle) D.buchungen.forEach(function (x) { if (!x.kat && x !== b && nameKey(x) === nameKey(b)) betroffen.push(x); });
    betroffen.forEach(function (x) { x.kat = k; });
    var regelId = null;
    if (mitRegel) { regelId = uid(); D.regeln.push({ id: regelId, feld: 'name', muster: String(b.gegenpartei).trim(), kat: k }); ritual.regeln++; }
    ritual.undo = { ids: betroffen.map(function (x) { return x.id; }), regelId: regelId, pos: ritual.pos };
    ritual.erledigt += betroffen.length;
    save();
    ritualWeiter('ok');
  }
  function ritualWeiter(art) {
    var karte = $('#rkarte');
    var weiter = function () { ritual.pos++; ritualZeigen('rechts'); };
    if (karte && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      karte.classList.add(art === 'skip' ? 'raus-links' : 'raus-oben');
      setTimeout(weiter, 180);
    } else weiter();
  }
  function ritualRueckgaengig() {
    var u = ritual.undo; if (!u) return;
    D.buchungen.forEach(function (x) { if (u.ids.indexOf(x.id) >= 0) x.kat = ''; });
    if (u.regelId) { D.regeln = D.regeln.filter(function (r) { return r.id !== u.regelId; }); ritual.regeln--; }
    ritual.erledigt -= u.ids.length;
    ritual.pos = u.pos; ritual.undo = null;
    save(); ritualZeigen('links');
  }
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('tippbar')) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener('keydown', function (e) {
    if (!ritual || !$('#dlg').open || /input|select|textarea/i.test((e.target || {}).tagName)) return;
    var chips = $$('#dlg .chip');
    if (/^[1-4]$/.test(e.key) && chips[+e.key - 1]) { e.preventDefault(); ritualZuordnen(chips[+e.key - 1].dataset.k); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); ritualWeiter('skip'); }
  });

  // ---------------------------------------------------------------- Installation als App
  var installEvt = null;
  function istApp() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; if (ui.tab === 'heute' || ui.tab === 'daten') render(); });
  window.addEventListener('appinstalled', function () { installEvt = null; toast('Installiert. Öffne den Finanzkompass künftig über sein App-Symbol.'); render(); });
  function installieren() {
    if (!installEvt) { toast('Chrome-Menü ⋮ → „App installieren“'); return; }
    installEvt.prompt();
    installEvt.userChoice.then(function () { installEvt = null; render(); }).catch(function () {});
  }
  function installKarte() {
    var h = '<div class="card"><h2>Als App nutzen</h2>';
    if (istApp()) return h + '<p><span class="haken">✓</span> Läuft als installierte App.</p></div>';
    if (installEvt) return h + '<p>Installiert startet der Finanzkompass ohne Adressleiste, mit eigenem Symbol und offline.</p><div class="btns"><button class="btn primary" data-act="installieren">App installieren</button></div></div>';
    return h + '<p>Du nutzt den Finanzkompass gerade im Browser.</p><ol class="small"><li>Chrome-Menü ⋮ → <b>„App installieren“</b> (nicht „Verknüpfung erstellen“ – die öffnet nur einen Browser-Tab).</li>' +
      '<li>Danach immer über das <b>App-Symbol</b> starten.</li><li>Meldet Chrome „bereits installiert“, die App aber startet nicht: in den Android-Einstellungen unter Apps „Finanzkompass“ deinstallieren und neu installieren. Vorher hier eine Datensicherung herunterladen.</li></ol></div>';
  }


  // ---------------------------------------------------------------- Darstellung: Farbschema und Akzent
  var SCHEMATA = [['auto', 'Automatisch'], ['hell', 'Hell'], ['gedimmt', 'Gedimmt'], ['dunkel', 'Dunkel']];
  // Ruhige Akzentfarben je Schema: [Akzent, Schrift auf Akzent, Fläche]
  var AKZENTE = {
    petrol: ['Petrol', { hell: ['#1f6b66', '#ffffff', '#dcebe8'], gedimmt: ['#6cc0b8', '#10302d', '#3a504e'], dunkel: ['#6cc0b8', '#0d1f1d', '#16302d'] }],
    salbei: ['Salbei', { hell: ['#4f7a5f', '#ffffff', '#e0ebe3'], gedimmt: ['#9bc0ac', '#1c3127', '#405249'], dunkel: ['#8fb3a0', '#14251d', '#1c2a23'] }],
    taube: ['Taubenblau', { hell: ['#3f6385', '#ffffff', '#dee7f1'], gedimmt: ['#a2bfd9', '#14263a', '#3f4b58'], dunkel: ['#8eb0cf', '#0f2133', '#1b2733'] }],
    ocker: ['Ocker', { hell: ['#86672a', '#ffffff', '#f1e7d2'], gedimmt: ['#dcbb7a', '#33260a', '#564a3a'], dunkel: ['#d4b06a', '#2e2208', '#30271a'] }],
    pflaume: ['Pflaume', { hell: ['#6e4a6b', '#ffffff', '#ede1ec'], gedimmt: ['#cfadcc', '#33192f', '#55444f'], dunkel: ['#c5a1c2', '#2c1428', '#2d212b'] }],
    graphit: ['Graphit', { hell: ['#3c4245', '#ffffff', '#e1e4e4'], gedimmt: ['#d3d9d8', '#22282a', '#4b5153'], dunkel: ['#c9d0cf', '#1a1f20', '#272c2d'] }]
  };
  var dunkelMQ = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  function wirksamesSchema() {
    var sc = D.settings.schema || 'auto';
    if (sc === 'auto') return dunkelMQ && dunkelMQ.matches ? 'dunkel' : 'hell';
    return sc;
  }
  function darstellungAnwenden() {
    var root = document.documentElement, sc = D.settings.schema || 'auto';
    if (sc === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', { hell: 'light', gedimmt: 'dim', dunkel: 'dark' }[sc]);
    var ak = AKZENTE[D.settings.akzent] || AKZENTE.petrol, w = ak[1][wirksamesSchema()];
    root.style.setProperty('--accent', w[0]); root.style.setProperty('--accent-ink', w[1]); root.style.setProperty('--accent-soft', w[2]);
    if (D.settings.farbe === 'dezent') root.setAttribute('data-farbe', 'dezent'); else root.removeAttribute('data-farbe');
    var bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    $$('meta[name=theme-color]').forEach(function (m) { m.setAttribute('content', bg); m.removeAttribute('media'); });
  }
  if (dunkelMQ && dunkelMQ.addEventListener) dunkelMQ.addEventListener('change', function () { darstellungAnwenden(); });
  function darstellungKarte() {
    var sc = D.settings.schema || 'auto', ak = AKZENTE[D.settings.akzent] ? D.settings.akzent : 'petrol', wsc = wirksamesSchema();
    return '<div class="seg breit">' + SCHEMATA.map(function (x) { return '<button data-act="schema" data-v="' + x[0] + '" aria-pressed="' + (sc === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<p class="muted small" style="margin:6px 0 12px">„Automatisch“ folgt dem Hell- oder Dunkelmodus deines Geräts.</p>' +
      '<div class="frage">Kartenfarben</div><div class="seg breit" style="margin-bottom:14px"><button data-act="farbe" data-v="farbig" aria-pressed="' + (D.settings.farbe !== 'dezent') + '">Farbig</button><button data-act="farbe" data-v="dezent" aria-pressed="' + (D.settings.farbe === 'dezent') + '">Dezent</button></div>' +
      '<div class="frage">Farbe für Knöpfe</div><div class="akzente">' + Object.keys(AKZENTE).map(function (k) {
        var f = AKZENTE[k][1][wsc];
        return '<button class="akzent" data-act="akzent" data-v="' + k + '" aria-pressed="' + (k === ak) + '" aria-label="Akzentfarbe ' + AKZENTE[k][0] + '"><i style="background:' + f[0] + '">' + (k === ak ? '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="' + f[1] + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '') + '</i><span>' + AKZENTE[k][0] + '</span></button>';
      }).join('') + '</div>';
  }

  // ---------------------------------------------------------------- Sicherung (wie in „Dein Leben“)
  var SICHERUNG_TAGE = [1, 3, 7, 14, 30];
  function sicherungTage() { var v = nz(D.settings.sicherungTage) || 7; return SICHERUNG_TAGE.indexOf(v) >= 0 ? v : 7; }
  function sicherungName() { return 'finanzkompass-sicherung-' + isoHeute() + '.json'; }
  function sicherungText() { D.meta.letzteSicherung = new Date().toISOString(); save(true); return JSON.stringify(D, null, 1); }
  function tageSeit(iso) { return iso ? Math.max(0, Heute.tageZwischen(Heute.iso(new Date(iso)), isoHeute())) : null; }
  function sicherungAlter() { var t = tageSeit(D.meta.letzteSicherung); return t === null ? 'noch nie' : t === 0 ? 'heute' : t === 1 ? 'gestern' : 'vor ' + t + ' Tagen'; }
  function sicherungHerunterladen() {
    var blob = new Blob([sicherungText()], { type: 'application/json' });
    var url = URL.createObjectURL(blob), l = document.createElement('a');
    l.href = url; l.download = sicherungName(); document.body.appendChild(l); l.click(); l.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function kannTeilen() {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] })); } catch (e) { return false; }
  }
  function sicherungTeilen() {
    var datei = new File([sicherungText()], sicherungName(), { type: 'application/json' });
    navigator.share({ files: [datei], title: 'Finanzkompass-Sicherung' }).then(function () { toast('Sicherung geteilt'); render(); })
      .catch(function (e) { if (e && e.name !== 'AbortError') toast('Teilen nicht möglich: ' + e.message); });
  }
  // Fällig? Nur ohne verbundene Datendatei (die ist selbst eine laufende Sicherung) und wenn es Daten gibt
  function sicherungFaellig() {
    if (!D.buchungen.length || (fileHandle && dateiStatus === 'verbunden')) return false;
    var t = tageSeit(D.meta.letzteSicherung);
    return t === null || t >= sicherungTage();
  }
  // Beim ersten Tippen, wenn fällig: Download braucht eine Nutzeraktion
  document.addEventListener('click', function (e) {
    if (!sicherungFaellig() || e.target.closest('[data-act=export-json],[data-act=sicherung-teilen],[data-act=import-json],#csvfile')) return;
    sicherungHerunterladen(); toast('Automatische Sicherung gespeichert (Downloads)');
  }, true);
  // ---------------------------------------------------------------- Toast
  var toastTimer = null;
  function toast(text, knopf, fn) {
    var alt = $('.toast'); if (alt) alt.remove();
    var el = document.createElement('div');
    el.className = 'toast'; el.setAttribute('role', 'status');
    el.innerHTML = '<span>' + esc(text) + '</span>' + (knopf ? '<button>' + esc(knopf) + '</button>' : '');
    document.body.appendChild(el);
    if (knopf) $('button', el).onclick = function () { el.remove(); fn(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.remove(); }, knopf ? 9000 : 4500);
  }

  // ---------------------------------------------------------------- Ereignisse
  document.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-tab]');
    if (tab && $('#dlg').open && $('#dlg').contains(tab)) $('#dlg').close();
    if (tab) { zuSeite(tab.dataset.tab); return; }
    var a = e.target.closest('[data-act]');
    if (!a) return;
    var act = a.dataset.act;
    if (a.tagName === 'A') e.preventDefault();
    switch (act) {
      case 'neu': buchungsDialog(); break;
      case 'bearbeiten': buchungsDialog(D.buchungen.filter(function (b) { return b.id === a.dataset.id; })[0]); break;
      case 'csv': csvDialog(); break;
      case 'csv-modus': csv.map.modus = a.dataset.v; csvMappingZeigen(); break;
      case 'csv-import': csvImportieren(); break;
      case 'dlg-zu': $('#dlg').close(); break;
      case 'mehr': ui.filter.limit += 200; render(); break;
      case 'regeln-anwenden': { var n = regelnAnwenden(true); save(); toast(n + ' Buchungen zugeordnet'); break; }
      case 'regeln-alle': { if (!confirm('Regeln auf alle Buchungen anwenden? Bestehende Zuordnungen können sich ändern.')) break; var n2 = regelnAnwenden(false); save(); toast(n2 + ' Buchungen neu zugeordnet'); break; }
      case 'regel-neu': {
        var mu = $('#rg-muster').value.trim(); if (!mu) { toast('Bitte ein Muster eingeben'); break; }
        D.regeln.push({ id: uid(), feld: $('#rg-feld').value, muster: mu, kat: $('#rg-kat').value });
        var n3 = regelnAnwenden(true); save(); toast('Regel angelegt' + (n3 ? ' · ' + n3 + ' Buchungen zugeordnet' : '')); break;
      }
      case 'schema': D.settings.schema = a.dataset.v; darstellungAnwenden(); save(); break;
      case 'farbe': D.settings.farbe = a.dataset.v; darstellungAnwenden(); save(); break;
      case 'kompass': kompassDrehen(); break;
      case 'schaetz-ok': schaetzAufloesen(); break;
      case 'schaetz-neu': D.heute.schaetz = { nr: nz(D.heute.schaetz.nr) + 1, tipp: null, bis: '' }; ui.schaetzTipp = null; save(); break;
      case 'akzent': D.settings.akzent = a.dataset.v; darstellungAnwenden(); save(); break;
      case 'karte-blatt': karteBlatt(a.dataset.k); break;
      case 'info': e.preventDefault(); e.stopPropagation(); infoBlatt(a.dataset.k); break;
      case 'zurueck': if (history.state && history.state.fk === 'unterseite') history.back(); else zuSeite('planen'); break;
      case 'h-blatt': hBlatt(a.dataset.k); break;
      case 'h-monat': ui.hMonat = +a.dataset.i; $('#blatt-body').innerHTML = blattMonat(); break;
      case 'h-buchungen': $('#dlg').close(); ui.jahr = +a.dataset.m.slice(0, 4); ui.filter = { monat: String(+a.dataset.m.slice(5, 7)), kat: '', suche: '', limit: 200 }; ui.scroll.buchungen = 0; render(); zuSeite('buchungen'); break;
      case 'abw-ok': D.heute.gesehen[a.dataset.k] = isoHeute(); { var az = a.closest('.abw'); if (az && !ruhig()) { az.classList.add('geht'); setTimeout(function () { save(); }, 260); } else save(); } break;
      case 'abw-zurueck': delete D.heute.gesehen[a.dataset.k]; save(); break;
      case 'abw-zeigen': {
        var aw = abweichungen().filter(function (x) { return x.key === a.dataset.k; })[0]; if (!aw) break;
        if ($('#dlg').open) $('#dlg').close();
        ui.jahr = +aw.datum.slice(0, 4); ui.filter = { monat: aw.art === 'monat' ? String(+aw.datum.slice(5, 7)) : '', kat: aw.art === 'monat' ? '' : aw.kat || '', suche: aw.art === 'ausgabe' || aw.art === 'einzahlung' ? String(aw.name).slice(0, 24) : '', limit: 200 };
        if (ui.filter.suche) ui.filter.kat = '';
        ui.scroll.buchungen = 0; render(); zuSeite('buchungen'); break;
      }
      case 'zu-todos': { var zt = $('.h-todos'); if (zt) { zt.scrollIntoView({ behavior: ruhig() ? 'auto' : 'smooth', block: 'center' }); zt.classList.remove('blink'); void zt.offsetWidth; zt.classList.add('blink'); } break; }
      case 'dauer-aus': D.heute.dauerAus = true; save(); toast('Du findest sie unter Einstellungen → Heute-Seite.'); break;
      case 'dauer-auf': ui.dauerId = a.dataset.k; hBlatt('dauer1'); break;
      case 'dauer-weg': D.heute.dauer = D.heute.dauer.filter(function (x) { return x.id !== a.dataset.k; }); speicherStand++; hBlatt('dauer'); save(); break;
      case 'ms-neu': { var mv = msVorschlaege().filter(function (v) { return v.k === a.dataset.k; })[0]; ui.ms = mv ? { k: mv.k, t: mv.t } : {}; hBlatt('ms'); break; }
      case 'ms-auf': ui.ms = Object.assign({}, D.heute.erreicht.filter(function (x) { return x.id === a.dataset.k; })[0]); hBlatt('ms'); break;
      case 'ms-ok': msSpeichern(); break;
      case 'ms-weg': D.heute.erreicht = D.heute.erreicht.filter(function (x) { return x.id !== ui.ms.id; }); speicherStand++; hBlatt('meilen'); save(); break;
      case 'ms-aus': D.heute.vorschlagWeg[ui.ms.k] = 1; speicherStand++; hBlatt('meilen'); save(); break;
      case 'abb-auf': ui.abbKey = a.dataset.k; hBlatt('abb'); break;
      case 'abb-weg': D.heute.abbuchungAus[a.dataset.k] = isoHeute(); speicherStand++; hBlatt('dauer'); save(); break;
      case 'abb-an': delete D.heute.abbuchungAus[a.dataset.k]; save(); break;
      case 'stand-gleich': D.heute.konto.am = D.heute.tagesgeld.am = isoHeute(); save(); break;
      case 'umb-ok': umbuchungEintragen(); break;
      case 'todo-ab': todoAbhaken(a.dataset.k, a); break;
      case 'todo-auf': todoBlatt(a.dataset.k); break;
      case 'todo-q': ui.todoQ = a.dataset.q; render(); break;
      case 'todo-weg': D.heute.todos = D.heute.todos.filter(function (t) { return t.id !== a.dataset.k; }); $('#dlg').close(); save(); break;
      case 'story': storyStart(a.dataset.q); break;
      case 'story-w': storyWeiter(1); break;
      case 'story-z': storyWeiter(-1); break;
      case 'anpassen': anpassenDialog(a.dataset.was); break;
      case 'anp-hoch': anpassenAendern(a.dataset.was, a.dataset.id, 'hoch'); break;
      case 'anp-runter': anpassenAendern(a.dataset.was, a.dataset.id, 'runter'); break;
      case 'wohin': ui.wohin = a.dataset.v; render(); break;
      case 'zeige-kat': ui.filter.kat = a.dataset.k; ui.filter.monat = ''; ui.filter.suche = ''; ui.scroll.buchungen = 0; ui.tab = 'buchungen'; history.replaceState(null, '', '#buchungen'); render(); window.scrollTo(0, 0); break;
      case 'sz-jahr': ui.szJahr = +a.dataset.y; render(); break;
      case 'regeln-zeigen': ui.regelAlle = true; render(); break;
      case 'ritual': ritualStart(); break;
      case 'r-kat': ritualZuordnen(a.dataset.k); break;
      case 'r-skip': ritualWeiter('skip'); break;
      case 'r-undo': ritualRueckgaengig(); break;
      case 'r-zu': $('#dlg').close(); break;
      case 'r-nochmal': { $('#dlg').close(); setTimeout(ritualStart, 50); break; }
      case 'installieren': installieren(); break;
      case 'install-weg': { try { localStorage.setItem('fk.installHinweis', 'weg'); } catch (e2) { /* ignorieren */ } render(); break; }
      case 'wenn-null': ui.wenn = { sitz: 0, urlaub: 0, ausg: 0 }; render(); break;
      case 'auswahl-an': ui.auswahl = {}; render(); break;
      case 'auswahl-aus': ui.auswahl = null; render(); break;
      case 'auswahl-keine': ui.auswahl = {}; render(); break;
      case 'auswahl-alle': buchungenGefiltert().forEach(function (b) { ui.auswahl[b.id] = true; }); render(); break;
      case 'waehle': {
        if (!ui.auswahl) break;
        if (ui.auswahl[a.dataset.id]) delete ui.auswahl[a.dataset.id]; else ui.auswahl[a.dataset.id] = true;
        render(); break;
      }
      case 'auswahl-loeschen': {
        var sel = buchungenGefiltert().filter(function (b) { return ui.auswahl && ui.auswahl[b.id]; });
        if (!sel.length) break;
        if (!confirm(sel.length + ' ausgewählte Buchungen löschen?')) break;
        var selIds = {}; sel.forEach(function (b) { selIds[b.id] = 1; });
        D.buchungen = D.buchungen.filter(function (b) { return !selIds[b.id]; });
        ui.auswahl = {}; save(); toast(sel.length + ' Buchungen gelöscht'); break;
      }
      case 'loeschen-alle': {
        var anz = D.buchungen.length; if (!anz) break;
        if (!confirm('Wirklich alle ' + anz + ' Buchungen aller Jahre löschen?\n\nRegeln, Steuerangaben, KVN und Planung bleiben erhalten.')) break;
        if (!confirm('Letzte Rückfrage: ' + anz + ' Buchungen endgültig löschen?')) break;
        zwischenstandSichern('vor „Alle Buchungen löschen“').then(function () { D.buchungen = []; save(); toast(anz + ' Buchungen gelöscht'); }); break;
      }
      case 'regel-weg': D.regeln.splice(+a.dataset.i, 1); save(); break;
      case 'regel-hoch': { var i = +a.dataset.i, r = D.regeln.splice(i, 1)[0]; D.regeln.splice(i - 1, 0, r); save(); break; }
      case 'set': {
        var v = a.dataset.v; if (v === 'true') v = true; else if (v === 'false') v = false;
        setPath(a.dataset.path, v); save(); break;
      }
      case 'anlage-neu': {
        var k = nz($('#an-kosten').value), nm = $('#an-name').value.trim(), dt = $('#an-datum').value;
        if (!nm || !k || !dt) { toast('Bezeichnung, Datum und Kosten angeben'); break; }
        var typ = $('#an-typ') ? $('#an-typ').value : 'normal';
        D.anlagen.push({ id: uid(), name: nm, datum: dt, kosten: k, nd: Math.max(1, nz($('#an-nd').value) || 1), gwg: typ === 'normal' && k <= 952, typ: typ });
        save(); toast(typ === 'keine' ? 'Angelegt · wird nicht abgeschrieben' : typ === 'digital' ? 'Computer/Software: im Kaufjahr voll abgeschrieben' : k <= 952 ? 'Als geringwertiges Wirtschaftsgut sofort abgeschrieben' : 'Anlagegut angelegt'); break;
      }
      case 'anlage-weg': D.anlagen = D.anlagen.filter(function (x) { return x.id !== a.dataset.id; }); save(); break;
      case 'pausch-neu': {
        var pn = $('#pa-name').value.trim(), pb = nz($('#pa-betrag').value);
        if (!pn || !pb) { toast('Bezeichnung und Betrag angeben'); break; }
        D.pauschalen.push({ id: uid(), jahr: ui.jahr, name: pn, betrag: pb }); save(); break;
      }
      case 'fahrt-neu': {
        var km = nz($('#fa-km').value), tg = Math.round(nz($('#fa-tage').value));
        if (!km || !tg) { toast('Entfernung und Arbeitstage angeben'); break; }
        var satz = ui.jahr >= 2026 ? 0.38 : null, fb;
        if (satz) fb = km * tg * satz; else fb = (Math.min(km, 20) * 0.30 + Math.max(0, km - 20) * 0.38) * tg;
        fb = Math.round(fb * 100) / 100;
        D.pauschalen.push({ id: uid(), jahr: ui.jahr, name: 'Wege zur Praxis: ' + String(km).replace('.', ',') + ' km × ' + tg + ' Tage', betrag: fb }); save(); toast('Wege zur Praxis: ' + eur(fb)); break;
      }
      case 'reise-neu': {
        var rk = nz($('#dr-km').value), rv = $('#dr-verpfl').value === '1', rn = $('#dr-name').value.trim() || 'Dienstreise';
        if (!rk) { toast('Gefahrene Kilometer angeben'); break; }
        var rb = Math.round((rk * 0.30 + (rv ? 14 : 0)) * 100) / 100;
        D.pauschalen.push({ id: uid(), jahr: ui.jahr, name: rn + ': ' + rk + ' km × 0,30 €' + (rv ? ' + 14 € Verpflegung' : ''), betrag: rb }); save(); toast(rn + ': ' + eur(rb)); break;
      }
      case 'pseudo': {
        D.settings.pseudonym = a.dataset.v === '1';
        if (D.settings.pseudonym) { var np = datenschutzPass(); save(); toast(np ? np + ' Buchungen pseudonymisiert' : 'Patientennamen werden ersetzt'); }
        else { save(); toast('Patientennamen werden nicht mehr ersetzt (bereits ersetzte bleiben ersetzt)'); }
        break;
      }
      case 'zw-laden': {
        var zi = +a.dataset.i;
        idbGet('zwischenstaende').then(function (l) {
          var x = (l || [])[zi]; if (!x) return;
          if (!confirm('Stand vom ' + new Date(x.t).toLocaleString('de-DE') + ' (' + x.n + ' Buchungen) zurückholen? Der jetzige Stand wird vorher als Zwischenstand gemerkt.')) return;
          return zwischenstandSichern('vor dem Zurückholen').then(function () { D = migrate(JSON.parse(x.daten)); save(); toast('Zwischenstand zurückgeholt'); });
        });
        break;
      }
      case 'vs-alter': D.vorsorge.alter = +a.dataset.a; save(); break;
      case 'gs-basis': D.gesamt.basis = a.dataset.v; save(); break;
      case 'lp-neu': {
        var ln = $('#lp-name').value.trim(), la = $('#lp-ab').value, lb = nz($('#lp-betrag').value);
        if (!ln || !la || !lb) { toast('Bezeichnung, Monat und Betrag angeben'); break; }
        D.lebensplan.ereignisse.push({ id: uid(), name: ln, ab: la, betrag: lb });
        D.lebensplan.ereignisse.sort(function (x, y) { return x.ab < y.ab ? -1 : 1; }); save(); break;
      }
      case 'lp-weg': D.lebensplan.ereignisse.splice(+a.dataset.i, 1); save(); break;
      case 'ek-einmal-neu': {
        var en = $('#ee-name').value.trim(), ea = $('#ee-am').value, eb = nz($('#ee-betrag').value);
        if (!en || !ea || !eb) { toast('Bezeichnung, Monat und Betrag angeben'); break; }
        D.eigenkapital.einmal.push({ id: uid(), name: en, am: ea, betrag: eb }); save(); break;
      }
      case 'ek-einmal-weg': D.eigenkapital.einmal.splice(+a.dataset.i, 1); save(); break;
      case 'ek-jahr': D.eigenkapital.kaufjahr = +a.dataset.j; save(); break;
      case 'ek-ansicht': D.eigenkapital.ansicht = a.dataset.v; save(); break;
      case 'vs-ansicht': D.vorsorge.ansicht = a.dataset.v; save(); break;
      case 'pausch-weg': D.pauschalen = D.pauschalen.filter(function (x) { return x.id !== a.dataset.id; }); save(); break;
      case 'sz-neu': { var s = szNeu('Szenario ' + (D.szenarien.length + 1)); D.szenarien.push(s); ui.szId = s.id; save(); break; }
      case 'sz-kopie': { var src = D.szenarien.filter(function (x) { return x.id === ui.szId; })[0]; var c = JSON.parse(JSON.stringify(src)); c.id = uid(); c.name = src.name + ' (Kopie)'; D.szenarien.push(c); ui.szId = c.id; save(); break; }
      case 'sz-weg': { if (D.szenarien.length < 2) { toast('Mindestens ein Szenario bleibt bestehen'); break; } if (!confirm('Szenario löschen?')) break; D.szenarien = D.szenarien.filter(function (x) { return x.id !== ui.szId; }); ui.szId = null; save(); break; }
      case 'sz-fort': { var s2 = D.szenarien.filter(function (x) { return x.id === ui.szId; })[0]; if (!confirm('Alle Folgejahre mit den Werten des ersten Jahres und den Steigerungsraten überschreiben?')) break; szFortschreiben(s2); save(); break; }
      case 'sz-jahr-plus': { var s3 = D.szenarien.filter(function (x) { return x.id === ui.szId; })[0]; var ys = Object.keys(s3.jahre).map(Number); var last = Math.max.apply(null, ys); s3.jahre[last + 1] = JSON.parse(JSON.stringify(s3.jahre[last])); save(); break; }
      case 'sz-jahr-minus': { var s4 = D.szenarien.filter(function (x) { return x.id === ui.szId; })[0]; var ys2 = Object.keys(s4.jahre).map(Number); if (ys2.length > 1) delete s4.jahre[Math.max.apply(null, ys2)]; save(); break; }
      case 'sz-prognose': {
        if (!confirm('Alle Jahre des Szenarios mit der Prognose ' + new Date().getFullYear() + ' und den Steigerungsraten neu befüllen? Das erste Jahr übernimmt die Beträge der Prognose, die Folgejahre werden daraus fortgeschrieben.')) break;
        var s5 = D.szenarien.filter(function (x) { return x.id === ui.szId; })[0], cy = new Date().getFullYear(), Au = auswertung(cy);
        var y0 = Math.min.apply(null, Object.keys(s5.jahre).map(Number)), j = s5.jahre[y0];
        j.kvnBetrag = Math.round(Au.prog.kvn || 0); j.privBetrag = Math.round(Au.prog.privat || 0);
        j.ausfall = Math.round(Au.prog.ausfall || 0); j.untervermietung = Math.round(Au.prog.untervermietung || 0);
        j.lehre = Math.round(Au.prog.lehre || 0); j.sonstEin = Math.round(Au.prog.sonst_be || 0);
        j.ausgaben = Math.round(Au.P.aus); j.invest = Math.round(Au.P.inv); j.afa = Math.round(Au.P.afa);
        j.kvpv = Math.round(Au.vorsorgeJahr.kvpv); j.pvw = Math.round(Au.vorsorgeJahr.pvw); j.versich = Math.round(Au.vorsorgeJahr.sonstige);
        // KV/PV und PVW: laufender Monatsbeitrag aufs ganze Jahr, für spätere Jahre mit den neuen Rechengrößen
        wiederkehrend().forEach(function (w) {
          if ((w.kat !== 'kvpv' && w.kat !== 'pvw') || !(w.proMonat < 0)) return;
          var jb = -w.proMonat * 12, sk = y0 > cy ? beitragFuerJahr(w.kat, jb, cy, Math.min(y0, RG_LETZTES)) : null;
          j[w.kat] = Math.round(sk !== null ? sk : jb);
        });
        if (pvwPlanAktiv() && y0 > cy) j.pvw = Math.round(pvwPlanJahr(y0));
        j.kist = st(cy).kistA ? 1 : 0;
        szFortschreiben(s5);
        save(); toast('Jahre ab ' + y0 + ' aus der Prognose ' + cy + ' gefüllt und fortgeschrieben'); break;
      }
      case 'datei-neu': dateiVerbinden(true); break;
      case 'datei-oeffnen': dateiVerbinden(false); break;
      case 'datei-erlauben': dateiErneutErlauben(); break;
      case 'datei-trennen': dateiTrennen(); break;
      case 'datei-jetzt': dateiSchreiben().then(function () { toast('Gespeichert'); }); break;
      case 'export-json': sicherungHerunterladen(); render(); break;
      case 'sicherung-teilen': sicherungTeilen(); break;
      case 'sicherung-tage': D.settings.sicherungTage = +a.dataset.v; save(); break;
      case 'import-json': {
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
        inp.onchange = function () {
          var f = inp.files[0]; if (!f) return;
          f.text().then(function (t) {
            var roh = JSON.parse(t); if (!roh || !Array.isArray(roh.buchungen) || !roh.meta) throw new Error('Das ist keine Finanzkompass-Sicherung');
            var neu = migrate(roh);
            if (!confirm('Datensicherung vom ' + new Date(neu.meta.geaendert).toLocaleString('de-DE') + ' mit ' + neu.buchungen.length + ' Buchungen einlesen? Die aktuellen Daten in diesem Browser werden ersetzt.')) return;
            zwischenstandSichern('vor „Wiederherstellen“').then(function () { D = neu; save(); toast('Datensicherung eingelesen · vorheriger Stand liegt unter „Zwischenstände“'); });
          }).catch(function (err) { toast('Einlesen fehlgeschlagen: ' + err.message); });
        };
        inp.click(); break;
      }
      case 'reset': {
        if (!confirm('Wirklich alle Daten in diesem Browser löschen?')) break;
        if (!confirm('Letzte Rückfrage: Auch die Zwischenstände werden gelöscht. Das lässt sich nicht rückgängig machen.')) break;
        localStorage.removeItem(STORE_KEY); D = defaultData(); fileHandle = null; dateiStatus = 'keine'; idbDel('handle'); idbDel('zwischenstaende'); speicherStand++; render(); toast('Daten gelöscht'); break;
      }
    }
  });

  document.addEventListener('pointerdown', function () { ui.gedrueckt = true; }, true);
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function () { setTimeout(function () { ui.gedrueckt = false; if (ui.nachher) { ui.nachher = false; render(); } }, 0); }, true); });
  document.addEventListener('submit', function (e) { if (e.target.dataset.form === 'dauer') { e.preventDefault(); dauerNeu($('#dauer-text', e.target).value); } if (e.target.dataset.form === 'todo') { e.preventDefault(); var f = $('#todo-text', e.target); todoNeu(f.value); } });
  document.addEventListener('keydown', function (e) { if (e.target.id === 'todo-text' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); todoNeu(e.target.value); } });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.dataset.bindleer) { setPath(el.dataset.bindleer, el.value === '' ? '' : nz(el.value)); save(); return; }
    if (el.dataset.todotag) { D.heute.todos.forEach(function (t) { if (t.id === el.dataset.todotag) { t.faellig = el.value; if (el.value) t.q = Heute.quartal(el.value); } }); save(); return; }
    if (el.id === 'jahr') { ui.jahr = +el.value; ui.filter.limit = 200; render(); return; }
    if (el.id === 'sz-wahl') { ui.szId = el.value; render(); return; }
    if (el.dataset.filter) { ui.filter[el.dataset.filter] = el.value; ui.filter.limit = 200; render(); return; }
    if (el.dataset.anp) { anpassenAendern(el.dataset.anp, el.dataset.id, 'an', el.checked); return; }
    if (el.id === 'r-andere') { if (el.value) ritualZuordnen(el.value); return; }
    if (el.id === 'r-regel' || el.id === 'r-alle' || el.dataset.wenn) return;
    if (el.id === 'auswahl-kat' && el.value && ui.auswahl) {
      var gw = buchungenGefiltert().filter(function (b) { return ui.auswahl[b.id]; });
      gw.forEach(function (b) { b.kat = el.value; });
      save(); toast(gw.length + ' Buchungen → ' + katName(el.value)); return;
    }
    if (el.dataset.kat) {
      var b = D.buchungen.filter(function (x) { return x.id === el.dataset.kat; })[0];
      if (!b) return;
      b.kat = el.value; save(); if (b.kat) regelVorschlag(b); return;
    }
    if (el.dataset.sj) {
      var b2 = D.buchungen.filter(function (x) { return x.id === el.dataset.sj; })[0];
      if (!b2) return;
      b2.steuerjahr = +el.value === +b2.datum.slice(0, 4) ? '' : +el.value; save(); return;
    }
    if (el.dataset.bindcheck) { setPath(el.dataset.bindcheck, el.checked); save(); return; }
    if (el.dataset.bindtext) { setPath(el.dataset.bindtext, el.value); save(); return; }
    if (el.dataset.bindpct) { setPath(el.dataset.bindpct, nz(el.value) / 100); save(); return; }
    if (el.dataset.bind) {
      var v = el.type === 'number' ? (el.value === '' ? (el.dataset.bind.indexOf('hochrechnung.manuell') === 0 ? '' : 0) : nz(el.value)) : el.value;
      setPath(el.dataset.bind, v);
      // Kontostände merken sich ihr Datum; Steuer-Tagesgeld und „Zurückgelegt für Steuern“ sind dieselbe Zahl
      if (el.dataset.bind === 'heute.konto.wert') D.heute.konto.am = isoHeute();
      if (el.dataset.bind === 'heute.tagesgeld.wert') { D.heute.tagesgeld.am = isoHeute(); D.ruecklage.betrag = nz(v); }
      if (el.dataset.bind === 'eigenkapital.kapital') D.heute.geldmarktAm = isoHeute();
      if (el.dataset.bind === 'heute.aktien.wert') { D.heute.aktien.am = isoHeute(); if (nz(v) > 0) D.vorsorge.etf.frei.kapital = nz(v); } // dieselbe Zahl wie in der Altersvorsorge
      if (el.dataset.bind === 'ruecklage.betrag') { D.heute.tagesgeld.wert = nz(v); D.heute.tagesgeld.am = isoHeute(); }
      save(); return;
    }
  });
  document.addEventListener('input', function (e) {
    if (e.target.id === 'schaetz') { ui.schaetzTipp = +e.target.value; $('#schaetz-aus').textContent = schaetzWert({ e: e.target.dataset.e }, ui.schaetzTipp); return; }
    if (e.target.dataset && e.target.dataset.wenn) {
      var k = e.target.dataset.wenn; ui.wenn[k] = +e.target.value;
      var o = document.getElementById('wenn-' + k); if (o) o.textContent = wennLabel(k, ui.wenn[k]);
      var erg = $('#wenn-erg'); if (erg) erg.innerHTML = wennErgebnis(auswertung(ui.jahr));
      return;
    }
    if (e.target.id === 'rg-suche') {
      ui.regelSuche = e.target.value; clearTimeout(document.__rgT);
      document.__rgT = setTimeout(function () { var pos = e.target.selectionStart; render(); var f = $('#rg-suche'); if (f) { f.focus(); f.setSelectionRange(pos, pos); } }, 250);
      return;
    }
    if (e.target.id === 'f-suche') {
      ui.filter.suche = e.target.value; ui.filter.limit = 200;
      clearTimeout(document.__suchT);
      document.__suchT = setTimeout(function () {
        var pos = e.target.selectionStart; render();
        var f = $('#f-suche'); if (f) { f.focus(); f.setSelectionRange(pos, pos); }
      }, 250);
    }
  });
  document.addEventListener('toggle', function (e) {
    var d = e.target; if (d && d.dataset && d.dataset.auf) ui.offen[d.dataset.auf] = d.open;
  }, true);
  window.addEventListener('hashchange', function () {
    var t = location.hash.replace('#', '');
    if (VIEWS[t] && t !== ui.tab) { ui.tab = t; render(); }
  });


  // ---------------------------------------------------------------- Zurück-Taste (Android) wie in „Dein Leben“
  // Jedes geöffnete Fenster/Blatt bekommt einen Verlaufseintrag; Zurück schließt es zuerst.
  (function () {
    var dlg = $('#dlg'), zeigen = dlg.showModal.bind(dlg), ignor = 0;
    dlg.showModal = function () { var war = dlg.open; zeigen(); if (!war) history.pushState({ fk: 'blatt' }, '', location.href); };
    dlg.addEventListener('close', function () {
      if (dlg.__perZurueck) { dlg.__perZurueck = false; return; }
      if (history.state && history.state.fk === 'blatt') { ignor++; history.back(); }
    });
    window.addEventListener('popstate', function () {
      if (ignor) { ignor--; return; }
      if (dlg.open) { dlg.__perZurueck = true; dlg.close(); return; }
      var t = location.hash.replace('#', '');
      if (VIEWS[t] && t !== ui.tab) { ui.tab = t; render(); }
    });
  })();
  // ---------------------------------------------------------------- Start
  darstellungAnwenden();
  document.body.classList.add('start'); setTimeout(function () { document.body.classList.remove('start'); }, 2600); // Bilder nur beim Öffnen bewegen
  if (!location.hash.replace('#', '') || ui.tab === 'uebersicht') ui.tab = 'heute';
  history.replaceState({ fk: 'start' }, '', location.pathname + location.search + '#' + ui.tab);
  render();
  if (/[?&]aktion=zuordnen/.test(location.search)) { history.replaceState(null, '', location.pathname + location.hash); setTimeout(ritualStart, 300); }
  if (hatFS) {
    idbGet('handle').then(function (h) {
      if (!h) return;
      fileHandle = h;
      return h.queryPermission({ mode: 'readwrite' }).then(function (p) {
        if (p === 'granted') {
          dateiStatus = 'verbunden';
          return dateiLesen(h).then(function (inhalt) {
            if (inhalt && inhalt.meta && inhalt.meta.geaendert > D.meta.geaendert) {
              D = migrate(inhalt); localStorage.setItem(STORE_KEY, JSON.stringify(D)); toast('Neuere Daten aus der Datei geladen');
            }
          });
        }
        dateiStatus = 'erlaubnis';
      }).then(function () { render(); });
    }).catch(function () {});
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    // Updates zuverlässig übernehmen: beim Zurückkehren in die App nach neuer Version fragen,
    // und sobald der neue Service Worker aktiv ist, neu laden (bei offenem Dialog nur Hinweis).
    var hatteSW = !!navigator.serviceWorker.controller, neuGeladen = false;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}); });
    }).catch(function () {});
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hatteSW) { hatteSW = true; return; }
      if (neuGeladen) return;
      if ($('#dlg').open) { toast('Neue Version verfügbar', 'Neu laden', function () { location.reload(); }); return; }
      neuGeladen = true; location.reload();
    });
  }
  // Test-Haken (nur für automatisierte Prüfung)
  window.__fk = { auswertung: auswertung, parseBetrag: parseBetrag, parseDatum: parseDatum, splitCSV: splitCSV, szRechne: szRechne, data: function () { return D; }, wiederkehrend: wiederkehrend, abweichungen: abweichungen, steuerLage: steuerLage, kontoLage: kontoLage, neu: function () { speicherStand++; } };
})();
