// Keep the native scrollbar and its hit area. Only its color changes.
// The backdrop varies across the journal, cards, menus and illustrated navigation.
const scrollbarTheme = (() => {
  function luminance(rgb) {
    const [r,g,b] = rgb.map(n => n / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126*r + .7152*g + .0722*b;
  }
  function tint(ink, bg, target) {
    const base = luminance(bg) + .05;
    // Find the first 8-bit blend that reaches the preview's contrast target.
    const mix = n => ink.map((v,i) => Math.round(bg[i] + (v - bg[i]) * n / 255));
    let lo = 0, hi = 255;
    while (lo < hi) {
      const mid = (lo + hi) >> 1, ratio = (luminance(mix(mid)) + .05) / base;
      if (Math.max(ratio, 1 / ratio) < target) lo = mid + 1;
      else hi = mid;
    }
    return 'rgb(' + mix(lo).join(',') + ')';
  }
  // Let CSS resolve color-mix() and palette aliases. No canvas or pixel sampling.
  function resolve(values) {
    const probe = document.createElement('span');
    probe.hidden = true;
    probe.style.forcedColorAdjust = 'none';
    document.body.appendChild(probe);
    try {
      return values.map(value => {
        probe.style.color = 'color-mix(in srgb,' + value + ' 100%,transparent)';
        const text = getComputedStyle(probe).color;
        const parts = text.match(/[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?/gi);
        if (!parts || parts.length < 3) return null;
        const scale = text.startsWith('color(srgb ') ? 255 : 1;
        return parts.slice(0,3).map(x => Math.round(Number(x) * scale));
      });
    } finally { probe.remove(); }
  }
  let previous;
  function apply(root, style) {
    if (!window.CSS?.supports('scrollbar-color','red transparent')) return;
    const values = ['--sb-ink','--bg','--soft','--panel','--sb-nav-ink','--sb-nav-bg']
      .map(name => style.getPropertyValue(name).trim());
    const key = values.join('|');
    if (key === previous || values.some(v => !v)) return;
    const colors = resolve(values);
    if (colors.some(c => !c)) return;
    const [ink, bg, soft, panel, navInk, navBg] = colors;
    for (const [zone, fg, surface] of [['page',ink,bg],['soft',ink,soft],['panel',ink,panel],['nav',navInk,navBg]]) {
      root.style.setProperty('--sb-' + zone, tint(fg,surface,1.5));
      root.style.setProperty('--sb-' + zone + '-active', tint(fg,surface,3.1));
    }
    previous = key;
  }

  // Native thumbs have no standard :hover selector. Highlight only the gutter
  // of an overflowing pane, including a small approach zone for overlay bars.
  const panes = '#editor-wrap,#side,#view,#cards-list,#nav,#gate,#help,#ac,#tac,#rac,#blp,.graph,#view .set-row .seg';
  let active = null;
  function highlight(next) {
    if (next === active) return;
    if (active) active.classList.remove('scroll-edge');
    if (next) next.classList.add('scroll-edge');
    active = next;
  }
  function track(e) {
    if (e.pointerType === 'touch') return highlight(null);
    if (e.type === 'pointermove' && e.buttons) return;
    const box = e.target.closest?.(panes);
    if (!box) return highlight(null);
    const r = box.getBoundingClientRect();
    const right = r.right - e.clientX, bottom = r.bottom - e.clientY;
    // Avoid querying scroll extents for ordinary mouse movement over the text.
    if (right > 32 && bottom > 32) return highlight(null);
    const vertical = right >= 0 && right <= Math.max(14, box.offsetWidth - box.clientWidth + 4) && box.scrollHeight > box.clientHeight;
    const horizontal = bottom >= 0 && bottom <= Math.max(14, box.offsetHeight - box.clientHeight + 4) && box.scrollWidth > box.clientWidth;
    highlight(vertical || horizontal ? box : null);
  }
  function listen() {
    if (!window.CSS?.supports('scrollbar-color','red transparent')) return;
    for (const type of ['pointermove','pointerdown','pointerup'])
      document.addEventListener(type, track, {capture:true, passive:true});
    document.addEventListener('pointerout', e => { if (!e.relatedTarget && !e.buttons) highlight(null); });
    document.addEventListener('pointercancel', () => highlight(null));
    window.addEventListener('blur', () => highlight(null));
  }
  return {apply,listen};
})();
