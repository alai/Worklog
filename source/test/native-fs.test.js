const fs = require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'); const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),out=path.join(root,'dist/checks');
fs.mkdirSync(out,{recursive:true});
// Real browser-private file handles, in disposable contexts, never the user's data directory.
(async()=>{
 const browser=await chromium.launch(require('./browser').launchOptions());
 const results=[];
 try {for(const variant of ['original','standard']){
  const context=await browser.newContext({offline:true,timezoneId:'Asia/Taipei'}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const file=path.join(root,'dist',variant==='original'?'worklog.html':'worklog.min.html');
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(100);
  const onboarding=await page.locator('#pick').isVisible();assert(onboarding,variant+' offline onboarding');
  // Chrome denies OPFS for file://. Serve the exact bytes through a local-origin
  // Playwright route (no server/network), while the separate file:// tests stay offline.
  await page.route('http://localhost:8221/worklog.html',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(file)}));
  await page.goto('http://localhost:8221/worklog.html');
  await page.waitForTimeout(100);
  const result=await page.evaluate(async ()=>{
   const g=n=>(0,eval)(n),FS=g('FS'),BK=g('BK');
   const checks=[],ok=(v,s)=>{if(!v)throw Error(s);checks.push(s);};
   window.__mockDir=await navigator.storage.getDirectory();
   await FS.restore();await FS.locate();
   const date='2030-01-02';
   const text='<!-- worklog-schema: 0.3 -->\n# Journal 2030-01-02\n\n- 2030-01-02 [TODO:2030-01-02] Native 中文 😀 ((ABCDEFGHI1)) ^pj(INBOX)\n';
   await FS.write(date,text);ok(await FS.read(date)===text,'native write/close/read preserves UTF-8 text');
   const loaded=await FS.loadAll();ok(loaded.length===1&&loaded[0][1]===text,'native directory enumeration and load');
   ok(!await FS.changed(date),'native write metadata synchronized');
   await g('start')();
   await BK.make('2030-01-03-native.worklog.gz');
   const backup=(await BK.list()).find(x=>x.name==='2030-01-03-native.worklog.gz');
   ok(!!backup,'native gzip backup file written');
   const blob=await backup.handle.getFile();ok(BK.parse(await BK.gunzip(blob)).files[0][1]===text,'native gzip backup decodes exact content');
   const h=await FS.data.getFileHandle(date+'.md'),w=await h.createWritable();await w.write(text.replace('Native','External'));await w.close();
   ok(await FS.changed(date),'native external write detected');
   await g('start')();await BK.restore({blob,label:'native isolation test'});await g('saving');
   ok(await FS.read(date)===text,'native restore writes original file content');
   const before=(await BK.list()).find(x=>x.name.includes('before-restore'));
   ok(!!before,'native pre-restore backup exists');
   ok(BK.parse(await BK.gunzip(await before.handle.getFile())).files.some(([n,t])=>t.includes('External')),'native pre-restore backup preserves overwritten content');
   return {checks,api:'Origin Private File System',secure:window.isSecureContext};
  });
  assert.equal(errors.length,0,errors.join('\n'));results.push({variant,onboarding,...result,errors});
  console.log(variant+': '+result.checks.length+' native filesystem checks passed, offline onboarding passed');
  await context.close();
 }}finally{await browser.close();}
 fs.writeFileSync(path.join(out,'native-fs-results.json'),JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
