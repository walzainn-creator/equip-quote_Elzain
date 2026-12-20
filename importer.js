// القارئ: ملفات PDF، الصور (مطبوعة وممسوحة وخط يد)، مستندات Word/نصية — استخراج وتنظيم ومراجعة العمليات
let pdfjs = null;
const BASE = new URL('./lib/', import.meta.url).href;
// داخل Claude تُحمَّل مكتبة PDF من CDN (لا تُرفع ملفاتها مع التطبيق هناك)
const IN_CLAUDE = !!window.claude;
const CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/build/';
async function lib() {
  if (!pdfjs) {
    if (IN_CLAUDE) {
      pdfjs = await import(CDN + 'pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = CDN + 'pdf.worker.min.mjs';
      try { pdfjs.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(new Blob([`import '${CDN}pdf.worker.min.mjs';`], { type: 'text/javascript' })), { type: 'module' }); } catch { }
    } else { pdfjs = await import('./lib/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs'; }
  }
  return pdfjs;
}
export async function openPdf(buf) {
  const p = await lib();
  // wasmUrl ضروري لفك صور الملفات الممسوحة (JBIG2 / JPEG2000 / CCITT) — بدونه تظهر الصفحات بيضاء
  if (IN_CLAUDE) return p.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false, enableXfa: false }).promise;
  return p.getDocument({ data: new Uint8Array(buf), standardFontDataUrl: BASE + 'standard_fonts/', wasmUrl: BASE + 'wasm/', iccUrl: BASE + 'iccs/', cMapUrl: BASE + 'cmaps/', cMapPacked: true, isEvalSupported: false, enableXfa: false }).promise;
}
export async function renderPages(pdf, container, scale = 1) {
  container.innerHTML = '';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = container.clientWidth || 360;
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: (width / v1.width) * scale * dpr });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    c.style.width = (vp.width / dpr) + 'px'; container.appendChild(c);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
}
// صفحات PDF كصور (للقراءة الضوئية للملفات الممسوحة)
export async function pdfToCanvases(pdf, maxW = 2200, pages = null, enhance = false) {
  const out = [];
  for (const i of (pages || Array.from({ length: pdf.numPages }, (_, k) => k + 1))) {
    const page = await pdf.getPage(i); const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(3, maxW / v1.width) });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: x, viewport: vp }).promise;
    if (enhance) enhanceCanvas(c);
    out.push(c);
  }
  return out;
}

export const ARX = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
export const normDigits = s => String(s ?? '')
  .replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 1632)
  .replace(/[\u06F0-\u06F9]/g, d => d.charCodeAt(0) - 1776)
  .replace(/\u066B/g, '.').replace(/\u066C/g, ',');

