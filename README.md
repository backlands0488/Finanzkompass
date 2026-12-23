# Finanzkompass – Ausbaustufe 1

Einnahmen, Ausgaben, Gewinn und Steuer der Praxis. Läuft als installierbare Web-App (PWA) auf Handy und Notebook, offline, alle Daten nur lokal.

## Einrichten auf GitHub Pages (einmalig)

1. Auf github.com ein neues Repository anlegen, z. B. `finanzkompass` (öffentlich – es enthält nur Programmcode, keine Daten).
2. „Add file“ → „Upload files“ → alle Dateien und den Ordner `icons` aus diesem Paket hochladen → „Commit changes“.
3. Im Repository: Settings → Pages → „Deploy from a branch“, Branch `main`, Ordner `/ (root)` → Save.
4. Nach etwa einer Minute ist die App erreichbar unter `https://<dein-github-name>.github.io/finanzkompass/`.

## Installieren

- Wichtig: Chrome-Menü ⋮ → **„App installieren“** wählen, nicht „Verknüpfung erstellen“ (die öffnet nur einen Browser-Tab). Danach über das App-Symbol starten. Langes Drücken auf das Symbol bietet Kurzbefehle (Zuordnen, Buchungen, Steuer).
- Meldet Chrome „bereits installiert“, die App startet aber nicht: in den Android-Einstellungen unter Apps „Finanzkompass“ deinstallieren und neu installieren (vorher Datensicherung herunterladen).

- **Handy (Chrome):** Adresse öffnen → Menü ⋮ → „Zum Startbildschirm hinzufügen“ bzw. „App installieren“.
- **Notebook (Chrome/Edge):** Adresse öffnen → Installieren-Symbol in der Adressleiste. Danach unter **Einstellungen → Daten und Sicherung → Datendatei anlegen** eine JSON-Datei wählen, gern in einem Sync-Ordner. Jede Änderung wird dort automatisch gespeichert. Nach einem Browser-Neustart einmal „Zugriff erlauben“ klicken.

## Abgleich Handy ↔ Notebook

- Notebook → Handy: die Datendatei aufs Handy bringen und dort **Einstellungen → Sicherung einlesen**.
- Handy → Notebook: auf dem Handy **Sicherung herunterladen**, auf dem Notebook **Einstellungen → Andere Datei öffnen** und diese Datei wählen.
- Einlesen ersetzt immer den kompletten Stand; zuletzt bearbeitetes Gerät gewinnt.

## Erste Schritte

1. **Import:** Kontoumsätze der apoBank als Excel (.xlsx) oder CSV exportieren → Buchungen → Excel/CSV importieren. Spalten einmal zuordnen; die Zuordnung wird gespeichert. Doppelte Buchungen werden beim erneuten Import erkannt.
   - Optional kann die Datei die Spalten **Kategorie** (Name oder Kürzel, z. B. „KVN-Honorar“ oder `kvn`), **Steuerjahr** und **Aufteilung** (z. B. „Kirchensteuer: 520“ – teilt die Buchung in zwei) enthalten. Bereits importierte Buchungen ohne Kategorie werden dabei ergänzt; auf Wunsch lernt die App daraus Regeln für künftige Importe.
   - Löschen in größerem Umfang: unter Buchungen „Angezeigte löschen“ (aktuelle Filterauswahl) oder unter Daten „Alle Buchungen löschen“.
2. **Kategorien:** direkt in der Liste wählen. Die App bietet an, daraus eine Regel zu machen; künftige Importe werden dann automatisch zugeordnet.
3. **Steuer:** Anstellung Jan–März 2026 (Lohnsteuerbescheinigung) und Jahressummen des Vorauszahlungsbescheids eintragen. Steuerbuchungen, die ein anderes Jahr betreffen (z. B. Nachzahlung 2025), dort umstellen.
4. **KVN:** Honorarbescheide je Quartal eintragen (brutto, Verwaltungskosten).
5. **Planung:** Hochrechnungsmethode wählen; Szenarien über „Aus Prognose füllen und fortschreiben“ anlegen und je Jahr anpassen.

## Bedienung

