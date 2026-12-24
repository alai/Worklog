// ---- 侧栏与只读视图：全部从内存索引现算，不保留任何派生状态 ----
const NAV = [['journal', 'Journal'], ['projects', 'Projects'], ['working', 'Working'], ['inbox', 'Inbox'], ['archive', 'Archive'], ['issues', 'Maintenance'], ['settings', 'Settings']];
const TITLES = { projects: 'Projects', working: 'Working', inbox: 'Inbox', archive: 'Archive', issues: 'Maintenance', settings: 'Settings' };
const moreOpen = new Set();
const icon = (ch) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="6" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="12" y="16.2" text-anchor="middle" font-size="11" font-weight="600" fill="currentColor">${ch}</text></svg>`;

function drawNav() {
  const st = stats(S, today()), counts = { working: st.open.length, projects: st.tops.filter((id) => !st.N[id].life).length, issues: S.diags.length }, box = $('#nav-items');
  $('#nav').classList.toggle('narrow', cfg.nav === 'narrow');
  $('#nav-toggle').textContent = cfg.nav === 'narrow' ? '»' : '«';
  tip($('#nav-toggle'), cfg.nav === 'narrow' ? 'Expand sidebar' : 'Collapse sidebar', 'F');
  box.textContent = '';
  for (const [id, label] of NAV) {
    const b = el('button', 'nav-item' + (view === id || (id === 'projects' && view === 'project') ? ' on' : ''));
    b.innerHTML = icon(label[0]) + `<span class="nav-label">${label}</span>` + (counts[id] ? `<span class="count${id === 'issues' ? ' warn' : ''}">${counts[id]}</span>` : '');
    tip(b, label, `${NAV.findIndex((n) => n[0] === id) + 1} · Ctrl+Shift+${label[0]}`); b.onclick = () => show(id);
    box.appendChild(b);
  }
}

function show(v, arg) {
  if (v === 'journal') return go(cur);
  view = v; viewArg = arg; closeAc(); navIdx = null; navCur = null;
  $('#journal').hidden = true; $('#view').hidden = false;
  drawNav(); drawView();
  $('#view').scrollTop = 0;
  if (v === 'settings') themePacks.refresh();
}

// 点到标签去标签页，点到项目引用去项目页
function jump(e) {
  if (e.target.closest('a.url')) return true;   // 网址：交给浏览器在新标签页打开，不进入编辑
  const dd = e.target.closest('[data-day]'), any = dd || e.target.closest('[data-rec],.person,.kind,[data-pj],[data-cn]');
  if (any && !cfg.cardTip && !e.target.closest('#cards')) { cfg.cardTip = 1; saveCfg(); setTimeout(() => toast('Tip: Shift+click opens it on the side, so you can keep writing here'), 400); }   // 只提示一次
  if (dd) { go(dd.dataset.day); return true; }   // 正文里的日期
  const rr = e.target.closest('[data-rec]');
  if (rr) { const r = index(S).byId[rr.dataset.rec]; if (r) { go(r.page, r.key); return true; } }
  const cn = e.target.closest('[data-cn]');
  if (cn && index(S).C[cn.dataset.cn]) { show('concept', cn.dataset.cn); return true; }   // 概念：去概念页
  const t = e.target.closest('.person,.kind'), p = e.target.closest('[data-pj]');
  if (t) { show('tag', t.textContent.replace(/[{}]/g, '')); return true; }
  if (p && index(S).P[p.dataset.pj]) { show('project', p.dataset.pj); return true; }
  return false;
}
// 一条记录在列表里的样子；点击回到它所在的日期页
// 行尾的"打开"图标：记录上是回到 Journal，项目标题上是进入项目页；快捷键都是 O
function openBtn(label, fn, cls) {
  const j = tip(el('button', 'goto' + (cls ? ' ' + cls : '')), label, 'O');
  j.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.5 3.5L7.5 8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  j.onclick = (e) => { e.stopPropagation(); fn(); };
  return j;
}
// 按天分组的列表（项目页 Records、概念页 Mentions）里的日期行：今年只写月-日，往年写全；后面是星期，30 天内再加“3d ago”。
// 日期本身加粗、颜色深一档（写在里层，主题给 .day 定的字体照样生效）；点日期打开那一天的 Journal
function dayHead(iso) {
  const [y, m, d] = iso.split('-').map(Number), t = today(), ago = Math.round((Date.UTC(...t.split('-').map((v, i) => i === 1 ? v - 1 : +v)) - Date.UTC(y, m - 1, d)) / 864e5);
  const h = el('div', 'day'); h.dataset.day = iso; h.title = 'Open ' + iso + ' in the journal'; h.onclick = () => go(iso);
  h.appendChild(el('span', 'day-d', (iso.slice(0, 4) === t.slice(0, 4) ? iso.slice(5) : iso) + ' ' + WEEK[new Date(y, m - 1, d).getDay()]));
  if (ago >= 0 && ago <= 30) h.appendChild(el('span', 'day-ago', ago === 0 ? 'today' : ago === 1 ? 'yesterday' : ago + 'd ago'));
  return h;
}
function recLine(b, ix, o = {}) {
  const r = el('div', 'rec' + (b.del ? ' deleted' : '') + (o.stale ? ' stale' : ''));
  const shown = o.dateOf || b.date; r.appendChild(el('span', 'rec-date', o.short ? shown.slice(5) : shown));
  if (b.status && !o.noStatus) r.appendChild(el('span', 'status ' + b.status, o.age != null ? `${b.status} · ${o.age}d` : b.status));
  // 日期和状态固定在左侧；正文和项目链在右侧自己的区域里排版，项目链放不下就换到正文下方
  const body = el('span', 'rec-body'), t = el('span', 'rec-text');
  if (b.type === 'ord') {   // 长正文和 Journal 一样只显示前几行（列表里不展开，点进去看全文）
    const lines = b.text.split('\n'), N = bodyLines(), cut = cfg.bodyFold !== 'show' && lines.length > N;
    t.innerHTML = (cut ? lines.slice(0, N) : lines).map((l) => richLine(l, ix.P, ix.byId)).join('<br>') + (cut ? `<br><span class="more-note">… ${lines.length - N} more ${lines.length - N === 1 ? 'line' : 'lines'}</span>` : '');
  } else t.innerHTML = `<strong>${esc(b.text)}</strong>`;
  body.appendChild(t); r.appendChild(body);
  if (o.path && b.own && b.own !== 'INBOX' && ix.P[b.own]) {
    // 项目链只留首尾两级，中间用 … 代替；完整路径放在悬停提示里，点击进入该项目
    const full = projectPath(ix.P, b.own), parts = full.split(' / '), p = el('span', 'rec-path');
    // 空间不够时先压缩上级名称，最末一级（记录真正所在的项目）始终完整显示
    if (parts.length > 1) p.appendChild(el('span', 'up', parts[0] + (parts.length > 2 ? ' / …' : '')));
    p.appendChild(el('span', 'leaf', (parts.length > 1 ? ' / ' : '') + parts[parts.length - 1]));
    p.title = `Open project page · ${full}`; p.dataset.pj = b.own;
    body.appendChild(p);
  }
  if (o.action) { const x = el('button', 'mini', o.action[0]); x.onclick = (e) => { e.stopPropagation(); o.action[1](); }; r.appendChild(x); }
  if (b.id && b.type === 'ord' && !b.del) { const bl = (ix.brefs.get(b.id) || []).filter((x) => !x.del); if (bl.length) r.appendChild(backlinkBtn(b, bl)); }   // 被别的记录引用
  const j = openBtn('Open in journal', () => go(b.page, b.key));
  r.appendChild(j);
  const editable = !o.jumpOnly && !readOnly && b.type === 'ord' && !b.del && !lockedBlock(b, stats(S, today()));   // jumpOnly：只用来跳过去（Journal 底部的提及列表）
  if (editable) r.classList.add('editable'); r._b = b;
  r.onclick = (e) => { if (r.classList.contains('editing') || jump(e)) return; if (editable) editRec(r, t, b, o); else go(b.page, b.key); };
  return r;
}
// 在列表里原地编辑：改的就是 Journal 里那条记录，保存到它所在的日期文件
function editRec(r, t, b, o) {
  const ta = el('textarea'), before = b.text, ver = S.ver;
  ta.value = b.text; ta.rows = 1; ta.spellcheck = false; ta.setAttribute('aria-label', 'Edit record');
  origin = { key: b.key, status: b.status, date: b.statusDate };
  navIdx = navItems().indexOf(r); setCur(r);
  r.classList.add('editing'); t.textContent = ''; t.appendChild(ta); grow(ta);
  ta.oninput = (e) => { checkRef(ta, e, b); grow(ta); checkDate(ta); checkTag(ta); };
  ta.addEventListener('keydown', (e) => codeKeys(ta, e));
  ta.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {   // 和 Journal 一样循环切换状态
      e.preventDefault();
      if (!cycle(b)) return;
      const old = r.querySelector('.status'), chip = b.status ? el('span', 'status ' + b.status, b.status) : null;
      if (old && chip) old.replaceWith(chip); else if (old) old.remove(); else if (chip) r.insertBefore(chip, t.parentNode);
    } else if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); ta.blur(); }
  };
  ta.onblur = () => {
    if (!r.isConnected) return;
    origin = null;
    if (!ta.value.trim()) { b.text = before; toast('Empty text ignored. Delete records in the journal.'); }
    else { b.text = ta.value; commitBlock(S, b, today()); if (b.text !== before) retext(S, b); }   // 只改了文字也要保存：以前这里漏掉了，改动只留在内存里
    const opt = { ...o, noStatus: false, stale: false };
    if (o.age != null && b.statusDate) { opt.age = Math.max(0, daysBetween(b.statusDate, today())); opt.stale = isOpen(b) && opt.age >= cfg.stale; }
    const fresh = recLine(b, index(S), opt);
    if (r.classList.contains('cur')) fresh.classList.add('cur');
    r.replaceWith(fresh);
    if (ver !== S.ver) { touch(true, b.page); drawNav(); }
  };
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
}
const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
const byDateAsc = (a, b) => byDateDesc(b, a);
const byStart = (rev) => (a, b) => { const x = a.statusDate || a.date, y = b.statusDate || b.date; return x === y ? 0 : (x < y) !== rev ? -1 : 1; };
// 每个页面各自记住时间顺序；dflt 是该页默认是否"最近的在前"
const newest = (key, dflt) => (cfg[key] == null ? dflt : cfg[key] === 'new');
function sortBtn(key, dflt, what) {   // what：排序对象的说法，默认就是记录
  const on = newest(key, dflt), g = el('button', 'icon-btn sort' + (on ? '' : ' up'));
  g.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 3.5v12M2.8 12.6l2.7 2.9 2.7-2.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 5h6.5M11 10h4.5M11 15h2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  tip(g, what ? `${on ? 'Newest' : 'Oldest'} ${what} first` : on ? 'Sorted newest first' : 'Sorted oldest first', 'S');
  g.onclick = () => { cfg[key] = on ? 'old' : 'new'; saveCfg(); drawView(); };
  return g;
}
const empty = (text) => el('p', 'empty', text);
function listInto(root, list, ix, o) {
  if (!list.length) return root.appendChild(empty('Nothing here.'));
  const max = 300;
  for (const b of list.slice(0, max)) root.appendChild(recLine(b, ix, o));
  if (list.length > max) root.appendChild(empty(`${list.length - max} more not shown.`));
}

// ---- 项目生命线（文字）----
function life(id) {
  const was = stats(S, today()).N[id], r = setLife(S, id, today());
  if (!r.ok) return toast(r.msg);
  const now = stats(S, today()).N[id], what = now && now.life ? now.status : 'reopened';   // archived（项目）/ completed（分支）
  histNote(`${was ? was.name : 'project'} ${what}`, `${was ? was.name : 'Project'} ${what}`);   // 影响面大：提示里给 Undo
  touch(true, r.page); drawNav(); drawView();
}
function foldBtn(folded) {
  const f = el('button', 'fold' + (folded ? '' : ' open'));
  f.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  tip(f, folded ? 'Expand' : 'Collapse', 'Enter');
  return f;
}
const grpFold = new Set();
function pjHead(id, st, ix, folded, onFold, count) {
  const p = st.N[id], head = el('div', 'pj-head');
  if (onFold) {
    const f = foldBtn(folded);
    f.setAttribute('aria-expanded', String(!folded)); head.appendChild(f);
    head.classList.add('foldable');
    head.onclick = (e) => { if (e.target.closest('.fold') || !e.target.closest('button')) onFold(); };
  }
  const name = el('button', 'pj-name', p.name); name.dataset.pj = id; name.onclick = () => show('project', id);
  head.appendChild(name);
  if (p.kids.length) {   // 有几个分支：决定要不要点开，所以紧跟在名字后面
    const done = p.kids.filter((k) => st.N[k].life).length;
    head.appendChild(tip(el('span', 'count pj-kids', String(p.kids.length)), `${p.kids.length} ${p.kids.length === 1 ? 'branch' : 'branches'}${done ? ` (${done} completed)` : ''}`));
  }
  const m = [`(${p.days}) days`];
  if (folded && count) m.unshift(`(${p.subEvents}) ${p.subEvents === 1 ? 'event' : 'events'}`);   // 收起时才数：展开后事件就在眼前 if (p.subTodo) m.push(`(${p.subTodo}) todos`); if (p.subWait) m.push(`(${p.subWait}) waiting`);
  const tail = el('span', 'pj-tail');   // 胶囊和平时隐藏的打开图标绑在一起换行，免得图标单独占一行留下空白
  if (p.quiet >= cfg.quiet) tail.appendChild(tip(el('span', 'quiet', `quiet ${p.quiet}d`), `No new records for ${p.quiet} days (last ${p.subLast})`));
  tail.append(el('span', 'cap ' + p.status, p.status), openBtn('Open project page', () => show('project', id), 'in'));
  head.append(el('span', 'pj-meta', m.join(' · ')), tail);
  const parentClosed = p.type === 'branch' && st.N[p.parent] && st.N[p.parent].closed;
  if (!readOnly && !parentClosed) { const a = el('button', 'mini act', p.life ? (p.type === 'proj' ? 'Restore' : 'Reopen') : (p.type === 'proj' ? 'Archive' : 'Complete')); a.onclick = () => life(id); head.append(el('span', 'grow'), a); }
  return head;
}
// 中间一条横线，箭头朝外是展开，朝里是收起
const foldAllIcon = (expand) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${expand ? 'M7 5.5l3-3 3 3M7 14.5l3 3 3-3' : 'M7 2.5l3 3 3-3M7 17.5l3-3 3 3'}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 10h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/></svg>`;
// 全部收起 / 全部展开：收起只收顶层项目；展开时连分支一起打开
function foldAllBtn(ids, st) {
  const allFolded = ids.every((id) => cfg.fold[id]), g = el('button', 'icon-btn foldall');
  g.innerHTML = `${foldAllIcon(allFolded)}`;
  tip(g, allFolded ? 'Expand all projects' : 'Collapse all projects', 'Z');
  g.onclick = () => {
    if (allFolded) { for (const t of ids) for (const [id] of subtree(t, st)) delete cfg.fold[id]; }
    else for (const id of ids) cfg.fold[id] = 1;
    saveCfg(); navIdx = null; drawView();
  };
  return g;
}
function drawProject(id, st, ix, top) {
  const p = st.N[id], folded = !!cfg.fold[id], node = el('div', 'pj' + (top ? ' top acc' + (folded ? '' : ' open') : ''));
  node.appendChild(pjHead(id, st, ix, folded, () => { if (folded) delete cfg.fold[id]; else cfg.fold[id] = 1; saveCfg(); drawView(); }, true));
  if (folded) return node;
  const body = el('div', 'pj-body'), ev = p.events, cut = ev.length > 12 && !moreOpen.has(id) ? ev.length - 10 : 0, rev = newest('projOrder', false);
  const more = cut ? el('button', 'more', `(${cut}) earlier events`) : null;
  if (more) more.onclick = () => { moreOpen.add(id); drawView(); };
  // 默认从早到近；反过来时最近的在最上面，"更早的事件"收在最下面，分支也跟着倒序
  if (rev) { for (let i = ev.length - 1; i >= cut; i--) body.appendChild(recLine(ev[i], ix, { noStatus: true })); if (more) body.appendChild(more); }
  else { if (more) body.appendChild(more); for (let i = cut; i < ev.length; i++) body.appendChild(recLine(ev[i], ix, { noStatus: true })); }
  for (const k of rev ? p.kids.slice().reverse() : p.kids) body.appendChild(drawProject(k, st, ix, false));
  if (!body.childNodes.length) body.appendChild(el('span', 'empty', 'no events yet'));
  node.appendChild(body);
  return node;
}

