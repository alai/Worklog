const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'), out = path.join(root, 'dist/checks');
fs.mkdirSync(out, { recursive: true });
const mock = fs.readFileSync(path.join(root, 'test/mock.js'), 'utf8');
const smoke = fs.readFileSync(path.join(root, 'test/smoke.js'), 'utf8');
const { isDeepStrictEqual } = require('node:util');
const variants = ['original', 'standard'];
const results = [];
function normalize(text) {
  return text.replace(/read \d+ ms · parse \d+ ms/g, 'read N ms · parse N ms')
    .replace(/gz bytes=\d+/g, 'gz bytes=N')
    .replace(/\b\d{2}:\d{2}:\d{2}\b/g, 'HH:MM:SS');
}
(async () => {
  const browser = await chromium.launch(require('./browser').launchOptions());
  try {
    for (const variant of variants) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Taipei', offline: true, acceptDownloads: true });
      const page = await context.newPage(), errors = [], requests = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
      await page.clock.setFixedTime(new Date('2026-12-08T00:20:00+08:00'));
      await page.addInitScript({ content: mock + `
        // Hold only the app's automatic boot; the existing smoke script dispatches it after seeding files.
        const originalAdd = document.addEventListener.bind(document);
        document.addEventListener = function(type, fn, opts) {
          return originalAdd(type, type === 'DOMContentLoaded' ? function(e) { if (!e.isTrusted) return fn.call(this,e); } : fn, opts);
        };
        let seed = 123456789;
        const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
        Math.random = () => rnd() / 4294967296;
        crypto.getRandomValues = a => { for(let i=0;i<a.length;i++) a[i]=rnd() >>> 16; return a; };
      ` });
      const file = path.join(root, 'dist', variant === 'original' ? 'worklog.html' : 'worklog.min.html');
      await page.goto(pathToFileURL(file).href);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      await page.evaluate(s => { new Function(s)(); }, smoke);
      await page.waitForSelector('#SMOKE,#ERR', { timeout: 90000 });
      const log = await page.locator('#SMOKE,#ERR').allTextContents();
      fs.writeFileSync(path.join(out, `${variant}.smoke.log`), log.join('\n'));
      assert.equal(errors.length, 0, errors.join('\n'));
      assert(!/ERROR |JSERR| WRONG/.test(log.join('\n')), log.join('\n').slice(-2500));
      // The legacy smoke suite logs many booleans; assert critical outcomes explicitly.
      const joined = log.join('\n');
      for (const expected of [
        'same id=true file back=true',
        'round-trip with tricky content=true',
        'backup keep 14: total=14',
        'writes while held=0',
        'restored files identical to backup=true',
        'file has local edit: false',
        'after keep mine: local=true',
        'empty day writes: 0 file exists: false'
      ]) assert(joined.includes(expected), `${variant}: missing ${expected}`);
      // Additional assertions on the actual generated bundle.
      const focused = await page.evaluate(code => new Function('return (' + code + ')();')(), (async () => {
        const checks = []; const check = (ok, label) => { if (!ok) throw new Error(label); checks.push(label); };
        const pairs = [["2034-01-01.md", "中文 😀\n--- 2034-01-02.md 5\nabcde\n"], ["2034-01-02.md", ""]];
        check(JSON.stringify(BK.parse(await BK.gunzip(await BK.gzip(BK.bundle(pairs)))).files) === JSON.stringify(pairs), "Unicode/emoji/delimiter/empty backup round-trip");
        let rejected = false; try { BK.parse("wrong magic"); } catch(e) { rejected = true; }
        check(rejected, "invalid backup magic rejected");
        const d = "2033-01-02";
        const s1 = newState(); loadPage(s1,d,"- [[PJ/测试😀]] Project created.\n  - [TODO] A @Mandy #x\n    | line 2\n- literal `#tag @Name`\n",d); settle(s1,d); ensureIds(s1,d,d);
        const serialized = serializePage(s1,d), s2 = newState(); loadPage(s2,d,serialized,d); settle(s2,d);
        check(serializePage(s2,d) === serialized, "Markdown serialization byte-stable round-trip");
        await FS.write(d,serialized); check(await FS.read(d) === serialized, "FS write/read exact text");
        check(!await FS.changed(d), "own write metadata synchronized");
        __ext(d + ".md",serialized + "\n"); check(await FS.changed(d), "external edit detected");
        await FS.read(d); check(!await FS.changed(d), "read refreshes metadata");
        await start(); await go(d); await saving;
        H.undo.length=0; H.redo.length=0;
        const before = serializePage(S,d); H.shadow.set(d,before);
        const block = S.pages[d][0].children[0]; const bid = block.id;
        histNote("regression edit"); block.text += " edited"; bump(S); dirty.add(d); histMark(d); histCommit(); await flush();
        const after = await FS.read(d); check(after !== before, "edit persisted");
        undoStep(false); await flush(); check(await FS.read(d) === before, "undo restores exact file bytes");
        undoStep(true); await flush(); check(await FS.read(d) === after, "redo restores exact file bytes");
        check(index(S).byId[bid].id === bid, "undo/redo preserves record ID");
        const snap = await BK.current(); const blob = await BK.gzip(BK.bundle(snap));
        const copy = await BK.browserCopy(); check(!!(copy && copy.blob), "IndexedDB backup copy readable");
        await FS.write(d,after.replace(" edited"," corrupted")); await start();
        await FS.write("2035-01-01","- 2035-01-01 unrelated ((ABCDEFGHI0)) ^pj(INBOX)\n");
        await BK.restore({blob,label:"isolated regression"}); await saving;
        check(snap.every(([n,text]) => __store.get(n)?.text === text), "restore matches every backed-up file");
        check(__store.has("2035-01-01.md"), "restore retains unrelated file");
        const safety = (await BK.list()).find(b => b.name.includes("before-restore"));
        check(!!safety, "pre-restore safety backup created");
        const prior = BK.parse(await BK.gunzip(await safety.handle.getFile())).files;
        check(prior.some(([n,t]) => n === d + ".md" && t.includes(" corrupted")), "safety backup contains pre-restore content");
        const save = JSON.stringify(cfg); saveCfg(); check(localStorage.getItem("worklog-cfg") === save, "configuration JSON keys and values unchanged");
        return {checks,serialized,after};
      }).toString());
      assert.equal(requests.length, 0, 'Unexpected external requests');
      // Test the live picker and ensure it never rewrites the journal or discards the chosen palette.
      // The source distribution can also run without the optional theme files.
      const themeDir = process.env.WORKLOG_TEST_THEMES;
      const packs = themeDir ? fs.readdirSync(themeDir).filter(name => name.endsWith('.worklog-theme'))
        .map(name => [name,{text:fs.readFileSync(path.join(themeDir,name),'utf8')}]) : [];
      await page.evaluate(async files => {
        const saved = {design: cfg.design, palette: cfg.palette, theme: cfg.theme, color: cfg.color};
        const before = serializePage(S, cur);
        show('settings');
        await themePacks.refresh();
        if (currentDesign() !== 'original' || document.querySelector('.design-picker') || !document.querySelector('#addon-toggle'))
          throw new Error('Unexpected theme controls with no add-ons');
        if (!files.length) return;
        window.__subs.set('themes', new Map(files));
        await themePacks.refresh();
        if (Object.keys(DESIGNS).length !== files.length + 1) throw new Error('Missing signed themes');
        cfg.palette = 'solarized';
        for (const id of Object.keys(DESIGNS)) {
          document.querySelector('[data-choice="' + id + '"]').click();
          const root = document.documentElement;
          const palette = canChoosePalette(id) ? 'solarized' : undefined;
          if (root.dataset.design !== id || root.dataset.palette !== palette || cfg.palette !== 'solarized')
            throw new Error('Theme selection or palette restoration failed: ' + id);
          const group = document.querySelector('.design-picker.seg');
          const chosen = group.querySelector('[aria-pressed=true]');
          if (chosen.dataset.choice !== id || document.querySelector('.design-compact').value !== id)
            throw new Error('Theme controls out of sync: ' + id);
          if (group.offsetWidth && group.scrollWidth > group.clientWidth + 1)
            throw new Error('Theme controls clipped: ' + id);
        }
        if (serializePage(S, cur) !== before) throw new Error('Theme switch altered Markdown');
        Object.assign(cfg, saved); saveCfg();
      }, packs);
      // CSS/DOM snapshots across themes and views, compared below against the original.
      const snapshots = await page.evaluate(code => new Function('return (' + code + ')();')(), (async () => {
        const all=[];
        for (const design of Object.keys(DESIGNS)) for (const theme of ["light","dark"])
        for (const palette of (canChoosePalette(design) ? Object.keys(PALETTES) : ['default'])) {
          cfg.design = design;
          cfg.theme=theme; cfg.palette=palette; applyTheme();
          // Check the real CSS cascade after each theme/palette switch, including
          // resolving color-mix() in the compressed bundle. Respect OS overrides.
          if (CSS.supports('scrollbar-color','red transparent') &&
              matchMedia('(forced-colors:none) and (prefers-contrast:no-preference)').matches) {
            const rootStyle = getComputedStyle(document.documentElement);
            for (const [id,zone] of [['view','page'],['editor-wrap','page'],['nav','nav'],['side','soft'],['cards-list','soft'],['ac','panel'],['help','panel']]) {
              const box = document.getElementById(id);
              const actual = () => getComputedStyle(box).scrollbarColor;
              const expected = suffix => rootStyle.getPropertyValue('--sb-'+zone+suffix).trim().replace(/,\s*/g,', ')+' rgba(0, 0, 0, 0)';
              const prior = box.classList.contains('scroll-edge');
              try {
                box.classList.remove('scroll-edge');
                if (actual() !== expected('')) throw Error('Resting scrollbar: '+[design,theme,palette,id,actual()].join('/'));
                box.classList.add('scroll-edge');
                if (actual() !== expected('-active')) throw Error('Active scrollbar: '+[design,theme,palette,id,actual()].join('/'));
              } finally { box.classList.toggle('scroll-edge',prior); }
            }
          }
          for(const v of ["journal","settings","working","projects"]) {
            await show(v);
            // A .rec using content-visibility:auto can temporarily occupy only its
            // intrinsic height. A fixed delay can still catch that placeholder.
            const selector = 'body,#nav,#journal,#view,#editor .row,.btn,.status';
            const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
            const rect = e => {
              const {x,y,width,height} = e.getBoundingClientRect();
              return [x,y,width,height];
            };
            const label = [design,theme,palette,v].join('/');
            const deadline = performance.now() + 5000;
            let last = '', stable = 0, els;
            while (stable < 3) {
              await frame();
              if (performance.now() > deadline) throw Error('Layout did not settle: ' + label);
              if (v === 'settings' && document.querySelector('#addon-refresh[aria-busy=true]')) continue;
              const rows = v === 'journal' ? [] : [...document.querySelectorAll('#view .rec')];
              // Flush descendant layout before checking fonts and measuring parent rows.
              for (const e of document.querySelectorAll('#view *')) e.getBoundingClientRect();
              await document.fonts.ready;
              const skipped = rows.some(row => {
                const r = row.getBoundingClientRect();
                return r.height && r.top < innerHeight && r.bottom > 0 &&
                  row.firstElementChild?.checkVisibility?.({contentVisibilityAuto:true}) === false;
              });
              if (skipped) { stable = 0; continue; }
              els = [...document.querySelectorAll(selector)];
              const geometry = JSON.stringify([...rows,...els].map(rect));
              stable = geometry === last ? stable + 1 : 1;
              last = geometry;
            }
            all.push({design,theme,palette,v,els:els.map(e => {
              const c = getComputedStyle(e);
              const css = [...c].filter(p => !p.startsWith('--')).map(p => [p,c.getPropertyValue(p)]);
              return [e.tagName,e.id,e.className,css,rect(e)];
            })});
          }
        }
        return all;
      }).toString());
      await page.screenshot({ path: path.join(out, `${variant}.png`) });
      fs.writeFileSync(path.join(out, `${variant}.focused.json`), JSON.stringify(focused, null, 2));
      fs.writeFileSync(path.join(out, `${variant}.styles.json`), JSON.stringify(snapshots));
      assert.equal(errors.length, 0, errors.join('\n'));
      assert.equal(requests.length, 0, 'Unexpected external requests during theme or layout checks');
      results.push({ variant, themeCount: packs.length, layoutCount: snapshots.length, checks: focused.checks, errors, requests, log: normalize(joined), snapshots, serialized: focused.serialized, after: focused.after });
      console.log(`${variant}: legacy smoke completed, ${focused.checks.length} focused assertions, no page errors/network requests`);
      await context.close();
    }
    const reference = results[0];
    for (const row of results.slice(1)) {
      assert.equal(row.serialized, reference.serialized, row.variant + ': serialization differs');
      assert.equal(row.after, reference.after, row.variant + ': persisted edit differs');
      // Save all smoke differences for review rather than silently masking them.
      const a = reference.log.split('\n'), b = row.log.split('\n');
      row.smokeDifferences = b.flatMap((s, i) => s === a[i] ? [] : [{ line: i + 1, original: a[i], actual: s }]);
      assert.equal(row.log, reference.log, row.variant + ': behavior differs from the unminified build');
      assert.equal(row.snapshots.length,reference.snapshots.length,'Layout count differs');
      for (const [i, expected] of reference.snapshots.entries()) {
        const actual = row.snapshots[i];
        const label = [expected.design,expected.theme,expected.palette,expected.v].join('/');
        if (!isDeepStrictEqual(actual,expected)) {
          const index = expected.els.findIndex((el,j) => !isDeepStrictEqual(actual.els[j],el));
          const describe = el => el && {tag:el[0],id:el[1],className:el[2],rect:el[4]};
          const diff = {label,index,original:describe(expected.els[index]),standard:describe(actual.els[index])};
          fs.writeFileSync(path.join(out,'layout-diff.json'),JSON.stringify(diff,null,2));
          console.error('First layout difference:', JSON.stringify(diff));
        }
        assert.deepEqual(actual,expected,row.variant + ': computed styles/layout differ at ' + label);
      }
      fs.writeFileSync(path.join(out, `${row.variant}.smoke-diff.json`), JSON.stringify(row.smokeDifferences, null, 2));
      console.log(`${row.variant}: serialization and ${row.snapshots.length} theme/view computed-style snapshots match original; smoke differences=${row.smokeDifferences.length}`);
    }
    fs.writeFileSync(path.join(out,'regression-results.json'),JSON.stringify({browser:browser.version(),offline:true,results:results.map(({log,snapshots,serialized,after,...r})=>r)},null,2));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
