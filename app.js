// كوتيشن المعدات — تصميم Wail Elzain
import { renderDoc, canvasesToPdf } from './pdfgen.js';
import { amountAr, amountEn } from './words.js';

const VER = '2.4.0';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nowStr = () => { const d = new Date(); return `${fmtDate(todayISO())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const mkey = d => (d || todayISO()).slice(0, 7);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + Number(n || 0)); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const monthLabel = k => { const [y, m] = k.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const normDigits = s => String(s ?? '').replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 1632).replace(/[\u06F0-\u06F9]/g, d => d.charCodeAt(0) - 1776).replace(/\u066B/g, '.').replace(/[\u066C,]/g, '');
const num = v => { const n = parseFloat(normDigits(v)); return isFinite(n) ? n : 0; };
const dec = () => Math.min(3, Math.max(0, Number(S.company.dec ?? 3)));
const FAC = () => 10 ** dec();
const toMin = v => { const n = num(v); return Math.round(n * FAC() + (n >= 0 ? 1e-7 : -1e-7)); }; // بالبيسة (أعداد صحيحة)
const fromMin = m => m / FAC();
const rnd = (n, d = dec()) => Math.round((n + (n >= 0 ? 1e-9 : -1e-9)) * 10 ** d) / 10 ** d;
const money = n => num(n).toLocaleString('en-US', { minimumFractionDigits: dec(), maximumFractionDigits: dec() });
const fq = n => num(n).toLocaleString('en-US', { maximumFractionDigits: 3 });
const normName = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// ================= قاعدة البيانات على الجهاز =================
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('equip-quote', 1);
      r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('kv'); db.createObjectStore('files'); };
      r.onsuccess = () => { this.db = r.result; res(); }; r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode); const q = fn(t.objectStore(store));
      t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  get(s, k) { return this.tx(s, 'readonly', o => o.get(k)); },
  put(s, k, v) { return this.tx(s, 'readwrite', o => o.put(v, k)); },
  del(s, k) { return this.tx(s, 'readwrite', o => o.delete(k)); },
  clear(s) { return this.tx(s, 'readwrite', o => o.clear()); },
};

const DEF_COMPANY = {
  nameAr: 'شركتك لتجارة المعدات', nameEn: 'Your Equipment Trading Co.', crNo: '', vatNo: '', phone: '', email: '', website: '', address: '',
  bank: '', logo: '', stamp: '', currency: 'ر.ع.', currencyEn: 'OMR', dec: 3, accent: '#0f3b66', prefix: 'QT', invPrefix: 'INV', piPrefix: 'PI', dueDays: 30, preparedBy: '', preparedTitle: '', words: true,
  ocrEngine: 'builtin', aiKey: '', aiModel: 'claude-sonnet-5-5'
};
const DEF_VARS = {
  usd: 0.385, eur: 0.42, aed: 0.1048, margin: 20, vat: 5, validity: 30,
  payment: '50% دفعة مقدمة و50% عند التسليم', delivery: 'خلال 2 - 4 أسابيع من تاريخ أمر الشراء', warranty: 'سنة واحدة ضد عيوب التصنيع', notes: ''
};
const DAY_FIELDS = [['usd', 'الدولار'], ['eur', 'اليورو'], ['aed', 'الدرهم'], ['margin', 'الهامش %'], ['vat', 'الضريبة %']];
const STATUSES = { new: ['جديد', 'b-new'], sent: ['تم الإرسال', 'b-sent'], won: ['مقبول', 'b-ok'], lost: ['مرفوض', 'b-no'] };
const KEYS = ['company', 'months', 'days', 'items', 'quotes', 'counters', 'draft', 'imports', 'customers', 'invoices', 'monthly'];
const fresh = () => ({ company: { ...DEF_COMPANY }, months: {}, days: {}, items: [], quotes: [], counters: {}, draft: null, imports: [], customers: [], invoices: [], monthly: null });
let S = fresh();
const UI = { view: 'monthly', mMonth: null, arcKind: 'quotes', arcMonth: 'all', arcQ: '', arcSt: 'all', itemQ: '', custQ: '', setTab: 'company', monthEdit: null, imp: null, impTab: 'review' };

async function load() {
  for (const k of KEYS) { const v = await DB.get('kv', k); if (v !== undefined && v !== null) S[k] = v; }
  S.company = { ...DEF_COMPANY, ...S.company };
  const DM = defMonthly(); S.monthly = S.monthly ? { ...DM, ...S.monthly, co: { ...DM.co, ...S.monthly.co }, client: { ...DM.client, ...S.monthly.client }, ts: { ...DM.ts, ...S.monthly.ts } } : DM;
  if ((S.monthly.mver || 0) < 2) { // تصحيح اسم الشركة العميلة كما في أوراقها الرسمية
    if (S.monthly.client.name === 'Sohool Al Habiba Trading') S.monthly.client.name = DM.client.name;
    if (S.monthly.ts.header === 'SOHOOL   سـهـول') S.monthly.ts.header = DM.ts.header;
    S.monthly.mver = 2; save('monthly');
  }
  for (const k of ['days', 'customers', 'imports', 'items', 'quotes', 'invoices']) if (!S[k]) S[k] = Array.isArray(fresh()[k]) ? [] : {};
}
function save(...keys) { return Promise.all(keys.map(k => DB.put('kv', k, S[k]))).catch(e => toast('تعذر الحفظ: ' + e.message)); }
let draftTimer; const saveDraftSoon = () => { clearTimeout(draftTimer); draftTimer = setTimeout(() => save('draft'), 350); };

// ================= متغيرات الشهر والأيام =================
function monthVars(k) {
  if (S.months[k]) return S.months[k];
  const keys = Object.keys(S.months).sort();
  const prev = keys.filter(x => x < k).pop() || keys[0];
  // الشهر الجديد يبدأ بآخر قيم فعّالة في الشهر السابق (بما فيها تغييرات الأيام)
  const base = prev ? endOfMonthVars(prev) : { ...DEF_VARS };
  const v = { ...base, copiedFrom: prev || null, reviewed: false };
  delete v._from; delete v._mk;
  S.months[k] = v; save('months');
  return v;
}
function endOfMonthVars(mk) { return effVars(mk + '-31', true); }
function dayChanges(mk) { return Object.keys(S.days || {}).filter(d => d.slice(0, 7) === mk).sort(); }
// المتغيرات الفعّالة في تاريخ محدد = متغيرات الشهر + تغييرات الأيام حتى هذا التاريخ
function effVars(date, noCreate) {
  date = date || todayISO(); const mk = mkey(date);
  const base = noCreate && !S.months[mk] ? { ...DEF_VARS } : monthVars(mk);
  const v = { ...base }; let from = null;
  for (const d of dayChanges(mk).filter(d => d <= date)) {
    for (const [f] of DAY_FIELDS) { const x = S.days[d][f]; if (x !== '' && x != null && isFinite(num(x))) v[f] = num(x); }
    from = d;
  }
  v._from = from; v._mk = mk; return v;
}
const rate = (cur, v) => ({ OMR: 1, USD: num(v.usd), EUR: num(v.eur), AED: num(v.aed) }[cur || 'OMR'] ?? 1);
// سعر الصنف في تاريخ محدد (سجل أسعار حسب الأيام)
function priceAt(it, date) {
  const ps = (it.prices || []).filter(p => p.from && p.from <= date).sort((a, b) => a.from < b.from ? -1 : 1);
  const p = ps[ps.length - 1];
  return p ? { cost: num(p.cost), currency: p.currency || it.currency || 'OMR', sell: p.sell, from: p.from } : { cost: num(it.cost), currency: it.currency || 'OMR', sell: it.sell, from: null };
}
const costOMR = (it, date, v) => { const p = priceAt(it, date); return p.cost * rate(p.currency, v || effVars(date)); };
function sellPrice(it, date) {
  const p = priceAt(it, date);
  if (p.sell !== '' && p.sell != null && num(p.sell) > 0) return rnd(num(p.sell));
  const v = effVars(date); return rnd(p.cost * rate(p.currency, v) * (1 + num(v.margin) / 100));
}
function nextNumber(k) { const seq = (S.counters[k] || 0) + 1; return `${S.company.prefix || 'QT'}-${k.slice(2, 4)}${k.slice(5, 7)}-${String(seq).padStart(3, '0')}`; }

// ================= الحسابات (أعداد صحيحة بالوحدة الصغرى = صفر أخطاء تقريب) =================
function calc(q, vat) {
  let subM = 0;
  const lines = (q.lines || []).map(l => {
    const pM = toMin(l.price); const grossM = Math.round(num(l.qty) * pM);
    const discM = Math.round(grossM * num(l.disc) / 100); const netM = grossM - discM; subM += netM;
    return { ...l, price: fromMin(pM), gross: fromMin(grossM), discAmt: fromMin(discM), net: fromMin(netM), _netM: netM };
  });
  const extraM = Math.max(0, Math.min(toMin(q.extraDisc), subM)); const taxM = subM - extraM;
  const vatM = Math.round(taxM * num(vat) / 100); const totM = taxM + vatM;
  return { lines, sub: fromMin(subM), extra: fromMin(extraM), taxable: fromMin(taxM), vat: num(vat), vatAmt: fromMin(vatM), total: fromMin(totM), m: { subM, extraM, taxM, vatM, totM } };
}
// تحقق مزدوج مستقل: إعادة الحساب بطريقة ثانية ومقارنة النتيجتين
function verify(t) {
  const errs = [];
  const s2 = t.lines.reduce((s, l) => s + toMin(l.net), 0);
  if (s2 !== t.m.subM) errs.push('مجموع البنود لا يطابق المجموع');
  t.lines.forEach((l, i) => { const f = num(l.qty) * num(l.price) * (1 - num(l.disc) / 100); if (Math.abs(f - l.net) > 0.5 / FAC() + 1e-9) errs.push(`البند ${i + 1}: فرق تقريب`); });
  if (t.m.taxM + t.m.vatM !== t.m.totM || t.m.subM - t.m.extraM !== t.m.taxM) errs.push('خطأ في تسلسل المجاميع');
  if (Math.abs(t.taxable * t.vat / 100 - t.vatAmt) > 0.5 / FAC() + 1e-9) errs.push('خطأ في حساب الضريبة');
  return errs;
}

function blankDraft() {
  const d = todayISO(); const v = effVars(d);
  return {
    date: d, customer: { name: '', company: '', attn: '', phone: '', email: '', address: '' }, custRef: '', subject: '', lines: [], extraDisc: '',
    validity: v.validity, payment: v.payment, delivery: v.delivery, warranty: v.warranty, notes: v.notes || '', ref: ''
  };
}
const draftEmpty = d => !d || (!d.lines.length && !d.customer.name && !d.customer.company && !d.subject);

// ================= أدوات الواجهة =================
function toast(m, ms = 2400) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms); }
function modal(html) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); $('#modalBody').scrollTop = 0; }
function closeModal() { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && !$('#modal').dataset.lock) closeModal(); });
function ask(msg, okText = 'تأكيد', danger = false) {
  return new Promise(res => {
    modal(`<h2>${esc(msg)}</h2><div class="row"><button class="btn ${danger ? 'bad' : 'p'} sp" id="aOk">${okText}</button><button class="btn o sp" id="aNo">إلغاء</button></div>`);
    $('#aOk').onclick = () => { closeModal(); res(true); }; $('#aNo').onclick = () => { closeModal(); res(false); };
  });
}
function progress(title, sub = '', pct = null) {
  $('#modal').dataset.lock = '1';
  modal(`<div style="text-align:center;padding:14px 4px"><div class="spin" style="width:38px;height:38px;border-width:4px"></div><h2 style="margin-top:14px">${esc(title)}</h2>
   <div class="muted">${esc(sub)}</div>${pct != null ? `<div style="background:#e3e8ef;border-radius:9px;height:10px;margin-top:14px;overflow:hidden"><div style="height:100%;width:${Math.round(pct * 100)}%;background:linear-gradient(90deg,#163a5f,#c9a24a);transition:width .3s"></div></div><div class="muted small" style="margin-top:6px">${Math.round(pct * 100)}%</div>` : ''}</div>`);
}
const unlock = () => { delete $('#modal').dataset.lock; };
const statusBadge = s => { const [t, c] = STATUSES[s] || STATUSES.new; return `<span class="badge ${c}">${t}</span>`; };
const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
function readImage(file, max = 500) {
  return new Promise(res => {
    const r = new FileReader(); r.onload = () => {
      const img = new Image(); img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas');
        c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/png'));
      }; img.src = r.result;
    }; r.readAsDataURL(file);
  });
}
const fileToDataURL = f => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
function openLink(url) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
function download(blob, name) {
  if (DLS) { DLS.save({ filename: name, data: blob }).catch(() => toast('لم يتم حفظ الملف')); return; } // داخل Claude
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ================= التنقل =================
function go(v) { UI.view = v; render(); window.scrollTo(0, 0); }
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
function render() {
  const v = effVars();
  $('#hdMonth').textContent = monthLabel(mkey());
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.go === UI.view || (UI.view === 'impdoc' && b.dataset.go === 'import')));
  const V = { monthly: vMonthly, home: vHome, new: vNew, archive: vArchive, import: vImport, impdoc: vImpDoc, settings: vSettings }[UI.view] || vHome;
  const view = $('#view'); view.oninput = view.onclick = view.onchange = null;
  view.innerHTML = V();
  ({ monthly: bindMonthly, new: bindNew, archive: bindArchive, import: bindImport, impdoc: bindImpDoc, settings: bindSettings, home: bindHome }[UI.view] || (() => { }))();
}

// ================= الرئيسية =================
function vHome() {
  const k = mkey(); const mv = monthVars(k); const v = effVars();
  const mq = S.quotes.filter(q => mkey(q.date) === k);
  const sum = a => a.reduce((s, q) => s + num(q.totals.total), 0);
  const won = mq.filter(q => q.status === 'won');
  const months = [...new Set(S.quotes.map(q => mkey(q.date)))].sort().reverse().slice(0, 6);
  return `
  ${!mv.reviewed ? `<div class="banner warn">⚠️ <div class="sp">متغيرات <b>${monthLabel(k)}</b> ${mv.copiedFrom ? `منسوخة من ${monthLabel(mv.copiedFrom)}` : 'افتراضية'} — راجعها قبل إصدار العروض.</div><button class="btn sm g" data-act="vars">مراجعة</button></div>` : ''}
  ${profileBanner()}
  <div class="stats">
    <div class="stat"><span>عروض ${MONTHS[+k.slice(5) - 1]}</span><b>${mq.length}</b></div>
    <div class="stat"><span>قيمة العروض</span><b class="num">${money(sum(mq))}</b></div>
    <div class="stat"><span>المقبولة</span><b class="num">${money(sum(won))}</b></div>
  </div>
  <div class="card" style="margin-top:12px">
    <h3>📅 المتغيرات الفعّالة اليوم <span class="n">${fmtDate(todayISO())}</span></h3>
    ${v._from ? `<div class="banner info small">يسري تغيير يوم ${fmtDate(v._from)} على هذا الشهر</div>` : ''}
    <div class="grid g3 small">
      <div>هامش الربح<br><b class="num">${num(v.margin)}%</b></div>
      <div>الضريبة<br><b class="num">${num(v.vat)}%</b></div>
      <div>صلاحية العرض<br><b>${num(v.validity)} يوم</b></div>
      <div>الدولار<br><b class="num">${num(v.usd)}</b></div>
      <div>اليورو<br><b class="num">${num(v.eur)}</b></div>
      <div>الدرهم<br><b class="num">${num(v.aed)}</b></div>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn sm o" data-act="vars">متغيرات الشهر والأيام</button></div>
  </div>
  ${(() => { const live = S.invoices.filter(i => i.type === 'tax' && !i.void); if (!S.invoices.length) return '';
    const out = live.reduce((s, i) => s + remainM(i), 0); const od = live.filter(overdue).length; const mi = S.invoices.filter(i => mkey(i.date) === k && !i.void);
    return `<div class="card" data-act="invs" style="cursor:pointer"><h3>🧾 الفواتير <span class="n">${mi.length} هذا الشهر</span></h3><div class="grid g2 small">
      <div>غير المحصّل<br><b class="num">${money(fromMin(out))} ${esc(S.company.currency)}</b></div><div>متأخرة<br><b style="color:${od ? 'var(--bad,#b42318)' : 'inherit'}">${od}</b></div></div></div>`; })()}
  <div class="grid g2">
    <button class="btn p block" data-act="new">＋ كوتيشن جديد${!draftEmpty(S.draft) ? ' (مسودة)' : ''}</button>
    <button class="btn g block" data-act="import">⤓ استيراد مستند</button>
  </div>
  <div class="card" style="margin-top:12px">
    <h3>🧾 آخر العروض <span class="n">${S.quotes.length} عرض · ${S.customers.length} عميل</span></h3>
    <div class="list">${S.quotes.slice().reverse().slice(0, 6).map(qItem).join('') || '<div class="muted">لا توجد عروض بعد. ابدأ بإنشاء أول كوتيشن.</div>'}</div>
  </div>
  ${months.length ? `<div class="card"><h3>📊 ملخص الأشهر</h3><div class="list">${months.map(m => {
    const a = S.quotes.filter(q => mkey(q.date) === m);
    return `<div class="it" data-month="${m}"><div class="m"><b>${monthLabel(m)}</b><span class="muted">${a.length} عرض · مقبول ${a.filter(q => q.status === 'won').length}</span></div><b class="num">${money(sum(a))}</b></div>`;
  }).join('')}</div></div>` : ''}
  ${installEvt ? '<button class="btn o block" data-act="install">📲 تثبيت التطبيق على الهاتف</button>' : ''}
  ${credit()}`;
}
function bindHome() {
  $('#view').onclick = e => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'vars') { UI.setTab = 'months'; UI.monthEdit = mkey(); go('settings'); }
    if (a === 'new') go('new');
    if (a === 'import') go('import');
    if (a === 'invs') { UI.arcKind = 'invoices'; UI.arcMonth = 'all'; go('archive'); }
    if (a === 'install') installEvt?.prompt();
    if (a === 'profile') { UI.setTab = 'company'; go('settings'); }
    const q = e.target.closest('[data-q]'); if (q) quoteDetail(q.dataset.q);
    const m = e.target.closest('[data-month]'); if (m) { UI.arcMonth = m.dataset.month; go('archive'); }
  };
}
const qItem = q => `<div class="it" data-q="${q.id}"><div class="m"><b>${esc(q.customer.name || q.customer.company || '—')}</b><span class="muted"><span class="num">${q.number}</span> · ${fmtDate(q.date)}</span></div><div style="text-align:left"><b class="num">${money(q.totals.total)}</b><br>${statusBadge(q.status)}</div></div>`;
// تنبيه: بيانات الشركة ناقصة → العرض لن يبدو احترافياً
function profileBanner() {
  const C = S.company; const miss = [];
  if (!C.nameAr || C.nameAr === DEF_COMPANY.nameAr) miss.push('اسم الشركة');
  if (!C.logo) miss.push('الشعار'); if (!C.crNo) miss.push('السجل التجاري'); if (!C.vatNo) miss.push('الرقم الضريبي'); if (!C.phone) miss.push('الهاتف');
  if (!miss.length) return '';
  return `<div class="banner warn" style="display:flex;align-items:center;gap:8px">🏢 <div class="sp small">أكمل بيانات شركتك حتى تطلع العروض والفواتير احترافية: <b>${miss.join('، ')}</b></div><button class="btn sm g" data-act="profile">إكمال</button></div>`;
}
const credit = () => `<div class="credit"><span class="goldtext">DESIGNED BY WAIL ELZAIN</span><div class="muted small" style="margin-top:4px">تصميم Wail Elzain</div></div>`;

// ================= كوتيشن جديد =================
function vNew() {
  if (!S.draft) { S.draft = blankDraft(); save('draft'); }
  const d = S.draft;
  if (draftEmpty(d) && d.date !== todayISO()) { S.draft = blankDraft(); save('draft'); return vNew(); } // التاريخ تلقائياً
  const k = mkey(d.date); const v = effVars(d.date); const mv = monthVars(k);
  const t = calc(d, v.vat);
  const c = d.customer;
  return `
  <div class="banner info" style="display:block"><div class="row"><span>رقم العرض التالي</span><b class="num sp" style="text-align:left;font-size:16px">${nextNumber(k)}</b></div>
   <div class="small">متغيرات ${fmtDate(d.date)}: هامش ${num(v.margin)}% · ضريبة ${num(v.vat)}% · دولار ${num(v.usd)}${v._from ? ` <span class="badge b-warn">تغيير يوم ${fmtDate(v._from)}</span>` : ''}</div></div>
  ${!mv.reviewed ? `<div class="banner warn">⚠️ متغيرات ${monthLabel(k)} لم تُراجع بعد.</div>` : ''}
  ${profileBanner()}
  ${d.ref ? `<div class="banner info small">📎 ${esc(d.ref)}</div>` : ''}
  <div class="card"><h3>👤 بيانات العميل <button class="btn sm o" data-act="cust" style="margin-inline-start:auto">👥 العملاء المحفوظون (${S.customers.length})</button></h3>
    <datalist id="custList">${S.customers.map(x => `<option value="${esc(x.name)}">${esc(x.company || '')}</option>`).join('')}</datalist>
    <div class="grid g2">
      <div><label>اسم العميل *</label><input data-f="customer.name" list="custList" autocomplete="off" value="${esc(c.name)}" placeholder="اكتب أو اختر"></div>
      <div><label>الشركة / الجهة</label><input data-f="customer.company" value="${esc(c.company)}"></div>
      <div><label>عناية (الشخص المسؤول)</label><input data-f="customer.attn" value="${esc(c.attn)}"></div>
      <div><label>الهاتف</label><input data-f="customer.phone" inputmode="tel" value="${esc(c.phone)}"></div>
      <div><label>البريد الإلكتروني</label><input data-f="customer.email" inputmode="email" dir="auto" value="${esc(c.email)}"></div>
      <div><label>العنوان</label><input data-f="customer.address" value="${esc(c.address)}"></div>
    </div>
  </div>
  <div class="card"><h3>🗂️ تفاصيل العرض</h3>
    <div class="grid g3">
      <div><label>التاريخ</label><input type="date" id="qDate" value="${d.date}"></div>
      <div><label>الصلاحية (يوم)</label><input data-f="validity" inputmode="numeric" value="${esc(d.validity)}"></div>
      <div><label>مرجع العميل</label><input data-f="custRef" dir="auto" value="${esc(d.custRef)}" placeholder="RFQ / رقم الطلب"></div>
      <div style="grid-column:1/-1"><label>الموضوع</label><input data-f="subject" value="${esc(d.subject)}" placeholder="مثال: توريد مولدات كهربائية"></div>
    </div>
  </div>
  <div class="card"><h3>⚙️ البنود والمعدات <span class="n">${d.lines.length} بند</span></h3>
    <div id="lines">${d.lines.map((l, i) => lineCard(l, i, t.lines[i])).join('') || '<div class="muted" style="padding:6px 2px 12px">أضف المعدات من القائمة أو بنداً يدوياً.</div>'}</div>
    <div class="grid g2"><button class="btn p" data-act="pick">＋ من قائمة المعدات</button><button class="btn o" data-act="manual">＋ بند يدوي</button></div>
  </div>
  <div class="totals" id="tots">${totalsHtml(t)}</div>
  <div class="card" style="margin-top:12px"><h3>📜 الشروط والأحكام</h3>
    <div class="grid">
      <div><label>شروط الدفع</label><textarea data-f="payment" dir="auto" rows="2">${esc(d.payment)}</textarea></div>
      <div><label>مدة التسليم</label><textarea data-f="delivery" dir="auto" rows="2">${esc(d.delivery)}</textarea></div>
      <div><label>الضمان</label><textarea data-f="warranty" dir="auto" rows="2">${esc(d.warranty)}</textarea></div>
      <div><label>ملاحظات</label><textarea data-f="notes" dir="auto" rows="2">${esc(d.notes)}</textarea></div>
    </div>
  </div>
  <div class="grid g2"><button class="btn o" data-act="preview">👁 معاينة الشكل النهائي</button><button class="btn g" data-act="review">🔍 مراجعة وحفظ</button></div>
  <button class="btn o block" data-act="clear" style="margin-top:8px">تفريغ النموذج</button>`;
}
function lineCard(l, i, c) {
  const it = l.itemId && S.items.find(x => x.id === l.itemId);
  const f = c ? `${fq(l.qty || 0)} × ${money(c.price)}${c.discAmt ? ` − ${fq(l.disc)}%` : ''}` : '';
  return `<div class="line" data-i="${i}">
    <div class="hd"><span class="idx">${i + 1}</span><input class="ldesc" data-l="${i}" data-k="desc" dir="auto" value="${esc(l.desc)}" placeholder="وصف البند *"><button class="x" data-del="${i}" title="حذف">×</button></div>
    <div class="lgrid">
      <div><label>الكمية</label><input data-l="${i}" data-k="qty" inputmode="decimal" value="${esc(l.qty)}"></div>
      <div><label>الوحدة</label><input data-l="${i}" data-k="unit" value="${esc(l.unit)}"></div>
      <div class="wide"><label>سعر الوحدة</label><input data-l="${i}" data-k="price" inputmode="decimal" value="${esc(l.price)}"></div>
      <div><label>خصم %</label><input data-l="${i}" data-k="disc" inputmode="decimal" value="${esc(l.disc)}" placeholder="0"></div>
    </div>
    <input class="lmodel" data-l="${i}" data-k="model" dir="auto" value="${esc(l.model)}" placeholder="الموديل / الماركة (اختياري)">
    <div class="lfoot"><span class="muted small">${it ? (l.manual ? 'سعر معدّل' : 'سعر القائمة') : 'بند يدوي'}${l.code ? ' · ' + esc(l.code) : ''} · <span class="num" dir="ltr" data-f="${i}">${f}</span></span><b class="net num" data-net="${i}">${money(c?.net)}</b></div>
    ${it && l.manual ? `<button class="btn sm o" data-reprice="${i}" style="margin-top:6px">↺ إرجاع سعر القائمة (${money(sellPrice(it, S.draft.date))})</button>` : ''}
  </div>`;
}
function totalsHtml(t) {
  const C = S.company;
  return `<div class="tr"><span>المجموع</span><b class="num">${money(t.sub)}</b></div>
  <div class="tr"><span>خصم إضافي (${esc(C.currency)})</span><input id="extraDisc" inputmode="decimal" value="${esc(S.draft.extraDisc || '')}" placeholder="0"></div>
  <div class="tr"><span>ضريبة القيمة المضافة <span class="num">${t.vat}%</span></span><b class="num">${money(t.vatAmt)}</b></div>
  <div class="tr"><span>الإجمالي شامل الضريبة</span><b class="num">${money(t.total)} ${esc(C.currency)}</b></div>`;
}
function refreshTotals() {
  const d = S.draft; const t = calc(d, effVars(d.date).vat);
  t.lines.forEach((l, i) => { const e = $(`[data-net="${i}"]`); if (e) e.textContent = money(l.net); const f = $(`[data-f="${i}"]`); if (f) f.textContent = `${fq(d.lines[i].qty || 0)} × ${money(l.price)}${l.discAmt ? ` − ${fq(d.lines[i].disc)}%` : ''}`; });
  const tr = $$('#tots .tr');
  tr[0].querySelector('b').textContent = money(t.sub);
  tr[2].querySelector('b').textContent = money(t.vatAmt);
  tr[3].querySelector('b').textContent = `${money(t.total)} ${S.company.currency}`;
}
function repriceDraft(all) {
  const d = S.draft; const v = effVars(d.date);
  d.lines.forEach(l => { const it = S.items.find(x => x.id === l.itemId); if (it && (all || !l.manual)) { l.price = sellPrice(it, d.date); l.cost = rnd(costOMR(it, d.date, v)); l.manual = false; } });
}
function fillCustomer(c) {
  Object.assign(S.draft.customer, { name: c.name || '', company: c.company || '', attn: c.attn || '', phone: c.phone || '', email: c.email || '', address: c.address || '' });
  save('draft'); render(); toast('تم تعبئة بيانات العميل');
}
function bindNew() {
  const view = $('#view');
  view.oninput = e => {
    const el = e.target;
    if (el.dataset.f) {
      setPath(S.draft, el.dataset.f, el.value);
      if (el.dataset.f === 'customer.name') { const c = S.customers.find(x => x.name === el.value); if (c && e.inputType !== 'insertText') return fillCustomer(c); }
    } else if (el.dataset.l != null) {
      const l = S.draft.lines[+el.dataset.l]; l[el.dataset.k] = el.value;
      if (el.dataset.k === 'price' && l.itemId) l.manual = true;
      if (['qty', 'price', 'disc'].includes(el.dataset.k)) refreshTotals();
    } else if (el.id === 'extraDisc') { S.draft.extraDisc = el.value; refreshTotals(); }
    saveDraftSoon();
  };
  view.onchange = e => {
    const el = e.target;
    if (el.dataset.f === 'customer.name') { const c = S.customers.find(x => x.name === el.value); if (c && !S.draft.customer.phone && !S.draft.customer.company) fillCustomer(c); }
  };
  $('#qDate').onchange = e => {
    const old = S.draft.date; S.draft.date = e.target.value || todayISO();
    if (old !== S.draft.date) {
      const v = effVars(S.draft.date);
      if (mkey(old) !== mkey(S.draft.date)) Object.assign(S.draft, { validity: v.validity, payment: v.payment, delivery: v.delivery, warranty: v.warranty });
      repriceDraft(false);
      toast(`تم تطبيق أسعار ومتغيرات ${fmtDate(S.draft.date)}`);
    }
    save('draft'); render();
  };
  view.onclick = async e => {
    const del = e.target.closest('[data-del]');
    if (del) { S.draft.lines.splice(+del.dataset.del, 1); save('draft'); render(); return; }
    const rp = e.target.closest('[data-reprice]');
    if (rp) { const l = S.draft.lines[+rp.dataset.reprice]; const it = S.items.find(x => x.id === l.itemId); l.price = sellPrice(it, S.draft.date); l.manual = false; save('draft'); render(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'manual') { S.draft.lines.push({ id: uid(), desc: '', model: '', unit: 'حبة', qty: 1, price: '', disc: '', cost: 0 }); save('draft'); render(); setTimeout(() => $$('#lines .line').pop()?.querySelector('input')?.focus(), 50); }
    if (a === 'pick') pickItem();
    if (a === 'cust') pickCustomer();
    if (a === 'review') reviewQuote();
    if (a === 'preview') {
      const d = S.draft; const v = effVars(d.date);
      if (!d.lines.length) return toast('أضف بنداً واحداً على الأقل');
      previewDoc(quoteDoc({ ...d, number: nextNumber(mkey(d.date)), totals: { vat: v.vat }, preparedBy: S.company.preparedBy, preparedTitle: S.company.preparedTitle }), 'معاينة ' + (d.customer.name || 'مسودة'));
    }
    if (a === 'clear' && await ask('تفريغ جميع بيانات النموذج؟', 'تفريغ', true)) { S.draft = blankDraft(); save('draft'); render(); }
  };
}
function pickCustomer() {
  const list = q => S.customers.filter(c => !q || normName(c.name + ' ' + c.company + ' ' + c.phone).includes(normName(q))).sort((a, b) => (b.last || '').localeCompare(a.last || ''))
    .map(c => `<div class="it" data-c="${c.id}"><div class="m"><b>${esc(c.name)}</b><span class="muted">${esc([c.company, c.phone].filter(Boolean).join(' · '))}</span></div><span class="muted small">${c.uses || 0} عرض</span></div>`).join('')
    || '<div class="muted">لا يوجد عملاء محفوظون بعد — يُحفظ العميل تلقائياً عند حفظ أول عرض له.</div>';
  modal(`<h2>👥 العملاء المحفوظون</h2><input id="cq" placeholder="بحث بالاسم أو الشركة أو الهاتف..."><div class="list" id="cl" style="margin-top:8px">${list('')}</div><button class="btn block" style="margin-top:12px" id="cX">إغلاق</button>`);
  $('#cq').oninput = e => $('#cl').innerHTML = list(e.target.value);
  $('#cX').onclick = closeModal;
  $('#cl').onclick = e => { const c = e.target.closest('[data-c]'); if (c) { closeModal(); fillCustomer(S.customers.find(x => x.id === c.dataset.c)); } };
}
function pickItem() {
  const date = S.draft.date;
  const list = q => S.items.filter(it => !q || normName(it.name + ' ' + it.model + ' ' + it.code + ' ' + it.brand).includes(normName(q)))
    .map(it => `<div class="it" data-pick="${it.id}"><div class="m"><b>${esc(it.name)}</b><span class="muted">${esc([it.code, it.brand, it.model].filter(Boolean).join(' · '))}</span></div><b class="num">${money(sellPrice(it, date))}</b></div>`).join('')
    || `<div class="muted">لا توجد معدات${q ? ' مطابقة' : ''}. أضفها من الإعدادات ← المعدات.</div>`;
  modal(`<h2>اختر من قائمة المعدات</h2><div class="muted small" style="margin-bottom:6px">الأسعار حسب تاريخ ${fmtDate(date)}</div><input id="pq" placeholder="بحث بالاسم أو الكود أو الموديل..."><div class="list" id="pl" style="margin-top:8px">${list('')}</div>
    <div class="row" style="margin-top:12px"><button class="btn o sp" id="pAdd">＋ صنف جديد</button><button class="btn sp" id="pClose">إغلاق</button></div>`);
  $('#pq').oninput = e => $('#pl').innerHTML = list(e.target.value);
  $('#pClose').onclick = closeModal;
  $('#pAdd').onclick = () => itemForm(null, () => { render(); pickItem(); });
  $('#pl').onclick = e => {
    const p = e.target.closest('[data-pick]'); if (!p) return;
    const it = S.items.find(x => x.id === p.dataset.pick);
    S.draft.lines.push({ id: uid(), itemId: it.id, code: it.code || '', desc: it.name, model: [it.brand, it.model].filter(Boolean).join(' '), unit: it.unit || 'حبة', qty: 1, price: sellPrice(it, date), disc: '', cost: rnd(costOMR(it, date)) });
    save('draft'); closeModal(); render(); toast('تمت إضافة ' + it.name);
  };
}

// ======== مراجعة العمليات قبل الحفظ ========
function reviewQuote() {
  const d = S.draft; const k = mkey(d.date); const v = effVars(d.date); const t = calc(d, v.vat);
  const errs = [], warns = [];
  if (!String(d.customer.name).trim()) errs.push('اسم العميل مطلوب');
  if (!d.lines.length) errs.push('أضف بنداً واحداً على الأقل');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) errs.push('التاريخ غير صحيح');
  if (num(d.validity) <= 0) errs.push('مدة صلاحية العرض يجب أن تكون أكبر من صفر');
  if (d.customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.customer.email)) warns.push('صيغة البريد الإلكتروني غير صحيحة');
  const seen = {};
  d.lines.forEach((l, i) => {
    const n = i + 1;
    if (!String(l.desc).trim()) errs.push(`البند ${n}: الوصف فارغ`);
    if (!(num(l.qty) > 0)) errs.push(`البند ${n}: الكمية يجب أن تكون أكبر من صفر`);
    if (String(l.qty).trim() && !/^\s*[\d\u0660-\u0669.,]+\s*$/.test(String(l.qty))) errs.push(`البند ${n}: الكمية تحتوي رموزاً غير رقمية`);
    if (String(l.price).trim() && !/^\s*[\d\u0660-\u0669.,]+\s*$/.test(String(l.price))) errs.push(`البند ${n}: السعر يحتوي رموزاً غير رقمية`);
    if (num(l.disc) < 0 || num(l.disc) >= 100) errs.push(`البند ${n}: الخصم يجب أن يكون بين 0 و 99%`);
    if (num(l.price) <= 0) warns.push(`البند ${n}: السعر صفر`);
    if ((String(normDigits(l.price)).split('.')[1] || '').length > dec()) warns.push(`البند ${n}: السعر يحتوي أكثر من ${dec()} خانات عشرية وسيُقرَّب إلى ${money(l.price)}`);
    if (num(l.cost) > 0 && num(l.price) * (1 - num(l.disc) / 100) < num(l.cost)) warns.push(`البند ${n}: السعر بعد الخصم أقل من التكلفة (${money(l.cost)})`);
    if (num(l.disc) > 30) warns.push(`البند ${n}: خصم مرتفع ${num(l.disc)}%`);
    if (!String(l.unit || '').trim()) warns.push(`البند ${n}: الوحدة فارغة`);
    const it = S.items.find(x => x.id === l.itemId);
    if (it && Math.abs(sellPrice(it, d.date) - num(l.price)) > 0.0005) warns.push(`البند ${n}: السعر يختلف عن سعر القائمة بتاريخ ${fmtDate(d.date)} (${money(sellPrice(it, d.date))})`);
    const key = normName(l.desc + ' ' + l.model); if (key && seen[key]) warns.push(`البند ${n}: مكرر مع البند ${seen[key]}`); else seen[key] = n;
  });
  if (num(d.extraDisc) > t.sub) warns.push('الخصم الإضافي أكبر من المجموع');
  if (!monthVars(k).reviewed) warns.push(`متغيرات ${monthLabel(k)} لم تتم مراجعتها`);
  const vErr = verify(t); errs.push(...vErr);
  const cost = t.lines.reduce((s, l) => s + num(l.cost) * num(l.qty), 0);
  const profit = t.taxable - cost;
  modal(`<h2>🔍 مراجعة العمليات</h2>
   ${errs.map(e => `<div class="banner bad">✖ ${esc(e)}</div>`).join('')}
   ${warns.map(e => `<div class="banner warn">⚠ ${esc(e)}</div>`).join('')}
   ${!errs.length ? `<div class="banner ok">✔ تحقق مزدوج: جميع العمليات الحسابية صحيحة ومطابقة${warns.length ? ' — راجع التنبيهات' : ''}</div>` : ''}
   <div class="card" style="padding:6px 12px">${t.lines.map((l, i) => `<div style="padding:9px 0;border-bottom:1px solid var(--line)"><div class="row"><b>${i + 1}. ${esc(l.desc)}</b><span class="sp"></span><b class="num">${money(l.net)}</b></div>
     <div class="muted small num" style="text-align:right">${fq(l.qty)} × ${money(l.price)} = ${money(l.gross)}${l.discAmt ? ` − خصم ${fq(l.disc)}% (${money(l.discAmt)})` : ''}</div></div>`).join('')}</div>
   <div class="totals" style="margin-top:12px">
     <div class="tr"><span>المجموع</span><b class="num">${money(t.sub)}</b></div>
     ${t.extra ? `<div class="tr"><span>خصم إضافي</span><b class="num">- ${money(t.extra)}</b></div>` : ''}
     <div class="tr"><span>الخاضع للضريبة</span><b class="num">${money(t.taxable)}</b></div>
     <div class="tr"><span>ضريبة ${t.vat}% (${money(t.taxable)} × ${t.vat}%)</span><b class="num">${money(t.vatAmt)}</b></div>
     <div class="tr"><span>الإجمالي</span><b class="num">${money(t.total)} ${esc(S.company.currency)}</b></div>
   </div>
   <div class="muted small" style="margin-top:8px">${esc(amountAr(t.total, S.company.currencyEn, dec()))}</div>
   ${cost > 0 ? `<div class="muted small" style="margin-top:6px">للاستخدام الداخلي فقط: التكلفة ${money(cost)} · الربح المتوقع <b class="num">${money(profit)}</b> (${t.taxable ? Math.round(profit / t.taxable * 100) : 0}%)</div>` : ''}
   <div class="row" style="margin-top:14px"><button class="btn ok sp" id="rSave" ${errs.length ? 'disabled' : ''}>✔ اعتماد وحفظ</button><button class="btn o sp" id="rBack">رجوع للتعديل</button></div>`);
  $('#rBack').onclick = closeModal;
  $('#rSave').onclick = () => commitQuote(t, v);
}
function upsertCustomer(c, date) {
  if (!String(c.name || '').trim()) return;
  const key = normName(c.name) + '|' + normName(c.company);
  let x = S.customers.find(y => normName(y.name) + '|' + normName(y.company) === key);
  if (!x) { x = { id: uid(), uses: 0 }; S.customers.push(x); }
  Object.assign(x, { name: c.name.trim(), company: c.company || '', attn: c.attn || '', phone: c.phone || '', email: c.email || '', address: c.address || '', last: date, uses: (x.uses || 0) + 1 });
}
async function commitQuote(t, v) {
  const d = S.draft; const k = mkey(d.date);
  S.counters[k] = (S.counters[k] || 0) + 1;
  const q = {
    id: uid(), number: `${S.company.prefix || 'QT'}-${k.slice(2, 4)}${k.slice(5, 7)}-${String(S.counters[k]).padStart(3, '0')}`,
    ...JSON.parse(JSON.stringify(d)), lines: t.lines.map(({ gross, discAmt, net, _netM, ...l }) => ({ ...l, qty: num(l.qty), disc: num(l.disc) })),
    extraDisc: t.extra, totals: { sub: t.sub, extra: t.extra, taxable: t.taxable, vat: t.vat, vatAmt: t.vatAmt, total: t.total },
    vars: { margin: v.margin, vat: v.vat, usd: v.usd, eur: v.eur, aed: v.aed, from: v._from || null }, month: k, status: 'new',
    created: new Date().toISOString(), createdStr: nowStr(), preparedBy: S.company.preparedBy, preparedTitle: S.company.preparedTitle
  };
  S.quotes.push(q);
  upsertCustomer(d.customer, d.date);
  S.draft = blankDraft(); // تفريغ النموذج بعد الاكتمال
  await save('quotes', 'counters', 'draft', 'customers');
  render();
  modal(`<div style="text-align:center;padding:10px 0"><div style="font-size:46px">✅</div><h2>تم حفظ العرض</h2>
    <div class="num" style="font-size:20px;font-weight:800;color:var(--brand2)">${q.number}</div>
    <div class="muted">${esc(q.customer.name)} · ${money(q.totals.total)} ${esc(S.company.currency)}</div>
    <div class="muted small" style="margin-top:6px">سُجّل في ${q.createdStr} · حُفظ العميل للمرات القادمة · تم تفريغ النموذج</div></div>
    <div class="grid g2" style="margin-top:12px"><button class="btn g" id="sPdf">📄 تصدير PDF</button><button class="btn o" id="sClose">إغلاق</button></div>`);
  $('#sPdf').onclick = () => exportQuote(q);
  $('#sClose').onclick = closeModal;
}

// ================= السجل =================
function vArchive() {
  const kindSeg = `<div class="seg" id="aK" style="margin-bottom:10px"><button data-k="quotes" class="${UI.arcKind !== 'invoices' ? 'on' : ''}">📋 العروض (${S.quotes.length})</button><button data-k="invoices" class="${UI.arcKind === 'invoices' ? 'on' : ''}">🧾 الفواتير (${S.invoices.length})</button></div>`;
  if (UI.arcKind === 'invoices') return kindSeg + vInvoices();
  return kindSeg + vQuotesArc();
}
function vInvoices() {
  const months = [...new Set(S.invoices.map(i => mkey(i.date)))].sort().reverse();
  const is = filteredInvoices();
  const live = is.filter(i => i.type === 'tax' && !i.void);
  const tot = live.reduce((s, i) => s + toMin(i.totals.total), 0), out = live.reduce((s, i) => s + remainM(i), 0);
  const sts = [['all', 'الكل'], ['unpaid', 'غير مدفوعة'], ['partial', 'جزئياً'], ['paid', 'مدفوعة'], ['overdue', 'متأخرة'], ['proforma', 'مبدئية'], ['void', 'ملغاة']];
  return `<div class="card"><div class="grid g2">
    <div><label>الشهر</label><select id="iM"><option value="all">كل الأشهر</option>${months.map(m => `<option value="${m}" ${UI.arcMonth === m ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select></div>
    <div><label>الحالة</label><select id="iS">${sts.map(([k, t]) => `<option value="${k}" ${(UI.invSt || 'all') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div style="grid-column:1/-1"><input id="iQ2" placeholder="بحث برقم الفاتورة أو العرض أو أمر الشراء أو العميل..." value="${esc(UI.invQ || '')}"></div></div></div>
    <div class="stats"><div class="stat"><span>الفواتير الضريبية</span><b class="num">${money(fromMin(tot))}</b></div><div class="stat"><span>المحصّل</span><b class="num">${money(fromMin(tot - out))}</b></div><div class="stat"><span>غير المحصّل</span><b class="num">${money(fromMin(out))}</b></div></div>
    <div class="card" style="margin-top:12px"><h3>الفواتير <span class="n">${is.length}</span></h3>
    <div class="list" id="iL">${is.slice().reverse().map(invItem).join('') || '<div class="muted">لا توجد فواتير. افتح أي عرض من السجل واضغط "تحويل إلى فاتورة".</div>'}</div></div>`;
}
function filteredInvoices() {
  const s = normName(UI.invQ || ''); const st = UI.invSt || 'all';
  return S.invoices.filter(i => (UI.arcMonth === 'all' || mkey(i.date) === UI.arcMonth)
    && (st === 'all' || (st === 'overdue' ? overdue(i) : st === 'proforma' ? i.type === 'proforma' && !i.void : invStatus(i) === st))
    && (!s || normName([i.number, i.quoteNumber, i.poNo, i.customer.name, i.customer.company].join(' ')).includes(s)));
}
function vQuotesArc() {
  const months = [...new Set(S.quotes.map(q => mkey(q.date)))].sort().reverse();
  const qs = filteredQuotes();
  const tot = qs.reduce((s, q) => s + num(q.totals.total), 0);
  return `<div class="card"><div class="grid g2">
    <div><label>الشهر</label><select id="aM"><option value="all">كل الأشهر</option>${months.map(m => `<option value="${m}" ${UI.arcMonth === m ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select></div>
    <div><label>الحالة</label><select id="aS"><option value="all">الكل</option>${Object.entries(STATUSES).map(([k, [t]]) => `<option value="${k}" ${UI.arcSt === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div style="grid-column:1/-1"><input id="aQ" placeholder="بحث برقم العرض أو اسم العميل..." value="${esc(UI.arcQ)}"></div></div></div>
    <div class="card"><h3>العروض <span class="n">${qs.length} عرض · <span class="num">${money(tot)}</span></span></h3>
    <div class="list" id="aL">${qs.slice().reverse().map(qItem).join('') || '<div class="muted">لا توجد نتائج.</div>'}</div></div>`;
}
function filteredQuotes() {
  const s = normName(UI.arcQ);
  return S.quotes.filter(q => (UI.arcMonth === 'all' || mkey(q.date) === UI.arcMonth) && (UI.arcSt === 'all' || q.status === UI.arcSt)
    && (!s || normName(q.number + ' ' + q.customer.name + ' ' + q.customer.company + ' ' + q.subject).includes(s)));
}
function bindArchive() {
  $('#aK').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { UI.arcKind = b.dataset.k; render(); } };
  if (UI.arcKind === 'invoices') {
    $('#iM').onchange = e => { UI.arcMonth = e.target.value; render(); };
    $('#iS').onchange = e => { UI.invSt = e.target.value; render(); };
    $('#iQ2').oninput = e => { UI.invQ = e.target.value; $('#iL').innerHTML = filteredInvoices().slice().reverse().map(invItem).join('') || '<div class="muted">لا توجد نتائج.</div>'; };
    $('#view').onclick = e => { const i = e.target.closest('[data-inv]'); if (i) invoiceDetail(i.dataset.inv); };
    return;
  }
  $('#aM').onchange = e => { UI.arcMonth = e.target.value; render(); };
  $('#aS').onchange = e => { UI.arcSt = e.target.value; render(); };
  $('#aQ').oninput = e => { UI.arcQ = e.target.value; const qs = filteredQuotes(); $('#aL').innerHTML = qs.slice().reverse().map(qItem).join('') || '<div class="muted">لا توجد نتائج.</div>'; };
  $('#view').onclick = e => { const q = e.target.closest('[data-q]'); if (q) quoteDetail(q.dataset.q); };
}
function quoteDetail(id) {
  const q = S.quotes.find(x => x.id === id); if (!q) return;
  modal(`<h2>عرض <span class="num">${q.number}</span> ${statusBadge(q.status)}</h2>
    <div class="card"><div class="grid g2 small">
      <div>العميل<br><b>${esc(q.customer.name)}</b></div><div>الشركة<br><b>${esc(q.customer.company || '-')}</b></div>
      <div>التاريخ<br><b>${fmtDate(q.date)}</b></div><div>صالح حتى<br><b>${fmtDate(addDays(q.date, q.validity))}</b></div>
      <div>عدد البنود<br><b>${q.lines.length}</b></div><div>الإجمالي<br><b class="num">${money(q.totals.total)} ${esc(S.company.currency)}</b></div>
    </div><div class="muted small" style="margin-top:8px">سُجّل في ${esc(q.createdStr || fmtDate(q.date))} · متغيرات ${fmtDate(q.date)}: هامش ${q.vars?.margin}% · ضريبة ${q.vars?.vat}% · دولار ${q.vars?.usd}${q.ref ? '<br>📎 ' + esc(q.ref) : ''}</div></div>
    ${(() => { const iv = S.invoices.filter(i => i.quoteId === q.id); return iv.length ? `<div class="card"><h3>🧾 الفواتير المرتبطة${q.poNo ? ` <span class="n">أمر الشراء ${esc(q.poNo)}</span>` : ''}</h3><div class="list">${iv.map(invItem).join('')}</div></div>` : ''; })()}
    <button class="btn p block" id="dInv" style="margin-bottom:10px">🧾 تحويل إلى فاتورة</button>
    <label>تغيير الحالة</label>
    <div class="seg" id="dSt">${Object.entries(STATUSES).map(([k, [t]]) => `<button data-st="${k}" class="${q.status === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="grid g2">
      <button class="btn g" id="dPdf">📄 معاينة وتصدير PDF</button>
      <button class="btn o" id="dWa">💬 واتساب</button>
      <button class="btn o" id="dDup">⧉ نسخ كعرض جديد</button>
      <button class="btn bad" id="dDel">🗑 حذف</button>
    </div>
    <button class="btn block" style="margin-top:10px" id="dClose">إغلاق</button>`);
  $('#dSt').onclick = e => { const b = e.target.closest('[data-st]'); if (!b) return; q.status = b.dataset.st; save('quotes'); quoteDetail(id); render(); };
  $('#dPdf').onclick = () => exportQuote(q);
  $('#dInv').onclick = () => convertForm(q);
  $('#modalBody').querySelectorAll('[data-inv]').forEach(el => el.onclick = () => invoiceDetail(el.dataset.inv));
  $('#dWa').onclick = () => {
    const msg = `${S.company.nameAr}\nعرض سعر رقم ${q.number}\nالعميل: ${q.customer.name}\nالإجمالي: ${money(q.totals.total)} ${S.company.currency} (شامل الضريبة)\nصالح حتى: ${fmtDate(addDays(q.date, q.validity))}`;
    const ph = normDigits(q.customer.phone).replace(/\D/g, '');
    openLink(`https://wa.me/${ph.length === 8 ? '968' + ph : ph}?text=${encodeURIComponent(msg)}`);
  };
  $('#dDup').onclick = async () => {
    if (!draftEmpty(S.draft) && !await ask('يوجد كوتيشن غير مكتمل — استبداله؟', 'استبدال', true)) return;
    const d = blankDraft();
    S.draft = { ...d, customer: { ...d.customer, ...q.customer }, custRef: '', subject: q.subject, lines: q.lines.map(l => ({ ...l, id: uid() })), extraDisc: q.extraDisc || '', notes: q.notes };
    repriceDraft(true); save('draft'); closeModal(); go('new'); toast('تم النسخ بأسعار ومتغيرات اليوم');
  };
  $('#dDel').onclick = async () => { if (await ask(`حذف العرض ${q.number} نهائياً؟`, 'حذف', true)) { S.quotes = S.quotes.filter(x => x.id !== id); save('quotes'); render(); toast('تم الحذف'); } };
  $('#dClose').onclick = closeModal;
}

// ================= الفواتير =================
const INV_TYPES = {
  tax: { ar: 'فاتورة ضريبية', en: 'TAX INVOICE', short: 'ضريبية', pre: () => S.company.invPrefix || 'INV' },
  proforma: { ar: 'فاتورة مبدئية', en: 'PROFORMA INVOICE', short: 'مبدئية', pre: () => S.company.piPrefix || 'PI' },
};
const PAY_ST = { unpaid: ['غير مدفوعة', 'b-no'], partial: ['مدفوعة جزئياً', 'b-sent'], paid: ['مدفوعة', 'b-ok'], void: ['ملغاة', 'b-new'], proforma: ['مبدئية', 'b-new'], converted: ['حُوّلت لضريبية', 'b-ok'] };
const paidM = inv => (inv.payments || []).reduce((s, p) => s + toMin(p.amount), 0);
const remainM = inv => Math.max(0, toMin(inv.totals.total) - paidM(inv));
function invStatus(inv) {
  if (inv.void) return 'void';
  if (inv.type === 'proforma') return inv.convertedTo ? 'converted' : 'proforma';
  const p = paidM(inv); return p <= 0 ? 'unpaid' : (remainM(inv) <= 0 ? 'paid' : 'partial');
}
const invBadge = inv => { const [t, c] = PAY_ST[invStatus(inv)]; return `<span class="badge ${c}">${t}</span>`; };
const invItem = i => `<div class="it" data-inv="${i.id}"><div class="m"><b>${esc(i.customer.name || i.customer.company || '—')}</b><span class="muted"><span class="num">${i.number}</span> · ${INV_TYPES[i.type].short} · ${fmtDate(i.date)}${i.poNo ? ' · PO ' + esc(i.poNo) : ''}</span></div><div style="text-align:left"><b class="num">${money(i.totals.total)}</b><br>${invBadge(i)}</div></div>`;
const overdue = i => i.type === 'tax' && !i.void && remainM(i) > 0 && i.due && i.due < todayISO();

// نموذج التحويل: من عرض سعر، أو من فاتورة مبدئية إلى ضريبية
function convertForm(src, fromInv = null, type = null) {
  const C = S.company; const base = fromInv || src;
  type = type || 'tax';
  const date = todayISO();
  const t = calc(base, base.totals.vat);
  const existing = S.invoices.filter(i => !i.void && i.type === type && i.quoteId === src.id);
  modal(`<h2>🧾 تحويل ${fromInv ? 'الفاتورة المبدئية ' + esc(fromInv.number) : 'العرض ' + esc(src.number)} إلى فاتورة</h2>
    ${fromInv ? '' : `<label>نوع الفاتورة</label><div class="seg" id="cT">${Object.entries(INV_TYPES).map(([k, x]) => `<button data-t="${k}" class="${k === type ? 'on' : ''}">${x.ar}</button>`).join('')}</div>
    <div class="muted small" style="margin:-4px 2px 8px">${type === 'tax' ? 'الفاتورة الضريبية: المطالبة الرسمية بالمبلغ بعد البيع، وتُسجّل عليها الدفعات.' : 'الفاتورة المبدئية: قبل التسليم، لطلب الدفعة المقدمة أو للتخليص — ويمكن تحويلها لاحقاً إلى ضريبية.'}</div>`}
    ${existing.length ? `<div class="banner warn small">⚠️ يوجد ${existing.length === 1 ? 'فاتورة' : existing.length + ' فواتير'} ${INV_TYPES[type].short} لهذا العرض: ${existing.map(i => i.number).join('، ')}</div>` : ''}
    <div class="grid g2">
      <div><label>تاريخ الفاتورة</label><input type="date" id="cD" value="${date}"></div>
      <div><label>تاريخ الاستحقاق</label><input type="date" id="cDue" value="${addDays(date, num(C.dueDays ?? 30))}"></div>
      <div><label>رقم أمر الشراء (PO)</label><input id="cPo" dir="auto" value="${esc(base.poNo || src.poNo || '')}" placeholder="PO-..."></div>
      <div><label>تاريخ أمر الشراء</label><input type="date" id="cPoD" value="${esc(base.poDate || src.poDate || '')}"></div>
      <div style="grid-column:1/-1"><label>الرقم الضريبي للعميل (إن وجد)</label><input id="cVat" dir="ltr" value="${esc(base.customer.vatNo || '')}"></div>
      <div style="grid-column:1/-1"><label>ملاحظات الفاتورة</label><textarea id="cN" dir="auto">${esc(fromInv ? fromInv.invNotes || '' : '')}</textarea></div>
    </div>
    <div class="card" style="margin-top:10px"><div class="grid g3 small">
      <div>البنود<br><b>${t.lines.length}</b></div><div>الضريبة<br><b class="num">${t.vat}%</b></div><div>الإجمالي<br><b class="num">${money(t.total)}</b></div></div>
      <div class="muted small" style="margin-top:6px">تُنقل البنود والأسعار والخصومات كما هي من ${fromInv ? 'الفاتورة المبدئية' : 'العرض'} — بدون إعادة تسعير.</div></div>
    <div class="grid g2"><button class="btn ok" id="cOk">✔ إصدار ${INV_TYPES[type].ar}</button><button class="btn o" id="cX">رجوع</button></div>`);
  $('#cT') && ($('#cT').onclick = e => { const b = e.target.closest('[data-t]'); if (b) convertForm(src, fromInv, b.dataset.t); });
  $('#cD').onchange = e => { if (e.target.value) $('#cDue').value = addDays(e.target.value, num(C.dueDays ?? 30)); };
  $('#cX').onclick = () => fromInv ? invoiceDetail(fromInv.id) : quoteDetail(src.id);
  $('#cOk').onclick = async () => {
    const f = { date: $('#cD').value, due: $('#cDue').value, poNo: $('#cPo').value.trim(), poDate: $('#cPoD').value, vatNo: $('#cVat').value.trim(), notes: $('#cN').value.trim() };
    if (!f.date) return toast('حدد تاريخ الفاتورة');
    if (f.due && f.due < f.date) return toast('تاريخ الاستحقاق قبل تاريخ الفاتورة');
    if (existing.length && !await ask(`يوجد ${INV_TYPES[type].ar} لهذا العرض (${existing.map(i => i.number).join('، ')}). إصدار فاتورة أخرى؟`, 'إصدار', true)) return convertForm(src, fromInv, type);
    createInvoice(src, fromInv, type, f);
  };
}
async function createInvoice(q, fromInv, type, f) {
  const base = fromInv || q;
  const t = calc(base, base.totals.vat);
  const errs = verify(t);
  if (errs.length) { modal(`<h2>⚠️ لم تُصدر الفاتورة</h2><div class="banner warn" style="display:block">${errs.map(esc).join('<br>')}</div><button class="btn block" id="eX">إغلاق</button>`); $('#eX').onclick = closeModal; return; }
  const k = mkey(f.date); const ck = `inv:${type}:${k}`;
  S.counters[ck] = (S.counters[ck] || 0) + 1;
  const inv = {
    id: uid(), type, number: `${INV_TYPES[type].pre()}-${k.slice(2, 4)}${k.slice(5, 7)}-${String(S.counters[ck]).padStart(3, '0')}`,
    date: f.date, due: f.due || '', poNo: f.poNo, poDate: f.poDate, invNotes: f.notes,
    quoteId: q.id, quoteNumber: q.number, fromId: fromInv ? fromInv.id : null, fromNumber: fromInv ? fromInv.number : null,
    customer: { ...JSON.parse(JSON.stringify(base.customer)), vatNo: f.vatNo }, custRef: base.custRef || '', subject: base.subject || '',
    lines: JSON.parse(JSON.stringify(base.lines)), extraDisc: base.extraDisc || 0,
    totals: { sub: t.sub, extra: t.extra, taxable: t.taxable, vat: t.vat, vatAmt: t.vatAmt, total: t.total },
    payment: base.payment, delivery: base.delivery, warranty: base.warranty, payments: [],
    created: new Date().toISOString(), createdStr: nowStr(), preparedBy: S.company.preparedBy, preparedTitle: S.company.preparedTitle
  };
  S.invoices.push(inv);
  if (fromInv) fromInv.convertedTo = inv.id;
  // تحديث العرض: مقبول + رقم أمر الشراء
  q.status = 'won'; if (f.poNo) q.poNo = f.poNo; if (f.poDate) q.poDate = f.poDate;
  if (f.vatNo) { const c = S.customers.find(c => normName(c.name) === normName(q.customer.name) && normName(c.company) === normName(q.customer.company)); if (c) c.vatNo = f.vatNo; }
  await save('invoices', 'counters', 'quotes', 'customers');
  render();
  modal(`<div style="text-align:center;padding:10px 0"><div style="font-size:46px">🧾</div><h2>تم إصدار ${INV_TYPES[type].ar}</h2>
    <div class="num" style="font-size:20px;font-weight:800;color:var(--brand2)">${inv.number}</div>
    <div class="muted">${esc(inv.customer.name)} · ${money(inv.totals.total)} ${esc(S.company.currency)}</div>
    <div class="muted small" style="margin-top:6px">من ${fromInv ? 'الفاتورة المبدئية ' + fromInv.number : 'العرض ' + q.number}${inv.poNo ? ' · أمر الشراء ' + esc(inv.poNo) : ''} · تحقق الحسابات ✔ · العرض أصبح "مقبول"</div></div>
    <div class="grid g2" style="margin-top:12px"><button class="btn g" id="iPdf">📄 تصدير PDF</button><button class="btn o" id="iOpen">فتح الفاتورة</button></div>`);
  $('#iPdf').onclick = () => exportInvoice(inv);
  $('#iOpen').onclick = () => invoiceDetail(inv.id);
}
function invoiceDetail(id) {
  const inv = S.invoices.find(x => x.id === id); if (!inv) return;
  const T = INV_TYPES[inv.type]; const isTax = inv.type === 'tax';
  const rem = fromMin(remainM(inv));
  modal(`<h2>${T.ar} <span class="num">${inv.number}</span> ${invBadge(inv)}</h2>
    ${overdue(inv) ? `<div class="banner warn small">⏰ متأخرة — كان الاستحقاق ${fmtDate(inv.due)}</div>` : ''}
    <div class="card"><div class="grid g2 small">
      <div>العميل<br><b>${esc(inv.customer.name)}</b></div><div>الشركة<br><b>${esc(inv.customer.company || '-')}</b></div>
      <div>تاريخ الفاتورة<br><b>${fmtDate(inv.date)}</b></div><div>الاستحقاق<br><b>${fmtDate(inv.due) || '-'}</b></div>
      <div>عرض السعر<br><b class="num">${esc(inv.quoteNumber)}</b></div><div>أمر الشراء<br><b>${esc(inv.poNo || '-')}</b>${inv.poDate ? `<br><span class="muted">${fmtDate(inv.poDate)}</span>` : ''}</div>
      <div>الإجمالي<br><b class="num">${money(inv.totals.total)} ${esc(S.company.currency)}</b></div>
      ${isTax ? `<div>المتبقي<br><b class="num" style="color:${rem > 0 ? 'var(--bad,#b42318)' : 'var(--ok,#067647)'}">${money(rem)}</b></div>` : `<div>${inv.convertedTo ? 'الفاتورة الضريبية<br><b class="num">' + esc(S.invoices.find(x => x.id === inv.convertedTo)?.number || '-') + '</b>' : ''}</div>`}
    </div><div class="muted small" style="margin-top:8px">صدرت في ${esc(inv.createdStr)}${inv.fromNumber ? ' · من الفاتورة المبدئية ' + esc(inv.fromNumber) : ''}</div></div>
    ${isTax && !inv.void ? `<div class="card"><h3>💵 الدفعات <span class="n">مدفوع <span class="num">${money(fromMin(paidM(inv)))}</span></span></h3>
      ${(inv.payments || []).length ? `<div class="list">${inv.payments.map(p => `<div class="it"><div class="m"><b class="num">${money(p.amount)}</b><span class="muted">${fmtDate(p.date)}${p.note ? ' · ' + esc(p.note) : ''}</span></div><button class="btn sm o" data-rmpay="${p.id}">حذف</button></div>`).join('')}</div>` : '<div class="muted small">لا توجد دفعات مسجلة.</div>'}
      ${rem > 0 ? `<div class="grid g2" style="margin-top:10px"><div><label>المبلغ</label><input id="pA" inputmode="decimal" value="${rem}"></div><div><label>التاريخ</label><input type="date" id="pD" value="${todayISO()}"></div>
      <div style="grid-column:1/-1"><label>ملاحظة (نقداً / تحويل / شيك...)</label><input id="pN" dir="auto"></div></div>
      <button class="btn ok block" style="margin-top:8px" id="pAdd">＋ تسجيل دفعة</button>` : '<div class="banner ok small" style="margin-top:8px">✔ الفاتورة مدفوعة بالكامل</div>'}</div>` : ''}
    <div class="grid g2">
      <button class="btn g" id="vPdf">📄 معاينة وتصدير PDF</button>
      <button class="btn o" id="vWa">💬 واتساب</button>
      ${!isTax && !inv.convertedTo && !inv.void ? '<button class="btn p" id="vConv" style="grid-column:1/-1">🧾 تحويل إلى فاتورة ضريبية</button>' : ''}
      <button class="btn o" id="vQ">📋 عرض السعر</button>
      ${inv.void ? '' : isTax ? '<button class="btn bad" id="vVoid">⊘ إلغاء الفاتورة</button>' : '<button class="btn bad" id="vDel">🗑 حذف</button>'}
    </div>
    <button class="btn block" style="margin-top:10px" id="vClose">إغلاق</button>`);
  $('#vPdf').onclick = () => exportInvoice(inv);
  $('#vClose').onclick = closeModal;
  $('#vQ').onclick = () => S.quotes.find(q => q.id === inv.quoteId) ? quoteDetail(inv.quoteId) : toast('العرض الأصلي محذوف');
  $('#vWa').onclick = () => {
    const msg = `${S.company.nameAr}\n${T.ar} رقم ${inv.number}\nالعميل: ${inv.customer.name}${inv.poNo ? `\nأمر الشراء: ${inv.poNo}` : ''}\nالإجمالي: ${money(inv.totals.total)} ${S.company.currency} (شامل الضريبة)${isTax ? `\nالمتبقي: ${money(rem)} ${S.company.currency}${inv.due ? `\nتاريخ الاستحقاق: ${fmtDate(inv.due)}` : ''}` : ''}`;
    const ph = normDigits(inv.customer.phone).replace(/\D/g, '');
    openLink(`https://wa.me/${ph.length === 8 ? '968' + ph : ph}?text=${encodeURIComponent(msg)}`);
  };
  $('#vConv') && ($('#vConv').onclick = () => { const q = S.quotes.find(q => q.id === inv.quoteId) || { id: inv.quoteId, number: inv.quoteNumber, customer: inv.customer }; convertForm(q, inv, 'tax'); });
  $('#pAdd') && ($('#pAdd').onclick = async () => {
    const a = toMin($('#pA').value);
    if (a <= 0) return toast('أدخل مبلغاً صحيحاً');
    if (a > remainM(inv)) return toast(`المبلغ أكبر من المتبقي (${money(rem)})`);
    (inv.payments = inv.payments || []).push({ id: uid(), amount: fromMin(a), date: $('#pD').value || todayISO(), note: $('#pN').value.trim() });
    await save('invoices'); render(); invoiceDetail(id); toast(remainM(inv) ? 'تم تسجيل الدفعة' : 'تم السداد بالكامل ✔');
  });
  $('#modalBody').querySelectorAll('[data-rmpay]').forEach(b => b.onclick = async () => {
    if (!await ask('حذف هذه الدفعة؟', 'حذف', true)) return invoiceDetail(id);
    inv.payments = inv.payments.filter(p => p.id !== b.dataset.rmpay); await save('invoices'); render(); invoiceDetail(id);
  });
  $('#vVoid') && ($('#vVoid').onclick = async () => {
    if (!await ask(`إلغاء الفاتورة ${inv.number}؟ تبقى في السجل برقمها مع علامة "ملغاة".`, 'إلغاء الفاتورة', true)) return invoiceDetail(id);
    inv.void = true; inv.voidStr = nowStr();
    const pf = S.invoices.find(x => x.convertedTo === inv.id); if (pf) delete pf.convertedTo;
    await save('invoices'); render(); invoiceDetail(id);
  });
  $('#vDel') && ($('#vDel').onclick = async () => {
    if (!await ask(`حذف الفاتورة المبدئية ${inv.number} نهائياً؟`, 'حذف', true)) return invoiceDetail(id);
    S.invoices = S.invoices.filter(x => x.id !== id); await save('invoices'); render(); closeModal(); toast('تم الحذف');
  });
}
function invoiceDoc(inv) {
  const d = quoteDoc({ ...inv, number: inv.number, validity: 0, notes: '' });
  const T = INV_TYPES[inv.type]; const isTax = inv.type === 'tax';
  const prep = inv.preparedBy ?? S.company.preparedBy;
  d.title = { ar: T.ar + (inv.void ? ' (ملغاة)' : ''), en: T.en + (inv.void ? ' (VOID)' : '') };
  d.right.rows = [...d.right.rows, ...(inv.customer.vatNo ? [['الرقم الضريبي', inv.customer.vatNo]] : [])];
  d.left = { title: 'بيانات الفاتورة  ·  Invoice Details', rows: [['رقم الفاتورة', inv.number], ['تاريخ الفاتورة', fmtDate(inv.date)], ['تاريخ الاستحقاق', fmtDate(inv.due)], ['رقم عرض السعر', inv.quoteNumber], ['رقم أمر الشراء', inv.poNo], ['تاريخ أمر الشراء', fmtDate(inv.poDate)], ['مرجع العميل', inv.custRef], ['أعدّها', prep]].filter(r => String(r[1] ?? '').trim()) };
  if (isTax && (inv.payments || []).length) {
    d.totals = [...d.totals, ['المدفوع  Paid', '- ' + money(fromMin(paidM(inv)))], ['المتبقي  Balance Due', money(fromMin(remainM(inv))), true]];
  }
  const terms = [['الدفع', inv.payment], ['التسليم', inv.delivery], ['الضمان', inv.warranty], ['ملاحظات', inv.invNotes],
    ...(!isTax ? [['تنبيه', 'هذه فاتورة مبدئية لأغراض الدفع المسبق / التخليص، وليست فاتورة ضريبية. This is not a tax invoice.']] : [])].filter(l => String(l[1] ?? '').trim());
  d.blocks[0] = { title: 'الشروط  ·  Terms', lines: terms };
  d.custSig = ['استلام العميل', 'Received by Customer'];
  d.sigName = prep; d.sigTitle = inv.preparedTitle ?? S.company.preparedTitle;
  return d;
}
async function exportInvoice(inv) { await previewDoc(invoiceDoc(inv), `${inv.number} ${inv.customer.name || ''}`.trim()); }

// ================= إنشاء PDF =================
function quoteDoc(q) {
  const C = S.company; const t = calc(q, q.totals.vat);
  const hasCode = t.lines.some(l => l.code);
  const terms = [['صلاحية العرض', `${q.validity} يوماً من تاريخ العرض (حتى ${fmtDate(addDays(q.date, q.validity))})`], ['الدفع', q.payment], ['التسليم', q.delivery], ['الضمان', q.warranty], ['ملاحظات', q.notes]].filter(l => String(l[1] ?? '').trim());
  const prep = q.preparedBy ?? C.preparedBy;
  return {
    company: C, accent: C.accent, number: q.number, title: { ar: 'عرض سعر', en: 'QUOTATION' },
    right: { title: 'العميل  ·  Customer', rows: [['الاسم', q.customer.name], ['الشركة', q.customer.company], ['عناية', q.customer.attn], ['الهاتف', q.customer.phone], ['البريد', q.customer.email], ['العنوان', q.customer.address]].filter(r => String(r[1] ?? '').trim()) },
    left: { title: 'بيانات العرض  ·  Details', rows: [['رقم العرض', q.number], ['التاريخ', fmtDate(q.date)], ['صالح حتى', fmtDate(addDays(q.date, q.validity))], ['مرجع العميل', q.custRef], ['الموضوع', q.subject], ['أعدّه', prep]].filter(r => String(r[1] ?? '').trim()) },
    columns: [
      { ar: 'م', en: '#', w: 54, get: (r, i) => String(i + 1) },
      ...(hasCode ? [{ ar: 'الكود', en: 'Code', w: 120, get: r => r.code || '' }] : []),
      { ar: 'الوصف', en: 'Description', flex: true, get: r => r.desc, sub: r => r.model },
      { ar: 'الكمية', en: 'Qty', w: 86, get: r => fq(r.qty) },
      { ar: 'الوحدة', en: 'Unit', w: 90, get: r => r.unit || '' },
      { ar: 'سعر الوحدة', en: 'Unit Price', w: 150, get: r => money(r.price) },
      { ar: 'الخصم', en: 'Disc.', w: 80, get: r => num(r.disc) ? fq(r.disc) + '%' : '-' },
      { ar: 'المبلغ', en: 'Amount', w: 160, get: r => money(r.net) },
    ],
    rows: t.lines,
    totals: [['المجموع  Subtotal', money(t.sub)], ...(t.extra ? [['خصم  Discount', '- ' + money(t.extra)], ['بعد الخصم  Net', money(t.taxable)]] : []), [`ضريبة القيمة المضافة ${t.vat}%  VAT`, money(t.vatAmt)], [`الإجمالي  Total (${C.currencyEn})`, money(t.total), true]],
    totalsNote: `جميع المبالغ بـ ${C.currency}${t.vat ? ` وتشمل ضريبة القيمة المضافة ${t.vat}%` : ''}.\nعدد البنود: ${t.lines.length} · إجمالي الكميات: ${fq(t.lines.reduce((s, l) => s + num(l.qty), 0))}`,
    words: C.words !== false ? [amountAr(t.total, C.currencyEn, dec()), amountEn(t.total, C.currencyEn, dec())] : null,
    blocks: [{ title: 'الشروط والأحكام  ·  Terms & Conditions', lines: terms }, C.bank ? { title: 'بيانات البنك  ·  Bank Details', lines: C.bank.split('\n').filter(Boolean).map(l => ['', l]) } : null],
    signature: true, sigName: prep, sigTitle: q.preparedTitle ?? C.preparedTitle,
  };
}
async function exportQuote(q) { await previewDoc(quoteDoc(q), `${q.number} ${q.customer.name || ''}`.trim()); }
async function previewDoc(doc, name) {
  progress('جاري تجهيز الملف');
  await new Promise(r => setTimeout(r, 30));
  try {
    const pages = await renderDoc(doc);
    const fname = name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() + '.pdf';
    const blob = await canvasesToPdf(pages, name);
    const imgs = pages.map(c => c.toDataURL('image/jpeg', 0.85));
    unlock();
    modal(`<h2>📄 ${esc(fname)}</h2><div class="muted small" style="margin-bottom:8px">${pages.length} صفحة · ${(blob.size / 1024).toFixed(0)} KB</div>
      ${window.claude ? `<button class="btn g block" id="pDl" style="margin-bottom:12px">⤓ حفظ PDF على الجهاز</button>` : `<div class="grid g3" style="margin-bottom:12px"><button class="btn g" id="pDl">⤓ تحميل PDF</button><button class="btn o" id="pSh">مشاركة</button><button class="btn o" id="pPr">طباعة</button></div>`}
      <div class="pdfpages">${imgs.map(s => `<img src="${s}" alt="">`).join('')}</div>
      <button class="btn block" id="pX">إغلاق</button>`);
    $('#pDl').onclick = () => { download(blob, fname); toast('تم تحميل الملف'); };
    if ($('#pSh')) $('#pSh').onclick = async () => {
      const file = new File([blob], fname, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); } catch { } }
      else { download(blob, fname); toast('المشاركة غير مدعومة هنا — تم تحميل الملف'); }
    };
    if ($('#pPr')) $('#pPr').onclick = () => { $('#printArea').innerHTML = imgs.map(s => `<img src="${s}">`).join(''); setTimeout(() => window.print(), 300); };
    $('#pX').onclick = closeModal;
  } catch (e) { console.error(e); unlock(); modal(`<h2>تعذر إنشاء الملف</h2><div class="banner bad">${esc(e.message)}</div><button class="btn block" id="eX">إغلاق</button>`); $('#eX').onclick = closeModal; }
}

// ================= الاستيراد والقارئ =================
const IMP = () => import('./importer.js');
// القارئ الذكي: داخل Claude يعمل بحساب المستخدم بدون مفتاح، وخارجه بمفتاح API إن وُجد
let CLAUDE = null, DLS = null;
if (window.claude?.use) {
  window.claude.use('sample').then(async s => { if (!s) return; const lim = await s.limits().catch(() => null); CLAUDE = { s, maxCount: lim?.images?.maxCount || 0 }; if (['import', 'impdoc', 'settings'].includes(UI.view)) render(); }).catch(() => { });
  window.claude.use('downloads').then(d => { DLS = d; }).catch(() => { });
}
const aiOK = () => !!CLAUDE || !!S.company.aiKey;
const useAI = () => !!CLAUDE || (S.company.ocrEngine === 'ai' && !!S.company.aiKey);
const aiName = () => CLAUDE ? 'القارئ الذكي (عبر Claude — بدون مفتاح)' : 'القارئ الذكي';
async function aiRead({ images = [], text = '' }) {
  const imp = await IMP();
  if (CLAUDE) {
    if (images.length && !CLAUDE.maxCount) throw new Error('قراءة الصور غير متاحة هنا — افتح التطبيق من رابطه داخل Claude');
    return imp.aiReadClaude(CLAUDE.s, { images, text, maxCount: CLAUDE.maxCount || 20, onPart: (i, n) => n > 1 && progress('القارئ الذكي يقرأ المستند', `الجزء ${i} من ${n}`) });
  }
  return imp.aiRead({ images, text, key: S.company.aiKey, model: S.company.aiModel });
}
const noAI = () => { closeModal(); UI.setTab = 'reader'; go('settings'); toast('القارئ الذكي يعمل مجاناً داخل Claude — أو أدخل مفتاحاً هنا', 3500); };
const KIND = { pdf: '📄 PDF', images: '📷 صور', docx: '📝 Word', text: '✍️ نص' };
function vImport() {
  const C = S.company;
  return `<div class="grid g2">
    <label class="drop" for="inPdf"><b>📄 ملف PDF</b><span class="muted small">نصي أو ممسوح ضوئياً</span></label>
    <label class="drop" for="inImg"><b>📷 صور / كاميرا</b><span class="muted small">مطبوع، ممسوح، أو خط يد</span></label>
    <label class="drop" for="inDoc"><b>📝 مستند Word / نص</b><span class="muted small">DOCX · TXT · CSV</span></label>
    <button class="drop" data-act="paste" style="font:inherit;color:inherit"><b>✍️ لصق نص</b><span class="muted small">من واتساب أو بريد</span></button>
   </div>
   <input type="file" id="inPdf" accept="application/pdf,.pdf" class="hidden">
   <input type="file" id="inImg" accept="image/*" multiple class="hidden">
   <input type="file" id="inDoc" accept=".docx,.txt,.csv,text/plain,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document" class="hidden">
   <div class="banner info small" style="margin-top:12px">🔎 القارئ الحالي للصور والملفات الممسوحة: <b>${useAI() ? aiName() + ' — يقرأ خط اليد' : 'القارئ المدمج (مطبوع وممسوح)'}</b><span class="sp"></span><button class="btn sm o" data-act="rset">تغيير</button></div>
   <div class="card"><h3>📁 المستندات المستوردة <span class="n">${S.imports.length}</span></h3>
   <div class="list">${S.imports.slice().reverse().map(f => `<div class="it" data-imp="${f.id}"><div class="m"><b>${esc(f.meta?.company || f.name)}</b><span class="muted">${KIND[f.kind || 'pdf']} · ${esc(f.meta?.docNo || f.name)} · ${fmtDate(f.meta?.date || f.date)} · ${f.rows?.length || 0} بند ${f.reviewed ? '· <span class="okc">مُراجَع</span>' : ''}</span></div><span class="badge ${f.check === 'ok' ? 'b-ok' : f.check === 'diff' ? 'b-warn' : 'b-new'}">${f.check === 'ok' ? 'مطابق' : f.check === 'diff' ? 'فروقات' : 'نص'}</span></div>`).join('') || '<div class="muted">لم يتم استيراد أي مستند بعد.</div>'}</div></div>`;
}
function bindImport() {
  const view = $('#view');
  $('#inPdf').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) importPdf(f); };
  $('#inImg').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) prepImages(fs); };
  $('#inDoc').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) importDoc(f); };
  view.onclick = e => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'paste') pasteText();
    if (a === 'rset') { UI.setTab = 'reader'; go('settings'); }
    const i = e.target.closest('[data-imp]'); if (i) { UI.imp = i.dataset.imp; UI.impTab = 'review'; go('impdoc'); }
  };
}
function importError(err) { console.error(err); unlock(); modal(`<h2>تعذر قراءة المستند</h2><div class="banner bad">${esc(err.message || err)}</div><button class="btn block" id="eX">إغلاق</button>`); $('#eX').onclick = closeModal; }
async function finishImport(rec, fileData) {
  const imp = await IMP();
  if (!rec.rows) { const p = imp.parseLines(rec.lines); rec.rows = p.rows; rec.totals = p.totals; }
  const auto = imp.extractMeta(rec.lines);
  rec.meta = { ...auto, ...Object.fromEntries(Object.entries(rec.meta || {}).filter(([, v]) => v)) };
  rec.rows = rec.rows.map(r => ({ ...r, id: r.id || uid() }));
  rec.cur = rec.meta.currency || rec.cur || 'OMR';
  rec.check = rec.rows.length ? (checkImport(rec).ok ? 'ok' : 'diff') : 'text';
  if (fileData !== undefined) await DB.put('files', rec.id, fileData);
  const i = S.imports.findIndex(x => x.id === rec.id); if (i >= 0) S.imports[i] = rec; else S.imports.push(rec);
  await save('imports');
  unlock(); closeModal(); UI.imp = rec.id; UI.impTab = 'review'; go('impdoc');
  toast(`تم: ${rec.lines.length} سطر · ${rec.rows.length} بند${rec.meta.company ? ' · ' + rec.meta.company : ''}`, 3200);
}
const newRec = (name, kind) => ({ id: uid(), name: name.replace(/\.(pdf|docx|txt|csv|jpe?g|png|heic|webp)$/i, ''), kind, date: todayISO(), created: nowStr(), pages: 1, lines: [], reviewed: false });
async function importPdf(f) {
  progress('جاري قراءة الملف', f.name);
  try {
    const imp = await IMP(); const buf = await f.arrayBuffer();
    const pdf = await imp.openPdf(buf.slice(0));
    const rec = newRec(f.name, 'pdf'); rec.pages = pdf.numPages;
    const textLines = await imp.extractLines(pdf);
    // الصفحات الممسوحة ضوئياً = صفحات بلا نص رقمي تقريباً
    const chars = {}; textLines.forEach(l => chars[l.page] = (chars[l.page] || 0) + l.text.replace(/\s/g, '').length);
    const scanned = Array.from({ length: pdf.numPages }, (_, i) => i + 1).filter(p => (chars[p] || 0) < 40);
    rec.lines = textLines.filter(l => !scanned.includes(l.page)); rec.engine = 'text'; rec.scannedPages = scanned.length;
    const blob = new Blob([buf], { type: 'application/pdf' });
    if (scanned.length) {
      const C = S.company;
      try {
        if (useAI()) {
          progress('القارئ الذكي يقرأ الملف الممسوح', `${scanned.length} صفحة`);
          const cs = await imp.pdfToCanvases(pdf, 1568, scanned);
          const out = await aiRead({ images: cs.map(c => c.toDataURL('image/jpeg', 0.88)) });
          Object.assign(rec, out, { engine: 'ai' });
        } else {
          progress('ملف ممسوح ضوئياً', `تجهيز ${scanned.length} صفحة للقراءة...`);
          const cs = await imp.pdfToCanvases(pdf, 2400, scanned, true);
          const t = { lines: [] }; await ocrInto(t, cs, imp, scanned);
          rec.lines = [...rec.lines, ...t.lines].sort((a, b) => a.page - b.page); rec.confidence = t.confidence; rec.engine = rec.lines.length && textLines.length ? 'mixed' : 'ocr';
        }
      } catch (err) {
        await finishImport(rec, blob);
        unlock();
        modal(`<h2>الملف ممسوح ضوئياً</h2><div class="banner warn">حُفظ الملف، لكن تعذرت قراءته الآن: ${esc(err.message)}</div>
          <div class="muted small" style="margin-bottom:10px">القارئ المدمج يحتاج اتصالاً بالإنترنت في أول استخدام فقط. تأكد من الاتصال ثم اضغط إعادة القراءة.</div>
          <div class="grid"><button class="btn g" id="rr1">🔎 إعادة القراءة الآن</button><button class="btn o" id="rr2">✨ القارئ الذكي (خط اليد)</button><button class="btn" id="rr3">إغلاق</button></div>`);
        $('#rr1').onclick = () => reread(rec, 'builtin');
        $('#rr2').onclick = () => { if (!aiOK()) noAI(); else reread(rec, 'ai'); };
        $('#rr3').onclick = closeModal;
        return;
      }
    }
    await finishImport(rec, blob);
  } catch (err) { importError(err); }
}
async function importDoc(f) {
  progress('جاري قراءة المستند', f.name);
  try {
    const imp = await IMP(); let rec;
    if (/\.docx$/i.test(f.name)) { rec = newRec(f.name, 'docx'); rec.lines = await imp.docxToLines(await f.arrayBuffer()); }
    else if (/\.doc$/i.test(f.name)) throw new Error('صيغة Word القديمة (.doc) غير مدعومة — احفظ الملف بصيغة .docx أو PDF');
    else { rec = newRec(f.name, 'text'); rec.text = await f.text(); rec.lines = imp.textToLines(rec.text); }
    rec.engine = 'text';
    await finishImport(rec, f);
  } catch (err) { importError(err); }
}
function pasteText() {
  modal(`<h2>✍️ لصق نص</h2><div class="muted small" style="margin-bottom:8px">الصق عرض سعر أو طلب عميل (سطر لكل بند). مثال: <span class="num">مولد 60 KVA | 2 | 3150</span></div>
   <input id="ptName" placeholder="اسم المستند (اختياري)" style="margin-bottom:8px"><textarea id="ptText" style="min-height:220px" dir="auto"></textarea>
   <div class="row" style="margin-top:10px"><button class="btn p sp" id="ptGo">قراءة وتنظيم</button><button class="btn o sp" id="ptX">إلغاء</button></div>`);
  $('#ptX').onclick = closeModal;
  $('#ptGo').onclick = async () => {
    const text = $('#ptText').value; if (!text.trim()) return toast('الصق النص أولاً');
    const imp = await IMP(); const rec = newRec($('#ptName').value.trim() || 'نص ملصوق ' + fmtDate(todayISO()), 'text');
    rec.text = text; rec.lines = imp.textToLines(text); rec.engine = 'text';
    await finishImport(rec, new Blob([text], { type: 'text/plain' }));
  };
}
// تجهيز الصور: تدوير + تحسين قبل القراءة
async function prepImages(files) {
  const imp = await IMP();
  const items = [];
  for (const f of files) { const url = await fileToDataURL(f); try { items.push({ f, url, img: await imp.loadImage(url), rot: 0 }); } catch { toast('تعذر فتح ' + f.name); } }
  if (!items.length) return;
  const C = S.company;
  const draw = () => {
    $('#thumbs').innerHTML = items.map((it, i) => `<div style="position:relative;background:#fff;border-radius:12px;padding:6px;border:1px solid var(--line)"><canvas data-th="${i}" style="width:100%;border-radius:8px;display:block"></canvas>
      <div class="row" style="justify-content:center;margin-top:6px"><button class="btn sm o" data-rot="${i}" data-d="-90">⟲</button><button class="btn sm o" data-rot="${i}" data-d="90">⟳</button><button class="x" data-rm="${i}">×</button></div></div>`).join('');
    items.forEach((it, i) => { const c = imp.prepareCanvas(it.img, it.rot, $('#enh').checked, 500); const t = $(`[data-th="${i}"]`); t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(c, 0, 0); });
  };
  modal(`<h2>📷 تجهيز الصور (${items.length})</h2>
    <div class="muted small" style="margin-bottom:8px">اجعل النص في وضع مستقيم باستخدام أزرار التدوير. يمكنك إضافة عدة صفحات.</div>
    <div class="grid g2" id="thumbs"></div>
    <label class="row" style="margin:12px 2px;color:var(--ink);font-size:14px"><input type="checkbox" id="enh" checked style="width:auto"> تحسين الصورة (إزالة الظلال وزيادة الوضوح)</label>
    <label>محرك القراءة</label><select id="eng"><option value="builtin">القارئ المدمج — مجاني (مطبوع وممسوح)</option><option value="ai" ${useAI() ? 'selected' : ''} ${aiOK() ? '' : 'disabled'}>القارئ الذكي — خط اليد ${CLAUDE ? '(عبر Claude بدون مفتاح)' : C.aiKey ? '' : '(متاح داخل Claude)'}</option></select>
    <input id="imgName" placeholder="اسم المستند (اختياري)" style="margin-top:10px">
    <div class="row" style="margin-top:12px"><button class="btn g sp" id="goOcr">🔎 ابدأ القراءة</button><button class="btn o sp" id="ix">إلغاء</button></div>`);
  draw();
  $('#enh').onchange = draw;
  $('#thumbs').onclick = e => {
    const r = e.target.closest('[data-rot]'); if (r) { const it = items[+r.dataset.rot]; it.rot = (it.rot + +r.dataset.d + 360) % 360; draw(); }
    const m = e.target.closest('[data-rm]'); if (m) { items.splice(+m.dataset.rm, 1); if (!items.length) closeModal(); else draw(); }
  };
  $('#ix').onclick = closeModal;
  $('#goOcr').onclick = async () => {
    const eng = $('#eng').value, enh = $('#enh').checked;
    const rec = newRec($('#imgName').value.trim() || items[0].f.name || 'صورة', 'images'); rec.pages = items.length; rec.rots = items.map(i => i.rot);
    try {
      if (eng === 'ai') {
        progress('القارئ الذكي يقرأ المستند', 'قراءة خط اليد والجداول...');
        const imgs = items.map(it => imp.prepareCanvas(it.img, it.rot, false, 1568).toDataURL('image/jpeg', 0.88));
        Object.assign(rec, await aiRead({ images: imgs })); rec.engine = 'ai';
      } else {
        await ocrInto(rec, items.map(it => imp.prepareCanvas(it.img, it.rot, enh, 2200)), imp);
      }
      await finishImport(rec, { kind: 'images', blobs: items.map(i => i.f) });
    } catch (err) { importError(err); }
  };
}
async function ocrInto(rec, canvases, imp, pageNums) {
  progress('جاري القراءة الضوئية', 'تحميل محرك القراءة...', 0);
  const r = await imp.ocrCanvases(canvases, p => {
    const msg = p.status === 'recognizing text' ? `قراءة الصفحة ${p.page} من ${p.pages}` : (/load|initial/.test(p.status) ? 'تحميل محرك القراءة (أول مرة فقط)...' : p.status);
    progress('جاري القراءة الضوئية', msg, ((p.page - 1) + (p.status === 'recognizing text' ? p.p : 0)) / p.pages);
  }, pageNums);
  rec.lines = r.lines; rec.confidence = r.confidence; rec.engine = 'ocr'; rec.rows = undefined;
}
// إعادة القراءة لمستند محفوظ (بمحرك مختلف)
async function reread(rec, eng) {
  const imp = await IMP(); const C = S.company;
  try {
    const data = await DB.get('files', rec.id);
    let canvases = [];
    if (rec.kind === 'pdf') { const pdf = await imp.openPdf(await data.arrayBuffer()); canvases = await imp.pdfToCanvases(pdf, eng === 'ai' ? 1568 : 2400, null, eng !== 'ai'); }
    else if (rec.kind === 'images') { for (let i = 0; i < data.blobs.length; i++) { const img = await imp.loadImage(await fileToDataURL(data.blobs[i])); canvases.push(imp.prepareCanvas(img, rec.rots?.[i] || 0, eng !== 'ai', eng === 'ai' ? 1568 : 2200)); } }
    if (eng === 'ai') {
      progress('القارئ الذكي يقرأ المستند', 'قراءة خط اليد والجداول...');
      const text = canvases.length ? '' : rec.lines.map(l => l.cells.join(' | ')).join('\n');
      const out = await aiRead({ images: canvases.map(c => c.toDataURL('image/jpeg', 0.88)), text });
      Object.assign(rec, out, { engine: 'ai', meta: out.meta });
    } else {
      if (!canvases.length) throw new Error('هذا المستند نصي — لا يحتاج قراءة ضوئية');
      await ocrInto(rec, canvases, imp); rec.meta = {};
    }
    rec.reviewed = false;
    await finishImport(rec);
  } catch (err) { importError(err); }
}

