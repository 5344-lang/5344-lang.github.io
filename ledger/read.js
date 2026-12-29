/* 영수증에서 읽은 글자로 가게, 날짜, 금액을 찾아요. 확실하지 않으면 sure=false로 알려요. */
const RECEIPT = (() => {
  const NUM = /(?<![\d.,-])(\d{1,3}(?:\s?[,.]\s?\d{3})+|\d{3,8})(?![\d]|[.,-]\d)/g;
  const nums = s => [...s.replace(/[₩￦\\]/g, ' ').matchAll(NUM)].map(m => Number(m[1].replace(/\D/g, ''))).filter(n => n >= 100 && n <= 99999999);
  const flat = s => s.replace(/\s+/g, '');
  const STRONG = /받을금액|받을돈|결제금액|승인금액|거래금액|합계금액|총금액|총결제|청구금액|총액|총합계|합계|이용금액|매출금액|판매금액|판매총액|구매금액|TOTAL|AMOUNT/i;
  const WEAK = /신용카드|카드결제|카드금액|체크카드|일시불|현금영수증|결제|금액/;
  const NOT = /할인|거스름|잔돈|받은|포인트|적립|잔액|부가|세액|VAT|TAX|과세|면세|공급|단가|수량|사업자|전화|TEL|승인번호|카드번호|번호|봉사료|SUBTOTAL|소계|누적|한도|%/i;
  const pad = n => String(n).padStart(2, '0');

  function date(lines, today) {
    let best = null;
    const R = /(?<!\d)(20\d{2}|\d{2})\s?(?:-{1,2}|[./년])\s?(\d{1,2})\s?(?:-{1,2}|[./월])\s?(\d{1,2})(?!\d)/g;
    const C = /(?<!\d)(20\d{2})(0[1-9]|1[0-2])([0-2]\d|3[01])(?!\d)/g;
    lines.forEach((l, i) => {
      for (const m of [...l.matchAll(R), ...l.matchAll(C)]) {
        const y = m[1].length === 2 ? 2000 + +m[1] : +m[1], mo = +m[2], d = +m[3], v = `${y}-${pad(mo)}-${pad(d)}`;
        if (mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate() || v > today || y < 2015) continue;
        const near = flat((lines[i - 1] || '') + l);
        let s = m[1].length === 4 ? 3 : 2;
        if (/\d{1,2}:\d{2}/.test(l)) s += 3; else if (/\d{1,2}:\d{2}/.test(lines[i + 1] || '')) s += 1;
        if (/일시|일자|날짜|거래일|판매일|승인일|주문일|DATE/i.test(near)) s += 2;
        if (/유효|까지|환불|교환|발행일|개업|행사|기간|~/.test(flat(l))) s -= 4;
        if (!best || s > best.s) best = { v, s };
      }
    });
    if (!best || best.s < 1) return null;
    const old = (new Date(today) - new Date(best.v)) / 864e5;
    return { value: best.v, sure: best.s >= 4 && old < 366 };
  }

  function amount(lines) {
    const S = new Map(), why = new Map(), add = (n, s, w) => { S.set(n, (S.get(n) || 0) + s); if (w) why.set(n, (why.get(n) || 0) + 1); };
    const all = lines.flatMap(l => /사업자|TEL|전화|승인번호|카드번호|가맹|\d{3}-\d{2}-\d{5}|0\d{1,2}[-)]\s?\d{3,4}-/i.test(l) || /(20)?\d{2}[-./]\d{1,2}[-./]\d{1,2}/.test(l) ? [] : nums(l));
    lines.forEach((l, i) => {
      const f = flat(l); if (/^[\[(]?금액[\])]?$|(수량|단가).*금액/.test(f)) return; if (NOT.test(f) && !/받을|합계|총|결제금액|승인금액/.test(f)) return;
      const k = STRONG.exec(f) ? 5 : WEAK.test(f) ? 2 : 0; if (!k) return;
      if (/부가세|세액|할인|공급/.test(f) && !/포함/.test(f)) return;
      const here = nums(l);
      if (here.length) { add(here[here.length - 1], k, k === 5); return; }
      for (let j = i + 1; j <= i + 3 && j < lines.length; j++) { const g = flat(lines[j]); if (/[가-힣A-Za-z]{2,}/.test(g.replace(/원/g, ''))) { if (NOT.test(g)) break; continue; } const n = nums(lines[j]); if (n.length) { add(n[n.length - 1], k - 1, k === 5); break; } }
    });
    /* 공급가액 + 부가세 = 합계가 맞으면 그 합계를 믿어요. */
    const set = new Set(all); let eq = 0;
    for (const t of set) { const v = Math.round(t / 11); for (const x of [v, v - 1, v + 1]) if (t >= 1100 && set.has(x) && set.has(t - x)) { add(t, 5); eq = Math.max(eq, t); break; } }
    all.forEach(n => S.has(n) && add(n, .6));
    /* 카드 할인: 합계에서 할인을 뺀 값이 영수증에 따로 있으면 실제로 낸 돈은 그쪽이에요. */
    const hot = [...S].sort((a, b) => b[1] - a[1])[0];
    if (hot && lines.some(l => /할인/.test(l))) for (const d of set) { const x = hot[0] - d; if (d < hot[0] / 2 && set.has(x) && lines.some(l => /할인/.test(l) && nums(l).includes(d)) && lines.some(l => /\[?(승인|결제|청구)?금액\]?|신용카드/.test(flat(l)) && !/할인/.test(l) && nums(l).includes(x))) { add(x, hot[1] + 2, true); add(x, 0, true); why.set(hot[0], 0); eq = x; S.set(hot[0], hot[1] - 2); break; } }
    const top = [...S].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    if (!top.length) { const rest = /거스름|받은\s?(금액|돈)/.test(lines.join()) ? all.filter((n, i) => all.indexOf(n) !== i) : [], m = Math.max(0, ...(rest.length ? rest : all)); return m ? { value: m, sure: false } : null; }
    const [v, s] = top[0], next = top[1] ? top[1][1] : 0;
    return { value: v, sure: !!(v === eq || (why.get(v) || 0) >= 2 || (why.get(v) && top.length === 1 && v === Math.max(...all))) && s - next >= 1.5 };
  }

  const BADSHOP = /영수증|매출전표|전표|신용|승인|카드|고객|매장용|가맹점용|회원용|주문|테이블|번호|대표|사업자|주소|전화|TEL|FAX|일시|일자|감사|환영|교환|환불|상품|품명|단가|수량|금액|합계|POS|계산원|담당|캐셔|WWW|HTTP|\.com|\.kr|RECEIPT|[가-힣]{1,4}(특별시|광역시|시|도)[가-힣]*(시|군|구)|(로|길)\d|\d{3}-\d/i;
  const clean = s => s.replace(/^[^가-힣A-Za-z0-9(㈜]+/, '').replace(/^\(?(주|유|株)\)|㈜|주식회사/g, ' ').replace(/[\s:|*=\-_.,]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const cut = s => clean(s.replace(/\[.*?\]/g, ' ').split(/\s\S*[시군구]\s\S*[로길동]\s?\d|\s\d{3}-?\d{2}-?\d{5}|\d{3}-\d{2}-\d{5}|\s*(?:대\s?표|성\s?명|사업자|TEL|T\.\s?\d|전화|결제\s?방식|거래번호)/i).map(x => x.trim()).filter(Boolean)[0] || '');
  function shop(lines) {
    const L = /(상\s?호\s?명?|가\s?맹\s?점\s?명|(?:주문\s?)?매\s?장\s?명?|점\s?포\s?명|업\s?체\s?명|판매자)\s*[)\]]?\s*([:：]?)\s*(.*)$/;
    for (let i = 0; i < lines.length; i++) {
      const m = L.exec(lines[i]); if (!m || /가맹점\s?번호|가맹점주소|매장\s?주소|구매\s?매장|매장에|매장에서/.test(lines[i])) continue;
      if (/매장$/.test(flat(m[1])) && !m[2]) continue;
      for (const c of [m[3], m[2] && !m[3] ? lines[i + 1] || '' : '']) { const v = cut(c.replace(/^[^가-힣A-Za-z0-9(㈜]+/, '')); if (/[가-힣A-Za-z]{2}/.test(v) && !/^\d[\d-]*$/.test(v) && !BADSHOP.test(flat(v))) return { value: v, sure: true }; }
    }
    /* 이름표가 없으면 위쪽 줄에서 가게 이름 같은 것을 골라요. '점'으로 끝나거나 한글이면 앞세워요. */
    let best = null;
    lines.slice(0, 10).some((l, i) => {
      if (/^\[?(메뉴|상품명?|품명)/.test(flat(l))) return true;
      const v = cut(l); if (!/[가-힣A-Za-z]{2}/.test(v) || BADSHOP.test(flat(v)) || /\d{4,}|외\s?\d\s?명|외\s?\d$|유형|포장|:/.test(v)) return false;
      let p = 10 - i; if (/점(\s?\(.*\))?(\s|$)|점\)$/.test(v)) p += 12; else if (/\(주\)|㈜|주식회사/.test(l)) p += 5; if (/[가-힣]{2}/.test(v)) p += 6;
      if (/결제|금융|카드|밴|VAN|KICC|KOCES/i.test(l)) p -= 9; if (v.length > 22) p -= 6;
      if (!best || p > best.p) best = { v, p }; return false;
    });
    return best && best.p > 0 ? { value: best.v, sure: false } : null;
  }
  return (text, today) => {
    const lines = String(text).replace(/\uFEFF|_{5,}/g, '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    return { shop: shop(lines), date: date(lines, today), amount: amount(lines), lines: lines.length };
  };
})();
if (typeof module !== 'undefined') module.exports = RECEIPT;
