// Prefer an installed desktop Chrome/Edge; use Playwright Chromium when installed.
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
function launchOptions() {
  if (process.env.CHROME) return { executablePath: process.env.CHROME, headless: true };
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
      .flatMap(p => [p + '/Google/Chrome/Application/chrome.exe', p + '/Microsoft/Edge/Application/msedge.exe']),
    chromium.executablePath()
  ];
  for (const p of candidates) if (fs.existsSync(p)) return { executablePath: p, headless: true };
  for (const p of ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    try { return { executablePath: execFileSync('which', [p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), headless: true }; } catch (_) { /* try next */ }
  }
  throw new Error('Release checks require Chrome/Edge or Playwright Chromium. Set CHROME=/path/to/browser or run npx playwright install chromium.');
}
module.exports = { launchOptions };
