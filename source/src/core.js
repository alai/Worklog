// Worklog 内核：模型、解析、正规化、序列化、块操作、内存索引。无依赖，可在 Node 中测试。
const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ID_RE = '[A-Za-z0-9_-]{10}';
const DATE_RE = '\\d{4}-\\d{2}-\\d{2}';
const SCHEMA = '0.3';
let keySeq = 0;

function randomId() {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  let s = '';
  for (let i = 0; i < 10; i++) s += ID_CHARS[a[i] & 63];
  return s;
}

// type: ord 普通记录 | proj 项目声明 | branch 分支声明 | concept 概念声明 | head 项目标题块 | raw 无法识别的行（原样保留）
function mk(props) {
  return Object.assign({
    key: 'b' + (++keySeq), id: null, type: 'ord', date: null, status: null, statusDate: null,
    text: '', owner: null, proj: null, extParent: null, del: null, life: null, children: [],
    page: null, own: null, _ix: null, _ixid: null   // 索引时填写；先占好位置，对象形状不变，几万条记录时访问更快
  }, props);
}

function newState() { return { pages: {}, ids: new Set(), ver: 0, pdiags: {}, diags: [] }; }
function bump(S) { S.ver++; }

function walk(list, fn, parent = null, depth = 0) {
  for (const b of list.slice()) { fn(b, parent, depth, list); walk(b.children, fn, b, depth + 1); }
}
function eachBlock(S, fn) { for (const d in S.pages) walk(S.pages[d], (b, parent) => fn(b, parent, d)); }

function find(S, key) {
  let hit = null;
  const search = (list, parent, page) => {
    for (let i = 0; i < list.length && !hit; i++) {
      if (list[i].key === key) { hit = { b: list[i], parent, list, index: i, page }; return; }
      search(list[i].children, list[i], page);
    }
  };
  // 先查记住的那一页：Journal 上的操作几乎都在当前页，不用每次把几千个文件翻一遍
  const kp = S.kp || (S.kp = new Map()), p = kp.get(key);
  if (p && S.pages[p]) search(S.pages[p], null, p);
  for (const d in S.pages) { if (hit) break; if (d !== p) search(S.pages[d], null, d); }
  if (hit) kp.set(key, hit.page);
  return hit;
}

function flat(S, page) { const out = []; walk(S.pages[page] || [], (b) => out.push(b)); return out; }
function hasContent(b) { return b.type === 'head' || b.type === 'raw' || b.text.trim() !== ''; }
function newId(S) { let id; do { id = randomId(); } while (S.ids.has(id)); S.ids.add(id); return id; }
function validDate(s) {
  const [y, m, d] = s.split('-').map(Number), t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}

