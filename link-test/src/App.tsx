import { useEffect } from 'react';
import { AppState, Share, type AppStateStatus } from 'react-native';
import { fileLogStore } from './link/log-file';
import { LinkSession, controlsFor } from './link/link-session';
import { createNativeAdapter } from './link/native-adapter';
import { LinkScreen } from './screen/LinkScreen';

const TICK_MS = 1000;

const session = new LinkSession({ createAdapter: createNativeAdapter, store: fileLogStore });
const controls = controlsFor(session);

function noteAppState(state: AppStateStatus): void {
  session.setAppPhase(state === 'active' || state === 'inactive' ? state : 'background');
}

function exportLog(): void {
  void Share.share({ message: session.logText() }).catch(() => undefined);
}

export function App() {
  useEffect(() => {
    const timer = setInterval(() => session.tick(), TICK_MS);
    const subscription = AppState.addEventListener('change', noteAppState);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  return <LinkScreen controls={controls} onExport={exportLog} />;
}
