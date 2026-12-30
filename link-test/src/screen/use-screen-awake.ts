import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

const TAG = 'link-test';

export function useScreenAwake(awake: boolean): void {
  useEffect(() => {
    if (!awake) return undefined;
    void activateKeepAwakeAsync(TAG).catch(() => undefined);
    return () => void deactivateKeepAwake(TAG).catch(() => undefined);
  }, [awake]);
}
