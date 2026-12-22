import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Database,
  Radio,
  Server,
  Cpu,
  FlaskConical,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { dataSourceLabel, formatDateTime, formatWater } from '../utils/format';

export default function LiveMonitorPage() {
  const { user, preferredUnit } = useAuth();
  const { connectionStatus, recentEvents, subscribe } = useRealtime();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [health, setHealth] = useState(null);
  const [buildings, setBuildings] = useState([]);
  const [meters, setMeters] = useState([]);
  const [tanks, setTanks] = useState([]);
  const [telemetry, setTelemetry] = useState([]);
  const [loadingHealth, setLoadingHealth] = useState(false);

  // Manual reading quick-demo form
  const [meterId, setMeterId] = useState('');
  const [readingValue, setReadingValue] = useState('');
  const [readingDate, setReadingDate] = useState(new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [submittingManual, setSubmittingManual] = useState(false);

  // Clearly labeled Test Simulation form
  const [simTankId, setSimTankId] = useState('');
  const [simLevelPct, setSimLevelPct] = useState('96');
  const [submittingSim, setSubmittingSim] = useState(false);

  const loadData = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const [hRes, bRes, mRes, tRes, telRes] = await Promise.all([
        api.get('/system/health'),
        api.get('/buildings', { params: { page_size: 200 } }),
        api.get('/meters', { params: { page_size: 200 } }),
        api.get('/tanks'),
        api.get('/iot/telemetry', { params: { limit: 25 } }),
      ]);
      setHealth(hRes.data);
      setBuildings(bRes.data.items || []);
      const mList = mRes.data.items || [];
      setMeters(mList);
      if (!meterId && mList.length > 0) setMeterId(String(mList[0].id));
      const tList = tRes.data || [];
      setTanks(tList);
      if (!simTankId && tList.length > 0) setSimTankId(String(tList[0].id));
      setTelemetry(telRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load live monitor data.'));
    } finally {
      setLoadingHealth(false);
    }
  }, [meterId, simTankId, toast]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return subscribe(['telemetry_received', 'reading_created', 'tank_updated', 'alert_created', 'device_updated'], () => {
      api.get('/iot/telemetry', { params: { limit: 25 } }).then((r) => setTelemetry(r.data || [])).catch(() => {});
      api.get('/system/health').then((r) => setHealth(r.data)).catch(() => {});
    });
  }, [subscribe]);

  const selectedMeter = meters.find((m) => String(m.id) === meterId);

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!meterId) {
      toast.error('Please select a water meter first.');
      return;
    }
    setSubmittingManual(true);
    try {
      const res = await api.post('/readings', {
        meter_id: Number(meterId),
        reading_value: Number(readingValue),
        reading_date: readingDate,
        remarks: remarks.trim() || 'Live monitor manual reading',
        is_reset: false,
        source: 'manual',
      });
      toast.success(
        `Saved! Calculated consumption: ${formatWater(res.data.consumption, preferredUnit)}. Dashboard updated live.`
      );
      setReadingValue('');
      setRemarks('');
      // Refresh meters so latest reading updates immediately
      api.get('/meters', { params: { page_size: 200 } }).then((r) => setMeters(r.data.items || [])).catch(() => {});
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to log manual reading.'));
    } finally {
      setSubmittingManual(false);
    }
  };

  const handleSimulateTank = async (e) => {
    e.preventDefault();
    if (!simTankId) {
      toast.error('Create a tank first on the Water Tanks page to run a tank simulation.');
      return;
    }
    setSubmittingSim(true);
    try {
      const res = await api.post(`/tanks/${simTankId}/readings`, {
        value: Number(simLevelPct),
        unit: '%',
        data_source: 'simulation',
        remarks: '[TEST SIMULATION] Triggered from Live Monitor',
      });
      toast.info(
        `Simulation sent (${simLevelPct}%). ${res.data.alerts_generated > 0 ? `${res.data.alerts_generated} alert(s) triggered!` : 'Tank status updated live.'}`
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Simulation failed.'));
    } finally {
      setSubmittingSim(false);
    }
  };

  return (
    <Layout title="Live Monitoring & Demonstration">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-ink-900">Real-Time Data Pipeline</h2>
          <p className="text-sm text-ink-500">
            Submit live manual readings, inspect incoming IoT telemetry, and monitor system health without refreshing.
          </p>
        </div>
        <button
          onClick={loadData}
          disabled={loadingHealth}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-cream-300 text-sm font-semibold text-ink-800 hover:bg-cream-200 transition self-start"
        >
          <RefreshCw className={`w-4 h-4 ${loadingHealth ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* System Health Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-cream-300/80 p-4 shadow-card flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-sage-100 text-sage-800 flex items-center justify-center">
            <Server className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Backend API</p>
            <p className="text-sm font-bold text-ink-900">{health?.backend?.status === 'online' ? 'Online' : 'Checking...'}</p>
            <p className="text-xs text-ink-500">v{health?.backend?.version || '2.0.0'}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-cream-300/80 p-4 shadow-card flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-sage-100 text-sage-800 flex items-center justify-center">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Database</p>
            <p className="text-sm font-bold text-ink-900">{health?.database?.status === 'connected' ? 'Connected' : 'Error'}</p>
            <p className="text-xs text-ink-500 uppercase">{health?.database?.engine || 'sqlite'}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-cream-300/80 p-4 shadow-card flex items-center gap-3.5">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${connectionStatus === 'connected' ? 'bg-sage-100 text-sage-800' : 'bg-tomato-50 text-tomato-600'}`}>
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Live SSE Stream</p>
            <p className="text-sm font-bold text-ink-900 capitalize">{connectionStatus}</p>
            <p className="text-xs text-ink-500">{health?.realtime?.connected_clients ?? 0} client(s)</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-cream-300/80 p-4 shadow-card flex items-center gap-3.5">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${health?.mqtt?.connected ? 'bg-sage-100 text-sage-800' : 'bg-cream-200 text-ink-600'}`}>
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">MQTT Broker</p>
            <p className="text-sm font-bold text-ink-900">
              {health?.mqtt?.connected ? 'Connected' : health?.mqtt?.enabled ? 'Disconnected' : 'Not Configured'}
            </p>
            <p className="text-xs text-ink-500">
              {health?.iot?.online_devices ?? 0} online / {health?.iot?.total_devices ?? 0} devices
            </p>
          </div>
        </div>
      </div>

      {/* Main Split: Manual Entry + Test Simulation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-cream-300/80 p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-ink-900">Manual Reading Entry (Live Workflow)</h3>
              <p className="text-xs text-ink-500 mt-0.5">
                Runs the exact same validation, database, consumption, alert &amp; SSE pipeline as hardware sensors.
              </p>
            </div>
            <StatusBadge value="manual" label="Manual Entry" />
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">Water Meter *</label>
                <select
                  required
                  value={meterId}
                  onChange={(e) => setMeterId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 text-sm bg-cream-50/60 focus:outline-none focus:ring-2 focus:ring-sage-400"
                >
                  <option value="">Select meter...</option>
                  {meters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.meter_name} ({m.meter_number} • {m.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">Reading Date *</label>
                <input
                  type="date"
                  required
                  value={readingDate}
                  onChange={(e) => setReadingDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 text-sm bg-cream-50/60 focus:outline-none focus:ring-2 focus:ring-sage-400"
                />
              </div>
            </div>

            {selectedMeter && (
              <div className="px-3.5 py-2.5 rounded-xl bg-sage-50 border border-sage-200/80 text-xs text-sage-800 flex flex-wrap justify-between gap-2">
                <span>Type: <strong>{selectedMeter.meter_type} ({selectedMeter.unit})</strong></span>
                <span>
                  Latest:{' '}
                  <strong>
                    {selectedMeter.latest_reading_value != null
                      ? `${selectedMeter.latest_reading_value} ${selectedMeter.unit} (${selectedMeter.latest_reading_date})`
                      : 'No reading yet'}
                  </strong>
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">
                  Reading Value {selectedMeter ? `(${selectedMeter.unit})` : ''} *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  value={readingValue}
                  onChange={(e) => setReadingValue(e.target.value)}
                  placeholder="Enter live reading"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 text-sm bg-cream-50/60 focus:outline-none focus:ring-2 focus:ring-sage-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional observation"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 text-sm bg-cream-50/60 focus:outline-none focus:ring-2 focus:ring-sage-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <p className="text-xs text-ink-400">
                {buildings.length} building(s) available • Saved permanently to SQLite
              </p>
              <button
                type="submit"
                disabled={submittingManual || meters.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold hover:bg-sage-500 hover:text-white transition disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {submittingManual ? 'Processing...' : 'Submit Live Reading'}
              </button>
            </div>
          </form>
        </div>

        {/* Clearly Labeled Test Simulation Panel */}
        <div className="lg:col-span-5 bg-amber-50/50 rounded-2xl border border-amber-200 p-6 shadow-card">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-5 h-5 text-amber-700" />
              <h3 className="text-base font-bold text-ink-900">Test Simulation Mode</h3>
            </div>
            <StatusBadge value="simulation" label="Simulation Only" />
          </div>
          <p className="text-xs text-ink-600 leading-relaxed mb-4">
            Use this sandbox tool when physical sensors are not yet connected. All events sent here are permanently
            tagged <strong>simulation</strong> and are never disguised as real sensor data.
          </p>

          <form onSubmit={handleSimulateTank} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Target Water Tank</label>
              <select
                value={simTankId}
                onChange={(e) => setSimTankId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-amber-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                <option value="">Select a tank...</option>
                {tanks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.current_level_pct}%)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-ink-700 mb-1">
                <label>Simulated Water Level</label>
                <span className="tabular-nums font-bold text-ink-900">{simLevelPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={105}
                value={simLevelPct}
                onChange={(e) => setSimLevelPct(e.target.value)}
                className="w-full accent-tomato-500"
              />
              <div className="flex justify-between text-[10px] text-ink-400 mt-1">
                <span>0% Empty</span>
                <span>50% Normal</span>
                <span>95% Full</span>
                <span>105% Overflow</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingSim || !simTankId}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-ink-900 text-cream-100 text-sm font-semibold hover:bg-ink-800 transition disabled:opacity-50"
            >
              <FlaskConical className="w-4 h-4" />
              {submittingSim ? 'Sending Simulation...' : 'Trigger Simulated Tank Event'}
            </button>
          </form>

          {!isAdmin && (
            <p className="text-[11px] text-ink-500 mt-3">
              Note: Full tank &amp; device registration is managed by Administrators.
            </p>
          )}
        </div>
      </div>

      {/* Live SSE Stream + Telemetry Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-cream-300/80 shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-cream-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-sage-600" />
              <h3 className="text-sm font-bold text-ink-900">Live Event Stream</h3>
            </div>
            <span className="text-[11px] font-semibold text-ink-400">{recentEvents.length} received</span>
          </div>
          {recentEvents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Radio}
                title="Listening for live events..."
                description="Submit a reading, update a tank, or send HTTP telemetry to watch events appear instantly."
              />
            </div>
          ) : (
            <div className="divide-y divide-cream-200 max-h-96 overflow-y-auto">
              {recentEvents.map((ev, idx) => (
                <div key={`${ev.timestamp}-${idx}`} className="px-5 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-ink-900 uppercase tracking-wide text-[11px]">
                      {ev.type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-ink-400 tabular-nums">{formatDateTime(ev.timestamp)}</span>
                  </div>
                  <p className="text-ink-600 mt-1 truncate">
                    {ev.data?.description ||
                      ev.data?.name ||
                      ev.data?.meter_name ||
                      (ev.data?.device_uid ? `${ev.data.device_uid} / ${ev.data.sensor_uid}: ${ev.data.value} ${ev.data.unit}` : 'Event received')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-cream-300/80 shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-cream-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink-900">Recent Standardized Telemetry Events</h3>
            <span className="text-[11px] text-ink-400">Accepted, Delayed, Duplicate &amp; Rejected</span>
          </div>
          {telemetry.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Cpu}
                title="No IoT telemetry received yet"
                description="Register a device on the IoT Devices page and post JSON payloads to /api/iot/telemetry."
              />
            </div>
          ) : (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-cream-100 text-ink-500 uppercase">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Device / Sensor</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Value</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Source</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200">
                  {telemetry.map((t) => (
                    <tr key={t.id} className="hover:bg-cream-50">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-ink-900 font-mono">{t.device_uid}</p>
                        <p className="text-ink-500">{t.sensor_uid} • {t.sensor_type}</p>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold text-ink-900">
                        {t.calibrated_value} {t.unit}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge value={t.data_source} label={dataSourceLabel(t.data_source)} />
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge value={t.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Note about zero fabrication */}
      <div className="mt-6 rounded-2xl border border-cream-300 bg-white px-5 py-3.5 flex items-center gap-3 text-xs text-ink-600">
        {health?.iot?.online_devices > 0 ? (
          <CheckCircle2 className="w-4 h-4 text-sage-600 shrink-0" />
        ) : (
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
        )}
        <span>
          {health?.iot?.online_devices > 0
            ? `${health.iot.online_devices} physical/registered device(s) have communicated recently.`
            : 'No physical IoT hardware is currently connected. Use Manual Reading Entry for real records, or clearly labeled Test Simulation to preview tank & alert workflows.'}
        </span>
      </div>
    </Layout>
  );
}
