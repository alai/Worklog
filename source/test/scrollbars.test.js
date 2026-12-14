// Exercise both standalone bundles with a synthetic CSSOM and no user workspace.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {parts} = require('../minify');

function contrast(fg,bg) {
  function l(text) {
    const channels=text.match(/\d+/g).map(Number);
    assert.equal(channels.length,3);
    return channels.reduce((sum,n,i)=>{
      const v=n/255;
      return sum+[.2126,.7152,.0722][i]*(v<.04045?v/12.92:((v+.055)/1.055)**2.4);
    },.05);
  }
  return Math.max(l(fg)/l(bg),l(bg)/l(fg));
}

function check(file, palettes) {
  const {js,css}=parts(fs.readFileSync(path.join(__dirname,'../dist',file),'utf8'));
  assert.match(css,/scrollbar-color:\s*var\(--sb-rest\) transparent/);
  assert.match(css,/scrollbar-color:\s*var\(--sb-over\) transparent/);
  assert.match(css,/forced-colors:\s*none/);
  assert.doesNotMatch(css,/::-webkit-scrollbar|scrollbar-width:/);
  const events={},colors={},variables={};
  let probes=0;
  const on=(key,fn)=>{(events[key] ||= []).push(fn);};
  const root={dataset:{},style:{setProperty:(k,v)=>colors[k]=v}};
  const document={documentElement:root,querySelector(){return null;},addEventListener:on,
    createElement(){return {style:{},remove(){probes--;}};},body:{appendChild(){probes++;}}};
  const context={document,setTimeout,clearTimeout,window:{CSS:{supports:()=>true},addEventListener:on},
    localStorage:{getItem(){return null;}},
    getComputedStyle(node){
      if(node===root)return {getPropertyValue:k=>variables[k]||''};
      return {color:node.style.color.slice('color-mix(in srgb,'.length,-' 100%,transparent)'.length)};
    }};
  const api=vm.runInNewContext(js+'\n;scrollbarTheme;',context);
  for(const [ink,bg,soft,panel,navInk,navBg] of palettes) {
    Object.assign(variables,{'--sb-ink':ink,'--bg':bg,'--soft':soft,'--panel':panel,'--sb-nav-ink':navInk,'--sb-nav-bg':navBg});
    api.apply(root,context.getComputedStyle(root));
    assert.equal(probes,0);
    for(const [name,base] of Object.entries({page:bg,soft,panel,nav:navBg})) {
      for(const [suffix,target] of [['',1.5],['-active',3.1]]) {
        const ratio=contrast(colors['--sb-'+name+suffix],base);
        assert(ratio>=target && ratio<target+.09, name+' '+ratio+' expected '+target);
      }
    }
  }
  api.listen();
  const pane=()=>({
    classList:new Set(),closest(){return this;},getBoundingClientRect:()=>({right:400,bottom:200}),
    offsetWidth:400,clientWidth:400,offsetHeight:200,clientHeight:200,scrollHeight:500,scrollWidth:400
  });
  const a=pane(),b=pane();
  for(const box of [a,b])box.classList.remove=box.classList.delete;
  const emit=(type,target,clientX,clientY,buttons=0,pointerType='mouse')=>{
    for(const fn of events[type])fn({type,target,clientX,clientY,buttons,pointerType});
  };
  const hot=box=>box.classList.has('scroll-edge');
  emit('pointermove',a,200,100);assert(!hot(a));
  emit('pointermove',a,399,100);assert(hot(a));
  emit('pointerdown',a,399,100,1);
  emit('pointermove',b,200,100,1);assert(hot(a)&&!hot(b));
  emit('pointerup',b,200,100);assert(!hot(a)&&!hot(b));
  emit('pointermove',a,200,199);assert(!hot(a));
  a.scrollWidth=600;
  emit('pointermove',a,200,199);assert(hot(a));
  emit('pointermove',b,398,100);assert(!hot(a)&&hot(b));
  emit('pointercancel',b,398,100);assert(!hot(b));
  emit('pointermove',a,399,100,0,'touch');assert(!hot(a));
  b.scrollHeight=200;
  emit('pointermove',b,399,100);assert(!hot(b));
  console.log(file+': '+palettes.length+' scrollbar palettes, four surfaces, pointer and drag checks passed');
}
if (require.main===module) {
  const palettes=[
    ['color(srgb 0.2 0.38 0.35)','rgb(246,241,227)','rgb(232,230,215)','rgb(255,250,240)','rgb(252,240,213)','rgb(22,51,68)'],
    ['rgb(159,202,184)','rgb(16,35,49)','rgb(27,54,68)','rgb(23,46,60)','rgb(252,240,213)','rgb(9,28,44)']
  ];
  for(const file of ['worklog.html','worklog.min.html'])check(file,palettes);
}
module.exports=check;
