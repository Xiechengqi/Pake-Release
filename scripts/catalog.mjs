import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const upstream = 'tw93/Pake';
export const repository = process.env.GITHUB_REPOSITORY || 'Xiechengqi/Pake-Release';
export const stable = /^V\d+\.\d+\.\d+$/;
export const platforms = {
  macos: { os: 'darwin', arch: 'universal', formats: ['dmg'] },
  'windows-x64': { os: 'win32', arch: 'x64', formats: ['msi'] },
  'windows-arm64': { os: 'win32', arch: 'arm64', formats: ['msi'] },
  'linux-x64': { os: 'linux', arch: 'x64', formats: ['deb', 'AppImage'] },
};

export function validateApps(apps) {
  assert(Array.isArray(apps) && apps.length, 'apps.json must contain at least one app');
  const names = new Set();
  for (const app of apps) {
    for (const key of Object.keys(app)) {
      assert(['name', 'label', 'url', 'width', 'height', 'newWindow', 'incognito', 'enableFind'].includes(key),
        `Unknown setting: ${key}`);
    }
    assert.match(app.name, /^[A-Za-z][A-Za-z0-9-]{0,47}$/);
    const id = app.name.toLowerCase();
    assert(!names.has(id) && !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(id), `Invalid or duplicate name: ${id}`);
    names.add(id);
    if (app.label !== undefined) assert.match(app.label, /^[^\x00-\x1f]{1,48}$/u);
    const url = new URL(app.url);
    assert(url.protocol === 'https:' && !url.username && !url.password, 'Expected public HTTPS URL');
    assert(!/(^|\.)wx\.qq\.com\.?$/i.test(url.hostname), 'Unsupported sign-in host');
    for (const key of ['width', 'height']) {
      if (key in app) assert(Number.isInteger(app[key]) && app[key] > 0, `Invalid ${key}`);
    }
    for (const key of ['newWindow', 'incognito', 'enableFind']) {
      if (key in app) assert.equal(typeof app[key], 'boolean', key);
    }
  }
  return apps;
}

export const apps = validateApps(JSON.parse(readFileSync(new URL('../apps.json', import.meta.url))));
export const sha256 = data => createHash('sha256').update(data).digest('hex');

export function releaseTag(version, list = apps) {
  assert.match(version, stable);
  return `pake-${version}-${sha256(JSON.stringify(list)).slice(0, 10)}`;
}

export function filename(app, platform, format) {
  return `${app.name}-${platform}.${format}`;
}

export function inventory(list) {
  return list.flatMap(app => Object.entries(platforms).flatMap(([key, platform]) =>
    platform.formats.map(format => filename(app, key, format))));
}
