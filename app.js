// كوتيشن المعدات — تصميم Wail Elzain
import { renderDoc, canvasesToPdf } from './pdfgen.js';

const VER = '1.0.0';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const mkey = d => (d || todayISO()).slice(0, 7);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + Number(n || 0)); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const monthLabel = k => { const [y, m] = k.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const normDigits = s => String(s ?? '').replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 1632).replace(/[\u06F0-\u06F9]/g, d => d.charCodeAt(0) - 1776).replace(/\u066B/g, '.').replace(/[\u066C,]/g, '');
const num = v => { const n = parseFloat(normDigits(v)); return isFinite(n) ? n : 0; };
const dec = () => Number(S.company.dec ?? 3);
const rnd = (n, d = dec()) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
const money = n => num(n).toLocaleString('en-US', { minimumFractionDigits: dec(), maximumFractionDigits: dec() });
const fq = n => num(n).toLocaleString('en-US', { maximumFractionDigits: 3 });

// ================= قاعدة البيانات على الجهاز (IndexedDB) =================
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('equip-quote', 1);
      r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('kv'); db.createObjectStore('files'); };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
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
  bank: '', logo: '', stamp: '', currency: 'ر.ع.', currencyEn: 'OMR', dec: 3, accent: '#0f3b66', prefix: 'QT'
};
const DEF_VARS = {
  usd: 0.385, eur: 0.42, aed: 0.1048, margin: 20, vat: 5, validity: 30,
  payment: '50% دفعة مقدمة و50% عند التسليم', delivery: 'خلال 2 - 4 أسابيع من تاريخ أمر الشراء', warranty: 'سنة واحدة ضد عيوب التصنيع', notes: ''
};
const STATUSES = { new: ['جديد', 'b-new'], sent: ['تم الإرسال', 'b-sent'], won: ['مقبول', 'b-ok'], lost: ['مرفوض', 'b-no'] };
const KEYS = ['company', 'months', 'items', 'quotes', 'counters', 'draft', 'imports'];
let S = { company: { ...DEF_COMPANY }, months: {}, items: [], quotes: [], counters: {}, draft: null, imports: [] };
const UI = { view: 'home', arcMonth: 'all', arcQ: '', arcSt: 'all', itemQ: '', setTab: 'company', monthEdit: null, imp: null, impTab: 'view' };

async function load() {
  for (const k of KEYS) { const v = await DB.get('kv', k); if (v !== undefined) S[k] = v; }
  S.company = { ...DEF_COMPANY, ...S.company };
}
function save(...keys) { return Promise.all(keys.map(k => DB.put('kv', k, S[k]))).catch(e => toast('تعذر الحفظ: ' + e.message)); }
let draftTimer; const saveDraftSoon = () => { clearTimeout(draftTimer); draftTimer = setTimeout(() => save('draft'), 400); };

// ================= متغيرات الشهر =================
function monthVars(k) {
  if (S.months[k]) return S.months[k];
  const keys = Object.keys(S.months).sort();
  const prev = keys.filter(x => x < k).pop() || keys[0];
  const v = { ...(prev ? S.months[prev] : DEF_VARS), copiedFrom: prev || null, reviewed: false };
  S.months[k] = v; save('months');
  return v;
}
const rate = (cur, v) => ({ OMR: 1, USD: num(v.usd), EUR: num(v.eur), AED: num(v.aed) }[cur || 'OMR'] ?? 1);
const costOMR = (it, v) => num(it.cost) * rate(it.currency, v);
const sellPrice = (it, v) => rnd(costOMR(it, v) * (1 + num(v.margin) / 100));

function nextNumber(k) {
  const seq = (S.counters[k] || 0) + 1;
  return `${S.company.prefix || 'QT'}-${k.slice(2, 4)}${k.slice(5, 7)}-${String(seq).padStart(3, '0')}`;
}

// ================= الحسابات =================
function calc(q, vat) {
  let sub = 0;
  const lines = q.lines.map(l => {
    const gross = num(l.qty) * num(l.price); const discAmt = gross * num(l.disc) / 100; const net = gross - discAmt;
    sub += net; return { ...l, gross: rnd(gross), discAmt: rnd(discAmt), net: rnd(net) };
  });
  sub = rnd(sub);
  const extra = rnd(Math.min(num(q.extraDisc), sub));
  const taxable = rnd(sub - extra);
  const vatAmt = rnd(taxable * num(vat) / 100);
  return { lines, sub, extra, taxable, vat: num(vat), vatAmt, total: rnd(taxable + vatAmt) };
}

function blankDraft() {
  const d = todayISO(); const v = monthVars(mkey(d));
  return {
    date: d, customer: { name: '', company: '', phone: '', email: '', address: '' }, subject: '', lines: [], extraDisc: 0,
    validity: v.validity, payment: v.payment, delivery: v.delivery, warranty: v.warranty, notes: v.notes || ''
  };
}

// ================= أدوات الواجهة =================
function toast(m, ms = 2200) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms); }
function modal(html) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); $('#modalBody').scrollTop = 0; }
function closeModal() { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
function ask(msg, okText = 'تأكيد', danger = false) {
  return new Promise(res => {
    modal(`<h2>${esc(msg)}</h2><div class="row"><button class="btn ${danger ? 'bad' : 'p'} sp" id="aOk">${okText}</button><button class="btn o sp" id="aNo">إلغاء</button></div>`);
    $('#aOk').onclick = () => { closeModal(); res(true); }; $('#aNo').onclick = () => { closeModal(); res(false); };
  });
}
const statusBadge = s => { const [t, c] = STATUSES[s] || STATUSES.new; return `<span class="badge ${c}">${t}</span>`; };
const getPath = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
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
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ================= التنقل =================
function go(v) { UI.view = v; render(); window.scrollTo(0, 0); }
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

function render() {
  const k = mkey();
  $('#hdMonth').textContent = monthLabel(k);
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.go === UI.view || (UI.view === 'impdoc' && b.dataset.go === 'import')));
  const V = { home: vHome, new: vNew, archive: vArchive, import: vImport, impdoc: vImpDoc, settings: vSettings }[UI.view] || vHome;
  $('#view').innerHTML = V();
  ({ new: bindNew, archive: bindArchive, import: bindImport, impdoc: bindImpDoc, settings: bindSettings, home: bindHome }[UI.view] || (() => { }))();
}

