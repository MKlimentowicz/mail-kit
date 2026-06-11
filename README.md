# mailkit

Token-efficient IMAP toolkit for AI-driven inbox cleanup.
Claude (Code) drives the CLI and classifies mails itself — there is no API integration.

**Safety model:** There is no delete command and no body access —
classification uses sender/subject/metadata only. Mails are only ever moved.
Unread mails are untouchable: they stay in the INBOX until you have read them
(every command filters server-side on `\Seen`).
Delete candidates go to `0-Review`, mails that can't be classified from metadata
go to `0-Unklar` (both sort to the top) — the final decision is always yours.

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

In Claude Code: `/inbox-cleanup` — spawns one Haiku subagent per account
(bulk pass by sender, then the long tail) while the main agent supervises
and delivers a verified report at the end. Safe to run repeatedly: the INBOX
is the queue, each run processes the next slice.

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
Every move is recorded in `moves.jsonl` (audit trail).

## Gmail behavior

Moving a mail out of the INBOX removes the inbox label; the mail stays in
"All Mail" and gets the target folder as a label. That is the desired
archiving behavior — nothing is lost.
