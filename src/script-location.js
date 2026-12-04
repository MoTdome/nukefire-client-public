'use strict';

const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { ScriptStore, normalizeScriptRequest } = require('./script-store');

// Main-process-owned preference. Renderer settings snapshots cannot overwrite it.
class ScriptLocation {
  constructor({ documentsDirectory, baseDirectory }) {
    this.documentsDirectory = documentsDirectory;
    this.configPath = path.join(baseDirectory, 'tintin-script-location.json');
    this.store = new ScriptStore({ documentsDirectory });
    this.store.locationRevision = randomUUID();
    this.queue = Promise.resolve();
    this.loadError = '';
  }
  async load() {
    try {
      const config = JSON.parse(await fs.readFile(this.configPath, 'utf8'));
      if (typeof config.directory !== 'string' || (config.directory && !path.isAbsolute(config.directory))) throw new Error('Invalid script directory preference.');
      if (config.directory && !/^[0-9a-f-]{36}$/u.test(config.marker || '')) throw new Error('Invalid script directory identity.');
      this.store = new ScriptStore({ documentsDirectory: this.documentsDirectory, directory: config.directory, locationMarker: config.marker });
      this.store.locationRevision = randomUUID();
    } catch (error) {
      if (error.code !== 'ENOENT') this.loadError = `Unable to read the TinTin location preference: ${error.message}. Choose a folder or restore the default to repair it.`;
    }
  }
  enqueue(task) {
    const pending = this.queue.then(task);
    this.queue = pending.catch(() => {});
    return pending;
  }
  run(task, expectedLocation) {
    return this.enqueue(async () => {
      if (this.loadError) return { ok: false, error: this.loadError, info: this.store.getInfo() };
      if (expectedLocation && expectedLocation !== this.store.locationRevision) return { ok: false, error: 'TinTin script location changed during this operation. Retry from the new directory.', info: this.store.getInfo() };
      try { return await task(this.store); }
      catch (error) { return { ok: false, error: error.message, info: this.store.getInfo() }; }
    });
  }
  status() {
    return this.run(async (store) => {
      await store.ensureDirectory();
      await fs.access(store.directory, constants.R_OK | constants.W_OK);
      return { ok: true, info: store.getInfo() };
    });
  }
  async persist(directory, marker) {
    await fs.mkdir(path.dirname(this.configPath), { recursive: true });
    const tmp = `${this.configPath}.${randomUUID()}.tmp`;
    try {
      const handle = await fs.open(tmp, 'wx', 0o600);
      try {
        await handle.writeFile(JSON.stringify({ directory, marker }, null, 2) + '\n');
        await handle.sync();
      } finally { await handle.close(); }
      await fs.rename(tmp, this.configPath);
    } finally { await fs.unlink(tmp).catch(() => {}); }
  }
  change(directory, mode, onChanged = () => {}) {
    return this.enqueue(async () => {
      const old = this.store;
      const next = new ScriptStore({ documentsDirectory: this.documentsDirectory, directory });
      next.locationRevision = randomUUID();
      const created = [];
      let committed = false;
      try {
        if (!['use', 'copy', 'move'].includes(mode)) throw new Error('Invalid transfer option.');
        if (this.loadError && mode !== 'use') throw new Error('Location preference is unreadable. Choose Use selected folder to repair it without transferring files.');
        await next.ensureDirectory();
        // Probe actual write access without modifying any existing file.
        const probe = path.join(next.directory, `.nukefire-probe-${randomUUID()}`);
        await fs.writeFile(probe, '', { flag: 'wx', mode: 0o600 });
        await fs.unlink(probe);
        const targetReal = await fs.realpath(next.directory);
        const sourceReal = await fs.realpath(old.directory).catch(() => null);
        if (next.customDirectory) {
          // A missing mount may leave an ordinary local directory at the old path.
          // Require an identity marker on every subsequent operation; never recreate it automatically.
          if (sourceReal === targetReal && old.locationMarker && await old.ensureDirectory().then(() => true, () => false)) {
            next.locationMarker = old.locationMarker;
          } else {
            next.locationMarker = randomUUID();
            await fs.writeFile(path.join(next.directory, `.nukefire-script-location-${next.locationMarker}`), '', { flag: 'wx', mode: 0o600 });
          }
          await next.ensureDirectory();
        }
        const transfers = [];
        if (mode !== 'use') await old.ensureDirectory();
        if (mode !== 'use' && sourceReal !== targetReal) {
          await old.ensureDirectory();
          const entries = await fs.readdir(old.directory, { withFileTypes: true });
          const files = entries.filter(entry => entry.isFile() && normalizeScriptRequest(entry.name) === entry.name);
          const destinationNames = new Set((await fs.readdir(next.directory)).map(name => name.toLocaleLowerCase()));
          for (const entry of files) {
            const key = entry.name.toLocaleLowerCase();
            if (destinationNames.has(key)) throw new Error(`Destination already contains ${entry.name}; no scripts were replaced. Choose another folder or Use selected folder.`);
            destinationNames.add(key);
          }
          for (const entry of files) {
            const source = path.join(old.directory, entry.name);
            const target = path.join(next.directory, entry.name);
            const stat = await fs.lstat(source);
            if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${entry.name} changed during transfer.`);
            await old.ensureDirectory();
            await next.ensureDirectory();
            const digest = await hash(source);
            // Exclusive open and no-follow on the source avoids copying symlink targets.
            const sourceHandle = await fs.open(source, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
            try {
              if (!(await sourceHandle.stat()).isFile()) throw new Error(`${entry.name} is not a regular file.`);
              const targetHandle = await fs.open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
              created.push(target);
              try {
                for await (const chunk of sourceHandle.createReadStream({ autoClose: false })) await targetHandle.writeFile(chunk);
                await targetHandle.sync();
              } finally { await targetHandle.close(); }
            } finally { await sourceHandle.close(); }
            if (await hash(target) !== digest || await hash(source) !== digest) throw new Error(`Verification failed for ${entry.name}.`);
            transfers.push({ source, target, digest, name: entry.name, stat });
          }
        }
        await next.ensureDirectory();
        await this.persist(next.customDirectory, next.locationMarker);
        this.store = next;
        this.loadError = '';
        committed = true;
        onChanged(next);
        const retained = [];
        if (mode === 'move') {
          for (const file of transfers) {
            try {
              // Recheck both copies before deletion. If either changed, retain the original.
              await old.ensureDirectory();
              await next.ensureDirectory();
              if (await hash(file.source) !== file.digest || await hash(file.target) !== file.digest) throw new Error('File changed');
              const current = await fs.lstat(file.source);
              if (!current.isFile() || current.isSymbolicLink() || current.dev !== file.stat.dev || current.ino !== file.stat.ino || current.size !== file.stat.size || current.mtimeMs !== file.stat.mtimeMs || current.ctimeMs !== file.stat.ctimeMs) throw new Error('Original changed');
              await fs.unlink(file.source);
            } catch { retained.push(file.name); }
          }
        }
        return { ok: true, info: next.getInfo(), transferred: transfers.length, retained, message: `Script location saved. ${transfers.length} file(s) transferred.${retained.length ? ` Originals retained for ${retained.join(', ')}; remove them manually if appropriate.` : ''}` };
      } catch (error) {
        // Never delete any originals on a failed transfer. Keep partial destination copies too:
        // an external editor or sync service may already have changed them.
        return { ok: false, error: `${error.message}${created.length && !committed ? ' Original files were retained; partial destination copies may remain.' : ''}`, info: this.store.getInfo() };
      }
    });
  }
}
async function hash(filename) {
  const handle = await fs.open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    if (!(await handle.stat()).isFile()) throw new Error('Not a regular file');
    const digest = createHash('sha256');
    for await (const chunk of handle.createReadStream({ autoClose: false })) digest.update(chunk);
    return digest.digest('hex');
  } finally { await handle.close(); }
}
module.exports = { ScriptLocation };
