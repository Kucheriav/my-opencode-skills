#!/usr/bin/env node
/**
 * sync-skills.mjs — installs the pinned OpenCode skills described in skills.lock.json.
 *
 * Zero npm dependencies: only Node.js >= 20 built-ins and the `git` CLI.
 * Upstream repositories are fetched anonymously at exact pinned commits into a
 * local cache, staged, validated, and only then swapped into the target folder.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOCK_PATH = path.join(SCRIPT_DIR, 'skills.lock.json');
const LOCAL_SKILLS_DIR = path.join(SCRIPT_DIR, 'local-skills');

const USAGE = `
Usage:
  node sync-skills.mjs [options]

Options:
  --dest <dir>     Target skills directory (default: $XDG_CONFIG_HOME/opencode/skills
                   or ~/.config/opencode/skills)
  --cache <dir>    Cache for upstream git clones (default: OS user cache dir)
  --dry-run        Fetch, stage and validate everything, but do not modify --dest
  -h, --help       Show this help

The script only needs Node.js >= 20 and git. No npm packages are installed.
`;

function fail(message) {
  throw new Error(message);
}

function parseArgs(argv) {
  const opts = { dest: null, cache: null, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--dest' || a === '--cache') {
      const value = argv[++i];
      if (!value || value.startsWith('--')) fail(`Missing value for ${a}`);
      opts[a.slice(2)] = expandHome(value);
    } else {
      fail(`Unknown option: ${a}\n${USAGE}`);
    }
  }
  return opts;
}

function expandHome(value) {
  if (value === '~') return os.homedir();
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return path.join(os.homedir(), value.slice(2));
  }
  return value;
}

function defaultDestDir() {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(configHome, 'opencode', 'skills');
}

function defaultCacheDir() {
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'opencode-skills', 'cache');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Caches', 'opencode-skills');
  }
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  return path.join(base, 'opencode-skills');
}

function runGit(args, { allowFailure = false } = {}) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      maxBuffer: 64 * 1024 * 1024,
    }).trim();
  } catch (err) {
    if (allowFailure) return null;
    const stderr = (err.stderr || err.stdout || '').toString().trim();
    const cmd = `git ${args.join(' ')}`;
    fail(`Command failed: ${cmd}${stderr ? `\n${stderr}` : ''}`);
  }
}

function assertTools() {
  try {
    const version = runGit(['--version']);
    if (!version) fail('git not found');
  } catch {
    fail('git is required but was not found in PATH. Install git and try again.');
  }
}

function loadLock() {
  if (!fs.existsSync(LOCK_PATH)) fail(`Lock file not found: ${LOCK_PATH}`);
  let lock;
  try {
    lock = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
  } catch (err) {
    fail(`Invalid JSON in ${LOCK_PATH}: ${err.message}`);
  }
  if (!Array.isArray(lock.packs) || lock.packs.length === 0) fail('skills.lock.json has no packs');
  const seen = new Set();
  for (const pack of lock.packs) {
    for (const field of ['name', 'repo', 'commit', 'source', 'mode']) {
      if (typeof pack[field] !== 'string' || !pack[field].trim()) {
        fail(`Pack entry is missing "${field}": ${JSON.stringify(pack)}`);
      }
    }
    if (seen.has(pack.name)) fail(`Duplicate pack name in lock: ${pack.name}`);
    seen.add(pack.name);
    if (!/^[0-9a-f]{40}$/i.test(pack.commit)) fail(`Pack "${pack.name}" has invalid commit SHA: ${pack.commit}`);
    if (!['dirs', 'skill'].includes(pack.mode)) fail(`Pack "${pack.name}" has unknown mode: ${pack.mode}`);
    if (pack.name.includes('/') || pack.name.includes('\\') || pack.name === '.' || pack.name === '..') {
      fail(`Pack "${pack.name}" has unsafe name`);
    }
  }
  return lock;
}

function slugForRepo(url) {
  const name = (url.split(/[\\/]/).pop() || 'repo').replace(/\.git$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-');
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 8);
  return `${name}-${hash}`;
}

function ensureRepoAtCommit(repoUrl, commit, cacheDir) {
  const repoDir = path.join(cacheDir, 'repos', slugForRepo(repoUrl));
  if (!fs.existsSync(path.join(repoDir, '.git'))) {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.mkdirSync(repoDir, { recursive: true });
    runGit(['-C', repoDir, 'init', '-q']);
    runGit(['-C', repoDir, 'remote', 'add', 'origin', repoUrl]);
    runGit(['-C', repoDir, 'config', 'core.autocrlf', 'false']);
    runGit(['-C', repoDir, 'config', 'core.eol', 'lf']);
    runGit(['-C', repoDir, 'config', 'core.longpaths', 'true']);
  } else {
    const remote = runGit(['-C', repoDir, 'remote', 'get-url', 'origin'], { allowFailure: true });
    if (remote !== repoUrl) {
      fs.rmSync(repoDir, { recursive: true, force: true });
      return ensureRepoAtCommit(repoUrl, commit, cacheDir);
    }
  }

  let hasCommit = runGit(['-C', repoDir, 'cat-file', '-e', `${commit}^{commit}`], { allowFailure: true }) !== null;
  if (!hasCommit) {
    // Fast path: fetch exactly the pinned commit (GitHub and most hosts allow this).
    const shallow = runGit(
      ['-C', repoDir, 'fetch', '-q', '--depth', '1', 'origin', commit],
      { allowFailure: true },
    );
    if (shallow === null) {
      // Fallback for servers that do not allow fetching an arbitrary SHA directly.
      runGit(['-C', repoDir, 'fetch', '-q', 'origin']);
    }
    hasCommit = runGit(['-C', repoDir, 'cat-file', '-e', `${commit}^{commit}`], { allowFailure: true }) !== null;
    if (!hasCommit) fail(`Commit ${commit} not found in ${repoUrl}`);
  }

  runGit(['-C', repoDir, 'checkout', '-q', '--force', '--detach', commit]);
  runGit(['-C', repoDir, 'clean', '-q', '-ffdx']);
  const head = runGit(['-C', repoDir, 'rev-parse', 'HEAD']);
  if (head.toLowerCase() !== commit.toLowerCase()) {
    fail(`Checkout mismatch for ${repoUrl}: expected ${commit}, got ${head}`);
  }
  return repoDir;
}

function containsSkillMd(dir) {
  try {
    return fs.statSync(path.join(dir, 'SKILL.md')).isFile();
  } catch {
    return false;
  }
}

/** Adds `disable-model-invocation: true` to the YAML frontmatter (before its closing delimiter). */
function patchFrontmatterHidden(filePath) {
  let text = fs.readFileSync(filePath, 'utf8');
  const bom = text.charCodeAt(0) === 0xfeff ? '\uFEFF' : '';
  if (bom) text = text.slice(1);

  const match = text.match(/^---[ \t]*(\r?\n)([\s\S]*?)(\r?\n)---[ \t]*(?=\r?\n|$)/);
  if (!match) fail(`No YAML frontmatter found in ${filePath}`);
  const nl = match[1];
  let body = match[2];

  if (/^disable-model-invocation\s*:/m.test(body)) {
    body = body.replace(/^disable-model-invocation\s*:[^\r\n]*/m, 'disable-model-invocation: true');
  } else {
    body = `${body}${nl}disable-model-invocation: true`;
  }

  const closingStart = match.index + match[0].length - 3; // position of the closing "---"
  const result = `${bom}${text.slice(0, match.index)}---${nl}${body}${nl}---${text.slice(closingStart + 3)}`;
  fs.writeFileSync(filePath, result, 'utf8');
}