- **Leiste:** drei Hauptseiten – Heute · Buchungen · Planen. Alle weiteren Bereiche liegen unter „Planen“; Reihenfolge und Sichtbarkeit dort über „Bereiche ordnen“ oder ⚙ Einstellungen.
- **Übersicht:** Karten – Was bleibt mir?, Steuerrücklage, Kurs, Demnächst (Steuertermine nach § 37 EStG mit offenem Rest laut Bescheid; erwartete Zahlungen der nächsten 5 Wochen aus regelmäßigen Buchungen – Partner werden auch bei abweichender Schreibweise erkannt, KVN getrennt nach Abschlag/Abschlag plus/Restzahlung/TI-Pauschale), Zuordnen, Monatsrückblick, Woher/Wohin, Fixkosten (automatisch erkannte wiederkehrende Zahlungen), Was wäre, wenn …, Details. Über „Übersicht anpassen“ verschieben und ausblenden.
- **Steuer, KVN, Planung:** Ergebnis oben, Eingaben in aufklappbaren Gruppen mit Zusammenfassung; Erklärungen hinter „i“. Szenarien werden Jahr für Jahr bearbeitet.

## Darstellung, Bedienung, Sicherung

- **Darstellung** (⚙ → Darstellung): Farbschema Automatisch, Hell, Gedimmt oder Dunkel; sechs ruhige Akzentfarben. Formensprache wie „Dein Leben“.
- **Wischen** zwischen Heute, Buchungen und Planen (Handy). Die Startseite ist „Heute“.
- **Zurück-Taste** schließt zuerst Blätter und Fenster, dann Unterseiten (Einstellungen), erst danach die App.
- **Sicherung** (⚙ → Sicherung und Daten): automatisch alle 1/3/7/14/30 Tage als Download (beim nächsten Tippen, wenn fällig), „Teilen“ über das Android-Teilen-Menü, Wiederherstellen aus einer Sicherungsdatei.

## Rechenstand

Tarif § 32a EStG 2026, Soli-Freigrenze 20.350 €, Höchstbetrag Altersvorsorge 30.826 €, sonstige Vorsorge 2.800 €/1.900 €, Arbeitnehmer-Pauschbetrag 1.230 €, Sonderausgaben-Pauschbetrag 36 €. Folgejahre: Tarif mit der eingestellten Inflationsrate fortgeschrieben. Orientierungsrechnung, keine Steuerberatung.

## Dateien

`index.html`, `styles.css`, `app.js` (Oberfläche und Auswertung), `steuer.js` (Steuer-Engine), `vorsorge.js` (Altersvorsorge und Eigenkapital), `heute.js` (Abweichungen, Steuer-Vorschau, To-dos), `sw.js` (Offline-Betrieb), `manifest.webmanifest`, `icons/`.

## Neu in 1.12.0
- **Datenschutz:** Zahlungen von Patient·innen (Ausfallhonorar, Privat/Selbstzahler, Zahlungen auf eigene Rechnungen „Rechnung JJJJ-NNN“) werden beim Import und nachträglich pseudonymisiert (Name, IBAN, Zweck). Regeln mit diesen Namen werden entfernt. Abschaltbar unter Einstellungen → Datenschutz.
- **Rechengrößen 2027:** BBG KV 76.500 €, RV 106.200 € (SV-Rechengrößenverordnung 2027). PVW-Regelbeitrag und KV/PV-Höchstbeitrag werden in „Demnächst“ und in der Planung für 2027 hochgerechnet; Höchstbetrag Altersvorsorge 2027 voraussichtlich 32.308 €.
- **Fahrtkosten:** Rechner für Wege Wohnung–Praxis (0,38 €/km ab dem 1. km, ab 2026) und Dienstreisen (0,30 €/km + 14 € Verpflegung über 8 Std.).
- **Anlagegüter:** Art „Computer/Software: sofort“ (Abschreibung im Kaufjahr) und „Nicht abschreibbar“ (z. B. reiner Kassensitz).
- **Zwischenstände:** Vor dem Ersetzen von Daten (Wiederherstellen, Datendatei, Alle Buchungen löschen) merkt sich die App die letzten 5 Stände.
- **§ 11 EStG:** „Abschlag Dezember JJJJ“ im Januar (bis 10.1.) erhält beim Import automatisch das Vorjahr als Steuerjahr; Hinweis bei abweichendem Steuerjahr außerhalb 22.12.–10.1.
- **Umsatzsteuer:** Zähler für Lehre/Supervision und sonstige Einnahmen gegen die Kleinunternehmergrenze (25.000 €).
- **Prüffälle:** `node tests/steuer.test.js` prüft Tarif 2026, Soli, Abgeltungsteuer und Parameter.

