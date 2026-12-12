const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const puppeteer = require('puppeteer');
const { google } = require('googleapis');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_DESCRIPTION_LENGTH = 10000;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'style-src': ["'self'", 'https://fonts.googleapis.com'],
      },
    },
  }),
);
app.use(express.json({ limit: '128kb' }));
app.use(express.static(PUBLIC_DIR, { maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'تم تجاوز عدد المحاولات. يرجى الانتظار قليلاً ثم المحاولة مجدداً.' },
});

const projectTypes = new Set(['website', 'mobile_app', 'both', 'other']);
const budgets = new Set(['under_500', '500_1500', '1500_5000', 'over_5000', 'undecided']);
const timelines = new Set(['under_month', '1_3_months', '3_6_months', 'over_6_months', 'undecided']);

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function validateRequest(body) {
  const request = {
    fullName: cleanText(body.fullName, 120),
    email: cleanText(body.email, 254).toLowerCase(),
    phone: cleanText(body.phone, 40),
    projectType: cleanText(body.projectType, 32),
    projectTitle: cleanText(body.projectTitle, 160),
    description: cleanText(body.description, MAX_DESCRIPTION_LENGTH),
    budget: cleanText(body.budget, 32),
    timeline: cleanText(body.timeline, 32),
    notes: cleanText(body.notes, 3000),
  };
  const errors = [];
  const phoneDigits = request.phone.replace(/\D/g, '');

  if (request.fullName.length < 2) errors.push('يرجى إدخال الاسم الكامل.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(request.email)) errors.push('يرجى إدخال بريد إلكتروني صحيح.');
  if (!/^[+()\d\s.-]+$/.test(request.phone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
    errors.push('يرجى إدخال رقم واتساب أو هاتف صحيح.');
  }
  if (!projectTypes.has(request.projectType)) errors.push('يرجى اختيار نوع المشروع.');
  if (request.projectTitle.length < 2) errors.push('يرجى إدخال اسم المشروع أو الفكرة.');
  if (request.description.length < 20) errors.push('يرجى وصف الفكرة والمميزات (20 حرفاً على الأقل).');
  if (body.description && body.description.length > MAX_DESCRIPTION_LENGTH) {
    errors.push(`يجب ألا يتجاوز وصف المشروع ${MAX_DESCRIPTION_LENGTH} حرف.`);
  }
  if (request.budget && !budgets.has(request.budget)) errors.push('قيمة الميزانية غير صحيحة.');
  if (request.timeline && !timelines.has(request.timeline)) errors.push('قيمة المدة الزمنية غير صحيحة.');

  return { request, errors };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const labels = {
  projectType: {
    website: 'موقع إلكتروني',
    mobile_app: 'تطبيق هاتف',
    both: 'موقع وتطبيق',
    other: 'أخرى',
  },
  budget: {
    under_500: 'أقل من 500 دولار',
    '500_1500': '500 – 1,500 دولار',
    '1500_5000': '1,500 – 5,000 دولار',
    over_5000: 'أكثر من 5,000 دولار',
    undecided: 'لم أحدد الميزانية بعد',
  },
  timeline: {
    under_month: 'أقل من شهر',
    '1_3_months': 'من شهر إلى 3 أشهر',
    '3_6_months': 'من 3 إلى 6 أشهر',
    over_6_months: 'أكثر من 6 أشهر',
    undecided: 'مرنة / لم أحدد بعد',
  },
};

function pdfHtml(request, requestId, timestamp) {
  const rows = [
    ['الاسم الكامل', request.fullName],
    ['البريد الإلكتروني', request.email],
    ['رقم الواتساب / الهاتف', request.phone],
    ['نوع المشروع', labels.projectType[request.projectType]],
    ['اسم المشروع أو الفكرة', request.projectTitle],
    ['الميزانية المتوقعة', labels.budget[request.budget] || 'لم تُحدد'],
    ['المدة الزمنية المتوقعة', labels.timeline[request.timeline] || 'لم تُحدد'],
    ['روابط أو ملاحظات إضافية', request.notes || 'لا توجد'],
  ];
  const tableRows = rows
    .map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`)
    .join('');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <style>
    @page { size: A4; margin: 18mm; }
    * { box-sizing: border-box; }
    body { color: #172033; font-family: "Noto Sans Arabic", "Noto Naskh Arabic", sans-serif; line-height: 1.8; }
    header { border-bottom: 3px solid #6c63ff; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { font-size: 24px; margin: 0 0 4px; }
    .meta { color: #65708a; font-size: 12px; }
    .ref { direction: ltr; display: inline-block; font-weight: 700; color: #5549df; }
    h2 { font-size: 16px; margin: 22px 0 8px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 9px 11px; border: 1px solid #e4e8f0; text-align: right; vertical-align: top; }
    th { width: 32%; background: #f5f6fb; }
    .description { white-space: pre-wrap; border: 1px solid #e4e8f0; border-radius: 8px; padding: 12px; }
    footer { margin-top: 30px; border-top: 1px solid #e4e8f0; padding-top: 12px; color: #65708a; font-size: 11px; }
  </style>
</head>
<body>
  <header>
    <h1>طلب مشروع رقمي</h1>
    <div class="meta">رقم الطلب: <span class="ref">${escapeHtml(requestId)}</span> · تاريخ الإرسال: ${escapeHtml(timestamp)}</div>
  </header>
  <table><tbody>${tableRows}</tbody></table>
  <h2>تفاصيل الفكرة والمميزات المطلوبة</h2>
  <div class="description">${escapeHtml(request.description)}</div>
  <footer>تم إنشاء هذا المستند تلقائياً من بوابة طلبات المشاريع.</footer>
</body>
</html>`;
}

function getDriveClient() {
  const clientEmail = process.env.GOOGLE_CLIENT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY;
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!clientEmail || !privateKey || !folderId) {
    throw new Error('إعدادات Google Drive غير مكتملة. تحقق من متغيرات البيئة.');
  }

  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    },
    scopes: ['https://www.googleapis.com/auth/drive.file'],
  });
  return { drive: google.drive({ version: 'v3', auth }), folderId };
}