// ===== استخراج الأسطر من PDF نصي =====
export async function extractLines(pdf) {
  const lines = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({
      s: i.str.normalize('NFKC'), x: i.transform[4], y: i.transform[5],
      h: Math.abs(i.transform[3]) || i.height || 10, w: i.width || 0, rtl: i.dir === 'rtl' || ARX.test(i.str)
    }));
    lines.push(...groupItems(items, p, true));
  }
  return lines;
}
// تجميع عناصر نصية لها إحداثيات إلى أسطر وخلايا. yUp: محور y لأعلى (PDF) أو لأسفل (الصور)
function groupItems(items, page, yUp) {
  items.sort((a, b) => yUp ? b.y - a.y : a.y - b.y);
  const groups = [];
  for (const it of items) {
    const g = groups.find(g => Math.abs(g.y - it.y) <= Math.max(2, Math.min(g.h, it.h) * 0.5));
    if (g) { g.items.push(it); g.h = Math.max(g.h, it.h); } else groups.push({ y: it.y, h: it.h, items: [it] });
  }
  groups.sort((a, b) => yUp ? b.y - a.y : a.y - b.y);
  const out = [];
  for (const g of groups) {
    const ar = g.items.reduce((n, i) => n + (i.s.match(/[\u0600-\u06FF]/g) || []).length, 0), la = g.items.reduce((n, i) => n + (i.s.match(/[A-Za-z]/g) || []).length, 0);
    const rtl = ar > 0 && ar >= la;
    g.items.sort((a, b) => rtl ? (b.x + b.w) - (a.x + a.w) : a.x - b.x);
    const cells = []; let cur = null, prev = null;
    for (const it of g.items) {
      const gap = prev ? (rtl ? prev.x - (it.x + it.w) : it.x - (prev.x + prev.w)) : 0;
      if (!cur || gap > g.h * 1.3) { cur = { t: it.s.trim() }; cells.push(cur); }
      else cur.t += (it.word || gap > g.h * 0.12 ? ' ' : '') + it.s.trim();
      prev = it;
    }
    const clean = cells.map(c => c.t.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (clean.length) out.push({ page, rtl, size: g.h, cells: clean, text: clean.join('   ') });
  }
  return out;
}
// أسطر من نص عادي (لصق، TXT، CSV، أو ناتج القارئ الذكي)
export function textToLines(text, page = 1) {
  return String(text || '').split(/\r?\n/).map(l => l.replace(/\u00a0/g, ' ').trimEnd()).filter(l => l.trim()).map(l => {
    let cells;
    if (l.includes('|')) cells = l.split('|');
    else if (l.includes('\t')) cells = l.split('\t');
    else if (/^[^,]+(,[^,]*){2,}$/.test(l) && !/\d,\d{3}/.test(l)) cells = l.split(',');
    else if (/;/.test(l) && l.split(';').length >= 3) cells = l.split(';');
    else cells = l.split(/\s{2,}/);
    cells = cells.map(c => c.trim()).filter(Boolean);
    return { page, rtl: ARX.test(l), size: 10, cells, text: cells.join('   ') };
  }).filter(l => l.cells.length);
}

// ===== مستندات Word (.docx) بدون مكتبات =====
async function unzipText(buf, name) {
  const dv = new DataView(buf); let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ملف Word غير صالح');
  const cdOff = dv.getUint32(eocd + 16, true), count = dv.getUint16(eocd + 10, true);
  let p = cdOff;
  for (let n = 0; n < count; n++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const fname = new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen));
    if (fname === name) {
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      const data = new Uint8Array(buf, start, csize);
      if (method === 0) return new TextDecoder().decode(data);
      const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      return new TextDecoder().decode(out);
    }
    p += 46 + nlen + elen + clen;
  }
  return null;
}
export async function docxToLines(buf) {
  const xml = await unzipText(buf, 'word/document.xml');
  if (!xml) throw new Error('لم يتم العثور على محتوى في ملف Word');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const kids = el => [...el.children];
  const txt = el => [...el.getElementsByTagName('*')].filter(e => e.localName === 't' || e.localName === 'tab').map(e => e.localName === 'tab' ? '\t' : e.textContent).join('');
  const body = [...doc.getElementsByTagName('*')].find(e => e.localName === 'body');
  const lines = [];
  for (const el of kids(body)) {
    if (el.localName === 'p') { const t = txt(el).trim(); if (t) lines.push(...textToLines(t)); }
    if (el.localName === 'tbl') for (const tr of kids(el).filter(e => e.localName === 'tr')) {
      const cells = kids(tr).filter(e => e.localName === 'tc').map(tc => kids(tc).filter(e => e.localName === 'p').map(txt).join(' ').trim());
      const cl = cells.filter(Boolean); if (cl.length) lines.push({ page: 1, rtl: ARX.test(cl.join('')), size: 10, cells: cl, text: cl.join('   ') });
    }
  }
  return lines;
}