// ---- 内存索引：按版本号缓存，结构变化后首次使用时重建 ----
const TAG_RE = /(?<![A-Za-z0-9\\])([@#])(?:\{([^}\n]+)\}|([A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*))/g;   // 名字中间允许点号：@Firstname.Lastname；句末的点不算
// 行内代码 `...`：里面的 @ # (( [[ 都只是文字。同一行里成对的反引号才算，扫描时先把代码段换成等长的空格，位置不变
const CODE_RE = /`[^`\n]*`/g;
function maskCode(t) { return t.indexOf('`') < 0 ? t : t.replace(CODE_RE, (x) => ' '.repeat(x.length)); }
function outsideCode(t, fn, keep = (x) => x) {   // 只对代码段以外的部分做 fn，代码段交给 keep
  if (t.indexOf('`') < 0) return fn(t);
  let out = '', i = 0;
  for (const m of t.matchAll(CODE_RE)) { out += fn(t.slice(i, m.index)) + keep(m[0]); i = m.index + m[0].length; }   // matchAll 用自己的副本：fn 里再用 CODE_RE 也不会打乱这里的位置
  return out + fn(t.slice(i));
}
// ---- 只支持少量 Markdown：网址和 [文字](网址)、**粗体**、~~删除线~~、__斜体__。文件里原样保存，显示时才渲染 ----
// 代码段和链接是“原子”：里面什么都不解析；粗体等可以包住它们，也可以互相嵌套
const MDLINK_RE = /\[([^[\]\n]+)\]\((https?:\/\/[^\s()<>]+(?:\([^\s()<>]*\)[^\s()<>]*)*)\)/g;
const URL_RE = /(?<![A-Za-z0-9])https?:\/\/[^\s<>"'`　-〿＀-￯]+/g;   // 遇到空白、引号、全角标点就结束
const EM_SRC = String.raw`\*\*(?=\S)(.+?)(?<=\S)\*\*|~~(?=\S)(.+?)(?<=\S)~~|(?<![A-Za-z0-9_])__(?=\S)(.+?)(?<=\S)__(?![A-Za-z0-9_])`;   // 符号必须紧贴文字；__ 前后不能紧贴字母数字（file__name__x 不算）
const MD_HINT = /\*\*|~~|__|:\/\/|`/;
function urlEnd(u) {   // 网址后面紧跟的句末标点不算网址；右括号只在没配对时去掉
  for (;;) {
    const c = u[u.length - 1];
    if (/[.,;:!?'"*~_]/.test(c)) u = u.slice(0, -1);
    else if ((c === ')' || c === ']') && u.split(c === ')' ? '(' : '[').length < u.split(c).length) u = u.slice(0, -1);
    else return u;
  }
}
function mdAtoms(t) {   // 代码段和链接的位置，按先后排好
  const out = [];
  if (t.indexOf('`') >= 0) for (const m of t.matchAll(CODE_RE)) out.push({ s: m.index, e: m.index + m[0].length, code: m[0] });
  if (t.indexOf('://') >= 0) {
    const tx = out.length ? maskCode(t) : t, inside = (i) => out.some((a) => i >= a.s && i < a.e);
    for (const m of tx.matchAll(MDLINK_RE)) out.push({ s: m.index, e: m.index + m[0].length, url: m[2], label: m[1] });
    for (const m of tx.matchAll(URL_RE)) {
      if (inside(m.index)) continue;
      const u = urlEnd(m[0]); if (u.length <= u.indexOf('//') + 2) continue;
      out.push({ s: m.index, e: m.index + u.length, url: u, label: null });
    }
    out.sort((a, b) => a.s - b.s);
  }
  return out;
}
// 按格式走一遍：h.text 普通文字、h.code 代码段、h.link(网址, 文字或 null) 链接、h.em(种类 b/s/i, 里面已处理好的内容)
function mdWalk(t, h) {
  if (!MD_HINT.test(t)) return h.text(t);
  const atoms = mdAtoms(t);
  let mk = t;
  if (atoms.length) { mk = ''; let i = 0; for (const a of atoms) { mk += t.slice(i, a.s) + '\u0001'.repeat(a.e - a.s); i = a.e; } mk += t.slice(i); }
  mk = mk.replace(/\\[*~_\\]/g, '\u0002\u0002');   // 转义过的 \* \~ \_ 不算格式符号
  const plain = (s, e) => {   // 一段没有格式的文字：按代码段和链接切开
    let out = '', i = s;
    for (const a of atoms) {
      if (a.e <= s || a.s >= e) continue;
      if (a.s > i) out += h.text(t.slice(i, a.s));
      out += a.code ? h.code(a.code) : h.link(a.url, a.label); i = a.e;
    }
    return i < e ? out + h.text(t.slice(i, e)) : out;
  };
  const run = (s, e) => {
    const re = new RegExp(EM_SRC, 'g'), part = mk.slice(0, e); let out = '', i = s, m;
    re.lastIndex = s;
    while ((m = re.exec(part))) {
      const a = m.index, z = a + m[0].length;
      out += plain(i, a) + h.em(m[1] != null ? 'b' : m[2] != null ? 's' : 'i', run(a + 2, z - 2)); i = z;
    }
    return out + plain(i, e);
  };
  return run(0, t.length);
}
// 索引用：代码段和链接里的 @ # 日期都不算（网址里常有 /@user、#section、/2026-12-01/）
function maskMd(t) {
  if (t.indexOf('://') < 0) return maskCode(t);
  let out = t;
  for (const a of mdAtoms(t)) out = out.slice(0, a.s) + ' '.repeat(a.e - a.s) + out.slice(a.e);
  return out;
}
const inCode = (upto) => (upto.slice(upto.lastIndexOf('\n') + 1).split('`').length - 1) % 2 === 1;   // 光标前这一行有落单的反引号：正在代码里
const REC_RE = new RegExp(`\\(\\((${ID_RE})\\)\\)`, 'g');   // 正文里对别的记录的引用
const REF_RE = new RegExp(`\\[\\[PJ\\/[^\\]|\\[]+\\|(${ID_RE})\\]\\]|\\(\\((${ID_RE})\\)\\)|\\[\\["[^"\\[\\]|\\n]+"\\|(${ID_RE})\\]\\]`, 'g');   // 项目、记录、概念 [["名字"|ID]]
let cache = { S: null, ver: -1 };
function index(S) {
  if (cache.S === S && cache.ver === S.ver) return cache;
  const P = {}, C = {}, byId = {}, tags = new Map(), refs = new Map(), byProj = new Map(), brefs = new Map(), days = new Map();   // days：日期 → 提到它的记录；brefs：被 ((ID)) 引用的记录 → 引用它的记录
  const add = (map, k, v) => { let a = map.get(k); if (!a) map.set(k, a = []); a.push(v); };
  const go = (list, ctx, page) => {
    for (const b of list) {
      b.page = page;
      if (b.type === 'raw') { go(b.children, ctx, page); continue; }
      if (b.id) byId[b.id] = b;
      if (b.type === 'proj' || b.type === 'branch') { if (b.id) P[b.id] = { id: b.id, name: b.text, type: b.type, parent: b.owner, life: b.life, date: b.date }; }
      else if (b.type === 'concept') { b.own = ctx; if (b.id && !b.del) C[b.id] = { id: b.id, name: b.text, date: b.date, origin: ctx, key: b.key }; }   // origin：声明所在的项目（或 INBOX）
      else if (b.type === 'ord') {
        b.own = ctx;   // 推导出的归属，随索引一起刷新
        // 反向链接不依赖引用方有没有 ID：刚写下、还没保存的记录也要立刻算上
        const x = scanText(b);
        for (const r of x.recs) add(brefs, r, b);
        for (const d of x.days) add(days, d, b);   // 哪些记录提到了哪一天
        if (b.id) {
          add(byProj, ctx, b);
          for (const t of x.tags) add(tags, t, b.id);
          for (const r of x.refs) add(refs, r, b.id);
        }
        b._ix = b.text; b._ixid = b.id;   // 记下按哪段文字登记的（只存引用，不另建对象），只改文字时据此就地更新
      }
      go(b.children, childCtx(b, ctx), page);
    }
  };
  for (const d in S.pages) go(S.pages[d], 'INBOX', d);
  return (cache = { S, ver: S.ver, P, C, byId, tags, refs, byProj, brefs, days });
}
// 一条记录登记进索引的内容：标签、引用（项目和记录）、它引用了谁（反向链接用）
// 同一条记录里同一个标签或引用出现几次都只登记一次，否则标签页会把这条记录列出好几遍
const NONE = new Set();   // 共用的空集合，只读
// 正文里的日期：2026-12-13 或 [[2026-12-13]]，前后不能紧贴字母、数字或连字符；只认真实存在的日期
const DAY_RE = /(?<![A-Za-z0-9-])(?:\[\[)?(\d{4}-\d{2}-\d{2})(?:\]\])?(?![A-Za-z0-9-])/g;
function scanText(b, t = b.text, id = b.id) {
  const hasDay = t.indexOf('-') >= 0 && /\d{4}-\d\d-\d\d/.test(t);   // 先看有没有连字符，多数记录不用跑正则
  if (!hasDay && !b.extParent && t.indexOf('@') < 0 && t.indexOf('#') < 0 && t.indexOf('((') < 0 && t.indexOf('[[') < 0) return { tags: NONE, refs: NONE, recs: NONE, days: NONE };   // 大多数记录什么都没有：不必建集合
  const tx = maskMd(t), tags = new Set(), refs = new Set(), recs = new Set(), days = hasDay ? new Set() : NONE; let m;
  if (hasDay) { DAY_RE.lastIndex = 0; while ((m = DAY_RE.exec(tx))) if (validDate(m[1])) days.add(m[1]); }
  if (tx.indexOf('((') >= 0) { REC_RE.lastIndex = 0; while ((m = REC_RE.exec(tx))) if (m[1] !== id) recs.add(m[1]); }
  if (id) {
    TAG_RE.lastIndex = 0; while ((m = TAG_RE.exec(tx))) tags.add(m[1] + (m[2] || m[3]));
    REF_RE.lastIndex = 0; while ((m = REF_RE.exec(tx))) refs.add(m[1] || m[2] || m[3]);
    if (b.extParent) refs.add(b.extParent);
  }
  return { tags, refs, recs, days };
}
// 只改了一条记录的文字（状态、类型、位置都没变）：就地更新索引，不整体重建。5 万条记录时整体重建要几十毫秒
function retext(S, b) {
  const fresh = cache.S === S && cache.ver === S.ver, sfresh = scache.S === S && scache.ver === S.ver;
  S.ver++;
  if (!fresh || b.type !== 'ord' || b._ix === null || b._ixid !== b.id) return;   // 期间补了 ID 等情况：交给下次整体重建
  const o = scanText(b, b._ix, b._ixid), n = scanText(b);
  const del = (map, k, v) => { const a = map.get(k); if (!a) return; const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); if (!a.length) map.delete(k); };
  const add = (map, k, v) => { let a = map.get(k); if (!a) map.set(k, a = []); if (!a.includes(v)) a.push(v); };
  const sync = (map, before, after, v) => { for (const k of before) if (!after.has(k)) del(map, k, v); for (const k of after) if (!before.has(k)) add(map, k, v); };
  sync(cache.brefs, o.recs, n.recs, b); sync(cache.days, o.days, n.days, b);
  if (b.id) { sync(cache.tags, o.tags, n.tags, b.id); sync(cache.refs, o.refs, n.refs, b.id); }
  b._ix = b.text; b._ixid = b.id; cache.ver = S.ver;
  if (sfresh) scache.ver = S.ver;   // 统计只看状态、日期和归属，文字不影响
}
// 同一层里换顺序：索引和统计的内容都不变，只把版本号跟上
function reorder(S) {
  const fresh = cache.S === S && cache.ver === S.ver, sfresh = scache.S === S && scache.ver === S.ver;
  S.ver++; if (fresh) cache.ver = S.ver; if (sfresh) scache.ver = S.ver;
}
function projects(S) { return index(S).P; }
// 标签改名：所有记录里的 from（如 @Rick、#idea，大括号写法也算）换成新名字；新名字能直接写就 @Name，否则 @{Name}。
// 代码段、网址里的不动；新名字已经存在时两个标签就合并了。返回改过的页面，调用方负责保存和撤销
function tagToken(sig, name) { return sig + (/^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*$/.test(name) ? name : `{${name}}`); }
function renameTag(S, from, name) {
  const tok = tagToken(from[0], name), to = from[0] + name, pages = new Set(); let n = 0;
  for (const b of recordsByTag(S, from)) {
    if (!b) continue;
    const tx = maskMd(b.text); let out = '', last = 0, m; TAG_RE.lastIndex = 0;
    while ((m = TAG_RE.exec(tx))) if (m[1] + (m[2] || m[3]) === from) { out += b.text.slice(last, m.index) + tok; last = m.index + m[0].length; n++; }
    if (last) { b.text = out + b.text.slice(last); pages.add(b.page); }
  }
  if (pages.size) bump(S);
  return { to, pages: [...pages], n };
}
function recordsByTag(S, tag) { const ix = index(S); return (ix.tags.get(tag) || []).map((id) => ix.byId[id]); }
function referenced(S, id) { return !!id && (index(S).refs.get(id) || []).some((x) => x !== id); }

