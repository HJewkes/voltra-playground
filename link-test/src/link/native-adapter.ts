import { BLE, NativeBLEAdapter, type BLEAdapter } from '@voltras/node-sdk';

/** The SDK's phone adapter reconnects by itself unless told not to. */
export function createNativeAdapter(): BLEAdapter {
  return new NativeBLEAdapter({
    ble: {
      serviceUUID: BLE.SERVICE_UUID,
      notifyCharUUID: BLE.NOTIFY_CHAR_UUID,
      writeCharUUID: BLE.WRITE_CHAR_UUID,
    },
    autoReconnect: false,
  });
}
