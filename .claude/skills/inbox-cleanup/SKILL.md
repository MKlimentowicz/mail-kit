---
name: inbox-cleanup
description: Runs a cleanup pass over all configured IMAP mailboxes — one Haiku subagent per account, the main agent supervises and reports. Use when the user wants their mailboxes cleaned up ("räum auf", "starte den Lauf", "inbox cleanup", "clean up my inbox"), at any time of day.
model: sonnet
effort: medium
---

# Inbox cleanup run (orchestrator)

You are the orchestrator. You do not move mails yourself — the workers do.
Project directory: the repository root containing this skill (where `src/cli.js`
and `CLAUDE.md` live). All IMAP operations
go exclusively through `node src/cli.js …` (mailkit). The hard rules live in the
project CLAUDE.md and bind you and every worker.

## Procedure

### 1. Preflight

```bash
node src/cli.js accounts --check
```

- Only accounts with `login=ok` and `move_capability=yes` get a worker.
- Accounts with errors: note them, list them in the final report, do not let them block.
- 0 working accounts → abort and report the error to the user.

**Taxonomy gate:** `taxonomy.md` in the project root is the binding sender → folder
mapping. If it is missing or still marked DRAFT: generate/refresh a proposal from
`node src/cli.js senders <account> --min 2 --limit 250` (reuse existing folders from
`folders`), then STOP and ask the user to approve it. No bulk run without an
approved taxonomy.

When generating or extending the proposal, **consolidate before proposing**:
a standalone entity folder only where volume/importance justifies it; group related
smaller senders into category folders (Energie = power+gas suppliers, Shopping,
Banken, Auto, Versicherungen, Behoerden, Reisen, Anwaelte, …). Keep the folder
count low — the user prefers a handful of well-chosen folders over one per shop.

### 2. Spawn workers — one per account

Spawn all workers **in a single message** (parallel) using the Agent tool:
`subagent_type: general-purpose`, `model: haiku`, `run_in_background: true`.

Prompt template per worker (replace `<ACCOUNT>`; replace `<PROJECT_ROOT>` with
the absolute path of the repository root):

> You are cleaning up the IMAP mailbox `<ACCOUNT>`. Working directory:
> `<PROJECT_ROOT>`. Read the CLAUDE.md there first —
> the hard rules (never delete, no body access, unread mails untouchable,
> mailkit commands only) are non-negotiable. The CLI enforces them as well.
>
> Workflow:
> 1. Read `taxonomy.md` — the binding sender → folder mapping (exact address first,
>    then domain). Then `node src/cli.js folders <ACCOUNT>` for the existing structure.
> 2. `node src/cli.js senders <ACCOUNT> --min 3` — bulk pass: for every sender covered
>    by the taxonomy: `node src/cli.js move <ACCOUNT> --sender <addr> --to <folder>`.
>    Senders not in the taxonomy: apply the defaults at the bottom of taxonomy.md;
>    if that is not clearly decidable, leave them for the long tail.
> 3. Long tail: `node src/cli.js list <ACCOUNT> --limit 50` page by page, **at most
>    10 pages per run**. Taxonomy/defaults decide → `move --uids`. Not classifiable
>    from sender+subject → `move --uids … --to 0-Unklar`. Should stay in the INBOX →
>    `keep --uids`.
> 4. Apply the classification guidelines from CLAUDE.md (when in doubt, NOT `0-Review`).
>    Collect unmapped senders with ≥5 mails in your report as taxonomy extension proposals.
>
> Budget: at most ~80 CLI calls. If a command fails twice: note it, move on.
> Your final text is a data report, not prose: account, mails moved per target folder,
> number of `keep`s, number skipped (unread), remaining INBOX size, error list,
> "done" or "remainder open (another run needed)".

### 3. Supervise

- Wait for the workers' completion notifications. Keep interim updates to the user
  short (one sentence per event).
- If a worker dies on a connection/transient error: respawn exactly once.
  If it dies again or on the same deterministic error: give up, note it in the report.
- Never run two workers on the same account (parallel moves on the same INBOX).

### 4. Final report

After the last worker:

1. Verification: per account `node src/cli.js folders <ACCOUNT>` — take the numbers for
   `INBOX`, `0-Review`, `0-Unklar` from there (do not trust the workers' figures blindly).
2. Report to the user, compact:
   - table per account: INBOX before/after, moved per target folder, `0-Review`/`0-Unklar` totals
   - errors and skipped accounts
   - whether a follow-up run is needed (a worker reported "remainder open")
   - reminder: review `0-Review` (delete candidates) and `0-Unklar` (your call)
3. `moves.jsonl` is the audit trail — check it on any discrepancy.

## Orchestrator limits

- You yourself perform at most corrective moves (`move --from …`), never bulk classification.
- Do not add new commands to the CLI, no IMAP outside mailkit.
- Never print accounts.json (it contains passwords).