// ---- 项目生命线（图形）：一条泳道一个分支，横轴是时间，圆点是有事件的日子 ----
function subtree(id, st, out = [], depth = 0) { out.push([id, depth]); if (depth < 30) for (const k of st.N[id].kids) subtree(k, st, out, depth + 1); return out; }
function drawGraph(id, st, W) {
  const t = today(), root = st.N[id], lanes = subtree(id, st), end = root.life || t, span = Math.max(1, daysBetween(root.date, end));
  const metaLen = Math.max(0, ...lanes.map(([pid]) => { const p = st.N[pid]; const n = [p.doing && 10, p.todo && 10, p.wait && 12].filter(Boolean); return n.reduce((a, b) => a + b, 0) + 3 * Math.max(0, n.length - 1); }));
  const L = Math.round(Math.min(220, W * 0.3)), R = Math.round(Math.min(190, Math.max(40, metaLen * 6 + 24))), TOP = 26, H = 30, x0 = L, x1 = Math.max(L + 160, W - R), h = TOP + lanes.length * H + 8;
  const x = (d) => x0 + Math.min(1, Math.max(0, daysBetween(root.date, d) / span)) * (x1 - x0);
  const step = [1, 2, 7, 14, 30, 60, 90, 180, 365].find((s) => span / s <= 8) || 730, row = new Map();
  let g = '';
  for (let d = 0; d <= span; d += step) {
    const dt = new Date(Date.UTC(...root.date.split('-').map((n, i) => (i === 1 ? n - 1 : +n))) + d * 86400000).toISOString().slice(0, 10), gx = x0 + (d / span) * (x1 - x0);
    if (x1 - gx < 46 && d) continue;
    g += `<line class="g-grid" x1="${gx}" y1="${TOP - 6}" x2="${gx}" y2="${h - 4}"/><text class="g-tick" x="${gx}" y="12" text-anchor="middle">${span > 300 ? dt.slice(2, 7) : dt.slice(5)}</text>`;
  }
  g += `<text class="g-tick" x="${x1}" y="12" text-anchor="middle">${root.life ? end.slice(5) : 'today'}</text>`;
  lanes.forEach(([pid, depth], i) => {
    const p = st.N[pid], y = TOP + i * H + H / 2, a = x(p.date), b = x(p.life || end), days = new Map();
    row.set(pid, y);
    if (i) g += `<path class="g-line" d="M${a} ${row.get(p.parent)}V${y}"/>`;
    g += `<line class="g-line${p.life ? ' done' : ''}" x1="${a}" y1="${y}" x2="${Math.max(b, a + 2)}" y2="${y}"/>`;
    if (p.life) g += `<rect class="g-end" x="${b - 1.5}" y="${y - 6}" width="3" height="12" rx="1"/>`;
    const fit = Math.max(6, Math.floor((L - 16 - depth * 14) / 7.2));   // 按标签栏的实际宽度截断
    g += `<text class="g-name${i ? '' : ' main'}" data-pj="${pid}" x="${8 + depth * 14}" y="${y + 4}"><title>${esc(projectPath(index(S).P, pid))}</title>${esc(p.name.length > fit ? p.name.slice(0, fit - 1) + '…' : p.name)}</text>`;
    const m = []; if (p.doing) m.push(`(${p.doing}) doing`); if (p.todo) m.push(`(${p.todo}) todos`); if (p.wait) m.push(`(${p.wait}) waiting`);
    g += `<text class="g-meta" x="${x1 + 14}" y="${y + 4}">${m.join(' · ')}</text>`;
    for (const e of p.events) { const l = days.get(e.date); if (l) l.push(e); else days.set(e.date, [e]); }
    for (const [d, l] of days) g += `<circle class="g-dot" data-date="${d}" data-key="${l[0].key}" cx="${x(d)}" cy="${y}" r="${l.length > 1 ? 5.5 : 4}"><title>${esc(d + '\n' + l.map((e) => e.text.split('\n')[0]).join('\n'))}</title></circle>`;
  });
  const box = el('div', 'graph');
  box.innerHTML = `<svg width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(root.name)} lifeline">${g}</svg>`;
  box.onclick = (e) => { const d = e.target.closest('.g-dot'); if (d) return go(d.dataset.date, d.dataset.key); jump(e); };
  return box;
}

