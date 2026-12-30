import { AppState } from 'react-native';
import { createNativeAdapter } from '../src/link/native-adapter';

jest.mock('react-native-ble-plx', () => ({
  BleManager: jest.fn(() => ({})),
  State: {},
}));

test('the phone adapter is told not to reconnect by itself', () => {
  const listen = jest.spyOn(AppState, 'addEventListener');

  const adapter = createNativeAdapter() as unknown as { autoReconnect: boolean };

  expect(adapter.autoReconnect).toBe(false);
  expect(listen).not.toHaveBeenCalled();
});