function preservePosixModes(src, dst) {
  if (process.platform === 'win32') return;
  const st = fs.lstatSync(src);
  if (st.isSymbolicLink()) return;
  if (st.isDirectory()) {
    for (const entry of fs.readdirSync(src)) preservePosixModes(path.join(src, entry), path.join(dst, entry));
  } else if (st.isFile()) {
    try {
      fs.chmodSync(dst, st.mode & 0o777);
    } catch {
      // Non-fatal: keep default permissions.
    }
  }
}

function copySkillDir(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, force: true });
  preservePosixModes(src, dst);
  if (!containsSkillMd(dst)) fail(`SKILL.md missing after copy: ${src} -> ${dst}`);
}

function renameWithRetry(from, to, attempts = 5) {
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      if (i >= attempts - 1 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150 * (i + 1));
    }
  }
}

function copyPack(pack, repoDir, stageDir) {
  const repoReal = path.resolve(repoDir);
  const sourceDir = path.resolve(repoDir, pack.source);
  if (sourceDir !== repoReal && !sourceDir.startsWith(repoReal + path.sep)) {
    fail(`Pack "${pack.name}" source escapes repository: ${pack.source}`);
  }
  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    fail(`Pack "${pack.name}" source directory not found: ${pack.source} (commit ${pack.commit})`);
  }

  const destPack = path.join(stageDir, pack.name);
  const exclude = new Set(pack.exclude || []);
  const include = Array.isArray(pack.include) && pack.include.length ? new Set(pack.include) : null;
  const renames = pack.renames || {};
  const autoinvoke = Array.isArray(pack.autoinvoke) ? new Set(pack.autoinvoke) : null;

  if (pack.mode === 'skill') {
    if (!containsSkillMd(sourceDir)) fail(`Pack "${pack.name}" source has no SKILL.md: ${pack.source}`);
    copySkillDir(sourceDir, destPack);
    return { copied: 1, hidden: 0, ids: [pack.name] };
  }

  const skillDirs = fs
    .readdirSync(sourceDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== '.git')
    .map((entry) => entry.name)
    .filter((name) => containsSkillMd(path.join(sourceDir, name)))
    .filter((name) => !exclude.has(name))
    .filter((name) => (include ? include.has(name) : true))
    .sort();

  if (skillDirs.length === 0) fail(`Pack "${pack.name}" matched no skills in ${pack.source}`);

  const ids = [];
  let hidden = 0;
  for (const dirName of skillDirs) {
    const targetName = renames[dirName] || dirName;
    if (typeof targetName !== 'string' || !targetName || /[\\/]/.test(targetName) || targetName === '.' || targetName === '..') {
      fail(`Pack "${pack.name}" has invalid target skill name: ${targetName}`);
    }
    const src = path.join(sourceDir, dirName);
    const dst = path.join(destPack, targetName);
    if (fs.existsSync(dst)) fail(`Duplicate skill "${targetName}" while copying pack "${pack.name}"`);
    copySkillDir(src, dst);
    ids.push(targetName);

    if (autoinvoke && !autoinvoke.has(targetName)) {
      patchFrontmatterHidden(path.join(dst, 'SKILL.md'));
      hidden += 1;
    }
  }

  if (autoinvoke) {
    const copied = new Set(ids);
    const missing = [...autoinvoke].filter((id) => !copied.has(id));
    if (missing.length) fail(`Pack "${pack.name}" autoinvoke lists unknown skills: ${missing.join(', ')}`);
  }

  return { copied: skillDirs.length, hidden, ids };
}