// ================= الرئيسية =================
function vHome() {
  const k = mkey(); const v = monthVars(k);
  const mq = S.quotes.filter(q => mkey(q.date) === k);
  const sum = a => a.reduce((s, q) => s + num(q.totals.total), 0);
  const won = mq.filter(q => q.status === 'won');
  const months = [...new Set(S.quotes.map(q => mkey(q.date)))].sort().reverse().slice(0, 6);
  const draftN = S.draft?.lines?.length || S.draft?.customer?.name;
  return `
  ${!v.reviewed ? `<div class="banner warn">⚠️ <div class="sp">متغيرات شهر <b>${monthLabel(k)}</b> ${v.copiedFrom ? `منسوخة من ${monthLabel(v.copiedFrom)}` : 'افتراضية'} — راجعها قبل إصدار العروض.</div><button class="btn sm g" data-act="vars">مراجعة</button></div>` : ''}
  <div class="stats">
    <div class="stat"><span>عروض ${MONTHS[+k.slice(5) - 1]}</span><b>${mq.length}</b></div>
    <div class="stat"><span>قيمة العروض</span><b class="num">${money(sum(mq))}</b></div>
    <div class="stat"><span>المقبولة</span><b class="num">${money(sum(won))}</b></div>
  </div>
  <div class="card" style="margin-top:12px">
    <h3>📅 متغيرات الشهر الحالي <span class="n">${monthLabel(k)}</span></h3>
    <div class="grid g3 small">
      <div>هامش الربح<br><b class="num">${num(v.margin)}%</b></div>
      <div>ضريبة القيمة المضافة<br><b class="num">${num(v.vat)}%</b></div>
      <div>سعر الدولار<br><b class="num">${num(v.usd)}</b></div>
      <div>سعر اليورو<br><b class="num">${num(v.eur)}</b></div>
      <div>سعر الدرهم<br><b class="num">${num(v.aed)}</b></div>
      <div>صلاحية العرض<br><b>${num(v.validity)} يوم</b></div>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn sm o" data-act="vars">تعديل متغيرات الشهر</button></div>
  </div>
  <div class="grid g2">
    <button class="btn p block" data-act="new">＋ كوتيشن جديد${draftN ? ' (مسودة)' : ''}</button>
    <button class="btn g block" data-act="import">⤓ استيراد PDF</button>
  </div>
  <div class="card" style="margin-top:12px">
    <h3>🧾 آخر العروض <span class="n">${S.quotes.length} عرض</span></h3>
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
    if (a === 'install') installEvt?.prompt();
    const q = e.target.closest('[data-q]'); if (q) quoteDetail(q.dataset.q);
    const m = e.target.closest('[data-month]'); if (m) { UI.arcMonth = m.dataset.month; go('archive'); }
  };
}
const qItem = q => `<div class="it" data-q="${q.id}"><div class="m"><b>${esc(q.customer.name || q.customer.company || '—')}</b><span class="muted"><span class="num">${q.number}</span> · ${fmtDate(q.date)}</span></div><div style="text-align:left"><b class="num">${money(q.totals.total)}</b><br>${statusBadge(q.status)}</div></div>`;
const credit = () => `<div class="credit"><span class="goldtext">DESIGNED BY WAIL ELZAIN</span><div class="muted small" style="margin-top:4px">تصميم Wail Elzain</div></div>`;

// ================= كوتيشن جديد =================
function vNew() {
  if (!S.draft) { S.draft = blankDraft(); save('draft'); }
  const d = S.draft; const k = mkey(d.date); const v = monthVars(k);
  const t = calc(d, v.vat);
  return `
  <div class="banner info" style="display:block"><div class="row"><span>رقم العرض التالي</span><b class="num sp" style="text-align:left;font-size:16px">${nextNumber(k)}</b></div><div class="small">متغيرات ${monthLabel(k)}: هامش ${num(v.margin)}% · ضريبة ${num(v.vat)}%</div></div>
  ${!v.reviewed ? `<div class="banner warn">⚠️ متغيرات ${monthLabel(k)} لم تُراجع بعد.</div>` : ''}
  <div class="card"><h3>👤 بيانات العميل</h3>
    <div class="grid g2">
      <div><label>اسم العميل *</label><input data-f="customer.name" value="${esc(d.customer.name)}" placeholder="الاسم"></div>
      <div><label>الشركة / الجهة</label><input data-f="customer.company" value="${esc(d.customer.company)}"></div>
      <div><label>الهاتف</label><input data-f="customer.phone" inputmode="tel" value="${esc(d.customer.phone)}"></div>
      <div><label>البريد الإلكتروني</label><input data-f="customer.email" inputmode="email" value="${esc(d.customer.email)}"></div>
    </div>
    <div style="margin-top:10px"><label>العنوان</label><input data-f="customer.address" value="${esc(d.customer.address)}"></div>
  </div>
  <div class="card"><h3>🗂️ تفاصيل العرض</h3>
    <div class="grid g3">
      <div><label>التاريخ</label><input type="date" id="qDate" value="${d.date}"></div>
      <div><label>الصلاحية (يوم)</label><input data-f="validity" inputmode="numeric" value="${esc(d.validity)}"></div>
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
      <div><label>شروط الدفع</label><textarea data-f="payment">${esc(d.payment)}</textarea></div>
      <div><label>مدة التسليم</label><textarea data-f="delivery">${esc(d.delivery)}</textarea></div>
      <div><label>الضمان</label><textarea data-f="warranty">${esc(d.warranty)}</textarea></div>
      <div><label>ملاحظات</label><textarea data-f="notes">${esc(d.notes)}</textarea></div>
    </div>
  </div>
  <button class="btn g block" data-act="review" style="padding:15px;font-size:16px">🔍 مراجعة العمليات والحفظ</button>
  <button class="btn o block" data-act="clear" style="margin-top:8px">تفريغ النموذج</button>`;
}
function lineCard(l, i, c) {
  return `<div class="line" data-i="${i}">
    <div class="hd"><span class="idx">${i + 1}</span><span class="muted small">${l.itemId ? 'من القائمة' : 'بند يدوي'}</span><span class="net num" data-net="${i}">${money(c?.net)}</span><button class="x" data-del="${i}">×</button></div>
    <div class="grid">
      <div><label>الوصف *</label><input data-l="${i}" data-k="desc" dir="auto" value="${esc(l.desc)}"></div>
      <div class="grid g2"><div><label>الموديل / الماركة</label><input data-l="${i}" data-k="model" dir="auto" value="${esc(l.model)}"></div><div><label>الوحدة</label><input data-l="${i}" data-k="unit" value="${esc(l.unit)}"></div></div>
      <div class="grid" style="grid-template-columns:1fr 1fr 1fr">
        <div><label>الكمية</label><input data-l="${i}" data-k="qty" inputmode="decimal" value="${esc(l.qty)}"></div>
        <div><label>سعر الوحدة</label><input data-l="${i}" data-k="price" inputmode="decimal" value="${esc(l.price)}"></div>
        <div><label>خصم %</label><input data-l="${i}" data-k="disc" inputmode="decimal" value="${esc(l.disc)}"></div>
      </div>
    </div></div>`;
}
function totalsHtml(t) {
  const C = S.company;
  return `<div class="tr"><span>المجموع</span><b class="num">${money(t.sub)}</b></div>
  <div class="tr"><span>خصم إضافي (${esc(C.currency)})</span><input id="extraDisc" inputmode="decimal" value="${esc(S.draft.extraDisc || '')}" placeholder="0"></div>
  <div class="tr"><span>ضريبة القيمة المضافة ${t.vat}%</span><b class="num">${money(t.vatAmt)}</b></div>
  <div class="tr"><span>الإجمالي</span><b class="num">${money(t.total)} ${esc(C.currency)}</b></div>`;
}
function refreshTotals() {
  const d = S.draft; const t = calc(d, monthVars(mkey(d.date)).vat);
  t.lines.forEach((l, i) => { const e = $(`[data-net="${i}"]`); if (e) e.textContent = money(l.net); });
  const tr = $$('#tots .tr');
  tr[0].querySelector('b').textContent = money(t.sub);
  tr[2].querySelector('b').textContent = money(t.vatAmt);
  tr[3].querySelector('b').textContent = `${money(t.total)} ${S.company.currency}`;
}
function bindNew() {
  const view = $('#view');
  view.oninput = e => {
    const el = e.target;
    if (el.dataset.f) setPath(S.draft, el.dataset.f, el.value);
    else if (el.dataset.l != null) { S.draft.lines[+el.dataset.l][el.dataset.k] = el.value; if (['qty', 'price', 'disc'].includes(el.dataset.k)) refreshTotals(); }
    else if (el.id === 'extraDisc') { S.draft.extraDisc = el.value; refreshTotals(); }
    saveDraftSoon();
  };
  $('#qDate').onchange = e => {
    const old = mkey(S.draft.date); S.draft.date = e.target.value || todayISO(); const k = mkey(S.draft.date);
    if (k !== old) { // تطبيق متغيرات الشهر الجديد
      const v = monthVars(k);
      Object.assign(S.draft, { validity: v.validity, payment: v.payment, delivery: v.delivery, warranty: v.warranty });
      S.draft.lines.forEach(l => { const it = S.items.find(x => x.id === l.itemId); if (it) { l.price = sellPrice(it, v); l.cost = rnd(costOMR(it, v)); } });
      toast(`تم تطبيق متغيرات ${monthLabel(k)}`);
    }
    save('draft'); render();
  };
  view.onclick = async e => {
    const del = e.target.closest('[data-del]');
    if (del) { S.draft.lines.splice(+del.dataset.del, 1); save('draft'); render(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'manual') { S.draft.lines.push({ id: uid(), desc: '', model: '', unit: 'حبة', qty: 1, price: 0, disc: 0, cost: 0 }); save('draft'); render(); setTimeout(() => $$('#lines .line').pop()?.querySelector('input')?.focus(), 50); }
    if (a === 'pick') pickItem();
    if (a === 'review') reviewQuote();
    if (a === 'clear' && await ask('تفريغ جميع بيانات النموذج؟', 'تفريغ', true)) { S.draft = blankDraft(); save('draft'); render(); }
  };
}
function pickItem() {
  const v = monthVars(mkey(S.draft.date));
  const list = q => S.items.filter(it => !q || (it.name + ' ' + it.model + ' ' + it.code + ' ' + it.brand).toLowerCase().includes(q.toLowerCase()))
    .map(it => `<div class="it" data-pick="${it.id}"><div class="m"><b>${esc(it.name)}</b><span class="muted">${esc([it.code, it.brand, it.model].filter(Boolean).join(' · '))}</span></div><b class="num">${money(sellPrice(it, v))}</b></div>`).join('')
    || `<div class="muted">لا توجد معدات${q ? ' مطابقة' : ''}. أضفها من الإعدادات ← قائمة المعدات.</div>`;
  modal(`<h2>اختر من قائمة المعدات</h2><input id="pq" placeholder="بحث بالاسم أو الكود أو الموديل..."><div class="list" id="pl" style="margin-top:8px">${list('')}</div>
    <div class="row" style="margin-top:12px"><button class="btn o sp" id="pAdd">＋ صنف جديد</button><button class="btn sp" id="pClose">إغلاق</button></div>`);
  $('#pq').oninput = e => $('#pl').innerHTML = list(e.target.value);
  $('#pClose').onclick = closeModal;
  $('#pAdd').onclick = () => itemForm(null, () => { render(); pickItem(); });
  $('#pl').onclick = e => {
    const p = e.target.closest('[data-pick]'); if (!p) return;
    const it = S.items.find(x => x.id === p.dataset.pick);
    S.draft.lines.push({ id: uid(), itemId: it.id, desc: it.name, model: [it.brand, it.model].filter(Boolean).join(' '), unit: it.unit || 'حبة', qty: 1, price: sellPrice(it, v), disc: 0, cost: rnd(costOMR(it, v)) });
    save('draft'); closeModal(); render(); toast('تمت إضافة ' + it.name);
  };
}

// ======== مراجعة العمليات قبل الحفظ ========
function reviewQuote() {
  const d = S.draft; const k = mkey(d.date); const v = monthVars(k); const t = calc(d, v.vat);
  const errs = [], warns = [];
  if (!d.customer.name.trim()) errs.push('اسم العميل مطلوب');
  if (!d.lines.length) errs.push('أضف بنداً واحداً على الأقل');
  t.lines.forEach((l, i) => {
    if (!String(l.desc).trim()) errs.push(`البند ${i + 1}: الوصف فارغ`);
    if (num(l.qty) <= 0) errs.push(`البند ${i + 1}: الكمية يجب أن تكون أكبر من صفر`);
    if (num(l.price) <= 0) warns.push(`البند ${i + 1}: السعر صفر`);
    if (num(l.cost) > 0 && num(l.price) * (1 - num(l.disc) / 100) < num(l.cost)) warns.push(`البند ${i + 1}: السعر بعد الخصم أقل من التكلفة (${money(l.cost)})`);
    if (num(l.disc) > 30) warns.push(`البند ${i + 1}: خصم مرتفع ${num(l.disc)}%`);
    const it = S.items.find(x => x.id === l.itemId);
    if (it && Math.abs(sellPrice(it, v) - num(l.price)) > 0.0005) warns.push(`البند ${i + 1}: السعر يختلف عن سعر القائمة لهذا الشهر (${money(sellPrice(it, v))})`);
  });
  if (!v.reviewed) warns.push(`متغيرات ${monthLabel(k)} لم تتم مراجعتها`);
  const cost = t.lines.reduce((s, l) => s + num(l.cost) * num(l.qty), 0);
  const profit = t.taxable - cost;
  modal(`<h2>🔍 مراجعة العمليات</h2>
   ${errs.map(e => `<div class="banner bad">✖ ${esc(e)}</div>`).join('')}
   ${warns.map(e => `<div class="banner warn">⚠ ${esc(e)}</div>`).join('')}
   ${!errs.length && !warns.length ? '<div class="banner ok">✔ جميع العمليات صحيحة وجاهزة للحفظ</div>' : ''}
   <div class="card" style="padding:6px 12px">${t.lines.map((l, i) => `<div style="padding:9px 0;border-bottom:1px solid var(--line)"><div class="row"><b>${i + 1}. ${esc(l.desc)}</b><span class="sp"></span><b class="num">${money(l.net)}</b></div>
     <div class="muted small num" style="text-align:right">${fq(l.qty)} × ${money(l.price)} = ${money(l.gross)}${l.discAmt ? ` − خصم ${fq(l.disc)}% (${money(l.discAmt)})` : ''}</div></div>`).join('')}</div>
   <div class="totals" style="margin-top:12px">
     <div class="tr"><span>المجموع</span><b class="num">${money(t.sub)}</b></div>
     ${t.extra ? `<div class="tr"><span>خصم إضافي</span><b class="num">- ${money(t.extra)}</b></div>` : ''}
     <div class="tr"><span>الخاضع للضريبة</span><b class="num">${money(t.taxable)}</b></div>
     <div class="tr"><span>ضريبة ${t.vat}% (${money(t.taxable)} × ${t.vat}%)</span><b class="num">${money(t.vatAmt)}</b></div>
     <div class="tr"><span>الإجمالي</span><b class="num">${money(t.total)} ${esc(S.company.currency)}</b></div>
   </div>
   ${cost > 0 ? `<div class="muted small" style="margin-top:8px">للاستخدام الداخلي فقط: التكلفة ${money(cost)} · الربح المتوقع <b class="num">${money(profit)}</b> (${t.taxable ? Math.round(profit / t.taxable * 100) : 0}%)</div>` : ''}
   <div class="row" style="margin-top:14px"><button class="btn ok sp" id="rSave" ${errs.length ? 'disabled' : ''}>✔ اعتماد وحفظ</button><button class="btn o sp" id="rBack">رجوع للتعديل</button></div>`);
  $('#rBack').onclick = closeModal;
  $('#rSave').onclick = () => commitQuote(t, v);
}
async function commitQuote(t, v) {
  const d = S.draft; const k = mkey(d.date);
  S.counters[k] = (S.counters[k] || 0) + 1;
  const q = {
    id: uid(), number: `${S.company.prefix || 'QT'}-${k.slice(2, 4)}${k.slice(5, 7)}-${String(S.counters[k]).padStart(3, '0')}`,
    ...JSON.parse(JSON.stringify(d)), lines: t.lines.map(({ gross, discAmt, ...l }) => l),
    totals: { sub: t.sub, extra: t.extra, taxable: t.taxable, vat: t.vat, vatAmt: t.vatAmt, total: t.total },
    vars: { margin: v.margin, vat: v.vat, usd: v.usd, eur: v.eur, aed: v.aed }, month: k, status: 'new', created: new Date().toISOString()
  };
  S.quotes.push(q);
  S.draft = blankDraft(); // تفريغ النموذج بعد الاكتمال
  await save('quotes', 'counters', 'draft');
  render();
  modal(`<div style="text-align:center;padding:10px 0"><div style="font-size:46px">✅</div><h2>تم حفظ العرض</h2>
    <div class="num" style="font-size:20px;font-weight:800;color:var(--brand2)">${q.number}</div>
    <div class="muted">${esc(q.customer.name)} · ${money(q.totals.total)} ${esc(S.company.currency)}</div>
    <div class="muted small" style="margin-top:6px">تم تفريغ النموذج لعرض جديد</div></div>
    <div class="grid g2" style="margin-top:12px"><button class="btn g" id="sPdf">📄 تصدير PDF</button><button class="btn o" id="sClose">إغلاق</button></div>`);
  $('#sPdf').onclick = () => exportQuote(q);
  $('#sClose').onclick = closeModal;
}

// ================= السجل =================
function vArchive() {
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
  const s = UI.arcQ.trim().toLowerCase();
  return S.quotes.filter(q => (UI.arcMonth === 'all' || mkey(q.date) === UI.arcMonth) && (UI.arcSt === 'all' || q.status === UI.arcSt)
    && (!s || (q.number + ' ' + q.customer.name + ' ' + q.customer.company + ' ' + q.subject).toLowerCase().includes(s)));
}
function bindArchive() {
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
    </div><div class="muted small" style="margin-top:8px">متغيرات ${monthLabel(q.month || mkey(q.date))}: هامش ${q.vars?.margin}% · ضريبة ${q.vars?.vat}% · دولار ${q.vars?.usd}</div></div>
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
  $('#dWa').onclick = () => {
    const msg = `${S.company.nameAr}\nعرض سعر رقم ${q.number}\nالعميل: ${q.customer.name}\nالإجمالي: ${money(q.totals.total)} ${S.company.currency} (شامل الضريبة)\nصالح حتى: ${fmtDate(addDays(q.date, q.validity))}`;
    const ph = normDigits(q.customer.phone).replace(/\D/g, '');
    window.open(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`, '_blank');
  };
  $('#dDup').onclick = () => {
    const d = blankDraft();
    S.draft = { ...d, customer: { ...q.customer }, subject: q.subject, lines: q.lines.map(l => ({ ...l, id: uid() })), extraDisc: q.extraDisc, notes: q.notes };
    const v = monthVars(mkey(d.date));
    S.draft.lines.forEach(l => { const it = S.items.find(x => x.id === l.itemId); if (it) { l.price = sellPrice(it, v); l.cost = rnd(costOMR(it, v)); } });
    save('draft'); closeModal(); go('new'); toast('تم النسخ بأسعار ومتغيرات الشهر الحالي');
  };
  $('#dDel').onclick = async () => { if (await ask(`حذف العرض ${q.number} نهائياً؟`, 'حذف', true)) { S.quotes = S.quotes.filter(x => x.id !== id); save('quotes'); render(); toast('تم الحذف'); } };
  $('#dClose').onclick = closeModal;
}

