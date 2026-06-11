#!/usr/bin/env node
import { Command } from 'commander';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAccount, loadAccounts } from './config.js';
import { accountsCmd } from './commands/accounts.js';
import { foldersCmd, mkfolderCmd } from './commands/folders.js';
import { sendersCmd } from './commands/senders.js';
import { listCmd } from './commands/list.js';
import { keepCmd, moveCmd } from './commands/move.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const program = new Command();

program
  .name('mailkit')
  .description('Token-efficient IMAP toolkit for agent-driven inbox cleanup (no delete, no body access — ever)')
  .option('--config <path>', 'path to accounts.json', join(ROOT, 'accounts.json'));

function account(name) {
  return getAccount(loadAccounts(program.opts().config), name);
}

function run(fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (err) {
      process.stderr.write(`error: ${err.message}\n`);
      process.exit(1);
    }
  };
}

program
  .command('accounts')
  .description('list configured accounts')
  .option('--check', 'test login and MOVE capability for each account')
  .action(run((opts) => accountsCmd({ ...opts, config: program.opts().config })));

program
  .command('folders')
  .description('list folders with message counts')
  .argument('<account>')
  .action(run((name) => foldersCmd(account(name))));

program
  .command('mkfolder')
  .description('create a folder (use / as separator, umlauts ok)')
  .argument('<account>')
  .argument('<folder>')
  .action(run((name, folder) => mkfolderCmd(account(name), folder)));

program
  .command('senders')
  .description('aggregate INBOX by sender — start here')
  .argument('<account>')
  .option('--min <n>', 'hide senders with fewer messages', '5')
  .option('--limit <n>', 'max rows', '100')
  .action(run((name, opts) => sendersCmd(account(name), opts)));

program
  .command('list')
  .description('list individual INBOX messages (Keep-marked are hidden)')
  .argument('<account>')
  .option('--sender <addr>', 'only messages from this address (server-side search)')
  .option('--limit <n>', 'max rows', '50')
  .option('--offset <n>', 'skip first n rows', '0')
  .action(run((name, opts) => listCmd(account(name), opts)));

program
  .command('move')
  .description('move messages out of INBOX (creates target folder if missing)')
  .argument('<account>')
  .requiredOption('--to <folder>', 'target folder, e.g. Review or Archiv/Bestellungen')
  .option('--from <folder>', 'source folder', 'INBOX')
  .option('--uids <uids>', 'comma-separated UIDs')
  .option('--sender <addr>', 'all non-Keep messages from this address')
  .option('--log <path>', 'audit log (JSONL)', join(ROOT, 'moves.jsonl'))
  .action(run((name, opts) => moveCmd(account(name), opts)));

program
  .command('keep')
  .description('mark messages to stay in INBOX (hidden from future listings)')
  .argument('<account>')
  .requiredOption('--uids <uids>', 'comma-separated UIDs')
  .action(run((name, opts) => keepCmd(account(name), opts)));

program
  .command('unkeep')
  .description('remove the Keep mark (message shows up in listings again)')
  .argument('<account>')
  .requiredOption('--uids <uids>', 'comma-separated UIDs')
  .action(run((name, opts) => keepCmd(account(name), opts, true)));

program.parse();
