import { Droplets } from 'lucide-react';

export default function Logo({ light = false, size = 'md' }) {
  const iconBox = size === 'sm' ? 'w-8 h-8 rounded-xl' : 'w-10 h-10 rounded-xl';
  const iconSize = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const titleSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${iconBox} bg-sage-400 flex items-center justify-center shadow-sm text-ink-900 shrink-0`}
      >
        <Droplets className={iconSize} />
      </div>
      <div className="leading-tight">
        <span className={`${titleSize} font-bold tracking-tight ${light ? 'text-cream-100' : 'text-ink-900'}`}>
          Jal<span className={light ? 'text-sage-300' : 'text-sage-600'}>Rakshak</span>
        </span>
        <p className={`text-[10px] font-medium tracking-[0.12em] uppercase ${light ? 'text-ink-300' : 'text-ink-400'}`}>
          Smart Water Platform
        </p>
      </div>
    </div>
  );
}
