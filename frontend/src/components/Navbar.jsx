import { Menu, LogOut, Bell, Droplets, Volume2, VolumeX, Radio } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSound } from '../context/SoundContext';
import { useRealtime } from '../context/RealtimeContext';
import StatusBadge from './StatusBadge';

export default function Navbar({ onMenuClick, title }) {
  const { user, logout, preferredUnit } = useAuth();
  const { isMuted, toggleMute } = useSound();
  const { connectionStatus } = useRealtime();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const liveBadge = {
    connected: { cls: 'bg-sage-100 text-sage-800 border-sage-200', dot: 'bg-sage-600', text: 'Live' },
    connecting: { cls: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500 animate-pulse', text: 'Syncing' },
    disconnected: { cls: 'bg-tomato-50 text-tomato-700 border-tomato-200', dot: 'bg-tomato-500', text: 'Offline' },
  }[connectionStatus] || { cls: 'bg-cream-200 text-ink-600 border-cream-300', dot: 'bg-ink-400', text: 'Idle' };

  return (
    <header className="no-print h-16 bg-white/90 backdrop-blur-sm border-b border-cream-300/80 px-4 lg:px-8 flex items-center justify-between gap-3 shrink-0 sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-xl text-ink-600 hover:bg-cream-200"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-bold tracking-tight text-ink-900 truncate">{title || 'JalRakshak'}</h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Live SSE Connection Pill */}
        <Link
          to="/live-monitor"
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${liveBadge.cls}`}
          title={`Real-time connection: ${liveBadge.text}`}
        >
          <span className={`w-2 h-2 rounded-full ${liveBadge.dot}`} />
          <Radio className="w-3.5 h-3.5" />
          <span>{liveBadge.text}</span>
        </Link>

        {/* Unit Pill */}
        <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cream-100 text-ink-700 text-xs font-semibold border border-cream-300">
          <Droplets className="w-3.5 h-3.5 text-sage-600" /> {preferredUnit}
        </span>

        {/* Persistent Mute/Unmute Sound Toggle */}
        <button
          type="button"
          onClick={toggleMute}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
            isMuted
              ? 'bg-tomato-50 text-tomato-700 border-tomato-200 hover:bg-tomato-100'
              : 'bg-sage-50 text-sage-800 border-sage-200 hover:bg-sage-100'
          }`}
          title={
            isMuted
              ? 'Alert sounds are muted (visual alerts remain active). Click to unmute.'
              : 'Alert sounds are enabled. Click to mute.'
          }
          aria-label={isMuted ? 'Unmute alert sounds' : 'Mute alert sounds'}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Sound On'}</span>
        </button>

        <Link
          to="/alerts"
          className="p-2 rounded-xl text-ink-600 hover:bg-cream-200 hover:text-ink-900 transition"
          title="Usage & Tank Alerts"
        >
          <Bell className="w-5 h-5" />
        </Link>

        <div className="hidden lg:flex items-center gap-2.5 pl-2.5 border-l border-cream-300">
          <div className="text-right leading-tight">
            <p className="text-xs font-bold text-ink-900">{user?.full_name}</p>
            <p className="text-[11px] text-ink-500">{user?.email}</p>
          </div>
          <StatusBadge value={user?.role} label={user?.role === 'admin' ? 'Admin' : 'Staff'} />
        </div>

        <button
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold text-ink-700 hover:text-tomato-700 hover:bg-tomato-50 border border-cream-300 transition"
          title="Logout"
        >
          <LogOut className="w-4 h-4" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
