---
name: inbox-cleanup
description: Startet einen Aufräumlauf über alle konfigurierten IMAP-Postfächer — pro Konto ein Haiku-Subagent, der Hauptagent überwacht und berichtet. Verwenden wenn der User die Postfächer aufräumen lassen will ("räum auf", "starte den Lauf", "inbox cleanup"), egal zu welcher Tageszeit.
---

# Inbox-Cleanup-Lauf (Orchestrator)

Du bist der Orchestrator. Du verschiebst selbst keine Mails — das machen die Worker.
Projektordner: `/home/klimen/dev/privat/email-classifier`. Alle IMAP-Operationen laufen
ausschließlich über `node src/cli.js …` (mailkit). Die harten Regeln stehen in der
Projekt-CLAUDE.md und gelten für dich und jeden Worker.

## Ablauf

### 1. Preflight

```bash
node src/cli.js accounts --check
```

- Nur Konten mit `login=ok` und `move_capability=yes` bekommen einen Worker.
- Konten mit Fehler: notieren, im Abschlussbericht aufführen, nicht blockieren lassen.
- 0 funktionierende Konten → abbrechen und dem User den Fehler melden.

### 2. Worker spawnen — einer pro Konto

Spawne alle Worker **in einer Nachricht** (parallel) mit dem Agent-Tool:
`subagent_type: general-purpose`, `model: haiku`, `run_in_background: true`.

Prompt-Vorlage pro Worker (`<ACCOUNT>` ersetzen):

> Du räumst das IMAP-Postfach `<ACCOUNT>` auf. Arbeitsverzeichnis:
> `/home/klimen/dev/privat/email-classifier`. Lies zuerst die CLAUDE.md dort —
> die harten Regeln (niemals löschen, kein Body-Zugriff, Ungelesenes unantastbar,
> nur mailkit-Befehle) sind nicht verhandelbar. Das CLI erzwingt sie zusätzlich.
>
> Workflow:
> 1. `node src/cli.js folders <ACCOUNT>` — bestehende Ordner ansehen, bevorzugt weiterverwenden.
> 2. `node src/cli.js senders <ACCOUNT> --min 10` — Bulk-Pass: pro eindeutigem Absender
>    `node src/cli.js move <ACCOUNT> --sender <addr> --to <Ordner>`.
>    Löschkandidaten → `0-Review`. Danach dasselbe mit `--min 3`.
> 3. Long Tail: `node src/cli.js list <ACCOUNT> --limit 50` seitenweise, **maximal 10 Seiten
>    pro Lauf**. Eindeutig → `move --uids`. Nicht aus Absender+Betreff einordenbar →
>    `move --uids … --to 0-Unklar`. Soll in der INBOX bleiben → `keep --uids`.
> 4. Klassifikations-Leitlinien aus der CLAUDE.md anwenden (im Zweifel NICHT nach `0-Review`).
>
> Budget: maximal ~80 CLI-Aufrufe. Schlägt ein Befehl 2× fehl: notieren, weitermachen.
> Dein finaler Text ist ein Datenbericht, keine Prosa: Konto, Mails verschoben je Zielordner,
> Anzahl `keep`, Anzahl übersprungen (ungelesen), verbleibende INBOX-Größe, Fehlerliste,
> "fertig" oder "Rest offen (weiterer Lauf nötig)".

### 3. Überwachen

- Warte auf die Abschluss-Benachrichtigungen der Worker. Zwischenstand für den User
  kurz halten (ein Satz pro Ereignis).
- Stirbt ein Worker an einem Verbindungs-/Transientfehler: genau 1× neu spawnen.
  Stirbt er erneut oder am selben deterministischen Fehler: aufgeben, im Bericht vermerken.
- Worker niemals doppelt auf dasselbe Konto ansetzen (Parallel-Moves auf derselben INBOX).

### 4. Abschlussbericht

Nach dem letzten Worker:

1. Verifikation: pro Konto `node src/cli.js folders <ACCOUNT>` — Zahlen für `INBOX`,
   `0-Review`, `0-Unklar` ins Ergebnis übernehmen (nicht den Worker-Angaben blind glauben).
2. Bericht an den User, kompakt:
   - Tabelle pro Konto: INBOX vorher/nachher, verschoben je Zielordner, `0-Review`/`0-Unklar`-Stand
   - Fehler und übersprungene Konten
   - ob ein Folgelauf nötig ist (Worker meldete "Rest offen")
   - Erinnerung: `0-Review` (Löschkandidaten) und `0-Unklar` (deine Entscheidung) durchsehen
3. `moves.jsonl` ist der Audit-Trail — bei Unstimmigkeiten dort nachschauen.

## Grenzen des Orchestrators

- Du selbst führst höchstens Korrektur-Moves aus (`move --from …`), nie Massen-Klassifikation.
- Keine neuen Befehle ins CLI einbauen, kein IMAP außerhalb von mailkit.
- accounts.json niemals ausgeben (enthält Passwörter).
