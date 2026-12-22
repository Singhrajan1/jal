import { useCallback, useEffect, useState } from 'react';
import { Cylinder, Plus, Droplets, History, Settings2, Trash2, MapPin } from 'lucide-react';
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
import { dataSourceLabel, formatDateTime, formatWater } from '../utils/format';

function TankVisualizer({ levelPct, status }) {
  const clamped = Math.max(0, Math.min(100, Number(levelPct || 0)));
  const fillColor =
    status === 'overflow' || status === 'full' || status === 'empty'
      ? '#E8412C'
      : status === 'approaching_full' || status === 'low'
      ? '#D97706'
      : '#9CAF88';

  return (
    <div className="relative w-24 h-36 mx-auto flex items-end justify-center rounded-2xl border-2 border-ink-200 bg-cream-100 overflow-hidden shadow-inner">
      {/* Measurement ticks */}
      <div className="absolute inset-y-2 right-1.5 flex flex-col justify-between pointer-events-none z-10 text-[9px] font-mono text-ink-400">
        <span>100</span>
        <span>75</span>
        <span>50</span>
        <span>25</span>
        <span>0</span>
      </div>
      {/* Water fill */}
      <div
        className="w-full transition-all duration-700 ease-out relative"
        style={{ height: `${clamped}%`, backgroundColor: fillColor, opacity: 0.88 }}
      >
        <div className="absolute top-0 inset-x-0 h-1.5 bg-white/40" />
      </div>
      {/* Center Percentage */}
      <div className="absolute inset-0 flex items-center justify-center z-10">
        <span className="px-2 py-0.5 rounded-lg bg-white/85 backdrop-blur-[2px] text-sm font-bold text-ink-900 tabular-nums shadow-sm">
          {Number(levelPct || 0).toFixed(0)}%
        </span>
      </div>
    </div>
  );
}

const EMPTY_TANK_FORM = {
  code: '',
  name: '',
  building_id: '',
  location_name: '',
  latitude: '',
  longitude: '',
  capacity_litres: '10000',
  height_cm: '200',
  sensor_dead_zone_cm: '10',
  full_threshold_pct: '95',
  approaching_full_pct: '85',
  low_threshold_pct: '20',
  empty_threshold_pct: '5',
};

