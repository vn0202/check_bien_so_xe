import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractGoogleSheetId, parseWorkbookBuffer } from './sheetParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/sheets/google', async (req, res) => {
  try {
    const { url } = req.body as { url?: string };
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'Vui lòng nhập link hoặc ID của Google Sheet.' });
      return;
    }

    const sheetId = extractGoogleSheetId(url);
    if (!sheetId) {
      res.status(400).json({
        error: 'Link Google Sheet không hợp lệ. Ví dụ: https://docs.google.com/spreadsheets/d/...',
      });
      return;
    }

    const exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx`;
    const response = await fetch(exportUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CheckBienSo/1.0)',
      },
    });

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || contentType.includes('text/html')) {
      res.status(403).json({
        error:
          "Không thể tải Google Sheet. Hãy đảm bảo bạn đã bật chia sẻ: 'Bất kỳ ai có đường liên kết đều có thể xem' (Anyone with the link - Viewer).",
      });
      return;
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const parsed = parseWorkbookBuffer(buffer, `Google Sheet (${sheetId.slice(0, 8)}...)`);

    res.json({
      sourceId: `gs-${sheetId}`,
      spreadsheetId: sheetId,
      url,
      ...parsed,
    });
  } catch (err) {
    console.error('Error fetching Google Sheet:', err);
    res.status(500).json({ error: 'Lỗi khi tải dữ liệu từ Google Sheet.' });
  }
});

app.post('/api/sheets/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Vui lòng chọn file Excel (.xlsx, .xls, .csv).' });
      return;
    }

    const parsed = parseWorkbookBuffer(req.file.buffer, req.file.originalname);
    res.json({
      sourceId: `file-${Date.now()}-${req.file.originalname}`,
      ...parsed,
    });
  } catch (err) {
    console.error('Error parsing uploaded file:', err);
    res.status(500).json({ error: 'Không thể đọc file Excel. Vui lòng kiểm tra định dạng file.' });
  }
});

if (process.env.NODE_ENV === 'production') {
  const distDir = path.resolve(__dirname, '../dist');
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
