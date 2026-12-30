import { TrainingMode, type VoltraClient } from '@voltras/node-sdk';

type Writer = (client: VoltraClient) => Promise<unknown>;

const beginRecording = (client: VoltraClient) =>
  (client as unknown as { setRecordingState(state: string): void }).setRecordingState('active');

/** Every SDK client method that writes to a unit, with arguments the SDK accepts. */
export const WRITERS: Record<string, Writer> = {
  setWeight: (c) => c.setWeight(20),
  setChains: (c) => c.setChains(10),
  setInverseChains: (c) => c.setInverseChains(10),
  setEccentric: (c) => c.setEccentric(10),
  setMode: (c) => c.setMode(TrainingMode.WeightTraining),
  enterRowMode: (c) => c.enterRowMode(),
  startRow: (c) => {
    (c as unknown as { _rowSubMenuOpen: boolean })._rowSubMenuOpen = true;
    return c.startRow();
  },
  setDamperLevel: (c) => c.setDamperLevel(c.getAvailableDamperLevels()[0]!),
  setAssistMode: (c) => c.setAssistMode('on'),
  setBandMaxForce: (c) => c.setBandMaxForce(c.getAvailableBandMaxForce()[0]!),
  setIsokineticTargetSpeed: (c) =>
    c.setIsokineticTargetSpeed(c.getAvailableIsokineticTargetSpeeds()[0]!),
  setIsokineticEccMode: (c) => c.setIsokineticEccMode('constant'),
  setIsokineticEccSpeedLimit: (c) =>
    c.setIsokineticEccSpeedLimit(c.getAvailableIsokineticEccSpeedLimits()[0]!),
  setIsokineticEccConstWeight: (c) =>
    c.setIsokineticEccConstWeight(c.getAvailableIsokineticEccConstWeights()[0]!),
  setIsokineticEccOverloadWeight: (c) =>
    c.setIsokineticEccOverloadWeight(c.getAvailableIsokineticEccOverloadWeights()[0]!),
  setTelemetryRate: (c) => c.setTelemetryRate(c.getAvailableTelemetryRates()[0]!),
  setTelemetrySubscribe: (c) => c.setTelemetrySubscribe('all'),
  setCableTrigger: (c) => c.setCableTrigger('open'),
  setResistanceExperience: (c) => c.setResistanceExperience('standard'),
  unloadDevice: (c) => c.unloadDevice(),
  startGuidedLoad: (c) => c.startGuidedLoad({ targetWeightLbs: 20 }),
  exitGuidedLoad: (c) => c.exitGuidedLoad(),
  prepareRecording: (c) => c.prepareRecording(),
  startRecording: (c) => c.startRecording(),
  stopRecording: (c) => {
    beginRecording(c);
    return c.stopRecording();
  },
  endSet: (c) => {
    beginRecording(c);
    return c.endSet();
  },
  unsafeDiagnostics: (c) => c.unsafeDiagnostics()!.write(new Uint8Array([1, 2, 3])),
};

/** Methods on the client that do not set, start or stop anything on a unit by themselves. */
export const NOT_WRITERS = new Set(
  `constructor setAdapter getAdapter scan connect disconnect dispose armExpectedMode
   refreshDeviceState subscribe
   authenticate initialize setupNotificationHandler pollGuidedLoadStatus
   applyGuidedLoadStatusFields updateGuidedLoadState stopGuidedLoadPolling setupDisconnectHandler
   handleUnexpectedDisconnect cleanup setConnectionState setRecordingState emit ensureNotDisposed
   ensureAdapter ensureConnected writeFrame flipToDisconnected wrapError nextSeq nowMs
   detectModeRevert syncSettingsFromDevice awaitAcceptance handleAcceptanceReport
   waitForConfirmedState ensureControlReady writeMotorCommand confirmMotorReport hasMotorReport
   waitForMotorReport recordRequestedSetting recordConfirmedSetting recordMotorReport
   refreshConfirmedStateFlag`.split(/\s+/)
);

export const isListenerOrLookup = (name: string) => /^(on|get|notify)[A-Z]/.test(name);
