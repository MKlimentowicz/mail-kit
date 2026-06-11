import { isBlockedFolder, withClient } from '../imap.js';
import { printTable } from '../output.js';

export async function foldersCmd(account) {
  await withClient(account, async (client) => {
    const rows = [];
    for (const folder of await client.list()) {
      if (folder.flags?.has('\\Noselect')) continue;
      let messages = '';
      let unseen = '';
      try {
        const status = await client.status(folder.path, { messages: true, unseen: true });
        messages = status.messages;
        unseen = status.unseen;
      } catch {
        messages = '?';
      }
      rows.push([
        folder.path,
        messages,
        unseen,
        folder.specialUse ?? '',
        isBlockedFolder(folder) ? 'BLOCKED' : '',
      ]);
    }
    printTable(['folder', 'messages', 'unseen', 'special_use', 'note'], rows);
  });
}

export async function mkfolderCmd(account, folder) {
  await withClient(account, async (client) => {
    const created = await client.mailboxCreate(folder.split('/'));
    console.log(`created ${created.path}`);
  });
}
