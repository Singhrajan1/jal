import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Plus, Route, AlertTriangle, ArrowRight, Droplets, Trash2 } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import EmptyState from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { dataSourceLabel, formatDateTime, formatWater } from '../utils/format';

const STATUS_COLOR = {
  normal: '#677B55',
  warning: '#D97706',
  loss_detected: '#E8412C',
  no_data: '#8C9488',
  inactive: '#9CA3AF',
};

function DistributionLeafletMap({ nodes, pipelines, onSelectPipeline }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [28.6139, 77.209],
      zoom: 14,
      scrollWheelZoom: true,
    });

    // OpenStreetMap tile layer (adapter-ready: swap URL/layer for Google Maps provider later)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints = [];

    // Draw directed pipelines with midpoint directional arrow
    pipelines.forEach((p) => {
      if (!p.from_coords || !p.to_coords) return;
      const path = [p.from_coords, ...(p.waypoints || []), p.to_coords];
      path.forEach((pt) => boundsPoints.push(pt));
      const color = STATUS_COLOR[p.status] || '#8C9488';

      const line = L.polyline(path, {
        color,
        weight: p.status === 'loss_detected' ? 6 : 4.5,
        opacity: 0.9,
        dashArray: p.status === 'no_data' ? '8, 8' : null,
      }).addTo(group);

      const latest = p.latest_record;
      line.bindPopup(
        `<div style="font-family:Inter,sans-serif;min-width:190px;font-size:12px;">
          <strong style="font-size:13px;">${p.name}</strong><br/>
          <span style="color:#666;">${p.from_node_name} &rarr; ${p.to_node_name}</span><br/>
          <hr style="margin:6px 0;border-color:#eee;"/>
          Status: <strong style="color:${color};text-transform:uppercase;">${p.status.replace(/_/g, ' ')}</strong><br/>
          ${
            latest
              ? `Dispatched: <b>${latest.dispatched_litres.toLocaleString()} L</b><br/>
                 Received: <b>${latest.received_litres.toLocaleString()} L</b><br/>
                 Loss: <b style="color:${color};">${latest.water_loss_litres.toLocaleString()} L (${latest.water_loss_pct}%)</b>`
              : 'No dispatch/receipt data logged yet.'
          }
        </div>`
      );
      line.on('click', () => onSelectPipeline?.(p));

      // Compute arrow rotation at segment midpoint
      const midLat = (p.from_coords[0] + p.to_coords[0]) / 2;
      const midLng = (p.from_coords[1] + p.to_coords[1]) / 2;
      const angle = (Math.atan2(p.to_coords[1] - p.from_coords[1], p.to_coords[0] - p.from_coords[0]) * 180) / Math.PI;
      const arrowIcon = L.divIcon({
        className: 'pipeline-arrow-icon',
        html: `<div style="transform:rotate(${angle}deg);width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
                 <svg width="16" height="16" viewBox="0 0 24 24" fill="${color}" stroke="#fff" stroke-width="1.5">
                   <polygon points="12 2 22 20 12 15 2 20 12 2"></polygon>
                 </svg>
               </div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      L.marker([midLat, midLng], { icon: arrowIcon, interactive: false }).addTo(group);
    });

    // Draw infrastructure nodes
    nodes.forEach((n) => {
      if (n.latitude == null || n.longitude == null) return;
      boundsPoints.push([n.latitude, n.longitude]);
      const color =
        n.node_type === 'source' || n.node_type === 'pump_station'
          ? '#1B1F1A'
          : n.node_type === 'tank'
          ? '#677B55'
          : '#9CAF88';

      const marker = L.circleMarker([n.latitude, n.longitude], {
        radius: n.node_type === 'source' ? 10 : 8,
        fillColor: color,
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 1,
      }).addTo(group);

      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;font-size:12px;">
          <strong>${n.name}</strong><br/>
          <span style="color:#666;text-transform:capitalize;">${n.node_type.replace(/_/g, ' ')} • ${n.code}</span>
          ${n.tank_level_pct != null ? `<br/>Tank Level: <b>${n.tank_level_pct}%</b>` : ''}
          <br/><span style="color:#888;font-size:11px;">${n.latitude.toFixed(5)}, ${n.longitude.toFixed(5)}</span>
        </div>`
      );
    });

    if (boundsPoints.length >= 2) {
      map.fitBounds(boundsPoints, { padding: [45, 45], maxZoom: 16 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 15);
    }
  }, [nodes, pipelines, onSelectPipeline]);

  return <div ref={containerRef} className="w-full h-[430px] rounded-2xl border border-cream-300 bg-cream-100" />;
}