## Stufe 2 – Altersvorsorge (ab 1.13.0)
- Neuer Bereich **Altersvorsorge** (in der Leiste unter „Mehr“, per „Leiste anpassen“ verschiebbar).
- Rechnet Versorgungswerk (PVW-Satzung § 29: Rentenbausteine nach Leistungstabelle 4, Generationenfaktor, ÜF1, Aufschubzuschläge nach Tabelle 3a), gesetzliche Rente (Entgeltpunkte × Rentenwert, Anpassung, Zuschlag nach 67) und VBL (Versorgungspunkte × 4 €) zusammen.
- Netto nach Kranken-/Pflegeversicherung (KVdR, freiwillig gesetzlich oder privat) und Einkommensteuer (Besteuerungsanteil nach Rentenbeginn), standardmäßig in heutiger Kaufkraft, umschaltbar auf nominal.
- Rentenbeginn des Versorgungswerks 62–70 wählbar; „Je 1.000 € Mehrzahlung“ zeigt den Effekt freiwilliger PVW-Zahlungen.
- Persönliche Werte nur lokal; Übernahme per Excel mit den Spalten „Angabe“ und „Wert“.
- Rechenkern `vorsorge.js`, Prüffälle: `node tests/vorsorge.test.js`.
- **Depots (ab 1.14.0):** Altersvorsorgedepot (Altersvorsorgereformgesetz, ab 2027: Zulage 50 %/25 % bis 1.800 € Eigenbeitrag, Sonderausgabenabzug mit Günstigerprüfung, Auszahlplan ab 65 bis Endalter, voll steuerpflichtig) und freies Aktien-ETF-Depot (Vorabpauschale, Teilfreistellung, Sparerpauschbetrag, Abgeltungsteuer auf den Gewinnanteil der Entnahmen). Beide fließen in „Was bleibt dir im Alter?“ ein; die Steuererstattung kann ins freie Depot fließen.

## Stufe 2 – Eigenkapital (ab 1.15.0)
- Neuer Bereich **Eigenkapital**: Ziel aus Kaufpreis (heute), Preissteigerung, Kaufnebenkosten (Grunderwerbsteuer Niedersachsen 5 %, Notar/Grundbuch, Makler) und gewünschtem Eigenkapital-Anteil.
- Geldmarkt-ETF bis zum Kaufjahr mit Steuer auf die Erträge (keine Teilfreistellung, Sparerpauschbetrag wird vor dem Kauf zuerst hier genutzt), Notgroschen bleibt liegen, weiteres Eigenkapital (z. B. Partnerin) zählt mit.
- Zeigt Fortschritt, fehlenden Betrag, nötige Sparrate, Jahr der Zielerreichung, Kaufjahr-Auswahl sowie Darlehen, Beleihungsauslauf und Monatsrate.

## Stufe 3 – Gesamtsicht (ab 1.16.0)
- Neuer Bereich **Gesamtsicht**: Was im Monat nach Praxiskosten, Steuer und Pflichtvorsorge verfügbar ist (Planung des Folgejahres oder Prognose des laufenden Jahres), aufgeteilt auf Lebensbedarf, Aktien-ETF, Altersvorsorgedepot, Geldmarkt-ETF und Mehrzahlung ins Versorgungswerk – mit „noch frei“ bzw. „überplant“.
- **Wohin mit dem nächsten Euro?**: Je 100 € Netto-Aufwand im Monat das zusätzliche Netto im Alter für Aktien-ETF, Altersvorsorgedepot (inkl. Zulage und Erstattung) und Versorgungswerk (inkl. Steuerersparnis zum Grenzsteuersatz) sowie das zusätzliche Eigenkapital im Kaufjahr.
- **Vermögen bis zur Rente**: Verlauf der Depots in heutigem Geld.


