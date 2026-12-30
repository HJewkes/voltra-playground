import { EventLog, LOG_HEADER } from '../src/link/event-log';

const AT = Date.UTC(2030, 0, 1);

test('earlier rows are still there after the app is opened again', () => {
  let saved = '';
  const store = { read: () => saved, append: (row: string) => void (saved += row) };
  new EventLog(store, () => AT).record('mark', { count: 1 });

  const reopened = new EventLog(store, () => AT);
  reopened.record('app_opened');

  expect(reopened.text()).toBe(
    `${LOG_HEADER}2030-01-01T00:00:00.000Z,,mark,1,,active\n` +
      '2030-01-01T00:00:00.000Z,,app_opened,,,active\n'
  );
});

test('rows that cannot be saved are kept, exported and saved later', () => {
  let full = true;
  let saved = '';
  const append = (row: string) => {
    if (full) throw new Error('disk full');
    saved += row;
  };
  const log = new EventLog({ read: () => saved, append }, () => AT);
  log.record('mark', { count: 1 });
  expect(log.saveFailed).toBe(true);
  expect(log.text()).toContain('mark,1');

  full = false;
  log.record('mark', { count: 2 });

  expect(log.saveFailed).toBe(false);
  expect(saved.trim().split('\n')).toHaveLength(2);
});
