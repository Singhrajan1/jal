import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Droplets, Plus, Upload, Search, Pencil, Trash2 } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import Pagination from '../components/Pagination';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDate, formatWater } from '../utils/format';

export default function ReadingsPage() {
  const { user, preferredUnit } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [readings, setReadings] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [buildings, setBuildings] = useState([]);
  const [meters, setMeters] = useState([]);
  const [buildingId, setBuildingId] = useState('');
  const [meterId, setMeterId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [editItem, setEditItem] = useState(null);
  const [editForm, setEditForm] = useState({ reading_value: '', reading_date: '', remarks: '', is_reset: false });
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get('/buildings', { params: { page_size: 200 } }),
      api.get('/meters', { params: { page_size: 200 } }),
    ])
      .then(([bRes, mRes]) => {
        setBuildings(bRes.data.items || []);
        setMeters(mRes.data.items || []);
      })
      .catch(() => {});
  }, []);

  const loadReadings = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, page_size: pageSize };
      if (buildingId) params.building_id = buildingId;
      if (meterId) params.meter_id = meterId;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (search.trim()) params.search = search.trim();

      const res = await api.get('/readings', { params });
      setReadings(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load water readings.'));
    } finally {
      setLoading(false);
    }
  }, [page, buildingId, meterId, startDate, endDate, search, toast]);

  useEffect(() => {
    loadReadings();
  }, [loadReadings]);

  const openEdit = (r) => {
    setEditItem(r);
    setEditForm({
      reading_value: String(r.reading_value),
      reading_date: r.reading_date,
      remarks: r.remarks || '',
      is_reset: Boolean(r.is_reset),
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editItem) return;
    setSavingEdit(true);
    try {
      await api.put(`/readings/${editItem.id}`, {
        reading_value: Number(editForm.reading_value),
        reading_date: editForm.reading_date,
        remarks: editForm.remarks,
        is_reset: isAdmin ? editForm.is_reset : undefined,
      });
      toast.success('Reading updated and consumption recalculated.');
      setEditItem(null);
      loadReadings();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update reading.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/readings/${deleteTarget.id}`);
      toast.success('Reading deleted and subsequent readings recalculated.');
      setDeleteTarget(null);
      loadReadings();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete reading.'));
    } finally {
      setDeleting(false);
    }
  };

  const filteredMeters = buildingId ? meters.filter((m) => String(m.building_id) === buildingId) : meters;

  return (
    <Layout title="Water Readings">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Water Meter Readings</h2>
          <p className="text-sm text-slate-500">
            Cumulative consumption = Current Reading &minus; Previous Reading
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/readings/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 transition"
          >
            <Plus className="w-4 h-4" /> Add Reading
          </Link>
          {isAdmin && (
            <Link
              to="/readings/import"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-navy-900 text-sm font-semibold hover:bg-slate-50 transition"
            >
              <Upload className="w-4 h-4" /> Import CSV / Excel
            </Link>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search meter or remarks..."
            className="w-full pl-10 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
          />
        </div>
        <select
          value={buildingId}
          onChange={(e) => { setBuildingId(e.target.value); setMeterId(''); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
        >
          <option value="">All Buildings</option>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <select
          value={meterId}
          onChange={(e) => { setMeterId(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
        >
          <option value="">All Meters</option>
          {filteredMeters.map((m) => (
            <option key={m.id} value={m.id}>{m.meter_name} ({m.meter_number})</option>
          ))}
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
          aria-label="Start Date"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
          aria-label="End Date"
        />
      </div>

      {loading ? (
        <LoadingSpinner label="Loading readings..." />
      ) : readings.length === 0 ? (
        <EmptyState
          icon={Droplets}
          title="No readings match your filters"
          description="Log daily water readings or adjust your search filters."
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="text-left px-5 py-3.5 font-semibold">Date</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Building</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Meter</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Reading</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Consumption</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Remarks</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {readings.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDate(r.reading_date)}
                    </td>
                    <td className="px-5 py-3 font-semibold text-navy-900">
                      {r.building_name}
                      {(r.building_name?.startsWith('[DEMO]') || r.remarks?.startsWith('[DEMO]')) && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          DEMO
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-800">{r.meter_name}</p>
                      <p className="text-xs text-slate-400 font-mono">{r.meter_number}</p>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {r.reading_value.toLocaleString()} {r.meter_unit}
                      {r.is_reset && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          RESET
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums font-bold text-water-700 whitespace-nowrap">
                      {formatWater(r.consumption, preferredUnit)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500 max-w-xs truncate">{r.remarks || '—'}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openEdit(r)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100"
                          title="Edit Reading"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => setDeleteTarget(r)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                            title="Delete Reading"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </div>
      )}

      {/* Edit Modal */}
      <Modal open={Boolean(editItem)} onClose={() => setEditItem(null)} title="Edit Water Reading">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <p className="text-xs text-slate-500">
            Meter: <span className="font-semibold text-navy-900">{editItem?.meter_name} ({editItem?.meter_unit})</span>
          </p>
          <div>
            <label className="block text-sm font-semibold text-navy-900 mb-1">Reading Date *</label>
            <input
              type="date"
              required
              value={editForm.reading_date}
              onChange={(e) => setEditForm({ ...editForm, reading_date: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-navy-900 mb-1">
              Reading Value ({editItem?.meter_unit}) *
            </label>
            <input
              type="number"
              required
              min={0}
              step="any"
              value={editForm.reading_value}
              onChange={(e) => setEditForm({ ...editForm, reading_value: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-navy-900 mb-1">Remarks</label>
            <input
              type="text"
              value={editForm.remarks}
              onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          {isAdmin && editItem?.meter_type === 'Cumulative' && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={editForm.is_reset}
                onChange={(e) => setEditForm({ ...editForm, is_reset: e.target.checked })}
                className="rounded border-slate-300"
              />
              Mark as Cumulative Meter Reset (Admin only)
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditItem(null)}
              className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="px-4 py-2 rounded-xl bg-water-600 text-white text-sm font-semibold"
            >
              {savingEdit ? 'Updating...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Water Reading"
        message={`Delete reading on ${deleteTarget?.reading_date} for "${deleteTarget?.meter_name}"? Subsequent cumulative readings will be recalculated automatically.`}
        confirmText="Delete Reading"
      />
    </Layout>
  );
}
