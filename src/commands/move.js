import { appendFileSync } from 'node:fs';
import {
  KEEP_FLAG,
  chunked,
  forEachChunkWithRetry,
  requireMoveCapability,
  resolveTarget,
  withClient,
} from '../imap.js';
import { progress } from '../output.js';

function logMove(logPath, entry) {
  appendFileSync(logPath, JSON.stringify(entry) + '\n');
}

export async function moveCmd(account, opts) {
  if (!opts.uids && !opts.sender) throw new Error('need --uids or --sender');

  // resolve source + target folders + UIDs in one connection, create target if missing
  const { source, target, uids } = await withClient(account, async (client) => {
    requireMoveCapability(client, account.name);
    const { path: sourcePath, entry: sourceEntry } = await resolveTarget(client, opts.from);
    if (!sourceEntry && sourcePath !== 'INBOX') {
      throw new Error(`source folder not found: ${sourcePath}`);
    }
    let { path, entry } = await resolveTarget(client, opts.to);
    if (!entry) {
      const created = await client.mailboxCreate(opts.to.split('/'));
      path = created.path;
      progress(`created folder ${path}`);
    }
    const lock = await client.getMailboxLock(sourcePath);
    try {
      // seen:true enforces the hard rule server-side: unread mails are never moved
      if (opts.uids) {
        const requested = opts.uids.split(',').map((u) => Number(u.trim())).filter(Boolean);
        const found =
          (await client.search({ uid: requested.join(','), seen: true }, { uid: true })) || [];
        if (found.length < requested.length) {
          progress(`skipping ${requested.length - found.length} of ${requested.length} UIDs (unread or gone)`);
        }
        return { source: sourcePath, target: path, uids: found };
      }
      const found =
        (await client.search({ from: opts.sender, seen: true, unKeyword: KEEP_FLAG }, { uid: true })) || [];
      return { source: sourcePath, target: path, uids: found };
    } finally {
      lock.release();
    }
  });

  if (uids.length === 0) {
    progress('nothing to move');
    return;
  }

  let moved = 0;
  await forEachChunkWithRetry(
    account,
    chunked(uids),
    async (client, chunk) => {
      await client.messageMove(chunk.join(','), target, { uid: true });
      moved += chunk.length;
      logMove(opts.log, {
        ts: new Date().toISOString(),
        account: account.name,
        source,
        target,
        count: chunk.length,
        ...(opts.sender ? { sender: opts.sender } : { uids: chunk }),
      });
      progress(`moved ${moved}/${uids.length} ${source} -> ${target}`);
    },
    source
  );
  console.log(`moved ${moved} messages from ${source} to ${target}`);
}

export async function keepCmd(account, opts, remove = false) {
  const uids = opts.uids.split(',').map((u) => u.trim()).filter(Boolean);
  await withClient(account, async (client) => {
    const lock = await client.getMailboxLock('INBOX');
    try {
      const permanent = client.mailbox.permanentFlags;
      if (permanent && !permanent.has('\\*') && !permanent.has(KEEP_FLAG)) {
        progress(`warning: server does not persist custom keywords — kept mails will reappear in listings`);
      }
      // same hard rule as move: never touch unread mails, not even their flags
      const seen = (await client.search({ uid: uids.join(','), seen: true }, { uid: true })) || [];
      if (seen.length < uids.length) {
        progress(`skipping ${uids.length - seen.length} of ${uids.length} UIDs (unread or gone)`);
      }
      if (seen.length === 0) {
        console.log('nothing to do');
        return;
      }
      if (remove) {
        await client.messageFlagsRemove(seen.join(','), [KEEP_FLAG], { uid: true });
        console.log(`removed ${KEEP_FLAG} from ${seen.length} messages`);
      } else {
        await client.messageFlagsAdd(seen.join(','), [KEEP_FLAG], { uid: true });
        console.log(`marked ${seen.length} messages as ${KEEP_FLAG}`);
      }
    } finally {
      lock.release();
    }
  });
}