function projectPath(P, id) {
  const parts = []; let cur = P[id], guard = 0;
  while (cur && guard++ < 20) { parts.unshift(cur.name); cur = cur.type === 'branch' ? P[cur.parent] : null; }
  return parts.join(' / ');
}
function normName(s) { return s.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[A-Z]/g, (c) => c.toLowerCase()); }
function matchProjects(S, name) { const n = normName(name); return Object.values(projects(S)).filter((p) => normName(p.name) === n); }
function matchConcepts(S, name) { const n = normName(name); return Object.values(index(S).C).filter((c) => normName(c.name) === n); }

// 归属由缩进推导：声明块和项目标题块为其下的记录提供项目，普通块沿用上层，顶层为 Inbox
// 概念声明不改变归属：在项目里时子项仍属于项目；在顶层时子项归到概念下（概念的说明），不进 Inbox
function childCtx(b, ctx) { return b.type === 'head' ? b.proj : (b.type === 'ord' || b.type === 'raw' ? ctx : b.type === 'concept' ? (ctx === 'INBOX' ? b.id : ctx) : b.id); }
function ownerAt(S, key, page) {   // page：记录所在的那一天（知道的话先只找这一页，不用把几万条记录都走一遍）
  let found = 'INBOX';
  const go = (list, ctx) => { for (const b of list) { if (b.key === key) { found = ctx; return true; } if (go(b.children, childCtx(b, ctx))) return true; } return false; };
  if (page && S.pages[page] && go(S.pages[page], 'INBOX')) return found;
  for (const d in S.pages) if (d !== page && go(S.pages[d], 'INBOX')) break;
  return found;
}