// ===== تجهيز الصور للقراءة =====
export function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('تعذر فتح الصورة')); i.src = src; });
}
// تدوير + تكبير/تصغير + تحسين (رمادي، تباين، إزالة الظلال)
export function prepareCanvas(img, rot = 0, enhance = true, target = 2000) {
  const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
  const s = Math.min(3, target / Math.max(w0, h0));
  const sw = Math.round(w0 * s), sh = Math.round(h0 * s);
  const swap = rot % 180 !== 0;
  const c = document.createElement('canvas'); c.width = swap ? sh : sw; c.height = swap ? sw : sh;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180); x.drawImage(img, -sw / 2, -sh / 2, sw, sh); x.setTransform(1, 0, 0, 1, 0, 0);
  if (enhance) enhanceCanvas(c);
  return c;
}
function enhanceCanvas(c) {
  const x = c.getContext('2d', { willReadFrequently: true });
  const W = c.width, H = c.height, im = x.getImageData(0, 0, W, H), d = im.data;
  const g = new Uint8ClampedArray(W * H);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  // تقدير الخلفية (إضاءة غير متساوية/ظلال) على شبكة صغيرة ثم تطبيعها
  const B = 32, gw = Math.ceil(W / B), gh = Math.ceil(H / B), bg = new Float32Array(gw * gh);
  for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
    let mx = 0; const hist = new Uint32Array(256); let n = 0;
    for (let y = by * B; y < Math.min(H, by * B + B); y += 2) for (let xx = bx * B; xx < Math.min(W, bx * B + B); xx += 2) { hist[g[y * W + xx]]++; n++; }
    let acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.1) { mx = v; break; } }
    bg[by * gw + bx] = Math.max(mx, 60);
  }
  // تنعيم الخلفية
  const bg2 = new Float32Array(bg.length);
  for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
    let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = by + dy, xx = bx + dx; if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) { s += bg[yy * gw + xx]; n++; } }
    bg2[by * gw + bx] = s / n;
  }
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
    const j = y * W + xx; const b = bg2[Math.min(gh - 1, (y / B) | 0) * gw + Math.min(gw - 1, (xx / B) | 0)];
    let v = g[j] / b * 255; v = (v - 40) * 1.35; v = v > 255 ? 255 : v < 0 ? 0 : v;
    d[j * 4] = d[j * 4 + 1] = d[j * 4 + 2] = v;
  }
  x.putImageData(im, 0, 0);
}

// ===== القارئ المدمج (Tesseract — مجاني، يُحمَّل من الإنترنت أول مرة فقط) =====
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let tWorker = null, tProgress = null;
async function tesseract() {
  if (!window.Tesseract) await new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = TESS; s.onload = res;
    s.onerror = () => rej(new Error('تعذر تحميل محرك القراءة. يحتاج اتصالاً بالإنترنت في أول استخدام فقط.'));
    document.head.appendChild(s);
  });
  if (!tWorker) {
    tWorker = await window.Tesseract.createWorker(['ara', 'eng'], 1, { logger: m => tProgress && tProgress(m) });
    await tWorker.setParameters({ preserve_interword_spaces: '1' });
  }
  return tWorker;
}
export async function ocrCanvases(canvases, onProgress, pageNums = null) {
  const lines = []; let conf = 0;
  for (let i = 0; i < canvases.length; i++) {
    tProgress = m => onProgress && onProgress({ page: i + 1, pages: canvases.length, status: m.status, p: m.progress || 0 });
    const w = await tesseract();
    onProgress && onProgress({ page: i + 1, pages: canvases.length, status: 'recognizing text', p: 0 });
    const { data } = await w.recognize(canvases[i]);
    conf += data.confidence || 0;
    const items = [];
    for (const ln of (data.lines || [])) for (const wd of (ln.words || [])) {
      const t = (wd.text || '').trim(); if (!t || (wd.confidence ?? 100) < 25) continue;
      const b = wd.bbox; items.push({ s: fixOcr(t), x: b.x0, y: (ln.bbox.y0 + ln.bbox.y1) / 2, h: Math.max(8, ln.bbox.y1 - ln.bbox.y0), w: b.x1 - b.x0, rtl: ARX.test(t), word: true });
    }
    const pn = pageNums ? pageNums[i] : i + 1;
    if (!items.length && data.text) lines.push(...textToLines(data.text, pn));
    else lines.push(...groupItems(items, pn, false));
  }
  tProgress = null;
  return { lines, confidence: canvases.length ? Math.round(conf / canvases.length) : 0 };
}
// تصحيح أخطاء القراءة الشائعة داخل الأرقام
function fixOcr(t) {
  t = normDigits(t).normalize('NFKC');
  if (/^[\dOoIlSB.,:%\-]+$/.test(t) && /\d/.test(t)) t = t.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  return t;
}

