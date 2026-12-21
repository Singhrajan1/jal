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

export function alertTypeLabel(type) {
  const labels = {
    high_usage: 'High Water Usage',
    sudden_increase: 'Sudden Usage Increase',
    possible_leakage: 'Possible Leakage Indicator',
    missing_readings: 'Missing Meter Readings',
  };
  return labels[type] || type;
}
