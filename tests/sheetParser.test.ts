import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { extractGoogleSheetId, parseWorkbookBuffer } from '../server/sheetParser';

describe('sheetParser', () => {
  it('extracts Google Sheet IDs from URLs and raw IDs', () => {
    expect(
      extractGoogleSheetId(
        'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?gid=0#gid=0'
      )
    ).toBe('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms');
    expect(extractGoogleSheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms')).toBe(
      '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
    );
    expect(extractGoogleSheetId('not-a-valid-url')).toBeNull();
  });

  it('parses real data_check_bien_so.xlsx if present', () => {
    const samplePath = '/home/hellangel/Downloads/data_check_bien_so.xlsx';
    if (!fs.existsSync(samplePath)) return;

    const buffer = fs.readFileSync(samplePath);
    const parsed = parseWorkbookBuffer(buffer, 'data_check_bien_so.xlsx');

    expect(parsed.sheets.length).toBeGreaterThanOrEqual(1);
    const first = parsed.sheets[0];
    expect(first.rowCount).toBeGreaterThan(6000);
    expect(first.detectedPlateColumn).toBe('COLL_VEHICLE_PLATE_NUM');
  });
});