// ================= إنشاء PDF =================
function quoteDoc(q) {
  const C = S.company; const t = calc(q, q.totals.vat);
  const terms = [['صلاحية العرض', `${q.validity} يوم (حتى ${fmtDate(addDays(q.date, q.validity))})`], ['الدفع', q.payment], ['التسليم', q.delivery], ['الضمان', q.warranty], ['ملاحظات', q.notes]].filter(l => String(l[1] ?? '').trim());
  return {
    company: C, accent: C.accent, number: q.number, title: { ar: 'عرض سعر', en: 'QUOTATION' },
    right: { title: 'العميل / Customer', rows: [['الاسم', q.customer.name], ['الشركة', q.customer.company], ['الهاتف', q.customer.phone], ['البريد', q.customer.email], ['العنوان', q.customer.address]].filter(r => String(r[1] ?? '').trim()) },
    left: { title: 'بيانات العرض / Details', rows: [['رقم العرض', q.number], ['التاريخ', fmtDate(q.date)], ['صالح حتى', fmtDate(addDays(q.date, q.validity))], ['الموضوع', q.subject]].filter(r => String(r[1] ?? '').trim()) },
    columns: [
      { ar: 'م', en: '#', w: 58, get: (r, i) => String(i + 1) },
      { ar: 'الوصف', en: 'Description', flex: true, get: r => r.desc, sub: r => r.model },
      { ar: 'الكمية', en: 'Qty', w: 92, get: r => fq(r.qty) },
      { ar: 'الوحدة', en: 'Unit', w: 96, get: r => r.unit || '' },
      { ar: 'سعر الوحدة', en: 'Unit Price', w: 160, get: r => money(r.price) },
      { ar: 'الخصم', en: 'Disc.', w: 86, get: r => num(r.disc) ? fq(r.disc) + '%' : '-' },
      { ar: 'المبلغ', en: 'Amount', w: 170, get: r => money(r.net) },
    ],
    rows: t.lines,
    totals: [['المجموع  Subtotal', money(t.sub)], ...(t.extra ? [['خصم  Discount', '- ' + money(t.extra)]] : []), [`ضريبة القيمة المضافة ${t.vat}%  VAT`, money(t.vatAmt)], [`الإجمالي  Total (${C.currencyEn})`, money(t.total), true]],
    totalsNote: `جميع المبالغ بـ ${C.currency} وتشمل ضريبة القيمة المضافة ${t.vat}%.`,
    blocks: [{ title: 'الشروط والأحكام  ·  Terms & Conditions', lines: terms }, C.bank ? { title: 'بيانات البنك  ·  Bank Details', lines: C.bank.split('\n').filter(Boolean).map(l => ['', l]) } : null],
    signature: true,
  };
}
async function exportQuote(q) { await previewDoc(quoteDoc(q), `${q.number} ${q.customer.name || ''}`.trim()); }

