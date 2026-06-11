import { ImapFlow } from 'imapflow';

export const KEEP_FLAG = 'Keep';
export const CHUNK_SIZE = 200;
const BLOCKED_SPECIAL_USE = new Set(['\\All', '\\Trash', '\\Junk']);
const RETRY_DELAYS_MS = [2000, 10000, 30000];

export async function connect(account) {
  const client = new ImapFlow({
    host: account.host,
    port: account.port,
    secure: true,
    auth: { user: account.user, pass: account.password },
    logger: false,
  });
  await client.connect();
  return client;
}

export async function withClient(account, fn) {
  const client = await connect(account);
  try {
    return await fn(client);
  } finally {
    try {
      await client.logout();
    } catch {
      client.close();
    }
  }
}

export function requireMoveCapability(client, accountName) {
  if (!client.capabilities.has('MOVE')) {
    throw new Error(
      `server for "${accountName}" lacks the MOVE capability — refusing to fall back to copy+delete`
    );
  }
}

// Folder names are given with "/" separators; translate to the server's real
// delimiter (Gmail "/", some Dovecot/Courier hosts ".") and block special-use folders.
export async function resolveTarget(client, folder) {
  const folders = await client.list();
  const delimiter = folders.find((f) => f.delimiter)?.delimiter ?? '/';
  const path = folder.split('/').join(delimiter);
  const entry = folders.find((f) => f.path === path);
  if (entry && BLOCKED_SPECIAL_USE.has(entry.specialUse)) {
    throw new Error(`refusing to use special folder ${path} (${entry.specialUse})`);
  }
  return { path, entry };
}

export function isBlockedFolder(entry) {
  return BLOCKED_SPECIAL_USE.has(entry.specialUse);
}

export function chunked(items, size = CHUNK_SIZE) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs fn(client) once per chunk against an open INBOX; on connection errors the
// client is rebuilt and the same chunk retried, so a dropped overnight connection
// costs one retry, not the run. Already-moved UIDs are ignored by UID MOVE, which
// makes replaying a chunk safe.
export async function forEachChunkWithRetry(account, chunks, fn, source = 'INBOX') {
  let client = await connect(account);
  await client.mailboxOpen(source);
  try {
    for (let i = 0; i < chunks.length; i++) {
      let attempt = 0;
      for (;;) {
        try {
          await fn(client, chunks[i], i);
          break;
        } catch (err) {
          if (attempt >= RETRY_DELAYS_MS.length) throw err;
          await sleep(RETRY_DELAYS_MS[attempt++]);
          try {
            client.close();
          } catch {}
          client = await connect(account);
          await client.mailboxOpen(source);
        }
      }
    }
  } finally {
    try {
      await client.logout();
    } catch {
      client.close();
    }
  }
}
