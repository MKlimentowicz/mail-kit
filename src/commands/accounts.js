import { getAccount, loadAccounts } from '../config.js';
import { withClient } from '../imap.js';
import { printTable } from '../output.js';

export async function accountsCmd(opts) {
  const accounts = loadAccounts(opts.config);
  const names = Object.keys(accounts);
  if (!opts.check) {
    printTable(['account', 'host', 'user'], names.map((n) => [n, accounts[n].host, accounts[n].user]));
    return;
  }
  const rows = [];
  for (const name of names) {
    try {
      const account = getAccount(accounts, name);
      const move = await withClient(account, (client) => client.capabilities.has('MOVE'));
      rows.push([name, 'ok', move ? 'yes' : 'NO']);
    } catch (err) {
      rows.push([name, `error: ${err.message}`, '']);
    }
  }
  printTable(['account', 'login', 'move_capability'], rows);
}