function checkImport(rec) {
  const rows = rec.rows.map(r => { const comp = fromMin(Math.round(num(r.qty) * toMin(r.price))); const has = r.stated != null && r.stated !== ''; const ok = !has || Math.abs(comp - num(r.stated)) <= 0.5 / FAC() + 1e-9 + (dec() < 3 ? 0 : 0.0005); return { ...r, comp, ok, has }; });
  const subM = rows.reduce((s, r) => s + toMin(r.comp), 0); const sub = fromMin(subM);
  const T = rec.totals || {};
  const disc = num(T.disc);
  const vatPct = T.vatPct ?? (T.vat != null && sub - disc ? rnd((T.vat / (sub - disc)) * 100, 2) : num(effVars().vat));
  const vat = fromMin(Math.round((subM - toMin(disc)) * vatPct / 100));
  const grand = rnd(sub - disc + (T.vat != null || T.vatPct != null ? vat : 0));
  const checks = [];
  if (T.sub != null) checks.push(['المجموع', T.sub, sub]);
  if (T.disc != null) checks.push(['الخصم', T.disc, disc]);
  if (T.vat != null) checks.push([`الضريبة ${fq(vatPct)}%`, T.vat, vat]);
  if (T.grand != null) checks.push(['الإجمالي النهائي', T.grand, grand]);
  const tol = 0.011;
  const ok = rows.length > 0 && rows.every(r => r.ok) && checks.every(c => Math.abs(num(c[1]) - c[2]) <= tol);
  return { rows, sub, disc, vat, vatPct, grand, checks, ok, tol, rowsBad: rows.filter(r => !r.ok).length };
}
const META_F = [['company', 'الجهة المُصدِرة'], ['docNo', 'رقم المستند'], ['date', 'تاريخ المستند'], ['phone', 'الهاتف'], ['email', 'البريد'], ['vatNo', 'الرقم الضريبي'], ['crNo', 'السجل التجاري'], ['to', 'موجّه إلى'], ['toPhone', 'هاتف المستلم']];
function vImpDoc() {
  const rec = S.imports.find(f => f.id === UI.imp); if (!rec) { UI.view = 'import'; return vImport(); }
  const tab = UI.impTab; const M = rec.meta || {};
  let body = '';
  if (tab === 'view') body = `<div class="row" style="margin-bottom:10px"><button class="btn sm o" data-z="-">－</button><button class="btn sm o" data-z="+">＋</button><span class="muted small sp">المستند الأصلي</span></div><div class="pdfpages" id="pdfPages" style="overflow-x:auto"><div style="text-align:center;padding:30px"><span class="spin"></span></div></div>`;
  if (tab === 'text') body = rec.lines.length ? `<div class="readable" id="rd"></div>` : `<div class="banner warn">لم يُستخرج نص من هذا المستند. استخدم "إعادة القراءة" في تبويب المراجعة.</div>`;
  if (tab === 'review') {
    const c = checkImport(rec);
    const eng = { text: 'نص رقمي', ocr: 'قراءة ضوئية', mixed: 'نص رقمي + قراءة ضوئية', ai: 'القارئ الذكي' }[rec.engine] || '';
    body = `
    <details class="card" ${M.company || M.docNo ? '' : 'open'}><summary style="cursor:pointer"><h3 style="margin:0">🏷️ بيانات المستند <span class="n">${esc([M.company, M.docNo, fmtDate(M.date)].filter(Boolean).join(' · ') || 'اضغط للتعبئة')}</span></h3></summary>
      <div class="grid g2" style="margin-top:10px">${META_F.map(([k, l]) => `<div><label>${l}</label><input data-m="${k}" ${k === 'date' ? 'type="date"' : 'dir="auto"'} value="${esc(M[k] || '')}"></div>`).join('')}
      <div><label>العملة</label><select id="rCur">${['OMR', 'USD', 'EUR', 'AED'].map(x => `<option ${rec.cur === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
      <div class="muted small" style="margin-top:8px">${KIND[rec.kind || 'pdf']} · ${rec.pages} صفحة · ${eng}${rec.confidence ? ` · دقة القراءة التقديرية <b class="${rec.confidence >= 85 ? 'okc' : 'warnc'}">${rec.confidence}%</b>` : ''}</div>
      ${(rec.engine === 'ocr' || rec.engine === 'mixed') && rec.confidence && rec.confidence < 85 ? '<div class="banner warn small" style="margin-top:8px">دقة القراءة منخفضة — قارن الأرقام بالأصل، أو أعد القراءة بالقارئ الذكي.</div>' : ''}
      ${rec.kind === 'pdf' || rec.kind === 'images' ? `<div class="row" style="margin-top:8px"><button class="btn sm o" data-act="re-builtin">🔎 إعادة القراءة (المدمج)</button><button class="btn sm o" data-act="re-ai">✨ إعادة القراءة (الذكي — خط اليد)</button></div>` : `<div class="row" style="margin-top:8px"><button class="btn sm o" data-act="re-ai">✨ تنظيم بالقارئ الذكي</button></div>`}
    </details>
    ${c.ok ? '<div class="banner ok">✔ جميع العمليات الحسابية في المستند صحيحة</div>' : rec.rows.length ? `<div class="banner warn">⚠ توجد فروقات: ${c.rowsBad} بند${c.checks.filter(x => Math.abs(num(x[1]) - x[2]) > c.tol).length ? ' + فروقات في المجاميع' : ''} — راجع الخانات المظللة وعدّلها</div>` : '<div class="banner info">لم يتم التعرف على بنود تلقائياً — أضفها يدوياً أو أعد القراءة.</div>'}
    ${c.rows.length ? `<div class="card"><h3>📋 البنود المقروءة <span class="n">${c.rows.length} بند · ${esc(rec.cur || 'OMR')}</span></h3><div class="tw"><table class="t sumt">
      <tr><th>م</th><th>الوصف</th><th>الكمية</th><th>السعر</th><th>المبلغ</th><th></th></tr>
      ${c.rows.map((r, i) => `<tr class="${r.ok ? '' : 'bad'}"><td>${i + 1}</td><td dir="auto" style="text-align:start">${esc(r.desc) || '<span class="muted">—</span>'}${r.unit ? `<div class="muted small">${esc(r.unit)}</div>` : ''}</td><td class="num">${fq(r.qty)}</td><td class="num">${money(r.price)}</td><td class="num"><b>${money(r.comp)}</b></td><td>${r.ok ? '<span class="okc">✔</span>' : '<span class="badc">✖</span>'}</td></tr>`).join('')}
      <tr class="tot"><td></td><td colspan="3">المجموع</td><td class="num"><b>${money(c.sub)}</b></td><td></td></tr>
      ${c.disc ? `<tr><td></td><td colspan="3">الخصم</td><td class="num">- ${money(c.disc)}</td><td></td></tr>` : ''}
      ${rec.totals?.vat != null || rec.totals?.vatPct != null ? `<tr><td></td><td colspan="3">الضريبة <span class="num">${fq(c.vatPct)}%</span></td><td class="num">${money(c.vat)}</td><td></td></tr>` : ''}
      <tr class="tot"><td></td><td colspan="3">الإجمالي</td><td class="num"><b>${money(c.grand)}</b></td><td></td></tr>
      </table></div></div>` : ''}
    <details ${c.ok ? '' : 'open'} class="card"><summary style="cursor:pointer;font-weight:800">✏️ تعديل البنود ${c.ok ? '' : '<span class="badc small">— يوجد ما يحتاج تصحيح</span>'}</summary><div style="margin-top:10px">
    ${c.rows.map((r, i) => `<div class="line" style="${r.ok ? '' : 'background:#fff8e8;border-color:#f0c56b'}">
      <div class="hd"><span class="idx">${i + 1}</span><input data-r="${i}" data-k="desc" dir="auto" value="${esc(r.desc)}" style="flex:1"><button class="x" data-rdel="${i}">×</button></div>
      <div class="grid" style="grid-template-columns:1fr 1fr 1fr">
        <div><label>الكمية</label><input data-r="${i}" data-k="qty" inputmode="decimal" value="${esc(r.qty)}"></div>
        <div><label>سعر الوحدة</label><input data-r="${i}" data-k="price" inputmode="decimal" value="${esc(r.price)}"></div>
        <div><label>في المستند</label><input data-r="${i}" data-k="stated" inputmode="decimal" value="${r.has ? esc(r.stated) : ''}" placeholder="—"></div></div>
      <div class="row small" style="margin-top:8px"><span class="${r.ok ? 'okc' : 'badc'}">المحسوب: <span class="num">${money(r.comp)}</span> ${r.ok ? (r.has ? '✔ مطابق' : '') : '✖ الفرق ' + `<span class="num">${money(num(r.stated) - r.comp)}</span>`}</span><span class="sp"></span>${!r.ok ? `<button class="btn sm o" data-fix="${i}">اعتماد المحسوب</button>` : ''}</div></div>`).join('')}
    <button class="btn sm o" data-act="radd" style="margin-top:2px">＋ إضافة بند</button></div></details>
    <div class="card" style="margin-top:12px"><h3>🧮 مراجعة المجاميع</h3>
      <div class="tw"><table class="t"><tr><th>البند</th><th>في المستند</th><th>المحسوب</th><th>الفرق</th></tr>
      ${rec.totals?.sub == null ? `<tr><td>مجموع البنود</td><td class="num">—</td><td class="num"><b>${money(c.sub)}</b></td><td></td></tr>` : ''}
      ${c.checks.map(([l, a, b]) => { const df = rnd(num(a) - b); return `<tr><td>${l}</td><td class="num">${money(a)}</td><td class="num">${money(b)}</td><td class="num ${Math.abs(df) <= c.tol ? 'okc' : 'badc'}">${Math.abs(df) <= c.tol ? '✔' : money(df)}</td></tr>`; }).join('')}
      </table></div>
      ${!c.checks.length ? '<div class="muted small" style="margin-top:6px">لم يُعثر على مجاميع مكتوبة في المستند للمقارنة.</div>' : ''}
    </div>
    <div class="card"><h3>⚡ الإجراءات</h3>
      <div class="grid"><button class="btn g" data-act="rpdf">📄 تصدير المستند منسقاً PDF</button>
      <div><label>عند التحويل لكوتيشن</label><select id="rMode"><option value="cost">الأسعار تكلفة مورد + هامش اليوم</option><option value="sell" ${rec.mode === 'sell' ? 'selected' : ''}>الأسعار كما هي</option><option value="catalog" ${rec.mode === 'catalog' ? 'selected' : ''}>طلب عميل — أسعار من قائمة المعدات</option></select></div>
      <label class="row" style="color:var(--ink);font-size:14px"><input type="checkbox" id="rCust" ${rec.asCustomer ? 'checked' : ''} style="width:auto"> المُرسِل عميل (طلب تسعير) — انقل بياناته كعميل</label>
      <button class="btn p" data-act="rquote">➜ تحويل إلى كوتيشن جديد</button>
      <button class="btn o" data-act="ritems">＋ حفظ الأسعار في قائمة المعدات (بتاريخ المستند)</button>
      <button class="btn ok" data-act="rdone">✔ اعتماد المراجعة</button>
      <button class="btn bad" data-act="rdel">🗑 حذف المستند</button></div>
    </div>`;
  }
  return `<div class="row" style="margin-bottom:10px"><button class="btn sm o" data-act="back">→ رجوع</button><b class="sp" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(M.company || rec.name)}</b></div>
   <div class="seg" id="iTabs"><button data-t="review" class="${tab === 'review' ? 'on' : ''}">مراجعة العمليات</button><button data-t="text" class="${tab === 'text' ? 'on' : ''}">نص منسق</button><button data-t="view" class="${tab === 'view' ? 'on' : ''}">الأصل</button></div>${body}`;
}
let zoom = 1;
function matchItem(desc) {
  const n = normName(desc); if (!n) return null;
  return S.items.find(i => normName(i.name) === n) || S.items.find(i => { const m = normName(i.name); return m.length > 3 && (n.includes(m) || m.includes(n)); }) || null;
}
async function bindImpDoc() {
  const rec = S.imports.find(f => f.id === UI.imp); if (!rec) return bindImport();
  $('#iTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { UI.impTab = b.dataset.t; render(); } };
  const view = $('#view');
  if (UI.impTab === 'view') {
    const draw = async () => {
      const box = $('#pdfPages');
      try {
        const data = await DB.get('files', rec.id); if (!data) throw new Error('الملف الأصلي غير موجود');
        const imp = await IMP();
        if (rec.kind === 'pdf') await imp.renderPages(await imp.openPdf(await data.arrayBuffer()), box, zoom);
        else if (rec.kind === 'images') {
          box.innerHTML = '';
          for (let i = 0; i < data.blobs.length; i++) { const img = await imp.loadImage(await fileToDataURL(data.blobs[i])); const c = imp.prepareCanvas(img, rec.rots?.[i] || 0, false, 1600); c.style.width = (zoom * 100) + '%'; box.appendChild(c); }
        } else { const t = rec.kind === 'text' ? (rec.text || await data.text()) : rec.lines.map(l => l.cells.join('  |  ')).join('\n'); box.innerHTML = `<pre class="readable" dir="auto" style="white-space:pre-wrap;font-size:${14 * zoom}px">${esc(t)}</pre>`; }
      } catch (e) { box.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
    };
    draw();
    view.onclick = e => { const z = e.target.closest('[data-z]'); if (z) { zoom = Math.max(.6, Math.min(3, zoom + (z.dataset.z === '+' ? .25 : -.25))); draw(); } if (e.target.closest('[data-act="back"]')) go('import'); };
    return;
  }
  if (UI.impTab === 'text' && rec.lines.length) { const imp = await IMP(); $('#rd').innerHTML = imp.readableHtml(rec.lines, esc); }
  const rerender = () => { const y = window.scrollY; const f = document.activeElement; const sel = f?.dataset?.r != null ? `[data-r="${f.dataset.r}"][data-k="${f.dataset.k}"]` : null; render(); window.scrollTo(0, y); if (sel) { const el = $(sel); el?.focus(); try { el?.setSelectionRange(el.value.length, el.value.length); } catch { } } };
  view.oninput = e => {
    const el = e.target;
    if (el.dataset.m) { rec.meta = rec.meta || {}; rec.meta[el.dataset.m] = el.value; clearTimeout(view._m); view._m = setTimeout(() => save('imports'), 400); return; }
    if (el.dataset.r == null) return;
    const r = rec.rows[+el.dataset.r];
    if (el.dataset.k === 'desc') r.desc = el.value; else if (el.dataset.k === 'stated') r.stated = el.value.trim() === '' ? null : num(el.value); else r[el.dataset.k] = num(el.value);
    clearTimeout(view._t); view._t = setTimeout(() => { rec.check = checkImport(rec).ok ? 'ok' : 'diff'; save('imports'); rerender(); }, 800);
  };
  view.onchange = e => {
    if (e.target.id === 'rCur') { rec.cur = e.target.value; save('imports'); }
    if (e.target.id === 'rMode') { rec.mode = e.target.value; save('imports'); }
    if (e.target.id === 'rCust') { rec.asCustomer = e.target.checked; save('imports'); }
  };
  view.onclick = async e => {
    const d = e.target.closest('[data-rdel]'); if (d) { rec.rows.splice(+d.dataset.rdel, 1); save('imports'); rerender(); return; }
    const fx = e.target.closest('[data-fix]'); if (fx) { const r = rec.rows[+fx.dataset.fix]; r.stated = fromMin(Math.round(num(r.qty) * toMin(r.price))); rec.check = checkImport(rec).ok ? 'ok' : 'diff'; save('imports'); rerender(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
    const cur = rec.cur || 'OMR'; const M = rec.meta || {};
    if (a === 'back') go('import');
    if (a === 're-builtin') reread(rec, 'builtin');
    if (a === 're-ai') { if (!aiOK()) noAI(); else reread(rec, 'ai'); }
    if (a === 'radd') { rec.rows.push({ id: uid(), desc: '', qty: 1, price: 0, stated: null, unit: '' }); save('imports'); rerender(); }
    if (a === 'rdone') { rec.reviewed = true; rec.check = checkImport(rec).ok ? 'ok' : 'diff'; save('imports'); toast('تم اعتماد المراجعة'); rerender(); }
    if (a === 'rdel' && await ask('حذف هذا المستند من التطبيق؟', 'حذف', true)) { await DB.del('files', rec.id); S.imports = S.imports.filter(f => f.id !== rec.id); save('imports'); go('import'); }
    if (a === 'rpdf') reviewedPdf(rec);
    if (a === 'ritems') {
      const from = /^\d{4}-\d{2}-\d{2}$/.test(M.date || '') ? M.date : todayISO();
      let added = 0, updated = 0;
      for (const r of rec.rows) {
        if (!String(r.desc).trim() || !(num(r.price) > 0)) continue;
        const it = matchItem(r.desc);
        if (it) { it.prices = (it.prices || []).filter(p => p.from !== from); it.prices.push({ from, cost: num(r.price), currency: cur, src: M.company || rec.name }); updated++; }
        else { S.items.push({ id: uid(), code: '', name: r.desc, brand: '', model: '', unit: r.unit || 'حبة', cost: num(r.price), currency: cur, notes: 'من ' + (M.company || rec.name), prices: [{ from, cost: num(r.price), currency: cur, src: M.company || rec.name }] }); added++; }
      }
      save('items'); toast(`أصناف جديدة: ${added} · تحديث أسعار من ${fmtDate(from)}: ${updated}`, 3500);
    }
    if (a === 'rquote') {
      if (!draftEmpty(S.draft) && !await ask('يوجد كوتيشن غير مكتمل — استبداله؟', 'استبدال', true)) return;
      const dft = blankDraft(); const v = effVars(dft.date); const mode = rec.mode || 'cost';
      dft.lines = rec.rows.filter(r => String(r.desc).trim()).map(r => {
        const it = matchItem(r.desc);
        if (mode === 'catalog' && it) return { id: uid(), itemId: it.id, code: it.code || '', desc: it.name, model: [it.brand, it.model].filter(Boolean).join(' '), unit: it.unit || r.unit || 'حبة', qty: num(r.qty) || 1, price: sellPrice(it, dft.date), disc: '', cost: rnd(costOMR(it, dft.date)) };
        const c = num(r.price) * rate(cur, v);
        return { id: uid(), desc: r.desc, model: '', unit: r.unit || 'حبة', qty: num(r.qty) || 1, price: mode === 'catalog' ? '' : rnd(mode === 'cost' ? c * (1 + num(v.margin) / 100) : c), disc: '', cost: mode === 'cost' ? rnd(c) : 0 };
      });
      if (rec.asCustomer) { Object.assign(dft.customer, { name: M.company || '', phone: M.phone || '', email: M.email || '' }); dft.custRef = M.docNo || ''; const known = S.customers.find(x => normName(x.name) === normName(M.company)); if (known) Object.assign(dft.customer, { ...known }); }
      dft.subject = rec.asCustomer ? (M.docNo ? `بالإشارة إلى طلبكم رقم ${M.docNo}` : '') : '';
      dft.ref = `مصدر: ${M.company || rec.name}${M.docNo ? ' — رقم ' + M.docNo : ''}${M.date ? ' — ' + fmtDate(M.date) : ''} (داخلي، لا يظهر في PDF)`;
      S.draft = dft; save('draft'); go('new');
      toast(mode === 'catalog' && dft.lines.some(l => !l.price) ? 'بعض البنود غير موجودة في القائمة — أدخل أسعارها' : 'تم إنشاء كوتيشن من المستند — راجع البيانات', 3500);
    }
  };
}
function reviewedPdf(rec) {
  const c = checkImport(rec); const C = S.company; const cur = rec.cur || 'OMR'; const M = rec.meta || {};
  const doc = {
    company: C, accent: C.accent, number: M.docNo || '', title: { ar: 'مستند مُراجَع', en: 'REVIEWED DOCUMENT' },
    right: { title: 'المستند  ·  Source', rows: [['الجهة', M.company || rec.name], ['رقم المستند', M.docNo], ['التاريخ', fmtDate(M.date)], ['الهاتف', M.phone], ['الرقم الضريبي', M.vatNo], ['موجّه إلى', M.to]].filter(r => String(r[1] ?? '').trim()) },
    left: { title: 'المراجعة  ·  Review', rows: [['تاريخ المراجعة', fmtDate(todayISO())], ['النتيجة', c.ok ? 'العمليات صحيحة ✔' : `يوجد فروقات (${c.rowsBad} بند)`], ['العملة', cur], ['عدد البنود', String(c.rows.length)]] },
    columns: [
      { ar: 'م', en: '#', w: 54, get: (r, i) => String(i + 1) },
      { ar: 'الوصف', en: 'Description', flex: true, get: r => r.desc },
      { ar: 'الكمية', en: 'Qty', w: 86, get: r => fq(r.qty) },
      { ar: 'السعر', en: 'Price', w: 150, get: r => money(r.price) },
      { ar: 'في المستند', en: 'Stated', w: 160, get: r => r.has ? money(r.stated) : '—' },
      { ar: 'المحسوب', en: 'Computed', w: 160, get: r => money(r.comp), color: r => r.ok ? '#1f7a45' : '#c62828' },
    ],
    rows: c.rows,
    totals: [...(c.checks.some(x => x[0] === 'المجموع') ? [] : [['مجموع البنود المحسوب', money(c.sub)]]), ...c.checks.map(([l, a, b]) => [`${l} (المستند: ${money(a)})`, money(b) + (Math.abs(num(a) - b) <= c.tol ? '  ✔' : '  ✖')]), [`الإجمالي المحسوب (${cur})`, money(c.checks.find(x => x[0] === 'الإجمالي النهائي')?.[2] ?? c.grand), true]],
    totalsNote: c.ok ? 'تمت مراجعة جميع العمليات الحسابية وهي مطابقة.' : 'الأرقام باللون الأحمر لا تطابق ما ورد في المستند الأصلي.',
    blocks: [{ title: 'ملاحظات المراجعة', lines: c.rows.filter(r => !r.ok).map(r => ['', `${r.desc}: المستند ${money(r.stated)} — الصحيح ${money(r.comp)} (الفرق ${money(num(r.stated) - r.comp)})`]) }],
    signature: false,
  };
  previewDoc(doc, `مراجعة ${M.company || rec.name}`);
}

// ================= الإعدادات =================
function vSettings() {
  const tab = UI.setTab;
  const tabs = [['company', 'الشركة'], ['months', 'الأشهر والأيام'], ['items', 'المعدات'], ['customers', 'العملاء'], ['reader', 'القارئ'], ['backup', 'نسخ احتياطي']];
  let body = '';
  const C = S.company;
  if (tab === 'company') {
    const f = (k, l, t = 'text', ex = '') => `<div><label>${l}</label><input data-c="${k}" type="${t}" value="${esc(C[k])}" ${ex}></div>`;
    body = `<div class="card"><h3>🏢 بيانات الشركة (تظهر تلقائياً في كل عرض)</h3><div class="grid g2">
      ${f('nameAr', 'اسم الشركة بالعربي')}${f('nameEn', 'اسم الشركة بالإنجليزي', 'text', 'dir="ltr"')}${f('crNo', 'السجل التجاري')}${f('vatNo', 'الرقم الضريبي', 'text', 'dir="ltr"')}
      ${f('phone', 'الهاتف', 'tel')}${f('email', 'البريد', 'email', 'dir="ltr"')}${f('website', 'الموقع', 'text', 'dir="ltr"')}${f('prefix', 'بادئة رقم العرض', 'text', 'dir="ltr"')}${f('invPrefix', 'بادئة الفاتورة الضريبية', 'text', 'dir="ltr"')}${f('piPrefix', 'بادئة الفاتورة المبدئية', 'text', 'dir="ltr"')}${f('dueDays', 'مهلة سداد الفاتورة (يوم)', 'number', 'min="0"')}
      ${f('preparedBy', 'معدّ العروض (الاسم)')}${f('preparedTitle', 'المسمى الوظيفي')}</div>
      <div style="margin-top:10px"><label>العنوان</label><input data-c="address" value="${esc(C.address)}"></div>
      <div style="margin-top:10px"><label>بيانات البنك (كل سطر منفصل)</label><textarea data-c="bank" dir="auto">${esc(C.bank)}</textarea></div>
      <div class="grid g3" style="margin-top:10px">${f('currency', 'العملة (عربي)')}<div><label>رمز العملة</label><select data-c="currencyEn">${['OMR', 'AED', 'SAR', 'USD'].map(x => `<option ${C.currencyEn === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>${f('dec', 'الخانات العشرية', 'number', 'min="0" max="3"')}</div>
      <label class="row" style="margin:10px 2px;color:var(--ink);font-size:14px"><input type="checkbox" data-cb="words" ${C.words !== false ? 'checked' : ''} style="width:auto"> كتابة المبلغ بالحروف (عربي وإنجليزي) في PDF</label>
      <div class="grid g2"><div><label>لون التصميم في PDF</label><input data-c="accent" type="color" value="${esc(C.accent)}" style="height:44px;padding:4px"></div><div></div>
      <div><label>الشعار</label><div class="row">${C.logo ? `<img src="${C.logo}" style="height:44px;border-radius:8px;background:#fff">` : ''}<label class="btn sm o" style="margin:0">رفع<input type="file" accept="image/*" data-img="logo" class="hidden"></label>${C.logo ? '<button class="btn sm bad" data-rmimg="logo">حذف</button>' : ''}</div></div>
      <div><label>الختم / التوقيع</label><div class="row">${C.stamp ? `<img src="${C.stamp}" style="height:44px;border-radius:8px;background:#fff">` : ''}<label class="btn sm o" style="margin:0">رفع<input type="file" accept="image/*" data-img="stamp" class="hidden"></label>${C.stamp ? '<button class="btn sm bad" data-rmimg="stamp">حذف</button>' : ''}</div></div></div>
      <button class="btn p block" style="margin-top:12px" data-act="sample">معاينة نموذج PDF</button></div>`;
  }
  if (tab === 'months') {
    const k = UI.monthEdit || mkey(); const v = monthVars(k);
    const f = (key, l, ex = 'inputmode="decimal"') => `<div><label>${l}</label><input data-v="${key}" value="${esc(v[key])}" ${ex}></div>`;
    const ms = Object.keys(S.months).sort().reverse();
    const days = dayChanges(k);
    body = `<div class="card"><h3>📅 متغيرات الشهر</h3>
      <div><label>الشهر</label><input type="month" id="mPick" value="${k}"></div>
      ${!v.reviewed ? `<div class="banner warn" style="margin-top:10px">${v.copiedFrom ? `منسوخة تلقائياً من آخر قيم ${monthLabel(v.copiedFrom)}` : 'قيم افتراضية'} — عدّلها ثم اضغط حفظ.</div>` : '<div class="banner ok" style="margin-top:10px">✔ تمت مراجعة متغيرات هذا الشهر</div>'}
      <div class="grid g3" style="margin-top:6px">${f('margin', 'هامش الربح %')}${f('vat', 'الضريبة %')}${f('validity', 'صلاحية العرض (يوم)', 'inputmode="numeric"')}
      ${f('usd', 'سعر الدولار USD')}${f('eur', 'سعر اليورو EUR')}${f('aed', 'سعر الدرهم AED')}</div>
      <div class="muted small" style="margin:6px 2px">أسعار الصرف = قيمة العملة الأجنبية بـ ${esc(C.currency)}. سعر البيع = التكلفة × سعر الصرف × (1 + الهامش).</div>
      <div class="grid" style="margin-top:8px">
        <div><label>شروط الدفع الافتراضية</label><textarea data-v="payment">${esc(v.payment)}</textarea></div>
        <div><label>مدة التسليم الافتراضية</label><textarea data-v="delivery">${esc(v.delivery)}</textarea></div>
        <div><label>الضمان الافتراضي</label><textarea data-v="warranty">${esc(v.warranty)}</textarea></div>
        <div><label>ملاحظات افتراضية</label><textarea data-v="notes">${esc(v.notes)}</textarea></div>
      </div>
      <button class="btn ok block" style="margin-top:12px" data-act="msave">✔ حفظ متغيرات ${monthLabel(k)}</button></div>
      <div class="card"><h3>🗓️ تغييرات حسب الأيام <span class="n">${monthLabel(k)}</span></h3>
        <div class="muted small" style="margin-bottom:8px">كل تغيير يسري من يومه حتى نهاية الشهر أو حتى التغيير التالي. الخانات الفارغة تبقى على قيمة الشهر.</div>
        ${days.length ? `<div class="tw"><table class="t"><tr><th>من يوم</th>${DAY_FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}<th></th></tr>
        ${days.map(d => `<tr><td><b>${fmtDate(d)}</b>${S.days[d].note ? `<br><span class="muted small">${esc(S.days[d].note)}</span>` : ''}</td>${DAY_FIELDS.map(([f]) => `<td class="num">${S.days[d][f] !== '' && S.days[d][f] != null ? esc(S.days[d][f]) : '<span class="muted">—</span>'}</td>`).join('')}<td><button class="btn sm o" data-dedit="${d}">تعديل</button></td></tr>`).join('')}</table></div>` : '<div class="muted">لا توجد تغييرات يومية لهذا الشهر.</div>'}
        <button class="btn p block" style="margin-top:10px" data-act="dadd">＋ تغيير من يوم محدد</button>
      </div>
      <div class="card"><h3>الأشهر المسجلة</h3><div class="tw"><table class="t"><tr><th>الشهر</th><th>الهامش</th><th>الضريبة</th><th>الدولار</th><th>أيام</th><th>العروض</th></tr>
      ${ms.map(m => { const x = S.months[m]; return `<tr data-m="${m}" style="cursor:pointer"><td>${monthLabel(m)} ${x.reviewed ? '' : '<span class="warnc">•</span>'}</td><td class="num">${x.margin}%</td><td class="num">${x.vat}%</td><td class="num">${x.usd}</td><td>${dayChanges(m).length}</td><td>${S.quotes.filter(q => mkey(q.date) === m).length}</td></tr>`; }).join('')}</table></div></div>`;
  }
  if (tab === 'items') {
    const s = normName(UI.itemQ); const today = todayISO();
    const its = S.items.filter(it => !s || normName(it.name + ' ' + it.code + ' ' + it.model + ' ' + it.brand).includes(s));
    body = `<div class="card"><div class="row"><input id="iQ" class="sp" placeholder="بحث في المعدات..." value="${esc(UI.itemQ)}" style="flex:1"><button class="btn p" data-act="iadd">＋ صنف</button></div></div>
      <div class="card"><h3>⚙️ قائمة المعدات <span class="n">أسعار اليوم ${fmtDate(today)}</span></h3><div class="list">${its.map(it => { const p = priceAt(it, today); return `<div class="it" data-item="${it.id}"><div class="m"><b>${esc(it.name)}</b><span class="muted">${esc([it.code, it.brand, it.model].filter(Boolean).join(' · '))} · تكلفة <span class="num">${fq(p.cost)} ${p.currency}</span>${p.from ? ` منذ ${fmtDate(p.from)}` : ''}${(it.prices || []).length ? ` · ${(it.prices || []).length} سعر مسجّل` : ''}</span></div><div style="text-align:left"><b class="num">${money(sellPrice(it, today))}</b><br><span class="muted small">سعر البيع</span></div></div>`; }).join('') || '<div class="muted">لا توجد معدات. أضف أول صنف.</div>'}</div></div>`;
  }
  if (tab === 'customers') {
    const s = normName(UI.custQ);
    const cs = S.customers.filter(c => !s || normName(c.name + ' ' + c.company + ' ' + c.phone).includes(s)).sort((a, b) => (b.last || '').localeCompare(a.last || ''));
    body = `<div class="card"><div class="row"><input id="cQ" placeholder="بحث في العملاء..." value="${esc(UI.custQ)}" style="flex:1"><button class="btn p" data-act="cadd">＋ عميل</button></div></div>
      <div class="card"><h3>👥 العملاء المحفوظون <span class="n">${S.customers.length}</span></h3><div class="muted small" style="margin-bottom:6px">يُحفظ كل عميل تلقائياً عند حفظ عرض له، ويُعبّأ تلقائياً في المرات القادمة.</div>
      <div class="list">${cs.map(c => `<div class="it" data-cust="${c.id}"><div class="m"><b>${esc(c.name)}</b><span class="muted">${esc([c.company, c.phone].filter(Boolean).join(' · '))}</span></div><span class="muted small">${c.uses || 0} عرض${c.last ? '<br>' + fmtDate(c.last) : ''}</span></div>`).join('') || '<div class="muted">لا يوجد عملاء بعد.</div>'}</div></div>`;
  }
  if (tab === 'reader') {
    body = `<div class="card"><h3>🔎 قارئ المستندات</h3>
      ${CLAUDE ? `<div class="banner ok" style="display:block"><b>✔ القارئ الذكي مفعّل مجاناً</b><br><span class="small">التطبيق مفتوح داخل Claude، فيقرأ الصور والملفات الممسوحة وخط اليد بحسابك في Claude — بدون مفتاح وبدون أي اشتراك إضافي. عند أول قراءة يطلب Claude الإذن مرة واحدة: اضغط "سماح".</span></div>`
      : `<div class="banner info" style="display:block"><b>القارئ المدمج — مجاني ويعمل الآن</b><br><span class="small">يقرأ المطبوع والممسوح ضوئياً بالعربي والإنجليزي على الجهاز (يحتاج إنترنت أول مرة فقط). لخط اليد والصور الصعبة افتح نسخة التطبيق داخل Claude — القراءة فيها مجانية بحسابك بدون مفتاح.</span></div>`}
      <div class="muted small">مهما كان القارئ، تبقى خطوة "مراجعة العمليات" إلزامية: كل رقم مقروء يُعاد حسابه ويُقارن قبل استخدامه.</div>
      ${CLAUDE ? '' : `<details style="margin-top:12px"><summary class="muted small" style="cursor:pointer">خيار متقدم: مفتاح API (اختياري — غير مطلوب)</summary>
      <select data-c="ocrEngine" style="margin-top:8px"><option value="builtin" ${C.ocrEngine !== 'ai' ? 'selected' : ''}>القارئ المدمج</option><option value="ai" ${C.ocrEngine === 'ai' ? 'selected' : ''}>القارئ الذكي بمفتاح</option></select>
      <input data-c="aiKey" type="password" dir="ltr" value="${esc(C.aiKey)}" placeholder="sk-ant-... (اختياري)" autocomplete="off" style="margin-top:8px">
      <input data-c="aiModel" dir="ltr" value="${esc(C.aiModel)}" style="margin-top:8px"></details>`}</div>`;
  }
  if (tab === 'backup') {
    body = `<div class="card"><h3>💾 النسخ الاحتياطي</h3><div class="muted" style="margin-bottom:10px">جميع البيانات محفوظة على هذا الجهاز فقط. صدّر نسخة احتياطية بانتظام.</div>
      <div class="grid"><button class="btn p" data-act="bexp">⤓ تصدير نسخة احتياطية</button><label class="btn o">⤒ استعادة من نسخة<input type="file" accept=".json,application/json" id="bImp" class="hidden"></label>
      <button class="btn bad" data-act="wipe">حذف جميع البيانات</button></div></div>
      <div class="card"><h3>ℹ️ حول التطبيق</h3><div class="muted">سهول الحبيبة للتجارة — الإصدار ${VER}<br>يعمل بدون إنترنت ويُثبت على الهاتف كتطبيق.</div>
      ${credit()}<div class="grid g2"><a class="btn o" href="https://wa.me/96894705916" target="_blank">💬 واتساب</a><a class="btn o" href="mailto:walzainn@gmail.com">✉ البريد</a></div>
      <div class="muted small" style="text-align:center;margin-top:8px">لطلب تصميم تطبيق: walzainn@gmail.com</div></div>`;
  }
  return `<div class="seg scroll" id="sTabs">${tabs.map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>${body}`;
}
function bindSettings() {
  $('#sTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { UI.setTab = b.dataset.t; render(); } };
  $('#sTabs .on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  const view = $('#view');
  const searchRerender = (id) => { clearTimeout(view._q); view._q = setTimeout(() => { render(); const i = $(id); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 350); };
  view.oninput = e => {
    const el = e.target;
    if (el.dataset.c && el.tagName !== 'SELECT') { S.company[el.dataset.c] = el.type === 'number' ? num(el.value) : el.value; clearTimeout(view._c); view._c = setTimeout(() => save('company'), 400); }
    if (el.id === 'iQ') { UI.itemQ = el.value; searchRerender('#iQ'); }
    if (el.id === 'cQ') { UI.custQ = el.value; searchRerender('#cQ'); }
  };
  view.onchange = async e => {
    const el = e.target;
    if (el.dataset.c && el.tagName === 'SELECT') { S.company[el.dataset.c] = el.value; save('company'); }
    if (el.dataset.cb) { S.company[el.dataset.cb] = el.checked; save('company'); }
    if (el.dataset.img && el.files[0]) { S.company[el.dataset.img] = await readImage(el.files[0], el.dataset.img === 'logo' ? 500 : 400); save('company'); render(); }
    if (el.id === 'mPick' && el.value) { UI.monthEdit = el.value; render(); }
    if (el.id === 'bImp' && el.files[0]) {
      try {
        const data = JSON.parse(await el.files[0].text());
        if (!data.app || data.app !== 'equip-quote') throw new Error('الملف ليس نسخة احتياطية لهذا التطبيق');
        if (!await ask(`استعادة النسخة (${data.quotes?.length || 0} عرض، ${data.customers?.length || 0} عميل)؟ ستُستبدل البيانات الحالية.`, 'استعادة', true)) return;
        const key = S.company.aiKey;
        for (const k of KEYS) if (data[k] !== undefined) S[k] = data[k];
        S.company = { ...DEF_COMPANY, ...S.company, aiKey: key };
        await save(...KEYS); render(); toast('تمت الاستعادة');
      } catch (err) { toast('خطأ: ' + err.message, 3500); }
    }
  };
  view.onclick = async e => {
    const rm = e.target.closest('[data-rmimg]'); if (rm) { S.company[rm.dataset.rmimg] = ''; save('company'); render(); return; }
    const m = e.target.closest('[data-m]'); if (m) { UI.monthEdit = m.dataset.m; render(); window.scrollTo(0, 0); return; }
    const it = e.target.closest('[data-item]'); if (it) { itemForm(S.items.find(x => x.id === it.dataset.item), render); return; }
    const cu = e.target.closest('[data-cust]'); if (cu) { custForm(S.customers.find(x => x.id === cu.dataset.cust)); return; }
    const de = e.target.closest('[data-dedit]'); if (de) { dayForm(de.dataset.dedit); return; }
    const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
    if (a === 'msave') {
      const k = UI.monthEdit || mkey(); const v = S.months[k];
      $$('[data-v]').forEach(i => { v[i.dataset.v] = ['payment', 'delivery', 'warranty', 'notes'].includes(i.dataset.v) ? i.value : num(i.value); });
      v.reviewed = true; delete v.copiedFrom; await save('months');
      if (S.draft && mkey(S.draft.date) === k) { repriceDraft(false); save('draft'); }
      toast(`تم حفظ متغيرات ${monthLabel(k)}`); render();
    }
    if (a === 'dadd') dayForm(null);
    if (a === 'iadd') itemForm(null, render);
    if (a === 'cadd') custForm(null);
    if (a === 'sample') previewDoc(quoteDoc(sampleQuote()), 'نموذج عرض سعر');
    if (a === 'bexp') {
      const data = { app: 'equip-quote', ver: VER, exported: new Date().toISOString() }; for (const k of KEYS) data[k] = S[k];
      data.company = { ...S.company, aiKey: '' };
      download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `نسخة-كوتيشن-${todayISO()}.json`); toast('تم التصدير');
    }
    if (a === 'wipe' && await ask('حذف جميع البيانات نهائياً من هذا الجهاز؟', 'حذف الكل', true)) { await DB.clear('kv'); await DB.clear('files'); S = fresh(); render(); toast('تم حذف البيانات'); }
  };
}
function dayForm(date) {
  const k = UI.monthEdit || mkey(); const isNew = !date;
  const d = date ? S.days[date] : {}; const base = monthVars(k);
  const first = `${k}-01`;
  const lastDay = (() => { const [y, m] = k.split('-').map(Number); return `${k}-${pad(new Date(y, m, 0).getDate())}`; })();
  const defDate = date || (todayISO().slice(0, 7) === k ? todayISO() : first);
  modal(`<h2>🗓️ ${isNew ? 'تغيير من يوم محدد' : 'تعديل تغيير ' + fmtDate(date)}</h2>
    <label>يسري من تاريخ</label><input type="date" id="dDate" min="${first}" max="${lastDay}" value="${defDate}">
    <div class="grid g3" style="margin-top:10px">${DAY_FIELDS.map(([f, l]) => `<div><label>${l}</label><input data-df="${f}" inputmode="decimal" value="${esc(d[f] ?? '')}" placeholder="${esc(base[f])}"></div>`).join('')}</div>
    <label style="margin-top:10px">ملاحظة</label><input id="dNote" value="${esc(d.note || '')}" placeholder="مثال: ارتفاع سعر الدولار">
    <div class="muted small" style="margin:8px 2px">الخانة الفارغة = بدون تغيير (قيمة الشهر ظاهرة بالرمادي).</div>
    <div class="row"><button class="btn ok sp" id="dSave">حفظ</button>${isNew ? '' : '<button class="btn bad" id="dDel">حذف</button>'}<button class="btn o sp" id="dX">إلغاء</button></div>`);
  $('#dX').onclick = closeModal;
  $('#dSave').onclick = async () => {
    const nd = $('#dDate').value; if (!nd || nd.slice(0, 7) !== k) return toast('اختر تاريخاً داخل ' + monthLabel(k));
    const o = { note: $('#dNote').value.trim() }; let any = false;
    $$('[data-df]').forEach(i => { const v = i.value.trim(); o[i.dataset.df] = v === '' ? '' : num(v); if (v !== '') any = true; });
    if (!any) return toast('أدخل قيمة واحدة على الأقل');
    if (date && date !== nd) delete S.days[date];
    S.days[nd] = o; await save('days');
    if (S.draft && mkey(S.draft.date) === k) { repriceDraft(false); save('draft'); }
    closeModal(); render(); toast(`تم حفظ تغيير ${fmtDate(nd)}`);
  };
  if (!isNew) $('#dDel').onclick = async () => { delete S.days[date]; await save('days'); closeModal(); render(); toast('تم الحذف'); };
}
function custForm(c) {
  const isNew = !c; c = c || { id: uid(), name: '', company: '', attn: '', phone: '', email: '', address: '', uses: 0 };
  const F = [['name', 'الاسم *'], ['company', 'الشركة'], ['attn', 'عناية'], ['phone', 'الهاتف'], ['email', 'البريد'], ['address', 'العنوان']];
  modal(`<h2>${isNew ? 'عميل جديد' : 'تعديل عميل'}</h2><div class="grid g2">${F.map(([k, l]) => `<div><label>${l}</label><input data-cf="${k}" dir="auto" value="${esc(c[k])}"></div>`).join('')}</div>
    <div class="row" style="margin-top:12px"><button class="btn ok sp" id="cfS">حفظ</button>${isNew ? '' : '<button class="btn p" id="cfQ">عرض جديد له</button><button class="btn bad" id="cfD">حذف</button>'}<button class="btn o sp" id="cfX">إلغاء</button></div>`);
  $('#cfX').onclick = closeModal;
  $('#cfS').onclick = () => { $$('[data-cf]').forEach(i => c[i.dataset.cf] = i.value.trim()); if (!c.name) return toast('الاسم مطلوب'); if (isNew) S.customers.push(c); save('customers'); closeModal(); render(); toast('تم الحفظ'); };
  if (!isNew) {
    $('#cfD').onclick = async () => { if (await ask('حذف العميل ' + c.name + '؟', 'حذف', true)) { S.customers = S.customers.filter(x => x.id !== c.id); save('customers'); render(); } };
    $('#cfQ').onclick = async () => { closeModal(); if (!draftEmpty(S.draft) && !await ask('يوجد كوتيشن غير مكتمل — استبداله؟', 'استبدال', true)) return; S.draft = blankDraft(); save('draft'); go('new'); fillCustomer(c); };
  }
}
function sampleQuote() {
  const v = effVars();
  return { number: 'QT-0000-000', date: todayISO(), validity: v.validity, subject: 'نموذج توضيحي', custRef: 'RFQ-1024', customer: { name: 'اسم العميل', company: 'شركة العميل', attn: 'م. مدير المشتريات', phone: '+968 9000 0000', email: '', address: 'مسقط' }, extraDisc: 0, payment: v.payment, delivery: v.delivery, warranty: v.warranty, notes: v.notes,
    lines: [{ code: 'GEN-100', desc: 'مولد كهربائي ديزل 100 كيلو فولت أمبير', model: 'Perkins', unit: 'حبة', qty: 2, price: 4850, disc: 0 }, { code: 'CMP-11', desc: 'ضاغط هواء صناعي', model: 'Atlas Copco GA11', unit: 'حبة', qty: 1, price: 3200, disc: 5 }, { code: 'FL-3T', desc: 'رافعة شوكية كهربائية 3 طن', model: 'Toyota', unit: 'حبة', qty: 1, price: 9800, disc: 0 }], totals: { vat: v.vat } };
}
function itemForm(it, after) {
  const isNew = !it; it = it || { id: uid(), code: '', name: '', brand: '', model: '', unit: 'حبة', cost: '', currency: 'OMR', sell: '', notes: '', prices: [] };
  const prices = JSON.parse(JSON.stringify(it.prices || []));
  const plist = () => prices.slice().sort((a, b) => a.from < b.from ? 1 : -1).map(p => `<div class="row small" style="padding:6px 0;border-bottom:1px solid var(--line)"><b>من ${fmtDate(p.from)}</b><span class="num">${fq(p.cost)} ${p.currency}</span>${num(p.sell) > 0 ? `<span>· بيع ثابت <span class="num">${money(p.sell)}</span></span>` : ''}<span class="muted">${esc(p.src || '')}</span><span class="sp"></span><button class="x" data-pdel="${p.from}">×</button></div>`).join('') || '<div class="muted small">لا توجد أسعار حسب الأيام — يُستخدم السعر الأساسي.</div>';
  modal(`<h2>${isNew ? 'صنف جديد' : 'تعديل صنف'}</h2><div class="grid g2">
    <div style="grid-column:1/-1"><label>اسم المعدة *</label><input id="fName" dir="auto" value="${esc(it.name)}"></div>
    <div><label>الكود</label><input id="fCode" dir="auto" value="${esc(it.code)}"></div><div><label>الماركة</label><input id="fBrand" dir="auto" value="${esc(it.brand)}"></div>
    <div><label>الموديل</label><input id="fModel" dir="auto" value="${esc(it.model)}"></div><div><label>الوحدة</label><input id="fUnit" value="${esc(it.unit)}"></div>
    <div><label>سعر التكلفة الأساسي</label><input id="fCost" inputmode="decimal" value="${esc(it.cost)}"></div>
    <div><label>عملة التكلفة</label><select id="fCur">${['OMR', 'USD', 'EUR', 'AED'].map(c => `<option ${it.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div style="grid-column:1/-1"><label>سعر بيع ثابت (اختياري — يتجاوز الهامش)</label><input id="fSell" inputmode="decimal" value="${esc(it.sell || '')}" placeholder="اتركه فارغاً لحساب السعر بالهامش"></div>
    <div style="grid-column:1/-1"><label>ملاحظات</label><input id="fNotes" value="${esc(it.notes)}"></div></div>
    <div class="banner info" style="margin-top:10px" id="fSellInfo"></div>
    <div class="card" style="margin-top:4px"><h3>📈 الأسعار حسب الأيام</h3><div id="pList">${plist()}</div>
      <div class="grid" style="grid-template-columns:1.3fr 1fr .9fr;margin-top:8px"><input type="date" id="npFrom" value="${todayISO()}"><input id="npCost" inputmode="decimal" placeholder="التكلفة"><select id="npCur">${['OMR', 'USD', 'EUR', 'AED'].map(c => `<option ${it.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <input id="npSell" inputmode="decimal" placeholder="سعر بيع ثابت لهذه الفترة (اختياري)" style="margin-top:8px">
      <button class="btn sm p" id="npAdd" style="margin-top:8px">＋ إضافة سعر يسري من هذا التاريخ</button></div>
    <div class="row"><button class="btn ok sp" id="fSave">حفظ</button>${isNew ? '' : '<button class="btn bad" id="fDel">حذف</button>'}<button class="btn o sp" id="fX">إلغاء</button></div>`);
  const tmp = () => ({ cost: $('#fCost').value, currency: $('#fCur').value, sell: $('#fSell').value, prices });
  const upd = () => { const d = todayISO(); $('#fSellInfo').innerHTML = `سعر البيع اليوم ${fmtDate(d)}: <b class="num">${money(sellPrice(tmp(), d))}</b> ${esc(S.company.currency)}`; };
  upd(); ['#fCost', '#fSell'].forEach(s => $(s).oninput = upd); $('#fCur').onchange = upd;
  $('#npAdd').onclick = () => {
    const from = $('#npFrom').value, cost = $('#npCost').value.trim(), sell = $('#npSell').value.trim();
    if (!from || (cost === '' && sell === '')) return toast('أدخل التاريخ والتكلفة أو سعر البيع');
    const i = prices.findIndex(p => p.from === from); const p = { from, cost: cost === '' ? num($('#fCost').value) : num(cost), currency: $('#npCur').value, sell: sell === '' ? '' : num(sell) };
    if (i >= 0) prices[i] = p; else prices.push(p);
    $('#pList').innerHTML = plist(); $('#npCost').value = ''; $('#npSell').value = ''; upd();
  };
  $('#pList').onclick = e => { const d = e.target.closest('[data-pdel]'); if (d) { const i = prices.findIndex(p => p.from === d.dataset.pdel); prices.splice(i, 1); $('#pList').innerHTML = plist(); upd(); } };
  $('#fX').onclick = closeModal;
  $('#fSave').onclick = () => {
    if (!$('#fName').value.trim()) return toast('اسم المعدة مطلوب');
    Object.assign(it, { name: $('#fName').value.trim(), code: $('#fCode').value.trim(), brand: $('#fBrand').value.trim(), model: $('#fModel').value.trim(), unit: $('#fUnit').value.trim(), cost: num($('#fCost').value), currency: $('#fCur').value, sell: $('#fSell').value.trim() === '' ? '' : num($('#fSell').value), notes: $('#fNotes').value, prices });
    if (isNew) S.items.push(it); save('items');
    if (S.draft) { repriceDraft(false); save('draft'); }
    closeModal(); after && after(); toast('تم الحفظ');
  };
  if (!isNew) $('#fDel').onclick = async () => { if (await ask('حذف ' + it.name + '؟', 'حذف', true)) { S.items = S.items.filter(x => x.id !== it.id); save('items'); after && after(); } };
}

// ================= فاتورة الشهر (تأجير المعدة الشهري) =================
// بيانات العقد كما في مستندات الشركة: الفاتورة + التايم شيت + أمر الشراء — تُعدَّل من "بيانات العقد"
function defMonthly() {
  return {
    co: { nameAr: 'ربـوع حبـروت للمشاريـع', nameEn: 'RABOA HABROUT ENTERPRISES', cr: '1496130', tel: '99433526', gsm: '+968 99433526', pobox: '20', pc: '618', email: 'adam793w@gmail.com', beneficiary: 'RUBUA HABROUT', account: '', bankName: 'BANK MUSCAT', branch: 'ADAM', stamp: '', logo: '' },
    client: { name: 'Sohool Al Habiba Trading LLC', pobox: '1985', pc: '133', cr: '1042317', tel: '93333618', country: 'Sultanate of Oman' },
    po: 'SAH/HIRE/RHP/2604', item: 'SUPPLY OF JCB 4CX - WITH OPERATOR', reg: '651 YS', uom: 'Hours', rate: 4.3, vat: 0, vatShow: 5,
    ts: { header: 'SOHOOL AL HABIBA TRADING LLC   سهول الحبيبة للتجارة ش.م.م', name: '651 YS JCB', designation: 'HIRE JCB', site: 'QLM', company: 'HIRED', sup: '', job: '', civil: '', preparedBy: '', in: '6.30AM', out: '5.30PM', lunch: '1hour', friOut: '11.30AM', friLunch: '-', normal: 10, friday: 5, offDay: 5 },
    tsMode: 'auto', lastInv: 'RHE 47/48/2026',
    months: { '2026-10': { invNo: 'RHE 47/48/2026', invDate: '2026-10-31', over: {}, issued: true, hours: 285, amount: 1225.5, note: 'من ملف الشركة' } },
  };
}
const MP = () => import('./monthpdf.js');
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const lastDay = mk => { const [y, m] = mk.split('-').map(Number); return `${mk}-${pad(new Date(y, m, 0).getDate())}`; };
function monthRec(mk) {
  const c = S.monthly;
  if (!c.months[mk]) c.months[mk] = { invNo: c.lastInv || '', invDate: lastDay(mk), over: {}, issued: false, fresh: true };
  return c.months[mk];
}
let MPmod = null;
function vMonthly() {
  const c = S.monthly; const mk = UI.mMonth || (UI.mMonth = prevMonth()); const m = monthRec(mk);
  if (!MPmod) { MP().then(x => { MPmod = x; render(); }); return '<div style="text-align:center;padding:40px"><span class="spin"></span></div>'; }
  const T = MPmod.totals(mk, c, m.over); const first = MPmod.weekday(mk, 1);
  const hist = Object.entries(c.months).filter(([, r]) => r.issued).sort((a, b) => b[0].localeCompare(a[0]));
  const st = { P: '', A: 'غ', H: 'ع', SL: 'م', AL: 'إ', B: 'عطل' };
  const sameInv = m.fresh && m.invNo === c.lastInv && hist.some(([k]) => k !== mk);
  return `
  <div class="mhero"><div class="sp"><div class="muted small">فاتورة الشهر · <span dir="ltr">${esc(c.ts.name || c.reg)}</span></div><b style="font-size:16px;line-height:1.3" dir="ltr">${esc(c.client.name)}</b></div>
    <input type="month" id="mM" value="${mk}" style="width:auto;font-weight:800"></div>
  ${m.issued ? `<div class="banner ok small">✔ صدر ملف ${MPmod.monthName(mk)} ${mk.slice(0, 4)} — تقدر تعدّل وتصدره من جديد</div>` : ''}
  <div class="stats">
    <div class="stat"><span>الساعات</span><b class="num">${T.hours}</b></div>
    <div class="stat"><span>المبلغ (ر.ع)</span><b class="num">${MPmod.omr(T.total)}</b></div>
    <div class="stat"><span>أيام العمل</span><b class="num">${T.present}</b></div>
  </div>
  <div class="card" style="margin-top:12px"><div class="grid g2">
    <div><label>رقم الفاتورة ${sameInv ? '<span class="badc">— غيّره</span>' : ''}</label><input id="mInv" dir="ltr" value="${esc(m.invNo)}" style="${sameInv ? 'border-color:#e8a33d;background:#fff8e8' : ''}"></div>
    <div><label>تاريخ الفاتورة</label><input type="date" id="mDate" value="${esc(m.invDate)}"></div></div>
    <div class="muted small" style="margin-top:8px"><span class="num">${T.hours}</span> ساعة × <span class="num">${MPmod.omr(c.rate)}</span> = <b class="num">${MPmod.omr(T.sub)}</b> ر.ع ${Number(c.vat) ? `+ ضريبة ${c.vat}%` : '· بدون ضريبة'}</div></div>
  <div class="card"><h3>🗓️ أيام ${MPmod.monthName(mk)} <span class="n">اضغط على أي يوم لتغييره</span></h3>
    <div class="cal">${['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'].map(d => `<div class="cw">${d}</div>`).join('')}
    ${'<div></div>'.repeat(first)}${T.days.map(d => `<button class="cd ${d.st !== 'P' ? 'off' : d.fri ? 'fri' : ''} ${m.over[d.d] ? 'ch' : ''}" data-day="${d.d}"><b>${d.d}</b><span>${d.st === 'P' ? d.h + 'س' : st[d.st] || d.st}</span></button>`).join('')}</div>
    <div class="row small muted" style="margin-top:8px;flex-wrap:wrap;gap:10px"><span>عادي ${c.ts.normal} ساعات</span><span>· الجمعة ${c.ts.friday}</span><span class="sp"></span>${Object.keys(m.over).length ? '<button class="btn sm o" data-act="mreset">↺ رجوع للافتراضي</button>' : ''}</div></div>
  <div class="card"><h3>📎 مرفقات الملف</h3>
    <div class="list">
      <div class="it"><div class="m"><b>التايم شيت</b><span class="muted">${m.tsFile ? 'النسخة الموقّعة المرفقة (' + m.tsFile + ')' : 'يُنشأ تلقائياً من الأيام أعلاه'}</span></div>
        <div class="row">${m.tsFile ? '<button class="btn sm o" data-act="mtsrm">إلغاء</button>' : ''}<label class="btn sm o" style="margin:0">${m.tsFile ? 'تغيير' : 'إرفاق الموقّع'}<input type="file" id="mTs" accept="image/*,application/pdf,.pdf" multiple class="hidden"></label></div></div>
      <div class="it"><div class="m"><b>أمر الشراء ${esc(c.po)}</b><span class="muted">${c.poFile ? 'مرفق (' + c.poFile + ') — يُضاف كل شهر تلقائياً' : 'ارفعه مرة وحدة فقط'}</span></div>
        <label class="btn sm ${c.poFile ? 'o' : 'g'}" style="margin:0">${c.poFile ? 'تغيير' : 'رفع'}<input type="file" id="mPo" accept="image/*,application/pdf,.pdf" multiple class="hidden"></label></div>
    </div></div>
  <button class="btn g block" data-act="missue" style="padding:16px;font-size:17px">📄 إصدار ملف الشهر</button>
  <div class="muted small" style="text-align:center;margin:6px 0 14px">فاتورة + تايم شيت ${c.poFile ? '+ أمر الشراء' : ''} في ملف PDF واحد</div>
  ${hist.length ? `<div class="card"><h3>🧾 الأشهر السابقة</h3><div class="list">${hist.map(([k, r]) => `<div class="it" data-mon="${k}"><div class="m"><b>${MPmod.monthName(k)} ${k.slice(0, 4)}</b><span class="muted num">${esc(r.invNo)} · ${r.hours} ساعة</span></div><b class="num">${MPmod.omr(r.amount)}</b></div>`).join('')}</div></div>` : ''}
  <details class="card"><summary style="cursor:pointer;font-weight:800">⚙️ بيانات العقد والشركة <span class="muted small">(تُعبّأ مرة وحدة)</span></summary>${monthlySettings()}</details>
  ${credit()}`;
}
function monthlySettings() {
  const c = S.monthly;
  const f = (path, l, ex = '') => { const v = path.split('.').reduce((a, k) => a?.[k], c); return `<div><label>${l}</label><input data-mp="${path}" value="${esc(v ?? '')}" ${ex}></div>`; };
  return `<div style="margin-top:10px">
    <h4>العقد</h4><div class="grid g2">${f('po', 'رقم أمر الشراء (PO)', 'dir="ltr"')}${f('rate', 'السعر للساعة (ر.ع)', 'inputmode="decimal" dir="ltr"')}
      <div style="grid-column:1/-1">${f('item', 'وصف البند', 'dir="ltr"')}</div>${f('reg', 'رقم اللوحة / المعدة', 'dir="ltr"')}${f('uom', 'الوحدة', 'dir="ltr"')}
      ${f('vat', 'الضريبة % (0 = بدون)', 'inputmode="decimal"')}${f('ts.normal', 'ساعات اليوم العادي', 'inputmode="decimal"')}${f('ts.friday', 'ساعات الجمعة', 'inputmode="decimal"')}</div>
    <h4>العميل</h4><div class="grid g2">${f('client.name', 'الاسم', 'dir="ltr"')}${f('client.cr', 'السجل التجاري', 'dir="ltr"')}${f('client.pobox', 'ص.ب', 'dir="ltr"')}${f('client.pc', 'الرمز البريدي', 'dir="ltr"')}${f('client.tel', 'الهاتف', 'dir="ltr"')}${f('client.country', 'الدولة', 'dir="ltr"')}</div>
    <h4>شركتك (ترويسة الفاتورة)</h4><div class="grid g2">${f('co.nameAr', 'الاسم بالعربي')}${f('co.nameEn', 'الاسم بالإنجليزي', 'dir="ltr"')}${f('co.cr', 'السجل التجاري', 'dir="ltr"')}${f('co.tel', 'الهاتف', 'dir="ltr"')}${f('co.gsm', 'النقال', 'dir="ltr"')}${f('co.email', 'البريد', 'dir="ltr"')}${f('co.pobox', 'ص.ب', 'dir="ltr"')}${f('co.pc', 'الرمز البريدي', 'dir="ltr"')}</div>
    <h4>البنك</h4><div class="grid g2">${f('co.beneficiary', 'اسم المستفيد', 'dir="ltr"')}${f('co.account', 'رقم الحساب', 'dir="ltr" inputmode="numeric"')}${f('co.bankName', 'البنك', 'dir="ltr"')}${f('co.branch', 'الفرع', 'dir="ltr"')}</div>
    <h4>التايم شيت</h4><div class="grid g2">${f('ts.header', 'رأس الصفحة')}${f('ts.name', 'NAME', 'dir="ltr"')}${f('ts.designation', 'DESIGNATION', 'dir="ltr"')}${f('ts.site', 'WORK SITE', 'dir="ltr"')}${f('ts.company', 'COMPANY NAME', 'dir="ltr"')}${f('ts.sup', 'SUP/PTW NAME', 'dir="ltr"')}${f('ts.in', 'وقت الدخول', 'dir="ltr"')}${f('ts.out', 'وقت الخروج', 'dir="ltr"')}${f('ts.friOut', 'خروج يوم الجمعة', 'dir="ltr"')}${f('ts.lunch', 'استراحة الغداء', 'dir="ltr"')}${f('ts.preparedBy', 'PREPARED BY', 'dir="ltr"')}</div>
    <h4>الختم والشعار</h4><div class="grid g2">
      <div><label>الختم مع التوقيع</label><div class="row">${c.co.stamp ? `<img src="${c.co.stamp}" style="height:44px;border-radius:6px;background:#fff">` : ''}<label class="btn sm o" style="margin:0">رفع<input type="file" accept="image/*" data-mimg="stamp" class="hidden"></label>${c.co.stamp ? '<button class="btn sm bad" data-mrm="stamp">حذف</button>' : ''}</div></div>
      <div><label>الشعار (اختياري)</label><div class="row">${c.co.logo ? `<img src="${c.co.logo}" style="height:44px;border-radius:6px;background:#fff">` : ''}<label class="btn sm o" style="margin:0">رفع<input type="file" accept="image/*" data-mimg="logo" class="hidden"></label>${c.co.logo ? '<button class="btn sm bad" data-mrm="logo">حذف</button>' : ''}</div></div></div>
  </div>`;
}
async function filesToPages(files) { // صور أو PDF → صفحات A4
  const mp = await MP(), imp = await IMP(); const out = [];
  for (const f of files) {
    if (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name || '')) { const pdf = await imp.openPdf(await f.arrayBuffer()); for (const c of await imp.pdfToCanvases(pdf, 1600)) out.push(mp.pageFromImage(c)); }
    else out.push(mp.pageFromImage(await imp.loadImage(await fileToDataURL(f))));
  }
  return out;
}
async function issueMonth() {
  const c = S.monthly, mk = UI.mMonth, m = monthRec(mk);
  if (!String(m.invNo).trim()) return toast('اكتب رقم الفاتورة');
  const other = Object.entries(c.months).find(([k, r]) => k !== mk && r.issued && r.invNo === m.invNo);
  if (other && !await ask(`رقم الفاتورة ${m.invNo} مستخدم في ${other[0]}. تكمل بنفس الرقم؟`, 'أكمل', true)) return;
  progress('جاري تجهيز ملف الشهر');
  try {
    const mp = await MP(); const T = mp.totals(mk, c, m.over);
    const pages = [await mp.renderInvoice(c, m, mk)];
    const ts = m.tsFile && await DB.get('files', 'm-ts-' + mk);
    if (ts?.blobs?.length) pages.push(...await filesToPages(ts.blobs)); else pages.push(mp.renderTimesheet(c, m, mk));
    const po = c.poFile && await DB.get('files', 'm-po');
    if (po?.blobs?.length) pages.push(...await filesToPages(po.blobs));
    Object.assign(m, { issued: true, fresh: false, hours: T.hours, amount: T.total, at: nowStr() }); c.lastInv = m.invNo;
    await save('monthly');
    const name = `Invoice ${mp.monthName(mk)} ${mk.slice(0, 4)} ${m.invNo}`.replace(/\//g, '-');
    const blob = await canvasesToPdf(pages, name); const imgs = pages.map(p => p.toDataURL('image/jpeg', 0.8));
    unlock(); render();
    modal(`<h2>📄 ملف ${mp.monthName(mk)} جاهز</h2><div class="muted small" style="margin-bottom:8px">${pages.length} صفحات · ${T.hours} ساعة · <b class="num">${mp.omr(T.total)}</b> ر.ع</div>
      <div class="grid g2" style="margin-bottom:12px"><button class="btn g" id="pDl">⤓ حفظ PDF</button><button class="btn o" id="pWa">💬 رسالة واتساب</button></div>
      <div class="pdfpages">${imgs.map(s => `<img src="${s}" alt="">`).join('')}</div><button class="btn block" id="pX">إغلاق</button>`);
    $('#pDl').onclick = () => { download(blob, name.replace(/[^\p{L}\p{N} ._-]/gu, '') + '.pdf'); toast('تم الحفظ'); };
    $('#pWa').onclick = () => openLink(`https://wa.me/?text=${encodeURIComponent(`${c.client.name}\nInvoice ${m.invNo} — ${mp.monthName(mk)} ${mk.slice(0, 4)}\nPO: ${c.po}\n${c.item} (${c.reg})\nTotal hours: ${T.hours}\nAmount: OMR ${mp.omr(T.total)}`)}`);
    $('#pX').onclick = closeModal;
  } catch (e) { console.error(e); unlock(); modal(`<h2>تعذر تجهيز الملف</h2><div class="banner bad">${esc(e.message || e)}</div><button class="btn block" id="eX">إغلاق</button>`); $('#eX').onclick = closeModal; }
}
function dayEdit(d) {
  const c = S.monthly, mk = UI.mMonth, m = monthRec(mk); const cur = MPmod.monthDays(mk, c, m.over)[d - 1];
  const opts = [['P', 'حاضر'], ['A', 'غياب'], ['H', 'عطلة'], ['B', 'عطل المعدة'], ['SL', 'إجازة مرضية'], ['AL', 'إجازة سنوية']];
  modal(`<h2>يوم ${d} ${MPmod.monthName(mk)} ${cur.fri ? '<span class="badge b-new">جمعة</span>' : ''}</h2>
    <label>الحالة</label><div class="seg" id="dS" style="flex-wrap:wrap">${opts.map(([k, l]) => `<button data-s="${k}" class="${cur.st === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <label>عدد الساعات</label><div class="row" id="dQ" style="gap:6px;flex-wrap:wrap">${[c.ts.normal, c.ts.friday, 8, 6, 4].filter((v, i, a) => a.indexOf(v) === i).map(h => `<button class="btn sm ${+cur.h === +h ? 'p' : 'o'}" data-h="${h}">${h}</button>`).join('')}<input id="dH" inputmode="decimal" value="${cur.h}" style="width:90px"></div>
    <div class="grid g2" style="margin-top:10px"><div><label>دخول</label><input id="dIn" dir="ltr" value="${esc(cur.in)}"></div><div><label>خروج</label><input id="dOut" dir="ltr" value="${esc(cur.out)}"></div></div>
    <label>ملاحظة</label><input id="dR" value="${esc(cur.remark)}" dir="auto">
    <div class="grid g2" style="margin-top:12px"><button class="btn ok" id="dOk">حفظ</button><button class="btn o" id="dDef">الافتراضي</button></div>`);
  let stv = cur.st;
  $('#dS').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; stv = b.dataset.s; $$('#dS button').forEach(x => x.classList.toggle('on', x === b)); if (stv !== 'P') $('#dH').value = 0; else if (!num($('#dH').value)) $('#dH').value = cur.fri ? c.ts.friday : c.ts.normal; };
  $('#dQ').onclick = e => { const b = e.target.closest('[data-h]'); if (b) { $('#dH').value = b.dataset.h; $$('#dQ [data-h]').forEach(x => x.className = 'btn sm ' + (x === b ? 'p' : 'o')); } };
  $('#dDef').onclick = () => { delete m.over[d]; save('monthly'); closeModal(); render(); };
  $('#dOk').onclick = () => {
    const h = num($('#dH').value); if (h < 0 || h > 24) return toast('الساعات بين 0 و 24');
    const o = { st: stv, h: stv === 'P' ? h : 0, in: $('#dIn').value, out: $('#dOut').value, remark: $('#dR').value };
    const def = MPmod.monthDays(mk, c, {})[d - 1];
    if (o.st === def.st && o.h === def.h && o.in === def.in && o.out === def.out && o.remark === def.remark) delete m.over[d]; else m.over[d] = o;
    save('monthly'); closeModal(); render();
  };
}
function bindMonthly() {
  const c = S.monthly; const view = $('#view'); if (!MPmod) return;
  const mk = UI.mMonth, m = monthRec(mk);
  $('#mM').onchange = e => { if (e.target.value) { UI.mMonth = e.target.value; render(); } };
  $('#mInv').oninput = e => { m.invNo = e.target.value.trim(); m.fresh = false; saveSoon(); };
  $('#mDate').onchange = e => { m.invDate = e.target.value; save('monthly'); };
  const saveSoon = () => { clearTimeout(view._ms); view._ms = setTimeout(() => save('monthly'), 400); };
  view.oninput = e => {
    const el = e.target; if (!el.dataset.mp) return;
    const ks = el.dataset.mp.split('.'); const last = ks.pop(); const o = ks.reduce((a, k) => a[k], c);
    o[last] = ['rate', 'vat', 'normal', 'friday'].includes(last) ? num(el.value) : el.value; saveSoon();
  };
  view.onchange = async e => {
    const el = e.target;
    if (el.dataset.mp) render();
    if (el.dataset.mimg && el.files[0]) { c.co[el.dataset.mimg] = await readImage(el.files[0], 600); save('monthly'); render(); }
    if ((el.id === 'mPo' || el.id === 'mTs') && el.files.length) {
      const fs = [...el.files]; el.value = '';
      const label = fs.length === 1 ? (/pdf/i.test(fs[0].type) ? 'PDF' : 'صورة') : fs.length + ' ملفات';
      if (el.id === 'mPo') { await DB.put('files', 'm-po', { blobs: fs }); c.poFile = label; toast('تم حفظ أمر الشراء — يُضاف كل شهر'); }
      else { await DB.put('files', 'm-ts-' + mk, { blobs: fs }); m.tsFile = label; toast('سيُستخدم التايم شيت الموقّع في ملف هذا الشهر'); }
      save('monthly'); render();
    }
  };
  view.onclick = async e => {
    const day = e.target.closest('[data-day]'); if (day) return dayEdit(+day.dataset.day);
    const mon = e.target.closest('[data-mon]'); if (mon) { UI.mMonth = mon.dataset.mon; render(); window.scrollTo(0, 0); return; }
    const rm = e.target.closest('[data-mrm]'); if (rm) { c.co[rm.dataset.mrm] = ''; save('monthly'); render(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'missue') issueMonth();
    if (a === 'mreset' && await ask('إرجاع كل الأيام للافتراضي؟', 'إرجاع')) { m.over = {}; save('monthly'); render(); }
    if (a === 'mtsrm') { await DB.del('files', 'm-ts-' + mk); delete m.tsFile; save('monthly'); render(); }
  };
}

// ================= التشغيل =================
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (UI.view === 'home') render(); });
window.__app = { S, effVars, sellPrice, calc, verify, priceAt }; // للاختبار
(async () => {
  const t0 = Date.now();
  try { await DB.open(); await load(); } catch (e) { toast('تعذر فتح قاعدة البيانات: ' + e.message, 5000); }
  window.__app.S = S;
  render();
  setTimeout(() => $('#splash').classList.add('out'), Math.max(0, 2300 - (Date.now() - t0)));
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !window.claude) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
