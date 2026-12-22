import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useSound } from './SoundContext';
import { useToast } from './ToastContext';
import { alertTypeLabel } from '../utils/format';

const RealtimeContext = createContext(null);

const TRACKED_EVENTS = [
  'connected',
  'reading_created',
  'telemetry_received',
  'tank_updated',
  'distribution_recorded',
  'alert_created',
  'alert_updated',
  'device_updated',
];

export function RealtimeProvider({ children }) {
  const { user } = useAuth();
  const { playAlertSound, clearPlayedKey } = useSound();
  const toast = useToast();

  const [connectionStatus, setConnectionStatus] = useState('disconnected'); // connected | connecting | disconnected
  const [lastEvent, setLastEvent] = useState(null);
  const [recentEvents, setRecentEvents] = useState([]);
  const listenersRef = useRef(new Map());
  const eventSourceRef = useRef(null);
  const reconnectTimerRef = useRef(null);

  const subscribe = useCallback((eventTypes, handler) => {
    const types = Array.isArray(eventTypes) ? eventTypes : [eventTypes];
    types.forEach((t) => {
      if (!listenersRef.current.has(t)) listenersRef.current.set(t, new Set());
      listenersRef.current.get(t).add(handler);
    });
    return () => {
      types.forEach((t) => {
        const set = listenersRef.current.get(t);
        if (set) {
          set.delete(handler);
          if (set.size === 0) listenersRef.current.delete(t);
        }
      });
    };
  }, []);

  const dispatchEvent = useCallback(
    (eventType, envelope) => {
      setLastEvent(envelope);
      if (eventType !== 'connected') {
        setRecentEvents((prev) => [envelope, ...prev].slice(0, 40));
      }

      if (eventType === 'alert_created') {
        const data = envelope.data || {};
        const key = data.event_key || `alert:${data.id}`;
        const label = alertTypeLabel(data.alert_type);
        const location = data.tank_name || data.building_name || '';
        const msg = location ? `${label} — ${location}: ${data.description || ''}` : `${label}: ${data.description || ''}`;

        // Always show visual alert regardless of mute preference
        if (data.severity === 'critical' || data.severity === 'high') {
          toast.error(msg);
        } else {
          toast.info(msg);
        }
        // Sound plays only if unmuted AND this unresolved event hasn't sounded yet
        playAlertSound(key, data.severity || 'high');
      }

      if (eventType === 'alert_updated' && envelope.data?.status === 'Resolved') {
        clearPlayedKey(envelope.data.event_key);
      }

      const handlers = listenersRef.current.get(eventType);
      if (handlers) {
        handlers.forEach((fn) => {
          try {
            fn(envelope);
          } catch {
            // Keep other subscribers running
          }
        });
      }
      const wildcard = listenersRef.current.get('*');
      if (wildcard) {
        wildcard.forEach((fn) => {
          try {
            fn(envelope);
          } catch {
            // Ignore
          }
        });
      }
    },
    [playAlertSound, clearPlayedKey, toast]
  );

  useEffect(() => {
    const token = localStorage.getItem('jalrakshak_token');
    if (!user || !token) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      setConnectionStatus('disconnected');
      return undefined;
    }

    let cancelled = false;
    const baseUrl = import.meta.env.VITE_API_BASE_URL || '/api';

    function connect() {
      if (cancelled) return;
      setConnectionStatus('connecting');
      const url = `${baseUrl}/events/stream?token=${encodeURIComponent(token)}`;
      const es = new EventSource(url);
      eventSourceRef.current = es;

      es.onopen = () => {
        if (!cancelled) setConnectionStatus('connected');
      };

      TRACKED_EVENTS.forEach((evType) => {
        es.addEventListener(evType, (e) => {
          if (cancelled) return;
          try {
            const parsed = JSON.parse(e.data);
            dispatchEvent(evType, {
              type: evType,
              timestamp: parsed.timestamp || new Date().toISOString(),
              building_id: parsed.building_id ?? null,
              data: parsed.data ?? parsed,
            });
          } catch {
            // Ignore malformed SSE payload
          }
        });
      });

      es.onerror = () => {
        if (cancelled) return;
        setConnectionStatus('disconnected');
        es.close();
        eventSourceRef.current = null;
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = setTimeout(connect, 4000);
      };
    }

    connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimerRef.current);
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [user, dispatchEvent]);

  return (
    <RealtimeContext.Provider value={{ connectionStatus, lastEvent, recentEvents, subscribe }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used within RealtimeProvider');
  return ctx;
}
