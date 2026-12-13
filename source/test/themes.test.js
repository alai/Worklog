// No signing secret or real journal needed. Also works against a separate release set.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const src=name=>fs.readFileSync(path.join(__dirname,'../src/themes',name),'utf8');
const fixture=crypto.generateKeyPairSync('ed25519');
const publicKey=fixture.publicKey.export({type:'spki',format:'der'}).toString('base64');
const loader=key=>src('loader.js').replace('__THEME_PUBLIC_KEY__',key);
const tools={crypto:crypto.webcrypto,TextDecoder,TextEncoder,atob,setTimeout,clearTimeout};
function sign(id,extra={},css=''){
  const meta={id,api:1,version:'1.0.0',name:id,author:'Fixture',palette:false,dark:true,order:0,...extra};
  const data=JSON.stringify(meta)+'\n:root:where([data-design='+id+']){--accent:red}'+css;
  return Buffer.from('Worklog-Theme/1 '+crypto.sign(null,Buffer.from(data),fixture.privateKey).toString('base64')+'\n'+data);
}
const dir=process.env.WORKLOG_TEST_THEMES;
const contents={};
if(dir){
  const entries=fs.readdirSync(dir).filter(f=>f.endsWith('.worklog-theme')).map(f=>{
    const file=fs.readFileSync(path.join(dir,f));
    return {file,meta:JSON.parse(file.toString().split('\n')[1])};
  });
  entries.sort((a,b)=>a.meta.order-b.meta.order||(a.meta.id>b.meta.id?1:-1));
  for(const {file,meta} of entries)contents[meta.id]=file;
} else for(const id of ['alpha','beta','cloud','dusk','ember','frost'])contents[id]=sign(id);
const keys=Object.keys(contents);
assert(keys.length>=2);
const code=loader(dir?src('public-key.txt').trim():publicKey);
const mounted = new Set(), ctx = {
  ...tools,FS:{},view:'journal',
  DESIGNS:{ original:'Original' },
  window:{addEventListener(){}}, $:()=>null,applyTheme(){},
  document:{head:{appendChild(el){mounted.add(el.dataset.pack);}},createElement(){return {dataset:{},remove(){mounted.delete(this.dataset.pack);}};}}
};
const packs = vm.runInNewContext(code+'\nthemePacks;',ctx);
const workspace = list => ({
  async getDirectoryHandle(name,options) {
    assert.equal(name,'themes');assert(!options);
    if (!list) throw Object.assign(new Error('missing'),{name:'NotFoundError'});
    return {async *entries(){
      for (const [name,data] of Object.entries(list)) {
        const file = new File([data],name);
        yield [name,{kind:'file',getFile:async()=>file}];
      }
    }};
  }
});
async function test(){
  let files = {};
  packs.open(ctx.FS.dir=workspace(null)); await packs.refresh();
  assert.deepEqual(Object.keys(ctx.DESIGNS),['original']);
  packs.open(ctx.FS.dir=workspace(files));
  // Every subset, including successive additions and removals.
  for (let n=0;n<(1<<keys.length);n++){
    const chosen=keys.filter((key,i)=>n & (1<<i));
    for (const k of keys) delete files[k+'.worklog-theme'];
    for (const k of chosen) files[k+'.worklog-theme']=contents[k];
    await packs.refresh();
    assert.deepEqual(Object.keys(ctx.DESIGNS),['original',...chosen]);
    assert.deepEqual([...mounted].sort(),chosen.sort());
  }
  const broken=Buffer.from(contents[keys[0]]); broken[20]^=1;
  const partial=workspace({'backup.worklog-theme':contents[keys[1]],'another.worklog-theme':contents[keys[1]],
    'edited.worklog-theme':broken,'random.css':contents[keys[0]]});
  packs.open(ctx.FS.dir=partial); await packs.refresh();
  assert.deepEqual([...mounted],[keys[1]]);
  // An older workspace may finish scanning after its replacement.
  let resume;
  const old=workspace({'paper.worklog-theme':contents[keys[0]]});
  packs.open(ctx.FS.dir={getDirectoryHandle:()=>new Promise(r=>{resume=r;})});
  packs.open(ctx.FS.dir=partial);await packs.refresh();
  resume(await old.getDirectoryHandle('themes'));await new Promise(r=>setTimeout(r,30));
  assert.deepEqual([...mounted],[keys[1]]);
  console.log('PASS: host, ' + keys.length + ' signatures, ' + (1<<keys.length) + ' install combinations, duplicates, corruption, stale scan');
}
test().catch(e=>{console.error(e);process.exitCode=1;});