// ---- 项目页 ----
function drawProjectPage(root, id, st, ix) {
  const p = st.N[id], t = today();
  if (!p) return root.appendChild(empty('This project no longer exists.'));
  const crumb = el('div', 'crumb'), chain = []; for (let c = p, n = 0; c && n < 20; c = c.type === 'branch' ? st.N[c.parent] : null, n++) chain.unshift(c);
  const all = el('button', 'link', 'Projects'); all.onclick = () => show('projects'); crumb.append(all);
  for (const c of chain.slice(0, -1)) { const b = el('button', 'link', c.name); b.onclick = () => show('project', c.id); crumb.append(el('span', null, ' / '), b); }
  root.appendChild(crumb);
  const head = pjHead(id, st, ix, false, null, false), decl = el('button', 'mini', 'Open in journal');
  head.classList.add('page'); head.querySelector('.goto').remove(); decl.onclick = () => go(p.date, ix.byId[id].key);
  const cp = el('button', 'icon-btn copy'); cp.innerHTML = $('#copy').innerHTML; cp.setAttribute('aria-label', 'Copy the timeline as text');   // 复制这个项目（分支）的时间线，图标和 Journal 的复制按钮同一个
  tip(cp, 'Copy the timeline as text', 'Y'); cp.onclick = () => copyProject(id, false, cp);
  head.append(decl, cp, sortBtn('pageOrder', true));
  const nm = head.querySelector('.pj-name'), pb = ix.byId[id] && find(S, ix.byId[id].key);   // 页面标题：点一下就地改名
  if (pb) { nm.classList.add('renamable'); nm.title = 'Click to rename'; nm.onclick = (e) => { e.stopPropagation(); editTitle(nm, pb.b); }; }
  root.appendChild(head);
  root.appendChild(drawGraph(id, st, Math.max(440, root.clientWidth - 48)));
  const ids = subtree(id, st).map((x) => x[0]), recs = [];
  for (const k of ids) for (const b of ix.byProj.get(k) || []) if (!b.del) recs.push(b);
  const pageNew = newest('pageOrder', true), open = doingFirst(recs.filter(isOpen).sort(byStart(pageNew)));
  root.appendChild(el('h2', null, `Open (${open.length})`));
  if (!open.length) root.appendChild(empty('Nothing open.'));
  for (const b of open) { const age = Math.max(0, daysBetween(b.statusDate || b.date, t)); root.appendChild(recLine(b, ix, { path: b.own !== id, age, stale: age >= cfg.stale, short: true })); }
  if (p.kids.length) { root.appendChild(el('h2', null, `Branches (${p.kids.length})`)); for (const k of p.kids) root.appendChild(pjHead(k, st, ix, false, null, false)); }
  // 隐藏 TODO / WAIT / DONE 之后，剩下的就是这个项目的事件经过
  const hide = !!cfg.pageEvents, shown = hide ? recs.filter((b) => !b.status) : recs, h2 = el('h2', 'rec-head', `Records (${shown.length})`);
  if (hide && shown.length < recs.length) h2.appendChild(el('span', 'rec-hidden', `${recs.length - shown.length} tasks hidden`));
  if (recs.length) h2.appendChild(taskBtn(hide));
  root.appendChild(h2);
  if (!recs.length) return root.appendChild(empty('No records yet.'));
  if (!shown.length) return root.appendChild(empty('Only tasks here. Press E to show them.'));
  shown.sort(pageNew ? byDateDesc : byDateAsc);
  const list = shown.slice(0, 400), tree = treeOrder(list), byDay = pageNew ? byDateDesc : byDateAsc;
  list.sort((a, b) => byDay(a, b) || tree.get(a)[0] - tree.get(b)[0]);   // 同一天里按 Journal 的原始顺序，父项在前
  let day = null;
  for (const b of list) {
    if (b.date !== day) root.appendChild(dayHead(day = b.date));
    const r = recLine(b, ix, { path: b.own !== id }), lv = tree.get(b)[1]; r.firstChild.remove(); r.classList.add('dayed');
    if (lv) { r.classList.add('nest'); r.style.setProperty('--lv', Math.min(lv, 8)); }
    root.appendChild(r);
  }
  if (shown.length > 400) root.appendChild(empty(`${shown.length - 400} ${pageNew ? 'older' : 'newer'} records not shown.`));
}
// 项目页、概念页的标题就地改名：和在 Journal 里改声明那一行是同一件事——同样的清洗规则、同样受归档锁、Ctrl+Z 能撤销。
// 引用都带 ID，改完各处显示自动跟上
function editTitle(node, b) {
  const why = lockReason(b); if (why) return toast(why);
  editInline(node, b.text, b.type === 'concept' ? 'Concept name' : 'Project name', (v) => {
    const old = b.text; b.text = v; commitBlock(S, b, today());
    if (!b.text) { b.text = old; toast('That name has only symbols that can’t be used in a name. Nothing was changed'); }
    else if (b.text !== old) { histNote('rename'); bump(S); touch(true, b.page); }
  });
}
// 人名、标签页的标题改名：把所有记录里的这个标签一起换掉（已归档项目里的也换，否则同一个人会被拆成两个），一步撤销
function editTag(node, tag) {
  const why = lockReason({}); if (why) return toast(why);
  const sig = tag[0];
  editInline(node, tag.slice(1), sig === '@' ? 'Name' : 'Tag', (v) => {
    v = v.replace(sig === '@' ? /^@+/ : /^#+/, '').replace(/^\{(.*)\}$/, '$1').trim();
    if (!v || /[{}\n]/.test(v)) return toast('Names can’t be empty or contain { }. Nothing was changed');
    if (sig + v === tag) return;
    const merge = recordsByTag(S, sig + v).length > 0, r = renameTag(S, tag, v);
    if (!r.n) return;
    histNote('rename ' + tag); H.tag = [tag, r.to]; for (const d of r.pages) touch(true, d);
    const L = cardList(), had = L.some((c) => c.t === 'tag' && c.a === r.to);   // 侧边卡片跟着改名
    for (let i = L.length - 1; i >= 0; i--) if (L[i].t === 'tag' && L[i].a === tag) { if (had) L.splice(i, 1); else L[i].a = r.to; }
    saveCfg(); viewArg = r.to;
    toast(`${merge ? 'Merged into' : 'Renamed to'} ${r.to} in ${r.n} ${r.n === 1 ? 'place' : 'places'}`, ['Undo', () => undoStep(false)]);
  });
}
// 就地改名的输入框：Enter 或点到别处确认，Esc 取消；空名不改
function editInline(node, value, aria, save) {
  const inp = el('input', 'title-edit'); inp.value = value; inp.spellcheck = false; inp.setAttribute('aria-label', aria);
  let done = false;
  const finish = (apply) => {
    if (done) return; done = true;
    const v = inp.value.normalize('NFC').trim();
    if (apply && !v) toast('A name can’t be empty. Nothing was changed');
    else if (apply && v !== value) save(v);
    drawView();
  };
  inp.onkeydown = (e) => { if (e.isComposing) return; e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') { e.preventDefault(); finish(false); } };
  inp.onblur = () => finish(true);
  const cs = getComputedStyle(node); inp.style.font = cs.font; inp.style.flexBasis = cs.flexBasis;   // 字号、粗细和原来的标题一样，改名时版面不跳
  node.replaceWith(inp); inp.focus(); inp.select();
}
// 项目页的记录保留 Journal 里的层级：把这些记录所在的几天各按树走一遍，记下先后顺序和缩进层数。
// 层数 = 往上的祖先里有几个也在列表中（只算同一天的）；父项不在列表里（项目标题、别的项目、被 E 隐藏的任务）时子项往上提
function treeOrder(list) {
  const want = new Set(list), out = new Map(); let n = 0;
  const go = (arr, up) => {
    for (const b of arr) {
      if (want.has(b)) { let lv = 0; for (const a of up) if (a.date === b.date) lv++; out.set(b, [n++, lv]); go(b.children, up.concat(b)); }
      else go(b.children, up);
    }
  };
  for (const p of new Set(list.map((b) => b.page))) go(S.pages[p] || [], []);
  for (const b of list) if (!out.has(b)) out.set(b, [n++, 0]);   // 万一不在页面树里：排在当天最后，不缩进
  return out;
}
// 概念页：名字、来源、说明（声明下的子项）、出现在哪些项目里、所有提到它的记录（按日期，保留同一天里的层级）
// ---- 记录单页：点圆点（或选中后按 O）把一条记录单独打开来写长文 ----
// 只编辑这一条的正文：Enter 换行，Tab / Shift+Tab 整行缩进两个空格，连按两次 Esc 回到 Journal 原处。
// 存的还是同一条记录：第一行是记录头，后面的行在文件里是 "| " 开头的续行，格式不变
let blockEd = null;
function openBlock(key) {
  const loc = find(S, key); if (!loc || loc.b.type !== 'ord') return;
  const a = document.activeElement; if (a && a.blur && a !== document.body) a.blur();   // 先把 Journal 里正在编辑的文字提交
  blockEd = { key, page: loc.page, esc: 0, scroll: $('#editor-wrap') ? $('#editor-wrap').scrollTop : 0 };
  show('block', key);
}
function closeBlock() {
  const ed = blockEd; if (!ed) return;
  if (ed.ta && document.activeElement === ed.ta) ed.ta.blur();   // 触发提交
  blockEd = null;
  const loc = find(S, ed.key), page = loc ? loc.page : ed.page;
  if (loc) unfoldTo(ed.key, S.pages[page] || []);
  go(page);
  navCur = loc ? ed.key : null; markCur();
  const node = loc && document.querySelector(`#editor .block[data-key="${ed.key}"] > .row`);
  if (node) node.scrollIntoView({ block: 'center' }); else if ($('#editor-wrap')) $('#editor-wrap').scrollTop = ed.scroll;
}
function commitBlockEd(ta, b, page) {   // 离开输入框时：和 Journal 里离开编辑一样规范化、立刻保存
  if (readOnly || ta.readOnly || ta._t0 === ta.value) return;
  ta._t0 = ta.value; retext(S, b); commitBlock(S, b, today()); touch(true, page);
  if (ta.value !== b.text) ta.value = b.text;   // 规范化可能改写了引用的写法
}
function drawBlockPage(root, key, ix) {
  const loc = find(S, key), wrap = el('div', 'block-page');
  root.appendChild(wrap);
  const back = el('button', 'btn', 'Back to journal'); tip(back, 'Back to the journal', 'Esc Esc'); back.onclick = () => closeBlock();
  if (!loc || loc.b.type !== 'ord' || loc.b.del) {
    wrap.append(el('p', 'muted', 'This record no longer exists.'), back);
    return;
  }
  const b = loc.b, page = loc.page, own = ownerAt(S, key, page), top = el('div', 'block-top'), crumb = el('div', 'crumb block-crumb');
  const day = el('button', 'linkish', page); day.onclick = () => closeBlock(); crumb.appendChild(day);
  if (own !== 'INBOX' && ix.P[own]) { crumb.append(' › '); const p = el('button', 'linkish', projectPath(ix.P, own)); p.onclick = () => show('project', own); crumb.appendChild(p); }
  if (loc.parent && loc.parent.type === 'ord') crumb.append(' › ' + refText(loc.parent).slice(0, 40));
  top.append(crumb, el('span', 'grow'));
  if (b.status) top.appendChild(el('span', 'status ' + b.status, b.status));
  top.appendChild(back); wrap.appendChild(top);
  const why = lockReason(b);
  if (why) wrap.appendChild(el('p', 'block-note', why));
  const ta = el('textarea', 'block-ed'); ta.spellcheck = false; ta.value = b.text; ta._t0 = b.text; ta.readOnly = !!why || readOnly;
  ta.setAttribute('aria-label', 'Record text');
  ta.placeholder = 'The first line is what lists and references show.';
  wrap.appendChild(ta); matchJournalText(ta);
  wrap.appendChild(el('div', 'block-hint', ta.readOnly ? 'Esc Esc to go back' : 'Enter new line · Tab / Shift+Tab indent · [[ @ # (( /date as usual · Esc Esc to go back · saved as you type'));
  if (blockEd) blockEd.ta = ta;
  const changed = () => { b.text = ta.value; grow(ta); touch(false, page); };
  ta.oninput = (e) => { if (ta.readOnly) return; pairBrackets(ta, e); checkRef(ta, e, b); changed(); checkAc(b, ta); checkDate(ta); checkTag(ta); };
  ta.addEventListener('keydown', (e) => { if (codeKeys(ta, e)) return; if (!ta.readOnly && pairKeys(ta, e)) { changed(); checkAc(b, ta); } });
  ta.onkeydown = (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (ac && handleAcKey(e, b, ta)) return;
    if (e.key === 'Escape') {   // 打字时手滑按一次 Esc 不会离开：0.6 秒内连按两次才回 Journal
      e.preventDefault();
      const now = Date.now();
      if (blockEd && now - blockEd.esc < 600) return closeBlock();
      if (blockEd) blockEd.esc = now;
      return toast('Press Esc again to go back to the journal');
    }
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); if (ta.readOnly) return;
      indentLines(ta, e.shiftKey); changed();
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !ta.readOnly) {   // 回车换行时沿用这一行的缩进，写列表方便
      const v = ta.value, a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1, ind = v.slice(a).match(/^ */)[0];
      if (ind) { e.preventDefault(); document.execCommand('insertText', false, '\n' + ind); changed(); }
    }
  };
  ta.onblur = () => commitBlockEd(ta, b, page);
  requestAnimationFrame(() => { grow(ta); if (!ta.isConnected) return; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
}
// 单页的正文和 Journal 里正在编辑的记录一模一样：在 Journal 列表里放一个看不见的“正在编辑的记录”，
// 量出当前主题给它的字体、字号、行距、字距、颜色，照抄到单页的输入框上。主题不用为单页另写规则，以后的新主题也自动适配
const TEXT_PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'lineHeight', 'letterSpacing', 'wordSpacing', 'fontVariantNumeric', 'fontVariantLigatures', 'fontFeatureSettings', 'fontKerning', 'textRendering', 'color'];
function matchJournalText(ta) {
  const list = $('#editor .list') || $('#editor'); if (!list) return;
  const probe = el('div', 'block');
  probe.innerHTML = '<div class="row editing"><div class="body"><textarea tabindex="-1" aria-hidden="true"></textarea></div></div>';
  probe.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;pointer-events:none';
  list.appendChild(probe);
  const cs = getComputedStyle(probe.querySelector('textarea'));
  for (const p of TEXT_PROPS) if (cs[p]) ta.style[p] = cs[p];
  probe.remove();
}
// 选中的几行（或光标所在的一行）整体缩进 / 退回两个空格；用 insertText 做，浏览器自己的撤销仍然管用
function indentLines(ta, out) {
  const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
  const a = v.lastIndexOf('\n', s - 1) + 1, z0 = v.indexOf('\n', e > s && v[e - 1] === '\n' ? e - 1 : e), z = z0 < 0 ? v.length : z0;
  const lines = v.slice(a, z).split('\n');
  let ds = 0, dAll = 0;
  const next = lines.map((l, i) => { const d = out ? -Math.min(2, l.match(/^ */)[0].length) : 2; if (i === 0) ds = d; dAll += d; return d > 0 ? '  ' + l : l.slice(-d); }).join('\n');
  if (!dAll) return;
  ta.setSelectionRange(a, z); document.execCommand('insertText', false, next);
  ta.setSelectionRange(Math.max(a, s + ds), Math.max(a, e + dAll));
}
// 输入框里光标的位置（补全菜单放在光标下面）：用一个同样排版的隐形 div 量出来
function caretBox(ta) {
  const cs = getComputedStyle(ta), m = document.createElement('div');
  for (const p of ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'tabSize', 'wordSpacing']) m.style[p] = cs[p];
  Object.assign(m.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', top: '0', left: '-9999px', borderStyle: 'solid' });
  m.textContent = ta.value.slice(0, ta.selectionStart);
  const mark = document.createElement('span'); mark.textContent = '\u200b'; m.appendChild(mark);
  document.body.appendChild(m);
  const r = ta.getBoundingClientRect(), y = r.top + mark.offsetTop - ta.scrollTop, x = r.left + mark.offsetLeft, lh = parseFloat(cs.lineHeight) || 22;
  m.remove();
  return { left: x, top: y, bottom: y + lh };
}
function drawConceptPage(root, id, st, ix) {
  const c = ix.C[id];
  if (!c) return root.appendChild(empty('This concept no longer exists.'));
  const loc = find(S, c.key), decl = loc && loc.b;
  root.appendChild(el('div', 'crumb', 'Concept'));
  const h1 = el('h1', 'concept-title'), nm = el('span', 'cref decl', c.name); h1.appendChild(nm);
  if (decl) { nm.classList.add('renamable'); nm.title = 'Click to rename'; nm.onclick = (e) => { e.stopPropagation(); editTitle(nm, decl); }; }
  const go2 = el('button', 'mini', 'Open in journal'); go2.onclick = () => go(decl ? decl.page : c.date, c.key);
  h1.appendChild(go2); root.appendChild(h1);
  const meta = el('div', 'concept-meta'); meta.appendChild(el('span', null, `Created ${c.date}`));
  if (ix.P[c.origin]) { const a = el('button', 'link', projectPath(ix.P, c.origin)); a.onclick = () => show('project', c.origin); meta.append(el('span', null, ' in '), a); }
  root.appendChild(meta);
  // 说明：声明下面的子项，按 Journal 里的层级
  const notes = []; const walkN = (list, lv) => { for (const b of list) { if (b.del || b.type === 'raw') { walkN(b.children, lv); continue; } if (b.type === 'ord') notes.push([b, lv]); walkN(b.children, lv + 1); } };
  if (decl) walkN(decl.children, 0);
  root.appendChild(el('h2', null, 'About'));
  if (!notes.length) root.appendChild(empty('Add lines under the concept in the journal to describe it.'));
  for (const [b, lv] of notes) { const r = recLine(b, ix, {}); r.firstChild.remove(); if (lv) { r.classList.add('nest'); r.style.setProperty('--lv', Math.min(lv, 8)); } root.appendChild(r); }
  // 提到它的记录
  const recs = (ix.refs.get(id) || []).map((x) => ix.byId[x]).filter((b) => b && !b.del && b.type === 'ord');
  const pageNew = newest('conceptOrder', true), h2 = el('h2', 'rec-head', `Mentions (${recs.length})`);
  if (recs.length > 1) h2.appendChild(sortBtn('conceptOrder', true));
  root.appendChild(h2);
  if (!recs.length) return root.appendChild(empty('Not mentioned yet. Type [[ in a record and pick this concept.'));
  const where = new Map(); for (const b of recs) { const k = ix.P[b.own] ? b.own : 'INBOX'; where.set(k, (where.get(k) || 0) + 1); }
  if (where.size > 1 || (where.size === 1 && !where.has('INBOX'))) {   // 出现在哪些项目里：按次数从多到少
    const row = el('div', 'concept-where');
    for (const [k, n] of [...where].sort((a, b) => b[1] - a[1])) {
      const chip = el('button', 'cw-chip', `${k === 'INBOX' ? 'Inbox' : projectPath(ix.P, k)} · ${n}`);
      if (k !== 'INBOX') chip.onclick = () => show('project', k); else chip.disabled = true;
      row.appendChild(chip);
    }
    root.appendChild(row);
  }
  recs.sort(pageNew ? byDateDesc : byDateAsc);
  const list = recs.slice(0, 400), tree = treeOrder(list), byDay = pageNew ? byDateDesc : byDateAsc;
  list.sort((a, b) => byDay(a, b) || tree.get(a)[0] - tree.get(b)[0]);
  let day = null;
  for (const b of list) {
    if (b.date !== day) root.appendChild(dayHead(day = b.date));
    const r = recLine(b, ix, { path: true }), lv = tree.get(b)[1]; r.firstChild.remove(); r.classList.add('dayed');
    if (lv) { r.classList.add('nest'); r.style.setProperty('--lv', Math.min(lv, 8)); }
    root.appendChild(r);
  }
  if (recs.length > 400) root.appendChild(empty(`${recs.length - 400} ${pageNew ? 'older' : 'newer'} mentions not shown.`));
}
function taskBtn(hide) {
  const g = el('button', 'icon-btn tasks');
  g.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="3.5" width="4" height="4" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3.6 5.6l.9.9 1.6-1.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.5 5.5h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.5 13.5h15M2.5 17h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/></svg>';
  tip(g, hide ? 'Show todo, wait and done records' : 'Hide todo, wait and done records', 'E'); g.setAttribute('aria-pressed', String(hide));
  g.onclick = () => { cfg.pageEvents = !hide; saveCfg(); drawView(); };
  return g;
}

// ---- 按项目分栏：栏的顺序跟项目树一致（项目、子项目各一栏），栏内保持传入的顺序；Inbox 放最后 ----
function groupBtn(key) {
  const g = el('button', 'icon-btn grp');
  g.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="3" width="5" height="3.4" rx="1" fill="currentColor"/><path d="M6 9h11M6 12.2h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/><rect x="2.5" y="14.6" width="5" height="3.4" rx="1" fill="currentColor"/><path d="M10 4.7h7M10 16.3h7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  tip(g, 'Group by project', 'P'); g.setAttribute('aria-pressed', String(!!cfg[key]));
  g.onclick = () => { cfg[key] = !cfg[key]; saveCfg(); drawView(); };
  return g;
}
const doingFirst = (a) => a.filter((b) => b.status === 'DOING').concat(a.filter((b) => b.status !== 'DOING'));   // 项目页、卡片里的未完成列表：眼下在做的排最前
function drawGroups(root, list, st, ix, opt, pre = '') {   // pre：同一页里有两处分组时（DOING 栏和 TODO 栏）各记各的收起状态
  const groups = new Map(), order = [];
  for (const b of list) { const k = ix.P[b.own] || ix.C[b.own] ? b.own : 'INBOX'; let a = groups.get(k); if (!a) groups.set(k, a = []); a.push(b); }   // 概念的说明归在概念下
  for (const t of st.tops) for (const [id] of subtree(t, st)) if (groups.has(id)) order.push(id);
  for (const k of groups.keys()) if (k !== 'INBOX' && !order.includes(k)) order.push(k);
  if (groups.has('INBOX')) order.push('INBOX');
  for (const k of order) {
    const fk = view + ':' + (viewArg || '') + ':' + pre + k, folded = grpFold.has(fk), h = el('h3', 'group grp-head' + (folded ? ' shut' : '')), items = groups.get(k), f = foldBtn(folded);
    f.setAttribute('aria-expanded', String(!folded));
    h.appendChild(f);
    const lab = el('span', 'grp-label');
    if (k === 'INBOX') lab.appendChild(el('span', null, 'Inbox'));
    else if (ix.C[k]) { const b = el('button', 'pj-name cref decl', ix.C[k].name); b.appendChild(el('span', 'pj-meta', ` (${items.length})`)); b.onclick = () => show('concept', k); lab.appendChild(b); }
    else {   // 上级路径浅色，末级加粗；整段可以换行，条数跟在最后一个字后面
      const parts = projectPath(ix.P, k).split(' / '), b = el('button', 'pj-name');
      if (parts.length > 1) b.appendChild(el('span', 'up', parts.slice(0, -1).join(' / ') + ' / '));
      b.appendChild(document.createTextNode(parts[parts.length - 1]));
      b.appendChild(el('span', 'pj-meta', `(${items.length})`));
      b.onclick = () => show('project', k); lab.appendChild(b);
    }
    if (k === 'INBOX') lab.appendChild(el('span', 'pj-meta', ` (${items.length})`));
    h.appendChild(lab);
    if (k !== 'INBOX') h.appendChild(ix.C[k] ? openBtn('Open concept page', () => show('concept', k), 'in') : openBtn('Open project page', () => show('project', k), 'in'));
    h.onclick = (e) => { if (e.target.closest('.pj-name,.goto')) return; if (folded) grpFold.delete(fk); else grpFold.add(fk); drawView(); };
    root.appendChild(h);
    if (!folded) for (const b of items) root.appendChild(recLine(b, ix, opt(b)));
  }
  return order.map((k) => view + ':' + (viewArg || '') + ':' + pre + k);
}
// 分组状态下的全部收起 / 展开（不分组时没有可收的东西，不显示）
// 项目单页之间前后翻：顺序和 Projects（或 Archive）页上从上到下看到的一致，分支紧跟在它的项目后面
function projectSeq(id) {
  const st = stats(S, today()), rev = newest('projOrder', false);
  let top = id; while (st.N[top] && st.N[top].parent && st.N[st.N[top].parent]) top = st.N[top].parent;
  const archived = !!(st.N[top] && st.N[top].life), out = [];
  const add = (x) => { out.push(x); for (const k of rev ? st.N[x].kids.slice().reverse() : st.N[x].kids) add(k); };
  const tops = st.tops.filter((t) => !!st.N[t].life === archived); if (rev) tops.reverse();
  for (const t of tops) add(t);
  return { out, archived };
}
function stepProject(dir) {
  const { out, archived } = projectSeq(viewArg), i = out.indexOf(viewArg), j = i + dir;
  if (i < 0) return;
  if (j < 0 || j >= out.length) return toast(dir < 0 ? `This is the first ${archived ? 'archived ' : ''}project` : `This is the last ${archived ? 'archived ' : ''}project`);
  show('project', out[j]);
}
// ---- Working 页的人名 / 标签筛选 ----
// 普通点选：同类之间"或"、不同类之间"且"；Shift+点选：必须包含。只在本次打开期间有效
const wf = { open: false, sel: new Map(), more: { '@': false, '#': false } };
// 一条记录带的人名和标签：只扫这几百条未完成记录自己的文字，不去翻整个索引
const tagsOf = (b) => scanText(b).tags;
function wfBtn() {
  const on = wf.sel.size > 0, g = el('button', 'icon-btn wf-btn' + (on ? ' on' : ''));
  g.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 4.5h14l-5.2 6.2v4.6l-3.6 1.7v-6.3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  tip(g, on ? 'Filtering by names and tags' : wf.open ? 'Hide name and tag filter' : 'Filter by names and tags', 'X'); g.setAttribute('aria-pressed', String(wf.open || on));
  g.onclick = () => wfToggle();
  return g;
}
function wfToggle() {
  if (wf.sel.size) { wf.open = true; return toast('Clear the filter first to hide it'); }   // 有筛选时不能收起，免得记录藏了看不出来
  wf.open = !wf.open; drawView();
}
function wfFilter(root, ix, open) {
  if (!wf.open && !wf.sel.size) return () => true;   // 收起时不做任何统计，不拖慢 Working 页
  const has = new Map(), count = new Map();   // 记录 → 它带的人名和标签；人名 / 标签 → 出现次数
  for (const b of open) if (b.id) for (const t of tagsOf(b)) { (has.get(b.id) || has.set(b.id, new Set()).get(b.id)).add(t); count.set(t, (count.get(t) || 0) + 1); }
  for (const k of [...wf.sel.keys()]) if (!count.has(k)) wf.sel.delete(k);   // 已经没有的标签自动取消
  const pass = (b) => {
    if (!wf.sel.size) return true;
    const mine = has.get(b.id) || new Set(), ors = { '@': [], '#': [] };
    for (const [k, mode] of wf.sel) { if (mode === 'and') { if (!mine.has(k)) return false; } else ors[k[0]].push(k); }
    return ['@', '#'].every((c) => !ors[c].length || ors[c].some((k) => mine.has(k)));
  };
  if (!(wf.open || wf.sel.size) || !count.size) return pass;
  const box = el('div', 'wf'), top = 12;
  for (const c of ['@', '#']) {
    const all = [...count].filter(([k]) => k[0] === c).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!all.length) continue;
    const row = el('div', 'wf-row'), shown = wf.more[c] ? all : all.filter(([k], i) => i < top || wf.sel.has(k));
    for (const [k, n] of shown) {
      const mode = wf.sel.get(k), b = el('button', 'wf-chip ' + (c === '@' ? 'p' : 'k') + (mode ? ' ' + mode : ''));
      b.append(el('span', 'wf-name', (mode === 'and' ? '+' : '') + k), el('span', 'wf-n', String(n)));
      b.setAttribute('aria-pressed', String(!!mode)); tip(b, mode === 'and' ? 'Must include · click to remove' : mode ? 'Selected · Shift+click: must include' : 'Click to filter · Shift+click: must include');
      b.onclick = (e) => { if (e.shiftKey) wf.sel.set(k, mode === 'and' ? 'or' : 'and'); else if (mode) wf.sel.delete(k); else wf.sel.set(k, 'or'); navIdx = null; drawView(); };
      row.appendChild(b);
    }
    if (all.length > top) { const m = el('button', 'wf-more', wf.more[c] ? 'Fewer' : `+${all.length - shown.length} more`); m.onclick = () => { wf.more[c] = !wf.more[c]; drawView(); }; if (wf.more[c] || all.length > shown.length) row.appendChild(m); }
    box.appendChild(row);
  }
  if (wf.sel.size) { const x = el('button', 'wf-clear', 'Clear'); x.onclick = () => { wf.sel.clear(); navIdx = null; drawView(); }; box.lastChild.appendChild(x); }
  root.appendChild(box);
  return pass;
}
function workOnly(s) { cfg.workOnly = cfg.workOnly === s ? null : s; saveCfg(); navIdx = null; drawView(); }
function groupFoldBtn(keys) {
  const allFolded = keys.every((k) => grpFold.has(k)), g = el('button', 'icon-btn foldall');
  g.innerHTML = `${foldAllIcon(allFolded)}`;
  tip(g, allFolded ? 'Expand all groups' : 'Collapse all groups', 'Z');
  g.onclick = () => { for (const k of keys) if (allFolded) grpFold.delete(k); else grpFold.add(k); navIdx = null; drawView(); };
  return g;
}