// ===== القارئ الذكي (خط اليد) — Claude API بمفتاح المستخدم =====
const AI_PROMPT = `You are reading a commercial document (quotation, invoice, price list, delivery note, or a handwritten order) that may be in Arabic and/or English and may be printed, scanned, photographed or handwritten.
Return ONLY one JSON object, no markdown, with this exact schema:
{"doc_type":"","company":"issuer/sender name","company_phone":"","company_email":"","vat_no":"","cr_no":"","doc_no":"","date":"YYYY-MM-DD or empty","to":"recipient/customer name","to_phone":"","currency":"OMR|USD|AED|EUR|SAR|other","items":[{"desc":"","qty":0,"unit":"","unit_price":0,"total":null}],"subtotal":null,"discount":null,"vat_percent":null,"vat":null,"grand_total":null,"lines":["full transcription, one string per line, table cells separated by ' | '"]}
Rules: copy every number exactly as written in the document (do NOT fix wrong arithmetic — it is verified separately). Use Western digits. Use null for missing numbers and "" for missing text. Keep item descriptions in their original language. Unreadable words: write [?].`;
export async function aiRead({ images = [], text = '', key, model }) {
  if (!key) throw new Error('أدخل مفتاح القارئ الذكي في الإعدادات ← القارئ');
  const content = images.map(d => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: d.split(',')[1] } }));
  content.push({ type: 'text', text: AI_PROMPT + (text ? '\n\nDocument text:\n' + text : '') });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: model || 'claude-sonnet-5-5', max_tokens: 8000, messages: [{ role: 'user', content }] })
  });
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error('القارئ الذكي: ' + (e.error?.message || 'HTTP ' + r.status)); }
  const j = await r.json();
  const out = (j.content || []).map(c => c.text || '').join('');
  const m = out.match(/\{[\s\S]*\}/); if (!m) throw new Error('القارئ الذكي لم يُرجع بيانات مفهومة');
  return fromAI(JSON.parse(m[0]));
}
// القارئ الذكي بدون مفتاح: داخل Claude يُستخدم حساب المستخدم في Claude مباشرة
const dataUrlToBlob = d => { const [h, b] = d.split(','); const bin = atob(b); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: (h.match(/data:([^;]+)/) || [])[1] || 'image/jpeg' }); };
const CLAUDE_ERR = {
  not_granted: 'لم يتم السماح للتطبيق باستخدام Claude — اضغط "سماح" عند ظهور الطلب ثم أعد المحاولة',
  sampling_disabled: 'Claude غير متاح لهذا الحساب', rate_limited: 'تم الوصول للحد المسموح مؤقتاً — حاول بعد قليل',
  session_expired: 'انتهت الجلسة — سجّل الدخول في Claude من جديد', image_rejected: 'الصورة غير مقبولة (الحجم أو النوع) — جرّب صورة أخرى',
  refused: 'تعذرت قراءة هذا المستند', invalid_json: 'لم تُفهم نتيجة القراءة — اضغط إعادة القراءة', prompt_too_large: 'المستند كبير جداً — اقرأه على أجزاء',
  images_unavailable: 'قراءة الصور غير متاحة في هذا العرض', cancelled: 'أُلغيت القراءة',
};
export async function aiReadClaude(sample, { images = [], text = '', maxCount = 20, onPart }) {
  const blobs = images.map(i => typeof i === 'string' ? dataUrlToBlob(i) : i);
  const parts = []; for (let i = 0; i < Math.max(1, blobs.length); i += maxCount) parts.push(blobs.slice(i, i + maxCount));
  const outs = [];
  for (let i = 0; i < parts.length; i++) {
    onPart && onPart(i + 1, parts.length);
    const note = parts.length > 1 ? `\n\nThese images are pages ${i * maxCount + 1}-${i * maxCount + parts[i].length} of ${blobs.length} of the same document.` : '';
    try {
      const a = await sample.json(AI_PROMPT + note + (text ? '\n\nDocument text:\n' + text.slice(0, 60000) : ''), parts[i].length ? { images: parts[i] } : {});
      outs.push(fromAI(a));
    } catch (e) { throw new Error('القارئ الذكي: ' + (CLAUDE_ERR[e?.code] || e?.message || 'تعذرت القراءة — حاول مرة أخرى')); }
  }
  if (outs.length === 1) return outs[0];
  const r = outs[0]; // دمج الأجزاء: البنود والنص من كل الأجزاء، والمجاميع من آخر جزء فيه مجاميع
  for (const o of outs.slice(1)) { r.rows.push(...o.rows); r.lines.push(...o.lines.map(l => ({ ...l, page: l.page + r.lines.length }))); if (Object.keys(o.totals).length) r.totals = { ...r.totals, ...o.totals }; }
  return r;
}
function fromAI(a) {
  const n = v => v == null || v === '' ? null : (isFinite(+normDigits(String(v)).replace(/,/g, '')) ? +normDigits(String(v)).replace(/,/g, '') : null);
  const rows = (a.items || []).filter(i => i && (i.desc || i.unit_price)).map(i => {
    const qty = n(i.qty) ?? 1, price = n(i.unit_price) ?? 0, total = n(i.total);
    return { desc: String(i.desc || '').trim(), qty, price, stated: total, unit: i.unit || '', status: total == null ? 'calc' : 'ai' };
  });
  const totals = {}; if (n(a.subtotal) != null) totals.sub = n(a.subtotal); if (n(a.discount) != null) totals.disc = n(a.discount);
  if (n(a.vat) != null) totals.vat = n(a.vat); if (n(a.vat_percent) != null) totals.vatPct = n(a.vat_percent); if (n(a.grand_total) != null) totals.grand = n(a.grand_total);
  const cur = /^(OMR|USD|AED|EUR|SAR)$/i.test(a.currency || '') ? a.currency.toUpperCase() : '';
  const meta = { company: a.company || '', phone: a.company_phone || '', email: a.company_email || '', vatNo: a.vat_no || '', crNo: a.cr_no || '', docNo: a.doc_no || '', date: /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : '', to: a.to || '', toPhone: a.to_phone || '', currency: cur, type: a.doc_type || '' };
  return { rows, totals, meta, lines: textToLines((a.lines || []).join('\n')) };
}

