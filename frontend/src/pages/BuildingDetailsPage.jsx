import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Gauge, Droplets, AlertTriangle, Pencil, Plus } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { alertTypeLabel, formatDate, formatWater } from '../utils/format';

export default function BuildingDetailsPage() {
  const { id } = useParams();
  const { user, preferredUnit } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await api.get(`/buildings/${id}`);
        if (active) setData(res.data);
      } catch (err) {
        toast.error(extractErrorMessage(err, 'Failed to load building details.'));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [id, toast]);

  if (loading) {
    return (
      <Layout title="Building Details">
        <LoadingSpinner />
      </Layout>
    );
  }

  if (!data) {
    return (
      <Layout title="Building Details">
        <EmptyState title="Building not available" description="The requested building could not be loaded." />
      </Layout>
    );
  }

  const { building, meters, recent_readings, alerts } = data;

  return (
    <Layout title={building.name}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <Link to="/buildings" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy-900">
          <ArrowLeft className="w-4 h-4" /> Back to Buildings
        </Link>
        <div className="flex items-center gap-2.5">
          <Link
            to="/readings/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Log Reading
          </Link>
          {isAdmin && (
            <Link
              to={`/buildings/${building.id}/edit`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 text-navy-900 text-sm font-semibold hover:bg-slate-50"
            >
              <Pencil className="w-4 h-4" /> Edit Building
            </Link>
          )}
        </div>
      </div>

      {/* Building Overview Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-water-50 text-water-700 text-xs font-semibold">
                {building.building_type}
              </span>
              {building.name?.startsWith('[DEMO]') && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold uppercase tracking-wide">
                  Sample Data
                </span>
              )}
            </div>
            <h2 className="text-2xl font-extrabold text-navy-900 mt-2">{building.name}</h2>
            <p className="text-sm text-slate-500 mt-0.5">{building.address}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-2xl text-xs">
            <div>
              <p className="text-slate-400">Floors</p>
              <p className="text-base font-bold text-navy-900">{building.floors}</p>
            </div>
            <div>
              <p className="text-slate-400">Daily Limit</p>
              <p className="text-base font-bold text-navy-900 tabular-nums">
                {formatWater(building.daily_usage_limit, preferredUnit)}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Total Logged</p>
              <p className="text-base font-bold text-water-700 tabular-nums">
                {formatWater(building.total_consumption, preferredUnit)}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Assigned Staff</p>
              <p className="text-sm font-bold text-navy-900 mt-0.5">
                {building.assigned_staff_name || 'Unassigned'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Connected Meters */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <Gauge className="w-4 h-4 text-water-600" /> Connected Water Meters ({meters.length})
            </h3>
            {isAdmin && (
              <Link to="/meters/new" className="text-xs font-semibold text-water-600 hover:underline">
                + Add Meter
              </Link>
            )}
          </div>
          {meters.length === 0 ? (
            <EmptyState title="No meters attached" description="Assign a water meter to this building to record readings." />
          ) : (
            <div className="space-y-3">
              {meters.map((m) => (
                <div key={m.id} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-navy-900">{m.meter_name}</p>
                    <p className="text-xs text-slate-500">
                      {m.meter_number} • {m.meter_type} ({m.unit})
                    </p>
                  </div>
                  <StatusBadge value={m.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Alerts */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
          <h3 className="text-base font-bold text-navy-900 flex items-center gap-2 mb-4">
            <AlertTriangle className="w-4 h-4 text-amber-500" /> Building Alerts ({alerts.length})
          </h3>
          {alerts.length === 0 ? (
            <EmptyState title="No alerts recorded" description="No abnormal usage alerts for this building." />
          ) : (
            <div className="space-y-3">
              {alerts.map((a) => (
                <div key={a.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-navy-900">{alertTypeLabel(a.alert_type)}</span>
                    <StatusBadge value={a.status} />
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{a.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Readings */}
      <div className="mt-6 bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
            <Droplets className="w-4 h-4 text-water-600" /> Recent Meter Readings
          </h3>
          <Link to="/readings" className="text-xs font-semibold text-water-600 hover:underline">
            View All Readings
          </Link>
        </div>
        {recent_readings.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No readings logged" description="No readings have been recorded for this building yet." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="text-left px-5 py-3 font-semibold">Date</th>
                  <th className="text-left px-5 py-3 font-semibold">Meter</th>
                  <th className="text-right px-5 py-3 font-semibold">Reading</th>
                  <th className="text-right px-5 py-3 font-semibold">Consumption</th>
                  <th className="text-left px-5 py-3 font-semibold">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent_readings.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3 tabular-nums text-slate-600">{formatDate(r.reading_date)}</td>
                    <td className="px-5 py-3 font-medium text-navy-900">
                      {r.meter_name} <span className="text-xs text-slate-400">({r.meter_number})</span>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                      {r.reading_value} {r.meter_unit}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums font-bold text-water-700">
                      {formatWater(r.consumption, preferredUnit)}
                    </td>
                    <td className="px-5 py-3 text-slate-500 text-xs">{r.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Layout>
  );
}