// ---- 正规化 ----
const RE_ST = new RegExp(`^\\[(TODO|WAIT|DOING|DONE)(?::(${DATE_RE}))?\\]\\s*`);
const RE_ST_END = new RegExp(`\\s*\\[(TODO|WAIT|DOING|DONE)(?::(${DATE_RE}))?\\]$`);
const RE_PURE = new RegExp(`^\\[\\[PJ\\/[^\\]|\\[]+\\|(${ID_RE})\\]\\]$`);

function normalizeRefs(S, text) {
  if (text.indexOf('[[') < 0) return text;
  return outsideCode(text, (part) => part.replace(/\[\[([^\[\]|]+)\]\]/g, (all, inner) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(inner)) return all;
    const q = inner.match(/^\s*["“]([^"“”]+)["”]\s*$/);   // 加了引号的是概念：只找概念，不匹配项目；引号统一写成直引号
    if (q) { const hits = matchConcepts(S, q[1]); return hits.length === 1 ? `[["${hits[0].name}"|${hits[0].id}]]` : `[["${q[1].trim()}"]]`; }
    const hits = matchProjects(S, inner.replace(/^PJ\//, ''));
    return hits.length === 1 ? `[[PJ/${hits[0].name}|${hits[0].id}]]` : all;
  }));
}

// 失焦或结构操作前调用：只移动和补全字段，不改写正文
function commitBlock(S, b, today) {
  if (b.type === 'head' || b.type === 'raw') return;
  const before = b.text + '|' + b.status + '|' + b.type;
  if (b.type !== 'ord') b.text = b.text.replace(b.type === 'concept' ? /[|\[\]\n"“”]/g : /[|\[\]\n]/g, '').normalize('NFC').trim();
  else {
    let t = b.text.replace(/^\n+/, '').replace(/\s+$/, '');
    const head = t.match(RE_ST), tail = head ? null : t.match(RE_ST_END);
    if (head) { b.status = head[1]; b.statusDate = head[2] && validDate(head[2]) ? head[2] : today; t = t.slice(head[0].length); }
    else if (tail) { b.status = tail[1]; b.statusDate = tail[2] && validDate(tail[2]) ? tail[2] : today; t = t.slice(0, t.length - tail[0].length); }
    b.text = normalizeRefs(S, t);
    const pure = b.text.match(RE_PURE);
    if (pure && !b.status && projects(S)[pure[1]]) { b.type = 'head'; b.proj = pure[1]; b.text = ''; }
  }
  if (before === b.text + '|' + b.status + '|' + b.type) return;
  if (before.slice(before.indexOf('|')) === '|' + b.status + '|' + b.type) retext(S, b); else bump(S);   // 只有文字变了就就地更新索引
}

// 给当前页补 ID 和状态日期；有了非标题的上层记录后不再保留跨文件父记录
function ensureIds(S, today, date) {
  const fix = (list, logical) => {
    for (const b of list) {
      if (b.type === 'raw') { fix(b.children, logical); continue; }
      if (!b.id && hasContent(b)) { b.id = newId(S); bump(S); }
      if (b.status && !b.statusDate) b.statusDate = today;
      if (logical && b.extParent) b.extParent = null;
      fix(b.children, b.type === 'head' ? logical : (b.id && hasContent(b) ? b : logical));
    }
  };
  fix(S.pages[date] || [], null);
}

function serializePage(S, date) {
  const lines = ['<!-- worklog-schema: ' + SCHEMA + ' -->', '# Journal ' + date, ''], P = projects(S);
  // parentId 是逻辑父记录：项目标题块对父子关系透明
  const emit = (list, depth, parentId, ctx) => {
    for (const b of list) {
      if (b.type === 'raw') { lines.push(b.text); emit(b.children, depth + 1, parentId, ctx); continue; }
      if (!hasContent(b) || !b.id) { emit(b.children, depth, parentId, ctx); continue; }
      const ind = '  '.repeat(depth);
      let payload, cont = b.note ? b.note.split('\n') : [], own = ctx;
      if (b.type === 'proj') { payload = `[[PJ/${b.text}]] Project created.` + (b.life ? ` [ARCHIVED:${b.life}]` : ''); own = null; }
      else if (b.type === 'branch') { payload = `[[PJ/${b.text}]] Branch created.` + (b.life ? ` [COMPLETED:${b.life}]` : ''); own = b.owner; }
      else if (b.type === 'concept') payload = `[["${b.text}"]] Concept created.`;
      else if (b.type === 'head') { payload = `[[PJ/${P[b.proj] ? P[b.proj].name : (b.label || 'unknown')}|${b.proj}]]`; own = b.proj; }
      else {
        const parts = b.text.split('\n');
        payload = (b.status ? `[${b.status}:${b.statusDate}] ` : '') + parts[0];
        cont = parts.slice(1);
        if (b.conflict) own = b.conflict;   // 归属冲突未解决前保留文件里原有的标记
      }
      let line = `${ind}- ${b.date} ${payload} ((${b.id}))`;
      if (own) line += own === 'INBOX' ? ' ^pj(INBOX)' : ` ^pj((${own}))`;
      const pr = parentId || b.extParent;
      if (pr) line += ` ^pr((${pr}))`;
      if (b.del) line += ` ^del(${b.del})`;
      lines.push(line);
      for (const c of cont) lines.push(ind + '  |' + (c ? ' ' + c : ''));
      emit(b.children, depth + 1, b.type === 'head' ? parentId : b.id, childCtx(b, ctx));
    }
  };
  emit(S.pages[date] || [], 0, null, 'INBOX');
  return lines.join('\n') + '\n';
}

// ---- 解析 ----
const RE_TAIL = new RegExp(`^(.*) \\(\\((${ID_RE})\\)\\)((?:\\s+\\^[a-z]+\\(\\S*\\))*)\\s*$`);
const RE_LEAD_DATE = new RegExp(`^(${DATE_RE})\\s+(.*)$`);
const RE_DECL = new RegExp(`^\\[\\[PJ\\/([^\\[\\]|]+)\\]\\] (Project|Branch) created\\.(?: \\[(ARCHIVED|COMPLETED):(${DATE_RE})\\])?$`);
const RE_HEAD = new RegExp(`^\\[\\[PJ\\/([^\\[\\]|]+)\\|(${ID_RE})\\]\\]$`);
const RE_CDECL = /^\[\[["“]([^"“”\[\]|]+)["”]\]\] Concept created\.$/;
const RE_PJ = new RegExp(`^\\^pj\\(\\((${ID_RE})\\)\\)$`);
const RE_PR = new RegExp(`^\\^pr\\(\\((${ID_RE})\\)\\)$`);
const RE_DEL = new RegExp(`^\\^del\\((${DATE_RE})\\)$`);

function parseHeader(S, str, date, today, out, line) {
  const bad = (msg) => { out.diags.push({ line, level: 'error', msg }); return null; };
  const takeStatus = (o, m) => { o.status = m[1]; if (m[2] && validDate(m[2])) o.statusDate = m[2]; else { o.statusDate = today; out.needsWrite = true; } };
  let m = str.match(RE_TAIL);
  // 规范行总以日期开头。没有日期的行是手写的：行尾的 ((ID)) 是正文里对别的记录的引用，不是它自己的 ID
  if (m && !m[3].trim() && !RE_LEAD_DATE.test(m[1])) m = null;
  if (m) {   // 已有 ID 的规范行
    let stored = null, pr = null, del = null, x;
    for (const t of m[3].trim().split(/\s+/)) {
      if (!t) continue;
      if ((x = t.match(RE_PJ))) stored = x[1];
      else if (t === '^pj(INBOX)') stored = 'INBOX';
      else if ((x = t.match(RE_PR))) pr = x[1];
      else if ((x = t.match(RE_DEL)) && validDate(x[1])) del = x[1];
      else return bad('Unrecognized metadata ' + t);
    }
    const d = m[1].match(RE_LEAD_DATE);
    if (!d || !validDate(d[1])) return bad('The record has no valid date');
    const base = { id: m[2], date: d[1], extParent: pr, fresh: true };
    let head = d[2];
    S.ids.add(m[2]);
    if ((x = head.match(RE_DECL))) {
      if (x[2] === 'Project') return mk({ ...base, type: 'proj', text: x[1].trim(), life: x[3] === 'ARCHIVED' ? x[4] : null });
      return mk({ ...base, type: 'branch', text: x[1].trim(), owner: stored && stored !== 'INBOX' ? stored : null, life: x[3] === 'COMPLETED' ? x[4] : null });
    }
    if ((x = head.match(RE_HEAD))) return mk({ ...base, type: 'head', proj: x[2], label: x[1] });
    if ((x = head.match(RE_CDECL))) return mk({ ...base, type: 'concept', text: x[1].trim(), del });
    const o = { ...base, stored, del };
    if ((x = head.match(RE_ST))) { takeStatus(o, x); head = head.slice(x[0].length); }
    if (!head.trim()) return bad('The record has no text');
    o.text = head;
    return mk(o);
  }
  // 没有 ID：待正规化的手写行
  out.needsWrite = true;
  const o = { date, pending: true, fresh: true };
  let rest = str, x = rest.match(RE_LEAD_DATE);
  if (x && validDate(x[1])) { o.date = x[1]; rest = x[2]; }
  if ((x = rest.match(RE_DECL))) return mk({ ...o, type: x[2] === 'Project' ? 'proj' : 'branch', text: x[1].trim() });
  if ((x = rest.match(RE_CDECL))) return mk({ ...o, type: 'concept', text: x[1].trim() });
  if ((x = rest.match(RE_ST))) { takeStatus(o, x); rest = rest.slice(x[0].length); }
  else if ((x = rest.match(RE_ST_END))) { takeStatus(o, x); rest = rest.slice(0, rest.length - x[0].length); }
  if (!rest.trim()) return bad('The record has no text');
  o.text = rest;
  return mk(o);
}

function parseFile(S, text, date, today) {
  const out = { blocks: [], diags: [], needsWrite: false, unsupported: null };
  const lines = text.replace(/\r/g, '').split('\n');
  let i = 0;
  const v = lines[0] && lines[0].match(/^<!-- worklog-schema: ([\d.]+) -->\s*$/);
  if (v) { if (parseFloat(v[1]) > parseFloat(SCHEMA)) { out.unsupported = v[1]; return out; } i = 1; }
  else if (text.trim()) out.needsWrite = true;
  if (lines[i] && lines[i].startsWith('# ')) i++;
  const stack = [];
  let last = null, lastLevel = -1;
  for (; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;
    let level = 0, spaces = 0, k = 0;
    for (; k < raw.length; k++) { const c = raw.charCodeAt(k); if (c === 9) level++; else if (c === 32) spaces++; else break; }
    if (level || spaces % 2) out.needsWrite = true;
    level += spaces >> 1;
    const rest = raw.slice(k);
    if (last && level > lastLevel && !rest.startsWith('- ')) {   // 续行
      let piece;
      if (rest === '|') piece = ''; else if (rest.startsWith('| ')) piece = rest.slice(2); else { piece = rest; out.needsWrite = true; }
      if (last.type === 'ord') last.text += '\n' + piece; else last.note = last.note == null ? piece : last.note + '\n' + piece;
      continue;
    }
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const sibs = stack.length ? stack[stack.length - 1].block.children : out.blocks;
    if (!rest.startsWith('- ')) {
      sibs.push(mk({ type: 'raw', text: raw, date }));
      out.diags.push({ line: i + 1, level: 'warn', msg: 'Unrecognized line, kept as it is' });
      last = null; continue;
    }
    let b = parseHeader(S, rest.slice(2).trim(), date, today, out, i + 1);
    if (!b) { b = mk({ type: 'raw', text: raw, date, err: true }); last = null; } else { last = b; lastLevel = level; }
    sibs.push(b);
    stack.push({ level, block: b });
  }
  return out;
}

// 全部文件解析完后调用：补全手写行、推导关系、生成诊断
function settle(S, today) {
  const diags = [];
  eachBlock(S, (b) => { b.dup = false; if (b.pending && b.type !== 'ord' && !b.id) b.id = newId(S); });
  bump(S);
  eachBlock(S, (b) => { if (b.pending && b.type === 'ord') { b.text = normalizeRefs(S, b.text); const p = b.text.match(RE_PURE); if (p && !b.status) { b.type = 'head'; b.proj = p[1]; b.text = ''; } } });
  const seen = new Map();
  const pass = (list, logical, ctx, date) => {
    for (const b of list) {
      if (b.type === 'raw') { if (b.err) diags.push({ date, key: b.key, level: 'error', msg: 'This record could not be parsed, kept as it is' }); pass(b.children, logical, ctx, date); continue; }
      if (b.type === 'branch' && b.pending) b.owner = ctx === 'INBOX' ? null : ctx;
      if (!b.id && hasContent(b)) b.id = newId(S);
      if (b.id) { const o = seen.get(b.id); if (o) { o.dup = b.dup = true; } else seen.set(b.id, b); }
      if (logical) { if (b.fresh && b.extParent && b.extParent !== logical.id) diags.push({ date, key: b.key, level: 'warn', msg: 'Parent mark disagreed with the indentation; corrected to follow the indentation' }); b.extParent = null; }
      if (b.type === 'ord' && b.fresh && !b.pending && b.stored && b.stored !== ctx) b.conflict = b.stored;
      b.pending = false; b.fresh = false; b.stored = undefined;
      pass(b.children, b.type === 'head' ? logical : (b.id ? b : logical), childCtx(b, ctx), date);
    }
  };
  for (const d in S.pages) pass(S.pages[d], null, 'INBOX', d);
  bump(S);
  const { P, C, byId } = index(S), cnames = new Map();
  for (const c of Object.values(C)) { const n = normName(c.name); cnames.set(n, (cnames.get(n) || 0) + 1); }
  eachBlock(S, (b, parent, date) => {
    const push = (level, msg) => diags.push({ date, key: b.key, level, msg });
    if (b.type === 'concept' && !b.del && cnames.get(normName(b.text)) > 1) push('warn', 'Another concept has the same name: ' + b.text);
    if (b.type === 'ord' && b.text.indexOf('[["') >= 0) for (const m of b.text.matchAll(/\[\["[^"\[\]|\n]+"\|([A-Za-z0-9_-]{10})\]\]/g)) if (!C[m[1]]) { push('warn', 'Refers to a concept that does not exist'); break; }
    if (b.dup) push('block', 'Duplicate record ID: ' + b.id);
    if (b.conflict) push('warn', 'Ownership conflict: the mark in the file disagrees with the indentation');
    if (b.type === 'head' && !P[b.proj]) push('error', 'Project heading points to a project that does not exist');
    if (b.type === 'branch' && !P[b.owner]) push('error', 'Branch has no valid parent project');
    if (b.extParent && !byId[b.extParent]) push('warn', 'Parent mark points to a record that does not exist');
  });
  for (const d in S.pdiags) for (const x of S.pdiags[d]) diags.push({ date: d, line: x.line, level: x.level, msg: x.msg });
  S.diags = diags;
  return diags;
}

function loadPage(S, date, text, today) {
  const r = parseFile(S, text, date, today);
  if (r.unsupported) { S.pages[date] = []; S.pdiags[date] = [{ level: 'block', msg: 'File uses schema version ' + r.unsupported + ', newer than this app supports; not loaded' }]; return { needsWrite: false, unsupported: true }; }
  S.pages[date] = r.blocks; S.pdiags[date] = r.diags;
  bump(S);
  return r;
}

// ---- 块操作 ----
function indent(S, key) {
  const loc = find(S, key);
  if (!loc || loc.index === 0) return false;
  const prev = loc.list[loc.index - 1];
  if (prev.type === 'raw') return false;
  loc.list.splice(loc.index, 1);
  prev.children.push(loc.b);
  bump(S); return true;
}

function outdent(S, key) {
  const loc = find(S, key);
  if (!loc || !loc.parent) return false;
  const ploc = find(S, loc.parent.key);
  loc.list.splice(loc.index, 1);
  ploc.list.splice(ploc.index + 1, 0, loc.b);
  loc.b.extParent = null;
  bump(S); return true;
}

function move(S, key, dir) {
  const loc = find(S, key), j = loc ? loc.index + dir : -1;
  if (!loc || j < 0 || j >= loc.list.length) return false;
  loc.list.splice(loc.index, 1);
  loc.list.splice(j, 0, loc.b);
  reorder(S); return true;
}

function moveBefore(S, key, beforeKey) {   // 拖动用：放到同一层的 beforeKey 前面（null 为最后）
  const loc = find(S, key); if (!loc) return false;
  const list = loc.list, j = beforeKey ? list.findIndex((x) => x.key === beforeKey) : list.length;
  if (j < 0 || beforeKey === key || list[loc.index + 1] && list[loc.index + 1].key === beforeKey || (!beforeKey && loc.index === list.length - 1)) return false;
  list.splice(loc.index, 1); list.splice(j > loc.index ? j - 1 : j, 0, loc.b);
  reorder(S); return true;
}

function newAfter(S, key) {
  const loc = find(S, key), nb = mk({ date: loc.page });
  if (loc.b.children.length || (loc.b.type !== 'ord' && loc.b.type !== 'raw')) loc.b.children.unshift(nb);
  else loc.list.splice(loc.index + 1, 0, nb);
  return nb;
}

function newBefore(S, key) {
  const loc = find(S, key), nb = mk({ date: loc.page });
  loc.list.splice(loc.index, 0, nb); return nb;
}

function split(S, key, pos) {
  const loc = find(S, key), b = loc.b;
  const nb = mk({ date: b.date, text: b.text.slice(pos).replace(/^\s+/, '') });
  b.text = b.text.slice(0, pos).replace(/\s+$/, '');
  loc.list.splice(loc.index + 1, 0, nb);
  bump(S); return nb;
}

function removeBlock(S, key) { const loc = find(S, key); loc.list.splice(loc.index, 1); bump(S); }

function mergeUp(S, key) {
  const loc = find(S, key), b = loc.b, order = flat(S, loc.page);
  const prev = order[order.indexOf(b) - 1];
  if (!prev) return { ok: false, msg: '' };
  if (prev.type === 'ord' && !hasContent(prev) && !prev.id && !prev.children.length) { removeBlock(S, prev.key); return { ok: true, focus: b.key, pos: 0 }; }
  if (b.type !== 'ord' || prev.type !== 'ord') return { ok: false, msg: 'Project lines and headings cannot be merged' };
  if (b.children.length) return { ok: false, msg: 'This block has children and cannot be merged into the one above' };
  if (b.status) return { ok: false, msg: 'This block has a status and cannot be merged into the one above' };
  if (b.del || prev.del) return { ok: false, msg: 'Deleted blocks cannot be merged' };
  if (referenced(S, b.id)) return { ok: false, msg: 'Other records refer to this block, so it cannot be merged into the one above' };
  const pos = prev.text.length;
  prev.text += b.text;
  removeBlock(S, key);
  return { ok: true, focus: prev.key, pos };
}

function deleteBlock(S, key, today) {
  const { b } = find(S, key);
  if (b.type === 'raw') return { ok: false, msg: 'Fix unrecognized lines in a text editor' };
  // 还没写内容的空子块只是占位（选完项目标题后自动给的那一行），不算"有子块"
  const real = b.children.filter((c) => !(c.type === 'ord' && !c.id && !hasContent(c) && !c.children.length));
  if (b.type === 'head') {
    // 项目标题块只是一个分组标记：删掉的是这一行，不是项目。它下面的记录原地上移一级，归属随缩进重新推导
    const loc = find(S, key);
    for (const c of real) c.extParent = null;
    loc.list.splice(loc.index, 1, ...real); bump(S);
    return { ok: true, focus: real[0] && real[0].key, msg: real.length ? `Heading removed. ${real.length} ${real.length === 1 ? 'record' : 'records'} moved up one level` : '' };
  }
  if (real.length) return { ok: false, msg: b.type === 'ord' ? 'This block has children. Move or delete them first' : 'The project still has records or branches, so it cannot be deleted' };
  b.children = [];
  if (!b.id) { removeBlock(S, key); return { ok: true }; }
  if (b.type !== 'ord') {
    let used = false;
    eachBlock(S, (x) => { if (x.owner === b.id || x.proj === b.id) used = true; });
    if (used) return { ok: false, msg: 'The project still has records or branches, so it cannot be deleted' };
    removeBlock(S, key); return { ok: true };
  }
  if (referenced(S, b.id)) { b.del = today; bump(S); return { ok: true, soft: true, msg: 'Other records refer to this one, so it was marked deleted instead of removed' }; }
  removeBlock(S, key); return { ok: true };
}

function cycleStatus(S, key, today) {
  const { b } = find(S, key);
  if (b.type !== 'ord') return false;
  const order = [null, 'TODO', 'WAIT', 'DOING', 'DONE'];   // TODO 收集箱 → WAIT 交出去等回复 → DOING 眼下在做 → DONE
  b.status = order[(order.indexOf(b.status) + 1) % order.length];
  b.statusDate = b.status ? today : null;
  bump(S); return true;
}

// N 键：挑出来做（任何状态 → DOING），再按一下放回收集箱（DOING → TODO）
function toggleDoing(S, key, today) {
  const { b } = find(S, key);
  if (b.type !== 'ord') return false;
  b.status = b.status === 'DOING' ? 'TODO' : 'DOING'; b.statusDate = today;
  bump(S); return true;
}

// 在当前位置插入声明块，当前块成为它的第一个子块
function createProject(S, key, name, kind, parentProj) {
  const loc = find(S, key);
  const decl = mk({ type: kind, text: name.normalize('NFC').trim(), id: newId(S), date: loc.page, owner: kind === 'branch' ? parentProj : null });
  loc.list.splice(loc.index, 1, decl);
  decl.children = [loc.b];
  bump(S); return decl;
}

// 正文里新建的概念紧跟来源记录，多个声明按创建顺序排在其他子记录之前。
function createConcept(S, page, name, parent = null) {
  const decl = mk({ type: 'concept', text: name.replace(/[|\[\]\n"“”]/g, '').normalize('NFC').trim(), id: newId(S), date: page });
  if (parent) {
    let i = 0;
    while (parent.children[i]?.type === 'concept') i++;
    parent.children.splice(i, 0, decl);
  } else (S.pages[page] || (S.pages[page] = [])).push(decl);
  bump(S); return decl;
}

// 归入项目：上一个同级块已是该项目的标题就移到它下面，否则在当前位置插入标题块
function wrapInProject(S, key, projId) {
  if (ownerAt(S, key) === projId) return { ok: false, msg: 'This block already belongs to that project' };
  const loc = find(S, key), prev = loc.list[loc.index - 1];
  if (prev && prev.type === 'head' && prev.proj === projId) { loc.list.splice(loc.index, 1); prev.children.push(loc.b); }
  else { const head = mk({ type: 'head', proj: projId, date: loc.page }); loc.list.splice(loc.index, 1, head); head.children = [loc.b]; }
  bump(S); return { ok: true };
}

// 解决归属冲突：按缩进，或按文件里的标记（插入对应项目的标题块）
function resolveConflict(S, key, byMark) {
  const { b } = find(S, key), target = b.conflict;
  b.conflict = null; bump(S);
  if (byMark && projects(S)[target]) wrapInProject(S, key, target);
}

// ---- 项目统计：总览、Working、归档都从这里取数；按版本号缓存 ----
function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}
// 未完成的三种状态：TODO / WAIT / DOING（值是 stats 里计数的字段名）
const OPEN_ST = { TODO: 'todo', WAIT: 'wait', DOING: 'doing' };
const isOpen = (b) => !!OPEN_ST[b.status];
let scache = { S: null, ver: -1, today: null };
function stats(S, today) {
  if (scache.S === S && scache.ver === S.ver && scache.today === today) return scache;
  const ix = index(S), N = {}, open = [], inbox = [];
  for (const id in ix.P) N[id] = { ...ix.P[id], kids: [], todo: 0, wait: 0, doing: 0, events: [], last: ix.P[id].date || '' };
  for (const id in N) { const p = N[id]; if (p.type === 'branch' && N[p.parent]) N[p.parent].kids.push(id); }
  for (const [own, list] of ix.byProj) {
    const n = N[own];
    for (const b of list) {
      if (b.del) continue;
      if (own === 'INBOX') inbox.push(b);
      if (n) { const d = b.statusDate && b.statusDate > b.date ? b.statusDate : b.date; if (d && d > n.last) n.last = d; }   // 最近一次有记录或改状态的日子
      if (OPEN_ST[b.status]) { open.push(b); if (n) n[OPEN_ST[b.status]]++; }
      else if (!b.status && n) n.events.push(b);
    }
  }
  const cmp = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const roll = (id, closedAbove, depth) => {
    const p = N[id];
    p.closed = closedAbove || !!p.life;
    p.events.sort(cmp); p.kids.sort((a, b) => cmp(N[a], N[b]));
    p.subTodo = p.todo; p.subWait = p.wait; p.subDoing = p.doing; p.subEvents = p.events.length; p.subLast = p.last;
    if (depth < 30) for (const k of p.kids) { roll(k, p.closed, depth + 1); p.subTodo += N[k].subTodo; p.subWait += N[k].subWait; p.subDoing += N[k].subDoing; p.subEvents += N[k].subEvents; if (N[k].subLast > p.subLast) p.subLast = N[k].subLast; }
    p.quiet = p.closed || !p.subLast ? 0 : Math.max(0, daysBetween(p.subLast, today));   // 包括分支在内，多少天没有新记录
    p.status = p.life ? (p.type === 'proj' ? 'archived' : 'completed') : (p.subTodo + p.subWait + p.subDoing ? 'ongoing' : 'ready');
    p.days = daysBetween(p.date, p.life || today) + 1;
  };
  const tops = [];
  for (const id in N) if (N[id].type === 'proj') { roll(id, false, 0); tops.push(id); }
  for (const id in N) if (N[id].closed === undefined) roll(id, false, 0);
  tops.sort((a, b) => cmp(N[a], N[b]));
  return (scache = { S, ver: S.ver, today, N, tops, open, inbox });
}

// 完成或重新打开分支、归档或恢复顶级项目：只改声明记录这一行
function setLife(S, id, today) {
  const st = stats(S, today), p = st.N[id], b = index(S).byId[id];
  if (!p || !b) return { ok: false, msg: '' };
  if (b.life) {
    const par = p.type === 'branch' ? st.N[p.parent] : null;
    if (par && par.closed) return { ok: false, msg: 'The parent project is closed. Reopen it first' };
    b.life = null;
  } else {
    const n = p.subTodo + p.subWait + p.subDoing;
    if (n) return { ok: false, msg: `${n} open TODO, WAIT or DOING ${n === 1 ? 'item' : 'items'} left. Close them first` };
    b.life = today;
  }
  bump(S);
  return { ok: true, page: b.page };
}

if (typeof module !== 'undefined') module.exports = { stats, setLife, daysBetween, mk, newState, bump, find, flat, index, projects, recordsByTag, renameTag, referenced, projectPath, matchProjects, matchConcepts, createConcept, childCtx, ownerAt, wrapInProject, resolveConflict, commitBlock, ensureIds, serializePage, parseFile, loadPage, settle, indent, outdent, move, moveBefore, newAfter, newBefore, split, mergeUp, deleteBlock, cycleStatus, createProject, normalizeRefs, eachBlock, hasContent, validDate, OPEN_ST, isOpen, toggleDoing, maskCode, maskMd, mdWalk, mdAtoms, outsideCode, inCode, retext, reorder, scanText };
