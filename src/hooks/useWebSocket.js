import { useEffect, useState, useCallback } from 'react';

export default function useWebSocket(onMessage) {
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    setIsConnected(false);
    return undefined;
  }, [onMessage]);

  const send = useCallback(() => {}, []);

  return { isConnected, send };
}