// ===== تحليل البنود والمجاميع =====
const NUMRX = /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g;
const toNum = s => parseFloat(String(s).replace(/,/g, ''));
const CURRX = /\b(omr|r\.?o\.?|ro|usd|aed|sar|eur|qty|nos?|pcs?|ea)\b|ر\.?\s?ع\.?|ريال|دولار|درهم|\$|€/gi;
const UNITS = /\b(pcs?|nos?|ea|each|set|sets|unit|units|lot|mtr|meter|kg|ltr|roll|box)\b|حبة|حبه|قطعة|قطعه|وحدة|طقم|متر|كيلو|لتر|كرتون|لفة/i;
const TOTALS = [
  ['grand', /grand\s*total|net\s*total|total\s*amount|amount\s*due|total\s*payable|الإجمالي\s*النهائي|الاجمالي\s*النهائي|الإجمالي\s*الكلي|الاجمالي\s*الكلي|المبلغ\s*الإجمالي|المبلغ\s*الاجمالي|الصافي|المستحق/i],
  ['vat', /\bvat\b|\btax\b|ضريبة|الضريبة/i],
  ['disc', /discount|خصم|الخصم/i],
  ['sub', /sub\s*-?\s*total|\btotal\b|المجموع|الإجمالي|الاجمالي/i],
];
const META_SKIP = /(date|التاريخ|tel|phone|هاتف|جوال|fax|p\.?o\.?\s*box|ص\.?ب|vat\s*(no|reg|in)|الرقم الضريبي|c\.?r\.?\s*no|السجل|quotation\s*no|invoice\s*no|ref|رقم العرض|رقم الفاتورة|page|صفحة)/i;
const isNumCell = c => { const t = normDigits(c).replace(CURRX, '').replace(/[%\s]/g, ''); return t.length > 0 && /^-?[\d,]*\.?\d+$/.test(t); };
const letters = s => (String(s).match(/[A-Za-z\u0600-\u06FF]/g) || []).length;

