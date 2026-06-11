import { readFileSync, statSync } from 'node:fs';

export function loadAccounts(configPath) {
  let raw;
  try {
    raw = readFileSync(configPath, 'utf8');
  } catch {
    throw new Error(`config not found: ${configPath} (copy accounts.example.json and fill in credentials)`);
  }
  const mode = statSync(configPath).mode & 0o777;
  if (mode & 0o077) {
    process.stderr.write(`warning: ${configPath} is readable by others (mode ${mode.toString(8)}), run: chmod 600 ${configPath}\n`);
  }
  return JSON.parse(raw);
}

export function getAccount(accounts, name) {
  const acc = accounts[name];
  if (!acc) {
    throw new Error(`unknown account "${name}", available: ${Object.keys(accounts).join(', ') || '(none)'}`);
  }
  if (acc.passwordEnv && !process.env[acc.passwordEnv]) {
    throw new Error(
      `account "${name}": passwordEnv must contain the NAME of a set environment variable — ` +
        `for a literal password use the "password" field instead`
    );
  }
  const password = acc.passwordEnv ? process.env[acc.passwordEnv] : acc.password;
  if (!acc.host || !acc.user || !password) {
    throw new Error(`account "${name}" needs host, user and password (or passwordEnv)`);
  }
  return { name, host: acc.host, port: acc.port ?? 993, user: acc.user, password };
}
