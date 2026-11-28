const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const IST_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const IST_DATETIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const IST_DATE = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return INR.format(num);
}

export function formatNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return new Intl.NumberFormat('en-IN').format(num);
}

export function formatPct(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `${num.toFixed(1)}%`;
}

export function formatTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return `${IST_TIME.format(d)} IST`;
}

export function formatDateTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return `${IST_DATETIME.format(d)} IST`;
}

export function formatDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return IST_DATE.format(d);
}

export function occupancyColor(pct) {
  const num = Number(pct);
  if (!Number.isFinite(num)) return 'text-muted';
  if (num < 60) return 'text-ok';
  if (num <= 85) return 'text-warn';
  return 'text-crit';
}

export function occupancyBgColor(pct) {
  const num = Number(pct);
  if (!Number.isFinite(num)) return 'bg-muted';
  if (num < 60) return 'bg-ok';
  if (num <= 85) return 'bg-warn';
  return 'bg-crit';
}
