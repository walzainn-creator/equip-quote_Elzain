// تفقيط المبالغ (كتابة المبلغ بالحروف) بالعربية والإنجليزية
const ONES_M = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const ONES_F = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع'];
const TEENS_M = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TEENS_F = ['عشر', 'إحدى عشرة', 'اثنتا عشرة', 'ثلاث عشرة', 'أربع عشرة', 'خمس عشرة', 'ست عشرة', 'سبع عشرة', 'ثماني عشرة', 'تسع عشرة'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUND = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

// العدد من 1 إلى 999 (fem: للمعدود المؤنث)
function below1000(n, fem) {
  const h = Math.floor(n / 100), r = n % 100, parts = [];
  if (h) parts.push(HUND[h]);
  if (r) {
    const O = fem ? ONES_F : ONES_M;
    if (r < 10) parts.push(O[r]);
    else if (r < 20) parts.push((fem ? TEENS_F : TEENS_M)[r - 10]);
    else { const u = r % 10, t = Math.floor(r / 10); parts.push(u ? `${O[u]} و${TENS[t]}` : TENS[t]); }
  }
  return parts.join(' و');
}
function scale(n, one, two, plural, acc, last, twoC) { // آلاف / ملايين (last: يليه المعدود مباشرة)
  if (n === 1) return one;
  if (n === 2) return last ? twoC : two;
  const r = n % 100;
  const w = below1000(n, false);
  if (r >= 3 && r <= 10) return `${w} ${plural}`;
  if (r >= 11) return `${w} ${last ? one : acc}`;
  return `${w} ${one}`;
}
export function arWords(n, fem = false) {
  n = Math.floor(n);
  if (n === 0) return 'صفر';
  const parts = [];
  const mil = Math.floor(n / 1e6), th = Math.floor((n % 1e6) / 1000), rest = n % 1000;
  if (mil) parts.push(scale(mil, 'مليون', 'مليونان', 'ملايين', 'مليوناً', !th && !rest, 'مليونا'));
  if (th) parts.push(scale(th, 'ألف', 'ألفان', 'آلاف', 'ألفاً', !rest, 'ألفا'));
  if (rest) parts.push(below1000(rest, fem));
  return parts.join(' و');
}
// اسم العملة حسب العدد
function curAr(n, c) {
  const r = n % 100;
  if (n === 1) return c.single;
  if (n === 2) return c.two;
  if (r >= 3 && r <= 10) return c.plural;
  if (r >= 11) return c.acc;
  return c.one;
}
const CUR = {
  OMR: { main: { one: 'ريال عماني', single: 'ريال عماني واحد', two: 'ريالان عمانيان', plural: 'ريالات عمانية', acc: 'ريالاً عمانياً' }, minor: { one: 'بيسة', single: 'بيسة واحدة', two: 'بيستان', plural: 'بيسات', acc: 'بيسة', fem: true }, div: 1000, en: ['Omani Rials', 'Baisa'] },
  AED: { main: { one: 'درهم إماراتي', single: 'درهم إماراتي واحد', two: 'درهمان إماراتيان', plural: 'دراهم إماراتية', acc: 'درهماً إماراتياً' }, minor: { one: 'فلس', single: 'فلس واحد', two: 'فلسان', plural: 'فلوس', acc: 'فلساً' }, div: 100, en: ['UAE Dirhams', 'Fils'] },
  SAR: { main: { one: 'ريال سعودي', single: 'ريال سعودي واحد', two: 'ريالان سعوديان', plural: 'ريالات سعودية', acc: 'ريالاً سعودياً' }, minor: { one: 'هللة', single: 'هللة واحدة', two: 'هللتان', plural: 'هللات', acc: 'هللة', fem: true }, div: 100, en: ['Saudi Riyals', 'Halalas'] },
  USD: { main: { one: 'دولار أمريكي', single: 'دولار أمريكي واحد', two: 'دولاران أمريكيان', plural: 'دولارات أمريكية', acc: 'دولاراً أمريكياً' }, minor: { one: 'سنت', single: 'سنت واحد', two: 'سنتان', plural: 'سنتات', acc: 'سنتاً' }, div: 100, en: ['US Dollars', 'Cents'] },
};
export function amountAr(amount, code = 'OMR', dec = 3) {
  const c = CUR[code] || CUR.OMR;
  const f = 10 ** dec;
  const total = Math.round(Math.abs(amount) * f);
  const main = Math.floor(total / f);
  const minor = Math.round((total % f) * c.div / f);
  let s = 'فقط ';
  if (main) s += (main === 1 ? '' : main === 2 ? '' : arWords(main) + ' ') + curAr(main, c.main);
  if (minor) s += (main ? ' و' : '') + (minor === 1 || minor === 2 ? '' : arWords(minor, !!c.minor.fem) + ' ') + curAr(minor, c.minor);
  if (!main && !minor) s += 'صفر';
  return s.replace(/\s+/g, ' ').trim() + ' لا غير';
}

const E1 = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const E10 = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function en999(n) {
  const h = Math.floor(n / 100), r = n % 100, p = [];
  if (h) p.push(E1[h] + ' Hundred');
  if (r) p.push(r < 20 ? E1[r] : E10[Math.floor(r / 10)] + (r % 10 ? '-' + E1[r % 10] : ''));
  return p.join(' ');
}
export function enWords(n) {
  n = Math.floor(n); if (!n) return 'Zero';
  const p = []; const b = Math.floor(n / 1e9), m = Math.floor(n % 1e9 / 1e6), t = Math.floor(n % 1e6 / 1000), r = n % 1000;
  if (b) p.push(en999(b) + ' Billion'); if (m) p.push(en999(m) + ' Million'); if (t) p.push(en999(t) + ' Thousand'); if (r) p.push(en999(r));
  return p.join(' ');
}
export function amountEn(amount, code = 'OMR', dec = 3) {
  const c = CUR[code] || CUR.OMR; const f = 10 ** dec;
  const total = Math.round(Math.abs(amount) * f);
  const main = Math.floor(total / f), minor = Math.round((total % f) * c.div / f);
  let s = main || !minor ? `${c.en[0]} ${enWords(main)}` : '';
  if (minor) s += `${main ? ' and ' : ''}${c.en[1]} ${enWords(minor)}`;
  return s + ' Only';
}
