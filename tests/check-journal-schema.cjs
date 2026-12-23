const { execFileSync } = require('node:child_process');

const args = process.argv.slice(2);
// Pass --remote=<project-ref> when the checkout is not linked; the CLI cannot
// prompt for a project here.
if (args.length && (args.length !== 1 || !/^--remote(=\w+)?$/.test(args[0]))) {
  throw new Error('Usage: npm run check:db [-- --remote[=<project-ref>]]');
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
