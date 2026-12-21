export default function StatCard({ title, value, subtitle, icon: Icon, accent = 'water' }) {
  const accents = {
    water: 'bg-water-50 text-water-600',
    teal: 'bg-tealx-50 text-tealx-600',
    navy: 'bg-navy-50 text-navy-800',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
  }[accent] || 'bg-water-50 text-water-600';

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card hover:shadow-elevated transition-shadow">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 truncate">{title}</p>
          <p className="text-2xl font-bold text-navy-900 mt-1.5 tabular-nums truncate">{value}</p>
          {subtitle && <p className="text-xs text-slate-500 mt-1 truncate">{subtitle}</p>}
        </div>
        {Icon && (
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${accents}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
}