// ---- 设置 ----
function seg(label, key, options) {
  const row = el('div', 'set-row'), g = el('div', 'seg'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
  row.appendChild(el('span', 'set-label', label));
  for (const [val, text] of options) { const b = el('button', null, text); b.setAttribute('aria-pressed', String(cfg[key] === val)); b.onclick = () => { cfg[key] = val; saveCfg(); drawView(); }; g.appendChild(b); }
  row.appendChild(g);
  return row;
}
function designPicker() {
  const row = el('div', 'set-row design-row'), field = el('div', 'design-field');
  row.append(el('span', 'set-label', 'Theme'), field);
  const choices = Object.entries(DESIGNS);
  if (choices.length === 1) {
    field.appendChild(el('span', 'design-note', DESIGNS.original));
  } else {
    const group = el('div', 'seg design-picker'), compact = el('select', 'design-compact');
    group.setAttribute('role', 'group');
    for (const control of [group, compact]) control.setAttribute('aria-label', 'Theme');
    function choose(id, control) {
      const focus = document.activeElement === control;
      cfg.design = id; saveCfg(); drawView();
      if (focus) {
        const target = $('#view [data-choice="' + id + '"]');
        (target.offsetWidth ? target : $('#view .design-compact')).focus({preventScroll: true});
      }
    }
    for (const [id, label] of choices) {
      const b = el('button', 'design-option', label);
      const meta = themePacks.metadata(id);
      if (meta) b.title = meta.name + ' ' + meta.version + ' · ' + meta.author;
      b.dataset.choice = id;
      b.setAttribute('aria-pressed', String(currentDesign() === id));
      b.onclick = () => choose(id, b);
      group.appendChild(b);
      const opt = el('option', null, label);
      opt.value = id;
      compact.appendChild(opt);
    }
    compact.value = currentDesign();
    compact.onchange = () => choose(compact.value, compact);
    if (choices.length > 7 || choices.reduce((n,[,name]) => n + name.length,0) > 56) {
      group.hidden = true;
      compact.style.display = 'block';
    }
    field.append(group, compact);
  }
  themePacks.controls(field);
  return row;
}
function drawSettings(root) {
  root.appendChild(el('h2', null, 'Appearance'));
  root.appendChild(designPicker());
  root.appendChild(seg('Mode', 'theme', [['system', 'System'], ...Object.entries(THEMES)]));
  if (canChoosePalette(currentDesign())) root.appendChild(seg('Palette', 'palette', Object.entries(PALETTES)));
  else {
    const fixed = el('div', 'set-row');
    fixed.append(el('span', 'set-label', 'Palette'), el('span', 'design-note', 'Theme default'));
    root.appendChild(fixed);
  }
  root.appendChild(seg('Color style', 'color', [['full', 'Full'], ['soft', 'Soft'], ['mono', 'Mono']]));
  root.appendChild(el('h2', null, 'Records'));
  root.appendChild(hint(seg('Status label', 'chip', [['date', 'Date'], ['days', 'Days'], ['none', 'None']]), 'What follows TODO, WAIT and DOING: since when, or for how many days'));
  const lr = seg('Long records', 'bodyFold', [['fold', 'Fold'], ['show', 'Show all']]);
  const ln = numField(lr, 'bodylines', bodyLines(), 1, 200, 'first', 'lines', (v) => { cfg.bodyLines = v; }, 10);
  if (cfg.bodyFold === 'show') { ln.disabled = true; ln.parentNode.classList.add('off'); }
  root.appendChild(hint(lr, 'Longer records fold in the journal and in lists. Click “… more lines” to open one.'));
  root.appendChild(el('h2', null, 'Reminders'));
  const sr = el('div', 'set-row'), sl = el('label', 'set-label', 'Stale tasks'); sr.appendChild(sl);
  sl.htmlFor = numField(sr, 'stale', cfg.stale, 1, 365, 'after', 'days', (v) => { cfg.stale = v; }, 7).id;
  root.appendChild(hint(sr, 'TODO, WAIT and DOING unchanged this long are highlighted in Working'));
  const qr = el('div', 'set-row'), ql = el('label', 'set-label', 'Quiet projects'); qr.appendChild(ql);
  ql.htmlFor = numField(qr, 'quiet', cfg.quiet, 1, 365, 'after', 'days', (v) => { cfg.quiet = v; }, 14).id;
  root.appendChild(hint(qr, 'Projects with no new records this long are marked “quiet” on the Projects page'));
  root.appendChild(el('h2', null, 'Workspace'));
  const ws = el('div', 'set-row'), ch = el('button', 'btn', 'Change folder');
  ch.onclick = () => openWorkspace(() => FS.pick());
  ws.append(el('span', 'set-label', 'Folder'), el('span', 'chip', FS.where), ch); root.appendChild(ws);
  const bx = el('div', 'set-row'), ex = el('button', 'btn', 'Export backup');
  ex.onclick = async () => { ex.disabled = true; try { toast('Saved ' + await BK.exportFile() + ' to your downloads'); } catch (e) { toast('Export failed: ' + e.message); } ex.disabled = false; };
  bx.append(el('span', 'set-label', 'Backups'), el('span', 'bk-note', `Daily, latest ${BK.KEEP} kept, in ${BK.where()}`), ex); root.appendChild(bx);
  // 关于：只是说明，不占设置行；版本号仍然看得到
  const about = el('p', 'set-about');
  about.append(el('span', 'set-val', 'Worklog ' + APP_VERSION), ' · ', el('span', 'set-val', 'data format worklog-schema ' + SCHEMA), ' · ', el('span', 'set-val', 'plain text files on this computer, nothing is sent anywhere'), ' · ', el('span', 'set-val', 'MIT License, free to use and modify, no warranty'));
  root.appendChild(about);
}
// 设置行下面的一行灰色说明
function hint(row, text) { row.appendChild(el('div', 'set-hint', text)); return row; }
// 数字输入：前后带单位文字（after [7] days），改完立刻保存；越界的值拉回范围内
function numField(row, id, value, min, max, before, after, set, fallback) {
  const box = el('span', 'set-num'), n = el('input'); n.type = 'number'; n.min = min; n.max = max; n.value = value; n.id = id;
  n.onchange = () => { const v = Math.max(min, Math.min(max, parseInt(n.value, 10) || fallback)); n.value = v; set(v); saveCfg(); };
  box.append(before, n, after); row.appendChild(box);
  return n;
}

function drawView() { drawViewBody(); markCur(); drawCards(); }
function drawViewBody() {
  if (view === 'journal') return;
  const root = $('#view'), ix = index(S), st = stats(S, today()), t = today();
  if (view === 'block' && blockEd && blockEd.ta && blockEd.ta.isConnected && document.activeElement === blockEd.ta) return;   // 正在写的单页不因别处的刷新被重画（光标会丢）
  root.textContent = '';
  if (view === 'block') return drawBlockPage(root, viewArg, ix);
  if (view === 'project') return drawProjectPage(root, viewArg, st, ix);
  if (view === 'concept') return drawConceptPage(root, viewArg, st, ix);
  const h1 = el('h1', null, view === 'tag' ? viewArg : view === 'search' ? `Search: ${viewArg}` : TITLES[view]);
  root.appendChild(h1);
  if (view === 'projects' || view === 'archive') {
    const ids = st.tops.filter((id) => !!st.N[id].life === (view === 'archive'));
    if (newest('projOrder', false)) ids.reverse();   // 排序按钮同时管项目和项目里的记录，方向一致：收起时也有用，展开时不跳动
    if (view === 'projects' && ids.length) {
      const g = el('div', 'seg small'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Lifeline style');
      for (const [val, text] of [['text', 'Text'], ['graph', 'Graph']]) { const b = el('button', null, text); b.setAttribute('aria-pressed', String(cfg.lifeline === val)); b.onclick = () => { cfg.lifeline = val; saveCfg(); drawView(); }; g.appendChild(b); }
      h1.appendChild(g);
      if (cfg.lifeline !== 'graph') h1.appendChild(sortBtn('projOrder', false, 'projects and records'));
      if (cfg.lifeline === 'graph') {
        const openId = cfg.graphOpen === '-' ? null : ids.includes(cfg.graphOpen) ? cfg.graphOpen : ids[0], W = Math.max(440, root.clientWidth - 48);
        for (const id of ids) {
          const node = el('div', 'pj top acc'), isOpen = id === openId;
          node.appendChild(pjHead(id, st, ix, !isOpen, () => { cfg.graphOpen = isOpen ? '-' : id; saveCfg(); drawView(); }, true));
          if (isOpen) node.appendChild(drawGraph(id, st, W));
          root.appendChild(node);
        }
        return;
      }
    }
    if (view === 'archive' && ids.length) h1.appendChild(sortBtn('projOrder', false, 'projects and records'));
    if (ids.length) h1.appendChild(foldAllBtn(ids, st));
    if (!ids.length) root.appendChild(empty(view === 'archive' ? 'No archived projects.' : 'No projects yet. Type [[ in the journal to create one.'));
    for (const id of ids) root.appendChild(drawProject(id, st, ix, true));
  } else if (view === 'working') {
    // 一栏全宽：另一栏收成一条窄竖条，留在原来的位置，写着名字和条数，点它就切过去
    const only = cfg.workOnly === 'TODO' || cfg.workOnly === 'WAIT' ? cfg.workOnly : null, cols = el('div', 'cols' + (only ? ' only-' + only.toLowerCase() : ''));
    h1.append(groupBtn('workGroup'), sortBtn('workOrder', false), wfBtn());
    const pass = wfFilter(root, ix, st.open);
    const keys = new Set(), sorter = byStart(newest('workOrder', false));
    const opt = (b) => { const age = Math.max(0, daysBetween(b.statusDate || b.date, t)); return { path: !cfg.workGroup, age, stale: age >= cfg.stale, short: true }; };
    // DOING：眼下在做的，横贯全宽放在两栏上面；一条都没有时整栏不出现。条数多时分两列排
    const doing = st.open.filter((b) => b.status === 'DOING');
    if (doing.length) {
      const list = doing.filter(pass).sort(sorter), band = el('section', 'doing-band'), h2 = el('h2');
      h2.appendChild(el('span', 'col-title', `DOING (${list.length === doing.length ? list.length : list.length + ' of ' + doing.length})`));
      if (doing.length > 5) h2.appendChild(el('span', 'doing-note', 'that is a lot to do at once'));
      band.appendChild(h2);
      const box = el('div', 'doing-list' + (list.length >= 4 ? ' two' : ''));
      if (!list.length) box.appendChild(empty('Nothing matches the filter.'));
      else if (cfg.workGroup) for (const k of drawGroups(box, list, st, ix, opt, 'doing:')) keys.add(k);
      else for (const b of list) box.appendChild(recLine(b, ix, opt(b)));
      band.appendChild(box); root.appendChild(band);
    }
    for (const s of ['TODO', 'WAIT']) {
      const all = st.open.filter((b) => b.status === s), list = all.filter(pass).sort(sorter), key = s[0], name = s === 'TODO' ? 'TODO' : 'WAIT';
      const count = list.length === all.length ? `${list.length}` : `${list.length} of ${all.length}`;
      if (only && only !== s) {
        const rail = el('button', 'rail'); rail.append(el('span', 'rail-name', name), el('span', 'rail-n', String(list.length)));
        tip(rail, `Show ${name} full width`, key); rail.onclick = () => workOnly(s);
        cols.appendChild(rail); continue;
      }
      const col = el('section', 'col');
      const hb = el('button', 'col-head', `${s} (${count})`), h2 = el('h2'); h2.appendChild(hb);
      tip(hb, only ? 'Back to two columns' : `Show ${name} full width`, key); hb.onclick = () => workOnly(s);
      col.appendChild(h2);
      if (!list.length) col.appendChild(empty(all.length ? 'Nothing matches the filter.' : 'Nothing here.'));
      else if (cfg.workGroup) for (const k of drawGroups(col, list, st, ix, opt)) keys.add(k);
      else for (const b of list) col.appendChild(recLine(b, ix, opt(b)));
      cols.appendChild(col);
    }
    root.appendChild(cols);
    if (keys.size) h1.appendChild(groupFoldBtn([...keys]));
  } else if (view === 'inbox') { h1.appendChild(sortBtn('inboxOrder', true)); listInto(root, st.inbox.slice().sort(newest('inboxOrder', true) ? byDateDesc : byDateAsc), ix, {}); }
  else if (view === 'tag') {
    const tag = viewArg, nm = el('span', 'renamable', tag.slice(1));
    root.insertBefore(el('div', 'crumb', tag[0] === '@' ? 'People' : 'Tag'), h1);
    nm.title = 'Click to rename'; nm.onclick = (e) => { e.stopPropagation(); editTag(nm, tag); }; const w = el('span', null, tag[0]); w.appendChild(nm); h1.textContent = ''; h1.appendChild(w);   // 符号和名字包在一起，不吃标题里的间距
    const list = recordsByTag(S, viewArg).filter((b) => !b.del).sort(newest('tagOrder', true) ? byDateDesc : byDateAsc);
    h1.append(el('span', 'pj-count', `(${list.length})`), groupBtn('tagGroup'), sortBtn('tagOrder', true));
    if (!cfg.tagGroup || !list.length) return listInto(root, list, ix, { path: true });
    h1.appendChild(groupFoldBtn(drawGroups(root, list, st, ix, () => ({}))));
  }
  else if (view === 'search') {
    const q = viewArg.toLowerCase(), hits = [];
    const md = /\*\*|~~|__|\]\(/;   // 带格式的记录再按去掉符号后的文字比一次：搜 "big deal" 也能找到 "**big** deal"
    eachBlock(S, (b) => { if (b.type !== 'raw' && b.type !== 'head' && !b.del && (b.text.toLowerCase().includes(q) || (md.test(b.text) && mdPlain(b.text).toLowerCase().includes(q)))) hits.push(b); });
    listInto(root, hits.sort(byDateDesc), ix, { path: true });
  } else if (view === 'issues') {
    root.appendChild(el('h2', null, `Issues (${S.diags.length})`));
    if (!S.diags.length) root.appendChild(empty('No issues.'));
    for (const d of S.diags) {
      const b = el('button', 'issue ' + d.level);
      b.append(el('span', 'lvl', d.level === 'warn' ? 'warn' : d.level === 'block' ? 'block' : 'error'), el('span', 'rec-date', d.date), el('span', null, d.msg + (d.line ? ` (line ${d.line})` : '')));
      b.onclick = () => go(d.date, d.key); root.appendChild(b);
    }
    const dels = []; eachBlock(S, (b) => { if (b.del) dels.push(b); });
    root.appendChild(el('h2', null, `Deleted records (${dels.length})`));
    if (!dels.length) root.appendChild(empty('None.'));
    for (const b of dels) root.appendChild(recLine(b, ix, { path: true, action: readOnly ? null : ['Restore', () => { b.del = null; bump(S); touch(true, b.page); drawView(); }] }));
    drawBackups(root);
    root.appendChild(el('h2', null, 'Workspace'));
    const row = el('div', 'set-row'), re = el('button', 'btn', 'Rescan workspace');
    re.onclick = () => openWorkspace(() => true, () => { show('issues'); toast('Workspace rescanned'); });
    row.append(el('span', 'chip', loadInfo), re); root.appendChild(row);
  } else if (view === 'settings') drawSettings(root);
}

// ---- 页面级键盘导航 ----
// 焦点可以停在记录和项目标题上；Journal 里每个块都是一站
const HEADS = '#view .pj-head, #view .grp-head';
function navItems() { return [...document.querySelectorAll(view === 'journal' ? '#editor .row' : '#view .rec, ' + HEADS)]; }
function setCur(node) {
  for (const x of document.querySelectorAll('.cur')) x.classList.remove('cur');
  if (node) { node.classList.add('cur'); node.scrollIntoView({ block: 'nearest' }); }
}
function markCur() {   // 重画之后把焦点标回去
  const n = view === 'journal' ? navCur && document.querySelector(`#editor .block[data-key="${navCur}"] > .row`) : navIdx != null && navItems()[navIdx];
  if (n) n.classList.add('cur');
}
// 按"在哪儿用"分组，每组只写本组的事，不再在说明里加括号注明页面；两栏按高度自动平衡
const KEYS = [
  ['Move around', [['J  ↓', 'Next item'], ['K  ↑', 'Previous item'], ['Shift+J/K', 'Next · previous heading'], ['g g', 'First item'], ['Shift+G', 'Last item'], ['Shift+M', 'Middle of the screen'], ['Enter', 'Edit · fold heading'], ['N', 'Doing now (DOING) · back to TODO'], ['Esc', 'Leave editing · unselect']]],
  ['Go to', [...NAV.map(([, label], i) => [`${i + 1}  Ctrl+Shift+${label[0]}`, label]), ['/', 'Search'], ['?', 'This help']]],
  ['Journal', [['H  L  ←  →', 'Previous · next day'], ['Shift+H/L', 'Skip to days with records'], ['T', 'Today'], ['D', 'Pick a date'], ['Z', 'Collapse · expand all'], ['Y', 'Copy as text'], ['O', 'Open the record as a page (or click its dot)'], ['Alt+Shift+↑↓ J/K', 'Move record (or drag its dot)']]],
  ['Lists and projects', [['O', 'Open in journal · project page'], ['R', 'Show references (↩)'], ['S', 'Reverse time order'], ['P', 'Group by project'], ['Z', 'Collapse · expand all'], ['E', 'Project page: events only'], ['Y', 'Project page: copy the timeline'], ['H  L', 'Project page: previous · next'], ['T  W', 'Working: widen one column'], ['X', 'Working: filter by names and tags (Shift+click a tag: must include)']]],
  ['Side cards and more', [['Shift+click', 'Open a link on the side'], ['Shift+O', 'Open the selection on the side'], ['Shift+F', 'Hide · show side cards'], ['Shift+Z', 'Collapse · expand all side cards'], ['F', 'Collapse · expand left sidebar'], ['Cmd+Z', 'Undo (Ctrl+Z on Windows)'], ['Cmd+Shift+Z', 'Redo']]],
  ['While editing', [['Cmd+Enter', 'Cycle TODO → WAIT → DOING → DONE'], ['Shift+Enter', 'Continuation line'], ['Esc Esc', 'Record page: back to the journal'], ['Tab  Shift+Tab', 'Indent · outdent'], ['[[  【【', 'Projects and concepts'], ['[["', 'Concepts only'], ['@  #', 'Suggest names and tags'], ['((', 'Reference another record'], ['`', 'Inline code'], ['/date', 'Insert a date']]]
];
function toggleHelp() {
  const d = $('#help');
  if (d.open) return d.close();
  d.textContent = '';
  const x = el('button', 'mini', 'Esc'); x.onclick = () => d.close();
  const top = el('div', 'help-top'); top.append(el('strong', null, 'Keyboard shortcuts'), x); d.appendChild(top);
  const grid = el('div', 'help-grid');
  for (const [title, rows] of KEYS) {
    const sec = el('section'); sec.appendChild(el('h2', null, title));
    for (const [k, what] of rows) {   // 两个空格分开的是几种可选的按法，各画成一个键帽
      const r = el('div', 'help-row'), keys = el('span', 'keys');
      for (const part of k.split('  ')) keys.appendChild(el('kbd', null, part));
      r.append(keys, el('span', 'what', what)); sec.appendChild(r);
    }
    grid.appendChild(sec);
  }
  d.appendChild(grid);
  d.showModal();
}
let lastG = 0;   // gg：两次 g 的间隔在 600 ms 内才算
function navKey(e) {
  if (dp || blp) return;   // 日期选择器或引用列表开着时，键盘归它
  if (e.altKey) {   // 选中状态下 Alt+Shift+↑↓ / J/K 移动记录（编辑状态由编辑框自己处理）
    const dir = moveDir(e), a = document.activeElement;
    if (dir && view === 'journal' && !(a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT'))) {
      const row = $('#editor .row.cur'), key = row && row.parentNode.dataset.key;
      if (key) { e.preventDefault(); if (moveBlock(key, dir)) { navCur = key; render(); } }
    }
    return;
  }
  if (openingWorkspace || $('#app').hidden || e.metaKey || e.altKey || e.isComposing) return;
  const L = e.code && e.code.startsWith('Key') ? e.code[3] : (e.key || '').length === 1 ? e.key.toUpperCase() : '';
  // 侧栏跳转：Ctrl+Shift+首字母，在任何地方都有效（包括编辑中）
  if (e.ctrlKey && e.shiftKey) {
    const hit = L && NAV.find(([, label]) => label[0] === L);
    if (!hit) return;
    e.preventDefault(); e.stopPropagation();
    if ($('#help').open) $('#help').close();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    return void show(hit[0]);
  }
  const a = document.activeElement, tag = a && a.tagName, from = e.target && e.target.tagName;
  if ([tag, from].some((x) => x === 'TEXTAREA' || x === 'INPUT' || x === 'SELECT')) return;   // 编辑框里按的键不归这里管
  if ($('#help').open) { if (e.key === '?') { e.preventDefault(); toggleHelp(); } return; }
  if (e.key === '?') { e.preventDefault(); return toggleHelp(); }
  if (e.key === '/' && !e.ctrlKey) {   // 搜索框；侧栏折叠着就先展开
    e.preventDefault();
    if (cfg.nav === 'narrow') { cfg.nav = 'wide'; saveCfg(); drawNav(); }
    $('#q').focus(); $('#q').select(); return;
  }
  if (L !== 'G' && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) lastG = 0;   // 中间按了别的键，gg 就不算
  const down = L === 'J' || e.key === 'ArrowDown', up = L === 'K' || e.key === 'ArrowUp';
  const items = navItems(), i = items.findIndex((x) => x.classList.contains('cur')), cur = items[i];
  const move = (n) => {
    e.preventDefault();
    if (a && a.blur && a !== document.body) a.blur();   // 否则回车会触发刚才点过的按钮
    if (n < 0 || n >= items.length) return;
    navIdx = n; if (view === 'journal') navCur = items[n].parentNode.dataset.key;
    setCur(items[n]);
  };
  if (/^[1-7]$/.test(e.key) && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); return void show(NAV[e.key - 1][0]); }   // 数字键：侧栏第几项
  if (e.ctrlKey || e.shiftKey && (L === 'J' || L === 'K')) {   // Ctrl+J/K 或 Shift+J/K：跳到下一个、上一个项目标题
    if (!down && !up || e.key.startsWith('Arrow')) return;
    const isHead = (x) => (view === 'journal' ? x.matches('.decl,.concept-origin') : !x.classList.contains('rec'));
    let n = i;
    do { n += down ? 1 : -1; } while (n >= 0 && n < items.length && !isHead(items[n]));
    return move(n);
  }
  if (down || up) { if (items.length) move(i < 0 ? 0 : Math.max(0, Math.min(items.length - 1, i + (down ? 1 : -1)))); return; }
  // vim 的习惯：g g 第一项，Shift+G 最后一项，Shift+M 当前屏幕中间的那一项
  if (L === 'G' && !e.ctrlKey) {
    e.preventDefault();
    const box = $(view === 'journal' ? '#editor-wrap' : '#view');   // 连页面标题一起滚到最顶 / 最底，而不只是让那一项露出来
    if (e.shiftKey) { lastG = 0; if (items.length) { move(items.length - 1); box.scrollTop = box.scrollHeight; } return; }
    if (Date.now() - lastG < 600) { lastG = 0; if (items.length) { move(0); box.scrollTop = 0; } } else lastG = Date.now();
    return;
  }
  if (L === 'M' && e.shiftKey && !e.ctrlKey) {
    e.preventDefault();
    const box = $(view === 'journal' ? '#editor-wrap' : '#view').getBoundingClientRect(), mid = box.top + box.height / 2;
    let best = -1, dist = Infinity;
    items.forEach((x, n) => { const r = x.getBoundingClientRect(); if (r.bottom < box.top || r.top > box.bottom) return; const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); if (d < dist) { dist = d; best = n; } });
    return move(best);
  }
  if (L === 'D' && view === 'journal' && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); return void $('#title').click(); }
  if (L === 'F' && !e.ctrlKey && e.shiftKey) { e.preventDefault(); return void toggleCards(); }   // Shift+F：右侧卡片栏
  if (L === 'F' && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); return void $('#nav-toggle').click(); }
  if (L === 'S' && view !== 'journal') { const g = $('#view .icon-btn.sort'); if (g) { e.preventDefault(); g.click(); } return; }
  if (L === 'Z' && !e.ctrlKey && e.shiftKey) { const g = $('#cards-fold'); if (!$('#cards').hidden) { e.preventDefault(); g.click(); } return; }   // Shift+Z：侧栏卡片全部收起 / 展开
  if (L === 'Z' && !e.ctrlKey && !e.shiftKey) { const g = view === 'journal' ? $('#jfold') : $('#view .icon-btn.foldall'); if (g && !g.hidden) { e.preventDefault(); g.click(); } return; }
  if (view === 'project' && !e.ctrlKey && !e.shiftKey && (L === 'H' || L === 'L' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {   // 项目单页：H / ← 上一个项目，L / → 下一个
    e.preventDefault(); return void stepProject(L === 'H' || e.key === 'ArrowLeft' ? -1 : 1);
  }
  if (view === 'journal' && !e.ctrlKey && (L === 'H' || L === 'L' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {   // 翻日：H / ← 前一天，L / → 后一天；加 Shift 跳到有记录的日子
    e.preventDefault(); const dir = L === 'H' || e.key === 'ArrowLeft' ? -1 : 1;
    return void (e.shiftKey ? jumpDay(dir) : stepDay(dir));
  }
  if (L === 'Y' && view === 'journal' && !e.ctrlKey) { e.preventDefault(); return void copyJournal(e.shiftKey); }
  if (L === 'Y' && view === 'project' && !e.ctrlKey) { e.preventDefault(); return void copyProject(viewArg, e.shiftKey, $('#view .icon-btn.copy')); }   // 项目页：复制时间线（Shift+Y：Roam 格式）   // Shift+Y：Roam 格式（隐藏功能，只在快捷键上）
  if (L === 'X' && view === 'working' && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); return void wfToggle(); }
  if ((L === 'T' || L === 'W') && view === 'working' && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); return void workOnly(L === 'T' ? 'TODO' : 'WAIT'); }
  if (L === 'T' && view === 'journal' && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); return void $('#today').click(); }
  if (L === 'E' && !e.ctrlKey && !e.shiftKey && view === 'project') { const g = $('#view .icon-btn.tasks'); if (g) { e.preventDefault(); g.click(); } return; }
  if (L === 'P' && !e.ctrlKey && !e.shiftKey && view !== 'journal') { const g = $('#view .icon-btn.grp'); if (g) { e.preventDefault(); g.click(); } return; }
  if (e.key === 'Escape' && view === 'block' && blockEd) {   // 单页里焦点不在输入框时，同样连按两次 Esc 回 Journal
    e.preventDefault(); const now = Date.now(); if (now - blockEd.esc < 600) return closeBlock(); blockEd.esc = now; return toast('Press Esc again to go back to the journal');
  }
  if (e.key === 'Escape') { if (cur) { navIdx = null; navCur = null; setCur(null); } return; }
  if (!cur || tag === 'BUTTON' && e.key === 'Enter') return;
  if (e.key === 'Enter') {
    e.preventDefault();
    if (view === 'journal') focusBlock(cur.parentNode.dataset.key);
    else if (cur.classList.contains('rec')) { if (cur.classList.contains('editable')) cur.click(); else if (cur._b) { const why = lockReason(cur._b); if (why) toast(why); } }
    else if (cur.classList.contains('foldable') || cur.classList.contains('grp-head')) cur.click();
  } else if (L === 'R' && !e.ctrlKey && !e.shiftKey) {   // 打开引用了这条记录的记录列表
    const b = cur.querySelector(':scope > .bl');
    if (b) { e.preventDefault(); e.stopImmediatePropagation(); b.click(); }   // 同一次按键不再交给引用列表的处理，否则刚打开就被关上
  } else if (L === 'N' && !e.ctrlKey && !e.shiftKey) {   // N：选中的记录挑出来做（→ DOING），再按放回收集箱（→ TODO）
    const b = view === 'journal' ? (find(S, cur.parentNode.dataset.key) || {}).b : cur._b;
    if (!b || b.type !== 'ord') return;
    e.preventDefault();
    const why = lockReason(b); if (why) return void toast(why);
    toggleDoing(S, b.key, today()); touch(true, b.page);
    if (view === 'journal') { navCur = b.key; render(); return; }
    drawNav(); drawView();   // 在 Working 页上它会挪到 DOING 栏或 TODO 栏：重画后焦点跟着它走
    const items = navItems(), i = items.findIndex((n) => n._b === b);
    navIdx = i >= 0 ? i : null; if (i >= 0) setCur(items[i]);
  } else if (L === 'O' && e.shiftKey) {   // Shift+O：在右边打开
    e.preventDefault();
    if (view === 'journal') { const b = find(S, cur.parentNode.dataset.key); if (b && b.b.type === 'head' && b.b.proj) openCard('pj', b.b.proj); else if (b && (b.b.type === 'proj' || b.b.type === 'branch') && b.b.id) openCard('pj', b.b.id); else if (b && b.b.own && b.b.own !== 'INBOX') openCard('pj', b.b.own); }
    else if (cur._b) openCard('day', cur._b.page, cur._b.id);
    else { const n = cur.querySelector('.pj-name'); if (n && n.dataset.pj) openCard('pj', n.dataset.pj); }
  } else if (L === 'O' && view === 'journal' && !e.ctrlKey) {   // O：把选中的记录单独打开成一页
    const hit = find(S, cur.parentNode.dataset.key);
    if (hit && hit.b.type === 'ord' && !hit.b.del) { e.preventDefault(); openBlock(hit.b.key); }
  } else if (L === 'O' && view !== 'journal') {
    e.preventDefault();
    const b = cur.querySelector('.goto') || cur.querySelector('.pj-name');
    if (b) b.click();
  }
}
window.addEventListener('keydown', navKey, true);

