import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  History,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Search,
  Volume2,
  VolumeX,
  XCircle,
  Car,
  AlertTriangle,
  Key,
  Sparkles,
} from 'lucide-react';
import { SheetManager, type SheetSelectionState } from './components/SheetManager';
import { CameraModal } from './components/CameraModal';
import {
  checkPlateInSheets,
  normalizePlate,
  parseVoiceToPlate,
  type PlateCheckResult,
  type SelectedSheetTarget,
  type SheetSource,
} from './utils/plateUtils';
import { recognizePlateFromImage } from './utils/ocrHelper';
import {
  pickSupportedAudioMimeType,
  recognizePlateWithGemini,
} from './utils/geminiVoice';

interface HistoryItem {
  id: string;
  timestamp: string;
  mode: 'camera' | 'voice' | 'manual';
  result: PlateCheckResult;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const STORAGE_SOURCES_KEY = 'check_bien_so_sources_v1';
const STORAGE_SELECTION_KEY = 'check_bien_so_selection_v1';
const STORAGE_GEMINI_KEY = 'check_bien_so_gemini_key_v1';

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function App() {
  const [sources, setSources] = useState<SheetSource[]>(() =>
    loadStoredJson<SheetSource[]>(STORAGE_SOURCES_KEY, [])
  );
  const [selection, setSelection] = useState<SheetSelectionState>(() =>
    loadStoredJson<SheetSelectionState>(STORAGE_SELECTION_KEY, {})
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SOURCES_KEY, JSON.stringify(sources));
    } catch {
      // Ignore localStorage quota errors for very large workbooks
    }
  }, [sources]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SELECTION_KEY, JSON.stringify(selection));
    } catch {
      // Ignore localStorage errors
    }
  }, [selection]);

  const [plateInput, setPlateInput] = useState('');
  const [checkResult, setCheckResult] = useState<PlateCheckResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // Camera & OCR state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrRawText, setOcrRawText] = useState('');
  const [ocrCandidates, setOcrCandidates] = useState<string[]>([]);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Voice state
  const [listening, setListening] = useState(false);
  const [voiceProcessing, setVoiceProcessing] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Gemini Voice API key (stored locally in browser localStorage)
  const [geminiApiKey, setGeminiApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_GEMINI_KEY) || '';
    } catch {
      return '';
    }
  });
  const [showGeminiConfig, setShowGeminiConfig] = useState(false);

  useEffect(() => {
    try {
      if (geminiApiKey.trim()) {
        localStorage.setItem(STORAGE_GEMINI_KEY, geminiApiKey.trim());
      } else {
        localStorage.removeItem(STORAGE_GEMINI_KEY);
      }
    } catch {
      // Ignore localStorage errors
    }
  }, [geminiApiKey]);

  // Audio feedback toggle
  const [ttsEnabled, setTtsEnabled] = useState(true);

  const selectedTargets: SelectedSheetTarget[] = useMemo(() => {
    const targets: SelectedSheetTarget[] = [];
    for (const src of sources) {
      for (const sheet of src.sheets) {
        const key = `${src.sourceId}::${sheet.name}`;
        const sel = selection[key];
        if (sel?.selected && sel.plateColumn) {
          targets.push({
            sourceId: src.sourceId,
            sourceName: src.sourceName,
            sheetName: sheet.name,
            plateColumn: sel.plateColumn,
            rows: sheet.rows,
          });
        }
      }
    }
    return targets;
  }, [sources, selection]);

  const selectedTargetsRef = useRef<SelectedSheetTarget[]>([]);
  selectedTargetsRef.current = selectedTargets;

  const totalSelectedRows = useMemo(
    () => selectedTargets.reduce((sum, t) => sum + t.rows.length, 0),
    [selectedTargets]
  );

  const quickSearchSuggestions = useMemo(() => {
    const query = normalizePlate(plateInput);
    if (!query || selectedTargets.length === 0) return [];

    const prefixMatches: {
      plateValue: string;
      sheetName: string;
      rowIndex: number;
      extra: string;
    }[] = [];
    const containsMatches: typeof prefixMatches = [];
    const limit = 15;

    for (const target of selectedTargets) {
      for (let i = 0; i < target.rows.length; i++) {
        const row = target.rows[i];
        const rawVal = String(row[target.plateColumn] ?? '').trim();
        if (!rawVal) continue;
        const normVal = normalizePlate(rawVal);
        if (!normVal || !normVal.includes(query)) continue;

        const extraParts: string[] = [];
        for (const [k, v] of Object.entries(row)) {
          if (k !== target.plateColumn && v && extraParts.length < 2) {
            extraParts.push(v);
          }
        }

        const item = {
          plateValue: rawVal,
          sheetName: target.sheetName,
          rowIndex: i + 2,
          extra: extraParts.join(' • '),
        };

        if (normVal.startsWith(query)) {
          prefixMatches.push(item);
        } else {
          containsMatches.push(item);
        }

        if (prefixMatches.length >= limit) break;
      }
      if (prefixMatches.length >= limit) break;
    }

    return [...prefixMatches, ...containsMatches].slice(0, limit);
  }, [plateInput, selectedTargets]);

  const speakFeedback = (result: PlateCheckResult) => {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const text = result.found
      ? `Biển số ${result.queryFormatted} có trong danh sách.`
      : `Không tìm thấy biển số ${result.queryFormatted} trong danh sách.`;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'vi-VN';
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  };

  const runCheck = (rawPlate: string, mode: 'camera' | 'voice' | 'manual') => {
    const trimmed = rawPlate.trim();
    const targets = selectedTargetsRef.current;
    if (!trimmed || targets.length === 0) return;
    const result = checkPlateInSheets(trimmed, targets);
    setCheckResult(result);
    speakFeedback(result);

    setHistory((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString('vi-VN'),
        mode,
        result,
      },
      ...prev.slice(0, 19),
    ]);
  };

  const handleAddSource = (newSource: SheetSource) => {
    setSources((prev) => {
      const filtered = prev.filter((s) => s.sourceId !== newSource.sourceId);
      return [...filtered, newSource];
    });
    setSelection((prev) => {
      const next = { ...prev };
      newSource.sheets.forEach((sheet, idx) => {
        const key = `${newSource.sourceId}::${sheet.name}`;
        next[key] = {
          // Auto-select non-empty sheets (or first sheet)
          selected: sheet.rowCount > 0 || idx === 0,
          plateColumn: sheet.detectedPlateColumn || sheet.headers[0] || '',
        };
      });
      return next;
    });
  };

  const handleRemoveSource = (sourceId: string) => {
    setSources((prev) => prev.filter((s) => s.sourceId !== sourceId));
    setSelection((prev) => {
      const next: SheetSelectionState = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${sourceId}::`)) {
          next[k] = v;
        }
      }
      return next;
    });
  };

  const handleToggleSheet = (key: string) => {
    setSelection((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        selected: !prev[key]?.selected,
      },
    }));
  };

  const handleChangePlateColumn = (key: string, column: string) => {
    setSelection((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        plateColumn: column,
      },
    }));
  };

  const processImageForPlate = async (dataUrl: string) => {
    setPreviewImage(dataUrl);
    setOcrLoading(true);
    setOcrProgress(0);
    setOcrRawText('');
    setOcrCandidates([]);

    try {
      const res = await recognizePlateFromImage(dataUrl, setOcrProgress);
      setOcrRawText(res.rawText);
      setOcrCandidates(res.candidates);
      const fallbackRaw = res.rawText.replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
      const valueToShow = res.bestPlate || fallbackRaw;
      if (valueToShow) {
        setPlateInput(valueToShow);
        if (selectedTargetsRef.current.length > 0) {
          runCheck(valueToShow, 'camera');
        }
      }
    } catch (err) {
      console.error('OCR failed:', err);
      setOcrRawText('Không thể nhận diện chữ từ ảnh.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        processImageForPlate(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const startGeminiRecording = async () => {
    if (listening && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setListening(false);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Trình duyệt không hỗ trợ ghi âm micro.');
      return;
    }

    setVoiceError('');
    setVoiceTranscript('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        audioChunksRef.current = [];

        if (blob.size === 0) return;

        setVoiceProcessing(true);
        try {
          const result = await recognizePlateWithGemini(blob, geminiApiKey);
          const valueToShow = result.plate || result.rawText.toUpperCase();
          setVoiceTranscript(result.rawText || '(không nghe rõ)');
          if (valueToShow) {
            setPlateInput(valueToShow);
            if (selectedTargetsRef.current.length > 0) {
              runCheck(valueToShow, 'voice');
            }
          }
        } catch (err) {
          setVoiceError(
            err instanceof Error ? err.message : 'Lỗi khi gọi Gemini nhận diện giọng nói.'
          );
        } finally {
          setVoiceProcessing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      setListening(true);
      recorder.start();
    } catch {
      setVoiceError('Không thể truy cập micro. Hãy cấp quyền micro cho trình duyệt.');
      setListening(false);
    }
  };

  const toggleVoiceRecognition = () => {
    if (geminiApiKey.trim()) {
      void startGeminiRecording();
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError(
        'Trình duyệt không hỗ trợ nhận diện giọng nói. Hãy dùng Google Chrome hoặc Microsoft Edge.'
      );
      return;
    }

    setVoiceError('');
    setVoiceTranscript('');
    const recognition = new SpeechRec();
    recognition.lang = 'vi-VN';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let latestValue = '';
    let checkedFinal = false;

    recognition.onresult = (event) => {
      let combined = '';
      let isFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript + ' ';
        if (event.results[i].isFinal) isFinal = true;
      }
      const trimmed = combined.trim();
      setVoiceTranscript(trimmed);

      const parsed = parseVoiceToPlate(trimmed);
      const valueToShow = parsed || trimmed.toUpperCase();
      if (valueToShow) {
        latestValue = valueToShow;
        setPlateInput(valueToShow);
        if (isFinal && !checkedFinal && selectedTargetsRef.current.length > 0) {
          checkedFinal = true;
          runCheck(valueToShow, 'voice');
        }
      }
    };

    recognition.onerror = (e) => {
      setVoiceError(`Lỗi micro: ${e.error}`);
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
      if (latestValue && !checkedFinal && selectedTargetsRef.current.length > 0) {
        checkedFinal = true;
        runCheck(latestValue, 'voice');
      }
    };

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">Check Biển Số Xe</h1>
              <p className="text-xs text-slate-500">
                Đối chiếu biển số từ Ảnh chụp & Giọng nói với Google Sheet / Excel
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setTtsEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
              ttsEnabled
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
            title="Bật/tắt đọc kết quả bằng giọng nói"
          >
            {ttsEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span className="hidden sm:inline">{ttsEnabled ? 'Đọc kết quả: Bật' : 'Đọc kết quả: Tắt'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left column: Sheet Manager + Quick Search */}
        <div className="space-y-4 lg:col-span-5">
          <SheetManager
            sources={sources}
            selection={selection}
            onAddSource={handleAddSource}
            onRemoveSource={handleRemoveSource}
            onToggleSheet={handleToggleSheet}
            onChangePlateColumn={handleChangePlateColumn}
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <label
              htmlFor="sheet-quick-search"
              className="mb-2 block text-xs font-semibold text-slate-700"
            >
              Tìm kiếm nhanh trong các sheet đã chọn
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runCheck(plateInput, 'manual');
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="sheet-quick-search"
                  type="search"
                  value={plateInput}
                  onChange={(e) => setPlateInput(e.target.value.toUpperCase())}
                  placeholder="Nhập biển số cần tìm (VD: 36A-66660)"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 font-mono text-sm font-semibold uppercase tracking-wider text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <button
                type="submit"
                disabled={!plateInput.trim() || selectedTargets.length === 0}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
              >
                <Search className="h-4 w-4" />
                Tìm
              </button>
            </form>

            {plateInput.trim() && selectedTargets.length > 0 && (
              <div className="mt-2.5">
                {quickSearchSuggestions.length > 0 ? (
                  <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70">
                    {quickSearchSuggestions.map((item, idx) => (
                      <li key={`${item.sheetName}-${item.rowIndex}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setPlateInput(item.plateValue);
                            runCheck(item.plateValue, 'manual');
                          }}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-blue-50"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-sm font-bold text-slate-900">
                              {item.plateValue}
                            </span>
                            {item.extra && (
                              <p className="truncate text-xs text-slate-500">{item.extra}</p>
                            )}
                          </div>
                          <span className="shrink-0 rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
                            {item.sheetName} • D{item.rowIndex}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
                    Không có biển số gợi ý khớp với "{plateInput.trim()}".
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Check by Camera / Voice / Text */}
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                2. Chụp ảnh hoặc Đọc biển số
              </h2>
              <span className="text-xs text-slate-500">
                Đang chọn{' '}
                <strong className="text-slate-800">{selectedTargets.length}</strong> sheet (
                <strong className="text-slate-800">{totalSelectedRows.toLocaleString()}</strong>{' '}
                dòng)
              </span>
            </div>

            {selectedTargets.length === 0 && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Hãy thêm và tick chọn ít nhất 1 sheet ở bên trái để kiểm tra.</span>
              </div>
            )}

            {/* Action Buttons: Voice, Camera, Upload Image */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={toggleVoiceRecognition}
                disabled={voiceProcessing}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition disabled:opacity-60 ${
                  listening
                    ? 'animate-pulse bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {voiceProcessing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : listening ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
                {voiceProcessing
                  ? 'Đang nhận diện...'
                  : listening
                  ? geminiApiKey.trim()
                    ? 'Bấm để dừng'
                    : 'Đang nghe...'
                  : geminiApiKey.trim()
                  ? 'Voice (Gemini)'
                  : 'Đọc Voice'}
              </button>

              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
              >
                <Camera className="h-4 w-4" />
                Chụp ảnh
              </button>

              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImageUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <ImageIcon className="h-4 w-4" />
                Chọn ảnh
              </button>
            </div>

            {/* Gemini Voice API Key toggle & input */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-slate-600">
                <Sparkles
                  className={`h-3.5 w-3.5 ${
                    geminiApiKey.trim() ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                />
                <span>
                  Chế độ Voice:{' '}
                  <strong className="text-slate-800">
                    {geminiApiKey.trim() ? 'Gemini AI (Nhạy cao)' : 'Trình duyệt (Mặc định)'}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowGeminiConfig((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
              >
                <Key className="h-3.5 w-3.5" />
                {showGeminiConfig ? 'Ẩn Gemini Key' : 'Cài đặt Gemini Key'}
              </button>
            </div>

            {showGeminiConfig && (
              <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                <label className="block font-medium text-slate-700">
                  Gemini API Key (lưu cục bộ trên trình duyệt của bạn, không gửi đi nơi khác)
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder="AIzaSy..."
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                  {geminiApiKey && (
                    <button
                      type="button"
                      onClick={() => setGeminiApiKey('')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Xóa key
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Voice transcript preview */}
            {(voiceTranscript || voiceError) && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                {voiceError ? (
                  <p className="text-rose-600">{voiceError}</p>
                ) : (
                  <p className="text-slate-600">
                    Giọng nói nhận được: <strong className="text-slate-900">"{voiceTranscript}"</strong>
                  </p>
                )}
              </div>
            )}

            {/* OCR preview & progress */}
            {(previewImage || ocrLoading) && (
              <div className="mt-3 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
                {previewImage && (
                  <img
                    src={previewImage}
                    alt="Biển số đã chụp"
                    className="h-24 w-36 shrink-0 rounded-lg border border-slate-200 object-cover"
                  />
                )}
                <div className="flex-1 space-y-1.5 text-xs">
                  {ocrLoading ? (
                    <div className="flex items-center gap-2 text-blue-700 font-medium">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Đang nhận diện biển số... {ocrProgress}%</span>
                    </div>
                  ) : (
                    <>
                      <p className="text-slate-500">
                        OCR đọc được:{' '}
                        <span className="font-mono text-slate-800">{ocrRawText || '(trống)'}</span>
                      </p>
                      {ocrCandidates.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-slate-500">Ứng viên:</span>
                          {ocrCandidates.map((cand) => (
                            <button
                              key={cand}
                              type="button"
                              onClick={() => {
                                setPlateInput(cand);
                                runCheck(cand, 'camera');
                              }}
                              className="rounded-md bg-blue-100 px-2 py-0.5 font-mono font-semibold text-blue-800 hover:bg-blue-200"
                            >
                              {cand}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Manual input / edit & check */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runCheck(plateInput, 'manual');
              }}
              className="mt-4 flex gap-2"
            >
              <input
                type="text"
                value={plateInput}
                onChange={(e) => setPlateInput(e.target.value.toUpperCase())}
                placeholder="Nhập hoặc sửa biển số (VD: 36A-66660)"
                className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 font-mono text-base font-semibold uppercase tracking-wider text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                type="submit"
                disabled={!plateInput.trim() || selectedTargets.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <Search className="h-4 w-4" />
                Kiểm tra
              </button>
            </form>
          </div>

          {/* Result Card */}
          {checkResult && (
            <div
              className={`rounded-2xl border p-5 shadow-sm transition ${
                checkResult.found
                  ? 'border-emerald-300 bg-emerald-50/70'
                  : 'border-rose-300 bg-rose-50/70'
              }`}
            >
              <div className="flex items-start gap-3">
                {checkResult.found ? (
                  <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-rose-600" />
                )}
                <div className="flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3
                      className={`text-lg font-bold ${
                        checkResult.found ? 'text-emerald-900' : 'text-rose-900'
                      }`}
                    >
                      {checkResult.found ? 'CÓ TRONG SHEET' : 'KHÔNG CÓ TRONG SHEET'}
                    </h3>
                    <span className="rounded-lg bg-white/80 px-2.5 py-1 font-mono text-sm font-bold text-slate-900 shadow-2xs">
                      {checkResult.queryFormatted}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Đã đối chiếu với {checkResult.checkedCount.toLocaleString()} dòng dữ liệu.
                  </p>

                  {/* Matched rows */}
                  {checkResult.matches.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {checkResult.matches.map((m, idx) => (
                        <div
                          key={`${m.sheetName}-${m.rowIndex}-${idx}`}
                          className="rounded-xl border border-emerald-200 bg-white p-3 text-xs shadow-2xs"
                        >
                          <div className="mb-1.5 flex items-center justify-between text-emerald-800 font-semibold">
                            <span>
                              Sheet: {m.sheetName} ({m.sourceName})
                            </span>
                            <span>Dòng #{m.rowIndex}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                            {Object.entries(m.row).map(([k, v]) => (
                              <div key={k} className="truncate">
                                <span className="text-slate-400">{k}: </span>
                                <span className="font-medium text-slate-800">{v || '-'}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Near matches if not found */}
                  {!checkResult.found && checkResult.nearMatches.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-1.5 text-xs font-semibold text-rose-800">
                        Biển số gần giống trong sheet (có thể OCR/Voice nhầm 1-2 ký tự):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {checkResult.nearMatches.map((nm, idx) => (
                          <button
                            key={`${nm.plateValue}-${idx}`}
                            type="button"
                            onClick={() => {
                              setPlateInput(nm.plateValue);
                              runCheck(nm.plateValue, 'manual');
                            }}
                            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-slate-800 hover:bg-rose-100"
                          >
                            {nm.plateValue}{' '}
                            <span className="font-sans font-normal text-slate-500">
                              ({nm.sheetName})
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* History */}
          {history.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <History className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-800">Lịch sử kiểm tra gần đây</h3>
              </div>
              <div className="divide-y divide-slate-100">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          item.result.found ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPlateInput(item.result.queryFormatted);
                          setCheckResult(item.result);
                        }}
                        className="font-mono font-semibold text-slate-900 hover:text-blue-600"
                      >
                        {item.result.queryFormatted}
                      </button>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">
                        {item.mode}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-medium ${
                          item.result.found ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {item.result.found ? 'Có' : 'Không'}
                      </span>
                      <span className="text-slate-400">{item.timestamp}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      <CameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={processImageForPlate}
      />
    </div>
  );
}

export default App;
