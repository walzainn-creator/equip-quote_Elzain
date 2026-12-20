// فاتورة الشهر: رسم الفاتورة والتايم شيت بنفس شكل مستندات الشركة — تصميم Wail Elzain
import { enWords } from './words.js';

const W = 1240, H = 1754;
const FONT = '"Segoe UI", Tahoma, Arial, "Noto Sans Arabic", "Noto Naskh Arabic", sans-serif';
const SERIF = '"Times New Roman", Georgia, "Noto Serif", serif';
const AR = /[\u0600-\u06FF]/;
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON3 = MON.map(m => m.slice(0, 3));
const pad = n => String(n).padStart(2, '0');

export const daysIn = mk => { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const weekday = (mk, d) => { const [y, m] = mk.split('-').map(Number); return new Date(y, m - 1, d).getDay(); }; // 5 = الجمعة
export const monthName = mk => MON[+mk.slice(5) - 1];

// أيام الشهر: الافتراضي يوم عادي (10 ساعات) والجمعة (5 ساعات)، ويمكن تعديل أي يوم
export function monthDays(mk, c, over = {}) {
  const T = c.ts; const out = [];
  for (let d = 1; d <= daysIn(mk); d++) {
    const fri = weekday(mk, d) === Number(T.offDay ?? 5);
    const base = { d, st: 'P', h: fri ? Number(T.friday) : Number(T.normal), fri, in: T.in, out: fri ? (T.friOut || T.out) : T.out, lunch: fri ? (T.friLunch ?? '-') : T.lunch, remark: fri ? 'Friday' : '' };
    const o = over[d];
    if (o) {
      Object.assign(base, o);
      if (o.st && o.st !== 'P') { base.h = 0; base.in = base.out = base.lunch = '-'; base.remark = o.remark || { A: 'Absent', H: 'Holiday', SL: 'Sick Leave', AL: 'Annual Leave', B: 'Breakdown' }[o.st] || ''; }
    }
    out.push(base);
  }
  return out;
}
export function totals(mk, c, over) {
  const days = monthDays(mk, c, over);
  const hours = days.reduce((s, x) => s + Number(x.h || 0), 0);
  const present = days.filter(x => x.st === 'P' && x.h > 0).length;
  const rateM = Math.round(Number(c.rate) * 1000);
  const subM = Math.round(hours * rateM);
  const vatM = Math.round(subM * Number(c.vat || 0) / 100);
  return { days, hours, present, sub: subM / 1000, vat: vatM / 1000, total: (subM + vatM) / 1000 };
}
export const omr = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
export function wordsOMR(n) {
  const t = Math.round(n * 1000), r = Math.floor(t / 1000), b = t % 1000;
  return (`${r ? enWords(r) + ' Omani Rial' + (r > 1 ? 's' : '') : ''}${r && b ? ' & ' : ''}${b ? enWords(b) + ' Baisa' : ''}` || 'Zero Omani Rials') .toUpperCase() + ' ONLY';
}
export const fmtD = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const shortD = (mk, d) => `${d}-${MON3[+mk.slice(5) - 1]}-${mk.slice(2, 4)}`;

// ===== أدوات الرسم =====
function cv() { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textBaseline = 'alphabetic'; return [c, x]; }
function t(x, s, px, py, o = {}) {
  s = String(s ?? ''); x.font = `${o.italic ? 'italic ' : ''}${o.bold ? 700 : 400} ${o.size || 20}px ${o.serif ? SERIF : FONT}`;
  x.fillStyle = o.color || '#111'; x.textAlign = o.align || 'left'; x.direction = AR.test(s) ? 'rtl' : 'ltr';
  if (o.spacing) x.letterSpacing = o.spacing + 'px'; x.fillText(s, px, py); if (o.spacing) x.letterSpacing = '0px';
}
function fit(x, s, maxW, size, bold, serif) { let z = size; do { x.font = `${bold ? 700 : 400} ${z}px ${serif ? SERIF : FONT}`; if (x.measureText(String(s)).width <= maxW) break; z -= 1; } while (z > 9); return z; }
function wrap(x, s, maxW, size, bold) {
  x.font = `${bold ? 700 : 400} ${size}px ${FONT}`; const out = [];
  for (const para of String(s ?? '').split('\n')) { let line = ''; for (const w of para.split(/\s+/).filter(Boolean)) { const tt = line ? line + ' ' + w : w; if (!line || x.measureText(tt).width <= maxW) line = tt; else { out.push(line); line = w; } } out.push(line); }
  return out;
}
function box(x, a, b, w, h, lw = 1.6, col = '#222') { x.strokeStyle = col; x.lineWidth = lw; x.strokeRect(a, b, w, h); }
function line(x, a, b, c, d, lw = 1.6, col = '#222') { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); }
const loadImg = src => new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