// Reproduce the real layout: journal in demo/, optional themes under addon/themes/.
// The fake picker must never change the handle for journal data or ask for write access.
async function separateFolderTest() {
  const storage = new Map(), demo = Object.assign(workspace(null), {name:'demo'});
  const files = Object.fromEntries(keys.map(id => [id+'.worklog-theme', contents[id]]));
  const folder = await workspace(files).getDirectoryHandle('themes');
  let permission = 'granted', requests = 0, choice = folder;
  Object.assign(folder, {
    kind: 'directory', name: 'themes',
    async queryPermission(options) {assert.equal(options.mode, 'read');return permission;},
    async requestPermission(options) {assert.equal(options.mode, 'read'); requests++;return permission='granted';}
  });
  const parent = {name:'addon', async getDirectoryHandle(name,opts) {
    assert.equal(name,'themes');assert(!opts);return folder;
  }};
  function browser(){
    const nodes = [], toasts = [], installed = new Set();
    const env = {
      ...tools, view:'settings',
      FS:{dir:demo, idb:async (mode,fn)=>fn({
        get:k=>storage.get(k), put:(v,k)=>storage.set(k,v), delete:k=>storage.delete(k)
      })},
      DESIGNS:{original:'Original'},
      window:{addEventListener(){},async showDirectoryPicker(opts){
        assert.equal(opts.mode,'read');
        if (!choice) throw Object.assign(new Error('cancelled'),{name:'AbortError'});
        return choice;
      }},
      $:s=>nodes.find(n=>n.id===s.slice(1)),
      el:(tag,cls,text)=>{const n={textContent:text,append(){},appendChild(){},setAttribute(){}};nodes.push(n);return n;},
      document:{head:{appendChild(n){installed.add(n.dataset.pack);}},
        createElement(){return {dataset:{},remove(){installed.delete(this.dataset.pack);}};}},
      applyTheme(){},drawView(){},toast:msg=>toasts.push(msg)
    };
    const api=vm.runInNewContext(code+'\nthemePacks;',env);
    api.open(demo);api.controls({appendChild(){}});
    const click=id=>env.$('#addon-'+id).onclick();
    return {api,env,installed,toasts,click};
  }
  const first=browser();
  assert.equal(first.env.$('#addon-panel').hidden, true);
  await first.click('toggle');
  assert.equal(first.env.$('#addon-panel').hidden, false);
  await first.click('refresh');
  assert.match(first.toasts.at(-1),/demo\/themes\//);
  await first.click('choose');
  assert.equal(first.installed.size,keys.length);
  assert.equal(first.env.FS.dir,demo);
  assert.deepEqual([...storage.keys()],['worklog-theme-folder']);
  choice=null;
  await first.click('choose');
  assert.equal(first.installed.size,keys.length);
  await first.click('toggle');
  assert.equal(first.env.$('#addon-panel').hidden, true);
  const next=browser();
  await next.click('toggle');
  await new Promise(r=>setTimeout(r,25));
  await next.api.refresh();
  assert.equal(next.installed.size,keys.length);
  permission='prompt';
  await next.api.refresh();
  assert.equal(requests,0);
  assert.equal(next.installed.size,keys.length);   // 只是缺授权：已经在用的主题不卸下
  assert.equal(next.env.$('#addon-refresh').textContent,'Allow access');
  await next.click('refresh');
  assert.equal(requests,1);
  assert.equal(next.installed.size,keys.length);
  delete files[keys[0]+'.worklog-theme'];
  await next.click('refresh');
  assert.equal(next.installed.size,keys.length-1);
  assert.match(next.toasts.at(-1),new RegExp((keys.length-1)+' installed'));
  await next.click('default');
  assert.equal(storage.size,0);
  assert.equal(next.installed.size,0);
  choice=parent;
  await next.click('choose');
  assert.equal(next.installed.size,keys.length-1);
  assert.equal(next.env.FS.dir,demo);
  console.log('PASS: demo workspace, manual refresh, read-only folder, cancel, restore, grant, removal, reset and parent folder');
}
separateFolderTest().catch(e=>{console.error(e);process.exitCode=1;});

async function evolution(){
  const cache=new Map(), key='worklog-theme-cache';
  const mock=()=>{
    const state={...ctx,DESIGNS:{original:'Original'},cfg:{design:'seventh'},view:'journal',
      document:{documentElement:{},head:{appendChild(){}},createElement(){return {dataset:{},remove(){}};}},
      FS:{idb:async (mode,fn)=>fn({get:k=>cache.get(k),put:(v,k)=>cache.set(k,v),delete:k=>cache.delete(k)})}};
    const api=vm.runInNewContext(loader(publicKey)+'\nthemePacks;',state);
    state.applyTheme=()=>api.sync();
    return {api,state};
  };
  const {api,state}=mock(), files={};
  api.boot(); await new Promise(r=>setImmediate(r));
  api.open(state.FS.dir=workspace(files));
  const pack=sign('seventh',{name:'第七个',palette:true});
  files['renamed.worklog-theme']=pack;
  await api.refresh();await api.refresh();
  assert.equal(state.DESIGNS.seventh,'第七个');assert(api.metadata('seventh').palette);
  const saved=cache.get(key);assert(saved);
  const restored=mock();restored.api.boot();
  for(let i=0;i<50&&!restored.api.metadata('seventh');i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(restored.api.metadata('seventh').name,'第七个');
  cache.set(key,{...saved,raw:saved.raw+'bad'});
  const damaged=mock();damaged.api.boot();await new Promise(r=>setTimeout(r,40));
  assert(!damaged.api.metadata('seventh'));
  files['v2.worklog-theme']=sign('seventh',{version:'1.10.0',name:'Revision'});
  files['v1.worklog-theme']=sign('seventh',{version:'1.9.0'});
  await api.refresh();assert.equal(state.DESIGNS.seventh,'Revision');assert(!api.metadata('seventh').palette);
  delete files['v2.worklog-theme'];await api.refresh();assert.equal(api.metadata('seventh').version,'1.9.0');
  const bad=Buffer.from(pack);bad[bad.length-1]^=1;
  const rejects=[bad,sign('next',{api:2}),sign('original'),sign('no',{},'@import "bad";'),
    sign('no',{},'a{background:url(https://invalid.example)}'),Buffer.from('body{}'),
    Buffer.from(pack.toString().replace('第七个','edited')),Buffer.alloc(4194305)];
  api.open(state.FS.dir=workspace(Object.fromEntries(rejects.map((v,i)=>[i+'.worklog-theme',v]))));
  await api.refresh();
  assert.deepEqual(Object.keys(state.DESIGNS),['original']);
  assert(!cache.has(key));
  console.log('PASS: new ID, palette, update, rollback, cache, removal, metadata tampering, API, size and URL restrictions');
}
evolution().catch(e=>{console.error(e);process.exitCode=1;});