export default function TanksPage() {
  const { user, preferredUnit } = useAuth();
  const { subscribe } = useRealtime();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [tanks, setTanks] = useState([]);
  const [buildings, setBuildings] = useState([]);

  const [tankModalOpen, setTankModalOpen] = useState(false);
  const [editingTank, setEditingTank] = useState(null);
  const [tankForm, setTankForm] = useState(EMPTY_TANK_FORM);
  const [savingTank, setSavingTank] = useState(false);

  const [readingTank, setReadingTank] = useState(null);
  const [readingForm, setReadingForm] = useState({ value: '', unit: '%', data_source: 'manual', remarks: '' });
  const [savingReading, setSavingReading] = useState(false);

  const [historyTank, setHistoryTank] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, bRes] = await Promise.all([
        api.get('/tanks'),
        api.get('/buildings', { params: { page_size: 200 } }),
      ]);
      setTanks(tRes.data || []);
      setBuildings(bRes.data.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load water tanks.'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    return subscribe('tank_updated', (ev) => {
      const d = ev.data || {};
      setTanks((prev) =>
        prev.map((t) =>
          t.id === d.tank_id
            ? {
                ...t,
                current_volume_litres: d.current_volume_litres,
                current_level_pct: d.current_level_pct,
                status: d.status,
                last_data_source: d.data_source,
                last_updated_at: d.last_updated_at,
              }
            : t
        )
      );
    });
  }, [subscribe]);

  const openCreateModal = () => {
    setEditingTank(null);
    setTankForm(EMPTY_TANK_FORM);
    setTankModalOpen(true);
  };

  const openEditModal = (t) => {
    setEditingTank(t);
    setTankForm({
      code: t.code,
      name: t.name,
      building_id: t.building_id ? String(t.building_id) : '',
      location_name: t.location_name || '',
      latitude: t.latitude != null ? String(t.latitude) : '',
      longitude: t.longitude != null ? String(t.longitude) : '',
      capacity_litres: String(t.capacity_litres),
      height_cm: t.height_cm != null ? String(t.height_cm) : '',
      sensor_dead_zone_cm: String(t.sensor_dead_zone_cm || 0),
      full_threshold_pct: String(t.full_threshold_pct),
      approaching_full_pct: String(t.approaching_full_pct),
      low_threshold_pct: String(t.low_threshold_pct),
      empty_threshold_pct: String(t.empty_threshold_pct),
    });
    setTankModalOpen(true);
  };

  const handleSaveTank = async (e) => {
    e.preventDefault();
    setSavingTank(true);
    const payload = {
      code: tankForm.code.trim(),
      name: tankForm.name.trim(),
      building_id: tankForm.building_id ? Number(tankForm.building_id) : null,
      location_name: tankForm.location_name.trim() || null,
      latitude: tankForm.latitude !== '' ? Number(tankForm.latitude) : null,
      longitude: tankForm.longitude !== '' ? Number(tankForm.longitude) : null,
      capacity_litres: Number(tankForm.capacity_litres),
      height_cm: tankForm.height_cm !== '' ? Number(tankForm.height_cm) : null,
      sensor_dead_zone_cm: Number(tankForm.sensor_dead_zone_cm || 0),
      full_threshold_pct: Number(tankForm.full_threshold_pct),
      approaching_full_pct: Number(tankForm.approaching_full_pct),
      low_threshold_pct: Number(tankForm.low_threshold_pct),
      empty_threshold_pct: Number(tankForm.empty_threshold_pct),
    };
    try {
      if (editingTank) {
        delete payload.code;
        await api.put(`/tanks/${editingTank.id}`, payload);
        toast.success('Tank thresholds & settings updated.');
      } else {
        await api.post('/tanks', payload);
        toast.success('Water tank registered.');
      }
      setTankModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to save water tank.'));
    } finally {
      setSavingTank(false);
    }
  };

  const handleAddReading = async (e) => {
    e.preventDefault();
    if (!readingTank) return;
    setSavingReading(true);
    try {
      const res = await api.post(`/tanks/${readingTank.id}/readings`, {
        value: Number(readingForm.value),
        unit: readingForm.unit,
        data_source: readingForm.data_source,
        remarks: readingForm.remarks.trim() || null,
      });
      toast.success(
        `Updated "${readingTank.name}" to ${res.data.reading.level_pct}% (${formatWater(res.data.reading.volume_litres, preferredUnit)}).`
      );
      setReadingTank(null);
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to record tank reading.'));
    } finally {
      setSavingReading(false);
    }
  };

  const openHistory = async (tank) => {
    setHistoryTank(tank);
    try {
      const res = await api.get(`/tanks/${tank.id}/readings`, { params: { limit: 30 } });
      setHistoryRows(res.data || []);
    } catch {
      setHistoryRows([]);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/tanks/${deleteTarget.id}`);
      toast.success('Tank deleted.');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete tank.'));
    }
  };

  return (
    <Layout title="Smart Water Tanks">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-ink-900">Tank Level Monitoring</h2>
          <p className="text-sm text-ink-500">
            Supports ultrasonic distance sensors (cm/mm/m), level percentage (%), volume (L/kL), and manual readings.
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold hover:bg-sage-500 hover:text-white transition self-start"
          >
            <Plus className="w-4 h-4" /> Register Water Tank
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner label="Loading water tanks..." />
      ) : tanks.length === 0 ? (
        <EmptyState
          icon={Cylinder}
          title="No water tanks configured yet"
          description="Register overhead or underground tanks to monitor levels, receive full-tank sound alerts, and link ultrasonic sensors."
          action={
            isAdmin && (
              <button
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold"
              >
                <Plus className="w-4 h-4" /> Add First Tank
              </button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {tanks.map((t) => (
            <div
              key={t.id}
              className={`bg-white rounded-2xl border p-5 shadow-card flex flex-col gap-4 ${
                t.status === 'overflow' || t.status === 'full' || t.status === 'empty'
                  ? 'border-tomato-300'
                  : 'border-cream-300/80'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono text-ink-400">{t.code}</p>
                  <h3 className="text-base font-bold text-ink-900 truncate">{t.name}</h3>
                  <p className="text-xs text-ink-500 flex items-center gap-1 mt-0.5 truncate">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    {t.building_name || t.location_name || 'Unassigned location'}
                  </p>
                </div>
                <StatusBadge value={t.status} />
              </div>

              <div className="grid grid-cols-2 gap-4 items-center">
                <TankVisualizer levelPct={t.current_level_pct} status={t.status} />
                <div className="space-y-2.5 text-xs">
                  <div>
                    <p className="text-ink-400 uppercase text-[10px] font-semibold">Current Volume</p>
                    <p className="text-base font-bold text-ink-900 tabular-nums">
                      {formatWater(t.current_volume_litres, preferredUnit)}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-400 uppercase text-[10px] font-semibold">Total Capacity</p>
                    <p className="font-semibold text-ink-700 tabular-nums">
                      {formatWater(t.capacity_litres, preferredUnit)}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-400 uppercase text-[10px] font-semibold">Thresholds</p>
                    <p className="text-ink-600 tabular-nums">
                      Low ≤ {t.low_threshold_pct}% • Full ≥ {t.full_threshold_pct}%
                    </p>
                  </div>
                  <div>
                    <StatusBadge value={t.last_data_source} label={dataSourceLabel(t.last_data_source)} />
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-cream-200 flex items-center justify-between gap-2 text-[11px] text-ink-400">
                <span className="truncate">Updated: {formatDateTime(t.last_updated_at)}</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setReadingTank(t);
                      setReadingForm({ value: '', unit: '%', data_source: 'manual', remarks: '' });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sage-100 text-sage-800 font-semibold hover:bg-sage-200 transition"
                    title="Enter tank reading"
                  >
                    <Droplets className="w-3.5 h-3.5" /> Log
                  </button>
                  <button
                    onClick={() => openHistory(t)}
                    className="p-1.5 rounded-lg text-ink-500 hover:bg-cream-200 hover:text-ink-900"
                    title="Reading history"
                  >
                    <History className="w-4 h-4" />
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        onClick={() => openEditModal(t)}
                        className="p-1.5 rounded-lg text-ink-500 hover:bg-cream-200 hover:text-ink-900"
                        title="Configure thresholds"
                      >
                        <Settings2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(t)}
                        className="p-1.5 rounded-lg text-ink-500 hover:bg-tomato-50 hover:text-tomato-600"
                        title="Delete tank"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Tank Modal */}
      <Modal
        open={tankModalOpen}
        onClose={() => setTankModalOpen(false)}
        title={editingTank ? 'Configure Water Tank & Thresholds' : 'Register Water Tank'}
      >
        <form onSubmit={handleSaveTank} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Tank Code *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingTank)}
                value={tankForm.code}
                onChange={(e) => setTankForm({ ...tankForm, code: e.target.value })}
                placeholder="TNK-ROOF-01"
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm disabled:bg-cream-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Tank Name *</label>
              <input
                type="text"
                required
                value={tankForm.name}
                onChange={(e) => setTankForm({ ...tankForm, name: e.target.value })}
                placeholder="Main Overhead Tank"
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Building</label>
              <select
                value={tankForm.building_id}
                onChange={(e) => setTankForm({ ...tankForm, building_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white"
              >
                <option value="">Unassigned</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Location Label</label>
              <input
                type="text"
                value={tankForm.location_name}
                onChange={(e) => setTankForm({ ...tankForm, location_name: e.target.value })}
                placeholder="North Terrace"
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Capacity (L) *</label>
              <input
                type="number"
                required
                min={1}
                value={tankForm.capacity_litres}
                onChange={(e) => setTankForm({ ...tankForm, capacity_litres: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Height (cm)</label>
              <input
                type="number"
                min={1}
                value={tankForm.height_cm}
                onChange={(e) => setTankForm({ ...tankForm, height_cm: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Dead Zone (cm)</label>
              <input
                type="number"
                min={0}
                value={tankForm.sensor_dead_zone_cm}
                onChange={(e) => setTankForm({ ...tankForm, sensor_dead_zone_cm: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-ink-700 mb-1">Empty ≤ %</label>
              <input
                type="number"
                min={0}
                max={100}
                value={tankForm.empty_threshold_pct}
                onChange={(e) => setTankForm({ ...tankForm, empty_threshold_pct: e.target.value })}
                className="w-full px-2.5 py-2 rounded-xl border border-cream-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-700 mb-1">Low ≤ %</label>
              <input
                type="number"
                min={0}
                max={100}
                value={tankForm.low_threshold_pct}
                onChange={(e) => setTankForm({ ...tankForm, low_threshold_pct: e.target.value })}
                className="w-full px-2.5 py-2 rounded-xl border border-cream-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-700 mb-1">Near Full %</label>
              <input
                type="number"
                min={1}
                max={100}
                value={tankForm.approaching_full_pct}
                onChange={(e) => setTankForm({ ...tankForm, approaching_full_pct: e.target.value })}
                className="w-full px-2.5 py-2 rounded-xl border border-cream-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-700 mb-1">Full ≥ %</label>
              <input
                type="number"
                min={1}
                max={100}
                value={tankForm.full_threshold_pct}
                onChange={(e) => setTankForm({ ...tankForm, full_threshold_pct: e.target.value })}
                className="w-full px-2.5 py-2 rounded-xl border border-cream-300 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTankModalOpen(false)} className="px-4 py-2 rounded-xl bg-cream-200 text-sm font-semibold text-ink-700">
              Cancel
            </button>
            <button type="submit" disabled={savingTank} className="px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold hover:bg-sage-500 hover:text-white transition">
              {savingTank ? 'Saving...' : 'Save Tank'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Manual / Simulated Tank Reading Modal */}
      <Modal
        open={Boolean(readingTank)}
        onClose={() => setReadingTank(null)}
        title={`Log Level — ${readingTank?.name || ''}`}
      >
        <form onSubmit={handleAddReading} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Measurement Value *</label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={readingForm.value}
                onChange={(e) => setReadingForm({ ...readingForm, value: e.target.value })}
                placeholder="e.g. 92"
                className="w-full px-3.5 py-2 rounded-xl border border-cream-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Unit *</label>
              <select
                value={readingForm.unit}
                onChange={(e) => setReadingForm({ ...readingForm, unit: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-cream-300 text-sm bg-white"
              >
                <option value="%">Percentage (%)</option>
                <option value="L">Litres (L)</option>
                <option value="kL">Kilolitres (kL)</option>
                <option value="cm">Ultrasonic Distance (cm)</option>
                <option value="m">Ultrasonic Distance (m)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-700 mb-1">Data Source</label>
            <select
              value={readingForm.data_source}
              onChange={(e) => setReadingForm({ ...readingForm, data_source: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-cream-300 text-sm bg-white"
            >
              <option value="manual">Manual Entry</option>
              <option value="simulation">Test Simulation</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-700 mb-1">Remarks</label>
            <input
              type="text"
              value={readingForm.remarks}
              onChange={(e) => setReadingForm({ ...readingForm, remarks: e.target.value })}
              placeholder="Optional note"
              className="w-full px-3.5 py-2 rounded-xl border border-cream-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReadingTank(null)} className="px-4 py-2 rounded-xl bg-cream-200 text-sm font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={savingReading} className="px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold">
              {savingReading ? 'Saving...' : 'Save Level'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Tank History Modal */}
      <Modal
        open={Boolean(historyTank)}
        onClose={() => setHistoryTank(null)}
        title={`Level History — ${historyTank?.name || ''}`}
      >
        {historyRows.length === 0 ? (
          <p className="text-sm text-ink-500 py-4 text-center">No readings logged for this tank yet.</p>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-cream-200">
            {historyRows.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-ink-900 tabular-nums">
                    {r.level_pct}% ({formatWater(r.volume_litres, preferredUnit)})
                    {r.raw_distance_cm != null && <span className="text-ink-400 font-normal ml-1">({r.raw_distance_cm} cm gap)</span>}
                  </p>
                  <p className="text-ink-500">{formatDateTime(r.recorded_at)}</p>
                </div>
                <StatusBadge value={r.data_source} label={dataSourceLabel(r.data_source)} />
              </div>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Water Tank"
        message={`Delete "${deleteTarget?.name}" and its level history?`}
        confirmText="Delete Tank"
      />
    </Layout>
  );
}
