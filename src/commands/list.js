import { KEEP_FLAG, chunked, withClient } from '../imap.js';
import { isoDate, printTable, progress } from '../output.js';

export async function listCmd(account, opts) {
  await withClient(account, async (client) => {
    const lock = await client.getMailboxLock('INBOX');
    try {
      if (client.mailbox.exists === 0) {
        progress('INBOX is empty');
        return;
      }
      const rows = [];
      const collect = (msg) => {
        // unread mails are untouchable — never list them as work items
        if (!msg.flags?.has('\\Seen')) return;
        if (msg.flags?.has(KEEP_FLAG)) return;
        const from = msg.envelope?.from?.[0]?.address ?? 'unknown';
        rows.push({
          uid: msg.uid,
          date: isoDate(msg.envelope?.date),
          from: from.toLowerCase(),
          subject: msg.envelope?.subject ?? '',
          size: msg.size ?? '',
        });
      };
      const query = { envelope: true, flags: true, size: true, uid: true };
      if (opts.sender) {
        // server-side narrowing: avoids streaming the whole inbox for one sender
        const uids =
          (await client.search({ from: opts.sender, seen: true, unKeyword: KEEP_FLAG }, { uid: true })) || [];
        for (const chunk of chunked(uids, 500)) {
          for await (const msg of client.fetch(chunk.join(','), query, { uid: true })) collect(msg);
        }
      } else {
        for await (const msg of client.fetch('1:*', query)) collect(msg);
      }
      rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      const page = rows.slice(Number(opts.offset), Number(opts.offset) + Number(opts.limit));
      printTable(
        ['uid', 'date', 'from', 'subject', 'size'],
        page.map((r) => [r.uid, r.date, r.from, r.subject, r.size])
      );
      progress(`${rows.length} matching messages, showing ${page.length} from offset ${opts.offset}`);
    } finally {
      lock.release();
    }
  });
}