function copyLocalSkills(stageDir) {
  if (!fs.existsSync(LOCAL_SKILLS_DIR)) return { copied: 0, ids: [] };
  const entries = fs
    .readdirSync(LOCAL_SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .filter((name) => containsSkillMd(path.join(LOCAL_SKILLS_DIR, name)))
    .sort();
  const localDest = path.join(stageDir, 'local');
  for (const name of entries) {
    const dst = path.join(localDest, name);
    if (fs.existsSync(path.join(stageDir, name))) {
      fail(`Local skill "${name}" conflicts with a managed pack name`);
    }
    copySkillDir(path.join(LOCAL_SKILLS_DIR, name), dst);
  }
  return { copied: entries.length, ids: entries };
}

function readFrontmatter(filePath) {
  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const match = text.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  return match ? match[1] : null;
}

/** Enumerates skills in the staged directory using OpenCode's id rules for our layout. */
function validateStage(stageDir, expected) {
  const skills = [];
  for (const entry of fs.readdirSync(stageDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const entryDir = path.join(stageDir, entry.name);
    if (containsSkillMd(entryDir)) {
      skills.push({ id: entry.name, dir: entryDir });
      continue;
    }
    for (const sub of fs.readdirSync(entryDir, { withFileTypes: true })) {
      if (!sub.isDirectory()) continue;
      const subDir = path.join(entryDir, sub.name);
      if (containsSkillMd(subDir)) skills.push({ id: sub.name, dir: subDir });
    }
  }

  const seen = new Map();
  let advertised = 0;
  let hidden = 0;
  const problems = [];
  for (const skill of skills) {
    if (seen.has(skill.id)) {
      problems.push(`duplicate skill id "${skill.id}": ${seen.get(skill.id)} and ${path.relative(stageDir, skill.dir)}`);
      continue;
    }
    seen.set(skill.id, path.relative(stageDir, skill.dir));
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(skill.id)) {
      problems.push(`non-portable skill id "${skill.id}"`);
    }
    const fm = readFrontmatter(path.join(skill.dir, 'SKILL.md'));
    if (fm === null) {
      problems.push(`missing frontmatter: ${path.relative(stageDir, skill.dir)}`);
      continue;
    }
    if (!/^description\s*:\s*\S/m.test(fm)) {
      problems.push(`missing description: ${skill.id}`);
    }
    const isHidden =
      /^disable-model-invocation\s*:\s*true\s*$/m.test(fm) ||
      /^\s+opencode\/autoinvoke\s*:\s*false\s*$/m.test(fm);
    if (isHidden) hidden += 1;
    else advertised += 1;
  }

  if (problems.length) {
    fail(`Validation failed:\n  - ${problems.join('\n  - ')}`);
  }
  if (expected) {
    if (typeof expected.total === 'number' && skills.length !== expected.total) {
      fail(`Expected ${expected.total} skills, staged ${skills.length}. Update "expected" in skills.lock.json if the change is intentional.`);
    }
    if (typeof expected.advertised === 'number' && advertised !== expected.advertised) {
      fail(`Expected ${expected.advertised} advertised skills, got ${advertised}. Update "expected" in skills.lock.json if the change is intentional.`);
    }
  }

  return { total: skills.length, advertised, hidden };
}

function copyUnmanagedEntries(destDir, stageDir, managedNames) {
  if (!fs.existsSync(destDir)) return 0;
  let kept = 0;
  for (const entry of fs.readdirSync(destDir)) {
    if (managedNames.has(entry)) continue;
    const src = path.join(destDir, entry);
    const dst = path.join(stageDir, entry);
    if (fs.existsSync(dst)) fail(`Unmanaged entry "${entry}" in target conflicts with staged skills`);
    fs.cpSync(src, dst, { recursive: true, force: true });
    kept += 1;
  }
  return kept;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE.trim());
    return;
  }

  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor < 20) {
    fail(`Node.js 20 or newer is required (found ${process.versions.node}). Install Node.js LTS and run again.`);
  }

  assertTools();
  const lock = loadLock();
  const destDir = path.resolve(opts.dest || defaultDestDir());
  const cacheDir = path.resolve(opts.cache || defaultCacheDir());
  const managedNames = new Set([...lock.packs.map((p) => p.name), 'local']);

  fs.mkdirSync(cacheDir, { recursive: true });
  const destParent = path.dirname(destDir);
  fs.mkdirSync(destParent, { recursive: true });

  const stageDir = fs.mkdtempSync(path.join(destParent, '.skills-staging-'));
  let stageRemoved = false;
  const cleanupStage = () => {
    if (!stageRemoved) {
      try {
        fs.rmSync(stageDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
      } catch {
        // Best effort.
      }
      stageRemoved = true;
    }
  };

  try {
    console.log(`Target: ${destDir}`);
    console.log(`Cache:  ${cacheDir}`);

    const repoDirs = new Map();
    const packStats = [];
    for (const pack of lock.packs) {
      const key = `${pack.repo}\n${pack.commit}`;
      let repoDir = repoDirs.get(key);
      if (!repoDir) {
        console.log(`Fetching ${pack.repo} @ ${pack.commit.slice(0, 12)} ...`);
        repoDir = ensureRepoAtCommit(pack.repo, pack.commit, cacheDir);
        repoDirs.set(key, repoDir);
      }
      const stats = copyPack(pack, repoDir, stageDir);
      packStats.push({ name: pack.name, ...stats });
    }

    // Validate the pinned upstream set against lock.expected before adding user-owned skills.
    const managedTotals = validateStage(stageDir, lock.expected);

    const local = copyLocalSkills(stageDir);
    if (local.copied > 0) packStats.push({ name: 'local-skills', copied: local.copied, hidden: 0, ids: local.ids });
    const totals = local.copied > 0 ? validateStage(stageDir, null) : managedTotals;

    const keptUnmanaged = opts.dryRun ? 0 : copyUnmanagedEntries(destDir, stageDir, managedNames);

    console.log('');
    for (const pack of packStats) {
      const hiddenNote = pack.hidden ? `, ${pack.hidden} hidden` : '';
      const autoNote = pack.copied - pack.hidden;
      console.log(`  ${pack.name.padEnd(20)} ${String(pack.copied).padStart(4)} skills  (${autoNote} advertised${hiddenNote})`);
    }
    if (keptUnmanaged > 0) console.log(`  ${'(unmanaged kept)'.padEnd(20)} ${String(keptUnmanaged).padStart(4)} entries`);

    if (opts.dryRun) {
      cleanupStage();
      console.log(`\nDry run OK: ${totals.total} skills validated (${totals.advertised} advertised, ${totals.hidden} hidden). Nothing was written to ${destDir}.`);
      return;
    }

    // Swap the fully-built staging folder into place. Unmanaged entries were copied in above.
    let movedOld = false;
    let backupDir = null;
    if (fs.existsSync(destDir)) {
      backupDir = `${destDir}.backup-${Date.now()}`;
      renameWithRetry(destDir, backupDir);
      movedOld = true;
    }
    try {
      renameWithRetry(stageDir, destDir);
      stageRemoved = true;
    } catch (err) {
      if (movedOld && backupDir && fs.existsSync(backupDir) && !fs.existsSync(destDir)) {
        try {
          renameWithRetry(backupDir, destDir);
        } catch {
          // Leave backup in place; the error below explains what happened.
        }
      }
      throw new Error(`Could not move staged skills into ${destDir}: ${err.message}`);
    }
    if (movedOld && backupDir) {
      try {
        fs.rmSync(backupDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        console.warn(`Warning: could not remove old backup ${backupDir} (files may be locked by a running app). Remove it manually later.`);
      }
    }

    console.log(`\nInstalled ${totals.total} skills (${totals.advertised} advertised, ${totals.hidden} hidden) to ${destDir}`);
    console.log('Reload OpenCode with /reload or open a new session to pick up the skills.');
  } finally {
    cleanupStage();
  }
}

main();
