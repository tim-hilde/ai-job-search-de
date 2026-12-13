# Suchbegriffe für den Job-Scraper

<!-- SETUP: Passe diese Suchbegriffe an deine Fähigkeiten, Zielrollen und deinen Ort an.
     /setup Schritt 9 ersetzt die Platzhalter in eckigen Klammern. Die HTML-Kommentare hinter den Platzhaltern
     zeigen deutsche Beispielwerte; sie sind keine Vorgabe.

     Beispiele nach Tätigkeitsfeld (Geistes- und Kulturwissenschaften):
     - Kulturmanagement und Projektleitung: Kulturmanager, Projektleitung Kultur, Referent Kultur
     - Wissenschaft: wissenschaftlicher Mitarbeiter, Postdoc, Koordination Forschung
     - Museum, Archiv und Bibliothek: Kurator, wissenschaftliches Volontariat, Archivar
     - Kommunikation, Redaktion und Lektorat: Redakteur, Lektor, Referent Öffentlichkeitsarbeit
     - Kulturvermittlung und Bildung: Kulturvermittler, Museumspädagogik, Bildungsreferent -->

## Installed portal CLIs (primary for `/scrape`)

`/scrape` findet jedes Portal-Skill unter `.agents/skills/*/SKILL.md` und führt zuerst dessen CLI aus. Für den deutschen Markt liegen vier bei: `stepstone-search`, `kultweet-search`, `gesinesjobtipps-search` und `linkedin-search`. Alle vier sind mit `enabled: false` ausgeliefert; lies im jeweiligen `SKILL.md` den Abschnitt "Personal use only" und setze `enabled: true`, um sie zu nutzen. Weitere Portale baust du mit `/add-portal`. Für diese CLIs brauchst du **keine** passende `site:`-Zeile weiter unten.

Die `site:`-Vorlagen in dieser Datei sind der **WebSearch-Fallback**: für Portale ohne CLI (Indeed), für Karriereseiten einzelner Arbeitgeber und für den Fall, dass eine CLI ausfällt.

**Language scope:** Schreibe jede Suchkategorie in jeder Sprache aus der Languages-Tabelle deiner CLAUDE.md (meist 1-2, manchmal mehr). Eine Stelle, die als Einstellungsvoraussetzung eine Sprache verlangt, die du *nicht* angegeben hast, wird vor dem Scoring ausgeschlossen; eine Stelle, die ein *höheres Niveau* verlangt als angegeben in einer Sprache, die du *sehr wohl* nutzt, wird für deine eigene Einschätzung markiert, nicht ausgeschlossen. Maßgeblich ist das Language Gate in `04-job-evaluation.md`, die einzige Quelle für diese Regel. Übersetze die Schlüsselwörter jeder Kategorie sinngemäß statt Wort für Wort (z. B. "Exhibition Curator" -> "Ausstellungskurator"), wenn du in mehr als einer Sprache arbeitest.

**Sprache der Begriffe:** Die Portale sind deutschsprachig, also stehen die Suchbegriffe auf Deutsch. Suche mit der Grundform bzw. dem Wortstamm der Berufsbezeichnung (`Kurator`, `Referent`, `wissenschaftlicher Mitarbeiter`), ohne Genusendung. Die Portale führen Anzeigen meist mit der Grundform und dem Zusatz "(m/w/d)" im Titel und finden sie darunter. Schreibweisen mit Doppelpunkt, Schrägstrich oder Stern (`Kurator:in`, `Referent/in`, `Referent*in`) sind als Suchbegriffe nicht belegt und können Treffer verlieren, weil die Titel auf kultweet und anderswo gemischt geschrieben sind. Führe nie mehrere Begriffe in einer Zeile auf.

## Search Sites

