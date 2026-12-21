import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gauge, Plus, Search, Pencil, Trash2, History } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import Modal from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDate, formatWater } from '../utils/format';

export default function MetersPage() {
  const { user, preferredUnit } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [meters, setMeters] = useState([]);
  const [buildings, setBuildings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (buildingFilter) params.building_id = buildingFilter;
      if (statusFilter) params.status = statusFilter;

      const [mRes, bRes] = await Promise.all([
        api.get('/meters', { params: { ...params, page_size: 200 } }),
        api.get('/buildings', { params: { page_size: 200 } }),
      ]);
      setMeters(mRes.data.items || []);
      setBuildings(bRes.data.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load water meters.'));
    } finally {
      setLoading(false);
    }
  }, [search, buildingFilter, statusFilter, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openHistory = async (meter) => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const res = await api.get(`/meters/${meter.id}`);
      setHistoryData(res.data);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to fetch meter history.'));
      setHistoryOpen(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/meters/${deleteTarget.id}`);
      toast.success(`Meter "${deleteTarget.meter_name}" removed.`);
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete meter.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout title="Water Meters">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Water Meter Registry</h2>
          <p className="text-sm text-slate-500">
            Track cumulative and direct meters, units, status, and IoT-ready identifiers
          </p>
        </div>
        {isAdmin && (
          <Link
            to="/meters/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 transition self-start"
          >
            <Plus className="w-4 h-4" /> Add Water Meter
          </Link>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search meter ID or name..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
          />
        </div>
        <select
          value={buildingFilter}
          onChange={(e) => setBuildingFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
        >
          <option value="">All Buildings</option>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
        >
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="Maintenance">Maintenance</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading water meters..." />
      ) : meters.length === 0 ? (
        <EmptyState
          icon={Gauge}
          title="No water meters found"
          description="Register water meters under your buildings to begin capturing consumption readings."
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="text-left px-5 py-3.5 font-semibold">Meter ID &amp; Name</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Building</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Type / Unit</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Latest Reading</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Total Logged</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Status</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {meters.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-navy-900">{m.meter_name}</p>
                      <p className="text-xs text-slate-500 font-mono">{m.meter_number}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 font-medium">{m.building_name}</td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {m.meter_type} <span className="text-xs font-semibold text-water-700">({m.unit})</span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 tabular-nums">
                      {m.latest_reading_value != null ? (
                        <div>
                          <p className="font-semibold text-navy-900">
                            {m.latest_reading_value} {m.unit}
                          </p>
                          <p className="text-xs text-slate-400">{formatDate(m.latest_reading_date)}</p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">No readings</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-water-700 tabular-nums">
                      {formatWater(m.total_consumption, preferredUnit)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge value={m.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openHistory(m)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-water-700 hover:bg-water-50 transition"
                          title="View Meter History"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <>
                            <Link
                              to={`/meters/${m.id}/edit`}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100 transition"
                              title="Edit Meter"
                            >
                              <Pencil className="w-4 h-4" />
                            </Link>
                            <button
                              onClick={() => setDeleteTarget(m)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
                              title="Remove Meter"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Meter History Modal */}
      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={historyData ? `${historyData.meter.meter_name} (${historyData.meter.meter_number})` : 'Meter History'}
        maxWidth="max-w-2xl"
      >
        {historyLoading ? (
          <LoadingSpinner label="Fetching reading history..." />
        ) : historyData?.history?.length === 0 ? (
          <EmptyState title="No history yet" description="No readings recorded for this water meter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="text-left px-4 py-2.5">Date</th>
                  <th className="text-right px-4 py-2.5">Reading</th>
                  <th className="text-right px-4 py-2.5">Consumption</th>
                  <th className="text-left px-4 py-2.5">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyData?.history?.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 tabular-nums text-slate-600">{formatDate(h.reading_date)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                      {h.reading_value} {historyData.meter.unit}
                      {h.is_reset && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                          RESET
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-bold text-water-700">
                      {formatWater(h.consumption, preferredUnit)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{h.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Remove Water Meter"
        message={`Are you sure you want to remove meter "${deleteTarget?.meter_name}" (${deleteTarget?.meter_number})? All readings attached to this meter will be deleted.`}
        confirmText="Remove Meter"
      />
    </Layout>
  );
}