// ---- 日期选择器：Journal 标题上用来跳到某一天；编辑时输入 /date 用来插入日期文字 ----
// 只是选日期，不创建任何文件；有记录的日子下面带一个小点
let dp = null;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
function closeDate() { if (!dp) return; dp = null; $('#dp').hidden = true; }
function openDate(anchor, sel, onPick, owner) {
  dp = { anchor, cur: validDate(sel) ? sel : today(), onPick, owner };
  drawDate();
}
function drawDate() {
  const box = $('#dp'), c = parseYmd(dp.cur), y = c.getFullYear(), m = c.getMonth(), t = today();
  box.textContent = '';
  const head = el('div', 'dp-head'), prev = tip(el('button', 'dp-nav', '‹'), 'Previous month', 'PageUp'), next = tip(el('button', 'dp-nav', '›'), 'Next month', 'PageDown');
  prev.onclick = () => shiftDate(0, -1); next.onclick = () => shiftDate(0, 1);
  head.append(prev, el('span', 'dp-title', `${MONTHS[m]} ${y}`), next); box.appendChild(head);
  const grid = el('div', 'dp-grid');
  for (const w of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) grid.appendChild(el('span', 'dp-week', w));
  const first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7;   // 一周从周一开始
  for (let i = 0; i < 42; i++) {
    const d = new Date(y, m, 1 - lead + i), s = ymd(d), b = el('button', 'dp-day' + (d.getMonth() !== m ? ' out' : '') + (s === t ? ' today' : '') + (s === dp.cur ? ' on' : '') + (S.pages[s] && S.pages[s].some(hasContent) ? ' has' : ''), String(d.getDate()));
    b.onclick = () => pickDate(s);
    grid.appendChild(b);
  }
  box.appendChild(grid);
  const foot = el('div', 'dp-foot'), now = el('button', 'mini', 'Today'); now.onclick = () => pickDate(t);
  foot.append(now, el('span', 'dp-hint', 'arrows · Enter · Esc')); box.appendChild(foot);
  box.hidden = false;
  const r = dp.anchor.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  box.style.top = (r.bottom + h + 8 > innerHeight && r.top - h - 6 > 0 ? r.top - h - 6 : r.bottom + 6) + 'px';
}
function shiftDate(days, months) {
  const d = parseYmd(dp.cur);
  if (months) { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + months); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
  else d.setDate(d.getDate() + days);
  dp.cur = ymd(d); drawDate();
}
function pickDate(s) { const f = dp.onPick; closeDate(); f(s); }
// 输入 /date（前面是行首或空白）时在光标所在的输入框下弹出；选中后用 2025-11-23 这样的文字替换掉 /date
function checkDate(ta) {
  const p = ta.selectionStart, hit = p === ta.selectionEnd && /(^|\s)\/date$/.test(ta.value.slice(0, p)) && !inCode(ta.value.slice(0, p));   // 代码里的 /date 只是文字
  if (!hit) { if (dp && dp.owner === ta) closeDate(); return; }
  openDate(ta, today(), (s) => {
    const q = ta.selectionStart, v = ta.value;
    if (v.slice(q - 5, q) !== '/date') return;
    ta.value = v.slice(0, q - 5) + s + v.slice(q); ta.setSelectionRange(q - 5 + s.length, q - 5 + s.length);
    ta.dispatchEvent(new Event('input'));
  }, ta);
}
window.addEventListener('keydown', (e) => {
  if (!dp || e.isComposing) return;
  const k = e.key, step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [-7, 0], ArrowDown: [7, 0], PageUp: [0, -1], PageDown: [0, 1] }[k];
  if (step) { e.preventDefault(); e.stopPropagation(); return shiftDate(step[0], step[1]); }
  if (k === 'Enter') { e.preventDefault(); e.stopPropagation(); return pickDate(dp.cur); }
  if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); return closeDate(); }
  if (!dp.owner && !['Shift', 'Control', 'Alt', 'Meta'].includes(k)) { e.preventDefault(); e.stopPropagation(); }   // 从标题打开时不让别的快捷键穿透
}, true);
document.addEventListener('mousedown', (e) => {
  if (!dp) return;
  if (e.target.closest('#dp')) return void e.preventDefault();   // 点选择器不抢走输入框的焦点
  if (!e.target.closest('#title')) closeDate();
}, true);
document.addEventListener('focusout', (e) => { if (dp && dp.owner === e.target) closeDate(); });