CLI-Portale (primär, über `/scrape` Schritt 1b):
- **stepstone.de** - Stellenbörse mit dem größten allgemeinen Angebot in Deutschland; CLI `stepstone-search`. Der Begriff wird zum URL-Pfad, daher kein Quoting und kein `OR`; `--location` nimmt eine Stadt (z. B. [YOUR_CITY]).
- **kultweet.de** - Stellenbörse für Kultur, Museen, Wissenschaft und Bildung; CLI `kultweet-search`. `--location` nimmt ein Bundesland oder `remote`, keine Stadt (Quoting ist ungeprüft).
- **gesinesjobtipps.de** - Gesines Jobtipps, handverlesene Stellen aus Bildung, Kultur und NGOs, nur für Berlin und Umgebung, Halle-Leipzig und ortsunabhängig; CLI `gesinesjobtipps-search`. Rufe sie pro Lauf **einmal ohne `--query` und ohne `--limit`** auf (Ausnahme von "ein Begriff pro Aufruf" und "~20 pro Aufruf": die Einträge haben keinen Anzeigentext, Stichwörter finden kaum etwas), mit `--jobage 14` und `--region` aus deinem Ort plus `remote`: Berlin und Brandenburg -> `berlin-und-umgebung,remote`, Halle, Leipzig und Umland -> `halle-leipzig,remote`, sonst nur `remote`. Suchst du weder in diesen Regionen noch ortsunabhängig, überspringe das Portal.
- **linkedin.com/jobs** - LinkedIn-Stellenangebote (Filter: [YOUR_COUNTRY] / [YOUR_CITY]); CLI `linkedin-search`. `--location` nimmt einen Ortsstring wie "Berlin, Germany".

WebSearch (kein CLI):
- **de.indeed.com** - Indeed Deutschland, nur über `site:`-Suche. Als Ersatz für StepStone gilt `site:stepstone.de`, falls dessen CLI scheitert.
- **[YOUR_JOB_BOARD]** - <!-- z. B. interamt.de (öffentlicher Dienst), academics.de (Wissenschaft), kulturmanagement.net --> ein weiteres Portal deines Markts (optional)
- **[YOUR_INDUSTRY_JOB_BOARD]** - <!-- z. B. academics.de, kulturmanagement.net, museumsjobs.de --> eine Fachbörse für dein Feld (optional)
- **[YOUR_ADDITIONAL_JOB_BOARD]** - <!-- z. B. interamt.de, service.bund.de, stellenmarkt.de --> eine weitere größere Börse (optional)

Sekundär (Karriereseiten über Google):
- Direkte Google-Suchen mit `site:`-Filtern für bekannte Zielarbeitgeber (Museen, Stiftungen, Hochschulen, Verlage, Kulturämter)

## Query Categories

Die Anfragen sind nach Priorität gruppiert. Schreibe **jede Kategorie in jeder Sprache aus deiner Languages-Tabelle** (siehe Language scope oben). Kombiniere jede Anfrage mit deinen Ortsangaben (Stadt, Region oder Metropolregion), soweit die Seite das unterstützt.

Jede Priorität hat zwei Arten von Blöcken. **Plain terms**-Blöcke verarbeiten die Portal-CLIs: ein Begriff pro Zeile, ein CLI-Aufruf pro Begriff, kein `OR`, kein `site:`-Präfix und kein Ort (den trägt das Ortsflag der CLI, bzw. die Stadt in `--query`, wo das SKILL.md des Portals es so vorsieht). Setze eine mehrwortige Wendung nur dann in Anführungszeichen, wenn die `Query syntax:`-Zeile des Portals sagt, dass Quoting berücksichtigt wird. **WebSearch-only**-Blöcke sind Google-Syntax (`site:`, Anführungszeichen, `OR`) für den Fallback-Pfad und gehen nie an eine CLI.

**Nach Tätigkeit ordnen, nicht nach Berufsbezeichnung.** Dieselbe Arbeit trägt je nach Haus und Branche verschiedene Titel (die Stelle als Ausstellungskurator heißt anderswo "Projektmitarbeiter Ausstellung" oder "wissenschaftlicher Volontär"). Benenne jede Prioritätskategorie nach der Tätigkeit, die sie abdeckt, und führe mehrere plausible Stellentitel als Varianten auf, statt eine ganze Prioritätsstufe auf einen einzigen Titel zu setzen.

### Priority 1: [YOUR_PRIMARY_ROLE_TYPE]
<!-- z. B. Kulturmanagement und Projektleitung -->

Diese Rollen entsprechen deiner stärksten und wichtigsten Berufsrichtung.

#### Plain terms (portal CLIs)

