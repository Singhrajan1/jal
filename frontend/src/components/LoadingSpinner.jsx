import { Loader2 } from 'lucide-react';

export default function LoadingSpinner({ label = 'Loading data...', fullScreen = false }) {
  if (fullScreen) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-8 h-8 text-water-600 animate-spin" />
        <p className="text-sm font-medium text-slate-600">{label}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-slate-500">
      <Loader2 className="w-6 h-6 text-water-600 animate-spin" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}