## 1.17.0 – Versorgungswerk nach der Satzung 2027
- Beitragsplan statt eines festen Beitragsquotienten: ermäßigter Beitrag (1/10–4/10) nur in den ersten drei Jahren der Selbstständigkeit (§ 25 Abs. 1 Nr. 1), optional zwei Jahre länger nach der Übergangsregel § 25 Abs. 5 (Antrag bis 31.03.2027), danach mindestens der Regelpflichtbeitrag 5/10 (§ 24).
- Ab der Regelaltersgrenze bis zum Rentenbeginn: weiterzahlen, ermäßigt (§ 25 Abs. 1 Nr. 10) oder ruhen (§ 29 Abs. 1 Nr. 4).
- Rentenbausteine monatsgenau: Beitragsquotient je Kalenderjahr aus den Monatsfaktoren, Beiträge bis zum Monat vor Rentenbeginn (§ 36).
- Planung und „Demnächst“ übernehmen den Beitrag aus dem Beitragsplan (z. B. Sprung auf 5/10 nach dem Ende der Ermäßigung).
- Neue Angaben im Import „Angabe | Wert“: „Selbstständig seit“, „Verlängerung“, „Faktor danach“.

## 1.18.0 – Abgleich mit der PVW-Anwartschaftsbescheinigung
- Neues Feld „Hochrechnung zum 62. laut Bescheinigung“ (Spalte ohne zukünftige Überschussfaktoren): Die App rechnet daraus den Überschussfaktor ÜF1 zurück, statt ihn von Hand einzutragen.
- Hinweis auf die Höchstgrenze freiwilliger Mehrzahlungen (1,5-facher Jahres-Höchstbeitrag, § 26 Abs. 2) und den Zahlungseingang bis 31.12.
- Import „Angabe | Wert“ erkennt zusätzlich „Hochrechnung“.

## 1.19.0 – Lebensplan, Monatsrest und Einmalzahlungen
- **Gesamtsicht → „Was im Monat bleibt – und wann es sich ändert“:** Ereignisse mit Monat und Mehrkosten (z. B. Kinder, größere Wohnung; negativ = es wird frei). Die App zeigt den Monatsrest für jede Phase – nach Lebensbedarf, Aktien-ETF mit jährlicher Steigerung, Altersvorsorgedepot und dem höheren Versorgungswerk-Beitrag laut Beitragsplan (netto nach Steuerersparnis) – und warnt, wenn er negativ wird.
- **Verfügbar – eigener Wert:** optional ein fester Monatsbetrag (z. B. aus dem Finanzbericht) statt Planung oder Prognose.
- **Eigenkapital:** Sparrate wahlweise „fester Betrag“ oder „Monatsrest aus der Gesamtsicht“; Einmalzahlungen mit Monat (z. B. Auszahlung des Bausparvertrags). „Notreserve“ bleibt auch nach dem Kauf liegen.
- Rechenkern: `Vorsorge.eigenkapital` nimmt optional Monatsraten (`raten`) und Einmalzahlungen (`einmal`) entgegen; Prüffälle in `tests/vorsorge.test.js`.

## 2.0.0 – Heute · Buchungen · Planen
- **Neue Startseite „Heute“** mit fünf Antworten: Einnahmen und Ausgaben des letzten vollen Monats gegen den Durchschnitt (Praxis, Steuer, Vorsorge getrennt), Abweichungen, Steuerrücklage, Eigenkapital im Quartal, To-dos. Einzelheiten öffnen sich als Blatt.
- **Abweichungen:** erwartete Zahlung fehlt, Betrag weicht ab (Standard: ab 25 % und 50 €), neuer Empfänger ab 200 €, unbekannte Einzahlung, teurer Monat. „Passt“ hakt sie ab; Schwellen unter Einstellungen → Heute-Seite. Restzahlungen der KV und Honorare einzelner Personen werden nicht auf den Betrag geprüft.
- **Steuer:** Tagesgeld und Monatsrate gegen die Vorauszahlungen der nächsten zwölf Monate und die erwartete Nachzahlung (Schätzung oder eigener Wert).
- **Eigenkapital:** ab dem 15. des ersten Quartalsmonats Kontostand minus Puffer; davor der Plan aus dem Monatsrest. Eine eingetragene Umbuchung erhöht den Geldmarkt-ETF.
- **To-dos:** automatisch (Umbuchung, Vorauszahlung, KV-Bescheid, geplante Einmalzahlungen) und eigene, auch mehrere Zeilen auf einmal und mit Datum am Anfang („31.03. Antrag abschicken“).
- **Quartalsrückblick** in fünf Karten, Meilensteine, Bilder, die sich füllen (Glas, Haus). Bewegungen entfallen, wenn das Gerät weniger Bewegung wünscht.
- **Ruhigere Bereiche:** KVN-Quartale eingeklappt; Altersvorsorge und Eigenkapital zeigen Ergebnis und Angaben in einer Karte; Formulare der Gesamtsicht hinter „ändern“; leere Planung ohne Null-Diagramm.
- **Behoben:** Der Sparhinweis unter „Steuer“ berücksichtigt jetzt die eingetragene Rücklage.
- Rechenkern `heute.js`, Prüffälle: `node tests/heute.test.js` (nur erfundene Daten).

