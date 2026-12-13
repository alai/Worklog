// The theme directory is read-only
// and is never passed to FS.pick(), FS.locate(), or the journal backup code.
const themePacks = (() => {
  const publicKey = '__THEME_PUBLIC_KEY__', limit = 4 * 1024 * 1024;
  let key, scanned = false;
  const unpack = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  function newer(a, b) {
    for (let i=0; i<3; i++) {
      const order = +a.parts[i] - +b.parts[i];
      if (order) return order > 0;
    }
    return a.signature > b.signature;
  }
  async function verify(raw) {
    if (typeof raw !== 'string' || raw.length > limit || !/^Worklog-Theme\/1 [A-Za-z0-9+/]{86}==\n/.test(raw)) return;
    const signature = raw.slice(16,104);
    const bytes = new TextEncoder().encode(raw.slice(105));
    if (bytes.length + 105 > limit) return;
    if (!key) key = crypto.subtle.importKey('spki',unpack(publicKey),'Ed25519',false,['verify']);
    if (!await crypto.subtle.verify('Ed25519',await key,unpack(signature),bytes)) return;
    const split = raw.indexOf('\n',105);
    if (split < 0 || split > 2048) return;
    const m = JSON.parse(raw.slice(105,split)), css = raw.slice(split+1);
    if (!m || m.api !== 1 || typeof m.id !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(m.id) || m.id === 'original' ||
        ![m.name,m.author].every(x => typeof x === 'string' && x.trim() && x.length <= 48 && !/[<>\x00-\x1f]/.test(x)) ||
        typeof m.version !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(m.version) ||
        !Number.isSafeInteger(m.order) || typeof m.palette !== 'boolean' || m.dark !== true) return;
    // Official signatures are required even for cached CSS. Permit only inline image URLs.
    const plain = css.replace(/url\("data:image\/(?:svg\+xml|png|webp);base64,[a-zA-Z0-9+/=]+"\)/g,'');
    if (!css.includes(':where([data-design='+m.id+'])') ||
        /[\\<]|@(?!media\b|supports\b|keyframes\b)|(?:url|image-set|expression)\s*\(|(?:https?|javascript):/i.test(plain)) return;
    return {meta:m, signature, parts:m.version.split('.'), raw, css};
  }
  const folderKey = 'worklog-theme-folder', cacheKey = 'worklog-theme-cache';
  let root = null, selected = null, revision = 0, selection = 0, restored = false;
  let cached, prompted = false;   // cached：IndexedDB 里缓存的主题签名（undefined = 还不知道）
  let status = '', needsGrant = false, scanning = false, picking = false;
  let expanded = false;
  const styles = new Map();
  const path = () => selected ? selected.name + '/' : (root ? root.name : 'Workspace') + '/themes/';

  function displayStatus() {
    const node = $('#addon-status');
    if (!node) return;
    node.textContent = scanning ? 'Checking ' + path() + '…' : status;
    $('#addon-source').textContent = selected ? 'Custom folder' : 'Workspace folder';
    $('#addon-default').hidden = !selected;
    $('#addon-caption').textContent = needsGrant ? 'Access required' : styles.size ? '' : 'Theme folder';
    $('#addon-toggle').title = 'Manage theme folder · ' + path();
    $('#addon-refresh').textContent = scanning ? 'Checking…' : needsGrant ? 'Allow access' : 'Refresh';
    $('#addon-refresh').setAttribute('aria-busy', String(scanning));
  }
  function install(found) {
    let changed = false;
    for (const [id,item] of styles) {
      if (found.get(id)?.signature === item.signature) continue;
      item.node.remove();
      styles.delete(id);
      delete DESIGNS[id];
      changed = true;
    }
    for (const [id,item] of found) {
      if (styles.has(id)) continue;
      const node = document.createElement('style');
      node.dataset.pack = id;
      node.textContent = item.css;
      document.head.appendChild(node);
      item.node = node;
      styles.set(id,item);
      changed = true;
    }
    if (changed) {
      const sorted = [...styles.values()].sort((a,b) => a.meta.order-b.meta.order || compare(a.meta.id,b.meta.id));
      for (const item of sorted) delete DESIGNS[item.meta.id];
      for (const item of sorted) DESIGNS[item.meta.id] = item.meta.name;
      applyTheme();
      if (view === 'settings') drawView();
    }
    displayStatus();
  }
  async function refresh(manual = false) {
    const workspace = root, dir = selected, epoch = ++revision;
    if (!workspace) return;
    const stale = () => epoch !== revision || FS.dir !== workspace;
    const found = new Map();
    let bad = 0, problem = '', grant = false;
    scanning = true;
    displayStatus();
    try {
      if (dir && dir.queryPermission) {
        // Only a direct button click may prompt for access.
        const perm = manual && needsGrant
          ? await dir.requestPermission({mode:'read'})
          : await dir.queryPermission({mode:'read'});
        if (perm !== 'granted') grant = true;
      }
      if (stale()) return;
      if (grant) problem = 'Allow access to ' + path() + ' or choose another folder.';
      else {
        const folder = dir || await workspace.getDirectoryHandle('themes');
        for await (const [name, handle] of folder.entries()) {
          if (stale()) return;
          if (handle.kind !== 'file' || !/\.worklog-theme$/i.test(name) || name.startsWith('.')) continue;
          try {
            const file = await handle.getFile();
            if (file.size > limit) { bad++; continue; }
            const raw = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
            const result = await verify(raw);
            if (!result) bad++;
            else {
              const id = result.meta.id;
              if (!found.has(id) || newer(result,found.get(id))) found.set(id,result);
            }
          } catch (e) { bad++; }
        }
      }
    } catch (e) {
      problem = e.name === 'NotFoundError' ? 'Folder not found: ' + path() : 'Cannot read ' + path();
    }
    if (stale()) return;
    scanning = false;
    needsGrant = grant;
    const count = found.size;
    const summary = count ? count + ' installed' : 'No themes found';
    status = problem || (summary + ' · ' + path() + (bad ? ' · ' + bad + ' unrecognized' : ''));
    // 只是缺授权时不卸下已经在用的主题（比如启动时从缓存装上的），等授权后再核对
    if (!grant) {
      scanned = true;
      install(found);
      sync();
    } else displayStatus();
    // 想用的主题没装上、又是因为主题文件夹缺授权：在底部提示一次，点按钮即可授权（按钮点击才允许弹出授权框）
    if (grant && !manual && !prompted && typeof cfg !== 'undefined' && cfg.design && cfg.design !== 'original' && !styles.has(cfg.design)) {
      prompted = true;
      toast('The theme folder needs access again: ' + path(), ['Allow', () => refresh(true)]);
    }
    if (manual && view === 'settings') toast(status + (!count && !grant ? ' · Choose a folder containing .worklog-theme files.' : ''));
  }
  async function remember(dir) {
    const token = ++selection;
    selected = dir;
    needsGrant = false;
    const scan = refresh(true);
    try {
      await FS.idb('readwrite', store => dir ? store.put(dir, folderKey) : store.delete(folderKey));
    } catch (e) {
      if (token === selection) toast('Theme folder preference could not be saved for next time.');
    }
    await scan;
  }
  async function choose() {
    if (picking) return;
    picking = true;
    try {
      let dir = await window.showDirectoryPicker({id:'worklog-themes', mode:'read'});
      // Accept the add-on distribution folder or the themes folder itself.
      if (dir.name.toLowerCase() !== 'themes') {
        try { dir = await dir.getDirectoryHandle('themes'); }
        catch (e) { if (e.name !== 'NotFoundError') throw e; }
      }
      await remember(dir);
    } catch (e) {
      if (e.name !== 'AbortError') toast('Cannot open the theme folder. Choose a readable local folder.');
    } finally { picking = false; }
  }
  function open(dir) {
    if (root && root !== dir && !selected) { status = ''; install(new Map()); }
    if (root !== dir) {
      root = dir;
      scanned = false;
    }
    // Resolve the saved read-only directory before scanning the workspace.
    if (!restored && FS.idb) {
      restored = true;
      const token = selection, epoch = revision;
      FS.idb('readonly', store => store.get(folderKey)).then(saved => {
        if (token === selection && saved?.kind === 'directory') selected = saved;
      }).catch(() => {}).finally(() => { if (token === selection && (epoch === revision || selected)) refresh(); });
    } else refresh();
  }
  function controls(container) {
    const toggle = el('button', 'icon-btn');
    toggle.type = 'button';
    toggle.id = 'addon-toggle';
    toggle.setAttribute('aria-label', 'Manage theme folder');
    toggle.setAttribute('aria-controls', 'addon-panel');
    toggle.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 5a1.5 1.5 0 0 1 1.5-1.5H8l2 2h6.5A1.5 1.5 0 0 1 18 7v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 2 15ZM2 8h16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"/></svg>';
    const caption = el('span', '');
    caption.id = 'addon-caption';
    toggle.appendChild(caption);
    const line = el('div', 'pack-row');
    line.id = 'addon-panel';
    function disclose(open) {
      expanded = open;
      line.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
    }
    disclose(expanded);
    toggle.onclick = () => disclose(!expanded);
    line.onkeydown = event => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        disclose(false);
        toggle.focus();
      }
    };
    const info = el('div', 'pack-info');
    const source = el('span', 'design-note');
    source.id = 'addon-source';
    const message = el('span', 'design-note');
    message.id = 'addon-status';
    message.setAttribute('role', 'status');
    info.append(source, message);
    const actions = el('div', 'pack-actions');
    function button(id, text, handler) {
      const b = el('button', 'btn', text);
      b.type = 'button';
      b.id = id;
      b.onclick = handler;
      actions.appendChild(b);
      return b;
    }
    button('addon-refresh','Refresh', () => refresh(true));
    button('addon-choose','Choose folder…', choose).title = 'Choose a folder containing .worklog-theme files';
    button('addon-default','Use workspace', () => remember(null)).title = 'Read themes from the current workspace again';
    line.append(info,actions);
    container.appendChild(toggle);
    container.appendChild(line);
    displayStatus();
  }
  // A verified cache can paint first, but must never displace a completed directory scan.
  function boot() {
    if (!FS.idb) return;
    const want = cfg.design, cl = document.documentElement.classList;
    const wait = want && want !== 'original';
    if (wait && cl) cl.add('theme-wait');
    const reveal = () => cl && cl.remove('theme-wait');
    const timer = setTimeout(reveal,400);
    FS.idb('readonly', store => store.get(cacheKey)).then(async c => {
      cached = c ? c.signature || 'legacy' : null;
      if (!wait || !c || scanned || c.id !== want) return;
      const item = await verify(c.raw);
      if (!item || item.meta.id !== want || scanned || cfg.design !== want) return;
      install(new Map([[want,item]]));
    }).catch(() => { cached = null; }).finally(() => { clearTimeout(timer); reveal(); sync(); });
  }
  function sync() {
    if (typeof cfg === 'undefined' || !FS.idb || cached === undefined) return;
    const id = cfg.design, item = styles.get(id);
    if (item && cached !== item.signature) {
      cached = item.signature;
      FS.idb('readwrite', store => store.put({id,signature:cached,raw:item.raw},cacheKey)).catch(() => { cached = null; });
    } else if (!item && (scanned || id === 'original') && cached) {
      cached = null;
      FS.idb('readwrite', store => store.delete(cacheKey)).catch(() => {});
    }
  }
  window.addEventListener('focus', () => {
    if (view === 'settings' && !scanning && !picking) refresh();
  });
  return {open, refresh, controls, boot, sync, metadata: id => styles.get(id)?.meta};
})();
