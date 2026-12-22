import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, Info, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import { useSound } from '../context/SoundContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { alertTypeLabel, formatDateTime } from '../utils/format';

export default function AlertsPage() {
  const toast = useToast();
  const { isMuted, toggleMute, playAlertSound, clearPlayedKey } = useSound();
  const { subscribe } = useRealtime();

  const [alerts, setAlerts] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [buildings, setBuildings] = useState([]);
  const [tanks, setTanks] = useState([]);
  const [buildingId, setBuildingId] = useState('');
  const [tankId, setTankId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);

  const [actionAlert, setActionAlert] = useState(null);
  const [actionType, setActionType] = useState('resolve');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get('/buildings', { params: { page_size: 200 } }).then((res) => setBuildings(res.data.items || [])).catch(() => {});
    api.get('/tanks').then((res) => setTanks(res.data || [])).catch(() => {});
  }, []);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, page_size: pageSize };
      if (buildingId) params.building_id = buildingId;
      if (tankId) params.tank_id = tankId;
      if (startDate) params.start_date = startDate;
      if (statusFilter) params.status = statusFilter;
      if (severityFilter) params.severity = severityFilter;
      if (typeFilter) params.alert_type = typeFilter;

      const res = await api.get('/alerts', { params });
      setAlerts(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load alerts.'));
    } finally {
      setLoading(false);
    }
  }, [page, buildingId, tankId, startDate, statusFilter, severityFilter, typeFilter, toast]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    return subscribe(['alert_created', 'alert_updated'], () => loadAlerts());
  }, [subscribe, loadAlerts]);

  const handleEvaluate = async () => {
    setEvaluating(true);
    try {
      const res = await api.post('/alerts/evaluate');
      toast.info(`Rule check completed. ${res.data.alerts_generated} new alert(s) generated.`);
      loadAlerts();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Alert evaluation failed.'));
    } finally {
      setEvaluating(false);
    }
  };

  const openActionModal = (alert, type) => {
    setActionAlert(alert);
    setActionType(type);
    setNotes(alert.resolution_notes || '');
  };

  const submitAction = async (e) => {
    e.preventDefault();
    if (!actionAlert) return;
    setSubmitting(true);
    try {
      const endpoint =
        actionType === 'acknowledge'
          ? `/alerts/${actionAlert.id}/acknowledge`
          : `/alerts/${actionAlert.id}/resolve`;
      await api.put(endpoint, { resolution_notes: notes.trim() || null });
      if (actionType === 'resolve') {
        clearPlayedKey(actionAlert.event_key || `alert:${actionAlert.id}`);
      }
      toast.success(actionType === 'acknowledge' ? 'Alert acknowledged.' : 'Alert marked as resolved.');
      setActionAlert(null);
      loadAlerts();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update alert status.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout title="Usage Alerts">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Rule-Based Water Usage Alerts</h2>
          <p className="text-sm text-slate-500">
            Deterministic alerts for high consumption, sudden spikes, consecutive leakage patterns, and missing logs
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={toggleMute}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold border transition ${
              isMuted
                ? 'bg-tomato-50 text-tomato-700 border-tomato-200 hover:bg-tomato-100'
                : 'bg-sage-100 text-sage-800 border-sage-200 hover:bg-sage-200'
            }`}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {isMuted ? 'Sound Muted' : 'Sound Active'}
          </button>
          <button
            type="button"
            onClick={() => playAlertSound(null, 'high', true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-cream-300 text-ink-800 text-sm font-semibold hover:bg-cream-200 transition"
          >
            Test Sound
          </button>
          <button
            onClick={handleEvaluate}
            disabled={evaluating}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-ink-900 text-cream-100 text-sm font-semibold hover:bg-ink-800 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${evaluating ? 'animate-spin' : ''}`} />
            {evaluating ? 'Evaluating...' : 'Run Alert Check'}
          </button>
        </div>
      </div>

      {/* Transparency Notice */}
      <div className="mb-6 p-4 rounded-2xl bg-sky-50 border border-sky-200 flex items-start gap-3 text-sm text-sky-900">
        <Info className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
        <p>
          <strong>Note on Possible Leakage Alerts:</strong> A &ldquo;Possible Leakage Indicator&rdquo; is generated
          when consecutive readings exceed configured thresholds. It is a consumption-pattern indicator
          to guide physical plumbing inspection—not a confirmed physical leak sensor reading.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-cream-300/80 p-4 shadow-card mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <select
          value={buildingId}
          onChange={(e) => { setBuildingId(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white"
        >
          <option value="">All Buildings</option>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <select
          value={tankId}
          onChange={(e) => { setTankId(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white"
        >
          <option value="">All Tanks</option>
          {tanks.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          <option value="New">New</option>
          <option value="Acknowledged">Acknowledged</option>
          <option value="Resolved">Resolved</option>
        </select>
        <select
          value={severityFilter}
          onChange={(e) => { setSeverityFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white"
        >
          <option value="">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white"
        >
          <option value="">All Alert Types</option>
          <option value="tank_full">Tank Full</option>
          <option value="tank_overflow">Tank Overflow</option>
          <option value="tank_approaching_full">Approaching Full</option>
          <option value="tank_low">Tank Low</option>
          <option value="tank_empty">Tank Empty</option>
          <option value="pipeline_loss">Pipeline Water Loss</option>
          <option value="sensor_leak_detected">Leak Sensor Alert</option>
          <option value="high_usage">High Water Usage</option>
          <option value="sudden_increase">Sudden Usage Increase</option>
          <option value="possible_leakage">Possible Leakage</option>
          <option value="missing_readings">Missing Readings</option>
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white"
          aria-label="Filter from date"
        />
      </div>

      {loading ? (
        <LoadingSpinner label="Loading alerts..." />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={AlertTriangle}
          title="No alerts found"
          description="No alerts match your current filters."
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="divide-y divide-slate-100">
            {alerts.map((a) => (
              <div key={a.id} className="p-5 hover:bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono text-slate-400">#{a.id}</span>
                    <span className="text-sm font-bold text-navy-900">{alertTypeLabel(a.alert_type)}</span>
                    <StatusBadge value={a.severity} />
                    <StatusBadge value={a.status} />
                  </div>
                  <p className="text-xs font-semibold text-water-700">
                    {a.building_name}
                    {a.meter_name ? ` • ${a.meter_name} (${a.meter_number})` : ''}
                  </p>
                  <p className="text-sm text-slate-700 leading-relaxed">{a.description}</p>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-400 pt-1">
                    <span>Triggered: {formatDateTime(a.created_at)}</span>
                    {a.resolved_at && <span>Resolved: {formatDateTime(a.resolved_at)}</span>}
                    {a.resolution_notes && (
                      <span className="text-slate-600 font-medium">Notes: {a.resolution_notes}</span>
                    )}
                  </div>
                </div>

                {a.status !== 'Resolved' && (
                  <div className="flex items-center gap-2 shrink-0">
                    {a.status === 'New' && (
                      <button
                        onClick={() => openActionModal(a, 'acknowledge')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition"
                      >
                        <Eye className="w-3.5 h-3.5" /> Acknowledge
                      </button>
                    )}
                    <button
                      onClick={() => openActionModal(a, 'resolve')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </div>
      )}

      <Modal
        open={Boolean(actionAlert)}
        onClose={() => setActionAlert(null)}
        title={actionType === 'acknowledge' ? 'Acknowledge Alert' : 'Resolve Alert'}
      >
        <form onSubmit={submitAction} className="space-y-4">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
            <p className="font-bold text-navy-900">{actionAlert?.building_name}</p>
            <p className="mt-1">{actionAlert?.description}</p>
          </div>
          <div>
            <label className="block text-sm font-semibold text-navy-900 mb-1.5">
              Inspection / Resolution Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Document inspection findings, valve repairs, or follow-up actions..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActionAlert(null)}
              className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold"
            >
              {submitting ? 'Saving...' : actionType === 'acknowledge' ? 'Acknowledge' : 'Mark Resolved'}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
