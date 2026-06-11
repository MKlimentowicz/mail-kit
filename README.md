# mailkit

Token-effizienter IMAP-Werkzeugkasten für KI-gestütztes Postfach-Aufräumen.
Claude (Code) bedient das CLI und klassifiziert die Mails selbst — es gibt keine API-Integration.

**Sicherheitsmodell:** Es existiert kein Lösch-Befehl und kein Body-Zugriff —
klassifiziert wird nur über Absender/Betreff/Metadaten. Mails werden nur verschoben.
Ungelesene Mails sind unantastbar: sie bleiben in der INBOX, bis du sie gelesen hast
(alle Befehle filtern serverseitig auf `\Seen`).
Löschkandidaten landen in `0-Review`, nicht eindeutig Einsortierbares in `0-Unklar`
(beide sortieren oben) — die letzte Entscheidung triffst du selbst.

## Setup

```bash
npm install
cp accounts.example.json accounts.json
chmod 600 accounts.json
# Zugangsdaten eintragen, dann:
node src/cli.js accounts --check
```

### App-Passwörter

- **Gmail:** Google-Konto → Sicherheit → 2-Faktor-Authentifizierung → App-Passwörter
  (https://myaccount.google.com/apppasswords). IMAP muss in den Gmail-Einstellungen aktiv sein.
- **Klassische Hoster** (IONOS, Hetzner, mailbox.org …): normales Postfach-Passwort
  oder App-Passwort, falls der Hoster eines anbietet.

Statt Klartext-Passwort geht auch `"passwordEnv": "MY_VAR"` (liest die Umgebungsvariable).

## Aufräumlauf starten

In Claude Code: `/inbox-cleanup` — spawnt pro Konto einen Haiku-Subagenten
(Bulk-Pass über Absender, dann Long Tail), der Hauptagent überwacht und
liefert am Ende einen verifizierten Bericht. Mehrfach ausführbar: die INBOX
ist die Warteschlange, jeder Lauf arbeitet den nächsten Teil ab.

## Befehle

```
node src/cli.js accounts [--check]
node src/cli.js folders <account>
node src/cli.js mkfolder <account> <folder>          # "/" als Trenner, Umlaute ok
node src/cli.js senders <account> [--min 5] [--limit 100]
node src/cli.js list <account> [--sender x@y.de] [--limit 50] [--offset 0]
node src/cli.js move <account> --to <folder> [--from INBOX] (--uids 1,2,3 | --sender x@y.de)
node src/cli.js keep <account> --uids 1,2,3          # bleibt in INBOX, künftig ausgeblendet
node src/cli.js unkeep <account> --uids 1,2,3        # Keep-Markierung entfernen
```

Output ist TSV mit `#`-Headerzeile. Fortschritt/Diagnose geht nach stderr.
Jeder Move wird in `moves.jsonl` protokolliert (Audit-Trail).

## Gmail-Verhalten

Verschieben aus der INBOX entfernt das Posteingang-Label; die Mail bleibt unter
„Alle Nachrichten“ erhalten und bekommt den Zielordner als Label. Das ist das
gewünschte Archivier-Verhalten — es geht nichts verloren.
