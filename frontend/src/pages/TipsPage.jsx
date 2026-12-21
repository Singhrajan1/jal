import { useCallback, useEffect, useState } from 'react';
import { Lightbulb, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const CATEGORIES = ['Home', 'School', 'Office', 'Building Management', 'General Conservation'];

export default function TipsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const toast = useToast();

  const [tips, setTips] = useState([]);
  const [featured, setFeatured] = useState(null);
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTip, setEditingTip] = useState(null);
  const [form, setForm] = useState({ title: '', description: '', category: 'General Conservation' });
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadTips = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (category) params.category = category;
      if (search.trim()) params.search = search.trim();
      const [listRes, featRes] = await Promise.all([
        api.get('/tips', { params }),
        api.get('/tips/featured'),
      ]);
      setTips(listRes.data || []);
      setFeatured(featRes.data || null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load water-saving tips.'));
    } finally {
      setLoading(false);
    }
  }, [category, search, toast]);

  useEffect(() => {
    loadTips();
  }, [loadTips]);

  const openCreate = () => {
    setEditingTip(null);
    setForm({ title: '', description: '', category: 'General Conservation' });
    setModalOpen(true);
  };

  const openEdit = (tip) => {
    setEditingTip(tip);
    setForm({ title: tip.title, description: tip.description, category: tip.category });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingTip) {
        await api.put(`/tips/${editingTip.id}`, form);
        toast.success('Tip updated.');
      } else {
        await api.post('/tips', form);
        toast.success('Water-saving tip added.');
      }
      setModalOpen(false);
      loadTips();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to save tip.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/tips/${deleteTarget.id}`);
      toast.success('Tip deleted.');
      setDeleteTarget(null);
      loadTips();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete tip.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout title="Water-Saving Tips">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Practical Water Conservation Guide</h2>
          <p className="text-sm text-slate-500">
            Actionable conservation practices organized by facility type (curated, non-AI)
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 self-start"
          >
            <Plus className="w-4 h-4" /> Add Tip
          </button>
        )}
      </div>

      {featured && (
        <div className="mb-6 bg-gradient-to-r from-navy-900 to-water-700 text-white rounded-2xl p-6 shadow-card flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <Lightbulb className="w-6 h-6 text-tealx-300" />
          </div>
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-tealx-300">
              Featured Tip of the Day • {featured.category}
            </span>
            <h3 className="text-lg font-bold mt-1">{featured.title}</h3>
            <p className="text-sm text-slate-200 mt-1 leading-relaxed">{featured.description}</p>
          </div>
        </div>
      )}

      {/* Category & Search */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card mb-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setCategory('')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
              category === '' ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All Categories
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                category === c ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search water-saving tips..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
          />
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading tips..." />
      ) : tips.length === 0 ? (
        <EmptyState icon={Lightbulb} title="No tips found" description="Try another category or add a new tip." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {tips.map((t) => (
            <div key={t.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card flex flex-col justify-between">
              <div>
                <span className="inline-flex px-2.5 py-0.5 rounded-lg bg-tealx-50 text-tealx-700 text-xs font-semibold">
                  {t.category}
                </span>
                <h3 className="text-base font-bold text-navy-900 mt-3">{t.title}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{t.description}</p>
              </div>
              {isAdmin && (
                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end gap-2">
                  <button
                    onClick={() => openEdit(t)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100"
                    title="Edit Tip"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(t)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                    title="Delete Tip"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingTip ? 'Edit Tip' : 'Add Water-Saving Tip'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-navy-900 mb-1">Title *</label>
            <input
              type="text"
              required
              minLength={3}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-navy-900 mb-1">Category *</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-navy-900 mb-1">Description *</label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-water-600 text-white text-sm font-semibold"
            >
              {saving ? 'Saving...' : 'Save Tip'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Water-Saving Tip"
        message={`Delete "${deleteTarget?.title}"?`}
        confirmText="Delete Tip"
      />
    </Layout>
  );
}