// ===== الفاتورة =====
export async function renderInvoice(c, m, mk) {
  const [cnv, x] = cv(); const L = 90, R = W - 90, CW = R - L;
  const T = totals(mk, c, m.over);
  const co = c.co, cl = c.client;
  // الترويسة: اسم الشركة بالعربي والإنجليزي
  const logo = await loadImg(co.logo);
  let y = 70;
  if (logo) { const s = Math.min(150 / logo.height, 260 / logo.width); x.drawImage(logo, L, y - 10, logo.width * s, logo.height * s); }
  t(x, co.nameAr, W / 2, y + 62, { size: fit(x, co.nameAr, CW - 300, 74, true), bold: true, align: 'center', color: '#1b1b1b' });
  t(x, co.nameEn, W / 2, y + 118, { size: fit(x, co.nameEn, CW - 200, 40, true), bold: true, align: 'center', color: '#333', spacing: 5 });
  y += 140; line(x, L - 20, y, R + 20, y, 2.2);
  // عنوان الفاتورة
  y += 58; t(x, 'INVOICE', W / 2, y, { size: 38, bold: true, align: 'center', spacing: 6 });
  line(x, W / 2 - 92, y + 10, W / 2 + 92, y + 10, 2);
  // صندوق العميل وبيانات الفاتورة
  y += 46; const bh = 190, mid = L + CW * 0.52;
  box(x, L, y, CW, bh); line(x, mid, y, mid, y + bh);
  const to = ['To :', cl.name, [cl.pobox && 'PO.BOX. ' + cl.pobox, cl.pc && 'PC: ' + cl.pc].filter(Boolean).join(' , '), cl.cr && 'CR:' + cl.cr, cl.tel && 'Tel:' + cl.tel, cl.country].filter(Boolean);
  to.forEach((s, i) => t(x, s, L + 14, y + 32 + i * 30, { size: i === 1 ? 23 : 21, bold: i === 1 }));
  [['INV No:', m.invNo], ['Date:', fmtD(m.invDate)], ['PO:', c.po]].forEach(([a, b], i) => { t(x, a, mid + 16, y + 40 + i * 44, { size: 21, bold: true }); t(x, b, mid + 110, y + 40 + i * 44, { size: 22 }); });
  // جدول البند
  y += bh + 26;
  const cols = [['Sl', 60], ['Description', 0], ['UOM', 100], ['Qty', 90], ['Rate/Hour', 150], ['Amount/OMR', 190]];
  const fixed = cols.reduce((s, c) => s + c[1], 0); cols[1][1] = CW - fixed;
  const hh = 50, rh = 230; let cx = L;
  x.fillStyle = '#eef1f5'; x.fillRect(L, y, CW, hh);
  box(x, L, y, CW, hh + rh);
  cols.forEach(([n, w], i) => { t(x, n, cx + w / 2, y + 33, { size: 21, bold: true, align: 'center' }); if (i) line(x, cx, y, cx, y + hh + rh); cx += w; });
  line(x, L, y + hh, R, y + hh);
  const ry = y + hh + 38; cx = L;
  const desc = [`${c.item}.`, `Month : ${monthName(mk)} - ${mk.slice(0, 4)}`, c.reg ? `REG No: ${c.reg} With Operator` : ''].filter(Boolean);
  const cells = ['1', null, c.uom, String(T.hours), `${omr(c.rate)} OMR`, `${omr(T.sub)} OMR`];
  cols.forEach(([n, w], i) => {
    if (i === 1) { let yy = ry; desc.forEach(s => wrap(x, s, w - 24, 21, false).forEach(l => { t(x, l, cx + 12, yy, { size: 21 }); yy += 30; })); }
    else t(x, cells[i], cx + w / 2, ry, { size: fit(x, cells[i], w - 12, 21), align: 'center', bold: i === 5 });
    cx += w;
  });
  // المجاميع
  y += hh + rh; const lw = CW - cols[5][1]; const th = 46;
  const vatLabel = `VAT ${Number(c.vat || 0) ? c.vat : (c.vatShow ?? 5)}%`;
  [['SUBTOTAL', `OMR ${omr(T.sub)}`], [vatLabel, Number(c.vat || 0) ? `OMR ${omr(T.vat)}` : 'OMR  -'], ['TOTAL AMOUNT', `OMR ${omr(T.total)}`, true]].forEach(([a, b, bold], i) => {
    box(x, L, y, CW, th); line(x, L + lw, y, L + lw, y + th);
    if (bold) { x.fillStyle = '#eef1f5'; x.fillRect(L + 1, y + 1, CW - 2, th - 2); box(x, L, y, CW, th); line(x, L + lw, y, L + lw, y + th); }
    t(x, a, L + lw / 2, y + 31, { size: 21, bold: !!bold, align: 'center' }); t(x, b, R - 14, y + 31, { size: 21, bold: !!bold, align: 'right' }); y += th;
  });
  const ww = 230; const wl = wrap(x, wordsOMR(T.total), CW - ww - 30, 20, false); const wh = Math.max(54, wl.length * 28 + 22);
  box(x, L, y, CW, wh); line(x, L + ww, y, L + ww, y + wh);
  t(x, 'Amount In Words', L + ww / 2, y + wh / 2 + 7, { size: 20, align: 'center' });
  wl.forEach((s, i) => t(x, s, L + ww + (CW - ww) / 2, y + 32 + i * 28, { size: 20, align: 'center' }));
  y += wh + 46;
  // البنك والاستلام
  const bw = CW, c1 = 170, c2 = 290, rows = [['Beneficiary Name', co.beneficiary], ['Account No', co.account], ['Bank Name', co.bankName], ['Branch', co.branch]];
  const rcv = ['Received Date:', 'Receiver Name:', 'Receiver Signature:', 'Company Stamp:'];
  const bh2 = 56;
  rows.forEach(([a, b], i) => {
    box(x, L, y + i * bh2, bw, bh2); line(x, L + c1, y + i * bh2, L + c1, y + (i + 1) * bh2); line(x, L + c1 + c2, y + i * bh2, L + c1 + c2, y + (i + 1) * bh2);
    t(x, a, L + 10, y + i * bh2 + 36, { size: fit(x, a, c1 - 16, 19), }); t(x, b || '', L + c1 + 12, y + i * bh2 + 36, { size: fit(x, b || '', c2 - 20, 20) }); t(x, rcv[i], L + c1 + c2 + 12, y + i * bh2 + 36, { size: 19 });
  });
  y += 4 * bh2 + 20;
  // الختم والتوقيع
  const stamp = await loadImg(co.stamp);
  if (stamp) { const s = Math.min(130 / stamp.height, 260 / stamp.width); x.drawImage(stamp, R - stamp.width * s - 20, y, stamp.width * s, stamp.height * s); }
  y += 150;
  t(x, `THANK YOU FOR: ${co.beneficiary || co.nameEn}.  EMAIL: ${co.email}   GSM: ${co.gsm}`, W / 2, y, { size: fit(x, `THANK YOU FOR: ${co.beneficiary || co.nameEn}.  EMAIL: ${co.email}   GSM: ${co.gsm}`, CW, 20), align: 'center' });
  // التذييل
  const fy = H - 120; line(x, L - 20, fy - 40, R + 20, fy - 40, 1.2, '#999');
  const arF = `س.ت:${co.cr}  نقال:${co.tel}  ص.ب:${co.pobox}  الرمز البريدي:${co.pc}  سلطنة عمان`;
  t(x, arF, W / 2, fy, { size: fit(x, arF, CW, 24, true), bold: true, align: 'center', color: '#333' });
  const enF = `C.R:${co.cr}  TEL:${co.tel}  P.O.Box:${co.pobox}  P.C:${co.pc}  Sultanate of Oman`;
  t(x, enF, W / 2, fy + 36, { size: fit(x, enF, CW, 24), align: 'center', color: '#333', spacing: 1 });
  t(x, 'E-mail:' + co.email, W / 2, fy + 66, { size: 19, align: 'center', color: '#333' });
  return cnv;
}

