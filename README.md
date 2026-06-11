# mail-kit

Token-efficient IMAP toolkit for AI-driven inbox cleanup.

## How it works

You have thousands of mails in your INBOX. mail-kit lets an AI agent (Claude Code)
sort them into folders — without ever reading a mail body, without ever deleting
anything, and without touching what you haven't read yet.

The division of labor:

- **The CLI (this repo)** is a deliberately dumb pair of hands: list folders,
  aggregate the INBOX by sender, move mails, mark mails. It exposes metadata only
  (sender, subject, date, size, flags) and physically lacks the dangerous
  operations — there is no delete command and no body access in the code.
- **The agent** is the brain. It reads the sender/subject tables the CLI prints,
  decides where each mail belongs, and issues move commands.
- **You** stay the judge. The agent sorts against a folder mapping you approved
  (`taxonomy.md`), and everything it isn't sure about lands in two folders that
  sort to the top of your mail client, waiting for your verdict.

A cleanup run looks like this:

```
/inbox-cleanup
     │
     ├─ preflight: login check per account, taxonomy approved?
     │
     ├─ one worker per mailbox (cheap model, parallel)
     │     │
     │     ├─ senders report: 900 mails collapse into ~200 sender lines
     │     ├─ bulk pass:   move --sender x@shop.de --to Shopping   (taxonomy)
     │     ├─ long tail:   page through the rest, decide per mail
     │     │                 sure        → entity/category folder
     │     │                 delete-ish  → 0-Review   (top of folder list)
     │     │                 can't tell  → 0-Unklar   (top of folder list)
     │     │                 keep here   → marked, never shown again
     │     └─ data report back to the orchestrator
     │
     └─ orchestrator verifies the numbers via IMAP and reports:
        INBOX before/after, mails per folder, errors, what's left
```

Because the INBOX itself is the work queue (moved = done), runs are interruptible
and repeatable: each `/inbox-cleanup` processes the next slice, an aborted run
costs nothing.

## Safety guarantees (enforced by the CLI, not by trust)

1. **No deletion.** There is no delete/expunge command. Delete candidates go to
   `0-Review`; emptying that folder is always your manual act.
2. **No body access.** Classification uses sender/subject/metadata only. The body
   never leaves your mail server.
3. **Unread mails are untouchable.** Every command filters server-side on `\Seen`.
   What you haven't read stays exactly where it is.

Plus: Gmail special folders (All Mail/Trash/Spam) are blocked, moves require the
IMAP MOVE capability (no copy+delete fallback), and every move is appended to
`moves.jsonl` as an audit trail.

## The taxonomy

`taxonomy.md` (gitignored — it contains your personal sender list) maps senders
to folders and is the agent's binding rulebook. The agent generates a proposal
from your real INBOX, you edit and approve it once, then all workers follow it.

Folder philosophy: **flat and consolidated**. Standalone folders only for
high-volume/important senders (`Allianz`, `Telekom`); related smaller senders are
grouped into category folders (`Energie`, `Shopping`, `Banken`, `Auto`, …).
Unmapped senders with volume show up in the report as extension proposals, so the
taxonomy grows under your control.

## Setup

```bash
npm install
cp accounts.example.json accounts.json
chmod 600 accounts.json
# fill in credentials, then:
node src/cli.js accounts --check
```

### App passwords

- **Gmail:** Google account → Security → 2-step verification → App passwords
  (https://myaccount.google.com/apppasswords). IMAP must be enabled in Gmail settings.
- **Classic providers** (IONOS, Hetzner, mailbox.org, …): regular mailbox password,
  or an app password if the provider offers one.

Instead of a plaintext password you can use `"passwordEnv": "MY_VAR"`
(reads the environment variable of that name).

## Running a cleanup

In Claude Code: `/inbox-cleanup` — runs the flow shown above. On the first run it
will stop after generating the taxonomy proposal and ask for your approval.

## Commands

```
node src/cli.js accounts [--check]
node src/cli.js folders <account>
node src/cli.js mkfolder <account> <folder>          # "/" as separator, umlauts ok
node src/cli.js senders <account> [--min 5] [--limit 100]
node src/cli.js list <account> [--sender x@y.de] [--limit 50] [--offset 0]
node src/cli.js move <account> --to <folder> [--from INBOX] (--uids 1,2,3 | --sender x@y.de)
node src/cli.js keep <account> --uids 1,2,3          # stays in INBOX, hidden from future listings
node src/cli.js unkeep <account> --uids 1,2,3        # remove the Keep mark
```

Output is TSV with a `#` header row. Progress/diagnostics go to stderr.

## Gmail behavior

Moving a mail out of the INBOX removes the inbox label; the mail stays in
"All Mail" and gets the target folder as a label. That is the desired
archiving behavior — nothing is lost.
