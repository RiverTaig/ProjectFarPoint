import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const project = 'wfxldzfcniatpqqycskx';
const cli = join(root, 'node_modules/supabase/dist/supabase.js');
const [name, mode = '--plan', ...extra] = process.argv.slice(2);
if (!name || !/^[a-z][a-z0-9-]*$/.test(name) || !['--plan', '--backup', '--deploy'].includes(mode) || extra.length) {
  console.error('Usage: npm run supabase:deploy -- <exact-function-name> [--plan|--backup|--deploy]');
  process.exit(1);
}
const entry = join(root, 'supabase/functions', name, 'index.ts');
if (!existsSync(entry)) { console.error(`No local function named ${name}. Nothing deployed.`); process.exit(1); }
if (!existsSync(cli)) { console.error('Run npm ci to install the pinned Supabase CLI.'); process.exit(1); }

function run(args, cwd, capture = false) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (capture && result.stderr) console.error(result.stderr.trim());
    throw new Error(`Supabase command failed (${result.status}). No subsequent steps were run.`);
  }
  return capture ? result.stdout : '';
}
try {
  console.log(`Project:  ${project} (Project Far Point production)`);
  console.log(`Function: ${name}`);
  console.log(`Source:   ${entry}`);
  console.log(`Mode:     ${mode.slice(2)}`);
  console.log('One named function only. No database migrations or secret updates.');
  if (mode === '--plan') process.exit(0);

  // Capture live code in a separate directory, never over the repository source.
  const listed = JSON.parse(run(['functions', 'list', `--remote=${project}`, '--output', 'json'], root, true));
  const functions = Array.isArray(listed) ? listed : listed.functions;
  if (!Array.isArray(functions)) throw new Error('Unexpected function-list response. Nothing deployed.');
  const live = functions.find(item => item.slug === name || item.name === name);
  if (!live) throw new Error('This function does not exist in the target project. Nothing deployed.');
  const backup = join(root, '.local/supabase-backups', project,
    `${new Date().toISOString().replace(/[:.]/g, '-')}-${name}`);
  mkdirSync(join(backup, 'supabase'), { recursive: true });
  cpSync(join(root, 'supabase/config.toml'), join(backup, 'supabase/config.toml'));
  run(['functions', 'download', name, `--remote=${project}`, '--use-api', '--workdir', backup], backup);
  if (!existsSync(join(backup, 'supabase/functions', name, 'index.ts'))) {
    throw new Error(`Backup entrypoint missing in ${backup}. Nothing deployed.`);
  }
  writeFileSync(join(backup, 'deployment.json'), JSON.stringify({
    project, function: name, capturedAt: new Date().toISOString(), live,
    localEntrySha256: createHash('sha256').update(readFileSync(entry)).digest('hex'),
  }, null, 2));
  console.log(`Live source and metadata backed up: ${backup}`);
  if (mode === '--backup') process.exit(0);

  // Deploy from an immutable local snapshot and only the requested function.
  const staged = join(backup, 'candidate');
  mkdirSync(join(staged, 'supabase/functions'), { recursive: true });
  cpSync(join(root, 'supabase/config.toml'), join(staged, 'supabase/config.toml'));
  cpSync(dirname(entry), join(staged, 'supabase/functions', name), { recursive: true });
  cpSync(join(root, 'supabase/functions/_shared'), join(staged, 'supabase/functions/_shared'), { recursive: true });
  run(['functions', 'deploy', name, `--remote=${project}`, '--use-api', '--workdir', staged, '--yes'], staged);
  const after = run(['functions', 'list', `--remote=${project}`, '--output', 'json'], root, true);
  writeFileSync(join(backup, 'functions-after.json'), after);
  const parsed = JSON.parse(after);
  const deployed = (Array.isArray(parsed) ? parsed : parsed.functions)?.find(item => item.slug === name || item.name === name);
  if (!deployed || deployed.status !== 'ACTIVE') throw new Error('Deployment completed, but ACTIVE status was not confirmed. Inspect Supabase before retrying.');
  console.log(`Confirmed ACTIVE: ${name}, version ${deployed.version ?? 'unknown'}.`);
  console.log(`Recovery copy: ${backup}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