```
[YOUR_PRIMARY_JOB_TITLE_1]
[YOUR_PRIMARY_JOB_TITLE_2]
[YOUR_KEY_SKILL]
```
<!-- Beispiel: Kulturmanager | Projektleitung Kultur | Referent Kultur oder Drittmittelakquise -->

#### WebSearch-only (`site:` fallback)

```
site:de.indeed.com "[YOUR_PRIMARY_JOB_TITLE_1]" [YOUR_CITY]
site:de.indeed.com "[YOUR_PRIMARY_JOB_TITLE_2]" [YOUR_CITY]
site:de.indeed.com "[YOUR_KEY_SKILL]" [YOUR_CITY]
site:stepstone.de "[YOUR_PRIMARY_JOB_TITLE_1]" [YOUR_CITY]
site:linkedin.com/jobs "[YOUR_PRIMARY_JOB_TITLE_1]" [YOUR_COUNTRY]
site:[YOUR_JOB_BOARD] "[YOUR_PRIMARY_JOB_TITLE_1]" [YOUR_CITY]
```
<!-- optional: weitere Jobbörse aus /setup, z. B. interamt.de; Zeile löschen, wenn keine -->

### Priority 2: [YOUR_DOMAIN_EXPERTISE]
<!-- z. B. Museum, Archiv und Bibliothek -->

Diese Rollen entsprechen deiner fachlichen Expertise.

#### Plain terms (portal CLIs)

```
[YOUR_DOMAIN_KEYWORD_1]
[YOUR_DOMAIN_KEYWORD_2]
```
<!-- Beispiel: Kurator | wissenschaftliches Volontariat oder Archivar -->

#### WebSearch-only (`site:` fallback)

```
site:de.indeed.com [YOUR_DOMAIN_KEYWORD_1] [YOUR_CITY] OR [YOUR_REGION]
site:de.indeed.com [YOUR_DOMAIN_KEYWORD_2] [YOUR_COUNTRY]
site:stepstone.de [YOUR_DOMAIN_KEYWORD_1] [YOUR_CITY]
site:linkedin.com/jobs [YOUR_DOMAIN_KEYWORD_1] [YOUR_CITY] [YOUR_COUNTRY]
site:[YOUR_JOB_BOARD] [YOUR_DOMAIN_KEYWORD_1] [YOUR_CITY] OR [YOUR_REGION]
```
<!-- optional: weitere Jobbörse aus /setup, z. B. interamt.de; Zeile löschen, wenn keine -->

### Priority 3: [YOUR_ADJACENT_ROLE_TYPE]
<!-- z. B. Kommunikation, Redaktion und Lektorat, oder Wissenschaft, oder Kulturvermittlung und Bildung -->

Angrenzende Rollen, in die du wechseln könntest.

#### Plain terms (portal CLIs)

```
[YOUR_ADJACENT_TITLE_1]
[YOUR_ADJACENT_TITLE_2]
```
<!-- Beispiel: Redakteur oder wissenschaftlicher Mitarbeiter oder Kulturvermittler | Lektor oder Postdoc oder Museumspädagogik; weitere Titel: Referent Öffentlichkeitsarbeit, Koordination Forschung, Bildungsreferent -->

#### WebSearch-only (`site:` fallback)

```
site:de.indeed.com "[YOUR_ADJACENT_TITLE_1]" [YOUR_KEY_SKILL] [YOUR_CITY]
site:de.indeed.com "[YOUR_ADJACENT_TITLE_2]" [YOUR_KEY_SKILL] [YOUR_CITY]
site:[YOUR_JOB_BOARD] "[YOUR_ADJACENT_TITLE_1]" [YOUR_KEY_SKILL] [YOUR_CITY]
```
<!-- optional: weitere Jobbörse aus /setup, z. B. interamt.de; Zeile löschen, wenn keine -->

### Priority 4: Broader Technical / Consulting
<!-- Deutsch: breites Netz für Kultur, Forschung und Bildung -->

Weiteres Netz für allgemeine Stellen in Kultur, Wissenschaft und Bildung.

#### Plain terms (portal CLIs)

```
Projektkoordination
Wissenschaftsmanagement
[YOUR_KEY_SKILL]
```
<!-- Beispiel für das Schlüsselthema: Öffentlichkeitsarbeit, Fundraising oder Kulturvermittlung -->

