import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as sdk from '@voltras/node-sdk';
import { WRITERS } from './client-writers';

const ROOT = join(__dirname, '..');
const SDK_CLIENT_FILES = ['src/link/native-adapter.ts', 'src/link/unit-link.ts'];

const sources = [
  'index.ts',
  ...readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.[jt]sx?$/.test(name))
    .map((name) => join('src', name)),
].map((path) => ({
  path: relative(ROOT, join(ROOT, path)),
  text: readFileSync(join(ROOT, path), 'utf8'),
}));

const FORBIDDEN = [
  ...Object.keys(WRITERS),
  ...Object.keys(sdk).filter((name) => /^get\w+Command$/.test(name)),
  'Workout',
  'Auth',
  'Init',
  'getAdapter',
  'setAdapter',
  'immediateWrite',
];

test('no setter, start or guided-load name appears in the app', () => {
  const word = new RegExp(`\\b(${FORBIDDEN.join('|')})\\b`, 'g');

  const found = sources.flatMap(({ path, text }) =>
    [...text.matchAll(word)].map(([name]) => `${path}: ${name}`)
  );

  expect(sources.length).toBeGreaterThan(8);
  expect(found).toEqual([]);
});

test('only the two link files import SDK values, and only one makes a client', () => {
  const valueImport = /import (?!type\b)[^;]*from '@voltras\/node-sdk[^']*'/;
  const importers = sources.filter(({ text }) => valueImport.test(text)).map(({ path }) => path);
  const makers = sources.filter(({ text }) => /new \w*(Client|Manager)\b/.test(text));

  expect(importers.sort()).toEqual(SDK_CLIENT_FILES);
  expect(makers.map(({ path }) => path)).toEqual(['src/link/unit-link.ts']);
});
