import { VoltraClient } from '@voltras/node-sdk';
import { isCoreStateRead } from '@voltras/node-sdk/testing';
import { LinkSession, RUN_LENGTH_MS, controlsFor } from '../src/link/link-session';
import { FakeUnit, advance, memoryStore } from './fake-unit';

let session: LinkSession;
let units: FakeUnit[];
let store: ReturnType<typeof memoryStore>;
let ticking: ReturnType<typeof setInterval>;
let configure: (unit: FakeUnit) => void;

const events = () => store.rows().map(([, unit, event]) => (unit ? `${unit} ${event}` : event));
const rowsFor = (event: string) => store.rows().filter((row) => row[2] === event);
const live = () => units.filter((unit) => unit.connects > 0);

async function connect(id: string) {
  const connecting = session.connect(id);
  await advance(5000);
  await connecting;
  return live().at(-1)!;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  units = [];
  store = memoryStore();
  configure = (unit) => {
    unit.still = true;
  };
  const createAdapter = () => {
    const unit = new FakeUnit();
    configure(unit);
    units.push(unit);
    return unit;
  };
  session = new LinkSession({ createAdapter, store });
  ticking = setInterval(() => session.tick(), 1000);
});
afterEach(() => {
  clearInterval(ticking);
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('nothing happens without a tap', () => {
  test('an open app neither scans nor connects', async () => {
    session.setAppPhase('background');
    await advance(10 * 60_000);
    session.setAppPhase('active');
    await advance(10 * 60_000);

    expect(units).toEqual([]);
  });

  test('a scan connects to nothing', async () => {
    const scanning = session.scan();
    await advance(1000);
    await scanning;
    await advance(60_000);

    expect(session.status().found).toHaveLength(1);
    expect(live()).toEqual([]);
  });

  test('a lost link stays lost, also when the app comes back', async () => {
    const unit = await connect('one');
    unit.simulateUnexpectedDisconnect();
    session.setAppPhase('background');
    session.setAppPhase('active');
    await advance(10 * 60_000);

    expect(session.status().units.A.phase).toBe('disconnected');
    expect(live()).toHaveLength(1);
    expect(unit.connects).toBe(1);
  });
});

describe('state requests', () => {
  test('exactly one goes out every 15 s, and nothing else', async () => {
    const unit = await connect('one');
    const sent = unit.writes.length;
    await advance(5 * 60_000);

    const later = unit.writes.slice(sent);
    expect(later.every(isCoreStateRead)).toBe(true);
    expect(later.length).toBeGreaterThanOrEqual(18);
    expect(later.length).toBeLessThanOrEqual(20);
    expect(events()).not.toContain('A write_refused');
  });

  test('only messages really received count as answers', async () => {
    const unit = await connect('one');
    await advance(20_000);
    const { answered } = session.status().units.A;
    unit.silent = true;
    await advance(60_000);

    const status = session.status().units.A;
    expect(status.answered).toBe(answered);
    expect(status.requests).toBeGreaterThan(answered + 2);
    expect(status.quiet).toBe(true);
    expect(rowsFor('no_answer')).toHaveLength(1);
  });

  test('a silence that ends is logged with its length', async () => {
    const unit = await connect('one');
    unit.silent = true;
    await advance(60_000);
    unit.silent = false;
    await advance(16_000);

    expect(Number(rowsFor('heard_again')[0]![4])).toBeGreaterThan(30);
    expect(session.status().units.A.quiet).toBe(false);
  });

  test('a request that cannot be sent ends the connection', async () => {
    const unit = await connect('one');
    unit.simulateWriteFailure();
    await advance(20_000);

    expect(events()).toEqual(expect.arrayContaining(['A request_failed', 'A connection_lost']));
    expect(unit.isConnected()).toBe(false);
  });
});

describe('disconnects', () => {
  test('one in the background is logged as background', async () => {
    const unit = await connect('one');
    session.setAppPhase('background');
    unit.simulateUnexpectedDisconnect();

    expect(rowsFor('connection_lost')).toEqual([
      [expect.any(String), 'A', 'connection_lost', '', '', 'background'],
    ]);
  });

  test('a tap ends one unit, writes nothing and leaves the other connected', async () => {
    const first = await connect('one');
    const second = await connect('two');
    const sent = first.writes.length;
    await session.disconnect('A');
    await advance(1000);

    expect(first.isConnected()).toBe(false);
    expect(first.writes).toHaveLength(sent);
    expect(second.isConnected()).toBe(true);
    expect(events()).toContain('A disconnected_by_tap');
    expect(events()).not.toContain('A connection_lost');
    expect(session.status().units.B.phase).toBe('connected');
  });

  test('a link that drops while connecting is a failed connect', async () => {
    const connecting = session.connect('one');
    await advance(500);
    units[0]!.simulateUnexpectedDisconnect();
    await advance(40_000);
    await connecting;

    expect(events()).toContain('A connect_failed');
    expect(session.status().units.A.phase).toBe('disconnected');
  });

  test('a unit that never accepts is hung up', async () => {
    configure = (unit) => {
      unit.silent = true;
    };
    const connecting = session.connect('one');
    await advance(40_000);
    await connecting;

    expect(session.status().units.A.failure).toBe('CONNECTION_REFUSED');
    expect(units[0]!.isConnected()).toBe(false);
  });

  test('a unit keeps its letter when it is connected again by hand', async () => {
    const first = await connect('one');
    await connect('two');
    first.simulateUnexpectedDisconnect();
    await connect('one');

    expect(session.status().units.A.phase).toBe('connected');
    expect(events().filter((event) => event === 'A connected')).toHaveLength(2);
  });
});

test('a run ends after 60 minutes with drops and the largest gap per unit', async () => {
  await connect('one');
  const second = await connect('two');
  session.startRun();
  await advance(60_000);
  second.simulateUnexpectedDisconnect();
  await advance(RUN_LENGTH_MS);

  expect(session.status().runEndsAt).toBeNull();
  expect(events()).toContain('run_finished');
  expect(rowsFor('run_drops').map(([, unit, , count]) => [unit, count])).toEqual([
    ['A', '0'],
    ['B', '1'],
  ]);
  expect(Number(rowsFor('run_largest_gap')[0]![4])).toBeLessThan(30);
});

describe('counting readings', () => {
  test('counts what arrives, with no write beyond the state request', async () => {
    configure = () => undefined;
    const unit = await connect('one');
    const sent = unit.writes.length;
    session.startCountingReadings('A');
    await advance(30_000);
    session.stopCountingReadings('A');

    const { readings } = session.status().units.A;
    expect(readings!.count).toBeGreaterThan(250);
    expect(readings!.largestGapMs).toBeLessThan(500);
    expect(unit.writes.slice(sent).every(isCoreStateRead)).toBe(true);
    expect(rowsFor('listening_finished')).toHaveLength(1);
  });

  test('state replies are not readings', async () => {
    await connect('one');
    session.startCountingReadings('A');
    await advance(60_000);

    expect(session.status().units.A.readings!.count).toBe(0);
  });

  test('a pause inside the reps shows as the largest gap', async () => {
    configure = () => undefined;
    const unit = await connect('one');
    session.startCountingReadings('A');
    await advance(5000);
    unit.silent = true;
    await advance(4000);
    unit.silent = false;
    await advance(5000);

    expect(session.status().units.A.readings!.largestGapMs).toBeGreaterThanOrEqual(4000);
  });
});

test('neither names nor ids reach the log', async () => {
  const scanning = session.scan();
  await advance(1000);
  await scanning;
  await connect('synthetic-1');
  await session.disconnect('A');

  expect(session.logText()).not.toMatch(/synthetic/i);
});

test('the screen gets no way to reach the SDK client', async () => {
  await connect('one');
  const reachable = new Set<unknown>();
  const walk = (value: unknown) => {
    if (typeof value !== 'object' || value === null || reachable.has(value)) return;
    reachable.add(value);
    Reflect.ownKeys(value).forEach((key) => walk((value as Record<PropertyKey, unknown>)[key]));
  };
  const reachesClient = () => [...reachable].some((value) => value instanceof VoltraClient);

  const controls = controlsFor(session);
  walk(controls);
  walk(controls.status());
  expect(reachesClient()).toBe(false);

  walk(session);
  expect(reachesClient()).toBe(true);
});
