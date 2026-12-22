import { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  Plus,
  KeyRound,
  Copy,
  RefreshCw,
  Trash2,
  Power,
  Layers,
  Activity,
} from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { formatRelativeTime } from '../utils/format';

export default function DevicesPage() {
  const { user } = useAuth();
  const { subscribe } = useRealtime();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [devices, setDevices] = useState([]);
  const [sensorTypes, setSensorTypes] = useState([]);
  const [buildings, setBuildings] = useState([]);
  const [meters, setMeters] = useState([]);
  const [tanks, setTanks] = useState([]);

  const [devModal, setDevModal] = useState(false);
  const [devForm, setDevForm] = useState({
    device_uid: '',
    name: '',
    board_type: 'ESP32',
    firmware_version: '1.0.0',
    building_id: '',
    protocol: 'http',
    heartbeat_interval_sec: '300',
    description: '',
  });

  const [sensorModalDevice, setSensorModalDevice] = useState(null);
  const [sensorForm, setSensorForm] = useState({
    sensor_uid: '',
    name: '',
    sensor_type: 'water_flow',
    unit: 'L',
    meter_id: '',
    tank_id: '',
    min_threshold: '',
    max_threshold: '',
    calibration_scale: '1',
    calibration_offset: '0',
  });

  const [typeModal, setTypeModal] = useState(false);
  const [typeForm, setTypeForm] = useState({
    type_key: '',
    display_name: '',
    category: 'custom',
    default_unit: 'unit',
    description: '',
  });

  const [tokenReveal, setTokenReveal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, stRes, bRes, mRes, tRes] = await Promise.all([
        api.get('/iot/devices'),
        api.get('/iot/sensor-types'),
        api.get('/buildings', { params: { page_size: 200 } }),
        api.get('/meters', { params: { page_size: 200 } }),
        api.get('/tanks'),
      ]);
      setDevices(dRes.data || []);
      setSensorTypes(stRes.data || []);
      setBuildings(bRes.data.items || []);
      setMeters(mRes.data.items || []);
      setTanks(tRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load IoT devices.'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    return subscribe('device_updated', () => {
      api.get('/iot/devices').then((r) => setDevices(r.data || [])).catch(() => {});
    });
  }, [subscribe]);

  const handleCreateDevice = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/iot/devices', {
        ...devForm,
        building_id: devForm.building_id ? Number(devForm.building_id) : null,
        heartbeat_interval_sec: Number(devForm.heartbeat_interval_sec || 300),
      });
      setDevModal(false);
      setTokenReveal({
        device_uid: res.data.device_uid,
        api_token: res.data.api_token,
        notice: res.data.token_notice,
      });
      toast.success('IoT device registered.');
      loadAll();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to register device.'));
    }
  };

  const handleRotateToken = async (device) => {
    try {
      const res = await api.post(`/iot/devices/${device.id}/rotate-token`);
      setTokenReveal({
        device_uid: res.data.device_uid,
        api_token: res.data.api_token,
        notice: res.data.token_notice,
      });
      toast.info('Device API token rotated.');
      loadAll();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to rotate token.'));
    }
  };

  const handleToggleActive = async (device) => {
    try {
      await api.put(`/iot/devices/${device.id}`, { is_active: !device.is_active });
      toast.success(`Device ${device.is_active ? 'deactivated' : 'activated'}.`);
      loadAll();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update device state.'));
    }
  };

  const handleAddSensor = async (e) => {
    e.preventDefault();
    if (!sensorModalDevice) return;
    try {
      await api.post('/iot/sensors', {
        device_id: sensorModalDevice.id,
        sensor_uid: sensorForm.sensor_uid.trim(),
        name: sensorForm.name.trim(),
        sensor_type: sensorForm.sensor_type,
        unit: sensorForm.unit.trim(),
        meter_id: sensorForm.meter_id ? Number(sensorForm.meter_id) : null,
        tank_id: sensorForm.tank_id ? Number(sensorForm.tank_id) : null,
        min_threshold: sensorForm.min_threshold !== '' ? Number(sensorForm.min_threshold) : null,
        max_threshold: sensorForm.max_threshold !== '' ? Number(sensorForm.max_threshold) : null,
        calibration_scale: Number(sensorForm.calibration_scale || 1),
        calibration_offset: Number(sensorForm.calibration_offset || 0),
      });
      toast.success('Sensor attached to device.');
      setSensorModalDevice(null);
      loadAll();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to register sensor.'));
    }
  };

  const handleCreateSensorType = async (e) => {
    e.preventDefault();
    try {
      await api.post('/iot/sensor-types', {
        type_key: typeForm.type_key,
        display_name: typeForm.display_name,
        category: typeForm.category,
        default_unit: typeForm.default_unit,
        allowed_units: [typeForm.default_unit],
        description: typeForm.description || null,
      });
      toast.success('New sensor type registered dynamically.');
      setTypeModal(false);
      loadAll();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to create sensor type.'));
    }
  };

  const handleDeleteDevice = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/iot/devices/${deleteTarget.id}`);
      toast.success('Device deleted.');
      setDeleteTarget(null);
      loadAll();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete device.'));
    }
  };

  const copyText = (text) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success('Copied to clipboard.'),
      () => toast.info('Copy manually from the input box.')
    );
  };

  return (
    <Layout title="IoT Devices & Sensors">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-ink-900">Hardware-Independent Device Registry</h2>
          <p className="text-sm text-ink-500">
            Supports ESP32, ESP8266, Arduino, Raspberry Pi &amp; future custom boards over HTTP or MQTT.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-cream-300 text-xs sm:text-sm font-semibold text-ink-800 hover:bg-cream-200 transition"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
          {isAdmin && (
            <>
              <button
                onClick={() => setTypeModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-cream-300 text-xs sm:text-sm font-semibold text-ink-800 hover:bg-cream-200 transition"
              >
                <Layers className="w-4 h-4" /> New Sensor Type
              </button>
              <button
                onClick={() => setDevModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-xs sm:text-sm font-semibold hover:bg-sage-500 hover:text-white transition"
              >
                <Plus className="w-4 h-4" /> Register Device
              </button>
            </>
          )}
        </div>
      </div>

      {/* Supported Sensor Type Chips */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400 mr-1">Registered Sensor Types:</span>
        {sensorTypes.map((st) => (
          <span
            key={st.type_key}
            className="px-2.5 py-1 rounded-full bg-white border border-cream-300 text-xs font-medium text-ink-700"
            title={st.description || st.display_name}
          >
            {st.display_name} <span className="text-ink-400">({st.default_unit})</span>
          </span>
        ))}
      </div>

      {loading ? (
        <LoadingSpinner label="Loading IoT device registry..." />
      ) : devices.length === 0 ? (
        <EmptyState
          icon={Cpu}
          title="No IoT devices registered yet"
          description="Register your friend's ESP32, ESP8266, Arduino, or Raspberry Pi node here to receive a secure API token and standardized MQTT/HTTP endpoints."
          action={
            isAdmin && (
              <button
                onClick={() => setDevModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold"
              >
                <Plus className="w-4 h-4" /> Register First Device
              </button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {devices.map((d) => (
            <div key={d.id} className="bg-white rounded-2xl border border-cream-300/80 p-5 shadow-card">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-ink-500 bg-cream-100 px-2 py-0.5 rounded-lg">
                      {d.device_uid}
                    </span>
                    <h3 className="text-base font-bold text-ink-900">{d.name}</h3>
                    <StatusBadge value={d.connection_status} />
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-cream-100 text-ink-700 border border-cream-300">
                      {d.board_type} • {d.protocol.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-ink-500">
                    Building: <strong>{d.building_name || 'Unassigned'}</strong> • Last Seen:{' '}
                    <strong>{formatRelativeTime(d.last_seen_at)}</strong> • Token:{' '}
                    <code className="text-[11px] bg-cream-100 px-1.5 py-0.5 rounded">{d.api_token_prefix || 'None'}...</code>
                  </p>
                  <p className="text-[11px] text-ink-400 font-mono">
                    MQTT Topic: {d.mqtt_topic_example}
                  </p>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        setSensorModalDevice(d);
                        setSensorForm({
                          sensor_uid: '',
                          name: '',
                          sensor_type: sensorTypes[0]?.type_key || 'water_flow',
                          unit: sensorTypes[0]?.default_unit || 'L',
                          meter_id: '',
                          tank_id: '',
                          min_threshold: '',
                          max_threshold: '',
                          calibration_scale: '1',
                          calibration_offset: '0',
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sage-100 text-sage-800 text-xs font-semibold hover:bg-sage-200 transition"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Sensor
                    </button>
                    <button
                      onClick={() => handleRotateToken(d)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-cream-100 border border-cream-300 text-ink-700 text-xs font-semibold hover:bg-cream-200 transition"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Rotate Token
                    </button>
                    <button
                      onClick={() => handleToggleActive(d)}
                      className="p-1.5 rounded-xl border border-cream-300 text-ink-600 hover:bg-cream-200"
                      title={d.is_active ? 'Deactivate device' : 'Activate device'}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(d)}
                      className="p-1.5 rounded-xl border border-cream-300 text-ink-500 hover:bg-tomato-50 hover:text-tomato-600"
                      title="Delete device"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Attached Sensors */}
              {d.sensors?.length > 0 && (
                <div className="mt-4 pt-4 border-t border-cream-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {d.sensors.map((s) => (
                    <div key={s.id} className="p-3 rounded-xl bg-cream-50 border border-cream-200 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-ink-800">{s.sensor_uid}</span>
                        <StatusBadge value={s.is_active ? 'Active' : 'Inactive'} />
                      </div>
                      <p className="font-semibold text-ink-900 mt-1">{s.name}</p>
                      <p className="text-ink-500 mt-0.5">
                        {s.sensor_type} ({s.unit})
                        {s.tank_name ? ` • Tank: ${s.tank_name}` : ''}
                        {s.meter_number ? ` • Meter: ${s.meter_number}` : ''}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-ink-600">
                        <span className="inline-flex items-center gap-1 font-bold tabular-nums">
                          <Activity className="w-3 h-3 text-sage-600" />
                          {s.last_value != null ? `${s.last_value} ${s.unit}` : 'Awaiting data'}
                        </span>
                        <span className="text-ink-400">{formatRelativeTime(s.last_reading_at)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Register Device Modal */}
      <Modal open={devModal} onClose={() => setDevModal(false)} title="Register IoT Device">
        <form onSubmit={handleCreateDevice} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Device UID *</label>
              <input type="text" required value={devForm.device_uid} onChange={(e) => setDevForm({ ...devForm, device_uid: e.target.value })} placeholder="ESP32-MAIN-01" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Display Name *</label>
              <input type="text" required value={devForm.name} onChange={(e) => setDevForm({ ...devForm, name: e.target.value })} placeholder="Roof Tank Controller" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Microcontroller / Board</label>
              <select value={devForm.board_type} onChange={(e) => setDevForm({ ...devForm, board_type: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                <option value="ESP32">ESP32</option>
                <option value="ESP8266">ESP8266</option>
                <option value="Arduino">Arduino (Uno/Nano/Mega)</option>
                <option value="Raspberry Pi">Raspberry Pi</option>
                <option value="Other">Other / Custom MCU</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Protocol</label>
              <select value={devForm.protocol} onChange={(e) => setDevForm({ ...devForm, protocol: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                <option value="http">HTTP / REST</option>
                <option value="mqtt">MQTT</option>
                <option value="both">HTTP + MQTT</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Assign Building</label>
              <select value={devForm.building_id} onChange={(e) => setDevForm({ ...devForm, building_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                <option value="">Unassigned</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Heartbeat Interval (s)</label>
              <input type="number" min={10} value={devForm.heartbeat_interval_sec} onChange={(e) => setDevForm({ ...devForm, heartbeat_interval_sec: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDevModal(false)} className="px-4 py-2 rounded-xl bg-cream-200 text-sm font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold">Register &amp; Generate Token</button>
          </div>
        </form>
      </Modal>

      {/* Attach Sensor Modal */}
      <Modal open={Boolean(sensorModalDevice)} onClose={() => setSensorModalDevice(null)} title={`Add Sensor to ${sensorModalDevice?.device_uid || ''}`}>
        <form onSubmit={handleAddSensor} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Sensor UID *</label>
              <input type="text" required value={sensorForm.sensor_uid} onChange={(e) => setSensorForm({ ...sensorForm, sensor_uid: e.target.value })} placeholder="ULTRA-01" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Sensor Name *</label>
              <input type="text" required value={sensorForm.name} onChange={(e) => setSensorForm({ ...sensorForm, name: e.target.value })} placeholder="Tank Ultrasonic Sensor" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Sensor Type *</label>
              <select
                value={sensorForm.sensor_type}
                onChange={(e) => {
                  const chosen = sensorTypes.find((t) => t.type_key === e.target.value);
                  setSensorForm({ ...sensorForm, sensor_type: e.target.value, unit: chosen?.default_unit || sensorForm.unit });
                }}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white"
              >
                {sensorTypes.map((st) => (
                  <option key={st.type_key} value={st.type_key}>{st.display_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Unit *</label>
              <input type="text" required value={sensorForm.unit} onChange={(e) => setSensorForm({ ...sensorForm, unit: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Link to Tank (auto-updates)</label>
              <select value={sensorForm.tank_id} onChange={(e) => setSensorForm({ ...sensorForm, tank_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                <option value="">None</option>
                {tanks.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Link to Meter (flow auto-sync)</label>
              <select value={sensorForm.meter_id} onChange={(e) => setSensorForm({ ...sensorForm, meter_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                <option value="">None</option>
                {meters.map((m) => (
                  <option key={m.id} value={m.id}>{m.meter_name} ({m.meter_number})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Min Alert Threshold</label>
              <input type="number" step="any" value={sensorForm.min_threshold} onChange={(e) => setSensorForm({ ...sensorForm, min_threshold: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Max Alert Threshold</label>
              <input type="number" step="any" value={sensorForm.max_threshold} onChange={(e) => setSensorForm({ ...sensorForm, max_threshold: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSensorModalDevice(null)} className="px-4 py-2 rounded-xl bg-cream-200 text-sm font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold">Attach Sensor</button>
          </div>
        </form>
      </Modal>

      {/* New Dynamic Sensor Type Modal */}
      <Modal open={typeModal} onClose={() => setTypeModal(false)} title="Register Custom Sensor Type">
        <form onSubmit={handleCreateSensorType} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-ink-700 mb-1">Type Key * (snake_case)</label>
            <input type="text" required value={typeForm.type_key} onChange={(e) => setTypeForm({ ...typeForm, type_key: e.target.value })} placeholder="soil_moisture" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-700 mb-1">Display Name *</label>
            <input type="text" required value={typeForm.display_name} onChange={(e) => setTypeForm({ ...typeForm, display_name: e.target.value })} placeholder="Soil Moisture Probe" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Category</label>
              <select value={typeForm.category} onChange={(e) => setTypeForm({ ...typeForm, category: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                <option value="flow">Flow</option>
                <option value="level">Level</option>
                <option value="pressure">Pressure</option>
                <option value="leak">Leakage</option>
                <option value="quality">Quality</option>
                <option value="environmental">Environmental</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Default Unit *</label>
              <input type="text" required value={typeForm.default_unit} onChange={(e) => setTypeForm({ ...typeForm, default_unit: e.target.value })} placeholder="%" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTypeModal(false)} className="px-4 py-2 rounded-xl bg-cream-200 text-sm font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-ink-900 text-cream-100 text-sm font-semibold">Add Sensor Type</button>
          </div>
        </form>
      </Modal>

      {/* One-time API Token Reveal Modal */}
      <Modal open={Boolean(tokenReveal)} onClose={() => setTokenReveal(null)} title="Save Device API Token (Shown Once)">
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-tomato-50 border border-tomato-200 text-xs text-tomato-800">
            <strong>Important:</strong> {tokenReveal?.notice}
          </div>
          <div>
            <p className="text-xs font-semibold text-ink-600 mb-1">Device ID: <code>{tokenReveal?.device_uid}</code></p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={tokenReveal?.api_token || ''}
                className="flex-1 px-3 py-2 rounded-xl border border-cream-300 bg-cream-100 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => copyText(tokenReveal?.api_token || '')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-sage-400 text-ink-900 text-xs font-semibold"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
            </div>
          </div>
          <p className="text-[11px] text-ink-500">
            Send this in header <code>X-Device-Token: &lt;token&gt;</code> when posting to <code>POST /api/iot/telemetry</code>.
          </p>
          <div className="flex justify-end">
            <button onClick={() => setTokenReveal(null)} className="px-4 py-2 rounded-xl bg-ink-900 text-cream-100 text-sm font-semibold">
              I Have Saved It
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteDevice}
        title="Delete IoT Device"
        message={`Delete device "${deleteTarget?.name}" (${deleteTarget?.device_uid}) and all attached sensors?`}
        confirmText="Delete Device"
      />
    </Layout>
  );
}