export default function DistributionMapPage() {
  const { user, preferredUnit } = useAuth();
  const { subscribe } = useRealtime();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [network, setNetwork] = useState({ nodes: [], pipelines: [], buildings: [], tanks: [] });
  const [records, setRecords] = useState([]);
  const [selectedPipeline, setSelectedPipeline] = useState(null);

  const [nodeModal, setNodeModal] = useState(false);
  const [nodeForm, setNodeForm] = useState({
    code: '',
    name: '',
    node_type: 'source',
    building_id: '',
    tank_id: '',
    latitude: '28.6139',
    longitude: '77.2090',
    description: '',
  });

  const [pipeModal, setPipeModal] = useState(false);
  const [pipeForm, setPipeForm] = useState({
    code: '',
    name: '',
    from_node_id: '',
    to_node_id: '',
    length_meters: '',
    diameter_mm: '',
    material: 'DI / HDPE',
    loss_threshold_pct: '5',
    loss_tolerance_litres: '20',
  });

  const [dispatchModal, setDispatchModal] = useState(false);
  const [dispatchForm, setDispatchForm] = useState({
    pipeline_id: '',
    dispatched_litres: '',
    received_litres: '',
    data_source: 'manual',
    notes: '',
  });

  const loadNetwork = useCallback(async () => {
    setLoading(true);
    try {
      const [netRes, recRes] = await Promise.all([
        api.get('/distribution/network'),
        api.get('/distribution/records', { params: { limit: 30 } }),
      ]);
      setNetwork(netRes.data || { nodes: [], pipelines: [], buildings: [], tanks: [] });
      setRecords(recRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load water distribution network.'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadNetwork();
  }, [loadNetwork]);

  useEffect(() => {
    return subscribe('distribution_recorded', () => {
      loadNetwork();
    });
  }, [subscribe, loadNetwork]);

  const handleCreateNode = async (e) => {
    e.preventDefault();
    try {
      await api.post('/distribution/nodes', {
        ...nodeForm,
        building_id: nodeForm.building_id ? Number(nodeForm.building_id) : null,
        tank_id: nodeForm.tank_id ? Number(nodeForm.tank_id) : null,
        latitude: nodeForm.latitude !== '' ? Number(nodeForm.latitude) : null,
        longitude: nodeForm.longitude !== '' ? Number(nodeForm.longitude) : null,
      });
      toast.success('Distribution node added to map.');
      setNodeModal(false);
      loadNetwork();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to create node.'));
    }
  };

  const handleCreatePipeline = async (e) => {
    e.preventDefault();
    try {
      await api.post('/distribution/pipelines', {
        code: pipeForm.code,
        name: pipeForm.name,
        from_node_id: Number(pipeForm.from_node_id),
        to_node_id: Number(pipeForm.to_node_id),
        length_meters: pipeForm.length_meters ? Number(pipeForm.length_meters) : null,
        diameter_mm: pipeForm.diameter_mm ? Number(pipeForm.diameter_mm) : null,
        material: pipeForm.material || null,
        loss_threshold_pct: Number(pipeForm.loss_threshold_pct),
        loss_tolerance_litres: Number(pipeForm.loss_tolerance_litres),
      });
      toast.success('Pipeline connection created.');
      setPipeModal(false);
      loadNetwork();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to create pipeline.'));
    }
  };

  const handleRecordDispatch = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/distribution/pipelines/${dispatchForm.pipeline_id}/records`, {
        dispatched_litres: Number(dispatchForm.dispatched_litres),
        received_litres: Number(dispatchForm.received_litres),
        data_source: dispatchForm.data_source,
        notes: dispatchForm.notes.trim() || null,
      });
      const rec = res.data.record;
      if (rec.status === 'loss_detected') {
        toast.error(`Water loss detected! Lost ${rec.water_loss_litres} L (${rec.water_loss_pct}%). Alert generated.`);
      } else {
        toast.success(`Distribution logged. Loss: ${rec.water_loss_litres} L (${rec.water_loss_pct}%).`);
      }
      setDispatchModal(false);
      loadNetwork();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to record distribution.'));
    }
  };

  const handleDeletePipeline = async (id) => {
    try {
      await api.delete(`/distribution/pipelines/${id}`);
      toast.success('Pipeline deleted.');
      setSelectedPipeline(null);
      loadNetwork();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete pipeline.'));
    }
  };

  const previewDispatched = Number(dispatchForm.dispatched_litres || 0);
  const previewReceived = Number(dispatchForm.received_litres || 0);
  const previewLoss = previewDispatched - previewReceived;
  const previewPct = previewDispatched > 0 ? (previewLoss / previewDispatched) * 100 : 0;

  return (
    <Layout title="Water Distribution Map">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-xl font-bold text-ink-900">Geographical Pipeline &amp; Loss Tracking</h2>
          <p className="text-sm text-ink-500">
            Track water from Point A to Point B using flow meters at source &amp; destination points.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {network.pipelines.length > 0 && (
            <button
              onClick={() => {
                setDispatchForm({
                  pipeline_id: String(selectedPipeline?.id || network.pipelines[0].id),
                  dispatched_litres: '',
                  received_litres: '',
                  data_source: 'manual',
                  notes: '',
                });
                setDispatchModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sage-400 text-ink-900 text-xs sm:text-sm font-semibold hover:bg-sage-500 hover:text-white transition"
            >
              <Droplets className="w-4 h-4" /> Log Dispatch vs Receipt
            </button>
          )}
          {isAdmin && (
            <>
              <button
                onClick={() => setNodeModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-cream-300 text-ink-800 text-xs sm:text-sm font-semibold hover:bg-cream-200 transition"
              >
                <MapPin className="w-4 h-4" /> Add Point
              </button>
              <button
                onClick={() => {
                  setPipeForm({
                    ...pipeForm,
                    from_node_id: network.nodes[0]?.id ? String(network.nodes[0].id) : '',
                    to_node_id: network.nodes[1]?.id ? String(network.nodes[1].id) : '',
                  });
                  setPipeModal(true);
                }}
                disabled={network.nodes.length < 2}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 text-cream-100 text-xs sm:text-sm font-semibold hover:bg-ink-800 transition disabled:opacity-50"
              >
                <Route className="w-4 h-4" /> Connect Pipeline
              </button>
            </>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 mb-4 text-xs text-ink-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1.5 rounded-full bg-sage-600 inline-block" /> Normal Flow
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1.5 rounded-full bg-amber-600 inline-block" /> Warning Loss
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1.5 rounded-full bg-tomato-500 inline-block" /> Possible Leakage / Loss
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1.5 rounded-full bg-ink-400 inline-block" /> No Flow Data Yet
        </span>
        <span className="ml-auto text-[11px] text-ink-400">
          Map: OpenStreetMap / Leaflet • GPS locates infrastructure; flow meters detect losses
        </span>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading distribution network map..." />
      ) : (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-cream-300/80 p-3 shadow-card">
            <DistributionLeafletMap
              nodes={network.nodes}
              pipelines={network.pipelines}
              onSelectPipeline={setSelectedPipeline}
            />
          </div>

          {/* Pipeline Cards */}
          <div>
            <h3 className="text-base font-bold text-ink-900 mb-3">Registered Pipelines ({network.pipelines.length})</h3>
            {network.pipelines.length === 0 ? (
              <EmptyState
                icon={Route}
                title="No pipelines mapped yet"
                description="Add at least two geographical points (e.g., Source Sump and Overhead Tank / Building), then connect them with a pipeline."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {network.pipelines.map((p) => {
                  const latest = p.latest_record;
                  return (
                    <div
                      key={p.id}
                      className={`bg-white rounded-2xl border p-5 shadow-card ${
                        p.status === 'loss_detected' ? 'border-tomato-300' : 'border-cream-300/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-mono text-ink-400">{p.code}</p>
                          <h4 className="text-sm font-bold text-ink-900">{p.name}</h4>
                          <p className="text-xs text-ink-500 mt-1 flex items-center gap-1">
                            {p.from_node_name} <ArrowRight className="w-3 h-3" /> {p.to_node_name}
                          </p>
                        </div>
                        <StatusBadge value={p.status} />
                      </div>

                      {latest ? (
                        <div className="mt-4 pt-3 border-t border-cream-200 grid grid-cols-3 gap-2 text-xs">
                          <div>
                            <p className="text-ink-400">Dispatched</p>
                            <p className="font-bold text-ink-900 tabular-nums">
                              {formatWater(latest.dispatched_litres, preferredUnit)}
                            </p>
                          </div>
                          <div>
                            <p className="text-ink-400">Received</p>
                            <p className="font-bold text-ink-900 tabular-nums">
                              {formatWater(latest.received_litres, preferredUnit)}
                            </p>
                          </div>
                          <div>
                            <p className="text-ink-400">Loss</p>
                            <p className={`font-bold tabular-nums ${p.status === 'loss_detected' ? 'text-tomato-600' : 'text-sage-700'}`}>
                              {latest.water_loss_pct}%
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-4 pt-3 border-t border-cream-200 text-xs text-ink-400">
                          No dispatched/received reading logged yet.
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between text-[11px] text-ink-400">
                        <span>Threshold: {p.loss_threshold_pct}% (±{p.loss_tolerance_litres} L)</span>
                        {isAdmin && (
                          <button
                            onClick={() => handleDeletePipeline(p.id)}
                            className="p-1 text-ink-400 hover:text-tomato-600"
                            title="Delete pipeline"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Historical Distribution Table */}
          <div className="bg-white rounded-2xl border border-cream-300/80 shadow-card overflow-hidden">
            <div className="px-5 py-4 border-b border-cream-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink-900">Distribution &amp; Water Loss History</h3>
              <span className="text-xs text-ink-400">Loss = Dispatched &minus; Received</span>
            </div>
            {records.length === 0 ? (
              <div className="p-6 text-center text-sm text-ink-500">
                No distribution records logged yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-cream-100 text-ink-500 uppercase">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Date</th>
                      <th className="text-left px-4 py-3 font-semibold">Pipeline</th>
                      <th className="text-right px-4 py-3 font-semibold">Dispatched</th>
                      <th className="text-right px-4 py-3 font-semibold">Received</th>
                      <th className="text-right px-4 py-3 font-semibold">Water Loss</th>
                      <th className="text-left px-4 py-3 font-semibold">Source</th>
                      <th className="text-left px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {records.map((r) => (
                      <tr key={r.id} className="hover:bg-cream-50">
                        <td className="px-4 py-3 text-ink-500 tabular-nums whitespace-nowrap">
                          {formatDateTime(r.period_end)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-ink-900">{r.pipeline_name}</p>
                          <p className="text-ink-400">{r.from_node_name} &rarr; {r.to_node_name}</p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">
                          {formatWater(r.dispatched_litres, preferredUnit)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">
                          {formatWater(r.received_litres, preferredUnit)}
                        </td>
                        <td className={`px-4 py-3 text-right tabular-nums font-bold ${r.status === 'loss_detected' ? 'text-tomato-600' : 'text-ink-800'}`}>
                          {formatWater(r.water_loss_litres, preferredUnit)} ({r.water_loss_pct}%)
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={r.data_source} label={dataSourceLabel(r.data_source)} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={r.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Node Modal */}
      <Modal open={nodeModal} onClose={() => setNodeModal(false)} title="Add Infrastructure Point">
        <form onSubmit={handleCreateNode} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Code *</label>
              <input type="text" required value={nodeForm.code} onChange={(e) => setNodeForm({ ...nodeForm, code: e.target.value })} placeholder="SRC-01" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Name *</label>
              <input type="text" required value={nodeForm.name} onChange={(e) => setNodeForm({ ...nodeForm, name: e.target.value })} placeholder="Main Sump Point A" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Point Type</label>
              <select value={nodeForm.node_type} onChange={(e) => setNodeForm({ ...nodeForm, node_type: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                <option value="source">Water Source</option>
                <option value="pump_station">Pump Station</option>
                <option value="tank">Water Tank</option>
                <option value="junction">Pipeline Junction</option>
                <option value="building">Building Entry</option>
                <option value="meter">Flow Meter Point</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Linked Building</label>
              <select value={nodeForm.building_id} onChange={(e) => setNodeForm({ ...nodeForm, building_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                <option value="">None</option>
                {network.buildings.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Latitude</label>
              <input type="number" step="any" value={nodeForm.latitude} onChange={(e) => setNodeForm({ ...nodeForm, latitude: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Longitude</label>
              <input type="number" step="any" value={nodeForm.longitude} onChange={(e) => setNodeForm({ ...nodeForm, longitude: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNodeModal(false)} className="px-4 py-2 rounded-xl bg-cream-200 text-sm font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold">Add Point</button>
          </div>
        </form>
      </Modal>

      {/* Connect Pipeline Modal */}
      <Modal open={pipeModal} onClose={() => setPipeModal(false)} title="Create Pipeline Connection">
        <form onSubmit={handleCreatePipeline} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Pipeline Code *</label>
              <input type="text" required value={pipeForm.code} onChange={(e) => setPipeForm({ ...pipeForm, code: e.target.value })} placeholder="PIPE-A-B" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Name *</label>
              <input type="text" required value={pipeForm.name} onChange={(e) => setPipeForm({ ...pipeForm, name: e.target.value })} placeholder="Main Feeder Line" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">From (Point A) *</label>
              <select required value={pipeForm.from_node_id} onChange={(e) => setPipeForm({ ...pipeForm, from_node_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                {network.nodes.map((n) => (
                  <option key={n.id} value={n.id}>{n.name} ({n.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">To (Point B) *</label>
              <select required value={pipeForm.to_node_id} onChange={(e) => setPipeForm({ ...pipeForm, to_node_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
                {network.nodes.map((n) => (
                  <option key={n.id} value={n.id}>{n.name} ({n.code})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Loss Threshold (%)</label>
              <input type="number" min={0.1} max={100} step="any" value={pipeForm.loss_threshold_pct} onChange={(e) => setPipeForm({ ...pipeForm, loss_threshold_pct: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Tolerance (Litres)</label>
              <input type="number" min={0} step="any" value={pipeForm.loss_tolerance_litres} onChange={(e) => setPipeForm({ ...pipeForm, loss_tolerance_litres: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPipeModal(false)} className="px-4 py-2 rounded-xl bg-cream-200 text-sm font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-ink-900 text-cream-100 text-sm font-semibold">Create Pipeline</button>
          </div>
        </form>
      </Modal>

      {/* Log Dispatch vs Receipt Modal */}
      <Modal open={dispatchModal} onClose={() => setDispatchModal(false)} title="Record Dispatched vs Received Water">
        <form onSubmit={handleRecordDispatch} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink-700 mb-1">Pipeline *</label>
            <select required value={dispatchForm.pipeline_id} onChange={(e) => setDispatchForm({ ...dispatchForm, pipeline_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
              {network.pipelines.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.from_node_name} → {p.to_node_name})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Dispatched (Litres) *</label>
              <input type="number" required min={0} step="any" value={dispatchForm.dispatched_litres} onChange={(e) => setDispatchForm({ ...dispatchForm, dispatched_litres: e.target.value })} placeholder="e.g. 1000" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1">Received (Litres) *</label>
              <input type="number" required min={0} step="any" value={dispatchForm.received_litres} onChange={(e) => setDispatchForm({ ...dispatchForm, received_litres: e.target.value })} placeholder="e.g. 880" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>

          {dispatchForm.dispatched_litres !== '' && dispatchForm.received_litres !== '' && (
            <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${previewPct >= 5 ? 'bg-tomato-50 border-tomato-200 text-tomato-700' : 'bg-sage-50 border-sage-200 text-sage-800'}`}>
              {previewPct >= 5 && <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>
                Calculated Loss: <strong>{previewLoss.toFixed(1)} L ({previewPct.toFixed(1)}%)</strong>
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-ink-700 mb-1">Data Source</label>
            <select value={dispatchForm.data_source} onChange={(e) => setDispatchForm({ ...dispatchForm, data_source: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-white">
              <option value="manual">Manual Entry</option>
              <option value="simulation">Test Simulation</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-700 mb-1">Notes</label>
            <input type="text" value={dispatchForm.notes} onChange={(e) => setDispatchForm({ ...dispatchForm, notes: e.target.value })} placeholder="Optional inspection notes" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDispatchModal(false)} className="px-4 py-2 rounded-xl bg-cream-200 text-sm font-semibold">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-sage-400 text-ink-900 text-sm font-semibold">Save &amp; Check Loss</button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}