## 2.1.0 – Daueraufträge
- **Hinterlegen:** je Zeile Datum der nächsten Ausführung, Name und Betrag, optional eine geplante Änderung („07.02. Gehalt 1.000 €, ab 07.05. 1.200 €“). Kontonummern und Vertragsnummern werden nicht erfasst.
- **Heute → „Als Nächstes“:** die nächsten drei Ausführungen und der tiefste voraussichtliche Kontostand der nächsten 40 Tage. Das Blatt dahinter zeigt den Verlauf und alle Bewegungen (Daueraufträge fest, übrige aus früheren Buchungen geschätzt; ohne KV-Restzahlung, Patientenhonorare, Steuer-Vorauszahlung und Umbuchung).
- **Abgleich beim Import:** Meldung, wenn eine Ausführung fehlt oder der Betrag nicht stimmt (Fenster: 2 Tage vor bis 6 Tage nach dem Termin). Genau passende Buchungen übernehmen die Kategorie des Dauerauftrags.
- **Geplante Änderungen** erscheinen rechtzeitig als To-do.

## 2.2.0 – Erkannte Abbuchungen
- Lastschriften mit mindestens drei gleichmäßigen Buchungen (monatlich, viertel- oder halbjährlich, jährlich) stehen im Blatt „Geschäftskonto“ neben den Daueraufträgen: Betrag, nächster Termin, letzte Abbuchungen. Hinterlegte Daueraufträge haben Vorrang.
- Gekündigte lassen sich aus der Vorschau nehmen und wieder einplanen.
- „Als Nächstes“ zeigt Abgänge ab 100 € einzeln und fasst kleinere zusammen.

## 2.3.0 – Meilensteine selbst eintragen
- Die App vergibt keine Meilensteine mehr. Sie schlägt welche vor (Geldmarkt-ETF, Aktien-ETF, Quartal, Steuer, Immobilie); erreicht ist einer erst mit eigenem Datum und, wenn es passt, Betrag. Eigene Meilensteine sind möglich, Vorschläge lassen sich ausblenden. Früher automatisch vergebene werden entfernt.
- Fortschrittsbalken und Haus richten sich nach dem selbst eingetragenen Stand (Geldmarkt-ETF, Aktien-ETF), nicht nach Planwerten.

## 2.4.0 – Farbe, Kompass und eine gründliche Prüfung
**Neu**
- Jeder Bereich hat seine Farbe (Konto blau, Praxis ocker, Steuer violett, Vorsorge türkis, Haus ziegelrot, To-dos rosa, Einnahmen grün). Praxis, Steuer und Vorsorge sind auf Farbfehlsichtigkeit geprüft; Farbe steht nie ohne Wort oder Zeichen. Umschaltbar auf „Dezent“.
- Kompass auf der Startseite: Fünf Bereiche auf einen Blick, die Nadel zeigt auf das Wichtigste. Antippen zeigt Wissenswertes aus den eigenen Zahlen.
- Schätzfrage, Haus mit Garten (Jahreszeiten, Baum wächst mit jeder Umbuchung), To-dos als Weg, Meilensteine als Sammlung. Bewusst ohne Punkte und Serien.
- Buchungen nach Tagen gruppiert, mit Symbol je Gruppe.

**Behoben**
- Prognose zu Jahresbeginn: Vorjahr und zuletzt gezahlte Pflichtbeiträge fließen ein (vorher 0 € oder stark verzerrt). Anschaffungen werden nicht mehr hochgerechnet.
- Steuer 2027 mit dem geltenden Tarif statt mit pauschal angehobenen Grenzen; Fortschreibung erst ab 2028.
- Einlesen prüft, ob es wirklich eine Finanzkompass-Sicherung ist. „Alle Daten löschen“ entfernt auch die Zwischenstände.
- „Alles im Lot“ erscheint nicht mehr, wenn das Konto ins Minus liefe oder die Umsätze veraltet sind.

