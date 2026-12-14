// ---- 右侧卡片栏：别的页面的只读镜像，对照着写 ----
// Shift+点击日期、项目、@人名、#标签、块引用（或选中后 Shift+O）在右边打开一张卡片；新的在上，已开过的移到最上；最多 8 张
// 打开时盖住标题行右侧的文件名、复制和 Source；» 收起（卡片保留），收起后右上角留一个带数量的小按钮叫回来
const CARD_MAX = 8, CARD_ROWS = 40;
const cardList = () => (Array.isArray(cfg.cards) ? cfg.cards : (cfg.cards = []));
function openCard(t, a, hl) {
  const L = cardList(), i = L.findIndex((c) => c.t === t && c.a === a), c = i >= 0 ? L.splice(i, 1)[0] : { t, a };
  c.shut = false; c.hl = hl || null; L.unshift(c);
  if (L.length > CARD_MAX) L.length = CARD_MAX;
  cfg.cardsHidden = false; saveCfg(); drawCards(true);
}
function closeCard(c) { const L = cardList(), i = L.indexOf(c); if (i >= 0) L.splice(i, 1); if (!L.length) cfg.cardsHidden = false; saveCfg(); drawCards(); }
function toggleCards(show) {
  if (!cardList().length) return toast('No cards yet. Shift+click a date, project, name or tag to open one on the side');
  cfg.cardsHidden = show == null ? !cfg.cardsHidden : !show; saveCfg(); drawCards();
}
function cardTitle(c, ix) {
  if (c.t === 'day') { const [y, m, d] = c.a.split('-').map(Number); return [`${c.a} ${WEEK[new Date(y, m - 1, d).getDay()]}`, 'Journal']; }
  if (c.t === 'pj') return [ix.P[c.a] ? projectPath(ix.P, c.a) : 'Missing project', ix.P[c.a] && ix.P[c.a].type === 'branch' ? 'Branch' : 'Project'];
  return [c.a.replace(/[{}]/g, ''), c.a[0] === '@' ? 'Person' : 'Tag'];
}
function openMain(c) { if (c.t === 'day') go(c.a); else if (c.t === 'pj') show('project', c.a); else show('tag', c.a); }
function drawCards(top) {
  const L = cardList(), open = L.length > 0 && !cfg.cardsHidden, box = $('#cards'), pill = $('#cards-show');
  $('#app').classList.toggle('cards-open', open);
  pill.hidden = !(L.length && cfg.cardsHidden); $('#cards-n').textContent = L.length;
  box.hidden = !open;
  if (!open) { $('#cards-list').textContent = ''; return; }   // 收起时不留旧的卡片
  const all = L.every((c) => c.shut), g = $('#cards-fold');   // 全部收起 / 全部展开：和 Journal、Projects 标题旁的按钮一样
  g.innerHTML = foldAllIcon(all); tip(g, all ? 'Expand all cards' : 'Collapse all cards', 'Shift+Z');
  g.onclick = () => { for (const c of L) c.shut = !all; saveCfg(); drawCards(); };
  const list = $('#cards-list'), y = top ? 0 : list.scrollTop, ix = index(S), st = stats(S, today());
  list.textContent = '';
  for (const c of L) {
    const card = el('section', 'card' + (c.shut ? ' shut' : '')), head = el('div', 'card-head'), [title, kind] = cardTitle(c, ix);
    const fold = el('button', 'card-fold'); fold.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5L7.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    tip(fold, c.shut ? 'Expand card' : 'Collapse card'); fold.onclick = () => { c.shut = !c.shut; saveCfg(); drawCards(); };
    const name = el('button', 'card-title', title); tip(name, `Open in the main area`); name.onclick = () => openMain(c);
    const x = el('button', 'card-x', '×'); tip(x, 'Close card'); x.onclick = () => closeCard(c);
    head.append(fold, el('span', 'card-kind', kind), name, x); card.appendChild(head);
    if (!c.shut) card.appendChild(cardBody(c, ix, st));
    list.appendChild(card);
  }
  list.scrollTop = y;
}
function cardMore(c, n) { const m = el('button', 'card-more', `${n} more · open in the main area`); m.onclick = () => openMain(c); return m; }
function cardBody(c, ix, st) {
  const body = el('div', 'card-body');
  if (c.t === 'day') {
    let n = 0, more = 0;
    const walkDay = (list, depth) => {
      for (const b of list) {
        if (b.type === 'raw' || b.del || (b.type === 'ord' && !hasContent(b) && !b.children.length)) continue;
        if (n >= CARD_ROWS * 3) { more++; continue; }
        n++;
        const row = el('div', 'cb-row' + (b.type === 'head' || b.type === 'proj' || b.type === 'branch' ? ' head' : '') + (c.hl && b.id === c.hl ? ' hl' : ''));
        row.style.paddingLeft = (depth * 18 + 4) + 'px';
        if (b.status) row.appendChild(el('span', 'status ' + b.status, b.status));
        const t = el('span', 'cb-text');
        if (b.type === 'head') t.innerHTML = b.proj && ix.P[b.proj] ? `<span class="ref" data-pj="${b.proj}">${esc(projectPath(ix.P, b.proj))}</span>` : esc(b.label || '');
        else if (b.type === 'proj' || b.type === 'branch') t.innerHTML = `<span class="ref" data-pj="${b.id}">${esc(b.id && ix.P[b.id] ? projectPath(ix.P, b.id) : b.text)}</span> <span class="cb-note">${b.type === 'proj' ? 'project created' : 'branch created'}</span>`;
        else if (b.type === 'concept') fillView(t, b, ix);
        else t.innerHTML = b.text.split('\n').map((l) => richLine(l, ix.P, ix.byId)).join('<br>');
        row.appendChild(t);
        row.onclick = (e) => { if (!jump(e)) go(c.a, b.key); };
        body.appendChild(row);
        walkDay(b.children, depth + 1);
      }
    };
    walkDay(S.pages[c.a] || [], 0);
    if (!n) body.appendChild(empty('Nothing written on this day.'));
    if (more) body.appendChild(cardMore(c, more));
    const men = (ix.days.get(c.a) || []).filter((b) => !b.del && b.page && b.page !== c.a).sort((a, b) => (a.page < b.page ? 1 : -1));
    if (men.length) {
      body.appendChild(el('div', 'card-sub', `Mentioned on other days (${men.length})`));
      for (const b of men.slice(0, CARD_ROWS)) body.appendChild(recLine(b, ix, { jumpOnly: true, dateOf: b.page, short: true }));
    }
    return body;
  }
  let recs;
  if (c.t === 'pj') {
    const p = st.N[c.a]; if (!p) { body.appendChild(empty('This project no longer exists.')); return body; }
    body.appendChild(el('div', 'card-meta', `${p.status} · (${p.days}) days · ${p.subDoing ? `(${p.subDoing}) doing · ` : ''}(${p.subTodo}) todos · (${p.subWait}) waiting`));
    recs = []; for (const [k] of subtree(c.a, st)) for (const b of ix.byProj.get(k) || []) if (!b.del) recs.push(b);
    const open = doingFirst(recs.filter(isOpen).sort(byStart(true)));
    if (open.length) { body.appendChild(el('div', 'card-sub', `Open (${open.length})`)); for (const b of open.slice(0, CARD_ROWS)) body.appendChild(recLine(b, ix, { jumpOnly: true, path: b.own !== c.a, short: true })); }
    body.appendChild(el('div', 'card-sub', `Recent records (${recs.length})`));
  } else {
    recs = recordsByTag(S, c.a).filter((b) => !b.del);
  }
  recs = recs.slice().sort(byDateDesc);
  if (!recs.length) body.appendChild(empty('No records yet.'));
  for (const b of recs.slice(0, CARD_ROWS)) body.appendChild(recLine(b, ix, { jumpOnly: true, path: c.t !== 'pj' || b.own !== c.a, short: true }));
  if (recs.length > CARD_ROWS) body.appendChild(cardMore(c, recs.length - CARD_ROWS));
  return body;
}
// Shift+点击：在右边打开，不离开当前页面
function cardTarget(e) {
  const t = e.target;
  if (t.closest('a.url')) return null;   // 网址的 Shift+点击交给浏览器
  const d = t.closest('[data-day]'); if (d) return ['day', d.dataset.day];
  const r = t.closest('[data-rec]'); if (r) { const b = index(S).byId[r.dataset.rec]; return b ? ['day', b.page, b.id] : null; }
  const p = t.closest('[data-pj]'); if (p && index(S).P[p.dataset.pj]) return ['pj', p.dataset.pj];
  const g = t.closest('.person,.kind'); if (g) return ['tag', g.textContent.replace(/[{}]/g, '')];
  if (t.closest('#title')) return ['day', cur];
  const rec = t.closest('.rec'); if (rec && rec._b && rec._b.page) return ['day', rec._b.page, rec._b.id];   // 列表里的一条记录：打开它所在的那一天
  return null;
}
document.addEventListener('mousedown', (e) => { if (e.shiftKey && !e.metaKey && !e.ctrlKey && cardTarget(e)) e.preventDefault(); }, true);   // 不让 Shift 扩展文字选区
document.addEventListener('click', (e) => {
  if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
  const hit = cardTarget(e); if (!hit) return;
  e.preventDefault(); e.stopPropagation(); openCard(...hit);
}, true);
