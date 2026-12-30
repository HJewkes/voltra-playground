import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { LinkSession, controlsFor } from '../src/link/link-session';
import { LinkScreen } from '../src/screen/LinkScreen';
import { FakeUnit, advance, memoryStore } from './fake-unit';

jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));

let units: FakeUnit[];
let session: LinkSession;
const onExport = jest.fn();

const tap = async (label: string | RegExp) => {
  await fireEvent.press(screen.getByRole('button', { name: label }));
};
const pass = (ms: number) =>
  act(async () => {
    await advance(ms);
    session.tick();
  });

beforeEach(async () => {
  jest.useFakeTimers();
  units = [];
  const createAdapter = () => {
    const unit = new FakeUnit();
    unit.still = true;
    units.push(unit);
    return unit;
  };
  session = new LinkSession({ createAdapter, store: memoryStore() });
  await render(<LinkScreen controls={controlsFor(session)} onExport={onExport} />);
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

test('says at once that it cannot tell whether a load is on', () => {
  expect(screen.getByText(/cannot tell whether a load is on/)).toBeTruthy();
  expect(screen.getByText(/Look at the unit/)).toBeTruthy();
  expect(units).toEqual([]);
});

test('scan, connect and disconnect each take a tap', async () => {
  await tap('Scan');
  await pass(1000);
  await tap(/^Connect Synthetic/);
  await pass(5000);
  expect(screen.getByText('Connected')).toBeTruthy();
  expect(screen.getByText(/Last heard: \d+ s ago/)).toBeTruthy();

  await tap('Disconnect A');
  await pass(1000);

  expect(screen.queryByText('Connected')).toBeNull();
  expect(units.at(-1)!.isConnected()).toBe(false);
});

test('counting with no readings says to stop and report', async () => {
  await tap('Scan');
  await pass(1000);
  await tap(/^Connect Synthetic/);
  await pass(5000);
  await tap('Count readings A');
  await pass(5000);

  expect(screen.getByText('Readings: 0')).toBeTruthy();
  expect(screen.getByText(/stop this step and report it/)).toBeTruthy();
});

test('run, mark, export and the keep-awake switch work', async () => {
  await tap('Start 60-minute run');
  await pass(60_000);
  expect(screen.getByText('Run: 59:00 left')).toBeTruthy();
  await tap('Mark event');
  expect(screen.getByText('Marks: 1')).toBeTruthy();
  await tap('Export log');
  expect(onExport).toHaveBeenCalledTimes(1);

  expect(activateKeepAwakeAsync).toHaveBeenCalled();
  await fireEvent(screen.getByLabelText('Keep screen awake'), 'valueChange', false);
  expect(deactivateKeepAwake).toHaveBeenCalled();
});
