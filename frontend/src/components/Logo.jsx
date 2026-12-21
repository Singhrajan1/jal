import { Droplets } from 'lucide-react';

export default function Logo({ light = false, size = 'md' }) {
  const iconBox = size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-10 h-10 rounded-xl';
  const iconSize = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const titleSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${iconBox} bg-gradient-to-br from-water-500 to-tealx-600 flex items-center justify-center shadow-sm text-white shrink-0`}
      >
        <Droplets className={iconSize} />
      </div>
      <div className="leading-tight">
        <span className={`${titleSize} font-bold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}>
          Jal<span className="text-water-500">Rakshak</span>
        </span>
        <p className={`text-[10px] font-medium tracking-wider uppercase ${light ? 'text-slate-300' : 'text-slate-500'}`}>
          Smart Water Platform
        </p>
      </div>
    </div>
  );
}
