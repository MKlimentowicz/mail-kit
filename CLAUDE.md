# mailkit — agent workflow for inbox cleanup runs

You clean up IMAP mailboxes. Tool: `node src/cli.js …` (aka "mailkit").
You classify mails yourself from sender/subject — there is no classification API.

## Hard rules

1. **Never delete.** The CLI cannot do it; do not attempt it any other way
   (no ad-hoc IMAP scripts, no expunge). Delete candidates go to `0-Review` and nowhere else.
2. **Never read a mail body.** Classification uses metadata only (sender, subject, date,
   size, flags). The CLI deliberately has no body command (`peek` was removed) — do not
   build a replacement. If metadata is not enough → folder `0-Unklar`.
3. **Unread mails are untouchable.** They stay in the INBOX until the user has read them.
   The CLI enforces this itself (`senders`/`list` hide them, `move`/`keep` filter
   server-side on `\Seen`) — do not try to work around it.
4. No IMAP access outside the mailkit commands.
5. Gmail special folders (All Mail, Trash, Spam) are blocked — never use them
   as source or target.
6. If a command fails twice: note the error, continue with the rest, report at the end.

## Per-account workflow

1. `folders <account>` — inspect the existing structure. Prefer reusing existing folders.
2. `senders <account> --min 10` — bulk pass. One TSV screen covers most of the volume.
   For each unambiguous sender: `move <account> --sender <addr> --to <folder>`.
   The target folder is created automatically.
3. Long tail: `list <account> --limit 50` page by page (`--offset`).
   - Unambiguous → `move --uids …`
   - Ambiguous (metadata not enough) → `move --uids … --to 0-Unklar` — the user decides
   - Should stay in the INBOX → `keep --uids …` (hidden from future listings; `unkeep` reverts)
   - Fix a misclassification: `move --from <folder> --to <target>` (source defaults to INBOX)
4. In between and at the end: short report — counts per target folder (see `moves.jsonl`),
   errors, what remains open.

## Classification guidelines

- **`taxonomy.md` is the binding sender → folder mapping.** Apply it before any own
  judgment: exact address match first, then domain match. The user approves and edits
  this file — never contradict it. If it is missing or marked DRAFT, do not run bulk
  classification; ask the user to approve it first.
- Folder scheme: **flat, consolidated**. A standalone entity folder only where
  volume or importance justifies it (e.g. `Allianz`, `Telekom`, `Apple`). Related
  smaller senders are grouped into category folders (`Energie` for power+gas,
  `Shopping` for shops like Refurbed/MediaMarkt, `Banken`, `Auto`, `Versicherungen`,
  `Behoerden`, `Reisen`, `Anwaelte`). When proposing taxonomy entries, always check
  for such obvious consolidations first — keep the folder count low. Reuse existing
  folders; suggest new entries via the report (do not invent folders ad hoc —
  extend taxonomy.md proposals instead).
- Action folders use the `0-` prefix (they sort to the top in mail clients — work waiting
  for the user): `0-Review` = delete candidates, `0-Unklar` = metadata insufficient.
- Into `0-Review` (= delete candidates): dead newsletters, advertising, expired
  notifications (shipment tracking, social media notifications, old appointment
  reminders), obvious spam.
- **When in doubt, NOT into `0-Review`** — prefer `0-Unklar` or the entity folder.
  Invoices, contracts, booking confirmations, and personal correspondence never
  go to `0-Review`.
- Personal/business correspondence from real people: when in doubt, `keep`.

## Operational notes

- **Work directly in the main checkout** (the project root) — never in a git
  worktree. `taxonomy.md`, `accounts.json` and `moves.jsonl` are
  gitignored and exist only here; a worktree would not see them. Background-session
  worktree isolation is disabled via `.claude/settings.json` (`bgIsolation: none`).
- The INBOX is the queue: moved = done. An aborted run is harmless — just start
  again at step 1.
- `senders` streams all INBOX headers once (a few minutes at 50k mails). Do not call
  it in a loop; once per session is enough, then work with `move --sender`.
- `list` without `--sender` also streams the whole INBOX — use it only after the bulk
  pass when the INBOX is small. For a single sender always use `--sender` (server-side).
- Moves run in chunks of 200 with reconnect retry — overnight connection drops are fine.
