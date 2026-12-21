import { Link } from 'react-router-dom';
import {
  Droplets,
  Building2,
  Gauge,
  AlertTriangle,
  Award,
  BarChart3,
  FileSpreadsheet,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Globe2,
  Leaf,
  Waves,
} from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';

export default function LandingPage() {
  const { user } = useAuth();
  const dashboardPath = user?.role === 'admin' ? '/admin/dashboard' : '/staff/dashboard';

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/">
            <Logo />
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#problem" className="hover:text-water-600 transition">Problem</a>
            <a href="#how-it-works" className="hover:text-water-600 transition">How It Works</a>
            <a href="#features" className="hover:text-water-600 transition">Features</a>
            <a href="#sdg6" className="hover:text-water-600 transition">SDG 6 Impact</a>
          </nav>
          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to={dashboardPath}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold hover:bg-navy-800 transition"
              >
                Open Dashboard <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-navy-900 hover:bg-slate-100 transition"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 transition"
                >
                  Get Started <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-water-700 text-white">
        <div className="absolute inset-0 opacity-15 pointer-events-none">
          <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-tealx-500 blur-3xl" />
          <div className="absolute bottom-0 left-10 w-80 h-80 rounded-full bg-water-400 blur-3xl" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs font-semibold tracking-wide text-water-200 mb-6">
              <Waves className="w-4 h-4 text-tealx-400" />
              FutureX 2026 IDEATHON • Team Byte Coders
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight">
              Every Drop Counts
            </h1>
            <p className="text-xl sm:text-2xl font-semibold text-tealx-300 mt-3">
              Save Water, Secure Tomorrow.
            </p>
            <p className="text-slate-200 text-base sm:text-lg leading-relaxed mt-5 max-w-2xl">
              JalRakshak empowers schools, colleges, residential societies, offices, and healthcare
              campuses to track water meters, compute exact daily consumption, flag abnormal usage
              or possible leakages through transparent rule-based logic, and build measurable
              conservation habits.
            </p>
            <div className="flex flex-wrap items-center gap-4 mt-8">
              <Link
                to={user ? dashboardPath : '/register'}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-gradient-to-r from-water-500 to-tealx-500 text-white font-semibold shadow-elevated hover:opacity-95 transition"
              >
                Get Started <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 border border-white/25 text-white font-semibold hover:bg-white/20 transition"
              >
                Login to Platform
              </Link>
            </div>
            <div className="mt-10 grid grid-cols-3 gap-6 pt-8 border-t border-white/15 max-w-lg">
              <div>
                <p className="text-2xl font-bold text-white">100%</p>
                <p className="text-xs text-slate-300 mt-0.5">Rule-Based &amp; Transparent</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-tealx-300">0–100</p>
                <p className="text-xs text-slate-300 mt-0.5">Conservation Scoring</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-water-200">SDG 6</p>
                <p className="text-xs text-slate-300 mt-0.5">Clean Water Aligned</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-3xl p-6 shadow-elevated space-y-4">
              <div className="flex items-center justify-between border-b border-white/15 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-water-200 font-semibold">
                    Platform Capabilities
                  </p>
                  <p className="text-lg font-bold text-white mt-0.5">Smart Campus Water Control</p>
                </div>
                <Droplets className="w-8 h-8 text-water-400" />
              </div>
              <div className="space-y-3">
                {[
                  { title: 'Cumulative & Direct Metering', desc: 'Automatic delta calculations in L & kL with reset handling' },
                  { title: 'Early Leakage Pattern Alerts', desc: 'Consecutive threshold & sudden spike rule engine' },
                  { title: 'Bulk CSV & Excel Import', desc: 'Row-by-row validation with instant error reporting' },
                  { title: 'Audit-Ready Analytics', desc: 'Daily, weekly, monthly charts & downloadable CSV reports' },
                ].map((item) => (
                  <div key={item.title} className="flex items-start gap-3 bg-navy-950/40 rounded-xl p-3.5">
                    <CheckCircle2 className="w-5 h-5 text-tealx-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-white">{item.title}</p>
                      <p className="text-xs text-slate-300 mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem Statement Section */}
      <section id="problem" className="py-20 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-widest text-water-600">The Problem Statement</p>
            <h2 className="text-3xl font-extrabold text-navy-900 mt-2">
              Why Institutional Water Wastage Goes Unnoticed
            </h2>
            <p className="text-slate-600 mt-3 text-base leading-relaxed">
              Across campuses, residential complexes, and commercial buildings, millions of litres of
              freshwater are lost silently each month due to unmonitored meters, paper logbooks, and
              delayed leak discovery.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-10">
            {[
              {
                title: 'Fragmented Paper Logs',
                desc: 'Manual register entries make it difficult to compare daily usage across buildings or spot rising trends.',
              },
              {
                title: 'Hidden Tank & Pipe Leaks',
                desc: 'Overflowing rooftop tanks and leaking valves persist for days before monthly water bills arrive.',
              },
              {
                title: 'No Usage Accountability',
                desc: 'Without per-building daily limits and staff ownership, wastage has no clear feedback loop.',
              },
              {
                title: 'Hardware Cost Barriers',
                desc: 'Institutions cannot immediately deploy expensive IoT sensors everywhere; they need a practical software-first platform.',
              },
            ].map((card) => (
              <div key={card.title} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-card">
                <div className="w-2.5 h-2.5 rounded-full bg-rose-500 mb-4" />
                <h3 className="text-base font-bold text-navy-900">{card.title}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{card.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-widest text-tealx-600">How JalRakshak Works</p>
            <h2 className="text-3xl font-extrabold text-navy-900 mt-2">
              Four Deterministic Steps from Meter to Conservation
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-12">
            {[
              {
                step: '01',
                title: 'Configure Buildings & Meters',
                desc: 'Register buildings, set daily usage limits, assign facility staff, and map cumulative or direct water meters.',
              },
              {
                step: '02',
                title: 'Log or Import Readings',
                desc: 'Staff enter daily readings or admins bulk-upload CSV/Excel sheets with automatic delta and unit validation.',
              },
              {
                step: '03',
                title: 'Rule-Based Alerting',
                desc: 'Predefined mathematical rules detect high daily usage, sudden spikes, missing logs, and consecutive over-limit patterns.',
              },
              {
                step: '04',
                title: 'Score & Optimize',
                desc: 'Track transparent 0–100 Conservation Scores, generate CSV/printable reports, and apply practical saving tips.',
              },
            ].map((item) => (
              <div key={item.step} className="relative bg-slate-50 rounded-2xl border border-slate-200/80 p-6">
                <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-navy-900 text-white text-sm font-bold">
                  {item.step}
                </span>
                <h3 className="text-base font-bold text-navy-900 mt-4">{item.title}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-water-600">Platform Modules</p>
            <h2 className="text-3xl font-extrabold text-navy-900 mt-2">
              Everything Required for Smart Water Stewardship
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
            {[
              {
                icon: Building2,
                title: 'Building & Staff Access Control',
                desc: 'Role-based permissions separate Admins from Staff, restricting staff views strictly to assigned buildings.',
              },
              {
                icon: Gauge,
                title: 'Water Meter Lifecycle Tracking',
                desc: 'Manage meter numbers, types (Cumulative & Direct), units (L & kL), status, and reset history.',
              },
              {
                icon: AlertTriangle,
                title: 'Non-AI Pattern Alert Engine',
                desc: 'Transparent rules flag sudden increases, limit breaches, missing logs, and consecutive possible leakage days.',
              },
              {
                icon: Award,
                title: 'Transparent 0–100 Score',
                desc: 'Clear weighted formula covering limit compliance, week-over-week reduction, logging discipline, and alert hygiene.',
              },
              {
                icon: BarChart3,
                title: 'Interactive Charts & Reports',
                desc: 'Daily, weekly, and monthly trends with building comparisons, printable views, and CSV downloads.',
              },
              {
                icon: FileSpreadsheet,
                title: 'CSV & Excel Bulk Import',
                desc: 'Downloadable templates and strict row-wise validation prevent duplicates and invalid meter entries.',
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-card">
                  <div className="w-11 h-11 rounded-xl bg-water-50 text-water-600 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-navy-900 mt-4">{feat.title}</h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Benefits & Environmental Impact + SDG 6 */}
      <section id="sdg6" className="py-20 bg-navy-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-water-500/20 border border-water-400/30 text-water-200 text-xs font-semibold">
              <Globe2 className="w-4 h-4" /> UN Sustainable Development Goal 6
            </div>
            <h2 className="text-3xl font-extrabold mt-4">
              SDG 6: Clean Water and Sanitation
            </h2>
            <p className="text-slate-300 mt-4 leading-relaxed">
              Target 6.4 calls for substantially increasing water-use efficiency across all sectors
              and ensuring sustainable freshwater withdrawals. By turning routine meter readings into
              actionable conservation intelligence, JalRakshak helps organizations cut avoidable
              wastage and lower pumping energy footprints.
            </p>
            <div className="grid sm:grid-cols-2 gap-4 mt-8">
              <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
                <Leaf className="w-5 h-5 text-tealx-400" />
                <h3 className="font-bold text-sm mt-2">Environmental Impact</h3>
                <p className="text-xs text-slate-300 mt-1">
                  Less groundwater extraction, reduced wastewater load, and lower electricity used for pumping.
                </p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
                <ShieldCheck className="w-5 h-5 text-water-400" />
                <h3 className="font-bold text-sm mt-2">IoT-Ready Architecture</h3>
                <p className="text-xs text-slate-300 mt-1">
                  Works immediately with manual readings and CSV/Excel logs, while cleanly supporting future digital smart meters.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-water-600/30 to-tealx-600/30 border border-white/15 rounded-3xl p-8">
            <h3 className="text-xl font-bold">Benefits of Water Conservation</h3>
            <ul className="mt-5 space-y-3.5 text-sm text-slate-200">
              {[
                'Detects abnormal spikes and consecutive over-limit patterns before major water loss occurs.',
                'Reduces municipal and tanker water expenditure for schools, colleges, and housing societies.',
                'Cultivates measurable conservation accountability among facility teams and residents.',
                'Runs 100% locally with zero paid APIs, zero AI black boxes, and complete data transparency.',
              ].map((benefit) => (
                <li key={benefit} className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-tealx-400 shrink-0 mt-0.5" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8 pt-6 border-t border-white/15 flex flex-wrap gap-3">
              <Link
                to="/register"
                className="px-5 py-2.5 rounded-xl bg-white text-navy-900 text-sm font-bold hover:bg-slate-100 transition"
              >
                Create Staff Account
              </Link>
              <Link
                to="/login"
                className="px-5 py-2.5 rounded-xl border border-white/30 text-white text-sm font-semibold hover:bg-white/10 transition"
              >
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-navy-950 text-slate-400 py-10 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <Logo light size="sm" />
          <div className="text-center sm:text-right text-xs space-y-1">
            <p className="text-slate-200 font-semibold">
              JalRakshak — Every Drop Counts – Save Water, Secure Tomorrow.
            </p>
            <p>Developed by Team Byte Coders • FutureX 2026 IDEATHON (Water Conservation &amp; Resource Management)</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
