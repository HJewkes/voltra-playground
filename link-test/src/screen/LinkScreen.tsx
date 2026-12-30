import { useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import type { FoundUnit, LinkControls, SessionStatus } from '../link/link-session';
import { Button } from './Button';
import { clock } from './format';
import { UnitCard, styles as cardStyles } from './UnitCard';
import { useScreenAwake } from './use-screen-awake';

interface LinkScreenProps {
  controls: LinkControls;
  onExport: () => void;
}

function LoadWarning() {
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerTitle}>This app cannot tell whether a load is on.</Text>
      <Text style={styles.bannerText}>
        Look at the unit. This app cannot turn a load off either: use the unit&apos;s own controls.
      </Text>
    </View>
  );
}

function FoundUnits({ status, controls }: { status: SessionStatus; controls: LinkControls }) {
  const labelsTaken = status.found.filter(({ unit }) => unit !== null).length >= 2;
  const canConnect = ({ unit }: FoundUnit) =>
    unit === null ? !labelsTaken : status.units[unit].phase === 'disconnected';
  return (
    <View style={cardStyles.card}>
      <Button
        label={status.scanning ? 'Scanning' : 'Scan'}
        disabled={status.scanning}
        onPress={() => void controls.scan()}
      />
      {status.scanFailed && (
        <Text style={cardStyles.warning}>
          Scan failed. Check that Bluetooth is on and allowed for this app.
        </Text>
      )}
      {status.found.map((found) => (
        <Button
          key={found.id}
          label={`Connect ${found.name}${found.unit ? ` (unit ${found.unit})` : ''}`}
          disabled={!canConnect(found)}
          onPress={() => void controls.connect(found.id)}
        />
      ))}
    </View>
  );
}

function RunCard({ status, controls, onExport }: LinkScreenProps & { status: SessionStatus }) {
  const [awake, setAwake] = useState(true);
  useScreenAwake(awake);
  const { runEndsAt, now, marks, logSaveFailed } = status;
  return (
    <View style={cardStyles.card}>
      {runEndsAt === null ? (
        <Button label="Start 60-minute run" onPress={() => controls.startRun()} />
      ) : (
        <>
          <Text style={cardStyles.line}>{`Run: ${clock(runEndsAt - now)} left`}</Text>
          <Button label="Stop run" onPress={() => controls.stopRun()} />
        </>
      )}
      <Button label="Mark event" onPress={() => controls.mark()} />
      <Text style={cardStyles.line}>{`Marks: ${marks}`}</Text>
      <Button label="Export log" onPress={onExport} />
      {logSaveFailed && (
        <Text style={cardStyles.warning}>
          The log is not being saved. Export it before you close the app.
        </Text>
      )}
      <View style={styles.row}>
        <Text style={cardStyles.line}>Keep screen awake</Text>
        <Switch accessibilityLabel="Keep screen awake" value={awake} onValueChange={setAwake} />
      </View>
    </View>
  );
}

export function LinkScreen({ controls, onExport }: LinkScreenProps) {
  const status = useSyncExternalStore(controls.subscribe, controls.status);
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={styles.screen}
      contentContainerStyle={styles.content}
    >
      <LoadWarning />
      <FoundUnits status={status} controls={controls} />
      <UnitCard unit="A" status={status.units.A} now={status.now} controls={controls} />
      <UnitCard unit="B" status={status.units.B} now={status.now} controls={controls} />
      <RunCard status={status} controls={controls} onExport={onExport} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#e9edf2', flex: 1 },
  content: { alignSelf: 'center', gap: 14, maxWidth: 720, padding: 16, width: '100%' },
  banner: { backgroundColor: '#ffe2b8', borderRadius: 12, gap: 4, padding: 16 },
  bannerTitle: { color: '#4a2500', fontSize: 20, fontWeight: '700' },
  bannerText: { color: '#4a2500', fontSize: 17 },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
});
