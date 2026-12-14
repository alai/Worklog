// 构建未压缩和标准压缩的两个单文件应用：npm ci，然后 node build.js
const fs = require('node:fs');
const crypto = require('node:crypto');
const { standardMinify, toolVersions } = require('./minify');
const r = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8');
const html = `<!DOCTYPE html>
<!--
  Worklog — a local, plain-text project and task journal.
  Copyright (c) 2026 The Worklog authors
  Released under the MIT License. See the LICENSE file. This notice must be kept in all copies.

  This file is the complete application and is not minified. The separate source files it is
  built from are in the source/ folder.
-->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#ffffff">
<title>Worklog</title>
<style>
${r('style.css')}
${r('themes/picker.css')}</style>
</head>
<body>
${r('body.html')}<script>
${r('core.js')}
${r('fs.js')}
${r('themes/loader.js').replace('__THEME_PUBLIC_KEY__', r('themes/public-key.txt').trim())}
${r('themes/scrollbars.js')}
${r('app.js')}
${r('views.js')}
${r('cards.js')}
${r('backup.js')}</script>
</body>
</html>
`;
(async () => {
  const tools = toolVersions(), minified = (await standardMinify(html)).trimEnd();
  const artifacts = { 'worklog.html': html, 'worklog.min.html': minified };
  const manifest = { tools, policy: { topLevelMangling: false, propertyMangling: false }, files: {} };
  fs.mkdirSync(__dirname + '/dist', { recursive: true });
  for (const [name, content] of Object.entries(artifacts)) {
    const bytes = Buffer.from(content, 'utf8');
    manifest.files[name] = { bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
    fs.writeFileSync(__dirname + '/dist/' + name, bytes);
    console.log(`dist/${name}: ${bytes.length} bytes (${(bytes.length / 1024).toFixed(2)} KiB)`);
  }
  fs.writeFileSync(__dirname + '/dist/build-manifest.json', JSON.stringify(manifest, null, 2) + '\n');
})().catch(e => { console.error('build:', e.message); process.exitCode = 1; });