export function parseLines(lines) {
  const rows = [], totals = {};
  for (const ln of lines) {
    const cells = ln.cells.map(c => normDigits(c));
    const full = cells.join(' ');
    const tk = TOTALS.find(([, rx]) => rx.test(full));
    const nums = (full.replace(/(\d)\s*%/g, '$1%').match(/-?\d{1,3}(?:,\d{3})+(?:\.\d+)?%?|-?\d+(?:\.\d+)?%?/g) || []);
    const amounts = nums.filter(n => !n.endsWith('%')).map(toNum).filter(v => !isNaN(v));
    if (tk && amounts.length && letters(full.replace(NUMRX, '')) < 40) {
      const key = tk[0];
      if (totals[key] == null) totals[key] = Math.max(...amounts);
      const pct = nums.find(n => n.endsWith('%'));
      if (key === 'vat' && pct) totals.vatPct = toNum(pct);
      continue;
    }
    if (META_SKIP.test(full) && cells.length < 3) continue;
    const textCells = cells.filter(c => !isNumCell(c) && letters(c) >= 2);
    if (!textCells.length) continue;
    const descIdx = cells.findIndex(c => textCells.includes(c));
    const clean = c => toNum(c.replace(CURRX, '').replace(/[%\s]/g, ''));
    const after = cells.slice(descIdx + 1).filter(isNumCell).map(clean);
    const allNums = cells.filter(isNumCell).map(clean);
    if (!allNums.length) continue;
    let q, p, t = null, status, found = null;
    const pool = after.length >= 2 ? after : allNums;
    for (let i = 0; i < pool.length && !found; i++) for (let j = 0; j < pool.length && !found; j++) for (let k = 0; k < pool.length && !found; k++) {
      if (i === j || j === k || i === k) continue;
      const a = pool[i], b = pool[j], c = pool[k];
      if (a > 0 && b > 0 && c > 0 && Math.abs(a * b - c) <= Math.max(0.011, c * 0.002) && Number.isInteger(a) && k > Math.max(i, j)) found = [a, b, c];
    }
    if (found) { [q, p, t] = found; status = 'ok'; }
    else if (pool.length >= 3) { q = pool[pool.length - 3]; p = pool[pool.length - 2]; t = pool[pool.length - 1]; status = 'diff'; }
    else if (pool.length === 2) { q = pool[0]; p = pool[1]; status = 'calc'; }
    else if (Number.isInteger(pool[0]) && pool[0] > 0 && pool[0] < 1000 && !/[.,]\d/.test(full)) { q = pool[0]; p = 0; status = 'qty'; } // طلب عميل: كمية فقط
    else { q = 1; p = pool[0]; status = 'check'; }
    const desc = textCells.join(' — ').replace(UNITS, '').replace(/\s{2,}/g, ' ').replace(/^[\s—-]+|[\s—-]+$/g, '').trim();
    const um = full.match(UNITS);
    rows.push({ desc: desc || textCells[0], qty: q, price: p, stated: t, unit: um ? um[0] : '', status, page: ln.page });
  }
  return { rows, totals };
}

