export interface SheetSource {
  sourceId: string;
  sourceName: string;
  url?: string;
  sheets: {
    name: string;
    rowCount: number;
    headers: string[];
    detectedPlateColumn: string | null;
    rows: Record<string, string>[];
  }[];
}

export interface SelectedSheetTarget {
  sourceId: string;
  sourceName: string;
  sheetName: string;
  plateColumn: string;
  rows: Record<string, string>[];
}

export interface PlateMatch {
  sourceName: string;
  sheetName: string;
  rowIndex: number;
  plateValue: string;
  row: Record<string, string>;
}

export interface NearPlateMatch extends PlateMatch {
  distance: number;
}

export interface PlateCheckResult {
  queryRaw: string;
  queryNormalized: string;
  queryFormatted: string;
  found: boolean;
  matches: PlateMatch[];
  nearMatches: NearPlateMatch[];
  checkedCount: number;
}

/**
 * Strip spaces, hyphens, dots, and non-alphanumeric characters, then uppercase.
 */
export function normalizePlate(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Format a normalized plate (e.g. "36A66660" -> "36A-66660").
 */
export function formatPlateDisplay(normalized: string): string {
  const clean = normalizePlate(normalized);
  const carMatch = clean.match(/^(\d{2}[A-Z]{1,2})(\d{4,5})$/);
  if (carMatch) {
    return `${carMatch[1]}-${carMatch[2]}`;
  }
  const motoMatch = clean.match(/^(\d{2}[A-Z]{1,2}\d)(\d{4,5})$/);
  if (motoMatch) {
    return `${motoMatch[1]}-${motoMatch[2]}`;
  }
  return clean;
}

const VIET_SINGLE_DIGITS: Record<string, string> = {
  'không': '0',
  'linh': '0',
  'lẻ': '0',
  'một': '1',
  'mốt': '1',
  'hai': '2',
  'ba': '3',
  'bốn': '4',
  'tư': '4',
  'năm': '5',
  'lăm': '5',
  'nhăm': '5',
  'sáu': '6',
  'bảy': '7',
  'bẩy': '7',
  'tám': '8',
  'chín': '9',
};

const VIET_TENS: Record<string, string> = {
  'mười': '1',
  'hai mươi': '2',
  'ba mươi': '3',
  'bốn mươi': '4',
  'năm mươi': '5',
  'sáu mươi': '6',
  'bảy mươi': '7',
  'tám mươi': '8',
  'chín mươi': '9',
};

const VIET_SPOKEN_LETTERS: Record<string, string> = {
  'a': 'A',
  'á': 'A',
  'b': 'B',
  'bê': 'B',
  'bờ': 'B',
  'c': 'C',
  'xê': 'C',
  'cờ': 'C',
  'd': 'D',
  'dê': 'D',
  'giê': 'D',
  'đ': 'D',
  'đê': 'D',
  'e': 'E',
  'f': 'F',
  'ép': 'F',
  'g': 'G',
  'gờ': 'G',
  'h': 'H',
  'hát': 'H',
  'hắc': 'H',
  'i': 'I',
  'k': 'K',
  'ca': 'K',
  'l': 'L',
  'lờ': 'L',
  'e lờ': 'L',
  'm': 'M',
  'mờ': 'M',
  'em mờ': 'M',
  'n': 'N',
  'nờ': 'N',
  'en nờ': 'N',
  'p': 'P',
  'pê': 'P',
  'q': 'Q',
  'quy': 'Q',
  'cu': 'Q',
  'r': 'R',
  'rờ': 'R',
  's': 'S',
  'ét': 'S',
  'sờ': 'S',
  't': 'T',
  'tê': 'T',
  'u': 'U',
  'v': 'V',
  'vê': 'V',
  'x': 'X',
  'ích': 'X',
  'y': 'Y',
  'z': 'Z',
  'zét': 'Z',
};

/**
 * Convert Vietnamese spoken transcript (e.g. "ba mươi gờ không hai không năm sáu")
 * into a formatted license plate (e.g. "30G-02056").
 */
export function parseVoiceToPlate(transcript: string): string {
  let text = transcript
    .toLowerCase()
    .replace(/[.,\-_/\\|!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';

  // Handle tens like "ba mươi", "hai mươi mốt", "mười lăm", "ba mươi không"
  text = text.replace(
    /\b(hai mươi|ba mươi|bốn mươi|năm mươi|sáu mươi|bảy mươi|tám mươi|chín mươi|mười)\s+(mốt|hai|ba|bốn|tư|năm|lăm|nhăm|sáu|bảy|bẩy|tám|chín)\b/g,
    (_m, ten: string, unit: string) => `${VIET_TENS[ten]}${VIET_SINGLE_DIGITS[unit]}`
  );
  text = text.replace(
    /\b(hai mươi|ba mươi|bốn mươi|năm mươi|sáu mươi|bảy mươi|tám mươi|chín mươi|mười)\b/g,
    (_m, ten: string) => `${VIET_TENS[ten]}0`
  );

  const tokens = text.split(' ');
  const out: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;

    // Check 2-word spoken letters like "em mờ", "en nờ", "e lờ"
    if (i + 1 < tokens.length) {
      const pair = `${tok} ${tokens[i + 1]}`;
      if (VIET_SPOKEN_LETTERS[pair]) {
        out.push(VIET_SPOKEN_LETTERS[pair]);
        i++;
        continue;
      }
    }

    if (VIET_SINGLE_DIGITS[tok] !== undefined) {
      out.push(VIET_SINGLE_DIGITS[tok]);
    } else if (VIET_SPOKEN_LETTERS[tok] !== undefined) {
      out.push(VIET_SPOKEN_LETTERS[tok]);
    } else if (/^[a-z0-9]+$/i.test(tok)) {
      out.push(tok.toUpperCase());
    }
  }

  const joined = out.join('');
  // Extract plate-like substring if extra filler words were present
  const plateMatch = joined.match(/\d{2}[A-Z]{1,2}\d?\d{4,5}/);
  if (plateMatch) {
    return formatPlateDisplay(plateMatch[0]);
  }
  return formatPlateDisplay(joined);
}

/**
 * Extract candidate Vietnamese license plates from raw OCR text.
 * Handles both single-line ("36A-66660") and two-line ("36A\n666.60") plates.
 */
export function extractPlatesFromOcrText(ocrText: string): string[] {
  const candidates = new Set<string>();
  const upper = ocrText.toUpperCase();

  // 1. Direct regex on lines
  const lines = upper.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const singleLineRegex = /\b\d{2}[A-Z]{1,2}\d?[-.\s]?\d{3,5}(?:\.\d{2})?\b/g;

  for (const line of lines) {
    const matches = line.match(singleLineRegex);
    if (matches) {
      for (const m of matches) {
        const norm = normalizePlate(m);
        if (norm.length >= 7 && norm.length <= 10) {
          candidates.add(formatPlateDisplay(norm));
        }
      }
    }
  }

  // 2. Join consecutive lines (common for square 2-line car/moto plates)
  for (let i = 0; i < lines.length - 1; i++) {
    const combined = `${normalizePlate(lines[i])}${normalizePlate(lines[i + 1])}`;
    const match = combined.match(/\d{2}[A-Z]{1,2}\d?\d{4,5}/);
    if (match) {
      candidates.add(formatPlateDisplay(match[0]));
    }
  }

  // 3. Fallback: strip all non-alnum across whole text and search
  if (candidates.size === 0) {
    const allClean = normalizePlate(upper);
    const match = allClean.match(/\d{2}[A-Z]{1,2}\d?\d{4,5}/);
    if (match) {
      candidates.add(formatPlateDisplay(match[0]));
    }
  }

  return Array.from(candidates);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) {
      prev[j] = curr[j];
    }
  }
  return prev[b.length];
}

