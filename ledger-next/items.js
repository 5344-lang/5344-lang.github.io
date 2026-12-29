/* 영수증 글자에서 산 물품을 뽑아요. 물품 금액을 더해 합계와 맞으면 sure=true예요. */
const ITEMS = (() => {
  const flat = s => s.replace(/\s+/g, '');
  const HEAD = /^\[?(상품명?|품명|품목|메뉴명?|제품명?)\]?($|[\[(]?(단가|수량|금액|할인|가격))/;
  const COL = /^[\[\]()]*(단가|수량|금액|할인|할인액|가격|상품명?|품명|품목|메뉴명?|코드|번호|no\.?|비고)+[\[\]()]*$/i;
  const STOP = /^[\[(]*(소계?$|소계|합계|합$|총|계$|주문금액|주문합계|결제|과세|면세|면과|부가|부$|가세|공급|받을|받은|카드|신용|현금|거스름|판매금액|판매총액|상품수량|구매수량|수량합|배달비|거래|승인|캐셔|교환|영수증번호|합[|상계])|합계금액|과세물품|면세물품|세물품가액|결제금액|일회용수저|비닐봉투|^순매출|^봉사료|^판매계/;
  const JUNK = /^NO\s?[:.]|사업자|대표자?[:：]|TEL|전화|주소|https?:|www\.|재출력|중복사용|영수증|\d{4}-+\d{1,2}-+\d{1,2}|\d{3}-\d{2}-\d{5}|환불|테이블|직원|번호[:：]/i;
  const OPT = /^\s*(?:[+▶•·└ㄴ→>]|-\s?[가-힣A-Za-z]|추천\s?드레싱)/;
  const MONEY = /(-?)\s?[W₩￦#\\]?\s?(\d{1,3}(?:\s?[,.]\s?\d{3})+|\d{3,6}|0+)(?![\d.,]*\d)\s?원?\s?[A-Z]?(?=\s|$)/g;

  /* 한 줄을 이름과 숫자로 나눠요. 긴 상품 번호는 이름을 가르는 자리로 봐요. */
  function split(l) {
    const parts = l.replace(/^\s*\(?\d{2,4}\)\s*/, '').replace(/^\s*0\d\s+(?=\D)/, '').split(/\s*\b\d{7,}\b\s*/), out = [];
    parts.forEach(p => {
      const bare = p.replace(/\d{1,2}%/g, ' '); let nums = [], q = 0;
      const rest = ' ' + bare + ' ';
      const tail = /((?:\s(?:-?\s?[W₩￦#\\]?\s?\d[\d,. ]*\s?원?\s?[A-Z]?|\d{1,3}\s?개|[()\-]+|\(-?\d+\)))+)\s*$/.exec(rest);
      let name = rest, tl = '';
      if (tail) { name = rest.slice(0, tail.index); tl = tail[1]; }
      tl = tl.replace(/(\d)\s?([,.])\s?(?=\d{3}(\D|$))/g, '$1,');
      for (const m of tl.matchAll(/(-?)\s?[W₩￦#\\]?\s?(\d{1,3}(?:,\d{3})+|\d+)/g)) { const n = Number(m[2].replace(/,/g, '')); if (n === 0) nums.push(0); else if (n < 100 && !m[1]) q = n; else if (n >= 10 && n < 1e8) nums.push(m[1] ? -n : n); }
      name = name.trim();
      /* '말차 160'처럼 이름 끝에 붙은 쉼표 없는 숫자는 용량이라 이름에 둬요. */
      if (name && nums.length === 1 && Math.abs(nums[0]) < 1000 && !/[,W₩￦#]/.test(tl)) { name += ' ' + tl.trim(); nums = []; q = 0; }
      out.push({ name: /[가-힣]|[A-Za-z]{2,}/.test(name) ? name : '', nums, q });
    });
    return out.filter(o => o.name || o.nums.length || o.q);
  }
  const tidy = s => s.replace(/(\s\d{1,3}(,\d{3})+)+\s*$/, '').replace(/^[*★\s\d]*(?=[*★])|^\d{1,2}\)\s*/, '').replace(/^[*★#\s.]+/, '').replace(/\s*[:：*]+\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 40);

  const CODE = /^[A-Z]{0,3}[-\d]{5,}$/;
  /* 글자 읽기가 줄 순서를 섞어 놓을 때가 많아서, 읽는 자리를 여러 가지로 잡아 보고 합계와 맞는 것을 골라요. */
  function regions(lines, total) {
    const out = [], heads = lines.map((l, i) => HEAD.test(flat(l)) && !/^상품수량\d*$/.test(flat(l)) ? i : -1).filter(i => i >= 0);
    if (!heads.length) { const i = lines.findIndex(l => /^\[?수량\]?/.test(flat(l)) && !/\d/.test(l)); if (i > 0) heads.push(i); }
    const pick = (from, loose) => {
      const r = [];
      for (let i = from; i < lines.length; i++) {
        let l = lines[i]; const f = flat(l);
        if (COL.test(f) || !f) continue;
        if (loose) {
          const n = [...l.matchAll(/\d[\d,]*\d/g)].map(m => +m[0].replace(/,/g, ''));
          if (r.length && n.includes(total) && /^[^가-힣]*$/.test(l) && r.some(x => /[가-힣A-Za-z]/.test(x)) && r.filter(x => /\d{3}/.test(x)).length > 1) break;
          if (JUNK.test(l)) continue;
          if (STOP.test(f) || /물품가액/.test(f)) { const m = /^([\d,.\s]+)\s\D+$/.exec(l); if (m) r.push(m[1]); else if (/\d{3}/.test(l)) break; continue; }
        } else if (STOP.test(f)) break;
        else if (JUNK.test(l)) continue;
        r.push(l);
      }
      return r;
    };
    heads.slice(0, 2).forEach(h => { out.push({ r: pick(h + 1), head: 1 }); out.push({ r: pick(h + 1, 1), head: 1 }); });
    let seg = []; const segs = [];
    lines.forEach(l => { const f = flat(l); if (STOP.test(f) || JUNK.test(l)) { if (seg.length) segs.push(seg); seg = []; } else if (!COL.test(f)) seg.push(l); }); if (seg.length) segs.push(seg);
    segs.forEach(r => out.push({ r }));
    return out;
  }

  function build(lines, how) {
    const P = lines.flatMap(l => split(l).map(p => ({ ...p, opt: OPT.test(l), raw: l })));
    const done = [], wait = []; let run = null, opt = '';
    const flush = () => {
      if (!run) return; const r = run; run = null;
      let v = r.plus.filter(n => n > 0); if (!v.length) return;
      if (how.queue && wait.length > 1 && v.length >= wait.length) {
        const u = []; v.forEach(n => { if (!(u[u.length - 1] === n && v.length > wait.length)) u.push(n); });
        wait.splice(0).forEach((w, i) => u[i] && done.push({ ...w, amount: u[i], q: 1 })); return;
      }
      const n = v[v.length - 1]; let w = how.queue ? wait.shift() : wait.pop(); if (!how.queue) wait.length = 0;
      if (!w && opt) w = { name: tidy(opt.split('%').pop()) };
      if (w) { const un = v.length > 1 ? v[0] : 0; done.push({ ...w, amount: n, q: un && n % un === 0 && n / un < 100 ? n / un : r.q || w.q || 1 }); }
    };
    P.forEach(p => {
      if (CODE.test(flat(p.name))) p.name = '';
      if (/할인/.test(p.name) || p.nums.some(n => n < 0)) {
        flush(); const d = p.nums.find(n => n < 0), it = done[done.length - 1]; if (how.noMinus) return;
        if (d && it) { const after = p.nums[p.nums.indexOf(d) + 1]; if (after > 0) it.amount = after; else if (it.cut !== d) it.amount += d; it.cut = d; }
        return;
      }
      if (how.one) p.nums = p.nums.map(n => n >= 11000 && n < 20000 ? (p.q = 1, n - 10000) : n);
      if (p.name) {
        flush();
        if (p.opt) { opt = how.noOpt ? '' : p.raw.replace(OPT, ''); if (p.nums.some(n => n > 0)) { wait.push({ name: tidy(opt), q: p.q }); run = { plus: p.nums, q: p.q }; } return; }
        if (flat(p.name).replace(/[^가-힣A-Za-z]/g, '').length < 2) { if (p.nums.length) run = { plus: p.nums, q: p.q }; return; }
        wait.push({ name: tidy(p.name), q: p.q }); if (p.nums.length) run = { plus: p.nums, q: p.q };
      } else { if (run && run.plus.some(n => n > 0) && p.q && (run.q || p.nums.length) && !(run.plus.length === 1 && !p.nums.length && !run.q)) flush(); run = run || { plus: [], q: 0 }; run.plus.push(...p.nums); if (p.q) run.q = p.q; }
    });
    flush();
    return done.filter(x => x.amount > 0).map(({ name, amount, q }) => ({ name, qty: q || 1, amount }));
  }

  /* 이름이 먼저 몰려 나오고 금액이 뒤섞였을 때: 이어진 금액 몇 개를 더해 합계가 되는 자리를 찾아요. */
  function flatMatch(lines, total, NOPE) {
    const N = [], V = []; let plus = false;
    lines.forEach(l => { if (/^[+>]+$/.test(flat(l))) { plus = true; return; } split(l).forEach(p => { if (p.name && !CODE.test(flat(p.name))) { if (!plus && !OPT.test(l) && flat(p.name).length > 1 && !NOPE.test(p.name) && !/^추천/.test(p.name)) N.push(tidy(p.name)); if (!OPT.test(l)) plus = false; } p.nums.forEach(n => { if (n > 0 && V[V.length - 1] !== n) V.push(n); }); }); });
    if (N.length < 2 || N.length > 40) return null;
    for (let i = 0; i + N.length <= V.length; i++) { const v = V.slice(i, i + N.length); if (v.reduce((a, b) => a + b) === total) return N.map((name, k) => ({ name, qty: 1, amount: v[k] })); }
    return null;
  }

  return (text, total) => {
    const lines = String(text).replace(/\uFEFF|_{5,}/g, '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const sum = s => s.reduce((a, x) => a + x.amount, 0), all = [];
    const G = regions(lines, total);
    for (const h of [{}, { queue: 1 }, { noMinus: 1 }, { one: 1 }, { queue: 1, noMinus: 1 }, { noOpt: 1 }]) for (const g of G) all.push({ s: build(g.r, h), head: g.head });
    const NOPE = /카드|승인|합계|결제|할인|매출|VAN|포인트|현금|부가|공급|금액|청구|총액|정가|잔여|쿠폰|배달비|^NO\b|원$|\d{2}:\d{2}/i, ok = s => s.length && s.every(x => !NOPE.test(x.name)), good = s => s.filter(x => !NOPE.test(x.name));
    const hit = all.find(x => x.head && ok(x.s) && sum(x.s) === total) || all.find(x => ok(x.s) && sum(x.s) === total);
    if (hit) return { items: hit.s, sure: !!hit.head || hit.s.length > 1 };
    for (const g of G) if (g.head) { const m = flatMatch(g.r, total, NOPE); if (m) return { items: m, sure: true }; }
    /* 카드 할인을 받으면 물품 합이 낸 돈보다 커요. 그 합과 할인액이 영수증에 적혀 있으면 맞는 것으로 봐요. */
    const nums = new Set(lines.flatMap(l => [...l.replace(/(\d)\s?([,.])\s?(?=\d{3}(\D|$))/g, '$1,').matchAll(/\d{1,3}(?:,\d{3})+/g)].map(m => +m[0].replace(/,/g, ''))));
    if (lines.some(l => /할인/.test(l))) { const n = all.find(x => ok(x.s) && sum(x.s) > total && nums.has(sum(x.s)) && nums.has(sum(x.s) - total)); if (n) return { items: n.s, sure: true, cut: sum(n.s) - total }; }
    /* 이름이 하나뿐인데 금액이 멀리 떨어져 있으면 합계가 그 물품 값이에요. */
    if (G[0] && G[0].head) { const n = G[0].r.flatMap(split).filter(p => p.name && flat(p.name).length > 1); if (n.length === 1 && total) return { items: [{ name: tidy(n[0].name), qty: 1, amount: total }], sure: false }; }
    const best = all.map(x => ({ ...x, s: good(x.s) })).filter(x => x.head && x.s.length && sum(x.s) <= total * 1.2).sort((a, b) => Math.abs(sum(a.s) - total) - Math.abs(sum(b.s) - total))[0];
    return { items: best ? best.s : [], sure: false };
  };
})();
if (typeof module !== 'undefined') module.exports = ITEMS;
