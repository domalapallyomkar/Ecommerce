import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { AppError } from '../middleware/errorHandler';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'products');
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

function ensureUploadDir(): void {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function detectImageExtension(buf: Buffer, declaredMime: string): string {
  const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';

  if (declaredMime === 'image/jpeg' && isJpeg) return 'jpg';
  if (declaredMime === 'image/png' && isPng) return 'png';
  if (declaredMime === 'image/webp' && isWebp) return 'webp';

  throw new AppError(
    400,
    'Invalid or corrupted image file. Only genuine JPEG, PNG, or WEBP images are allowed.',
    'INVALID_IMAGE_FILE',
  );
}

/**
 * Validates size (<= 2 MB) and magic-byte signature before persisting an uploaded product image.
 */
export function saveValidatedProductImage(
  dataBase64: string,
  mimeType: string,
): { imageUrl: string; sizeBytes: number } {
  const cleanBase64 = dataBase64.replace(/^data:[^;]+;base64,/, '').trim();
  const buffer = Buffer.from(cleanBase64, 'base64');

  if (buffer.length === 0) {
    throw new AppError(400, 'Uploaded image is empty');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError(
      400,
      `Image size (${(buffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds 2 MB limit`,
      'IMAGE_TOO_LARGE',
    );
  }

  const ext = detectImageExtension(buffer, mimeType);
  ensureUploadDir();

  const fileName = `${crypto.randomUUID()}.${ext}`;
  const fullPath = path.join(UPLOAD_DIR, fileName);
  fs.writeFileSync(fullPath, buffer);

  return {
    imageUrl: `/uploads/products/${fileName}`,
    sizeBytes: buffer.length,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pickVisualTheme(productName: string, categoryName = '') {
  const text = `${productName} ${categoryName}`.toLowerCase();
  if (/idli|idly|dosa|tiffin|vada|puri|poori|upma|pongal|paratha|uttapam|breakfast|sambar|chutney/.test(text)) {
    return { bg1: '#FEF3C7', bg2: '#F59E0B', accent: '#92400E', badge: 'FRESH TIFFIN', shape: 'tiffin' };
  }
  if (/biryani|rice|meal|thali|curry|noodle|fried|burger|pizza|roll|fast food/.test(text)) {
    return { bg1: '#FFEDD5', bg2: '#FB923C', accent: '#9A3412', badge: 'HOT KITCHEN', shape: 'bowl' };
  }
  if (/bread|cake|croissant|bakery|pastry|bun|cookie|muffin/.test(text)) {
    return { bg1: '#FEF9C3', bg2: '#FACC15', accent: '#854D0E', badge: 'ARTISAN BAKE', shape: 'bowl' };
  }
  if (/tomato|apple|mango|banana|kale|veg|fruit|organic|produce|farm/.test(text)) {
    return { bg1: '#DCFCE7', bg2: '#4ADE80', accent: '#166534', badge: 'FARM FRESH', shape: 'produce' };
  }
  if (/milk|egg|cheese|butter|paneer|curd|dairy/.test(text)) {
    return { bg1: '#E0F2FE', bg2: '#38BDF8', accent: '#075985', badge: 'DAIRY FRESH', shape: 'cup' };
  }
  if (/coffee|tea|chai|juice|shake|lassi|drink/.test(text)) {
    return { bg1: '#F3E8FF', bg2: '#C084FC', accent: '#6B21A8', badge: 'BEVERAGE', shape: 'cup' };
  }
  return { bg1: '#E0E7FF', bg2: '#818CF8', accent: '#3730A3', badge: 'LOCAL MARKET', shape: 'tiffin' };
}

/**
 * Generates a product image using an external AI image API (OPENAI_API_KEY) when configured,
 * or falls back to a local vector illustration when running offline without an API key.
 */
export async function generateAiProductImage(
  productName: string,
  categoryName?: string,
): Promise<{ imageUrl: string; source: 'openai' | 'local-vector' }> {
  ensureUploadDir();

  const openAiKey = process.env.OPENAI_API_KEY;
  if (openAiKey) {
    try {
      const prompt = `Photorealistic studio food or product photography of ${productName}${
        categoryName ? ` (${categoryName})` : ''
      }, clean natural lighting, appetizing presentation, high resolution, no text.`;
      const resp = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-image-1',
          prompt,
          size: '1024x1024',
        }),
      });
      const data = (await resp.json()) as { data?: Array<{ b64_json?: string }> };
      const b64 = data?.data?.[0]?.b64_json;
      if (b64) {
        const fileName = `ai-${crypto.randomUUID()}.png`;
        fs.writeFileSync(path.join(UPLOAD_DIR, fileName), Buffer.from(b64, 'base64'));
        return { imageUrl: `/uploads/products/${fileName}`, source: 'openai' };
      }
    } catch {
      // Fall back to local vector illustration if external API fails
    }
  }

  const theme = pickVisualTheme(productName, categoryName);
  const safeName = escapeXml(productName.trim().slice(0, 26));
  const safeCat = escapeXml((categoryName || theme.badge).slice(0, 22).toUpperCase());

  const iconSvg =
    theme.shape === 'tiffin'
      ? `<ellipse cx="200" cy="115" rx="88" ry="52" fill="#15803D" stroke="#14532D" stroke-width="3"/>
         <circle cx="172" cy="114" r="24" fill="#FFFBEB" stroke="#D97706" stroke-width="2.5"/>
         <circle cx="212" cy="100" r="22" fill="#FFFBEB" stroke="#D97706" stroke-width="2.5"/>
         <circle cx="238" cy="126" r="18" fill="#EA580C" stroke="#9A3412" stroke-width="2.5"/>
         <circle cx="152" cy="142" r="14" fill="#F8FAFC" stroke="#94A3B8" stroke-width="2"/>`
      : theme.shape === 'bowl'
        ? `<path d="M132 108 Q200 175 268 108 Z" fill="#FFFFFF" stroke="${theme.accent}" stroke-width="4"/>
           <ellipse cx="200" cy="108" rx="68" ry="16" fill="#FDE68A" stroke="${theme.accent}" stroke-width="3"/>
           <path d="M178 82 Q184 68 178 58 M200 78 Q206 64 200 54 M222 82 Q228 68 222 58" stroke="#FFFFFF" stroke-width="3.5" fill="none" stroke-linecap="round"/>`
        : theme.shape === 'cup'
          ? `<rect x="164" y="76" width="72" height="78" rx="14" fill="#FFFFFF" stroke="${theme.accent}" stroke-width="4"/>
             <path d="M236 94 C256 94 256 130 236 130" fill="none" stroke="${theme.accent}" stroke-width="4"/>
             <path d="M186 64 Q192 52 186 44 M210 64 Q216 52 210 44" stroke="#FFFFFF" stroke-width="3.5" fill="none" stroke-linecap="round"/>`
          : `<circle cx="175" cy="118" r="32" fill="#EF4444" stroke="#991B1B" stroke-width="3"/>
             <circle cx="222" cy="122" r="28" fill="#22C55E" stroke="#166534" stroke-width="3"/>
             <path d="M175 82 Q185 70 198 76" stroke="#15803D" stroke-width="4" fill="none" stroke-linecap="round"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240" width="400" height="240">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${theme.bg1}"/>
      <stop offset="100%" stop-color="${theme.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="240" rx="16" fill="url(#bg)"/>
  <rect x="20" y="16" width="136" height="24" rx="12" fill="#FFFFFF" opacity="0.92"/>
  <text x="88" y="32" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="800" fill="${theme.accent}">${safeCat}</text>
  ${iconSvg}
  <rect x="32" y="182" width="336" height="40" rx="10" fill="#FFFFFF" opacity="0.95"/>
  <text x="200" y="207" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" fill="#18181B">${safeName}</text>
</svg>`;

  const fileName = `ai-${crypto.randomUUID()}.svg`;
  fs.writeFileSync(path.join(UPLOAD_DIR, fileName), svg, 'utf8');
  return { imageUrl: `/uploads/products/${fileName}`, source: 'local-vector' };
}
