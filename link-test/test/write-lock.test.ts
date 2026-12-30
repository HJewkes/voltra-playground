import { VoltraClient } from '@voltras/node-sdk';
import { isCoreStateRead } from '@voltras/node-sdk/testing';
import { openLockedClient } from '../src/link/unit-link';
import { STATE_REQUEST_INTERVAL_MS, WriteRefusedError } from '../src/link/write-lock';
import { NOT_WRITERS, WRITERS, isListenerOrLookup } from './client-writers';
import { FakeUnit, advance } from './fake-unit';

const DEVICE = { id: 'synthetic-1', name: null, rssi: null };

async function connectLocked() {
  const unit = new FakeUnit();
  const refused = jest.fn();
  const { adapter, client } = openLockedClient(unit, Date.now, refused);
  const connecting = client.connect(DEVICE);
  await advance(5000);
  await connecting;
  const sent = unit.writes.length;
  return { unit, adapter, client, refused, newWrites: () => unit.writes.slice(sent) };
}

async function settle(call: Promise<unknown>) {
  const outcome = call.then(
    () => 'resolved',
    () => 'rejected'
  );
  await advance(6000);
  return outcome;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('the list of writing methods covers the whole SDK client', () => {
  const methods = Object.entries(Object.getOwnPropertyDescriptors(VoltraClient.prototype))
    .filter(([, descriptor]) => typeof descriptor.value === 'function')
    .map(([name]) => name);

  const unsorted = methods.filter(
    (name) => !(name in WRITERS) && !NOT_WRITERS.has(name) && !isListenerOrLookup(name)
  );

  expect(unsorted).toEqual([]);
});

describe.each(Object.entries(WRITERS))('%s', (_name, write) => {
  test('writes to a unit when there is no lock', async () => {
    const unit = new FakeUnit();
    const client = new VoltraClient({ adapter: unit });
    const connecting = client.connect(DEVICE);
    await advance(5000);
    await connecting;
    const before = unit.writes.length;

    await settle(write(client));

    expect(unit.writes.length).toBeGreaterThan(before);
  });

  test('is refused after connecting', async () => {
    const { client, refused, newWrites } = await connectLocked();

    const outcome = await settle(write(client));

    expect(outcome).toBe('rejected');
    expect(newWrites()).toEqual([]);
    expect(refused).toHaveBeenCalled();
  });

  test('is refused while a state request is permitted', async () => {
    const { adapter, client, newWrites } = await connectLocked();
    await advance(STATE_REQUEST_INTERVAL_MS);
    expect(adapter.permitStateRequest()).toBe(true);

    await settle(write(client));

    expect(newWrites().filter((data) => !isCoreStateRead(data))).toEqual([]);
  });
});

test('the last write let through while connecting is a state request', async () => {
  const { unit } = await connectLocked();

  expect(isCoreStateRead(unit.writes.at(-1)!)).toBe(true);
});

test('one state request passes per window and the second is refused', async () => {
  const { adapter, client, newWrites } = await connectLocked();
  await advance(STATE_REQUEST_INTERVAL_MS);

  expect(adapter.permitStateRequest()).toBe(true);
  await client.refreshDeviceState();
  expect(adapter.permitStateRequest()).toBe(false);
  await expect(client.refreshDeviceState()).rejects.toThrow();

  expect(newWrites()).toHaveLength(1);
});

test('a state request without a permit is refused, however long the wait', async () => {
  const { client, newWrites } = await connectLocked();
  await advance(10 * STATE_REQUEST_INTERVAL_MS);

  await expect(client.refreshDeviceState()).rejects.toThrow();

  expect(newWrites()).toEqual([]);
});

test('no permit is given before the window has passed', async () => {
  const { adapter } = await connectLocked();
  await advance(STATE_REQUEST_INTERVAL_MS - 10_000);

  expect(adapter.permitStateRequest()).toBe(false);
});

test('a connect option that writes by itself never reaches the unit', async () => {
  const unit = new FakeUnit();
  const connect = jest.spyOn(unit, 'connect');
  const { adapter } = openLockedClient(unit, Date.now, jest.fn());
  const withWrite = adapter.connect.bind(adapter) as (id: string, options: object) => Promise<void>;

  const connecting = withWrite(DEVICE.id, { immediateWrite: new Uint8Array([1]) });
  await advance(100);
  await connecting;

  expect(connect).toHaveBeenCalledWith(DEVICE.id);
});

test.each(['before connecting', 'after disconnecting'])('writes are refused %s', async (when) => {
  const { adapter, unit } = await connectLocked();
  const lock =
    when === 'before connecting'
      ? openLockedClient(unit, Date.now, jest.fn()).adapter
      : (await adapter.disconnect(), adapter);

  await expect(lock.write(new Uint8Array([1]))).rejects.toBeInstanceOf(WriteRefusedError);
});

test('the SDK client does not reconnect after a lost link', async () => {
  const { client, unit } = await connectLocked();
  const reconnecting = jest.fn();
  client.subscribe((event) => {
    if (event.type === 'reconnecting') reconnecting();
  });

  unit.simulateUnexpectedDisconnect();
  await advance(60_000);

  expect(reconnecting).not.toHaveBeenCalled();
  expect(unit.connects).toBe(1);
});
