import { describe, it, expect } from 'vitest';
import {
  normalizePlate,
  formatPlateDisplay,
  parseVoiceToPlate,
  extractPlatesFromOcrText,
  checkPlateInSheets,
  type SelectedSheetTarget,
} from '../src/utils/plateUtils';

describe('plateUtils', () => {
  it('normalizes plates by stripping punctuation and uppercasing', () => {
    expect(normalizePlate('36a-666.60')).toBe('36A66660');
    expect(normalizePlate(' 30G 02056 ')).toBe('30G02056');
  });

  it('formats normalized plates cleanly', () => {
    expect(formatPlateDisplay('36A66660')).toBe('36A-66660');
    expect(formatPlateDisplay('29H33544')).toBe('29H-33544');
  });

  it('parses Vietnamese spoken voice transcripts into plates', () => {
    expect(parseVoiceToPlate('ba sáu a sáu sáu sáu sáu không')).toBe('36A-66660');
    expect(parseVoiceToPlate('ba mươi gờ không hai không năm sáu')).toBe('30G-02056');
    expect(parseVoiceToPlate('năm mốt dê tám bảy không hai tám')).toBe('51D-87028');
    expect(parseVoiceToPlate('36A 66660')).toBe('36A-66660');
  });

  it('extracts single-line and two-line plates from OCR text', () => {
    expect(extractPlatesFromOcrText('VIETNAM\n36A-666.60\nHA NOI')).toContain('36A-66660');
    expect(extractPlatesFromOcrText('29H\n335.44')).toContain('29H-33544');
  });

  it('checks plates against selected sheets and finds exact and near matches', () => {
    const targets: SelectedSheetTarget[] = [
      {
        sourceId: 'src1',
        sourceName: 'data_check_bien_so.xlsx',
        sheetName: 'Trang_tính1',
        plateColumn: 'COLL_VEHICLE_PLATE_NUM',
        rows: [
          { CLIENT_NO: '3168357', COLL_VEHICLE_PLATE_NUM: '36A-66660' },
          { CLIENT_NO: '2513207', COLL_VEHICLE_PLATE_NUM: '30G-02056' },
        ],
      },
    ];

    const exact = checkPlateInSheets('36a 66660', targets);
    expect(exact.found).toBe(true);
    expect(exact.matches).toHaveLength(1);
    expect(exact.matches[0].row.CLIENT_NO).toBe('3168357');

    const near = checkPlateInSheets('36A-66669', targets);
    expect(near.found).toBe(false);
    expect(near.nearMatches).toHaveLength(1);
    expect(near.nearMatches[0].plateValue).toBe('36A-66660');
    expect(near.nearMatches[0].distance).toBe(1);
  });
});