async function previewDoc(doc, name) {
  modal(`<h2>جاري تجهيز الملف <span class="spin"></span></h2>`);
  await new Promise(r => setTimeout(r, 30));
  try {
    const pages = await renderDoc(doc);
    const fname = name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() + '.pdf';
    const blob = await canvasesToPdf(pages, name);
    const imgs = pages.map(c => c.toDataURL('image/jpeg', 0.85));
    modal(`<h2>📄 ${esc(fname)}</h2><div class="muted small" style="margin-bottom:8px">${pages.length} صفحة · ${(blob.size / 1024).toFixed(0)} KB</div>
      <div class="grid g3" style="margin-bottom:12px"><button class="btn g" id="pDl">⤓ تحميل PDF</button><button class="btn o" id="pSh">مشاركة</button><button class="btn o" id="pPr">طباعة</button></div>
      <div class="pdfpages">${imgs.map(s => `<img src="${s}" alt="">`).join('')}</div>
      <button class="btn block" id="pX">إغلاق</button>`);
    $('#pDl').onclick = () => { download(blob, fname); toast('تم تحميل الملف'); };
    $('#pSh').onclick = async () => {
      const file = new File([blob], fname, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); } catch { } }
      else { download(blob, fname); toast('المشاركة غير مدعومة هنا — تم تحميل الملف'); }
    };
    $('#pPr').onclick = () => { $('#printArea').innerHTML = imgs.map(s => `<img src="${s}">`).join(''); setTimeout(() => window.print(), 300); };
    $('#pX').onclick = closeModal;
  } catch (e) { console.error(e); modal(`<h2>تعذر إنشاء الملف</h2><div class="banner bad">${esc(e.message)}</div><button class="btn block" onclick="document.getElementById('modal').classList.add('hidden')">إغلاق</button>`); }
}

