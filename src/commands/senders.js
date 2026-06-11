import { KEEP_FLAG, withClient } from '../imap.js';
import { isoDate, printTable, progress } from '../output.js';

export async function sendersCmd(account, opts) {
  await withClient(account, async (client) => {
    const lock = await client.getMailboxLock('INBOX');
    try {
      if (client.mailbox.exists === 0) {
        progress('INBOX is empty');
        return;
      }
      const groups = new Map();
      let scanned = 0;
      let kept = 0;
      let unseen = 0;
      for await (const msg of client.fetch('1:*', { envelope: true, flags: true })) {
        scanned++;
        if (scanned % 2000 === 0) progress(`scanned ${scanned}/${client.mailbox.exists}`);
        // unread mails are untouchable — exclude them from classification entirely
        if (!msg.flags?.has('\\Seen')) {
          unseen++;
          continue;
        }
        if (msg.flags?.has(KEEP_FLAG)) {
          kept++;
          continue;
        }
        const addr = (msg.envelope?.from?.[0]?.address ?? 'unknown').toLowerCase();
        let group = groups.get(addr);
        if (!group) {
          group = { n: 0, oldest: '', newest: '', sample: '' };
          groups.set(addr, group);
        }
        group.n++;
        const date = isoDate(msg.envelope?.date);
        if (date && (!group.oldest || date < group.oldest)) group.oldest = date;
        if (date && (!group.newest || date >= group.newest)) {
          group.newest = date;
          group.sample = msg.envelope?.subject ?? '';
        }
      }
      const min = Number(opts.min);
      const rows = [...groups.entries()]
        .filter(([, g]) => g.n >= min)
        .sort((a, b) => b[1].n - a[1].n)
        .slice(0, Number(opts.limit))
        .map(([addr, g]) => [g.n, addr, g.oldest, g.newest, g.sample]);
      printTable(['n', 'sender', 'oldest', 'newest', 'sample_subject'], rows);
      progress(`total ${scanned} in INBOX, ${unseen} unread (untouchable), ${kept} marked Keep, ${groups.size} distinct senders, ${rows.length} shown (min ${min})`);
    } finally {
      lock.release();
    }
  });
}