// ---- @人名 / #类型 自动补全：@ 或 # 后打出第一个字符，就列出已有的名字，避免同一个人写成几种拼法 ----
// 只补全，不限制：列表里没有的名字照样可以写，算作新名字
let tagAc = null;
const BARE_TAG = /^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*$/;   // 和内核 TAG_RE 的不带括号写法一致
const tagText = (sig, name) => sig + (BARE_TAG.test(name) ? name : `{${name}}`);   // 写进文件的样子
function closeTag() { if (!tagAc) return; tagAc = null; $('#tac').hidden = true; }
function checkTag(ta) {
  const p = ta.selectionStart, upto = ta.value.slice(0, p);
  // 行首或非字母数字之后的 @ / #，后面至少一个字符；@{… 是带空格名字的写法，括号闭合前都算在查询里
  const m = p === ta.selectionEnd && !inCode(upto) && upto.match(/(?<![A-Za-z0-9\\])([@#])(?:\{([^}`\n]*)|([^\s@#{}\[\]()`]+))$/);
  const q = m && (m[2] != null ? m[2] : m[3]);
  if (!m || !q || !q.trim()) return closeTag();
  const sig = m[1], nq = q.toLowerCase(), hits = [];
  for (const [tag, ids] of index(S).tags) {
    if (tag[0] !== sig) continue;
    const name = tag.slice(1), n = name.toLowerCase();
    // 先比整体前缀，再比名字里每个词的前缀（Wei 能找到 Li Wei），最后是任意位置
    const rank = n === nq ? 0 : n.startsWith(nq) ? 1 : n.split(/[\s._-]+/).some((w) => w.startsWith(nq)) ? 2 : n.includes(nq) ? 3 : -1;
    if (rank >= 0) hits.push({ name, rank, count: new Set(ids).size });
  }
  hits.sort((a, b) => a.rank - b.rank || b.count - a.count || a.name.localeCompare(b.name));
  // 已经一字不差地写对、又没有别的候选时，不弹菜单，免得拦住回车
  if (!hits.length || (hits.length === 1 && m[2] == null && hits[0].name === q)) return closeTag();
  tagAc = { ta, start: p - m[0].length, sig, items: hits.slice(0, 8), sel: 0 };
  drawTag();
}
function drawTag() {
  const { ta, items, sel, sig } = tagAc;
  drawMenu($('#tac'), ta, items.map((it) => ({ title: sig + it.name, sub: String(it.count), tip: `${it.count} ${it.count === 1 ? 'record' : 'records'}` })), sel, (i) => { tagAc.sel = i; applyTag(); });
}
function applyTag() {
  const { ta, start, sig, items, sel } = tagAc, it = items[sel], p = ta.selectionStart, v = ta.value;
  closeTag();
  const next = v[p], ins = tagText(sig, it.name) + (next && /\s/.test(next) ? '' : ' ');   // 后面不是空白就补一个空格，接着打字；行尾多出的空格保存时会去掉
  ta.value = v.slice(0, start) + ins + v.slice(p);
  ta.setSelectionRange(start + ins.length, start + ins.length);
  ta.dispatchEvent(new Event('input'));
}
window.addEventListener('keydown', (e) => {
  if (!tagAc || e.isComposing || e.target !== tagAc.ta) return;
  const k = e.key, n = tagAc.items.length;
  if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); tagAc.sel = (tagAc.sel + (k === 'ArrowDown' ? 1 : n - 1)) % n; return drawTag(); }
  if ((k === 'Enter' || k === 'Tab') && !e.shiftKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); return applyTag(); }
  if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); return closeTag(); }   // 只关菜单，不退出编辑
}, true);
document.addEventListener('focusout', (e) => { if (tagAc && tagAc.ta === e.target) closeTag(); });

