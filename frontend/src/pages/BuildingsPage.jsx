import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Plus, Search, Pencil, Trash2, Eye, Layers } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatWater } from '../utils/format';

const BUILDING_TYPES = [
  'School',
  'College',
  'Office',
  'Residential Society',
  'Hospital',
  'Commercial Building',
  'Other',
];

export default function BuildingsPage() {
  const { user, preferredUnit, refreshDemoStatus } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [buildings, setBuildings] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 18;
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadBuildings = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, page_size: pageSize };
      if (search.trim()) params.search = search.trim();
      if (typeFilter) params.building_type = typeFilter;
      const res = await api.get('/buildings', { params });
      setBuildings(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load buildings.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, typeFilter, toast]);

  useEffect(() => {
    loadBuildings();
  }, [loadBuildings]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/buildings/${deleteTarget.id}`);
      toast.success(`Building "${deleteTarget.name}" deleted.`);
      setDeleteTarget(null);
      loadBuildings();
      refreshDemoStatus?.();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete building.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout title="Buildings">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Building Directory</h2>
          <p className="text-sm text-slate-500">
            Manage monitored buildings, daily usage limits, and assigned staff
          </p>
        </div>
        {isAdmin && (
          <Link
            to="/buildings/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 transition self-start"
          >
            <Plus className="w-4 h-4" /> Add Building
          </Link>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card mb-6 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by building name or address..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
          className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
        >
          <option value="">All Building Types</option>
          {BUILDING_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading buildings..." />
      ) : buildings.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No buildings found"
          description={
            isAdmin
              ? 'Add your first building to start assigning water meters and tracking consumption.'
              : 'No buildings match your filters or are currently assigned to you.'
          }
          action={
            isAdmin && (
              <Link
                to="/buildings/new"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold"
              >
                <Plus className="w-4 h-4" /> Add Building
              </Link>
            )
          }
        />
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {buildings.map((b) => (
            <div
              key={b.id}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-water-50 text-water-700 text-xs font-semibold">
                      {b.building_type}
                    </span>
                    {b.name?.startsWith('[DEMO]') && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-bold uppercase tracking-wide">
                        Sample Data
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Layers className="w-3.5 h-3.5" /> {b.floors} floors
                  </span>
                </div>
                <h3 className="text-lg font-bold text-navy-900 mt-2.5">{b.name}</h3>
                <p className="text-xs text-slate-500 mt-1">{b.address}</p>

                <div className="mt-4 grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 text-xs">
                  <div>
                    <p className="text-slate-400">Daily Limit</p>
                    <p className="font-bold text-navy-900 tabular-nums">
                      {formatWater(b.daily_usage_limit, preferredUnit)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Total Logged</p>
                    <p className="font-bold text-water-700 tabular-nums">
                      {formatWater(b.total_consumption, preferredUnit)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Meters</p>
                    <p className="font-bold text-navy-900">{b.meter_count}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Assigned Staff</p>
                    <p className="font-semibold text-navy-900 truncate">
                      {b.assigned_staff_name || 'Unassigned'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <Link
                  to={`/buildings/${b.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-water-700 hover:text-water-800"
                >
                  <Eye className="w-4 h-4" /> View Details
                </Link>
                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/buildings/${b.id}/edit`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100 transition"
                      title="Edit Building"
                    >
                      <Pencil className="w-4 h-4" />
                    </Link>
                    <button
                      onClick={() => setDeleteTarget(b)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
                      title="Delete Building"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-6 rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Building"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? All associated meters, readings, and alerts will also be permanently deleted.`}
        confirmText="Delete Building"
      />
    </Layout>
  );
}
