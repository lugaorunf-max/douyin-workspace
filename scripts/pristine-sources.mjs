import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const groups = await Promise.all(entries.map((entry) => {
    const path = prefix + entry.name;
    if (entry.isDirectory()) return listFiles(new URL(`${entry.name}/`, directory), `${path}/`);
    if (!entry.isFile()) throw new Error(`Unexpected entry in vendored source: ${path}`);
    return [path];
  }));
  return groups.flat().sort();
}

export async function verifyPristineSources(vendor, names) {
  const lock = JSON.parse(await readFile(new URL('pristine-lock.json', vendor), 'utf8'));
  for (const [name, project] of Object.entries(lock.projects)) {
    if (names && !names.includes(name)) continue;
    const source = new URL(`${name}/`, vendor);
    const expected = Object.keys(project.files).sort();
    const actual = await listFiles(source);
    if (expected.join('\n') !== actual.join('\n')) {
      throw new Error(`Vendored files do not match ${name} at ${project.commit}`);
    }
    await Promise.all(expected.map(async (path) => {
      const bytes = await readFile(new URL(path, source));
      const digest = createHash('sha256').update(bytes).digest('hex');
      if (digest !== project.files[path]) {
        throw new Error(`Upstream source changed: ${name}/${path} (${project.commit})`);
      }
    }));
  }
  return lock;
}
