const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..'), out = path.join(root, 'dist');
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const { validate, parts, toolVersions } = require('../minify');
const manifest = JSON.parse(fs.readFileSync(path.join(out, 'build-manifest.json')));
assert.deepEqual(manifest.tools, toolVersions());
assert.deepEqual(manifest.policy, { topLevelMangling: false, propertyMangling: false });
assert(manifest.files['worklog.min.html'].bytes < manifest.files['worklog.html'].bytes);
for (const [name, recorded] of Object.entries(manifest.files)) {
  const bytes = fs.readFileSync(path.join(out, name));
  assert.equal(bytes.length, recorded.bytes);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), recorded.sha256);
  validate(bytes.toString('utf8'));
}
const test = fs.readFileSync(path.join(root, 'test/core.test.js'), 'utf8');
for (const variant of ['original', 'standard']) {
  const file = path.join(out, variant === 'original' ? 'worklog.html' : 'worklog.min.html');
  const js = parts(fs.readFileSync(file,'utf8')).js;
  const mod = {exports:{}};
  // Only startup DOM hooks are stubbed; model functions are the exact generated bundle.
  new Function('module','window','document','localStorage','getComputedStyle',js)(
    mod, {addEventListener(){}},
    {documentElement:{dataset:{}},querySelector(){return null;},addEventListener(){}},
    {getItem(){return null;}},()=>({getPropertyValue(){return '';}})
  );
  console.log('VARIANT '+variant);
  new Function('require','__dirname',test)(name=>name==='../src/core.js'?mod.exports:require(name),path.join(root,'test'));
}
