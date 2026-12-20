// محرك إنشاء ملفات PDF — يرسم الصفحات على Canvas (يدعم العربية بالكامل) ثم يحفظها كملف PDF مباشرة بدون إنترنت
const W = 1240, H = 1754, M = 64, FOOT = 96;
const FONT = '"Segoe UI", Tahoma, "Noto Sans Arabic", "Noto Naskh Arabic", "Geeza Pro", "DejaVu Sans", Arial, sans-serif';
const AR = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

function setFont(x, size, bold) { x.font = `${bold ? 700 : 400} ${size}px ${FONT}`; }
function text(x, s, px, py, o = {}) {
  s = String(s ?? '');
  setFont(x, o.size || 22, o.bold);
  x.fillStyle = o.color || '#1b2330';
  x.textAlign = o.align || 'right';
  x.direction = AR.test(s) ? 'rtl' : 'ltr';
  // عزل الأرقام والنِّسب داخل النص العربي حتى تظهر "5%" وليس "%5"
  if (x.direction === 'rtl') s = s.replace(/\d[\d.,]*\s?%/g, m => '\u2066' + m + '\u2069');
  x.textBaseline = 'alphabetic';
  x.fillText(s, px, py);
}
function wrap(x, s, maxW, size, bold) {
  setFont(x, size, bold);
  const out = [];
  for (const para of String(s ?? '').split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (!line || x.measureText(t).width <= maxW) line = t;
      else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out.length ? out : [''];
}
function rrect(x, a, b, w, h, r) {
  x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
  x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}
function loadImg(src) {
  return new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}
function tint(hex, a) { // يمزج اللون مع الأبيض
  const n = parseInt(hex.replace('#', ''), 16); const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const m = v => Math.round(v + (255 - v) * a);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

/**
 * doc = { company, accent, title:{ar,en}, number, right:{title,rows}, left:{title,rows},
 *         columns:[{ar,en,w|flex,get(row,i),sub?(row),color?(row)}], rows, totals:[[label,value,strong]],
 *         totalsNote, blocks:[{title,lines:[[label,value]]}], signature }
 */
export async function renderDoc(doc) {
  const C = doc.company || {};
  const accent = doc.accent || '#0f3b66';
  const gold = '#b8892f';
  const logo = await loadImg(C.logo);
  const stamp = await loadImg(C.stamp);
  const pages = [];
  let x, y;

  function newCanvas() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    pages.push(c); return ctx;
  }
  function fullHeader() {
    x = newCanvas();
    x.fillStyle = accent; x.fillRect(0, 0, W, 14);
    x.fillStyle = gold; x.fillRect(0, 14, W, 4);
    let top = 46;
    let logoBottom = top;
    if (logo) {
      const mh = 120, mw = 260; const s = Math.min(mh / logo.height, mw / logo.width);
      const lw = logo.width * s, lh = logo.height * s;
      x.drawImage(logo, (W - lw) / 2, top, lw, lh); logoBottom = top + lh;
    }
    const colW = logo ? (W - 2 * M - 300) / 2 : (W - 2 * M) / 2 - 10;
    const rightLines = [[C.nameAr, 34, true], [C.address, 19], [C.crNo && 'س.ت: ' + C.crNo, 19], [C.vatNo && 'الرقم الضريبي: ' + C.vatNo, 19]].filter(l => l[0]);
    const leftLines = [[C.nameEn, 30, true], [C.phone && 'Tel: ' + C.phone, 19], [C.email, 19], [C.website, 19]].filter(l => l[0]);
    let ry = top + 30, ly = top + 30;
    for (const [s, sz, b] of rightLines) for (const ln of wrap(x, s, colW, sz, b)) { text(x, ln, W - M, ry, { size: sz, bold: b, color: b ? accent : '#4a5568' }); ry += sz + 12; }
    for (const [s, sz, b] of leftLines) for (const ln of wrap(x, s, colW, sz, b)) { text(x, ln, M, ly, { size: sz, bold: b, color: b ? accent : '#4a5568', align: 'left' }); ly += sz + 12; }
    y = Math.max(ry, ly, logoBottom + 20) + 6;
    x.strokeStyle = gold; x.lineWidth = 2; x.beginPath(); x.moveTo(M, y); x.lineTo(W - M, y); x.stroke();
    y += 24;
  }
  function smallHeader() {
    x = newCanvas();
    x.fillStyle = accent; x.fillRect(0, 0, W, 10);
    text(x, C.nameAr || C.nameEn || '', W - M, 58, { size: 24, bold: true, color: accent });
    text(x, `${doc.title.ar} ${doc.number ? '— ' + doc.number : ''}`, M, 58, { size: 20, color: '#4a5568', align: 'left' });
    x.strokeStyle = '#dfe4ec'; x.lineWidth = 2; x.beginPath(); x.moveTo(M, 78); x.lineTo(W - M, 78); x.stroke();
    y = 104;
  }
  const room = h => y + h <= H - FOOT;

  // ===== الصفحة الأولى =====
  fullHeader();
  rrect(x, M, y, W - 2 * M, 58, 12); x.fillStyle = accent; x.fill();
  text(x, `${doc.title.ar}   ·   ${doc.title.en}`, W / 2, y + 40, { size: 32, bold: true, color: '#fff', align: 'center' });
  y += 58 + 18;

  // صناديق المعلومات
  const gap = 22, bw = (W - 2 * M - gap) / 2;
  function boxLines(box) {
    const out = [];
    for (const [lab, val] of box.rows) {
      setFont(x, 18, false); const lw = x.measureText(lab + ':').width + 12;
      const vl = wrap(x, val, bw - 32 - lw, 21, true);
      out.push({ lab, lw, vl });
    }
    return out;
  }
  const R = boxLines(doc.right), L = boxLines(doc.left);
  const bh = b => 58 + b.reduce((s, r) => s + r.vl.length * 32 + 6, 0) + 8;
  const boxH = Math.max(bh(R), bh(L), 120);
  function drawBox(bx, box, lines) {
    rrect(x, bx, y, bw, boxH, 14); x.fillStyle = '#f7f9fc'; x.fill(); x.strokeStyle = '#dfe4ec'; x.lineWidth = 2; x.stroke();
    x.save(); rrect(x, bx, y, bw, 46, 14); x.clip(); x.fillStyle = tint(accent, 0.86); x.fillRect(bx, y, bw, 46); x.restore();
    text(x, box.title, bx + bw - 16, y + 31, { size: 20, bold: true, color: accent });
    let yy = y + 46 + 32;
    for (const r of lines) {
      text(x, r.lab + ':', bx + bw - 16, yy, { size: 18, color: '#6a7486' });
      r.vl.forEach((v, i) => text(x, v, bx + bw - 16 - r.lw, yy + i * 32, { size: 21, bold: true }));
      yy += r.vl.length * 32 + 6;
    }
  }
  drawBox(W - M - bw, doc.right, R);
  drawBox(M, doc.left, L);
  y += boxH + 18;

  // ===== الجدول =====
  const cols = doc.columns;
  const fixed = cols.reduce((s, c) => s + (c.flex ? 0 : c.w), 0);
  const flexW = (W - 2 * M) - fixed;
  let cx = W - M;
  for (const c of cols) { c._w = c.flex ? flexW : c.w; c._x = cx - c._w; cx -= c._w; }
  const tableHead = () => {
    x.fillStyle = accent; x.fillRect(M, y, W - 2 * M, 64);
    for (const c of cols) {
      text(x, c.ar, c._x + c._w / 2, y + 28, { size: 19, bold: true, color: '#fff', align: 'center' });
      text(x, c.en, c._x + c._w / 2, y + 52, { size: 15, color: '#d9e3f0', align: 'center' });
    }
    y += 64;
  };
  tableHead();
  doc.rows.forEach((row, i) => {
    const cells = cols.map(c => {
      const main = wrap(x, c.get(row, i), c._w - 24, 20, !!c.flex);
      const sub = c.sub && c.sub(row) ? wrap(x, c.sub(row), c._w - 24, 17, false) : [];
      return { main, sub };
    });
    const lines = Math.max(...cells.map(c => c.main.length + c.sub.length));
    const rh = Math.max(50, lines * 29 + 20);
    if (!room(rh)) { smallHeader(); tableHead(); }
    x.fillStyle = i % 2 ? '#f6f8fb' : '#ffffff'; x.fillRect(M, y, W - 2 * M, rh);
    cols.forEach((c, ci) => {
      const { main, sub } = cells[ci];
      const al = c.flex ? 'right' : 'center';
      const px = c.flex ? c._x + c._w - 12 : c._x + c._w / 2;
      let yy = y + 33;
      main.forEach(t => { text(x, t, px, yy, { size: 20, bold: !!c.flex, align: al, color: c.color ? c.color(row) : '#1b2330' }); yy += 30; });
      sub.forEach(t => { text(x, t, px, yy - 2, { size: 17, align: al, color: '#6a7486' }); yy += 30; });
      x.strokeStyle = '#e3e7ee'; x.lineWidth = 1; x.beginPath(); x.moveTo(c._x, y); x.lineTo(c._x, y + rh); x.stroke();
    });
    x.strokeStyle = '#e3e7ee'; x.beginPath(); x.moveTo(M, y + rh); x.lineTo(W - M, y + rh); x.moveTo(W - M, y); x.lineTo(W - M, y + rh); x.stroke();
    y += rh;
  });
  if (!doc.rows.length) { x.fillStyle = '#f6f8fb'; x.fillRect(M, y, W - 2 * M, 60); text(x, '— لا توجد بنود —', W / 2, y + 38, { size: 20, color: '#6a7486', align: 'center' }); y += 60; }
  y += 22;

  // ===== المجاميع =====
  if (doc.totals && doc.totals.length) {
    const th = doc.totals.length * 46 + 6;
    if (!room(th)) smallHeader();
    const tw = 560;
    doc.totals.forEach(([lab, val, strong], i) => {
      const ty = y + i * 46;
      if (strong) { rrect(x, M, ty, tw, 44, 10); x.fillStyle = accent; x.fill(); }
      else { x.fillStyle = i % 2 ? '#f6f8fb' : '#eef2f7'; x.fillRect(M, ty, tw, 44); }
      text(x, lab, M + tw - 16, ty + 30, { size: strong ? 21 : 19, bold: !!strong, color: strong ? '#fff' : '#4a5568' });
      text(x, val, M + 16, ty + 31, { size: strong ? 24 : 21, bold: true, color: strong ? '#ffe7a3' : '#1b2330', align: 'left' });
    });
    if (doc.totalsNote) {
      const nl = wrap(x, doc.totalsNote, W - 2 * M - tw - 40, 18, false);
      nl.forEach((t, i) => text(x, t, W - M, y + 30 + i * 28, { size: 18, color: '#6a7486' }));
    }
    y += th + 12;
  }
  if (doc.words) {
    const wl = doc.words.map((w, i) => wrap(x, w, W - 2 * M - 40, i ? 18 : 20, !i));
    const wh = 30 + wl.reduce((s, l) => s + l.length * 30, 0) + 12;
    if (!room(wh)) smallHeader();
    rrect(x, M, y, W - 2 * M, wh, 12); x.fillStyle = tint(gold, 0.88); x.fill(); x.strokeStyle = tint(gold, 0.5); x.lineWidth = 1.5; x.stroke();
    let yy = y + 36;
    wl[0].forEach(t => { text(x, t, W - M - 20, yy, { size: 20, bold: true, color: '#3a2c08' }); yy += 30; });
    (wl[1] || []).forEach(t => { text(x, t, M + 20, yy, { size: 18, color: '#5a4a1f', align: 'left' }); yy += 30; });
    y += wh + 14;
  }

  // ===== الكتل النصية (الشروط، البنك...) =====
  for (const b of (doc.blocks || [])) {
    if (!b || !b.lines || !b.lines.length) continue;
    if (!room(110)) smallHeader();
    text(x, b.title, W - M, y + 26, { size: 22, bold: true, color: accent });
    x.strokeStyle = gold; x.lineWidth = 2; x.beginPath(); x.moveTo(W - M, y + 38); x.lineTo(W - M - 220, y + 38); x.stroke();
    y += 74;
    for (const [lab, val] of b.lines) {
      setFont(x, 19, true); const lw = lab ? x.measureText(lab + ':').width + 12 : 0;
      const vl = wrap(x, val, W - 2 * M - lw - 26, 19, false);
      vl.forEach((t, i) => {
        if (!room(34)) { smallHeader(); }
        if (i === 0) {
          x.fillStyle = gold; x.beginPath(); x.arc(W - M - 6, y - 7, 4, 0, 7); x.fill();
          if (lab) text(x, lab + ':', W - M - 20, y, { size: 19, bold: true, color: '#2d3748' });
        }
        text(x, t, W - M - 20 - lw, y, { size: 19, color: '#2d3748' });
        y += 30;
      });
      y += 2;
    }
    y += 8;
  }

  // ===== التوقيع =====
  if (doc.signature) {
    const sh = 150;
    if (!room(sh)) smallHeader();
    const sw = (W - 2 * M - gap) / 2;
    const sig = (bx, t1, t2, img) => {
      rrect(x, bx, y, sw, sh - 20, 14); x.strokeStyle = '#dfe4ec'; x.lineWidth = 2; x.stroke();
      text(x, t1, bx + sw - 18, y + 34, { size: 19, bold: true, color: accent });
      text(x, t2, bx + 18, y + 34, { size: 15, color: '#6a7486', align: 'left' });
      if (img) { const s = Math.min(64 / img.height, 160 / img.width); x.globalAlpha = .92; x.drawImage(img, bx + (sw - img.width * s) / 2, y + 40, img.width * s, img.height * s); x.globalAlpha = 1; }
      x.strokeStyle = '#b9c2d0'; x.setLineDash([6, 6]); x.beginPath(); x.moveTo(bx + 24, y + sh - 46); x.lineTo(bx + sw - 24, y + sh - 46); x.stroke(); x.setLineDash([]);
      text(x, 'التوقيع والتاريخ', bx + sw / 2, y + sh - 26, { size: 15, color: '#8a94a6', align: 'center' });
    };
    sig(W - M - sw, 'عن الشركة', 'For the Company', stamp);
    if (doc.sigName) text(x, doc.sigName + (doc.sigTitle ? ' — ' + doc.sigTitle : ''), W - M - sw / 2, y + sh - 54, { size: 17, bold: true, color: '#2d3748', align: 'center' });
    sig(M, ...(doc.custSig || ['قبول العميل', 'Customer Acceptance']), null);
    y += sh;
  }

  // ===== التذييل لكل صفحة =====
  const n = pages.length;
  pages.forEach((c, i) => {
    const ctx = c.getContext('2d');
    ctx.strokeStyle = '#dfe4ec'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, H - 70); ctx.lineTo(W - M, H - 70); ctx.stroke();
    const foot = [C.nameEn || C.nameAr, C.crNo && 'CR ' + C.crNo, C.vatNo && 'VAT ' + C.vatNo, C.phone, C.email].filter(Boolean).join('  ·  ');
    text(ctx, foot, W / 2, H - 36, { size: 16, color: '#8a94a6', align: 'center' });
    text(ctx, `صفحة ${i + 1} من ${n}`, W - M, H - 36, { size: 16, color: '#8a94a6' });
    if (doc.number) text(ctx, doc.number, M, H - 36, { size: 16, color: '#8a94a6', align: 'left' });
    ctx.fillStyle = accent; ctx.fillRect(0, H - 8, W, 8);
  });
  return pages;
}

