/* 저장하는 곳: 쓰는 사람의 구글 드라이브.
   이 앱이 만든 시트와 사진만 읽고 써요(drive.file). 장부 내용은 다른 곳으로 보내지 않아요. */
const CLIENT_ID = '903172799700-fiadro5knlv2a5srqui73dg0vemqnfo8.apps.googleusercontent.com';
const STORE = (() => {
  const SCOPE = 'openid email https://www.googleapis.com/auth/drive.file';
  const HOME = location.origin + location.pathname.replace(/index\.html$/, '');
  const DRIVE = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files', SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/';
  const K = 'ledger.';
  const get = k => { try { return JSON.parse(localStorage.getItem(K + k)); } catch { return null; } };
  const set = (k, v) => v == null ? localStorage.removeItem(K + k) : localStorage.setItem(K + k, JSON.stringify(v));
  const p2 = n => String(n).padStart(2, '0');
  const toSerial = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5 + 25569; };
  const fromSerial = n => new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10);
  const asDate = v => typeof v === 'number' ? fromSerial(v) : /^\d{4}-\d{2}-\d{2}/.test(v || '') ? v.slice(0, 10) : '';
  const now = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
  let sheet, folder;

  /* ---- 로그인 ---- */
  const token = () => { const t = get('token'); return t && t.until > Date.now() + 60000 ? t.value : ''; };
  function login(silent, pick) {
    const state = crypto.randomUUID();
    set('state', state); set('asked', Date.now());
    const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: HOME, response_type: 'token', scope: SCOPE, state, include_granted_scopes: 'false' });
    if (silent) q.set('prompt', 'none'); else if (pick) q.set('prompt', 'select_account');
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
    return new Promise(() => {});
  }
  function comeBack() {
    if (!location.hash.includes('state=')) return '';
    const h = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', HOME);
    const ok = h.get('state') === get('state'); set('state', null);
    if (!ok) return 'state';
    if (h.get('error')) return h.get('error');
    if (!(h.get('scope') || '').includes('drive.file')) return 'scope';
    set('token', { value: h.get('access_token'), until: Date.now() + Number(h.get('expires_in')) * 1000 });
    set('linked', true);
    return '';
  }

  async function api(url, opt = {}, retry = 2) {
    if (!token()) { await onExpire(); }
    let r;
    try { r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token(), ...(opt.headers || {}) } }); }
    catch { throw new Error('인터넷이 끊겼어요. 적은 내용은 그대로 있으니 연결되면 다시 눌러 주세요.'); }
    if (r.ok) return r;
    if (r.status === 401) { set('token', null); await onExpire(); }
    if ((r.status === 429 || r.status >= 500) && retry) { await new Promise(z => setTimeout(z, 1200 * (3 - retry))); return api(url, opt, retry - 1); }
    const body = await r.text(); const e = new Error(/storageQuota/.test(body) ? '구글 드라이브 용량이 가득 찼어요. 자리를 비우고 다시 눌러 주세요.' : r.status === 404 ? '장부 시트를 찾지 못했어요. 드라이브 휴지통을 확인해 주세요.' : `구글이 받지 못했어요(${r.status}). 잠시 뒤 다시 눌러 주세요.`);
    e.status = r.status; throw e;
  }
  const json = async (u, o) => (await api(u, o)).json();
  /* 로그인은 한 시간마다 풀려요. 적던 내용을 넣어 두고 다녀와요. */
  async function onExpire() { window.LEDGER_DRAFT && set('draft', window.LEDGER_DRAFT()); return login(true); }

  function multipart(meta, blob) {
    const b = 'ledger' + crypto.randomUUID();
    return { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${blob.type}\r\n\r\n`, blob, `\r\n--${b}--`]) };
  }
  const find = async kind => {
    const q = `appProperties has { key='ledger' and value='${kind}' } and trashed=false`;
    const f = (await json(DRIVE + '?' + new URLSearchParams({ q, fields: 'files(id)', orderBy: 'createdTime', pageSize: '1' }))).files[0];
    return f && f.id;
  };

  /* 처음이면 드라이브에 폴더와 시트를 만들고, 폰을 바꿨으면 있던 것을 찾아요. */
  async function prepare() {
    folder = await find('photos');
    if (!folder) folder = (await json(DRIVE + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '사장님 장부', mimeType: 'application/vnd.google-apps.folder', appProperties: { ledger: 'photos' } }) })).id;
    sheet = await find('sheet');
    if (!sheet) {
      const t = await fetch('template.xlsx'); if (!t.ok) throw new Error('장부 양식을 불러오지 못했어요. 다시 열어 주세요.');
      const x = new Blob([await t.arrayBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const id = (await json(UP + '?uploadType=multipart&fields=id', multipart({ name: '사장님 장부', mimeType: 'application/vnd.google-apps.spreadsheet', parents: [folder], appProperties: { ledger: 'sheet' } }, x))).id;
      const d = new Date();
      await write(id, '이번 달!C3:C4', [[d.getFullYear()], [d.getMonth() + 1]]);
      sheet = id;
    }
  }
  const write = (id, range, values) => json(`${SHEETS}${id}/values/${encodeURIComponent(range)}?valueInputOption=RAW`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ range, values }) });
  const read = async range => (await json(`${SHEETS}${sheet}/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`)).values || [];

  const START = 2, END = 3001, SEND = 1101;
  const toRow = (v, i) => ({ row: i + START, photo: !!v[1], link: v[1] || '', at: String(v[0] ?? ''), date: asDate(v[2]), amount: Number(v[3]) || 0, shop: String(v[4] ?? ''), cat: String(v[5] ?? ''), pay: String(v[6] ?? ''), memo: String(v[7] ?? '') });
  /* 가득 차면 지난 장부는 드라이브에 두고 빈 장부를 새로 만들어요. */
  async function renew(what) {
    if (!confirm(`${what}이 가득 찼어요. 새 장부를 만들까요? 지난 장부는 드라이브에 그대로 남아요.`)) throw new Error('새 장부를 만들지 않아 저장하지 않았어요.');
    await json(`${DRIVE}/${sheet}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `사장님 장부 (${now().slice(0, 10)}까지)`, appProperties: { ledger: 'old' } }) });
    await prepare();
  }
  const same = (a, b) => a && b && a.date === b.date && a.amount === b.amount && a.shop === b.shop;
  const last = (v, test) => { let i = v.length; while (i && !test(v[i - 1])) i--; return i; };

  /* 산 물품은 '물품' 탭에 한 줄씩 넣어요. '올린 시각'이 지출 탭의 같은 칸과 이어져요. 탭이 없으면 만들어요. */
  const post = (path, body) => json(`${SHEETS}${sheet}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const readItems = () => read('물품!A2:F').catch(e => { if (e.status === 400) return []; throw e; });
  async function itemTab(need) {
    const t = (await json(`${SHEETS}${sheet}?fields=sheets.properties(sheetId,title,gridProperties.rowCount)`)).sheets.find(x => x.properties.title === '물품');
    if (t) { const n = t.properties.gridProperties.rowCount; if (need > n) await post(':batchUpdate', { requests: [{ appendDimension: { sheetId: t.properties.sheetId, dimension: 'ROWS', length: need - n + 1000 } }] }); return; }
    const sheetId = Math.floor(Math.random() * 1e9) + 1, col = (a, f) => ({ repeatCell: { range: { sheetId, startRowIndex: 1, startColumnIndex: a, endColumnIndex: a + 1 }, cell: { userEnteredFormat: { numberFormat: f } }, fields: 'userEnteredFormat.numberFormat' } });
    await post(':batchUpdate', { requests: [
      { addSheet: { properties: { sheetId, title: '물품', index: 2, gridProperties: { rowCount: Math.max(3000, need + 1000), columnCount: 6, frozenRowCount: 1 } } } },
      { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, fields: 'userEnteredValue,userEnteredFormat', rows: [{ values: ['쓴 날', '어디서', '물품', '수량', '금액', '올린 시각'].map(v => ({ userEnteredValue: { stringValue: v }, userEnteredFormat: { backgroundColor: { red: .12, green: .25, blue: .61 }, textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } } } })) }] } },
      col(0, { type: 'DATE', pattern: 'yyyy-mm-dd' }), col(4, { type: 'NUMBER', pattern: '#,##0' }),
      ...[110, 150, 260, 60, 100, 160].map((pixelSize, i) => ({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize }, fields: 'pixelSize' } }))
    ] });
  }
  /* 고치면 있던 줄부터 다시 쓰고, 남는 줄은 비워요. */
  async function putItems(at, e, list) {
    const all = await readItems(), mine = [];
    all.forEach((v, i) => { if (v[5] === at) mine.push(i + 2); });
    if (!list.length && !mine.length) return;
    let next = last(all, v => v && v.some(x => x !== '')) + 2;
    const rows = list.map((_, i) => mine[i] || next++);
    await itemTab(next - 1);
    await post('/values:batchUpdate', { valueInputOption: 'RAW', data: [
      ...list.map((x, i) => ({ range: `물품!A${rows[i]}:F${rows[i]}`, values: [[toSerial(e.date), e.shop, x.name, x.qty, x.amount, at]] })),
      ...mine.slice(list.length).map(n => ({ range: `물품!A${n}:F${n}`, values: [['', '', '', '', '', '']] }))
    ] });
  }

  const done = {}; // 같은 저장을 다시 누르면 같은 줄에 다시 써요
  const fileName = e => [e.date, (e.shop || '가게 이름 없음').replace(/[\\/:*?"<>|]/g, ' '), e.amount + '원'].join('_') + '.jpg';
  async function upload(e) {
    const raw = await (await fetch(e.photoData)).blob(), name = fileName(e);
    return (await json(UP + '?uploadType=multipart&fields=webViewLink', multipart({ name, parents: [folder] }, raw))).webViewLink;
  }

  /* 구매한 메일만 들여보내요. 로그인할 때마다 한 번 확인해요. */
  async function buyer() {
    if (get('pass')?.token === token()) return get('pass');
    const g = await GATE.check(token());
    if (g.ok) { const v = { token: token(), admin: g.admin }; set('pass', v); return v; }
    set('pass', null);
    const $ = q => document.querySelector(q);
    $('#wait').hidden = true; $('#deny').hidden = false; $('#dmail').textContent = g.email;
    $('#dcopy').onclick = async () => { try { await navigator.clipboard.writeText(g.email); $('#dmsg').textContent = '메일 주소를 복사했어요. 크몽 메시지에 붙여 넣어 주세요.'; } catch { $('#dmsg').textContent = '위에 있는 메일 주소를 크몽 메시지로 보내 주세요.'; } };
    $('#dagain').onclick = () => location.reload();
    $('#dother').onclick = () => { set('token', null); set('linked', null); login(false, true); };
    return new Promise(() => {});
  }

  return {
    isAdmin: () => !!get('pass')?.admin,
    buyers: { list: () => GATE.list(token()), add: (m, n) => GATE.add(token(), m, n), remove: k => GATE.remove(token(), k), valid: GATE.valid, link: HOME },
    async start() {
      const bad = comeBack();
      if (!token()) {
        const loop = Date.now() - (get('asked') || 0) < 20000;
        if (!bad && get('linked') && !loop) return login(true);
        document.querySelector('#hello').hidden = false;
        document.querySelector('#login').onclick = () => login(false);
        const inApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(navigator.userAgent) || (/iPhone|iPad/.test(navigator.userAgent) && !/Safari\//.test(navigator.userAgent) && !navigator.standalone);
        if (inApp) document.querySelector('#hmsg').textContent = '지금 창에서는 구글 로그인이 막혀요. 메뉴에서 크롬이나 사파리로 열어 주세요.';
        else if (bad === 'scope') document.querySelector('#hmsg').textContent = '드라이브에 저장하려면 구글 화면에서 네모 칸을 체크해 주세요.';
        else if (bad === 'access_denied') document.querySelector('#hmsg').textContent = '로그인을 취소했어요. 준비되면 다시 눌러 주세요.';
        return new Promise(() => {});
      }
      document.querySelector('#wait').hidden = false;
      try { await buyer(); await prepare(); } finally { document.querySelector('#wait').hidden = true; }
      const d = get('draft'); set('draft', null); return d;
    },
    async load() {
      const [a, b, c] = await Promise.all([read(`지출!A${START}:H${END}`), read(`매출!A2:D${SEND}`), readItems()]), by = {};
      c.forEach(v => { if (v[5]) (by[v[5]] = by[v[5]] || []).push({ name: String(v[2] ?? ''), qty: Number(v[3]) || 1, amount: Number(v[4]) || 0 }); });
      return { rows: a.map(toRow).filter(r => r.date && r.amount).map(r => ({ ...r, items: by[r.at] || [] })), sales: b.map(v => ({ date: asDate(v[0]), card: Number(v[1]) || 0, cash: Number(v[2]) || 0, app: Number(v[3]) || 0 })).filter(s => s.date) };
    },
    async save(e) {
      const all = await read(`지출!A${START}:H${END}`), p = done[e.id] || (done[e.id] = {});
      let row = p.row || e.row, link = e.link || '';
      if (e.row && !p.row) { const cur = all[e.row - START] && toRow(all[e.row - START], e.row - START); if (!same(cur, e.was || e)) throw new Error('시트가 그사이 바뀌었어요. 처음 화면으로 갔다가 다시 열어 주세요.'); }
      if (!row) row = last(all, v => v && (v[2] || v[3])) + START;
      if (row > END) { await renew('지출 3,000건'); row = START; }
      if (e.photoData) link = p.link || (p.link = await upload(e));
      p.row = row;
      let at = p.at || (e.row && String(all[e.row - START][0] || '')) || now();
      /* 예전 줄은 분까지만 적혀 있어서, 물품을 이을 수 있게 초를 붙여요. */
      if (e.items && e.items.length && at.length < 19 && !(e.was && e.was.items && e.was.items.length)) at = now();
      p.at = at;
      await write(sheet, `지출!A${row}:H${row}`, [[at, link, toSerial(e.date), e.amount, e.shop, e.cat, e.pay, e.memo]]);
      if (e.items) await putItems(at, e, e.items);
      /* 날짜, 가게, 금액을 고쳤으면 사진 이름도 맞춰요. 이름을 못 바꿔도 장부는 저장된 그대로예요. */
      const pic = (/\/d\/([\w-]+)/.exec(link) || [])[1];
      if (pic && !e.photoData && e.was && fileName(e.was) !== fileName(e)) await api(`${DRIVE}/${pic}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: fileName(e) }) }).catch(() => {});
    },
    /* 사진 글자는 쓰는 사람 드라이브가 읽어요. 읽느라 만든 임시 문서는 바로 지워요. */
    async text(photoData) {
      const raw = await (await fetch(photoData)).blob();
      const id = (await json(UP + '?uploadType=multipart&fields=id&ocrLanguage=ko', multipart({ name: '영수증 읽는 중', mimeType: 'application/vnd.google-apps.document', parents: [folder] }, raw))).id;
      try { return await (await api(`${DRIVE}/${id}/export?mimeType=text%2Fplain`)).text(); }
      finally { api(`${DRIVE}/${id}`, { method: 'DELETE' }).catch(() => {}); }
    },
    async remove(e) {
      const v = await read(`지출!A${e.row}:H${e.row}`);
      if (!v[0] || !same(toRow(v[0], e.row - START), e)) throw new Error('시트가 그사이 바뀌었어요. 처음 화면으로 갔다가 다시 열어 주세요.');
      await write(sheet, `지출!A${e.row}:H${e.row}`, [['', '', '', '', '', '', '', '']]);
      if (e.items && e.items.length) await putItems(e.at, e, []);
      const id = (/\/d\/([\w-]+)/.exec(e.link) || [])[1];
      if (id) await api(`${DRIVE}/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":true}' }).catch(() => {});
    },
    async sale(s) {
      const v = await read(`매출!A2:A${SEND}`); let i = v.findIndex(x => asDate(x[0]) === s.date);
      if (i < 0) i = last(v, x => x && x[0]);
      if (i + 2 > SEND) { await renew('매출 1,100일'); i = 0; }
      await write(sheet, `매출!A${i + 2}:D${i + 2}`, [[toSerial(s.date), s.card, s.cash, s.app]]);
    },
    async picture(e) {
      const id = (/\/d\/([\w-]+)/.exec(e.link) || [])[1]; if (!id) return '';
      return URL.createObjectURL(await (await api(`${DRIVE}/${id}?alt=media`)).blob());
    },
    open() { const a = document.createElement('a'); a.href = `https://docs.google.com/spreadsheets/d/${sheet}/edit`; a.target = '_blank'; a.rel = 'noopener'; a.click(); },
    async xlsx(say) {
      say('엑셀 파일을 만드는 중이에요.');
      const b = await (await api(`${DRIVE}/${sheet}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}`)).blob();
      const f = new File([b], '사장님 장부.xlsx', { type: b.type });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (x) { if (x.name === 'AbortError') return; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      say('엑셀 파일을 받았어요.');
    }
  };
})();
