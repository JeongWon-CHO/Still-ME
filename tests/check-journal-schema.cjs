const { execFileSync } = require('node:child_process');

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--remote')) {
  throw new Error('Usage: npm run check:db [-- --remote]');
}
const output = execFileSync(
  'npx',
  [
    'supabase',
    'db',
    'query',
    ...args,
    '--read-only',
    '--output-format',
    'json',
    '--file',
    'supabase/tests/journal_schema_parity.sql',
  ],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
);
const { rows } = JSON.parse(output);
if (!Array.isArray(rows)) throw new Error('Unexpected Supabase CLI response');
if (rows.length) {
  throw new Error(
    'journal_entries mismatch: ' + rows.map((row) => row.mismatch).join(', '),
  );
}
console.log('public and dev journal_entries definitions match.');
