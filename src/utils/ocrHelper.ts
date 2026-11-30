import { createWorker } from 'tesseract.js';
import { extractPlatesFromOcrText } from './plateUtils';

export interface OcrResult {
  rawText: string;
  candidates: string[];
  bestPlate: string;
}

/**
 * Preprocess image on a canvas (resize + grayscale + contrast) for better plate OCR.
 */
async function preprocessImageForOcr(imageUrl: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Không thể tải ảnh để nhận diện.'));
    img.src = imageUrl;
  });

  const maxDim = 1600;
  const minDim = 800;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (Math.max(width, height) > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  } else if (Math.max(width, height) < minDim) {
    const scale = minDim / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, width, height);

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const contrast = 1.45;
  const intercept = 128 * (1 - contrast);

  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const adjusted = Math.min(255, Math.max(0, gray * contrast + intercept));
    data[i] = adjusted;
    data[i + 1] = adjusted;
    data[i + 2] = adjusted;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

export async function recognizePlateFromImage(
  imageUrl: string,
  onProgress?: (progress: number) => void
): Promise<OcrResult> {
  const canvas = await preprocessImageForOcr(imageUrl);

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && onProgress) {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-. \n',
    });
    const {
      data: { text },
    } = await worker.recognize(canvas);

    const candidates = extractPlatesFromOcrText(text);
    const bestPlate = candidates[0] ?? '';

    return {
      rawText: text.trim(),
      candidates,
      bestPlate,
    };
  } finally {
    await worker.terminate();
  }
}
