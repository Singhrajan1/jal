import { useState } from 'react';
import Navbar from './Navbar';
import Sidebar from './Sidebar';
import DemoDataBanner from './DemoDataBanner';
import AssistantWidget from './AssistantWidget';

export default function Layout({ title, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-slate-50">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <Navbar onMenuClick={() => setSidebarOpen(true)} title={title} />
        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto print-full">
          <DemoDataBanner />
          {children}
        </main>
      </div>
      <AssistantWidget />
    </div>
  );
}
