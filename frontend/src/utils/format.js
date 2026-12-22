export function formatWater(litres, unit = 'L') {
  const val = Number(litres || 0);
  if (unit === 'kL') {
    const kl = val / 1000;
    return `${kl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kL`;
  }
  return `${val.toLocaleString(undefined, { maximumFractionDigits: 1 })} L`;
}

export function formatNumber(value, decimals = 0) {
  return Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(dateStr) {
  if (!dateStr) return 'Never';
  const d = new Date(dateStr.endsWith?.('Z') || dateStr.includes?.('+') ? dateStr : `${dateStr}Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function alertTypeLabel(type) {
  const labels = {
    high_usage: 'High Water Usage',
    sudden_increase: 'Sudden Usage Increase',
    possible_leakage: 'Possible Leakage Indicator',
    missing_readings: 'Missing Meter Readings',
    tank_full: 'Tank Full',
    tank_approaching_full: 'Tank Approaching Full',
    tank_low: 'Tank Low',
    tank_empty: 'Tank Empty',
    tank_overflow: 'Potential Tank Overflow',
    pipeline_loss: 'Pipeline Water Loss',
    sensor_leak_detected: 'Hardware Leak Sensor Alert',
    sensor_threshold_high: 'Sensor High Threshold',
    sensor_threshold_low: 'Sensor Low Threshold',
  };
  return labels[type] || type;
}

export function dataSourceLabel(source) {
  const map = {
    sensor: 'IoT Sensor',
    manual: 'Manual Entry',
    simulation: 'Test Simulation',
    import: 'CSV/Excel Import',
    none: 'No Data Yet',
  };
  return map[source] || source || 'Manual';
}
