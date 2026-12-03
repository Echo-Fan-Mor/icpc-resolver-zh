import { randomUUID } from 'node:crypto';
import { lstat, readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';

const standardFeeds = ['event-feed.ndjson', 'event-feed.json', 'events.xml'];
const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml' };

export async function packageDirectory(file) {
  if ((await stat(file)).isDirectory()) return realpath(file);
  if (standardFeeds.includes(basename(file))) return realpath(dirname(file));
  return null;
}

async function images(root, collection, id, key) {
  if (!root || !id || id === '.' || id === '..' || !/^[\p{L}\p{N}_.-]{1,128}$/u.test(id)) return [];
  try {
    const folder = join(root, collection, id);
    if (await realpath(folder) !== resolve(folder)) return [];
    const files = [];
    for (const entry of (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const extension = extname(entry.name).toLowerCase();
      if (!entry.isFile() || !mime[extension] || !new RegExp(`^${key}(?:[._-].*)?$`, 'i').test(basename(entry.name, extname(entry.name)))) continue;
      const path = join(folder, entry.name);
      if ((await lstat(path)).size > 8 * 1024 * 1024 || !(await realpath(path)).startsWith(root + sep)) continue;
      files.push({ path, type: mime[extension], name: entry.name.toLowerCase() });
    }
    return files;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) return [];
    throw error;
  }
}

export async function addMedia(file, initial, ceremony) {
  const root = await packageDirectory(file);
  const assets = new Map();
  const photos = new Map();
  const logos = new Map();
  function publish(asset, teamId = null) {
    if (!asset) return null;
    const key = randomUUID();
    assets.set(key, { path: asset.path, type: asset.type, teamId });
    return '/media/reveal/' + key;
  }
  await Promise.all(initial.rows.map(async row => {
    if (row.organizationId && !logos.has(row.organizationId)) {
      logos.set(row.organizationId, images(root, 'organizations', row.organizationId, 'logo').then(files => {
        const fallback = files.find(image => /^logo\.[a-z]+$/.test(image.name));
        const light = files.find(image => /^logo[._-]light[._-]/.test(image.name));
        const dark = files.find(image => /^logo[._-]dark[._-]/.test(image.name));
        const select = (match, other) => match ?? fallback ?? files.find(image => image !== other) ?? other;
        return { light: publish(select(light, dark)), dark: publish(select(dark, light)) };
      }));
    }
    row.logos = await logos.get(row.organizationId);
    delete row.organizationId;
    if (ceremony) {
      const [photo] = await images(root, 'teams', row.id, 'photo');
      if (photo) photos.set(row.id, publish(photo, row.id));
    }
  }));
  return { assets, photos };
}