// ================= استيراد PDF =================
function vImport() {
  return `<label class="drop" for="pdfIn"><b>⤓ اختر ملف PDF</b><span class="muted">عرض سعر مورد، فاتورة، قائمة أسعار... سيُحفظ في التطبيق ويُنسّق للقراءة وتُراجع عملياته الحسابية</span></label>
   <input type="file" id="pdfIn" accept="application/pdf,.pdf" class="hidden">
   <div class="card" style="margin-top:12px"><h3>📁 الملفات المستوردة <span class="n">${S.imports.length}</span></h3>
   <div class="list">${S.imports.slice().reverse().map(f => `<div class="it" data-imp="${f.id}"><div class="m"><b>${esc(f.name)}</b><span class="muted">${fmtDate(f.date)} · ${f.pages || '?'} صفحة · ${f.rows?.length || 0} بند ${f.reviewed ? '· <span class="okc">تمت المراجعة</span>' : ''}</span></div><span class="badge ${f.check === 'ok' ? 'b-ok' : f.check === 'diff' ? 'b-warn' : 'b-new'}">${f.check === 'ok' ? 'مطابق' : f.check === 'diff' ? 'فروقات' : 'نص'}</span></div>`).join('') || '<div class="muted">لم يتم استيراد أي ملف بعد.</div>'}</div></div>`;
}
function bindImport() {
  $('#pdfIn').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    modal(`<h2>جاري قراءة الملف وتحليله <span class="spin"></span></h2><div class="muted">${esc(f.name)}</div>`);
    try {
      const buf = await f.arrayBuffer();
      const imp = await import('./importer.js');
      const pdf = await imp.openPdf(buf.slice(0));
      const lines = await imp.extractLines(pdf);
      const { rows, totals } = imp.parseLines(lines);
      const rec = { id: uid(), name: f.name.replace(/\.pdf$/i, ''), size: f.size, date: todayISO(), pages: pdf.numPages, lines, rows: rows.map(r => ({ ...r, id: uid() })), totals, reviewed: false };
      rec.check = checkImport(rec).ok ? 'ok' : (rows.length ? 'diff' : 'text');
      await DB.put('files', rec.id, new Blob([buf], { type: 'application/pdf' }));
      S.imports.push(rec); await save('imports');
      closeModal(); UI.imp = rec.id; UI.impTab = lines.length ? 'review' : 'view'; go('impdoc');
      toast(lines.length ? `تم استخراج ${lines.length} سطر و${rows.length} بند` : 'الملف صورة ممسوحة — يمكن عرضه فقط');
    } catch (err) { console.error(err); modal(`<h2>تعذر فتح الملف</h2><div class="banner bad">${esc(err.message || err)}</div><button class="btn block" id="eX">إغلاق</button>`); $('#eX').onclick = closeModal; }
    e.target.value = '';
  };
  $('#view').onclick = e => { const i = e.target.closest('[data-imp]'); if (i) { UI.imp = i.dataset.imp; UI.impTab = 'review'; go('impdoc'); } };
}

function checkImport(rec) {
  const v = monthVars(mkey());
  const rows = rec.rows.map(r => { const comp = rnd(num(r.qty) * num(r.price)); const has = r.stated != null && r.stated !== ''; const ok = !has || Math.abs(comp - num(r.stated)) <= 0.011; return { ...r, comp, ok, has }; });
  const sub = rnd(rows.reduce((s, r) => s + r.comp, 0));
  const T = rec.totals || {};
  const disc = num(T.disc);
  const vatPct = T.vatPct ?? (T.vat != null && sub ? rnd((T.vat / (sub - disc)) * 100, 2) : num(v.vat));
  const vat = rnd((sub - disc) * vatPct / 100);
  const grand = rnd(sub - disc + (T.vat != null || T.vatPct != null ? vat : 0));
  const checks = [];
  if (T.sub != null) checks.push(['المجموع', T.sub, sub]);
  if (T.vat != null) checks.push([`الضريبة ${fq(vatPct)}%`, T.vat, vat]);
  if (T.grand != null) checks.push(['الإجمالي النهائي', T.grand, grand]);
  const ok = rows.length > 0 && rows.every(r => r.ok) && checks.every(c => Math.abs(num(c[1]) - c[2]) <= 0.011);
  return { rows, sub, disc, vat, vatPct, grand, checks, ok, rowsBad: rows.filter(r => !r.ok).length };
}