// ===== التايم شيت الشهري =====
export function renderTimesheet(c, m, mk) {
  const [cnv, x] = cv(); const L = 70, R = W - 70, CW = R - L; const T = c.ts;
  const tt = totals(mk, c, m.over); const n = tt.days.length;
  let y = 70;
  box(x, L, y, CW, 70, 2);
  { const hd = String(T.header || c.client.name), ar = (hd.match(/[\u0600-\u06FF][\u0600-\u06FF\s.]*/) || [''])[0].trim(), en = hd.replace(ar, '').trim();
    if (ar && en) { t(x, en, W / 2 - 24, y + 46, { size: fit(x, en, CW / 2 - 60, 26, true), bold: true, align: 'right', spacing: 2 }); t(x, ar, W / 2 + 24, y + 46, { size: fit(x, ar, CW / 2 - 60, 30, true), bold: true, align: 'left' }); line(x, W / 2, y + 16, W / 2, y + 54, 1.2, '#999'); }
    else t(x, hd, W / 2, y + 46, { size: 28, bold: true, align: 'center', spacing: 4 }); }
  y += 70; box(x, L, y, CW, 40, 1.6); t(x, 'MONTHLY TIME SHEET', W / 2, y + 28, { size: 21, bold: true, align: 'center' });
  y += 40;
  // معلومات أعلى الجدول (3 أعمدة)
  const last = daysIn(mk), mm = mk.slice(5), yy = mk.slice(2, 4);
  const info = [
    [['NAME :', T.name], ['DESIGNATION :', T.designation], ['WORK SITE :', T.site], ['COMPANY NAME :', T.company]],
    [['MONTH :-', monthName(mk).toUpperCase()], ['FROM :', `01-${mm}-${yy} TO ${last}-${mm}-${yy}`], ['CIVIL ID NO :', T.civil || ''], ['SAH / HIRED', '']],
    [['JOB CODE :', T.job || ''], ['SUP/PTW NAME :', T.sup || ''], ['VEHICLE NO :', c.reg || ''], ['', '']],
  ];
  const iw = [CW * 0.36, CW * 0.36, CW * 0.28], ih = 34;
  let cx = L;
  info.forEach((col, ci) => { col.forEach(([a, b], ri) => { box(x, cx, y + ri * ih, iw[ci], ih, 1.2); t(x, a, cx + 8, y + ri * ih + 24, { size: 16, bold: true }); x.font = `700 16px ${FONT}`; t(x, b, cx + 14 + x.measureText(a).width, y + ri * ih + 24, { size: fit(x, b, iw[ci] - x.measureText(a).width - 24, 17), color: '#123' }); }); cx += iw[ci]; });
  y += ih * 4;
  // الجدول
  const cols = [['SL. NO', 70], ['DATE', 130], ['IN TIME', 110], ['OUT TIME', 110], ['LUNCH BREAK', 110], ['JOB HRS', 110], ['OT', 70], ['TOTAL HRS', 110], ['PRODUCTION', 0], ['REMARK', 150]];
  cols[8][1] = CW - cols.reduce((s, c) => s + c[1], 0);
  const hh = 48, rh = Math.min(34, Math.floor((H - y - hh - 230) / n));
  box(x, L, y, CW, hh + rh * n, 1.6); x.fillStyle = '#eef1f5'; x.fillRect(L + 1, y + 1, CW - 2, hh - 2);
  cx = L; cols.forEach(([nme, w], i) => { const ls = wrap(x, nme, w - 8, 15, true); ls.forEach((s, k) => t(x, s, cx + w / 2, y + (ls.length > 1 ? 20 + k * 18 : 30), { size: 15, bold: true, align: 'center' })); if (i) line(x, cx, y, cx, y + hh + rh * n, 1.2); cx += w; });
  line(x, L, y + hh, R, y + hh, 1.6);
  tt.days.forEach((d, i) => {
    const ry = y + hh + i * rh; if (i) line(x, L, ry, R, ry, 0.8, '#666');
    if (d.fri || d.st !== 'P') { x.fillStyle = d.st !== 'P' ? '#fff3e8' : '#f6f7f9'; x.fillRect(L + 1, ry + 1, CW - 2, rh - 1); }
    const vals = [String(d.d), shortD(mk, d.d), d.in, d.out, d.lunch, d.h ? d.h + 'hours' : '-', '', d.st === 'P' ? (d.h ? 'P ' + d.h : '-') : d.st, '', d.remark];
    let xx = L; cols.forEach(([, w], k) => { t(x, vals[k], xx + w / 2, ry + rh / 2 + 6, { size: 15, align: 'center', bold: k === 7, color: k === 9 && d.st !== 'P' ? '#b42318' : '#111' }); xx += w; });
  });
  y += hh + rh * n;
  // المجاميع والتواقيع
  const fh = 40;
  box(x, L, y, CW, fh, 1.6);
  t(x, `TOTAL PRESENT DAYS = ${tt.present}`, L + 20, y + 27, { size: 17, bold: true });
  t(x, `TOTAL HRS = ${tt.hours} hours`, R - 20, y + 27, { size: 19, bold: true, align: 'right' });
  y += fh;
  const sg = ['PREPARED BY', 'CHECKED BY', 'VERIFIED BY', 'APPROVED BY']; const sw = CW / 4;
  sg.forEach((s, i) => { box(x, L + i * sw, y, sw, 34, 1.2); t(x, s, L + i * sw + sw / 2, y + 23, { size: 15, bold: true, align: 'center' }); box(x, L + i * sw, y + 34, sw, 80, 1.2); });
  if (T.preparedBy) t(x, T.preparedBy, L + sw / 2, y + 90, { size: 20, align: 'center', italic: true });
  y += 114;
  box(x, L, y, CW, 30, 1.2); t(x, 'PRESENT : P     ABSENT : A     SICK LEAVE : SL     HOLIDAYS : H     ANNUAL LEAVE : AL', W / 2, y + 21, { size: 14, bold: true, align: 'center' });
  y += 30; box(x, L, y, CW, 30, 1.2); t(x, 'NOTE: DAILY PRODUCTION SHOULD BE MENTIONED WITHOUT FAIL WITHOUT PRODUCTION TIME SHEET IS INVALID', W / 2, y + 21, { size: fit(x, 'NOTE: DAILY PRODUCTION SHOULD BE MENTIONED WITHOUT FAIL WITHOUT PRODUCTION TIME SHEET IS INVALID', CW - 20, 14), align: 'center' });
  return cnv;
}

// صفحة من صورة/مستند ممسوح (أمر الشراء أو التايم شيت الموقّع) على مقاس A4
export function pageFromImage(img) {
  const [cnv, x] = cv(); const s = Math.min((W - 40) / img.width, (H - 40) / img.height);
  x.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s); return cnv;
}