// ===== التسجيل التلقائي لبيانات المستند =====
const MONTHS_EN = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MONTHS_AR = { يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12 };
function toISO(y, m, d) {
  y = +y; m = +m; d = +d; if (y < 100) y += 2000;
  if (m > 12 && d <= 12) [m, d] = [d, m];
  if (!(y > 1990 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function findDate(s) {
  let m;
  if ((m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return toISO(m[1], m[2], m[3]);
  if ((m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) return toISO(m[3], m[2], m[1]);
  if ((m = s.match(/(\d{1,2})[\s-]*([A-Za-z]{3})[A-Za-z]*[\s,-]*(\d{4})/)) && MONTHS_EN[m[2].toLowerCase()]) return toISO(m[3], MONTHS_EN[m[2].toLowerCase()], m[1]);
  if ((m = s.match(/([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})/)) && MONTHS_EN[m[1].toLowerCase()]) return toISO(m[3], MONTHS_EN[m[1].toLowerCase()], m[2]);
  for (const [k, v] of Object.entries(MONTHS_AR)) { const r = new RegExp(`(\\d{1,2})\\s*${k}\\s*(\\d{4})`); if ((m = s.match(r))) return toISO(m[2], v, m[1]); }
  return '';
}
export function extractMeta(lines) {
  const all = lines.map(l => normDigits(l.cells.join('  ')));
  const text = all.join('\n');
  const meta = { company: '', phone: '', email: '', vatNo: '', crNo: '', docNo: '', date: '', to: '', toPhone: '', currency: '' };
  const dl = all.find(l => /date|التاريخ|تاريخ/i.test(l) && findDate(l)) || all.find(l => findDate(l));
  if (dl) meta.date = findDate(dl);
  let m;
  if ((m = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/))) meta.email = m[0];
  if ((m = text.match(/\bOM\d{10}\b/i)) || (m = text.match(/(?:vat\s*(?:in|no\.?|reg(?:istration)?(?:\s*no\.?)?)|الرقم الضريبي|الرقم الضريبى)\s*[:#.]?\s*([A-Z]{0,3}\d[\d\s]{5,})/i))) meta.vatNo = (m[1] || m[0]).replace(/\s/g, '');
  if ((m = text.match(/(?:c\.?\s?r\.?(?:\s*no\.?)?|س\.?\s?ت\.?|السجل التجاري(?:\s*رقم)?)\s*[:#.]?\s*(\d{4,})/i))) meta.crNo = m[1];
  if ((m = text.match(/(?:quotation|quote|invoice|proforma|ref(?:erence)?|q\.?\s?no|doc(?:ument)?)\s*(?:no\.?|number|#)?\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-\/]{1,})/i)) && /\d/.test(m[1])) meta.docNo = m[1];
  else if ((m = text.match(/(?:عرض\s*سعر|فاتورة|رقم\s*العرض|رقم\s*الفاتورة|المرجع)\s*(?:رقم)?\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-\/]*)/i)) && /\d/.test(m[1])) meta.docNo = m[1];
  const phones = text.match(/(?:\+?968[ -]?)?\b[279]\d{3}[ -]?\d{4}\b|\+\d[\d -]{7,}\d/g) || [];
  const toIdx = all.findIndex(l => /\b(to|m\/s|messrs|attn|attention|customer|client)\b\s*[:.]|السادة|السيد|إلى\s*[:]|الى\s*[:]|العميل\s*[:]|لعناية/i.test(l));
  if (toIdx >= 0) {
    const l = all[toIdx].replace(/.*?(?:\b(?:to|m\/s|messrs|attn|attention|customer|client)\b\s*[:.]|السادة\s*[:/]?|السيد\s*[:/]?|إلى\s*:|الى\s*:|العميل\s*:|لعناية\s*:?)/i, '').replace(/المحترمين|المحترم|dear\s+sir/gi, '').trim();
    meta.to = l.split(/\s{2,}|\|/)[0].trim().slice(0, 80) || (all[toIdx + 1] || '').split(/\s{2,}/)[0].trim();
    const tp = (all.slice(toIdx, toIdx + 3).join(' ').match(/(?:\+?968[ -]?)?\b[279]\d{3}[ -]?\d{4}\b/) || [])[0];
    if (tp) meta.toPhone = tp;
  }
  meta.phone = phones.find(p => p !== meta.toPhone) || '';
  // اسم الشركة المُصدِرة: سطر في أعلى المستند يحتوي كلمات شركة، أو أكبر خط
  const top = lines.filter(l => l.page === 1).slice(0, 8);
  const co = top.find(l => /\b(llc|l\.l\.c|co\.|company|trading|est\.?|enterprises?|establishment|group|industries|factory|ltd|spc|saog|saoc)\b|شركة|مؤسسة|مصنع|مجموعة|للتجارة/i.test(l.text) && !/\b(to|m\/s|messrs)\b|السادة|إلى/i.test(l.text));
  const big = top.slice().sort((a, b) => b.size - a.size)[0];
  meta.company = ((co || big)?.cells[0] || '').replace(/^\s*(طلب\s*(تسعير\s*)?(من)?|عرض\s*(سعر\s*)?من|من\s*:|from\s*:?|rfq\s*(from)?)\s*/i, '').trim().slice(0, 80);
  if (/\b(OMR|R\.?O\.?)\b|ر\.?\s?ع|ريال\s*عماني|بيسة|baisa/i.test(text)) meta.currency = 'OMR';
  else if (/\bUSD\b|US\s?\$|\$|dollar|دولار/i.test(text)) meta.currency = 'USD';
  else if (/\bAED\b|dirham|درهم/i.test(text)) meta.currency = 'AED';
  else if (/\bEUR\b|€|euro|يورو/i.test(text)) meta.currency = 'EUR';
  else if (/\bSAR\b|ريال\s*سعودي/i.test(text)) meta.currency = 'SAR';
  return meta;
}

// ===== النص المنسق القابل للقراءة =====
export function readableHtml(lines, esc) {
  if (!lines.length) return '';
  const sizes = lines.map(l => l.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 10;
  let html = '', page = 0, i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.page !== page) { if (page) html += `<div class="pg">— صفحة ${l.page} —</div>`; page = l.page; }
    if (l.cells.length >= 3) {
      let j = i; const block = [];
      while (j < lines.length && lines[j].cells.length >= 3 && lines[j].page === page) block.push(lines[j++]);
      if (block.length >= 2) {
        const dir = block[0].rtl ? 'rtl' : 'ltr';
        html += `<div class="tw" style="margin:8px 0"><table class="t" dir="${dir}">` + block.map((b, bi) => {
          const tag = bi === 0 ? 'th' : 'td';
          return '<tr>' + b.cells.map(c => `<${tag} style="text-align:${dir === 'rtl' ? 'right' : 'left'}">${esc(c)}</${tag}>`).join('') + '</tr>';
        }).join('') + '</table></div>';
        i = j; continue;
      }
    }
    const t = esc(l.cells.join('   '));
    const isTot = TOTALS.some(([, rx]) => rx.test(l.text)) && /\d/.test(l.text);
    const dir = l.rtl ? 'rtl' : 'ltr';
    if (l.size > body * 1.25) html += `<h4 dir="${dir}">${t}</h4>`;
    else html += `<p dir="${dir}">${isTot ? `<span class="tot">${t}</span>` : t}</p>`;
    i++;
  }
  return html;
}
