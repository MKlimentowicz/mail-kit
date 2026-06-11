const SUBJECT_MAX = 100;

export function sanitize(value, max = SUBJECT_MAX) {
  const s = String(value ?? '').replace(/[\t\r\n]+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

export function printTable(headers, rows) {
  console.log('# ' + headers.join('\t'));
  for (const row of rows) {
    console.log(row.map((cell) => sanitize(cell)).join('\t'));
  }
}

export function progress(msg) {
  process.stderr.write(msg + '\n');
}

export function isoDate(date) {
  if (!date) return '';
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}