// ---- block 引用：输入 (( 自动补上 ))，在中间打字搜索全部记录，选中后插入 ((ID)) ----
// 空格分隔的几个词都要出现，顺序不限、不区分大小写；最近的在前；排除正在编辑的这一条
let refAc = null, refList = null;
const shortDate = (d) => (d.slice(0, 4) === today().slice(0, 4) ? d.slice(5) : d);
function closeRef() { if (!refAc) return; refAc = null; $('#rac').hidden = true; }
function refCandidates() {   // 小写的正文缓存起来，数据没变就不重算
  if (refList && refList.ver === S.ver) return refList.items;
  const items = [];
  eachBlock(S, (b) => { if (b.type === 'ord' && !b.del && hasContent(b)) items.push({ b, low: b.text.toLowerCase() }); });
  items.sort((x, y) => (x.b.date < y.b.date ? 1 : x.b.date > y.b.date ? -1 : 0));
  refList = { ver: S.ver, items };
  return items;
}
function checkRef(ta, e, self) {
  let p = ta.selectionStart, v = ta.value;
  // 刚打出第二个 ( 时补上 ))，光标留在中间
  if (inCode(v.slice(0, p))) return closeRef();   // 代码里的 (( 不是引用
  if (e && e.inputType === 'insertText' && e.data === '(' && !e.isComposing && p === ta.selectionEnd && v.slice(p - 2, p) === '((' && v[p - 3] !== '(' && v.slice(p, p + 2) !== '))') {
    ta.value = v = v.slice(0, p) + '))' + v.slice(p); ta.setSelectionRange(p, p);
  }
  const m = p === ta.selectionEnd && v.slice(0, p).match(/\(\(([^()`\n]*)$/);   // 查询里不能跨过反引号：`((` 后面接着写，不能把代码里的 (( 当成引用
  if (!m || new RegExp(`^${ID_RE}$`).test(m[1])) return closeRef();   // 已经是写好的引用
  const terms = m[1].toLowerCase().split(/\s+/).filter(Boolean), hits = [];
  for (const it of refCandidates()) {
    if (it.b === self || (terms.length && !terms.every((w) => it.low.includes(w)))) continue;
    hits.push(it.b);
    if (hits.length === 8) break;
  }
  refAc = { ta, start: p - m[0].length, items: hits, sel: 0, terms, self };
  drawRef();
}
function hl(text, terms) {   // 匹配到的词加粗
  let html = esc(text);
  for (const w of terms) html = html.replace(new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (x) => `<b>${x}</b>`);
  return html;
}
function drawRef() {
  const { ta, items, sel, terms } = refAc;
  if (!items.length) return drawMenu($('#rac'), ta, [{ title: terms.length ? 'No matching records' : 'No records yet', create: false }], -1, () => {}), $('#rac').classList.add('none');
  $('#rac').classList.remove('none');
  drawMenu($('#rac'), ta, items.map((b) => ({ lead: shortDate(b.date), html: hl(refText(b), terms), sub: refWhere(b), tip: `${b.date} · ${refWhere(b)}\n${b.text}` })), sel, (i) => { refAc.sel = i; applyRef(); });
  const head = el('div', 'ac-head', terms.length ? 'Insert a reference' : 'Recent records'); $('#rac').prepend(head);
}
function applyRef() {
  const { ta, start, items, sel } = refAc, b = items[sel];
  closeRef();
  if (!b) return;
  if (!b.id) {   // 还没保存过的记录当场给它一个 ID（它所在的日期从页面里找，索引里的 page 可能还没更新）
    const loc = find(S, b.key);
    if (loc) { ensureIds(S, today(), loc.page); bump(S); touch(true, loc.page); }
    if (!b.id) return toast('Could not reference that record');
  }
  const p = ta.selectionStart, v = ta.value, end = v.slice(p, p + 2) === '))' ? p + 2 : p, ins = `((${b.id}))`;
  ta.value = v.slice(0, start) + ins + v.slice(end);
  ta.setSelectionRange(start + ins.length, start + ins.length);
  ta.dispatchEvent(new Event('input'));
}
window.addEventListener('keydown', (e) => {
  const ta = e.target;
  if (e.isComposing || !ta || ta.tagName !== 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (refAc && refAc.ta === ta) {
    const k = e.key, n = refAc.items.length;
    if ((k === 'ArrowDown' || k === 'ArrowUp') && n) { e.preventDefault(); e.stopPropagation(); refAc.sel = (refAc.sel + (k === 'ArrowDown' ? 1 : n - 1)) % n; return drawRef(); }
    if ((k === 'Enter' || k === 'Tab') && !e.shiftKey && n) { e.preventDefault(); e.stopPropagation(); return applyRef(); }
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); return closeRef(); }   // 只关菜单，不退出编辑
  }
  const p = ta.selectionStart, v = ta.value;
  if (p !== ta.selectionEnd) return;
  // 在 ((…)) 里手敲 ) 时只是越过已有的 )；刚输入 (( 就退格时连同补上的 )) 一起删
  if (e.key === ')' && v[p] === ')' && /\(\([^()\n]*\)?$/.test(v.slice(0, p))) { e.preventDefault(); e.stopPropagation(); ta.setSelectionRange(p + 1, p + 1); ta.dispatchEvent(new Event('input')); }
  else if (e.key === 'Backspace' && v.slice(p - 2, p) === '((' && v.slice(p, p + 2) === '))') { e.preventDefault(); e.stopPropagation(); ta.value = v.slice(0, p - 1) + v.slice(p + 2); ta.setSelectionRange(p - 1, p - 1); ta.dispatchEvent(new Event('input')); }
}, true);
document.addEventListener('focusout', (e) => { if (refAc && refAc.ta === e.target) closeRef(); });

// ---- 反向链接：被引用的记录行尾显示 "↩ N"，点开列出引用它的记录，点哪条跳到哪条 ----
let blp = null;
function closeBacklinks() { if (!blp) return; blp = null; $('#blp').hidden = true; }
function backlinkBtn(b, list) {
  const x = tip(el('button', 'bl', `↩ ${list.length}`), `Referenced by ${list.length} ${list.length === 1 ? 'record' : 'records'}`, 'R');
  x.onmousedown = (e) => e.preventDefault();
  x.onclick = (e) => { e.stopPropagation(); if (blp && blp.anchor === x) return closeBacklinks(); openBacklinks(x, b, list); };
  return x;
}
function openBacklinks(anchor, b, list) {
  const items = list.slice().sort((x, y) => (x.date < y.date ? 1 : -1));
  blp = { anchor, items, sel: 0 };
  drawBacklinks(b);
}
function drawBacklinks(b) {
  const { anchor, items, sel } = blp, self = new RegExp(`\\(\\(${b.id}\\)\\)`, 'g');
  drawMenu($('#blp'), anchor, items.map((r) => {
    const own = r.text.split('\n')[0].replace(self, '').replace(/^[\s\-–—>→:：,，.。;；]+/, '').trim();   // 去掉对本条的引用和紧跟的连接符，只看对方自己写了什么
    return { lead: shortDate(r.date), title: refText({ text: own || '…' }), sub: refWhere(r), tip: `${r.date} · ${refWhere(r)}` };
  }), sel, (i) => { const r = blp.items[i]; closeBacklinks(); go(r.page, r.key); });
  $('#blp').prepend(el('div', 'ac-head', 'Referenced by'));
  const r = anchor.getBoundingClientRect(), box = $('#blp');   // 右对齐到按钮
  box.style.left = Math.max(8, Math.min(r.right - box.offsetWidth, innerWidth - box.offsetWidth - 8)) + 'px';
  blp.b = b;
}
window.addEventListener('keydown', (e) => {
  if (!blp) return;
  const k = e.key, n = blp.items.length;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === 'r' || k === 'R') { e.preventDefault(); e.stopPropagation(); return closeBacklinks(); }   // 再按一次 R 关闭
  if (k === 'j' || k === 'J' || k === 'k' || k === 'K') { e.preventDefault(); e.stopPropagation(); blp.sel = (blp.sel + (/j/i.test(k) ? 1 : n - 1)) % n; return drawBacklinks(blp.b); }
  if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); blp.sel = (blp.sel + (k === 'ArrowDown' ? 1 : n - 1)) % n; return drawBacklinks(blp.b); }
  if (k === 'Enter') { e.preventDefault(); e.stopPropagation(); const r = blp.items[blp.sel]; closeBacklinks(); return go(r.page, r.key); }
  if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); return closeBacklinks(); }
}, true);
document.addEventListener('mousedown', (e) => { if (blp && !e.target.closest('#blp') && e.target !== blp.anchor) closeBacklinks(); }, true);

// 退出编辑后，同一页上的引文和被引用记录行尾的 ↩ N 立刻更新，不必重画整页
function refreshBacklinks() {
  if (view !== 'journal') return;
  const ix = index(S), byKey = new Map(); walk(S.pages[cur] || [], (x) => byKey.set(x.key, x));   // 只在当前页里找，不用每块都翻遍全部文件
  for (const node of document.querySelectorAll('#editor .block')) {
    const row = node.firstElementChild, b = byKey.get(node.dataset.key);
    if (!row || !b || row.classList.contains('editing')) continue;
    const view = row.querySelector('.view');
    if (view && view.querySelector('.qref')) fillView(view, b, ix);   // 引文跟着原记录的最新文字走
    const list = b.id && b.type === 'ord' && !b.del ? (ix.brefs.get(b.id) || []).filter((x) => !x.del) : [], old = row.querySelector(':scope > .bl');
    if (!list.length) { if (old) old.remove(); continue; }
    const btn = backlinkBtn(b, list);
    if (old) old.replaceWith(btn); else row.insertBefore(btn, row.querySelector(':scope > .mini.del'));
  }
}
