import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Link2,
  Plus,
  Trash2,
  Upload,
  CheckSquare,
  Square,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type { SheetSource } from '../utils/plateUtils';

export interface SheetSelectionState {
  // key: `${sourceId}::${sheetName}`
  [key: string]: {
    selected: boolean;
    plateColumn: string;
  };
}

interface SheetManagerProps {
  sources: SheetSource[];
  selection: SheetSelectionState;
  onAddSource: (source: SheetSource) => void;
  onRemoveSource: (sourceId: string) => void;
  onToggleSheet: (key: string) => void;
  onChangePlateColumn: (key: string, column: string) => void;
}

export const SheetManager: React.FC<SheetManagerProps> = ({
  sources,
  selection,
  onAddSource,
  onRemoveSource,
  onToggleSheet,
  onChangePlateColumn,
}) => {
  const [googleUrl, setGoogleUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFetchGoogleSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleUrl.trim()) return;

    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/sheets/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: googleUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể tải Google Sheet.');
        return;
      }
      onAddSource(data as SheetSource);
      setGoogleUrl('');
    } catch {
      setError('Lỗi kết nối tới server khi tải Google Sheet.');
    } finally {
      setLoading(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/sheets/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể đọc file Excel.');
        return;
      }
      onAddSource(data as SheetSource);
    } catch {
      setError('Lỗi kết nối tới server khi tải file lên.');
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
          <h2 className="text-base font-semibold text-slate-900">1. Nguồn dữ liệu Sheet</h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
          {sources.length} nguồn
        </span>
      </div>

      {/* Google Sheet URL input */}
      <form onSubmit={handleFetchGoogleSheet} className="space-y-2">
        <label className="block text-xs font-medium text-slate-600">
          Nhập link Google Sheet (công khai / Anyone with the link)
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={googleUrl}
              onChange={(e) => setGoogleUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !googleUrl.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Thêm
          </button>
        </div>
      </form>

      {/* Excel upload */}
      <div className="mt-3 flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleUploadFile}
          className="hidden"
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/50 hover:text-blue-700"
        >
          <Upload className="h-4 w-4" />
          Hoặc tải lên file Excel (.xlsx, .xls, .csv)
        </button>
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* List of loaded sources & sheets */}
      <div className="mt-5 space-y-3">
        {sources.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
            Chưa có dữ liệu. Hãy nhập link Google Sheet hoặc tải file{' '}
            <code className="font-mono text-slate-700">data_check_bien_so.xlsx</code>.
          </p>
        ) : (
          sources.map((src) => (
            <div
              key={src.sourceId}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-slate-700" title={src.sourceName}>
                  {src.sourceName}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveSource(src.sourceId)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                  title="Xóa nguồn này"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2">
                {src.sheets.map((sheet) => {
                  const key = `${src.sourceId}::${sheet.name}`;
                  const state = selection[key];
                  const isSelected = state?.selected ?? false;
                  const plateCol = state?.plateColumn ?? sheet.detectedPlateColumn ?? '';

                  return (
                    <div
                      key={key}
                      className={`rounded-lg border p-2.5 transition ${
                        isSelected
                          ? 'border-blue-300 bg-white shadow-xs'
                          : 'border-slate-200 bg-white/60 opacity-80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleSheet(key)}
                          className="flex items-center gap-2 text-left text-sm font-medium text-slate-800"
                        >
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 shrink-0 text-blue-600" />
                          ) : (
                            <Square className="h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <span className="truncate">{sheet.name}</span>
                        </button>
                        <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                          {sheet.rowCount.toLocaleString()} dòng
                        </span>
                      </div>

                      {sheet.headers.length > 0 && (
                        <div className="mt-2 flex items-center gap-2 pl-6">
                          <span className="text-[11px] text-slate-500">Cột biển số:</span>
                          <select
                            value={plateCol}
                            onChange={(e) => onChangePlateColumn(key, e.target.value)}
                            className="flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
                          >
                            {sheet.headers.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
