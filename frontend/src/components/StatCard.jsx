export default function StatCard({ title, value, subtitle, icon: Icon, accent = 'sage' }) {
  const accents = {
    sage: 'bg-sage-100 text-sage-800 border-sage-200/70',
    water: 'bg-sage-100 text-sage-800 border-sage-200/70',
    teal: 'bg-sage-50 text-sage-700 border-sage-200/60',
    navy: 'bg-cream-200 text-ink-800 border-cream-300',
    emerald: 'bg-sage-100 text-sage-800 border-sage-200/70',
    amber: 'bg-amber-50 text-amber-700 border-amber-200/70',
    rose: 'bg-tomato-50 text-tomato-600 border-tomato-200/80',
    tomato: 'bg-tomato-50 text-tomato-600 border-tomato-200/80',
  }[accent] || 'bg-sage-100 text-sage-800 border-sage-200/70';

  const isAlert = accent === 'rose' || accent === 'tomato';

  return (
    <div
      className={`bg-white rounded-2xl border p-5 shadow-card hover:shadow-elevated transition-shadow ${
        isAlert ? 'border-tomato-200/80' : 'border-cream-300/80'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-400 truncate">
            {title}
          </p>
          <p
            className={`text-2xl font-bold mt-2 tabular-nums tracking-tight truncate ${
              isAlert ? 'text-tomato-600' : 'text-ink-900'
            }`}
          >
            {value}
          </p>
          {subtitle && <p className="text-xs text-ink-500 mt-1 truncate">{subtitle}</p>}
        </div>
        {Icon && (
          <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${accents}`}>
            <Icon className="w-[18px] h-[18px]" />
          </div>
        )}
      </div>
    </div>
  );
}
