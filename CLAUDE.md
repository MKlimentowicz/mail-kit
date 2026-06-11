# mailkit — Agent-Workflow für Postfach-Aufräumläufe

Du räumst IMAP-Postfächer auf. Werkzeug: `node src/cli.js …` (alias „mailkit“).
Du klassifizierst selbst anhand von Absender/Betreff — es gibt keine Klassifikations-API.

## Harte Regeln

1. **Niemals löschen.** Das CLI kann es nicht, versuch es auch nicht anderweitig (kein eigenes IMAP-Skript, kein Expunge). Löschkandidaten → Ordner `0-Review`, sonst nirgendwohin.
2. **Niemals den Mail-Body lesen.** Klassifikation ausschließlich über Metadaten (Absender, Betreff, Datum, Größe, Flags). Das CLI hat bewusst keinen Body-Befehl (`peek` wurde entfernt) — baue keinen Ersatz. Reichen die Metadaten nicht → Ordner `0-Unklar`.
3. **Ungelesene Mails sind unantastbar.** Sie bleiben in der INBOX, bis der User sie gelesen hat. Das CLI erzwingt das selbst (`senders`/`list` blenden sie aus, `move`/`keep` filtern serverseitig auf `\Seen`) — versuche nicht, das zu umgehen.
4. Kein IMAP-Zugriff außerhalb der mailkit-Befehle.
5. Gmail-Spezialordner (`Alle Nachrichten`, `Papierkorb`, `Spam`) sind gesperrt — nicht als Quelle oder Ziel verwenden.
6. Schlägt ein Befehl 2× fehl: Fehler notieren, mit dem Rest weitermachen, am Ende berichten.

## Ablauf pro Konto

1. `folders <account>` — vorhandene Struktur ansehen. Existierende Ordner bevorzugt weiterverwenden.
2. `senders <account> --min 10` — Bulk-Pass. Ein TSV-Schirm deckt den Großteil des Volumens ab.
   Je eindeutigem Absender: `move <account> --sender <addr> --to <Ordner>`.
   Der Zielordner wird automatisch angelegt.
3. Long Tail: `list <account> --limit 50` seitenweise (`--offset`).
   - Eindeutig → `move --uids …`
   - Mehrdeutig (Metadaten reichen nicht) → `move --uids … --to 0-Unklar` — der User entscheidet selbst
   - Soll in der INBOX bleiben → `keep --uids …` (taucht künftig nicht mehr auf; `unkeep` macht es rückgängig)
   - Fehlklassifikation korrigieren: `move --from <Ordner> --to <Ziel>` (Quelle default INBOX)
4. Zwischendurch und am Ende: kurzer Bericht — Counts je Zielordner (steht in `moves.jsonl`), Fehler, was offen ist.

## Klassifikations-Leitlinien

- Aktions-Ordner mit `0-`-Präfix (sortieren in Mail-Clients nach oben, da steht Arbeit für den User an):
  `0-Review` = Löschkandidaten, `0-Unklar` = Metadaten reichen nicht zum Einordnen.
- Start-Struktur flach halten: `Newsletter`, `Bestellungen`, `Finanzen`, `Reisen`, `Archiv`.
  Neue Ordner nur anlegen, wenn eine Kategorie wiederholt vorkommt (≥ ~20 Mails).
- Nach `0-Review` (= Löschkandidaten): tote Newsletter, Werbung, abgelaufene Benachrichtigungen
  (Versand-Tracking, Social-Media-Notifications, alte Termin-Reminder), offensichtlicher Spam.
- **Im Zweifel nicht nach `0-Review`** — lieber `0-Unklar`, `Archiv` oder Fachordner. Rechnungen, Verträge,
  Buchungsbestätigungen, persönliche Korrespondenz gehören nie nach `0-Review`.
- Persönliche/geschäftliche Korrespondenz von echten Menschen: im Zweifel `keep`.

## Betriebshinweise

- Der Posteingang ist die Warteschlange: verschoben = erledigt. Ein abgebrochener Lauf
  ist harmlos — einfach wieder bei Schritt 1 einsteigen.
- `senders` streamt einmal alle INBOX-Header (bei 50k Mails ein paar Minuten). Nicht in
  Schleife aufrufen; einmal pro Session reicht, danach mit `move --sender` arbeiten.
- `list` ohne `--sender` streamt ebenfalls die ganze INBOX — erst nach dem Bulk-Pass
  benutzen, wenn die INBOX klein ist. Für einzelne Absender immer `--sender` (serverseitig).
- Moves laufen in 200er-Chunks mit Reconnect-Retry — Verbindungsabbrüche nachts sind ok.
