// استيراد ملفات PDF: عرض الأصل، استخراج النص وتنسيقه، وتحليل البنود ومراجعة العمليات الحسابية
let pdfjs = null;
const BASE = new URL('./lib/', import.meta.url).href;
async function lib() {
  if (!pdfjs) {
    pdfjs = await import('./lib/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
  }
  return pdfjs;
}
export async function openPdf(buf) {
  const p = await lib();
  return p.getDocument({ data: new Uint8Array(buf), standardFontDataUrl: BASE + 'standard_fonts/', isEvalSupported: false }).promise;
}
export async function renderPages(pdf, container, scale = 1) {
  container.innerHTML = '';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = container.clientWidth || 360;
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const s = (width / v1.width) * scale * dpr;
    const vp = page.getViewport({ scale: s });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    c.style.width = (vp.width / dpr) + 'px';
    container.appendChild(c);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
}

const ARX = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
export const normDigits = s => String(s ?? '')
  .replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 1632)
  .replace(/[\u06F0-\u06F9]/g, d => d.charCodeAt(0) - 1776)
  .replace(/\u066B/g, '.').replace(/\u066C/g, ',');

// استخراج الأسطر مرتبة (يدعم العربي من اليمين لليسار)
export async function extractLines(pdf) {
  const lines = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({
      s: i.str.normalize('NFKC'), x: i.transform[4], y: i.transform[5],
      h: Math.abs(i.transform[3]) || i.height || 10, w: i.width || 0, rtl: i.dir === 'rtl' || ARX.test(i.str)
    }));
    items.sort((a, b) => b.y - a.y);
    const groups = [];
    for (const it of items) {
      const g = groups.find(g => Math.abs(g.y - it.y) <= Math.max(2, Math.min(g.h, it.h) * 0.45));
      if (g) { g.items.push(it); g.h = Math.max(g.h, it.h); } else groups.push({ y: it.y, h: it.h, items: [it] });
    }
    groups.sort((a, b) => b.y - a.y);
    for (const g of groups) {
      const rtl = g.items.filter(i => i.rtl).length * 2 >= g.items.length && g.items.some(i => i.rtl);
      g.items.sort((a, b) => rtl ? (b.x + b.w) - (a.x + a.w) : a.x - b.x);
      const cells = []; let cur = null, prev = null;
      for (const it of g.items) {
        const gap = prev ? (rtl ? prev.x - (it.x + it.w) : it.x - (prev.x + prev.w)) : 0;
        if (!cur || gap > g.h * 1.3) { cur = { t: it.s.trim(), x: it.x }; cells.push(cur); }
        else cur.t += (gap > g.h * 0.12 ? ' ' : '') + it.s.trim();
        prev = it;
      }
      const clean = cells.map(c => c.t.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (clean.length) lines.push({ page: p, rtl, size: g.h, cells: clean, text: clean.join('   ') });
    }
  }
  return lines;
}

const NUMRX = /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g;
const toNum = s => parseFloat(String(s).replace(/,/g, ''));
const CURRX = /\b(omr|r\.?o\.?|ro|usd|aed|sar|eur|qty|nos?|pcs?|ea)\b|ر\.?\s?ع\.?|ريال|دولار|درهم|\$|€/gi;
const UNITS = /\b(pcs?|nos?|ea|each|set|sets|unit|units|lot|m|mtr|meter|kg|ltr|roll|box)\b|حبة|حبه|قطعة|قطعه|وحدة|طقم|متر|كيلو|لتر|كرتون|لفة/i;
const TOTALS = [
  ['grand', /grand\s*total|net\s*total|total\s*amount|amount\s*due|total\s*payable|الإجمالي\s*النهائي|الاجمالي\s*النهائي|الإجمالي\s*الكلي|الاجمالي\s*الكلي|المبلغ\s*الإجمالي|المبلغ\s*الاجمالي|الصافي|المستحق/i],
  ['vat', /\bvat\b|\btax\b|ضريبة|الضريبة/i],
  ['disc', /discount|خصم|الخصم/i],
  ['sub', /sub\s*-?\s*total|\btotal\b|المجموع|الإجمالي|الاجمالي/i],
];
const isNumCell = c => { const t = normDigits(c).replace(CURRX, '').replace(/[%\s]/g, ''); return t.length > 0 && /^-?[\d,]*\.?\d+$/.test(t); };
const letters = s => (String(s).match(/[A-Za-z\u0600-\u06FF]/g) || []).length;

// تحليل البنود والمجاميع من الأسطر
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
    // البند: نص وصفي + أرقام
    const textCells = cells.filter(c => !isNumCell(c) && letters(c) >= 2);
    if (!textCells.length) continue;
    const descIdx = cells.findIndex(c => textCells.includes(c));
    const after = cells.slice(descIdx + 1).filter(isNumCell).map(c => toNum(c.replace(CURRX, '').replace(/[%\s]/g, '')));
    const allNums = cells.filter(isNumCell).map(c => toNum(c.replace(CURRX, '').replace(/[%\s]/g, '')));
    if (!allNums.length) continue;
    let q, p, t = null, status;
    // البحث عن ثلاثية (كمية × سعر = إجمالي)
    let found = null;
    const pool = after.length >= 2 ? after : allNums;
    for (let i = 0; i < pool.length && !found; i++) for (let j = 0; j < pool.length && !found; j++) for (let k = 0; k < pool.length && !found; k++) {
      if (i === j || j === k || i === k) continue;
      const a = pool[i], b = pool[j], c = pool[k];
      if (a > 0 && b > 0 && c > 0 && Math.abs(a * b - c) <= Math.max(0.011, c * 0.002) && Number.isInteger(a) && k > Math.max(i, j)) found = [a, b, c];
    }
    if (found) { [q, p, t] = found; status = 'ok'; }
    else if (pool.length >= 3) { q = pool[pool.length - 3]; p = pool[pool.length - 2]; t = pool[pool.length - 1]; status = 'diff'; }
    else if (pool.length === 2) { q = pool[0]; p = pool[1]; status = 'calc'; }
    else { q = 1; p = pool[0]; status = 'check'; }
    const desc = textCells.join(' — ').replace(UNITS, '').replace(/\s{2,}/g, ' ').trim();
    const um = full.match(UNITS);
    rows.push({ desc: desc || textCells[0], qty: q, price: p, stated: t, unit: um ? um[0] : '', status, page: ln.page });
  }
  return { rows, totals };
}

// النص المنسق القابل للقراءة
export function readableHtml(lines, esc) {
  if (!lines.length) return '';
  const sizes = lines.map(l => l.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 10;
  let html = '', page = 0, i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.page !== page) { if (page) html += `<div class="pg">— صفحة ${l.page} —</div>`; page = l.page; }
    // كتلة جدولية: أسطر متتالية بثلاث خلايا أو أكثر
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