function vImpDoc() {
  const rec = S.imports.find(f => f.id === UI.imp); if (!rec) { UI.view = 'import'; return vImport(); }
  const tab = UI.impTab;
  let body = '';
  if (tab === 'view') body = `<div class="row" style="margin-bottom:10px"><button class="btn sm o" data-z="-">－</button><button class="btn sm o" data-z="+">＋</button><span class="muted small sp">عرض الملف الأصلي</span></div><div class="pdfpages" id="pdfPages" style="overflow-x:auto"><div style="text-align:center;padding:30px"><span class="spin"></span></div></div>`;
  if (tab === 'text') body = rec.lines.length ? `<div class="readable" id="rd"></div>` : `<div class="banner warn">هذا الملف صورة ممسوحة ضوئياً ولا يحتوي نصاً قابلاً للاستخراج. يمكنك عرضه في تبويب "الأصل" وإدخال البنود يدوياً في "المراجعة".</div>`;
  if (tab === 'review') {
    const c = checkImport(rec);
    body = `
    ${c.ok ? '<div class="banner ok">✔ جميع العمليات الحسابية في المستند صحيحة</div>' : rec.rows.length ? `<div class="banner warn">⚠ توجد فروقات: ${c.rowsBad} بند${c.checks.filter(x => Math.abs(num(x[1]) - x[2]) > 0.011).length ? ' + فروقات في المجاميع' : ''} — راجع الخانات المظللة وعدّلها</div>` : '<div class="banner info">لم يتم التعرف على بنود تلقائياً — أضفها يدوياً.</div>'}
    ${c.rows.map((r, i) => `<div class="line" style="${r.ok ? '' : 'background:#fff8e8;border-color:#f0c56b'}">
      <div class="hd"><span class="idx">${i + 1}</span><input data-r="${i}" data-k="desc" dir="auto" value="${esc(r.desc)}" style="flex:1"><button class="x" data-rdel="${i}">×</button></div>
      <div class="grid" style="grid-template-columns:1fr 1fr">
        <div><label>الكمية</label><input data-r="${i}" data-k="qty" inputmode="decimal" value="${esc(r.qty)}"></div>
        <div><label>سعر الوحدة</label><input data-r="${i}" data-k="price" inputmode="decimal" value="${esc(r.price)}"></div></div>
      <div class="row small" style="margin-top:8px"><span>في المستند: <b class="num">${r.has ? money(r.stated) : '—'}</b></span><span class="sp"></span>
        <span class="${r.ok ? 'okc' : 'badc'}">المحسوب: <span class="num">${money(r.comp)}</span> ${r.ok ? '✔ مطابق' : '✖ الفرق ' + `<span class="num">${money(num(r.stated) - r.comp)}</span>`}</span></div></div>`).join('')}
    <button class="btn sm o" data-act="radd" style="margin-top:8px">＋ إضافة بند</button>
    <div class="card" style="margin-top:12px"><h3>🧮 مراجعة المجاميع</h3>
      <div class="tw"><table class="t"><tr><th>البند</th><th>في المستند</th><th>المحسوب</th><th>الفرق</th></tr>
      ${rec.totals?.sub == null ? `<tr><td>مجموع البنود</td><td class="num">—</td><td class="num"><b>${money(c.sub)}</b></td><td></td></tr>` : ''}
      ${c.checks.map(([l, a, b]) => { const df = rnd(num(a) - b); return `<tr><td>${l}</td><td class="num">${money(a)}</td><td class="num">${money(b)}</td><td class="num ${Math.abs(df) <= 0.011 ? 'okc' : 'badc'}">${Math.abs(df) <= 0.011 ? '✔' : money(df)}</td></tr>`; }).join('')}
      </table></div>
      ${!c.checks.length ? '<div class="muted small" style="margin-top:6px">لم يُعثر على مجاميع مكتوبة في المستند للمقارنة.</div>' : ''}
    </div>
    <div class="card"><h3>⚡ الإجراءات</h3>
      <div class="grid"><button class="btn g" data-act="rpdf">📄 تصدير المستند منسقاً PDF</button>
      <div class="grid g2"><div><label>عملة الأسعار في المستند</label><select id="rCur">${['OMR', 'USD', 'EUR', 'AED'].map(x => `<option ${rec.cur === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div><label>عند التحويل لكوتيشن</label><select id="rMode"><option value="cost">الأسعار تكلفة مورد + هامش الشهر</option><option value="sell" ${rec.mode === 'sell' ? 'selected' : ''}>الأسعار كما هي</option></select></div></div>
      <button class="btn p" data-act="rquote">➜ تحويل إلى كوتيشن جديد</button>
      <button class="btn o" data-act="ritems">＋ حفظ البنود في قائمة المعدات</button>
      <button class="btn ok" data-act="rdone">✔ اعتماد المراجعة</button>
      <button class="btn bad" data-act="rdel">🗑 حذف الملف</button></div>
    </div>`;
  }
  return `<div class="row" style="margin-bottom:10px"><button class="btn sm o" data-act="back">→ رجوع</button><b class="sp" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(rec.name)}</b></div>
   <div class="seg" id="iTabs"><button data-t="view" class="${tab === 'view' ? 'on' : ''}">الأصل</button><button data-t="text" class="${tab === 'text' ? 'on' : ''}">نص منسق للقراءة</button><button data-t="review" class="${tab === 'review' ? 'on' : ''}">مراجعة العمليات</button></div>${body}`;
}
let zoom = 1;
async function bindImpDoc() {
  const rec = S.imports.find(f => f.id === UI.imp); if (!rec) return bindImport();
  $('#iTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { UI.impTab = b.dataset.t; render(); } };
  const view = $('#view');
  if (UI.impTab === 'view') {
    const draw = async () => {
      try {
        const blob = await DB.get('files', rec.id); if (!blob) throw new Error('الملف غير موجود');
        const imp = await import('./importer.js'); const pdf = await imp.openPdf(await blob.arrayBuffer());
        await imp.renderPages(pdf, $('#pdfPages'), zoom);
      } catch (e) { $('#pdfPages').innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
    };
    draw();
    view.onclick = e => { const z = e.target.closest('[data-z]'); if (z) { zoom = Math.max(.6, Math.min(3, zoom + (z.dataset.z === '+' ? .25 : -.25))); draw(); } if (e.target.closest('[data-act="back"]')) go('import'); };
    return;
  }
  if (UI.impTab === 'text' && rec.lines.length) {
    const imp = await import('./importer.js'); $('#rd').innerHTML = imp.readableHtml(rec.lines, esc);
  }
  view.oninput = e => {
    const el = e.target; if (el.dataset.r == null) return;
    rec.rows[+el.dataset.r][el.dataset.k] = el.dataset.k === 'desc' ? el.value : num(el.value);
    clearTimeout(view._t); view._t = setTimeout(() => { rec.check = checkImport(rec).ok ? 'ok' : 'diff'; save('imports'); const y = window.scrollY; const f = document.activeElement; const sel = f?.dataset?.r != null ? `[data-r="${f.dataset.r}"][data-k="${f.dataset.k}"]` : null; render(); window.scrollTo(0, y); if (sel) $(sel)?.focus(); }, 700);
  };
  view.onchange = e => { if (e.target.id === 'rCur') { rec.cur = e.target.value; save('imports'); } if (e.target.id === 'rMode') { rec.mode = e.target.value; save('imports'); } };
  view.onclick = async e => {
    const d = e.target.closest('[data-rdel]'); if (d) { rec.rows.splice(+d.dataset.rdel, 1); save('imports'); render(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
    const cur = rec.cur || 'OMR';
    if (a === 'back') go('import');
    if (a === 'radd') { rec.rows.push({ id: uid(), desc: '', qty: 1, price: 0, stated: null, unit: '' }); save('imports'); render(); }
    if (a === 'rdone') { rec.reviewed = true; rec.check = checkImport(rec).ok ? 'ok' : 'diff'; save('imports'); toast('تم اعتماد المراجعة'); render(); }
    if (a === 'rdel' && await ask('حذف هذا الملف من التطبيق؟', 'حذف', true)) { await DB.del('files', rec.id); S.imports = S.imports.filter(f => f.id !== rec.id); save('imports'); go('import'); }
    if (a === 'rpdf') reviewedPdf(rec);
    if (a === 'ritems') {
      let n = 0;
      for (const r of rec.rows) { if (!String(r.desc).trim()) continue; if (S.items.some(i => i.name === r.desc)) continue; S.items.push({ id: uid(), code: '', name: r.desc, brand: '', model: '', unit: r.unit || 'حبة', cost: num(r.price), currency: cur, notes: 'من ' + rec.name }); n++; }
      save('items'); toast(n ? `تمت إضافة ${n} صنف إلى قائمة المعدات` : 'البنود موجودة مسبقاً');
    }
    if (a === 'rquote') {
      if (S.draft && (S.draft.lines.length || S.draft.customer.name) && !await ask('يوجد كوتيشن غير مكتمل — استبداله؟', 'استبدال', true)) return;
      const dft = blankDraft(); const v = monthVars(mkey(dft.date)); const mode = rec.mode || 'cost';
      dft.lines = rec.rows.filter(r => String(r.desc).trim()).map(r => {
        const c = num(r.price) * rate(cur, v);
        return { id: uid(), desc: r.desc, model: '', unit: r.unit || 'حبة', qty: num(r.qty) || 1, price: rnd(mode === 'cost' ? c * (1 + num(v.margin) / 100) : c), disc: 0, cost: mode === 'cost' ? rnd(c) : 0 };
      });
      dft.subject = rec.name; S.draft = dft; save('draft'); go('new'); toast('تم إنشاء كوتيشن من المستند — أكمل بيانات العميل');
    }
  };
}
function reviewedPdf(rec) {
  const c = checkImport(rec); const C = S.company; const cur = rec.cur || 'OMR';
  const doc = {
    company: C, accent: C.accent, number: '', title: { ar: 'مستند مُراجَع', en: 'REVIEWED DOCUMENT' },
    right: { title: 'المستند / Source', rows: [['اسم الملف', rec.name], ['عدد الصفحات', String(rec.pages)], ['عدد البنود', String(c.rows.length)]] },
    left: { title: 'المراجعة / Review', rows: [['تاريخ المراجعة', fmtDate(todayISO())], ['النتيجة', c.ok ? 'العمليات صحيحة ✔' : `يوجد فروقات (${c.rowsBad} بند)`], ['العملة', cur]] },
    columns: [
      { ar: 'م', en: '#', w: 58, get: (r, i) => String(i + 1) },
      { ar: 'الوصف', en: 'Description', flex: true, get: r => r.desc },
      { ar: 'الكمية', en: 'Qty', w: 92, get: r => fq(r.qty) },
      { ar: 'السعر', en: 'Price', w: 150, get: r => money(r.price) },
      { ar: 'في المستند', en: 'Stated', w: 160, get: r => r.has ? money(r.stated) : '—' },
      { ar: 'المحسوب', en: 'Computed', w: 160, get: r => money(r.comp), color: r => r.ok ? '#1f7a45' : '#c62828' },
    ],
    rows: c.rows,
    totals: [...(c.checks.some(x => x[0] === 'المجموع') ? [] : [['مجموع البنود المحسوب', money(c.sub)]]), ...c.checks.map(([l, a, b]) => [`${l} (المستند: ${money(a)})`, money(b) + (Math.abs(num(a) - b) <= 0.011 ? '  ✔' : '  ✖')]), [`الإجمالي المحسوب (${cur})`, money(c.checks.find(x => x[0] === 'الإجمالي النهائي')?.[2] ?? c.sub), true]],
    totalsNote: c.ok ? 'تمت مراجعة جميع العمليات الحسابية وهي مطابقة.' : 'الأرقام باللون الأحمر لا تطابق ما ورد في المستند الأصلي.',
    blocks: [{ title: 'ملاحظات المراجعة', lines: c.rows.filter(r => !r.ok).map((r, i) => ['', `${r.desc}: المستند ${money(r.stated)} — الصحيح ${money(r.comp)} (الفرق ${money(num(r.stated) - r.comp)})`]) }],
    signature: false,
  };
  previewDoc(doc, `مراجعة ${rec.name}`);
}

// ================= الإعدادات =================
function vSettings() {
  const tab = UI.setTab;
  const tabs = [['company', 'الشركة'], ['months', 'متغيرات الأشهر'], ['items', 'المعدات'], ['backup', 'نسخ احتياطي']];
  let body = '';
  if (tab === 'company') {
    const C = S.company; const f = (k, l, t = 'text', ex = '') => `<div><label>${l}</label><input data-c="${k}" type="${t}" value="${esc(C[k])}" ${ex}></div>`;
    body = `<div class="card"><h3>🏢 بيانات الشركة (تظهر في PDF)</h3><div class="grid g2">
      ${f('nameAr', 'اسم الشركة بالعربي')}${f('nameEn', 'اسم الشركة بالإنجليزي')}${f('crNo', 'السجل التجاري')}${f('vatNo', 'الرقم الضريبي')}
      ${f('phone', 'الهاتف', 'tel')}${f('email', 'البريد', 'email')}${f('website', 'الموقع')}${f('prefix', 'بادئة رقم العرض')}</div>
      <div style="margin-top:10px"><label>العنوان</label><input data-c="address" value="${esc(C.address)}"></div>
      <div style="margin-top:10px"><label>بيانات البنك (كل سطر منفصل)</label><textarea data-c="bank">${esc(C.bank)}</textarea></div>
      <div class="grid g3" style="margin-top:10px">${f('currency', 'العملة (عربي)')}${f('currencyEn', 'العملة (إنجليزي)')}${f('dec', 'الخانات العشرية', 'number', 'min="0" max="3"')}</div>
      <div class="grid g2" style="margin-top:10px"><div><label>لون التصميم في PDF</label><input data-c="accent" type="color" value="${esc(C.accent)}" style="height:44px;padding:4px"></div><div></div>
      <div><label>الشعار</label><div class="row">${C.logo ? `<img src="${C.logo}" style="height:44px;border-radius:8px;background:#fff">` : ''}<label class="btn sm o" style="margin:0">رفع<input type="file" accept="image/*" data-img="logo" class="hidden"></label>${C.logo ? '<button class="btn sm bad" data-rmimg="logo">حذف</button>' : ''}</div></div>
      <div><label>الختم / التوقيع</label><div class="row">${C.stamp ? `<img src="${C.stamp}" style="height:44px;border-radius:8px;background:#fff">` : ''}<label class="btn sm o" style="margin:0">رفع<input type="file" accept="image/*" data-img="stamp" class="hidden"></label>${C.stamp ? '<button class="btn sm bad" data-rmimg="stamp">حذف</button>' : ''}</div></div></div>
      <button class="btn p block" style="margin-top:12px" data-act="sample">معاينة نموذج PDF</button></div>`;
  }
  if (tab === 'months') {
    const k = UI.monthEdit || mkey(); const v = monthVars(k);
    const f = (key, l, ex = 'inputmode="decimal"') => `<div><label>${l}</label><input data-v="${key}" value="${esc(v[key])}" ${ex}></div>`;
    const ms = Object.keys(S.months).sort().reverse();
    body = `<div class="card"><h3>📅 متغيرات الشهر</h3>
      <div><label>الشهر</label><input type="month" id="mPick" value="${k}"></div>
      ${!v.reviewed ? `<div class="banner warn" style="margin-top:10px">${v.copiedFrom ? `منسوخة تلقائياً من ${monthLabel(v.copiedFrom)}` : 'قيم افتراضية'} — عدّلها ثم اضغط حفظ.</div>` : '<div class="banner ok" style="margin-top:10px">✔ تمت مراجعة متغيرات هذا الشهر</div>'}
      <div class="grid g3" style="margin-top:6px">${f('margin', 'هامش الربح %')}${f('vat', 'الضريبة %')}${f('validity', 'صلاحية العرض (يوم)', 'inputmode="numeric"')}
      ${f('usd', 'سعر الدولار USD')}${f('eur', 'سعر اليورو EUR')}${f('aed', 'سعر الدرهم AED')}</div>
      <div class="muted small" style="margin:6px 2px">أسعار الصرف = قيمة العملة الأجنبية بـ ${esc(S.company.currency)}. سعر البيع = التكلفة × سعر الصرف × (1 + الهامش).</div>
      <div class="grid" style="margin-top:8px">
        <div><label>شروط الدفع الافتراضية</label><textarea data-v="payment">${esc(v.payment)}</textarea></div>
        <div><label>مدة التسليم الافتراضية</label><textarea data-v="delivery">${esc(v.delivery)}</textarea></div>
        <div><label>الضمان الافتراضي</label><textarea data-v="warranty">${esc(v.warranty)}</textarea></div>
        <div><label>ملاحظات افتراضية</label><textarea data-v="notes">${esc(v.notes)}</textarea></div>
      </div>
      <button class="btn ok block" style="margin-top:12px" data-act="msave">✔ حفظ متغيرات ${monthLabel(k)}</button></div>
      <div class="card"><h3>الأشهر المسجلة</h3><div class="tw"><table class="t"><tr><th>الشهر</th><th>الهامش</th><th>الضريبة</th><th>الدولار</th><th>العروض</th></tr>
      ${ms.map(m => { const x = S.months[m]; return `<tr data-m="${m}" style="cursor:pointer"><td>${monthLabel(m)} ${x.reviewed ? '' : '<span class="warnc">•</span>'}</td><td class="num">${x.margin}%</td><td class="num">${x.vat}%</td><td class="num">${x.usd}</td><td>${S.quotes.filter(q => mkey(q.date) === m).length}</td></tr>`; }).join('')}</table></div></div>`;
  }
  if (tab === 'items') {
    const v = monthVars(mkey()); const s = UI.itemQ.toLowerCase();
    const its = S.items.filter(it => !s || (it.name + ' ' + it.code + ' ' + it.model + ' ' + it.brand).toLowerCase().includes(s));
    body = `<div class="card"><div class="row"><input id="iQ" class="sp" placeholder="بحث في المعدات..." value="${esc(UI.itemQ)}" style="flex:1"><button class="btn p" data-act="iadd">＋ صنف</button></div></div>
      <div class="card"><h3>⚙️ قائمة المعدات <span class="n">أسعار ${monthLabel(mkey())}</span></h3><div class="list">${its.map(it => `<div class="it" data-item="${it.id}"><div class="m"><b>${esc(it.name)}</b><span class="muted">${esc([it.code, it.brand, it.model].filter(Boolean).join(' · '))} · تكلفة <span class="num">${fq(it.cost)} ${it.currency}</span></span></div><div style="text-align:left"><b class="num">${money(sellPrice(it, v))}</b><br><span class="muted small">سعر البيع</span></div></div>`).join('') || '<div class="muted">لا توجد معدات. أضف أول صنف.</div>'}</div></div>`;
  }
  if (tab === 'backup') {
    body = `<div class="card"><h3>💾 النسخ الاحتياطي</h3><div class="muted" style="margin-bottom:10px">جميع البيانات محفوظة على هذا الجهاز فقط. صدّر نسخة احتياطية بانتظام.</div>
      <div class="grid"><button class="btn p" data-act="bexp">⤓ تصدير نسخة احتياطية</button><label class="btn o">⤒ استعادة من نسخة<input type="file" accept=".json,application/json" id="bImp" class="hidden"></label>
      <button class="btn bad" data-act="wipe">حذف جميع البيانات</button></div></div>
      <div class="card"><h3>ℹ️ حول التطبيق</h3><div class="muted">كوتيشن المعدات — الإصدار ${VER}<br>يعمل بدون إنترنت ويُثبت على الهاتف كتطبيق.</div>
      ${credit()}<div class="grid g2"><a class="btn o" href="https://wa.me/96894705916" target="_blank">💬 واتساب</a><a class="btn o" href="mailto:walzainn@gmail.com">✉ البريد</a></div>
      <div class="muted small" style="text-align:center;margin-top:8px">لطلب تصميم تطبيق: walzainn@gmail.com</div></div>`;
  }
  return `<div class="seg" id="sTabs">${tabs.map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>${body}`;
}
function bindSettings() {
  $('#sTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { UI.setTab = b.dataset.t; render(); } };
  const view = $('#view');
  view.oninput = e => {
    const el = e.target;
    if (el.dataset.c) { S.company[el.dataset.c] = el.type === 'number' ? num(el.value) : el.value; clearTimeout(view._c); view._c = setTimeout(() => save('company'), 400); }
    if (el.id === 'iQ') { UI.itemQ = el.value; clearTimeout(view._q); view._q = setTimeout(() => { render(); const i = $('#iQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 350); }
  };
  view.onchange = async e => {
    const el = e.target;
    if (el.dataset.img && el.files[0]) { S.company[el.dataset.img] = await readImage(el.files[0], el.dataset.img === 'logo' ? 500 : 400); save('company'); render(); }
    if (el.id === 'mPick' && el.value) { UI.monthEdit = el.value; render(); }
    if (el.id === 'bImp' && el.files[0]) {
      try {
        const data = JSON.parse(await el.files[0].text());
        if (!data.app || data.app !== 'equip-quote') throw new Error('الملف ليس نسخة احتياطية لهذا التطبيق');
        if (!await ask(`استعادة النسخة (${data.quotes?.length || 0} عرض)؟ ستُستبدل البيانات الحالية.`, 'استعادة', true)) return;
        for (const k of KEYS) if (data[k] !== undefined) S[k] = data[k];
        S.imports = (S.imports || []);
        await save(...KEYS); render(); toast('تمت الاستعادة');
      } catch (err) { toast('خطأ: ' + err.message, 3500); }
    }
  };
  view.onclick = async e => {
    const rm = e.target.closest('[data-rmimg]'); if (rm) { S.company[rm.dataset.rmimg] = ''; save('company'); render(); return; }
    const m = e.target.closest('[data-m]'); if (m) { UI.monthEdit = m.dataset.m; render(); window.scrollTo(0, 0); return; }
    const it = e.target.closest('[data-item]'); if (it) { itemForm(S.items.find(x => x.id === it.dataset.item), render); return; }
    const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
    if (a === 'msave') {
      const k = UI.monthEdit || mkey(); const v = S.months[k];
      $$('[data-v]').forEach(i => { v[i.dataset.v] = ['payment', 'delivery', 'warranty', 'notes'].includes(i.dataset.v) ? i.value : num(i.value); });
      v.reviewed = true; delete v.copiedFrom; await save('months');
      if (S.draft && mkey(S.draft.date) === k) { // تحديث المسودة بالمتغيرات الجديدة
        S.draft.lines.forEach(l => { const it = S.items.find(x => x.id === l.itemId); if (it) { l.price = sellPrice(it, v); l.cost = rnd(costOMR(it, v)); } });
        save('draft');
      }
      toast(`تم حفظ متغيرات ${monthLabel(k)}`); render();
    }
    if (a === 'iadd') itemForm(null, render);
    if (a === 'sample') previewDoc(quoteDoc(sampleQuote()), 'نموذج عرض سعر');
    if (a === 'bexp') {
      const data = { app: 'equip-quote', ver: VER, exported: new Date().toISOString() }; for (const k of KEYS) data[k] = S[k];
      download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `نسخة-كوتيشن-${todayISO()}.json`); toast('تم التصدير');
    }
    if (a === 'wipe' && await ask('حذف جميع البيانات نهائياً من هذا الجهاز؟', 'حذف الكل', true)) {
      await DB.clear('kv'); await DB.clear('files'); S = { company: { ...DEF_COMPANY }, months: {}, items: [], quotes: [], counters: {}, draft: null, imports: [] }; render(); toast('تم حذف البيانات');
    }
  };
}
function sampleQuote() {
  const v = monthVars(mkey());
  const q = { number: 'QT-0000-000', date: todayISO(), validity: v.validity, subject: 'نموذج توضيحي', customer: { name: 'اسم العميل', company: 'شركة العميل', phone: '+968 9000 0000', email: '', address: 'مسقط' }, extraDisc: 0, payment: v.payment, delivery: v.delivery, warranty: v.warranty, notes: v.notes,
    lines: [{ desc: 'مولد كهربائي ديزل 100 كيلو فولت أمبير', model: 'Perkins', unit: 'حبة', qty: 2, price: 4850, disc: 0 }, { desc: 'ضاغط هواء صناعي', model: 'Atlas Copco GA11', unit: 'حبة', qty: 1, price: 3200, disc: 5 }, { desc: 'رافعة شوكية كهربائية 3 طن', model: 'Toyota', unit: 'حبة', qty: 1, price: 9800, disc: 0 }], totals: { vat: v.vat } };
  return q;
}
function itemForm(it, after) {
  const isNew = !it; it = it || { id: uid(), code: '', name: '', brand: '', model: '', unit: 'حبة', cost: '', currency: 'OMR', notes: '' };
  const v = monthVars(mkey());
  modal(`<h2>${isNew ? 'صنف جديد' : 'تعديل صنف'}</h2><div class="grid g2">
    <div style="grid-column:1/-1"><label>اسم المعدة *</label><input id="fName" value="${esc(it.name)}"></div>
    <div><label>الكود</label><input id="fCode" value="${esc(it.code)}"></div><div><label>الماركة</label><input id="fBrand" value="${esc(it.brand)}"></div>
    <div><label>الموديل</label><input id="fModel" value="${esc(it.model)}"></div><div><label>الوحدة</label><input id="fUnit" value="${esc(it.unit)}"></div>
    <div><label>سعر التكلفة</label><input id="fCost" inputmode="decimal" value="${esc(it.cost)}"></div>
    <div><label>عملة التكلفة</label><select id="fCur">${['OMR', 'USD', 'EUR', 'AED'].map(c => `<option ${it.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div style="grid-column:1/-1"><label>ملاحظات</label><input id="fNotes" value="${esc(it.notes)}"></div></div>
    <div class="banner info" style="margin-top:10px" id="fSell"></div>
    <div class="row"><button class="btn ok sp" id="fSave">حفظ</button>${isNew ? '' : '<button class="btn bad" id="fDel">حذف</button>'}<button class="btn o sp" id="fX">إلغاء</button></div>`);
  const upd = () => $('#fSell').innerHTML = `سعر البيع لشهر ${monthLabel(mkey())}: <b class="num">${money(sellPrice({ cost: $('#fCost').value, currency: $('#fCur').value }, v))}</b> ${esc(S.company.currency)}`;
  upd(); $('#fCost').oninput = upd; $('#fCur').onchange = upd;
  $('#fX').onclick = closeModal;
  $('#fSave').onclick = () => {
    if (!$('#fName').value.trim()) return toast('اسم المعدة مطلوب');
    Object.assign(it, { name: $('#fName').value.trim(), code: $('#fCode').value, brand: $('#fBrand').value, model: $('#fModel').value, unit: $('#fUnit').value, cost: num($('#fCost').value), currency: $('#fCur').value, notes: $('#fNotes').value });
    if (isNew) S.items.push(it); save('items'); closeModal(); after && after(); toast('تم الحفظ');
  };
  if (!isNew) $('#fDel').onclick = async () => { if (await ask('حذف ' + it.name + '؟', 'حذف', true)) { S.items = S.items.filter(x => x.id !== it.id); save('items'); after && after(); } };
}

// ================= التشغيل =================
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (UI.view === 'home') render(); });
(async () => {
  const t0 = Date.now();
  try { await DB.open(); await load(); } catch (e) { toast('تعذر فتح قاعدة البيانات: ' + e.message, 5000); }
  render();
  setTimeout(() => $('#splash').classList.add('out'), Math.max(0, 2300 - (Date.now() - t0)));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