async function createAndUploadPdf(request, requestId, timestamp) {
  const { drive, folderId } = getDriveClient();
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  let tempDir;
  try {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'project-request-'));
    const datePart = new Date().toISOString().slice(0, 10);
    const safeName = request.fullName
      .normalize('NFKD')
      .replace(/[^\p{L}\p{N}-]+/gu, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'Client';
    const fileName = `Request_${safeName}_${datePart}.pdf`;
    const filePath = path.join(tempDir, fileName);
    const page = await browser.newPage();
    await page.setContent(pdfHtml(request, requestId, timestamp), { waitUntil: 'load' });
    await page.pdf({ path: filePath, format: 'A4', printBackground: true });

    await drive.files.create({
      requestBody: {
        name: fileName,
        mimeType: 'application/pdf',
        parents: [folderId],
        description: `طلب رقم ${requestId}`,
      },
      media: {
        mimeType: 'application/pdf',
        body: createReadStream(filePath),
      },
      fields: 'id',
    });
  } finally {
    try {
      await browser.close();
    } finally {
      if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
    }
  }
}

app.post('/api/submit-request', submitLimiter, async (req, res) => {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'يرجى إرسال البيانات بصيغة JSON.' });
  }

  const { request, errors } = validateRequest(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors[0], errors });

  const requestId = `REQ-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const timestamp = new Intl.DateTimeFormat('ar', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Riyadh',
  }).format(new Date());

  try {
    const driveFileId = await createAndUploadPdf(request, requestId, timestamp);
    return res.status(201).json({
      message: 'تم استلام طلبك بنجاح، وسنتواصل معك قريباً.',
      requestId,
    });
  } catch (error) {
    console.error('Request submission failed:', error.message);
    return res.status(500).json({
      error: 'تعذر حفظ الطلب حالياً. يرجى المحاولة مرة أخرى بعد قليل.',
    });
  }
});

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ error: 'صيغة البيانات غير صحيحة.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'حجم البيانات أكبر من المسموح.' });
  }
  console.error('Unhandled request error:', error.message);
  return res.status(500).json({ error: 'حدث خطأ غير متوقع.' });
});

app.listen(PORT, () => {
  console.log(`Request portal listening on port ${PORT}`);
});
