import { formatPlateDisplay, normalizePlate } from './plateUtils';

export interface GeminiVoiceResult {
  plate: string;
  rawText: string;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') {
        reject(new Error('Không thể đọc dữ liệu âm thanh.'));
        return;
      }
      const commaIdx = dataUrl.indexOf(',');
      resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl);
    };
    reader.onerror = () => reject(new Error('Lỗi chuyển đổi dữ liệu âm thanh.'));
    reader.readAsDataURL(blob);
  });
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export async function recognizePlateWithGemini(
  audioBlob: Blob,
  apiKey: string
): Promise<GeminiVoiceResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Vui lòng nhập Gemini API Key.');
  }

  const base64Audio = await blobToBase64(audioBlob);
  const mimeType = (audioBlob.type || 'audio/webm').split(';')[0];

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    cleanKey
  )}`;

  const prompt = [
    'Bạn là hệ thống nhận diện biển số xe Việt Nam từ giọng nói tiếng Việt.',
    'Hãy nghe đoạn âm thanh và trích xuất CHÍNH XÁC biển số xe được đọc (ví dụ: 30G-02056, 36A-66660, 29B1-12345).',
    'Quy tắc:',
    '- Chỉ trả về đúng 1 chuỗi biển số xe viết hoa (VD: 30G-02056), không giải thích thêm.',
    '- Chú ý cách đọc tiếng Việt: "ba mươi gờ" = 30G, "hai chín bê một" = 29B1, "tư" = 4, "lăm" = 5, "mốt" = 1, "bẩy" = 7.',
    '- Nếu không nghe rõ hoặc không có biển số, trả về chuỗi rỗng.',
  ].join('\n');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: mimeType,
                data: base64Audio,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 32,
      },
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiErr =
      (data as { error?: { message?: string } })?.error?.message ||
      `Lỗi Gemini API (${res.status})`;
    throw new Error(apiErr);
  }

  const rawText: string =
    (
      data as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      }
    )?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';

  const normalized = normalizePlate(rawText);
  const plate = normalized ? formatPlateDisplay(normalized) : '';

  return {
    plate,
    rawText,
  };
}
