import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Upload, CheckCircle2, XCircle, FileSpreadsheet } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import { useToast } from '../context/ToastContext';

export default function ImportReadingsPage() {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  const handleDownloadTemplate = async () => {
    try {
      const res = await api.get('/readings/import/template', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'jalrakshak_readings_template.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to download template.'));
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      toast.error('Please select a CSV or Excel (.xlsx) file.');
      return;
    }
    const formData = new FormData();
    formData.append('file', file);

    setUploading(true);
    setResult(null);
    try {
      const res = await api.post('/readings/import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(res.data);
      if (res.data.imported_count > 0) {
        toast.success(`Imported ${res.data.imported_count} reading(s) successfully.`);
      }
      if (res.data.failed_count > 0) {
        toast.error(`${res.data.failed_count} row(s) had validation errors.`);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Import failed.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Layout title="Import Water Readings">
      <div className="max-w-4xl mx-auto">
        <Link to="/readings" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy-900 mb-5">
          <ArrowLeft className="w-4 h-4" /> Back to Water Readings
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-card mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-xl font-bold text-navy-900">Bulk CSV / Excel Import</h2>
              <p className="text-sm text-slate-500 mt-1">
                Required columns: <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">meter_number</code>,{' '}
                <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">reading_date</code>,{' '}
                <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">reading_value</code> (optional:{' '}
                <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">remarks</code>,{' '}
                <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">is_reset</code>)
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-navy-900 hover:bg-slate-50 transition self-start"
            >
              <Download className="w-4 h-4" /> Sample Template
            </button>
          </div>

          <form onSubmit={handleUpload} className="space-y-4">
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-8 bg-slate-50 hover:bg-water-50/40 hover:border-water-400 cursor-pointer transition">
              <FileSpreadsheet className="w-10 h-10 text-water-600 mb-3" />
              <p className="text-sm font-semibold text-navy-900">
                {file ? file.name : 'Click to choose a .csv or .xlsx file'}
              </p>
              <p className="text-xs text-slate-500 mt-1">Maximum file size: 5 MB</p>
              <input
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={uploading || !file}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 transition disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                {uploading ? 'Validating & Importing...' : 'Upload & Import'}
              </button>
            </div>
          </form>
        </div>

        {result && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card space-y-5">
            <h3 className="text-lg font-bold text-navy-900">Import Summary</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500 font-semibold uppercase">Total Rows</p>
                <p className="text-2xl font-bold text-navy-900 mt-1">{result.total_rows}</p>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-xs text-emerald-700 font-semibold uppercase flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Imported
                </p>
                <p className="text-2xl font-bold text-emerald-800 mt-1">{result.imported_count}</p>
              </div>
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
                <p className="text-xs text-rose-700 font-semibold uppercase flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5" /> Rejected
                </p>
                <p className="text-2xl font-bold text-rose-800 mt-1">{result.failed_count}</p>
              </div>
            </div>

            {result.errors?.length > 0 && (
              <div>
                <h4 className="text-sm font-bold text-rose-700 mb-2">Row-wise Validation Errors</h4>
                <div className="overflow-x-auto border border-rose-200 rounded-xl">
                  <table className="w-full text-sm">
                    <thead className="bg-rose-50 text-rose-800 text-xs uppercase">
                      <tr>
                        <th className="text-left px-4 py-2.5">Row #</th>
                        <th className="text-left px-4 py-2.5">Meter Number</th>
                        <th className="text-left px-4 py-2.5">Date</th>
                        <th className="text-left px-4 py-2.5">Error Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-100">
                      {result.errors.map((err, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2.5 font-mono text-xs font-bold">{err.row}</td>
                          <td className="px-4 py-2.5 text-xs">{err.meter_number || '—'}</td>
                          <td className="px-4 py-2.5 text-xs">{err.reading_date || '—'}</td>
                          <td className="px-4 py-2.5 text-xs text-rose-700">{err.error}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
