import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { pingServer, type HealthResult } from '../services/apiConverter';

/** Pings the API whenever the screen gains focus; `retry` pings again on demand. */
export function useServerHealth() {
  const [health, setHealth] = useState<HealthResult | null>(null);
  const [checking, setChecking] = useState(false);
  const pingId = useRef(0);

  const retry = useCallback(async () => {
    const id = ++pingId.current;
    setChecking(true);
    const result = await pingServer();
    if (id !== pingId.current) return; // superseded by a newer ping
    setHealth(result);
    setChecking(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      retry();
    }, [retry]),
  );

  return { health, checking, retry };
}