#### WebSearch-only (`site:` fallback)

```
site:de.indeed.com Projektkoordination Kultur [YOUR_CITY]
site:de.indeed.com "Wissenschaftsmanagement" [YOUR_CITY]
site:stepstone.de "[YOUR_KEY_SKILL]" [YOUR_CITY]
site:linkedin.com/jobs "[YOUR_KEY_SKILL]" [YOUR_CITY]
site:de.indeed.com "[YOUR_KEY_SKILL]" [YOUR_DOMAIN] [YOUR_CITY]
site:[YOUR_JOB_BOARD] "[YOUR_KEY_SKILL]" [YOUR_CITY]
```
<!-- optional: weitere Jobbörse aus /setup, z. B. interamt.de; Zeile löschen, wenn keine -->
<!-- Beispiel für das Fachgebiet: Kultur, Museum, Hochschule -->

## Location Filter

Prüfe bei der Auswertung, ob der Stellenort in vertretbarer Pendelentfernung von deinem Wohnort liegt. Lege die akzeptablen Gebiete fest:
- [YOUR_CITY] und Umgebung <!-- z. B. Leipzig -->
- [ACCEPTABLE_AREA_1] <!-- z. B. Halle (Saale), ca. 30 Min. mit der S-Bahn -->
- [ACCEPTABLE_AREA_2] <!-- z. B. Jena oder Weimar -->
- [BORDERLINE_AREA] (Grenzfall, ca. X Min. mit dem ÖPNV) <!-- z. B. Dresden, nur bei Homeoffice-Anteil -->
- [TOO_FAR_AREA] (zu weit) <!-- z. B. München -->

Bei Bundesland-Portalen (kultweet): Die CLI filtert nach Bundesland, nicht nach Stadt. Gib das Bundesland deines Orts an und prüfe den Stellenort danach selbst gegen diese Liste.

Bei gesinesjobtipps ist der Ort nur die Region ("Berlin und Umgebung"); prüfe den genauen Ort in der Anzeige gegen diese Liste.

## Language Filter

Deine Arbeitssprachen und Niveaus stehen in der Languages-Tabelle der CLAUDE.md. Wende beim Filtern der gescrapten Ergebnisse das Language Gate aus `04-job-evaluation.md` an: Eine Stelle, die eine Sprache verlangt, die du gar nicht angegeben hast, wird ausgeschlossen; eine Stelle, die ein höheres Niveau verlangt als angegeben in einer Sprache, die du nutzt, wird nicht ausgeschlossen, sondern deutlich markiert (siehe Schritt 3 "Quick Fit Assessment" in `job-scraper/SKILL.md`, wie die Markierung in der `/scrape`-Ausgabe erscheint). Stellen, die lediglich in einer Sprache *geschrieben* sind, die du nicht nutzt, die die Sprache aber nicht für die Tätigkeit verlangen, sind in Ordnung.

## Date Filter

Nimm nur Stellen auf, die in den letzten 14 Tagen veröffentlicht wurden, passend zu `/scrape` Schritt 1b.3: nutze einen unterstützten Aktualitätsfilter oder filtere die zurückgegebenen Veröffentlichungsdaten clientseitig. Eine Bewerbungsfrist in der Zukunft hebt dieses Entdeckungsfenster nicht auf; Fristablauf und Dringlichkeit behandelt `/rank` nach der Entdeckung getrennt. Lässt sich das Veröffentlichungsdatum nicht bestimmen, nimm die Stelle auf und markiere sie als "date unknown". kultweet-Ergebnisse tragen immer `date: null` und bleiben nach dieser Regel als "date unknown" erhalten; `--jobage` bis 2 bzw. bis 7 setzt dort den eigenen Zeitraum-Filter des Portals, größere Werte filtern nichts.

## Adapting Queries

Nennt die Nutzer:in einen Schwerpunkt, wähle Suchbegriffe aus der passenden Kategorie und erzeuge zusätzlich 2-3 eigene Begriffe zu diesem Schwerpunkt. Zum Beispiel:
- "/scrape [focus_area]" -> Begriffe der passenden Kategorie + eigene Begriffe zum Schwerpunkt
