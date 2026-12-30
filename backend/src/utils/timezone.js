export const IST_TZ = 'Asia/Kolkata';
export const IST_OFFSET = '+05:30';
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const pad2 = (n) => String(n).padStart(2, '0');

function toDate(input) {
  return input instanceof Date ? input : new Date(input);
}

export function getIstDateParts(input = new Date()) {
  const shifted = new Date(toDate(input).getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-indexed (0..11)
    day: shifted.getUTCDate(), // 1..31
  };
}

export function getIstDayKey(input = new Date()) {
  const { year, month, day } = getIstDateParts(input);
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

export function getIstMonthKey(input = new Date()) {
  const { year, month } = getIstDateParts(input);
  return `${year}-${pad2(month + 1)}`;
}

export function parseIstDateStart(dateStr) {
  const ymd = String(dateStr || '').slice(0, 10);
  return new Date(`${ymd}T00:00:00.000${IST_OFFSET}`);
}

export function parseIstDateEnd(dateStr) {
  const ymd = String(dateStr || '').slice(0, 10);
  return new Date(`${ymd}T23:59:59.999${IST_OFFSET}`);
}

export function startOfIstDay(input = new Date()) {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
    return parseIstDateStart(input);
  }
  const { year, month, day } = getIstDateParts(input);
  return new Date(`${year}-${pad2(month + 1)}-${pad2(day)}T00:00:00.000${IST_OFFSET}`);
}

export function endOfIstDay(input = new Date()) {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
    return parseIstDateEnd(input);
  }
  const { year, month, day } = getIstDateParts(input);
  return new Date(`${year}-${pad2(month + 1)}-${pad2(day)}T23:59:59.999${IST_OFFSET}`);
}

export function addIstDays(input = new Date(), days = 0) {
  const { year, month, day } = getIstDateParts(input);
  const target = new Date(Date.UTC(year, month, day + days));
  return new Date(
    `${target.getUTCFullYear()}-${pad2(target.getUTCMonth() + 1)}-${pad2(target.getUTCDate())}T00:00:00.000${IST_OFFSET}`
  );
}

export function startOfIstMonth(input = new Date()) {
  const { year, month } = getIstDateParts(input);
  return new Date(`${year}-${pad2(month + 1)}-01T00:00:00.000${IST_OFFSET}`);
}

export function startOfIstYear(input = new Date()) {
  const { year } = getIstDateParts(input);
  return new Date(`${year}-01-01T00:00:00.000${IST_OFFSET}`);
}

export function formatIstDate(input = new Date(), options = {}) {
  return toDate(input).toLocaleDateString('en-IN', {
    timeZone: IST_TZ,
    ...options,
  });
}