// ===== كاتب PDF بسيط: صورة JPEG لكل صفحة A4 =====
function toJpeg(c) {
  return new Promise(res => c.toBlob(b => b.arrayBuffer().then(a => res(new Uint8Array(a))), 'image/jpeg', 0.9));
}
export async function canvasesToPdf(canvases, title = 'Document') {
  const enc = new TextEncoder();
  const parts = []; let len = 0; const offs = [];
  const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const n = canvases.length;
  const total = 3 + 3 * n; // 0 free, 1 catalog, 2 pages, 3..: (page, content, image) * n, last = info
  push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  offs[1] = len; push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  const kids = canvases.map((_, i) => `${3 + 3 * i} 0 R`).join(' ');
  offs[2] = len; push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${n} >>\nendobj\n`);
  const PW = 595.28, PH = 841.89;
  for (let i = 0; i < n; i++) {
    const pid = 3 + 3 * i, cid = pid + 1, iid = pid + 2;
    const jpg = await toJpeg(canvases[i]);
    offs[pid] = len; push(`${pid} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>\nendobj\n`);
    const cs = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    offs[cid] = len; push(`${cid} 0 obj\n<< /Length ${cs.length} >>\nstream\n${cs}\nendstream\nendobj\n`);
    offs[iid] = len; push(`${iid} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvases[i].width} /Height ${canvases[i].height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
    push(jpg); push('\nendstream\nendobj\n');
  }
  const infoId = total;
  const safe = String(title).replace(/[^\x20-\x7e]/g, '').replace(/[()\\]/g, '');
  offs[infoId] = len; push(`${infoId} 0 obj\n<< /Title (${safe}) /Creator (Equipment Quotation - Design Wail Elzain) >>\nendobj\n`);
  const xref = len;
  let xr = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= total; i++) xr += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  push(xr);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
