'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ScriptLocation } = require('../src/script-location');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nf-script-location-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const options = { documentsDirectory: path.join(root, 'Documents'), baseDirectory: path.join(root, 'User Data') };
  const location = new ScriptLocation(options);
  await location.load();
  await location.store.ensureDirectory();
  const target = path.join(root, 'External drive', 'TinTin');
  await fs.mkdir(target, { recursive: true });
  return { root, options, location, target, original: location.store.directory };
}

test('copy transfers existing supported files without overwriting originals; writes and restarts follow the new folder', async t => {
  const { options, location, target, original } = await fixture(t);
  await location.store.write('main', '#alias {k} {kill %1}\n');
  const data = Buffer.alloc(200_000, 42);
  await fs.writeFile(path.join(original, 'large.txt'), data);
  await fs.writeFile(path.join(original, 'not-a-script.js'), 'ignored');
  await fs.mkdir(path.join(original, 'nested'));
  await fs.writeFile(path.join(original, 'nested', 'another.tin'), 'ignored');
  const response = await location.change(target, 'copy');
  assert.equal(response.ok, true, response.error);
  assert.equal(response.transferred, 2);
  assert.equal(await fs.readFile(path.join(original, 'main.tin'), 'utf8'), '#alias {k} {kill %1}\n');
  assert.deepEqual(await fs.readFile(path.join(target, 'large.txt')), data);
  assert.deepEqual(await location.store.list(), ['large.txt', 'main.tin']);
  const restarted = new ScriptLocation(options);
  await restarted.load();
  assert.equal((await restarted.status()).ok, true);
  assert.equal(restarted.store.directory, target);
  assert.equal((await restarted.run(store => store.write('other', '#nop other'))).ok, true);
  assert.equal(await fs.readFile(path.join(target, 'other.tin'), 'utf8'), '#nop other');
  await assert.rejects(fs.stat(path.join(original, 'other.tin')), { code: 'ENOENT' });
});

test('move removes only verified supported originals and preserves other files', async t => {
  const { location, target, original } = await fixture(t);
  await location.store.write('main', '#nop original');
  await fs.writeFile(path.join(original, 'other.bin'), 'keep');
  const result = await location.change(target, 'move');
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.retained, []);
  assert.equal(await fs.readFile(path.join(target, 'main.tin'), 'utf8'), '#nop original');
  await assert.rejects(fs.stat(path.join(original, 'main.tin')), { code: 'ENOENT' });
  assert.equal(await fs.readFile(path.join(original, 'other.bin'), 'utf8'), 'keep');
});

test('case-insensitive destination conflict aborts move without touching either script', async t => {
  const { location, target, original } = await fixture(t);
  await location.store.write('main', '#nop source');
  await fs.writeFile(path.join(target, 'MAIN.TIN'), '#nop destination');
  const result = await location.change(target, 'move');
  assert.equal(result.ok, false);
  assert.match(result.error, /already contains/);
  assert.equal(location.store.directory, original);
  assert.equal(await fs.readFile(path.join(original, 'main.tin'), 'utf8'), '#nop source');
  assert.equal(await fs.readFile(path.join(target, 'MAIN.TIN'), 'utf8'), '#nop destination');
});

test('disconnected or replaced mount fails closed, keeps preference and never writes locally', async t => {
  const { options, location, target, original } = await fixture(t);
  assert.equal((await location.change(target, 'use')).ok, true);
  const disconnected = `${target}-disconnected`;
  await fs.rename(target, disconnected);
  const restarted = new ScriptLocation(options);
  await restarted.load();
  assert.equal(restarted.store.directory, target);
  assert.equal((await restarted.run(store => store.write('bad', '#nop no'))).ok, false);
  await assert.rejects(fs.stat(target), { code: 'ENOENT' });
  await fs.mkdir(target); // a mount point may still exist on the internal disk
  assert.equal((await restarted.run(store => store.write('bad', '#nop no'))).ok, false);
  assert.deepEqual(await fs.readdir(target), []);
  await assert.rejects(fs.stat(path.join(original, 'bad.tin')), { code: 'ENOENT' });
  await fs.rmdir(target);
  await fs.rename(disconnected, target);
  assert.equal((await restarted.status()).ok, true);
  assert.equal((await restarted.run(store => store.write('good', '#nop yes'))).ok, true);
});

test('use existing folder and explicit restore default do not migrate or erase files', async t => {
  const { options, location, target, original } = await fixture(t);
  await location.store.write('local', '#nop local');
  await fs.writeFile(path.join(target, 'external.tin'), '#nop external');
  assert.equal((await location.change(target, 'use')).ok, true);
  assert.equal((await location.store.read('external')).ok, true);
  assert.equal((await location.store.read('local')).ok, false);
  await fs.rename(target, `${target}-offline`);
  assert.equal((await location.change('', 'use')).ok, true);
  const restarted = new ScriptLocation(options);
  await restarted.load();
  assert.equal(restarted.store.directory, original);
  assert.equal((await restarted.store.read('local')).ok, true);
});

