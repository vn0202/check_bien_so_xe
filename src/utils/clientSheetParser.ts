import * as XLSX from 'xlsx';
import type { SheetSource } from './plateUtils';

const PLATE_HEADER_PATTERN = /(plate|bien_?so|biển\s*số|bsx|vehicle_?plate)/i;
const PLATE_VALUE_PATTERN = /^\d{2}[A-Z]{1,2}\d?[-.\s]?\d{3,5}(\.\d{2})?$/i;

export function extractGoogleSheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function extractGoogleSheetGid(input: string): string | null {
  const match = input.match(/[?#&]gid=(\d+)/);
  return match?.[1] ?? null;
}

export function detectPlateColumn(
  headers: string[],
  rows: Record<string, string>[]
): string | null {
  if (headers.length === 0) return null;

  const byHeader = headers.find((h) => PLATE_HEADER_PATTERN.test(h));
  if (byHeader) return byHeader;

  const sampleRows = rows.slice(0, 50);
  if (sampleRows.length === 0) return headers[0];

  let bestHeader: string | null = null;
  let bestScore = 0;

  for (const header of headers) {
    let matches = 0;
    for (const row of sampleRows) {
      const val = String(row[header] ?? '').trim();
      if (val && PLATE_VALUE_PATTERN.test(val)) {
        matches++;
      }
    }
    if (matches > bestScore) {
      bestScore = matches;
      bestHeader = header;
    }
  }

  return bestScore > 0 ? bestHeader : headers[0];
}

function parseWorkbook(
  workbook: XLSX.WorkBook,
  sourceId: string,
  sourceName: string,
  url?: string
): SheetSource {
  const sheets: SheetSource['sheets'] = [];

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;

    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
      defval: '',
      raw: false,
    });

    const headerSet = new Set<string>();
    const rows: Record<string, string>[] = [];

    for (const rawRow of rawRows) {
      const cleanRow: Record<string, string> = {};
      let hasValue = false;

      for (const [key, val] of Object.entries(rawRow)) {
        const strVal = String(val ?? '').trim();
        if (key.startsWith('__EMPTY') && !strVal) {
          continue;
        }
        cleanRow[key] = strVal;
        headerSet.add(key);
        if (strVal !== '') hasValue = true;
      }

      if (hasValue) {
        rows.push(cleanRow);
      }
    }

    const headers = Array.from(headerSet);
    const detectedPlateColumn = detectPlateColumn(headers, rows);

    sheets.push({
      name: sheetName,
      rowCount: rows.length,
      headers,
      detectedPlateColumn,
      rows,
    });
  }

  return {
    sourceId,
    sourceName,
    ...(url ? { url } : {}),
    sheets,
  };
}

export async function parseExcelFileClient(file: File): Promise<SheetSource> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });
  return parseWorkbook(
    workbook,
    `file-${Date.now()}-${file.name}`,
    file.name
  );
}

export async function fetchGoogleSheetClient(rawUrl: string): Promise<SheetSource> {
  const url = rawUrl.trim();
  const sheetId = extractGoogleSheetId(url);
  if (!sheetId) {
    throw new Error(
      'Link Google Sheet không hợp lệ. Ví dụ: https://docs.google.com/spreadsheets/d/...'
    );
  }

  // Try local backend API first if running in full-stack mode
  try {
    const apiRes = await fetch('/api/sheets/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const contentType = apiRes.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await apiRes.json();
      if (!apiRes.ok) {
        throw new Error(data.error || 'Không thể tải Google Sheet.');
      }
      return data as SheetSource;
    }
  } catch (err) {
    // If backend explicitly returned a JSON error, rethrow it
    if (err instanceof Error && err.message !== 'Failed to fetch') {
      // Only ignore network/404 fallback errors, rethrow validation/permission errors
      if (
        err.message.includes('Google Sheet') ||
        err.message.includes('chia sẻ')
      ) {
        throw err;
      }
    }
  }

  // Static hosting fallback (e.g. GitHub Pages): fetch CSV via Google Visualization endpoint
  const gid = extractGoogleSheetGid(url);
  const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${
    gid ? `&gid=${gid}` : ''
  }`;

  const res = await fetch(csvUrl, { redirect: 'follow' });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || contentType.includes('text/html')) {
    throw new Error(
      "Không thể tải Google Sheet. Hãy đảm bảo bạn đã bật chia sẻ: 'Bất kỳ ai có đường liên kết đều có thể xem' (Anyone with the link - Viewer), hoặc tải file Excel về rồi upload trực tiếp."
    );
  }

  const csvText = await res.text();
  const workbook = XLSX.read(csvText, { type: 'string' });
  return parseWorkbook(
    workbook,
    `gs-${sheetId}${gid ? `-${gid}` : ''}`,
    `Google Sheet (${sheetId.slice(0, 8)}...)`,
    url
  );
}
