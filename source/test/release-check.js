// Gate packaging on the actual build artifacts, never on the user's workspace files.
const path = require('node:path');
const { execFileSync } = require('node:child_process');
for (const script of ['core.test.js', 'artifacts.test.js', 'themes.test.js', 'scrollbars.test.js', 'browser-regression.js', 'native-fs.test.js']) {
  console.log('\nRelease check: ' + script);
  execFileSync(process.execPath, [path.join(__dirname, script)], { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
}
console.log('All release checks passed for worklog.html and worklog.min.html.');