/**
 * Check a plate string against all selected sheets.
 */
export function checkPlateInSheets(
  plateInput: string,
  targets: SelectedSheetTarget[]
): PlateCheckResult {
  const queryNormalized = normalizePlate(plateInput);
  const queryFormatted = formatPlateDisplay(queryNormalized);
  const matches: PlateMatch[] = [];
  const nearMatches: NearPlateMatch[] = [];
  let checkedCount = 0;

  if (!queryNormalized) {
    return {
      queryRaw: plateInput,
      queryNormalized,
      queryFormatted,
      found: false,
      matches,
      nearMatches,
      checkedCount,
    };
  }

  const maxNearDistance = queryNormalized.length >= 7 ? 2 : 1;

  for (const target of targets) {
    for (let i = 0; i < target.rows.length; i++) {
      const row = target.rows[i];
      const rawVal = String(row[target.plateColumn] ?? '').trim();
      if (!rawVal) continue;

      checkedCount++;
      const normVal = normalizePlate(rawVal);
      if (!normVal) continue;

      if (normVal === queryNormalized) {
        matches.push({
          sourceName: target.sourceName,
          sheetName: target.sheetName,
          rowIndex: i + 2, // 1-based + header row
          plateValue: rawVal,
          row,
        });
      } else if (Math.abs(normVal.length - queryNormalized.length) <= maxNearDistance) {
        const dist = levenshtein(normVal, queryNormalized);
        if (dist <= maxNearDistance) {
          nearMatches.push({
            sourceName: target.sourceName,
            sheetName: target.sheetName,
            rowIndex: i + 2,
            plateValue: rawVal,
            row,
            distance: dist,
          });
        }
      }
    }
  }

  nearMatches.sort((a, b) => a.distance - b.distance);

  return {
    queryRaw: plateInput,
    queryNormalized,
    queryFormatted,
    found: matches.length > 0,
    matches,
    nearMatches: nearMatches.slice(0, 5),
    checkedCount,
  };
}
