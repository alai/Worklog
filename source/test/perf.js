// 性能基准：在 5 万条记录上量常用操作的耗时（毫秒）。由 test/perf.sh 生成数据并运行
(async function () { const R = {}; try {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
  const T = (name, fn, n = 1) => { try { const t0 = performance.now(); for (let i = 0; i < n; i++) fn(i); R[name] = +((performance.now() - t0) / n).toFixed(2); } catch (e) { R[name] = 'n/a'; } };
  const t0 = performance.now();
  for (const k in window.__F) __ext(k, window.__F[k]);
  document.dispatchEvent(new Event('DOMContentLoaded'));
  for (let i = 0; i < 400 && !q('#stats').textContent; i++) await sleep(25);
  R.startup_ms = Math.round(performance.now() - t0); R.stats_bar = q('#stats').textContent;
  const has = (f) => typeof window[f] === 'function' || (() => { try { return typeof eval(f) === 'function'; } catch (e) { return false; } })();
  const days = Object.keys(S.pages).filter((d) => S.pages[d].length > 6).sort(); const day = days[days.length - 5];
  await go(day); await sleep(50);
  T('index_rebuild', () => { bump(S); index(S); }, 5);
  T('index_plus_stats_rebuild', () => { bump(S); stats(S, today()); }, 5);
  T('journal_render', () => render(), 20);
  T('journal_render_after_bump', () => { bump(S); render(); }, 5);
  T('drawNav', () => drawNav(), 20);
  // 打字：在一条记录里连续输入
  let b = null; const wk = (l) => { for (const x of l) { if (!b && x.type === 'ord' && x.text && !x.status) b = x; wk(x.children); } }; wk(S.pages[day]); render(b.key, 0); const ta = document.activeElement;
  T('keystroke_input', (i) => { ta.value = ta.value + 'x'; ta.setSelectionRange(ta.value.length, ta.value.length); ta.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'x' })); }, 50);
  T('keystroke_input_@tag', (i) => { ta.value = ta.value + (i === 0 ? ' @M' : 'a'); ta.setSelectionRange(ta.value.length, ta.value.length); ta.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'a' })); }, 10);
  T('keystroke_input_((ref', (i) => { ta.value = ta.value + (i === 0 ? ' ((' : 'e'); ta.setSelectionRange(ta.value.length - (i === 0 ? 0 : 0), ta.value.length); ta.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: i === 0 ? '(' : 'e' })); }, 10);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  T('blur_commit', () => { ta.blur(); }, 1);
  await sleep(50);
  { render(b.key, 0); const t2 = document.activeElement; T('blur_no_change', () => t2.blur(), 1); }
  await sleep(30);
  { render(b.key, 0); let t3 = document.activeElement; const t0 = performance.now(); for (let i = 0; i < 5; i++) { t3 = document.activeElement; t3.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); } R.enter_new_block = +((performance.now() - t0) / 5).toFixed(2); document.activeElement.blur(); }
  await sleep(30);
  await sleep(50);
  // 键盘导航、移动、折叠、复制、翻日
  const kb = (key, o = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, bubbles: true, cancelable: true }, o)));
  T('nav_J', () => kb('j'), 20);
  T('move_alt_shift_J', () => kb('Ô', { code: 'KeyJ', altKey: true, shiftKey: true }), 5);
  T('fold_all_Z', () => kb('z'), 4);
  T('export_text', () => exportJournal(false), 5);
  T('export_roam', () => exportJournal(true), 5);
  T('jumpDay_scan', () => { const d = Object.keys(S.pages).filter((x) => x < cur && S.pages[x].some(hasContent)).sort(); }, 5);
  // 各视图
  const V = async (name, fn) => { try { const t = performance.now(); fn(); R[name] = +(performance.now() - t).toFixed(1); } catch (e) { R[name] = 'n/a'; } await sleep(30); };
  cfg.fold = {}; cfg.lifeline = 'text';
  await V('view_projects_text_expanded', () => show('projects'));
  for (const id of stats(S, today()).tops) cfg.fold[id] = 1;
  await V('view_projects_text_folded', () => show('projects'));
  cfg.lifeline = 'graph'; await V('view_projects_graph', () => show('projects')); cfg.lifeline = 'text';
  const pid = stats(S, today()).tops[0];
  cfg.pageEvents = false; await V('view_project_page', () => show('project', pid));
  await V('view_working', () => show('working'));
  cfg.workGroup = true; await V('view_working_grouped', () => show('working')); cfg.workGroup = false;
  await V('view_tag_@Mandy', () => show('tag', '@Mandy'));
  cfg.tagGroup = true; await V('view_tag_@Mandy_grouped', () => show('tag', '@Mandy')); cfg.tagGroup = false;
  await V('view_tag_#meeting', () => show('tag', '#meeting'));
  await V('view_search_review', () => show('search', 'review'));
  await V('view_inbox', () => show('inbox'));
  await V('view_archive', () => show('archive'));
  R.dom_nodes_last_view = document.getElementsByTagName('*').length;
  show('tag', '@Mandy'); R.tag_mandy_rows = qa('#view .rec').length;
  show('projects'); R.projects_rows = qa('#view .rec').length;

  // ---- 0.46 新加的功能（旧版本没有的函数记作 n/a）----
  {
    const pid2 = stats(S, today()).tops[0];
    cfg.pageEvents = false; await V('view_project_page_again', () => show('project', pid2));
    const pdecl = index(S).byId[pid2] && find(S, index(S).byId[pid2].key).b;
    if (typeof editTitle === 'function' && pdecl) {
      const old = pdecl.text;
      await V('title_rename_project', () => { pdecl.text = old + ' X'; commitBlock(S, pdecl, today()); bump(S); touch(true, pdecl.page); drawView(); });
      pdecl.text = old; commitBlock(S, pdecl, today()); bump(S); touch(true, pdecl.page); await sleep(50);
    } else R.title_rename_project = 'n/a';
    R.mandy_records = recordsByTag(S, '@Mandy').length;
    if (typeof renameTag === 'function') {
      let r; const t = performance.now(); r = renameTag(S, '@Mandy', 'Mandy Lee'); for (const d of r.pages) dirty.add(d); index(S); R.tag_rename_core_ms = +(performance.now() - t).toFixed(1); R.tag_rename_pages = r.pages.length;
      const t2 = performance.now(); histNote('rename'); for (const d of r.pages) histMark(d); histCommit(); R.tag_rename_history_ms = +(performance.now() - t2).toFixed(1);
      await V('tag_rename_view', () => { viewArg = '@Mandy Lee'; drawView(); });
      const t3 = performance.now(); await flush(); R.tag_rename_save_ms = Math.round(performance.now() - t3);
      const t4 = performance.now(); undoStep(false); R.tag_rename_undo_ms = +(performance.now() - t4).toFixed(1); await flush(); await sleep(50);
      R.mandy_after_undo = recordsByTag(S, '@Mandy').length;
    } else for (const k of ['tag_rename_core_ms', 'tag_rename_view', 'tag_rename_undo_ms']) R[k] = 'n/a';
    if (typeof createConcept === 'function') {
      // 300 个概念，约 1 万条记录各带一个概念引用
      const cday = days[days.length - 3], ids = [];
      for (let i = 0; i < 300; i++) ids.push(createConcept(S, cday, 'Concept number ' + i).id);
      let n = 0; eachBlock(S, (x) => { if (x.type === 'ord' && x.id && n < 10000 && (n++ % 1 === 0)) x.text += ` [["Concept number ${n % 300}"|${ids[n % 300]}]]`; });
      bump(S); R.concept_refs = n;
      T('index_rebuild_with_concepts', () => { bump(S); index(S); }, 5);
      await go(day); await sleep(30);
      T('journal_render_with_concepts', () => render(), 20);
      await V('view_concept_page_33_mentions', () => show('concept', ids[7]));
      R.concept_page_rows = qa('#view .rec').length;
      await V('view_project_page_with_concepts', () => show('project', pid2));
      await go(day); await sleep(30);
      let bb = null; const wk2 = (l) => { for (const x of l) { if (!bb && x.type === 'ord' && x.text && !x.status) bb = x; wk2(x.children); } }; wk2(S.pages[day]); render(bb.key, 0); const ta2 = document.activeElement;
      T('keystroke_concept_menu', (i) => { ta2.value = ta2.value + (i === 0 ? ' [["Con' : 'c'); ta2.setSelectionRange(ta2.value.length, ta2.value.length); ta2.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'c' })); }, 30);
      R.concept_menu_items = qa('#ac .ac-item').length;
      T('keystroke_concept_menu_warm', (i) => { ta2.value = ta2.value + 'c'; ta2.setSelectionRange(ta2.value.length, ta2.value.length); ta2.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'c' })); }, 30);
      T('checkAc_only', () => checkAc(bb, ta2), 30);
      ta2.value = bb.text + ' [["Concept number 1'; ta2.setSelectionRange(ta2.value.length, ta2.value.length);
      T('keystroke_concept_menu_many_hits', () => { ta2.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '1' })); }, 30);
      R.concept_menu_items_many = qa('#ac .ac-item').length;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ta2.value = bb.text; 
    } else for (const k of ['index_rebuild_with_concepts', 'journal_render_with_concepts', 'view_concept_page_33_mentions', 'keystroke_concept_menu']) R[k] = 'n/a';
  }
  // ---- 0.47 新加的：长记录、记录单页、项目时间线复制、设置页；以及每次存设置都会跑的 applyTheme ----
  {
    // F：动作本身 + 到下一帧画出来（样式、排版、绘制都算进去），更接近手感
    const F = async (name, fn) => { try { const t = performance.now(); fn(); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); R[name] = +(performance.now() - t).toFixed(1); } catch (e) { R[name] = 'n/a'; } await sleep(30); };
    T('saveCfg', () => saveCfg(), 20);
    T('applyTheme', () => applyTheme(), 20);
    { const v = q('#nav') || document.body, ev = new PointerEvent('pointermove', { clientX: 400, clientY: 300, bubbles: true, pointerType: 'mouse' }); T('pointermove_handlers', () => v.dispatchEvent(ev), 500); }
    await go(day); await sleep(30);
    await F('frame_journal_day', () => render());
    // 这一天前 20 条记录各加 40 行正文
    const L = []; const wl = (l) => { for (const x of l) { if (L.length < 20 && x.type === 'ord' && x.text) L.push([x, x.text]); wl(x.children); } }; wl(S.pages[day]);
    for (const [x] of L) x.text += '\n' + Array.from({ length: 40 }, (_, i) => `line ${i} of a long note with @Mandy and #meeting`).join('\n');
    bump(S);
    T('journal_render_20_long_records', () => render(), 10);
    await F('frame_journal_20_long_records', () => render());
    if (has('openBlock')) {
      await F('frame_record_page_open', () => openBlock(L[0][0].key));
      const ed = q('.block-ed'); ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length);
      T('record_page_keystroke_41_lines', () => { ed.value += 'x'; ed.setSelectionRange(ed.value.length, ed.value.length); ed.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'x' })); }, 30);
      await F('frame_record_page_keystroke', () => { ed.value += 'y'; ed.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'y' })); });
      await F('frame_record_page_close', () => closeBlock());
    } else for (const k of ['frame_record_page_open', 'record_page_keystroke_41_lines', 'frame_record_page_keystroke', 'frame_record_page_close']) R[k] = 'n/a';
    for (const [x, t] of L) x.text = t; bump(S); render(); await sleep(30);
    const st2 = stats(S, today()), ix2 = index(S); let big = null, bn = 0;
    for (const k of st2.tops) { const n = subtree(k, st2).reduce((a, [id]) => a + (ix2.byProj.get(id) || []).length, 0); if (n > bn) { bn = n; big = k; } }
    R.biggest_project_records = bn;
    await F('frame_project_page_biggest', () => show('project', big));
    if (has('exportProject')) T('export_project_timeline_biggest', () => exportProject(big, false), 3); else R.export_project_timeline_biggest = 'n/a';
    await F('frame_settings', () => show('settings'));
    await go(day); await sleep(30);
  }
} catch (e) { R.ERROR = String(e && e.stack || e); }
const out = document.createElement('pre'); out.id = R.ERROR ? 'ERR' : 'SMOKE'; out.textContent = Object.entries(R).map(([k, v]) => k.padEnd(30) + ' ' + v).join('\n'); document.body.appendChild(out);
})();