test('copy or move to the same physical directory never deletes files', async t => {
  const { location, original } = await fixture(t);
  await location.store.write('main', '#nop keep');
  const result = await location.change(original, 'move');
  assert.equal(result.ok, true, result.error);
  assert.equal(result.transferred, 0);
  assert.equal((await location.store.read('main')).ok, true);
  assert.equal((await location.change('', 'move')).ok, true);
  assert.equal((await location.store.read('main')).ok, true);
});

test('script operations queued before a move finish before the migration starts', async t => {
  const { location, target, original } = await fixture(t);
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const write = location.run(async store => {
    await blocked;
    return store.write('queued', '#nop queued');
  });
  const move = location.change(target, 'move');
  const read = location.run(store => store.read('queued'));
  release();
  assert.equal((await write).ok, true);
  assert.equal((await move).ok, true);
  assert.equal((await read).ok, true);
  await assert.rejects(fs.stat(path.join(original, 'queued.tin')), { code: 'ENOENT' });
});

test('a corrupt saved preference fails closed until the player explicitly chooses a folder', async t => {
  const { options, location, target, original } = await fixture(t);
  await fs.mkdir(options.baseDirectory, { recursive: true });
  await fs.writeFile(location.configPath, '{corrupted');
  const restarted = new ScriptLocation(options);
  await restarted.load();
  assert.equal((await restarted.run(store => store.write('bad', '#nop bad'))).ok, false);
  await assert.rejects(fs.stat(path.join(original, 'bad.tin')), { code: 'ENOENT' });
  assert.equal((await restarted.change(target, 'copy')).ok, false);
  assert.equal((await restarted.change(target, 'use')).ok, true);
  assert.equal((await restarted.status()).ok, true);
});

test('a configuration save failure during move leaves the old directory and all originals intact', async t => {
  const { location, target, original } = await fixture(t);
  await location.store.write('main', '#nop keep');
  location.persist = async () => { throw new Error('simulated disk failure'); };
  const result = await location.change(target, 'move');
  assert.equal(result.ok, false);
  assert.match(result.error, /Original files were retained/);
  assert.equal(location.store.directory, original);
  assert.equal((await location.store.read('main')).ok, true);
  assert.equal(await fs.readFile(path.join(target, 'main.tin'), 'utf8'), '#nop keep');
});


test('nested operations carrying an earlier folder revision fail instead of reading or writing the new folder', async t => {
  const { location, target } = await fixture(t);
  await location.store.write('main', '#nop old');
  const read = await location.run(store => store.read('main'));
  await fs.writeFile(path.join(target, 'main.tin'), '#nop new');
  assert.equal((await location.change(target, 'use')).ok, true);
  assert.equal((await location.run(store => store.read('main'), read.info.locationRevision)).ok, false);
  assert.equal((await location.run(store => store.write('main', '#nop old'), read.info.locationRevision)).ok, false);
  assert.equal(await fs.readFile(path.join(target, 'main.tin'), 'utf8'), '#nop new');
});

test('reselecting a custom folder repairs a missing marker only with explicit use mode', async t => {
  const { location, target } = await fixture(t);
  assert.equal((await location.change(target, 'use')).ok, true);
  await fs.unlink(path.join(target, `.nukefire-script-location-${location.store.locationMarker}`));
  assert.equal((await location.status()).ok, false);
  assert.equal((await location.change(target, 'copy')).ok, false);
  assert.equal((await location.change(target, 'use')).ok, true);
  assert.equal((await location.status()).ok, true);
});

test('script location controls are keyboard reachable, labeled, and report status politely through narrow IPC', async () => {
  const root = path.join(__dirname, '..');
  const html = await fs.readFile(path.join(root, 'renderer/index.html'), 'utf8');
  const preload = await fs.readFile(path.join(root, 'preload.js'), 'utf8');
  const main = await fs.readFile(path.join(root, 'main.js'), 'utf8');
  assert.match(html, /<label for="tintin-location-path">/u);
  assert.match(html, /<label for="tintin-location-mode">/u);
  for (const id of ['change', 'default', 'open', 'retry']) assert.match(html, new RegExp(`<button id="tintin-location-${id}" type="button">`, 'u'));
  assert.match(html, /id="tintin-location-status"[^>]*role="status" aria-live="polite"/u);
  assert.match(preload, /changeTinTinScriptLocation: \(mode, restoreDefault\)/u);
  assert.match(main, /properties: \['openDirectory', 'createDirectory'\]/u);
  assert.match(main, /buttons: \['Cancel', 'Move Scripts'\], defaultId: 0, cancelId: 0/u);
});
