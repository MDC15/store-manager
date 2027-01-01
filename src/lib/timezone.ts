export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getVnDateString(input: Date | number = Date.now()): string {
  const date = typeof input === 'number' ? new Date(input) : input;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getVnCompactDate(input: Date | number = Date.now()): string {
  return getVnDateString(input).replaceAll('-', '');
}

export function getVnDayBounds(dateStr: string): { startMs: number; endMs: number } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error('Ngày không hợp lệ (cần định dạng YYYY-MM-DD)');
  }
  const startMs = Date.parse(`${dateStr}T00:00:00.000+07:00`);
  if (Number.isNaN(startMs)) {
    throw new Error('Ngày không hợp lệ');
  }
  return {
    startMs,
    endMs: startMs + 24 * 60 * 60 * 1000,
  };
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const { startMs } = getVnDayBounds(dateStr);
  return getVnDateString(startMs + days * 24 * 60 * 60 * 1000);
}

export function getVnWeekBounds(anchorDateStr: string): {
  startDate: string;
  endDate: string;
  startMs: number;
  endMs: number;
} {
  const { startMs: anchorStart } = getVnDayBounds(anchorDateStr);
  const shifted = new Date(anchorStart + VN_OFFSET_MS);
  const utcDay = shifted.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffFromMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const startDate = addDaysToDateStr(anchorDateStr, diffFromMonday);
  const endDate = addDaysToDateStr(startDate, 6);
  const startMs = getVnDayBounds(startDate).startMs;
  const endMs = getVnDayBounds(endDate).endMs;
  return { startDate, endDate, startMs, endMs };
}

export function getVnMonthBounds(anchorDateStr: string): {
  startDate: string;
  endDate: string;
  startMs: number;
  endMs: number;
} {
  const [yearStr, monthStr] = anchorDateStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const paddedMonth = String(month).padStart(2, '0');
  const startDate = `${year}-${paddedMonth}-01`;
  const endDate = `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`;
  return {
    startDate,
    endDate,
    startMs: getVnDayBounds(startDate).startMs,
    endMs: getVnDayBounds(endDate).endMs,
  };
}

export function enumerateDateRange(startDate: string, endDate: string): string[] {
  const result: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate && result.length < 370) {
    result.push(cursor);
    cursor = addDaysToDateStr(cursor, 1);
  }
  return result;
}

export function formatVnDateTime(timestampMs: number): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timestampMs));
}

export function formatVnDate(input: number | string): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split('-');
    return `${d}/${m}/${y}`;
  }
  const ms = typeof input === 'number' ? input : Date.parse(input);
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(ms));
}

export function formatVnShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}
